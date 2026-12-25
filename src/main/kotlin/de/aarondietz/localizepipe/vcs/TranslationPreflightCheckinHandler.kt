package de.aarondietz.localizepipe.vcs

import com.intellij.openapi.components.service
import com.intellij.openapi.progress.ProcessCanceledException
import com.intellij.openapi.progress.ProgressManager
import com.intellij.openapi.util.ThrowableComputable
import com.intellij.openapi.project.DumbAware
import com.intellij.openapi.project.DumbService
import com.intellij.openapi.project.Project
import com.intellij.openapi.ui.Messages
import com.intellij.openapi.vcs.checkin.CheckinHandler
import com.intellij.openapi.vcs.ui.RefreshableOnComponent
import de.aarondietz.localizepipe.settings.TranslationSettingsService

internal typealias PreflightProgressRunner = (
    Project,
    (shouldCancel: () -> Boolean, onStatus: (String) -> Unit) -> TranslationPreflightScanResult,
) -> TranslationPreflightScanResult?

class TranslationPreflightCheckinHandler internal constructor(
    private val project: Project,
    private val settingsProvider: (Project) -> TranslationSettingsService = { service<TranslationSettingsService>() },
    private val scanRunner: (
        Project,
        shouldCancel: () -> Boolean,
        onStatus: (String) -> Unit,
    ) -> TranslationPreflightScanResult = { p, shouldCancel, onStatus ->
        TranslationPreflightScanner.scan(p, shouldCancel, onStatus)
    },
    private val isDumbProvider: (Project) -> Boolean = { DumbService.isDumb(it) },
    private val progressRunner: PreflightProgressRunner = ::runPreflightWithProgress,
    private val decisionProvider: (TranslationPreflightReport) -> Boolean = { report ->
        TranslationPreflightDialog.show(project, report)
    },
    private val messageSink: (String) -> Unit = { message ->
        Messages.showErrorDialog(project, message, "LocalizePipe")
    },
) : CheckinHandler(), DumbAware {
    private var configurablePanel: TranslationPreflightCheckinPanel? = null

    override fun getBeforeCheckinConfigurationPanel(): RefreshableOnComponent? {
        if (!settingsProvider(project).commitPreflightEnabled()) return null
        return configurablePanel ?: TranslationPreflightCheckinPanel().also { configurablePanel = it }
    }

    override fun beforeCheckin(): ReturnResult {
        val enabled = settingsProvider(project).commitPreflightEnabled()
        val panel = configurablePanel
        val selected = enabled && panel?.isSelected == true
        // Per-commit state: snapshot and reset regardless of outcome, including Cancel/exception.
        panel?.isSelected = false
        if (!enabled || !selected) return ReturnResult.COMMIT

        if (isDumbProvider(project)) {
            messageSink("LocalizePipe translation pre-flight is unavailable while indexing; retry after indexing completes.")
            return ReturnResult.CANCEL
        }

        val scanResult = try {
            progressRunner(project) { shouldCancel, onStatus ->
                scanRunner(project, shouldCancel, onStatus)
            }
        } catch (canceled: ProcessCanceledException) {
            return ReturnResult.CANCEL
        } catch (error: Throwable) {
            if (error.cause is ProcessCanceledException) return ReturnResult.CANCEL
            messageSink("LocalizePipe translation pre-flight failed: ${error.message ?: error.javaClass.simpleName}")
            return ReturnResult.CANCEL
        } ?: return ReturnResult.CANCEL

        return when (scanResult) {
            TranslationPreflightScanResult.UnavailableIndexing -> {
                messageSink("LocalizePipe translation pre-flight is unavailable while indexing; retry after indexing completes.")
                ReturnResult.CANCEL
            }
            is TranslationPreflightScanResult.Completed -> {
                if (scanResult.report.isEmpty) {
                    ReturnResult.COMMIT
                } else {
                    try {
                        if (decisionProvider(scanResult.report)) ReturnResult.COMMIT else ReturnResult.CANCEL
                    } catch (error: Throwable) {
                        messageSink("LocalizePipe translation pre-flight failed: ${error.message ?: error.javaClass.simpleName}")
                        ReturnResult.CANCEL
                    }
                }
            }
        }
    }
}

private fun runPreflightWithProgress(
    project: Project,
    work: (shouldCancel: () -> Boolean, onStatus: (String) -> Unit) -> TranslationPreflightScanResult,
): TranslationPreflightScanResult? {
    val title = "LocalizePipe: Translation Pre-Flight"
    return ProgressManager.getInstance().runProcessWithProgressSynchronously(
        ThrowableComputable<TranslationPreflightScanResult?, RuntimeException> {
            val indicator = ProgressManager.getInstance().progressIndicator
            indicator?.isIndeterminate = true
            indicator?.text = title
            work(
                { indicator?.isCanceled == true },
                { status -> indicator?.text = status },
            )
        },
        title,
        true,
        project,
    )
}
