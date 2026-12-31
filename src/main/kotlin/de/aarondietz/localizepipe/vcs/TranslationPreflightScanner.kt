package de.aarondietz.localizepipe.vcs

import com.intellij.openapi.project.DumbService
import com.intellij.openapi.project.Project
import de.aarondietz.localizepipe.model.LocaleIssue
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.model.ScanOptions
import de.aarondietz.localizepipe.model.ScanScope
import de.aarondietz.localizepipe.scan.LocalizePipeSettingsStore
import de.aarondietz.localizepipe.scan.SettingsReadResult
import de.aarondietz.localizepipe.scan.StringsXmlScanner

sealed class TranslationPreflightScanResult {
    data class Completed(val report: TranslationPreflightReport) : TranslationPreflightScanResult()
    data object UnavailableIndexing : TranslationPreflightScanResult()
}

object TranslationPreflightScanner {
    fun preflightOptions(): ScanOptions = ScanOptions(
        scope = ScanScope.WHOLE_PROJECT,
        includeAndroidResources = true,
        includeComposeResources = true,
        includeIdenticalToBase = true,
        trackSourceChanges = true,
        currentModuleName = null,
    )

    fun scan(
        project: Project,
        shouldCancel: () -> Boolean = { false },
        onStatus: (String) -> Unit = {},
        isDumb: (Project) -> Boolean = { DumbService.isDumb(it) },
    ): TranslationPreflightScanResult {
        if (isDumb(project)) return TranslationPreflightScanResult.UnavailableIndexing
        val scanner = StringsXmlScanner(project)
        val options = preflightOptions()
        onStatus("Scanning translation rows...")
        val scan = scanner.scan(options, shouldCancel)
        if (shouldCancel()) throw com.intellij.openapi.progress.ProcessCanceledException()
        onStatus("Checking locale readiness...")
        val readinessIssues = scanner.scanLocaleReadiness(options, shouldCancel)
        if (shouldCancel()) throw com.intellij.openapi.progress.ProcessCanceledException()
        val report = TranslationPreflightEvaluator.evaluate(
            scan = scan,
            readinessIssues = readinessIssues,
            disabledAttribution = disabledAttribution(),
        )
        return TranslationPreflightScanResult.Completed(report)
    }

    private fun disabledAttribution(): (LocaleIssue) -> Boolean {
        data class DisabledScope(val disabledTags: Set<String>, val disabledQualifiers: Set<String>)
        val cache = mutableMapOf<Pair<String, ResourceKind>, DisabledScope?>()
        fun normalize(tag: String): String = tag.trim().replace('_', '-').lowercase()
        fun scopeFor(issue: LocaleIssue): DisabledScope? = cache.getOrPut(issue.resourceRootPath to issue.kind) {
            val read = LocalizePipeSettingsStore.loadForRoot(issue.resourceRootPath, issue.kind)
            if (read !is SettingsReadResult.Ok) {
                null
            } else {
                val disabledTags = read.scope.languages.entries
                    .filter { it.value.disabled }
                    .map { normalize(it.key) }
                    .toSet()
                val disabledQualifiers = read.scope.folderBindings
                    .filter { normalize(it.localeTag) in disabledTags }
                    .map { it.qualifier.lowercase() }
                    .toSet()
                DisabledScope(disabledTags, disabledQualifiers)
            }
        }
        return disabled@{ issue ->
            val scope = scopeFor(issue) ?: return@disabled false
            val tag = issue.internalLocaleTag?.takeIf { it.isNotBlank() }?.let(::normalize)
            val qualifier = issue.qualifier?.lowercase()
            (tag != null && tag in scope.disabledTags) ||
                (qualifier != null && qualifier in scope.disabledQualifiers)
        }
    }
}
