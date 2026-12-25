package de.aarondietz.localizepipe.vcs

import de.aarondietz.localizepipe.apply.LocaleFolderEditability
import de.aarondietz.localizepipe.model.LocaleIssue
import de.aarondietz.localizepipe.model.RowStatus
import de.aarondietz.localizepipe.model.ScanResult
import de.aarondietz.localizepipe.model.StringEntryRow

data class TranslationPreflightReport(
    val rows: List<StringEntryRow>,
    val issues: List<LocaleIssue>,
) {
    val isEmpty: Boolean get() = rows.isEmpty() && issues.isEmpty()
    val missingCount: Int get() = rows.count { it.status == RowStatus.MISSING }
    val sourceChangedCount: Int get() = rows.count { it.status == RowStatus.SOURCE_CHANGED }
    val identicalCount: Int get() = rows.count { it.status == RowStatus.IDENTICAL }
    val errorCount: Int get() = issues.size

    fun summaryText(): String = buildString {
        append("LocalizePipe found ")
        append(rows.size + issues.size)
        append(if (rows.size + issues.size == 1) " unfinished translation item" else " unfinished translation items")
        append(".")
        if (rows.isNotEmpty()) {
            append(" Missing: $missingCount, source changed: $sourceChangedCount, identical to base: $identicalCount.")
        }
        if (issues.isNotEmpty()) {
            append(" Blocking locale errors: $errorCount.")
        }
    }

    fun detailsText(): String = buildString {
        if (rows.isNotEmpty()) {
            appendLine("Translation rows:")
            for (row in rows) {
                appendLine("  [${row.status.preflightLabel()}] ${row.resourceRootPath} | ${row.originKind.name} | ${row.localeTag} | ${row.key}")
            }
        }
        if (issues.isNotEmpty()) {
            if (isNotEmpty()) appendLine()
            appendLine("Blocking locale errors:")
            for (issue in issues) {
                val scope = issue.internalLocaleTag?.takeIf { it.isNotBlank() }
                    ?: issue.qualifier?.takeIf { it.isNotBlank() }
                    ?: "(root-level)"
                val qualifier = issue.qualifier?.takeIf { it.isNotBlank() } ?: "(root-level)"
                appendLine("  [Error] ${issue.resourceRootPath} | ${issue.kind.name} | $scope | folder $qualifier | ${issue.code.name}: ${issue.message}")
            }
        }
    }.trimEnd()
}

private fun RowStatus.preflightLabel(): String = when (this) {
    RowStatus.MISSING -> "Missing"
    RowStatus.SOURCE_CHANGED -> "Source changed"
    RowStatus.IDENTICAL -> "Identical to base"
    else -> name
}

object TranslationPreflightEvaluator {
    private val unfinishedRowStatuses = setOf(RowStatus.MISSING, RowStatus.SOURCE_CHANGED, RowStatus.IDENTICAL)

    fun evaluate(
        scan: ScanResult,
        readinessIssues: List<LocaleIssue>,
        disabledAttribution: (LocaleIssue) -> Boolean = { false },
    ): TranslationPreflightReport {
        val rows = scan.rows
            .filter { it.status in unfinishedRowStatuses }
            .sortedWith(
                compareBy<StringEntryRow> { it.resourceRootPath }
                    .thenBy { it.originKind.name }
                    .thenBy { it.localeTag }
                    .thenBy { it.key }
                    .thenBy { it.id },
            )
        val issues = (scan.localeIssues + readinessIssues)
            .distinctBy { it.id }
            .filter { it.code in LocaleFolderEditability.applierBlockingIssueCodes }
            .filterNot(disabledAttribution)
            .sortedWith(
                compareBy<LocaleIssue> { it.resourceRootPath }
                    .thenBy { it.kind.name }
                    .thenBy { it.qualifier ?: "" }
                    .thenBy { it.code.name }
                    .thenBy { it.id },
            )
        return TranslationPreflightReport(rows, issues)
    }
}
