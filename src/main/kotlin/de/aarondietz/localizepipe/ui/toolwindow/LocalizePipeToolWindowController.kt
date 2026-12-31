package de.aarondietz.localizepipe.ui.toolwindow

import com.intellij.openapi.Disposable
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.command.WriteCommandAction
import com.intellij.openapi.diagnostic.Logger
import com.intellij.openapi.fileEditor.FileDocumentManager
import com.intellij.openapi.fileEditor.FileEditorManager
import com.intellij.openapi.module.ModuleUtilCore
import com.intellij.openapi.progress.ProcessCanceledException
import com.intellij.openapi.progress.ProgressIndicator
import com.intellij.openapi.progress.ProgressManager
import com.intellij.openapi.progress.Task
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.Disposer
import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.openapi.vfs.VfsUtil
import com.intellij.openapi.vfs.VirtualFileManager
import com.intellij.openapi.vfs.newvfs.BulkFileListener
import com.intellij.openapi.vfs.newvfs.events.VFileEvent
import com.intellij.util.concurrency.AppExecutorUtil
import de.aarondietz.localizepipe.apply.LocaleMigrationEngine
import de.aarondietz.localizepipe.apply.LocaleMigrationOutcome
import de.aarondietz.localizepipe.apply.MigrationRequest
import de.aarondietz.localizepipe.apply.RecoveryOutcome
import de.aarondietz.localizepipe.apply.TranslationApplier
import de.aarondietz.localizepipe.translation.BatchPhase
import de.aarondietz.localizepipe.translation.BatchState
import de.aarondietz.localizepipe.translation.InstalledModels
import de.aarondietz.localizepipe.translation.ModelRouting
import de.aarondietz.localizepipe.model.*
import de.aarondietz.localizepipe.onboarding.HardwareRequirements
import de.aarondietz.localizepipe.onboarding.RunDecision
import de.aarondietz.localizepipe.onboarding.RunGate
import de.aarondietz.localizepipe.ollama.OllamaAutoStartTrigger
import de.aarondietz.localizepipe.ollama.OllamaGateResult
import de.aarondietz.localizepipe.ollama.OllamaOperationGate
import de.aarondietz.localizepipe.ollama.OllamaProcessStarter
import de.aarondietz.localizepipe.ollama.productionOllamaProcessStarter
import de.aarondietz.localizepipe.ollama.startFailureMessage
import de.aarondietz.localizepipe.scan.LanguageSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettingsStore
import de.aarondietz.localizepipe.scan.StringsXmlScanner
import de.aarondietz.localizepipe.settings.ProjectScanSettingsService
import de.aarondietz.localizepipe.settings.OllamaModelAvailabilityChecker
import de.aarondietz.localizepipe.settings.RoutingMode
import de.aarondietz.localizepipe.settings.TranslateGemmaSizingGuide
import de.aarondietz.localizepipe.settings.TranslationSettingsService
import de.aarondietz.localizepipe.translation.service.LocalAiTranslationService
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

/**
 * Auto-start gate for the tool-window translation preflight. Runs inside the translation
 * background task before installed-model/RunGate checks; disabled auto-start skips without
 * resolving any process service.
 */
internal fun ensureOllamaBeforeTranslation(
    baseUrl: String,
    executablePathOverride: String?,
    autoStartEnabled: Boolean,
    shouldCancel: () -> Boolean,
    starterProvider: () -> OllamaProcessStarter?,
): OllamaGateResult {
    if (!autoStartEnabled) return OllamaGateResult.Skipped
    return runCatching {
        OllamaOperationGate.ensureAvailable(
            baseUrl = baseUrl,
            executablePathOverride = executablePathOverride,
            autoStartEnabled = true,
            trigger = OllamaAutoStartTrigger.TOOL_WINDOW_TRANSLATE,
            shouldCancel = shouldCancel,
            starterProvider = starterProvider,
        )
    }.getOrElse { OllamaGateResult.Failed(it.message ?: "Ollama start could not be prepared.") }
}

internal fun translationAutoStartFailureMessage(reason: String): String =
    startFailureMessage(reason).take(400)

class LocalizePipeToolWindowController(
    private val project: Project,
    private val settings: TranslationSettingsService,
    private val projectScanSettings: ProjectScanSettingsService,
    parentDisposable: Disposable,
) {
    private val scanner = StringsXmlScanner(project)

    /** Test seam for the local-Ollama auto-start gate; production resolves lazily off EDT. */
    internal var ollamaStarterOverride: OllamaProcessStarter? = null

    /**
     * Cached per operation so a 50-row batch does not ask Ollama 50 times. Cleared at the start of
     * every translation run, which is also when the mode's feasibility is checked.
     */
    @Volatile
    private var installedModelsCache: InstalledModels? = null

    /** Latest batch lifecycle, so every progress tick can describe what the run is doing. */
    @Volatile
    private var batchStates: List<BatchState> = emptyList()

    private val translationService = LocalAiTranslationService(
        settings = settings,
        installedModelsProvider = { currentInstalledModels() },
        sourceLocaleTagProvider = { projectScanSettings.sourceLocaleTag() },
    )

    /**
     * Snapshot for the UI. Never queries Ollama on the caller's thread: an unreachable daemon
     * would freeze the EDT for the whole timeout. Unknown until the background warm-up lands.
     */
    fun cachedInstalledModels(): InstalledModels = installedModelsCache ?: InstalledModels.Unknown

    /**
     * "Translating" alone said nothing during a load, which is 15-40 s of no visible work. Naming
     * the model and its phase is the difference between "busy" and "hung".
     */
    private fun translateStatus(batches: List<BatchState>): String {
        val active = batches.firstOrNull { it.phase == BatchPhase.LOADING || it.phase == BatchPhase.GENERATING }
            ?: return "Translating"
        return "Translating — ${active.callTag}: ${active.phase.label} (${active.position}/${active.count})"
    }

    /**
     * Warm the cache off the EDT and repaint, so states that depend on installation (notably
     * RED_UPGRADE) become reachable without waiting for a translation run to populate it.
     */
    fun warmInstalledModels() {
        installedModelsCache = null
        scheduler.execute {
            runCatching { currentInstalledModels() }
            ApplicationManager.getApplication().invokeLater {
                if (!project.isDisposed) listeners.forEach { it.invoke() }
            }
        }
    }

    private fun currentInstalledModels(): InstalledModels {
        installedModelsCache?.let { return it }
        val baseUrl = settings.ollamaBaseUrl()
        val names = OllamaModelAvailabilityChecker.installedModelNames(baseUrl, timeoutSeconds = 5)
        val resolved: InstalledModels = if (names == null) {
            // Unreachable is UNKNOWN, never "nothing installed".
            InstalledModels.Unknown
        } else {
            // One extra request per tag, on a background thread, once per snapshot: it is what
            // lets a model the operator tuned for this machine be recognised and called.
            val profiles = OllamaModelAvailabilityChecker.installedModelProfiles(baseUrl, names, timeoutSeconds = 5)
            InstalledModels.Known(names, profiles)
        }
        installedModelsCache = resolved
        return resolved
    }
    private val applier = TranslationApplier(project)
    private val listeners = CopyOnWriteArrayList<() -> Unit>()
    private val scheduler = AppExecutorUtil.getAppScheduledExecutorService()
    private val lock = Any()
    private var scheduledRescan: ScheduledFuture<*>? = null
    private var pendingRescanRequested = false
    private var currentProgressIndicator: ProgressIndicator? = null
    private var cancellationRequested = false

    private var state = ToolWindowUiState(
        includeAndroidResources = projectScanSettings.includeAndroidResources,
        includeComposeResources = projectScanSettings.includeComposeResources,
    )

    init {
        Disposer.register(parentDisposable) {
            cancelScheduledRescan()
        }
        val connection = project.messageBus.connect(parentDisposable)
        connection.subscribe(VirtualFileManager.VFS_CHANGES, object : BulkFileListener {
            override fun after(events: List<VFileEvent>) {
                if (events.any { shouldTriggerRescan(it.path) }) {
                    scheduleRescan()
                }
            }
        })
    }

    fun addStateListener(listener: () -> Unit): () -> Unit {
        listeners += listener
        return { listeners -= listener }
    }

    fun snapshot(): ToolWindowUiState = synchronized(lock) { state }

    fun cancelCurrentOperation() {
        val indicator = synchronized(lock) {
            if (!state.isBusy) {
                return
            }
            cancellationRequested = true
            currentProgressIndicator
        }
        cancelScheduledRescan()
        indicator?.cancel()
        mutateState {
            copy(lastMessage = "Cancellation requested for ${activeOperation.displayName.lowercase()}")
        }
    }

    fun scheduleRescan(delayMs: Int = 700) {
        synchronized(lock) {
            scheduledRescan?.cancel(false)
            scheduledRescan = scheduler.schedule(
                { rescan() },
                delayMs.toLong(),
                TimeUnit.MILLISECONDS,
            )
        }
    }

    fun rescan(refreshFromDisk: Boolean = false) {
        if (isBusy()) {
            LOG.debug("Rescan requested while busy; queueing follow-up rescan")
            queueRescan()
            return
        }
        synchronized(lock) {
            cancellationRequested = false
        }

        val includeAndroidResources = projectScanSettings.includeAndroidResources
        val includeComposeResources = projectScanSettings.includeComposeResources

        val (options, scopeLabel) = synchronized(lock) {
            val currentState = state
            val scopeForScan = currentState.scanScope
            val options = ScanOptions(
                scope = scopeForScan,
                includeAndroidResources = includeAndroidResources,
                includeComposeResources = includeComposeResources,
                includeIdenticalToBase = projectScanSettings.includeIdenticalToBase,
                trackSourceChanges = projectScanSettings.trackSourceChanges,
                currentModuleName = when (scopeForScan) {
                    ScanScope.CURRENT_MODULE -> selectedModuleName()
                    ScanScope.WHOLE_PROJECT -> null
                },
            )
            options to if (scopeForScan == ScanScope.WHOLE_PROJECT) "Project" else "Module"
        }

        mutateState {
            copy(
                statusText = "Scanning",
                isBusy = true,
                activeOperation = UiOperation.SCANNING,
                progressCurrent = 0,
                progressTotal = 0,
                includeAndroidResources = includeAndroidResources,
                includeComposeResources = includeComposeResources,
                lastMessage = "Scanning resource files (scope: $scopeLabel)",
            )
        }
        LOG.info(
            "Starting scan (scope=$scopeLabel, android=$includeAndroidResources, compose=$includeComposeResources, " +
                    "includeIdentical=${options.includeIdenticalToBase})",
        )

        ProgressManager.getInstance().run(object : Task.Backgroundable(project, "LocalizePipe scanning", true) {
            override fun run(indicator: ProgressIndicator) {
                setCurrentProgressIndicator(indicator)
                try {
                    if (refreshFromDisk) {
                        // The explicit toolbar Rescan must see files changed on disk by external
                        // tools. Run the recursive refresh on this background task rather than
                        // blocking the EDT that invoked the toolbar action.
                        runCatching {
                            val basePath = project.basePath
                            if (basePath != null) {
                                LocalFileSystem.getInstance()
                                    .refreshAndFindFileByPath(basePath)
                                    ?.refresh(false, true)
                            }
                        }.onFailure { LOG.warn("Rescan could not refresh project files from disk", it) }
                    }
                    checkCanceled(indicator)
                    indicator.isIndeterminate = true
                    val scanResult = scanner.scan(options) {
                        checkCanceled(indicator)
                        false
                    }
                    val deletionTargets = scanner.scanDeletionTargets(options) {
                        checkCanceled(indicator)
                        false
                    }
                    val languageTargets = scanner.scanLanguageTargets(options) {
                        checkCanceled(indicator)
                        false
                    }
                    val readinessIssues = scanner.scanLocaleReadiness(options) {
                        checkCanceled(indicator)
                        false
                    }
                    val recoveryDiagnostics = mutableListOf<LocaleIssue>()
                    for (target in languageTargets) {
                        val profile = ProjectLocaleProfiles.forProject(project, target.originKind)
                        when (val recovery = LocaleMigrationEngine.recover(target.resourceRootPath, target.originKind, profile)) {
                            is RecoveryOutcome.Diagnostic -> recoveryDiagnostics += LocaleIssue(
                                id = LocaleIssueProjector.issueId(
                                    LocaleIssueCode.CONFLICT, target.resourceRootPath, target.originKind,
                                    profile, null, null, "recovery|${recovery.code}",
                                ),
                                code = LocaleIssueCode.CONFLICT,
                                severity = LocaleIssueSeverity.BLOCKING,
                                resourceRootPath = target.resourceRootPath,
                                rootRelativePath = LocalizePipeSettingsStore.rootRelativePath(target.resourceRootPath),
                                profileId = profile,
                                kind = target.originKind,
                                qualifier = null,
                                internalLocaleTag = null,
                                platformTag = null,
                                canonicalQualifier = null,
                                message = "Locale migration recovery: ${recovery.message}",
                            )
                            is RecoveryOutcome.Completed -> scheduleRescan(100)
                            RecoveryOutcome.NoJournal -> Unit
                        }
                    }
                    val oldRowsById = synchronized(lock) { state.rows.associateBy { it.id } }

                    val mergedRows = scanResult.rows.map { scannedRow ->
                        val previousRow = oldRowsById[scannedRow.id]
                        val previousProposalChanged = previousRow?.proposedText != null &&
                            previousRow.proposedText != scannedRow.localizedText
                        // A failed translation row has no proposed text, so it must still be kept
                        // across the automatic post-translation rescan; otherwise the failure
                        // flashes for ~100 ms and silently turns back into a Missing row before
                        // the user can read or retry it.
                        val failedRowStillMissing = previousRow?.status == RowStatus.ERROR &&
                            scannedRow.status == RowStatus.MISSING
                        if (previousProposalChanged || failedRowStillMissing) {
                            scannedRow.copy(
                                proposedText = previousRow.proposedText ?: scannedRow.proposedText,
                                status = if (previousRow.status in setOf(RowStatus.READY, RowStatus.ERROR)) {
                                    previousRow.status
                                } else {
                                    scannedRow.status
                                },
                                message = previousRow.message,
                            )
                        } else {
                            scannedRow
                        }
                    }

                    mutateState {
                        copy(
                            rows = mergedRows,
                            deleteTargets = deletionTargets,
                            languageTargets = languageTargets,
                            detectedLocales = scanResult.detectedLocales,
                            localeIssues = (scanResult.localeIssues + readinessIssues + recoveryDiagnostics).distinctBy { it.id },
                            selectedRowId = selectedRowId?.takeIf { id -> mergedRows.any { it.id == id } }
                                ?: mergedRows.firstOrNull()?.id,
                            statusText = "Idle",
                            isBusy = false,
                            activeOperation = UiOperation.IDLE,
                            progressCurrent = 0,
                            progressTotal = 0,
                            hasCompletedInitialScan = true,
                            lastMessage = if (mergedRows.isEmpty()) {
                                "No untranslated strings found (scope: $scopeLabel)"
                            } else {
                                "Found ${mergedRows.size} candidate strings (scope: $scopeLabel)"
                            },
                        )
                    }
                    LOG.info(
                        "Scan completed (scope=$scopeLabel, rows=${mergedRows.size}, detectedLocales=${scanResult.detectedLocales.size})",
                    )
                } catch (cancelled: ProcessCanceledException) {
                    mutateState {
                        copy(
                            statusText = "Idle",
                            isBusy = false,
                            activeOperation = UiOperation.IDLE,
                            progressCurrent = 0,
                            progressTotal = 0,
                            hasCompletedInitialScan = true,
                            lastMessage = "Scan cancelled",
                        )
                    }
                    LOG.info("Scan cancelled (scope=$scopeLabel)")
                    throw cancelled
                } catch (error: Throwable) {
                    mutateState {
                        copy(
                            statusText = "Errors",
                            isBusy = false,
                            activeOperation = UiOperation.IDLE,
                            progressCurrent = 0,
                            progressTotal = 0,
                            hasCompletedInitialScan = true,
                            lastMessage = "Scan failed (scope: $scopeLabel): ${error.message ?: "unknown error"}",
                        )
                    }
                    LOG.warn("Scan failed (scope=$scopeLabel)", error)
                } finally {
                    clearCurrentProgressIndicator(indicator)
                    runQueuedRescanIfNeeded()
                }
            }
        })
    }

    fun translate() = translateRowsOf(null)

    /**
     * Translate only the given rows. Without this the smallest unit of work was the whole project,
     * so adding one key meant re-running every missing row in every language to translate it.
     * A null scope keeps the previous whole-project behaviour.
     */
    fun translateRowsOf(scopeRowIds: Set<String>?) {
        if (isBusy()) {
            LOG.debug("Translate ignored because another operation is in progress")
            mutateState { copy(lastMessage = "Translation already in progress") }
            return
        }
        synchronized(lock) {
            cancellationRequested = false
        }

        val (rowsToTranslate, rowsToWrite) = synchronized(lock) {
            val rows = state.rows
            val inScope = { id: String -> scopeRowIds == null || id in scopeRowIds }
            val translatable = rows.filter { row -> inScope(row.id) && (
                row.status == RowStatus.MISSING ||
                row.status == RowStatus.MISSING ||
                        row.status == RowStatus.IDENTICAL ||
                        row.status == RowStatus.SOURCE_CHANGED ||
                        row.status == RowStatus.ERROR)
            }
            val writable = rows.filter { row ->
                inScope(row.id) && !row.proposedText.isNullOrBlank() && row.status != RowStatus.ERROR
            }
            translatable to writable
        }

        if (rowsToTranslate.isEmpty()) {
            if (rowsToWrite.isEmpty()) {
                mutateState { copy(lastMessage = "Nothing to translate or write") }
                return
            }

            mutateState {
                copy(
                    statusText = "Writing",
                    isBusy = true,
                    activeOperation = UiOperation.APPLYING,
                    progressCurrent = 0,
                    progressTotal = rowsToWrite.size,
                    lastMessage = "Writing 0 / ${rowsToWrite.size}",
                )
            }
            LOG.info("Writing prepared translations without translation step (rows=${rowsToWrite.size})")

            ProgressManager.getInstance().run(object : Task.Backgroundable(project, "LocalizePipe writing", true) {
                override fun run(indicator: ProgressIndicator) {
                    setCurrentProgressIndicator(indicator)
                    try {
                        checkCanceled(indicator)
                        indicator.isIndeterminate = false
                        indicator.fraction = 0.0
                        indicator.text = "LocalizePipe writing"
                        indicator.text2 = "Writing 0 / ${rowsToWrite.size}"
                        val applyResult = applier.apply(
                            rows = rowsToWrite,
                            onProgress = { processedCount, appliedCount ->
                                checkCanceled(indicator)
                                updateProgressIndicator(
                                    indicator = indicator,
                                    phaseTitle = "LocalizePipe writing",
                                    phaseLabel = "Writing",
                                    processedCount = processedCount,
                                    phaseTotal = rowsToWrite.size,
                                )
                                mutateState {
                                    copy(
                                        statusText = "Writing",
                                        isBusy = true,
                                        activeOperation = UiOperation.APPLYING,
                                        progressCurrent = processedCount,
                                        progressTotal = rowsToWrite.size,
                                        lastMessage = "Writing $processedCount / ${rowsToWrite.size} (written $appliedCount)",
                                    )
                                }
                            },
                            shouldCancel = {
                                checkCanceled(indicator)
                                false
                            },
                        )

                        mutateState {
                            copy(
                                statusText = if (applyResult.errors.isEmpty()) "Idle" else "Errors",
                                isBusy = false,
                                activeOperation = UiOperation.IDLE,
                                progressCurrent = 0,
                                progressTotal = 0,
                                lastMessage = if (applyResult.errors.isEmpty()) {
                                    "Write complete: ${applyResult.appliedCount} written"
                                } else {
                                    "Write completed with errors: ${applyResult.appliedCount} written, ${applyResult.errors.size} write errors"
                                },
                            )
                        }
                        scheduleRescan(100)
                        LOG.info(
                            "Write-only run completed (written=${applyResult.appliedCount}, writeErrors=${applyResult.errors.size})",
                        )
                    } catch (cancelled: ProcessCanceledException) {
                        mutateState {
                            copy(
                                statusText = "Idle",
                                isBusy = false,
                                activeOperation = UiOperation.IDLE,
                                progressCurrent = 0,
                                progressTotal = 0,
                                lastMessage = "Write cancelled",
                            )
                        }
                        LOG.info("Write-only run cancelled")
                        throw cancelled
                    } finally {
                        clearCurrentProgressIndicator(indicator)
                        runQueuedRescanIfNeeded()
                    }
                }
            })
            return
        }

        mutateState {
            copy(
                statusText = "Translating",
                modelPlan = emptyList(),
                isBusy = true,
                activeOperation = UiOperation.TRANSLATING,
                progressCurrent = 0,
                progressTotal = rowsToTranslate.size,
                lastMessage = "Translating 0 / ${rowsToTranslate.size}",
            )
        }
        // D3 amended: requirements are advice. An installed-model gap blocks (a fact); a short
        // requirement does NOT, because detection can be wrong and a wrong red mark must never
        // stop the product. A failed attempt is explained afterwards instead. The whole preflight
        // (optional auto-start gate, installed-model lookup, hardware feasibility) runs inside the
        // background task so it never blocks the EDT.
        val mode = settings.routingMode
        val selectedFamilyId = settings.selectedFamilyId()
        val baseUrlForGate = settings.ollamaBaseUrl()
        val executablePathForGate = settings.ollamaExecutablePath()
        val autoStartResolved = settings.autoStartLocalOllamaEnabled()

        ProgressManager.getInstance().run(object : Task.Backgroundable(project, "LocalizePipe translating", true) {
            override fun run(indicator: ProgressIndicator) {
                setCurrentProgressIndicator(indicator)
                try {
                    checkCanceled(indicator)
                    indicator.isIndeterminate = false
                    indicator.fraction = 0.0
                    indicator.text = "LocalizePipe translating"
                    indicator.text2 = "Translating 0 / ${rowsToTranslate.size}"

                    if (autoStartResolved) {
                        indicator.text2 = "Checking Ollama…"
                        val gate = ensureOllamaBeforeTranslation(
                            baseUrl = baseUrlForGate,
                            executablePathOverride = executablePathForGate,
                            autoStartEnabled = true,
                            shouldCancel = { indicator.isCanceled },
                            starterProvider = { ollamaStarterOverride ?: productionOllamaProcessStarter() },
                        )
                        when (gate) {
                            is OllamaGateResult.Failed -> {
                                val message = translationAutoStartFailureMessage(gate.reason)
                                mutateState {
                                    copy(
                                        statusText = "Idle",
                                        isBusy = false,
                                        activeOperation = UiOperation.IDLE,
                                        progressCurrent = 0,
                                        progressTotal = 0,
                                        lastMessage = message,
                                    )
                                }
                                return
                            }
                            OllamaGateResult.Cancelled -> {
                                if (indicator.isCanceled) throw ProcessCanceledException()
                                mutateState {
                                    copy(
                                        statusText = "Idle",
                                        isBusy = false,
                                        activeOperation = UiOperation.IDLE,
                                        progressCurrent = 0,
                                        progressTotal = 0,
                                        lastMessage = "Ollama start was cancelled",
                                    )
                                }
                                return
                            }
                            else -> Unit
                        }
                        checkCanceled(indicator)
                        indicator.text2 = "Translating 0 / ${rowsToTranslate.size}"
                    }

                    installedModelsCache = null
                    val installed = currentInstalledModels()
                    checkCanceled(indicator)
                    // Feasibility is a statement about local hardware, and every request runs
                    // locally now that there is one provider (D1).
                    val feasibility = ModelRouting.feasibility(
                        mode = mode,
                        installed = installed,
                        freeDiskGb = TranslateGemmaSizingGuide.detectAvailableStorageGb(),
                        totalRamGb = TranslateGemmaSizingGuide.detectTotalSystemRamGb(),
                        selectedFamilyId = selectedFamilyId,
                    )
                    val requirements = HardwareRequirements.forMode(mode, selectedFamilyId)
                    val runDecision = RunGate.decide(
                        mode = mode,
                        requirements = requirements,
                        memoryAvailableGb = TranslateGemmaSizingGuide.detectTotalSystemRamGb()?.toDouble(),
                        diskAvailableGb = TranslateGemmaSizingGuide.detectAvailableStorageGb()?.toDouble(),
                        // Feasibility reports the families the MODE wants; a hybrid stays usable
                        // while any of them is installed, and SPECIFIC only ever considers the one
                        // model it selected.
                        missingFamilies = feasibility.missingFamilies,
                        consideredFamilies = if (mode == RoutingMode.SPECIFIC) 1 else mode.familyIds.size,
                        configuredModelMissing = mode == RoutingMode.SPECIFIC && selectedFamilyId == null,
                    )
                    val requirementNote = when (runDecision) {
                        is RunDecision.Block -> {
                            LOG.warn("Translation blocked: ${runDecision.message}")
                            mutateState {
                                copy(
                                    statusText = "Idle",
                                    isBusy = false,
                                    activeOperation = UiOperation.IDLE,
                                    progressCurrent = 0,
                                    progressTotal = 0,
                                    lastMessage = runDecision.message,
                                )
                            }
                            return
                        }

                        // Attempting is the point: a spill-over success must never be turned into
                        // an error by a measurement. The note is used only if the attempt fails.
                        is RunDecision.Attempt -> {
                            LOG.info("Requirements not met for ${mode.name}, attempting anyway: ${runDecision.note}")
                            runDecision.note
                        }

                        RunDecision.Proceed -> null
                    }
                    checkCanceled(indicator)
                    indicator.text2 = "Translating 0 / ${rowsToTranslate.size}"

                    LOG.info(
                        "Starting translation (rows=${rowsToTranslate.size}, mode=$mode, " +
                            "model=${settings.activeModel()})",
                    )

                    // Root-scoped settings: two roots sharing a parent (or carrying the same
                    // internal locale key) must never overwrite/merge one another's values.
                    val kindByRoot = rowsToTranslate.associate { it.resourceRootPath to it.originKind }
                    val languageSettingsByRoot = rowsToTranslate
                        .map { it.resourceRootPath }
                        .distinct()
                        .associateWith { rootPath ->
                            readLocalizePipeSettings(rootPath, kindByRoot[rootPath] ?: inferKind(rootPath))
                        }

                    var writtenCount = 0
                    var writeErrors = 0

                    val translatedRows = translationService.translateRows(
                        rows = rowsToTranslate,
                        onProgress = { partialTranslatedRows, processedCount, speed ->
                            checkCanceled(indicator)
                            updateProgressIndicator(
                                indicator = indicator,
                                phaseTitle = "LocalizePipe translating",
                                phaseLabel = "Translating",
                                processedCount = processedCount,
                                phaseTotal = rowsToTranslate.size,
                            )
                            val partialById = partialTranslatedRows.associateBy { it.id }
                            val speedStr = speed?.takeIf { it > 0f }?.let { String.format(java.util.Locale.US, " (%.1f t/s)", it) } ?: ""

                            mutateState {
                                val merged = rows.map { row -> partialById[row.id] ?: row }
                                copy(
                                    rows = merged,
                                    statusText = translateStatus(batchStates),
                                    isBusy = true,
                                    activeOperation = UiOperation.TRANSLATING,
                                    progressCurrent = processedCount,
                                    progressTotal = rowsToTranslate.size,
                                    currentTokenSpeed = speed,
                                    lastMessage = "Translating $processedCount / ${rowsToTranslate.size}$speedStr",
                                )
                            }
                        },
                        onBatchState = { batches ->
                            batchStates = batches
                            mutateState {
                                copy(
                                    modelPlan = batches,
                                    statusText = translateStatus(batches),
                                )
                            }
                        },
                        onRowTranslated = { translatedRow ->
                            checkCanceled(indicator)
                            val applyResult = applier.apply(
                                rows = listOf(translatedRow),
                                shouldCancel = {
                                    checkCanceled(indicator)
                                    false
                                },
                            )
                            writtenCount += applyResult.appliedCount
                            writeErrors += applyResult.errors.size
                        },
                        shouldCancel = {
                            checkCanceled(indicator)
                            false
                        },
                        languageSettingsByRoot = languageSettingsByRoot,
                    )

                    val translatedById = translatedRows.associateBy { it.id }
                    mutateState {
                        copy(
                            rows = rows.map { row -> translatedById[row.id] ?: row },
                            currentTokenSpeed = null,
                        )
                    }

                    val errors = translatedRows.count { it.status == RowStatus.ERROR }
                    indicator.fraction = 1.0

                    mutateState {
                        copy(
                            statusText = if (errors > 0 || writeErrors > 0) "Errors" else "Idle",
                            isBusy = false,
                            activeOperation = UiOperation.IDLE,
                            progressCurrent = 0,
                            progressTotal = 0,
                            // A failed attempt on a machine that does not meet the mode's
                            // requirement explains itself here; a successful one says nothing
                            // about requirements at all.
                            // The requirement note explains a run that failed as a whole. A row that
                            // failed for its own reason (unsupported locale, below-bar refusal, a
                            // daemon 500) must not be blamed on the machine, and a mostly successful
                            // run must not be called "complete" when it wasn't.
                            lastMessage = when {
                                errors == 0 && writeErrors == 0 ->
                                    "Translation + write complete: $writtenCount written"
                                requirementNote != null && errors == rowsToTranslate.size ->
                                    "Translation failed — $requirementNote. " +
                                        "($errors of ${rowsToTranslate.size} rows) " +
                                        "Open Settings › LocalizePipe for a smaller mode."
                                else ->
                                    "Translation finished with errors: $writtenCount written, " +
                                        "$errors of ${rowsToTranslate.size} translation errors, $writeErrors write errors"
                            },
                        )
                    }
                    LOG.info(
                        "Translation + write completed (rows=${translatedRows.size}, written=$writtenCount, translationErrors=$errors, writeErrors=$writeErrors)",
                    )
                    scheduleRescan(100)
                } catch (cancelled: ProcessCanceledException) {
                    mutateState {
                        copy(
                            statusText = "Idle",
                            isBusy = false,
                            activeOperation = UiOperation.IDLE,
                            progressCurrent = 0,
                            progressTotal = 0,
                            lastMessage = "Translation cancelled",
                        )
                    }
                    LOG.info("Translation cancelled")
                    scheduleRescan(100)
                    throw cancelled
                } finally {
                    clearCurrentProgressIndicator(indicator)
                    runQueuedRescanIfNeeded()
                }
            }
        })
    }

    fun deleteTranslationsForTarget(target: TranslationDeleteTarget) {
        if (isBusy()) {
            LOG.debug("Delete ignored because another operation is in progress")
            mutateState { copy(lastMessage = "Another operation is already running") }
            return
        }
        synchronized(lock) {
            cancellationRequested = false
        }

        val totalLocales = target.localeEntries.size
        if (totalLocales == 0) {
            mutateState { copy(lastMessage = "No translated locale entries found for key '${target.key}'") }
            return
        }

        mutateState {
            copy(
                statusText = "Deleting",
                isBusy = true,
                activeOperation = UiOperation.APPLYING,
                progressCurrent = 0,
                progressTotal = totalLocales,
                lastMessage = "Deleting translations for '${target.key}' (0 / $totalLocales)",
            )
        }
        LOG.info("Deleting translations for key='${target.key}' across $totalLocales locale files")

        ProgressManager.getInstance().run(object : Task.Backgroundable(project, "LocalizePipe deleting translations", true) {
            override fun run(indicator: ProgressIndicator) {
                setCurrentProgressIndicator(indicator)
                try {
                    checkCanceled(indicator)
                    indicator.isIndeterminate = false
                    indicator.fraction = 0.0
                    indicator.text = "LocalizePipe deleting translations"
                    indicator.text2 = "Deleting 0 / $totalLocales"

                    val deleteResult = applier.deleteTranslations(
                        target = target,
                        onProgress = { processedCount, deletedCount ->
                            checkCanceled(indicator)
                            updateProgressIndicator(
                                indicator = indicator,
                                phaseTitle = "LocalizePipe deleting translations",
                                phaseLabel = "Deleting",
                                processedCount = processedCount,
                                phaseTotal = totalLocales,
                            )
                            mutateState {
                                copy(
                                    statusText = "Deleting",
                                    isBusy = true,
                                    activeOperation = UiOperation.APPLYING,
                                    progressCurrent = processedCount,
                                    progressTotal = totalLocales,
                                    lastMessage = "Deleting translations for '${target.key}' ($processedCount / $totalLocales, deleted $deletedCount)",
                                )
                            }
                        },
                        shouldCancel = {
                            checkCanceled(indicator)
                            false
                        },
                    )

                    mutateState {
                        copy(
                            statusText = if (deleteResult.errors.isEmpty()) "Idle" else "Errors",
                            isBusy = false,
                            activeOperation = UiOperation.IDLE,
                            progressCurrent = 0,
                            progressTotal = 0,
                            lastMessage = if (deleteResult.errors.isEmpty()) {
                                "Deleted translations for '${target.key}' in ${deleteResult.appliedCount} locale files"
                            } else {
                                "Deleted with errors for '${target.key}': ${deleteResult.appliedCount} deleted, ${deleteResult.errors.size} errors"
                            },
                        )
                    }
                    LOG.info(
                        "Delete completed for key='${target.key}' (deleted=${deleteResult.appliedCount}, errors=${deleteResult.errors.size})",
                    )
                    scheduleRescan(100)
                } catch (cancelled: ProcessCanceledException) {
                    mutateState {
                        copy(
                            statusText = "Idle",
                            isBusy = false,
                            activeOperation = UiOperation.IDLE,
                            progressCurrent = 0,
                            progressTotal = 0,
                            lastMessage = "Delete cancelled",
                        )
                    }
                    LOG.info("Delete cancelled for key='${target.key}'")
                    throw cancelled
                } finally {
                    clearCurrentProgressIndicator(indicator)
                    runQueuedRescanIfNeeded()
                }
            }
        })
    }

    fun addLanguage(
        localeTag: String,
        targetIds: Set<String>,
        initialSettings: LanguageSettings? = null,
    ) {
        if (isBusy()) {
            LOG.debug("Add language ignored because another operation is in progress")
            mutateState { copy(lastMessage = "Another operation is already running") }
            return
        }
        synchronized(lock) {
            cancellationRequested = false
        }

        val normalizedLocaleTag = localeTag.replace('_', '-').trim()
        val targets = synchronized(lock) {
            state.languageTargets.filter { it.id in targetIds }
        }
        if (normalizedLocaleTag.isBlank()) {
            mutateState { copy(lastMessage = "Locale tag must not be empty") }
            return
        }
        if (targets.isEmpty()) {
            mutateState { copy(lastMessage = "No resource roots selected for adding language '$normalizedLocaleTag'") }
            return
        }

        mutateState {
            copy(
                statusText = "Adding language",
                isBusy = true,
                activeOperation = UiOperation.APPLYING,
                progressCurrent = 0,
                progressTotal = targets.size,
                lastMessage = "Adding locale '$normalizedLocaleTag' (0 / ${targets.size})",
            )
        }
        LOG.info("Adding locale='$normalizedLocaleTag' to ${targets.size} resource roots")

        ProgressManager.getInstance().run(object : Task.Backgroundable(project, "LocalizePipe adding language", true) {
            override fun run(indicator: ProgressIndicator) {
                setCurrentProgressIndicator(indicator)
                try {
                    checkCanceled(indicator)
                    indicator.isIndeterminate = false
                    indicator.fraction = 0.0
                    indicator.text = "LocalizePipe adding language"
                    indicator.text2 = "Adding 0 / ${targets.size}"

                    val addResult = applier.addLanguage(
                        localeTag = normalizedLocaleTag,
                        targets = targets,
                        initialSettings = initialSettings,
                        onProgress = { processedCount, createdCount ->
                            checkCanceled(indicator)
                            updateProgressIndicator(
                                indicator = indicator,
                                phaseTitle = "LocalizePipe adding language",
                                phaseLabel = "Adding",
                                processedCount = processedCount,
                                phaseTotal = targets.size,
                            )
                            mutateState {
                                copy(
                                    statusText = "Adding language",
                                    isBusy = true,
                                    activeOperation = UiOperation.APPLYING,
                                    progressCurrent = processedCount,
                                    progressTotal = targets.size,
                                    lastMessage = "Adding locale '$normalizedLocaleTag' ($processedCount / ${targets.size}, created $createdCount)",
                                )
                            }
                        },
                        shouldCancel = {
                            checkCanceled(indicator)
                            false
                        },
                    )

                    val unchangedCount = addResult.skippedCount

                    mutateState {
                        copy(
                            statusText = if (addResult.errors.isEmpty()) "Idle" else "Errors",
                            isBusy = false,
                            activeOperation = UiOperation.IDLE,
                            progressCurrent = 0,
                            progressTotal = 0,
                            lastMessage = if (addResult.errors.isEmpty()) {
                                "Added locale '$normalizedLocaleTag': ${addResult.createdCount} created, $unchangedCount unchanged"
                            } else {
                                "Added locale '$normalizedLocaleTag' with errors: ${addResult.createdCount} created, $unchangedCount unchanged, ${addResult.errors.size} errors"
                            },
                        )
                    }
                    LOG.info(
                        "Add language completed (locale=$normalizedLocaleTag, created=${addResult.createdCount}, unchanged=$unchangedCount, errors=${addResult.errors.size})",
                    )
                    scheduleRescan(100)
                } catch (cancelled: ProcessCanceledException) {
                    mutateState {
                        copy(
                            statusText = "Idle",
                            isBusy = false,
                            activeOperation = UiOperation.IDLE,
                            progressCurrent = 0,
                            progressTotal = 0,
                            lastMessage = "Add language cancelled",
                        )
                    }
                    LOG.info("Add language cancelled (locale=$normalizedLocaleTag)")
                    throw cancelled
                } finally {
                    clearCurrentProgressIndicator(indicator)
                    runQueuedRescanIfNeeded()
                }
            }
        })
    }

    fun toggleScope() {
        if (preventChangesWhileBusy()) {
            return
        }
        mutateState {
            copy(
                scanScope = if (scanScope == ScanScope.WHOLE_PROJECT) ScanScope.CURRENT_MODULE else ScanScope.WHOLE_PROJECT,
            )
        }
        scheduleRescan()
    }

    fun selectRow(rowId: String) {
        mutateState { copy(selectedRowId = rowId) }
    }

    private fun selectedModuleName(): String? {
        val selectedFile = FileEditorManager.getInstance(project).selectedFiles.firstOrNull() ?: return null
        return ModuleUtilCore.findModuleForFile(selectedFile, project)?.name
    }

    private fun shouldTriggerRescan(path: String): Boolean {
        if (!path.contains("/values")) {
            return false
        }
        return path.endsWith("/strings.xml") || path.contains("/values-")
    }

    private fun isBusy(): Boolean = synchronized(lock) { state.isBusy }

    private fun setCurrentProgressIndicator(indicator: ProgressIndicator) {
        synchronized(lock) {
            currentProgressIndicator = indicator
        }
    }

    private fun clearCurrentProgressIndicator(indicator: ProgressIndicator) {
        synchronized(lock) {
            if (currentProgressIndicator === indicator) {
                currentProgressIndicator = null
            }
            cancellationRequested = false
        }
    }

    private fun checkCanceled(indicator: ProgressIndicator) {
        val isCancelled = synchronized(lock) { cancellationRequested } || indicator.isCanceled
        if (isCancelled) {
            indicator.cancel()
            throw ProcessCanceledException()
        }
    }

    private fun queueRescan() {
        synchronized(lock) {
            pendingRescanRequested = true
        }
        LOG.debug("Queued rescan for execution after current operation")
        mutateState {
            copy(lastMessage = "Rescan queued while ${activeOperation.displayName.lowercase()} is running")
        }
    }

    private fun runQueuedRescanIfNeeded() {
        val shouldRun = synchronized(lock) {
            if (!state.isBusy && pendingRescanRequested) {
                pendingRescanRequested = false
                true
            } else {
                false
            }
        }
        if (shouldRun) {
            LOG.debug("Running queued rescan")
            scheduleRescan(100)
        }
    }

    private fun preventChangesWhileBusy(): Boolean {
        if (!isBusy()) {
            return false
        }
        mutateState {
            copy(lastMessage = "Wait for ${activeOperation.displayName.lowercase()} to finish before changing scope")
        }
        return true
    }

    private fun cancelScheduledRescan() {
        synchronized(lock) {
            scheduledRescan?.cancel(false)
            scheduledRescan = null
        }
    }

    private fun mutateState(update: ToolWindowUiState.() -> ToolWindowUiState) {
        synchronized(lock) {
            state = state.update()
        }
        ApplicationManager.getApplication().invokeLater {
            listeners.forEach { it.invoke() }
        }
    }

    fun readAllLanguageSettings(): Map<String, LocalizePipeSettings> {
        val targets = snapshot().languageTargets
        return targets.associate { target ->
            target.resourceRootPath to readLocalizePipeSettings(target.resourceRootPath, target.originKind)
        }
    }

    fun writeAllLanguageSettings(settingsByRoot: Map<String, LocalizePipeSettings>) {
        val targetsByRoot = snapshot().languageTargets.associateBy { it.resourceRootPath }
        val failures = mutableListOf<String>()
        WriteCommandAction.writeCommandAction(project)
            .withName("Write LocalizePipe Language Settings")
            .run<Throwable> {
                for ((resourceRootPath, settings) in settingsByRoot) {
                    val kind = targetsByRoot[resourceRootPath]?.originKind ?: inferKind(resourceRootPath)
                    val nonDefaultLanguages = settings.languages.filterValues {
                        it.translationLocaleTag != null || it.disabled || it.instructions != null
                    }
                    val profileId = de.aarondietz.localizepipe.model.ProjectLocaleProfiles.forProject(project, kind)
                    val result = LocalizePipeSettingsStore.updateRootScope(resourceRootPath, kind) { scope ->
                        // Every writer preserves root-scoped bindings and sibling scopes. A file
                        // containing only bindings is retained; malformed files already failed in
                        // updateRootScope before this transform runs.
                        val preservedBindings = if (settings.folderBindings.isNotEmpty()) settings.folderBindings else scope.folderBindings
                        val boundBindings = de.aarondietz.localizepipe.model.PlatformLocaleRegistry.ensureCanonicalBindings(
                            resourceRootPath = resourceRootPath,
                            kind = kind,
                            profileId = profileId,
                            languages = nonDefaultLanguages,
                            existingBindings = preservedBindings,
                        )
                        scope.copy(
                            languages = nonDefaultLanguages,
                            folderBindings = boundBindings,
                        )
                    }
                    if (result is de.aarondietz.localizepipe.scan.SettingsWriteResult.Failure) {
                        failures += "${LocalizePipeSettingsStore.settingsFilePath(resourceRootPath)}: ${result.code} — ${result.message}"
                    }
                }
            }
        if (failures.isNotEmpty()) {
            LOG.warn("Locale settings save failed: ${failures.joinToString("; ")}")
            mutateState { copy(lastMessage = "Settings not saved: ${failures.first()}") }
        } else {
            scheduleRescan(100)
        }
    }

    internal fun readLocalizePipeSettings(resourceRootPath: String): LocalizePipeSettings =
        readLocalizePipeSettings(resourceRootPath, inferKind(resourceRootPath))

    internal fun readLocalizePipeSettings(resourceRootPath: String, kind: ResourceKind): LocalizePipeSettings =
        LocalizePipeSettingsStore.readScopeLenient(resourceRootPath, kind)

    /** Run the in-product locale readiness check without mutating project files. */
    fun checkLocaleReadiness(): List<LocaleIssue> {
        val options = ScanOptions(
            scope = ScanScope.WHOLE_PROJECT,
            includeAndroidResources = projectScanSettings.includeAndroidResources,
            includeComposeResources = projectScanSettings.includeComposeResources,
            includeIdenticalToBase = projectScanSettings.includeIdenticalToBase,
            trackSourceChanges = projectScanSettings.trackSourceChanges,
            currentModuleName = null,
        )
        val issues = scanner.scanLocaleReadiness(options)
        mutateState { copy(localeIssues = issues) }
        return issues
    }

    /**
     * Explicit per-root migration action. Never called automatically. Preserves the exact
     * internal settings key and all steering/hash entries; uses a durable journal for recovery.
     */
    fun migrateLocaleFolder(
        request: MigrationRequest,
        faultInjector: ((String) -> Unit)? = null,
    ): LocaleMigrationOutcome {
        val sourceDirPrefix = (
            request.resourceRootPath.replace('\\', '/').trimEnd('/') + "/" + request.sourceQualifier.trim('/')
        ).lowercase()
        val unsavedDocument = FileEditorManager.getInstance(project).openFiles.firstOrNull { file ->
            val path = file.path.replace('\\', '/').lowercase()
            path == sourceDirPrefix || path.startsWith("$sourceDirPrefix/") && run {
                val doc = FileDocumentManager.getInstance().getDocument(file)
                doc != null && FileDocumentManager.getInstance().isDocumentUnsaved(doc)
            }
        }
        if (unsavedDocument != null) {
            val blocked = LocaleMigrationOutcome.Blocked(
                "UNSAVED_DOCUMENTS",
                "Save or close unsaved documents under ${request.sourceQualifier} before migrating folder.",
            )
            mutateState { copy(lastMessage = "Migration blocked (UNSAVED_DOCUMENTS): save or close documents under ${request.sourceQualifier} first") }
            return blocked
        }
        val outcome = LocaleMigrationEngine.migrate(request, faultInjector)
        if (outcome is LocaleMigrationOutcome.Completed) {
            val root = LocalFileSystem.getInstance().refreshAndFindFileByPath(request.resourceRootPath)
            root?.refresh(false, true)
            VirtualFileManager.getInstance().syncRefresh()
            mutateState {
                copy(
                    lastMessage = "Migrated ${outcome.sourceQualifier} → ${outcome.targetQualifier} preserving '${outcome.preservedLocaleTag}'",
                    localeIssues = localeIssues.filterNot { issue ->
                        LocaleIssueProjector.normalizeResourceRootPath(issue.resourceRootPath) ==
                            LocaleIssueProjector.normalizeResourceRootPath(request.resourceRootPath) &&
                            issue.kind == request.kind && issue.profileId == request.profileId &&
                            (issue.qualifier == request.sourceQualifier || issue.qualifier == request.targetQualifier)
                    },
                )
            }
            scheduleRescan(60)
        } else if (outcome is LocaleMigrationOutcome.Blocked) {
            mutateState { copy(lastMessage = "Migration blocked (${outcome.code}): ${outcome.message}") }
        }
        return outcome
    }

    fun recoverLocaleMigrations(): List<RecoveryOutcome> {
        val results = mutableListOf<RecoveryOutcome>()
        for (target in snapshot().languageTargets) {
            val profile = ProjectLocaleProfiles.forProject(project, target.originKind)
            val outcome = LocaleMigrationEngine.recover(target.resourceRootPath, target.originKind, profile)
            if (outcome != RecoveryOutcome.NoJournal) results += outcome
        }
        return results
    }

    private fun inferKind(resourceRootPath: String): ResourceKind =
        if (resourceRootPath.replace('\\', '/').contains("composeResources")) ResourceKind.COMPOSE_RESOURCES else ResourceKind.ANDROID_RES

    private fun updateProgressIndicator(
        indicator: ProgressIndicator,
        phaseTitle: String,
        phaseLabel: String,
        processedCount: Int,
        phaseTotal: Int,
        completedWorkBefore: Int = 0,
        totalWork: Int = phaseTotal,
    ) {
        val safePhaseTotal = phaseTotal.coerceAtLeast(1)
        val safeTotalWork = totalWork.coerceAtLeast(1)
        val safeProcessed = processedCount.coerceIn(0, safePhaseTotal)
        val completed = (completedWorkBefore + safeProcessed).coerceAtMost(safeTotalWork)

        indicator.isIndeterminate = false
        indicator.text = phaseTitle
        indicator.text2 = "$phaseLabel $safeProcessed / $phaseTotal"
        indicator.fraction = completed.toDouble() / safeTotalWork.toDouble()
    }
}

data class ToolWindowUiState(
    val scanScope: ScanScope = ScanScope.WHOLE_PROJECT,
    val includeAndroidResources: Boolean = true,
    val includeComposeResources: Boolean = true,
    val deleteTargets: List<TranslationDeleteTarget> = emptyList(),
    val languageTargets: List<LanguageAddTarget> = emptyList(),
    val detectedLocales: Set<String> = emptySet(),
    val localeIssues: List<LocaleIssue> = emptyList(),
    val rows: List<StringEntryRow> = emptyList(),
    val selectedRowId: String? = null,
    val statusText: String = "Idle",
    val isBusy: Boolean = false,
    val lastMessage: String? = null,
    val activeOperation: UiOperation = UiOperation.IDLE,
    val progressCurrent: Int = 0,
    val progressTotal: Int = 0,
    val hasCompletedInitialScan: Boolean = false,
    val currentTokenSpeed: Float? = null,
    /** Model batches for this run: queued, loading, generating, done. Empty when idle. */
    val modelPlan: List<BatchState> = emptyList(),
)

enum class UiOperation(val displayName: String) {
    IDLE("Idle"),
    SCANNING("Scanning"),
    TRANSLATING("Translating"),
    APPLYING("Applying"),
}

private val LOG = Logger.getInstance(LocalizePipeToolWindowController::class.java)
