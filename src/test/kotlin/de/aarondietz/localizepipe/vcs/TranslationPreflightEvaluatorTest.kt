package de.aarondietz.localizepipe.vcs

import de.aarondietz.localizepipe.apply.LocaleFolderEditability
import de.aarondietz.localizepipe.model.LocaleIssue
import de.aarondietz.localizepipe.model.LocaleIssueCode
import de.aarondietz.localizepipe.model.LocaleIssueSeverity
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.model.RowStatus
import de.aarondietz.localizepipe.model.ScanResult
import de.aarondietz.localizepipe.model.StringEntryRow
import org.junit.Assert.*
import org.junit.Test

class TranslationPreflightEvaluatorTest {
    private fun row(
        status: RowStatus,
        key: String = "key",
        locale: String = "de",
        root: String = "/root/res",
        kind: ResourceKind = ResourceKind.ANDROID_RES,
    ) = StringEntryRow(
        id = "$root|$locale|$key|${status.name}",
        key = key,
        baseText = "Base",
        localizedText = if (status == RowStatus.MISSING) null else "Lokal",
        proposedText = null,
        localeTag = locale,
        localeQualifierRaw = locale,
        localeFilePath = "$root/values-$locale/strings.xml",
        resourceRootPath = root,
        moduleName = null,
        originKind = kind,
        status = status,
        rootRelativePath = if (kind == ResourceKind.ANDROID_RES) "res" else "composeResources",
        internalLocaleTag = locale,
    )

    private fun issue(
        code: LocaleIssueCode,
        id: String = "issue-${code.name}",
        severity: LocaleIssueSeverity = LocaleIssueSeverity.BLOCKING,
        root: String = "/root/res",
        kind: ResourceKind = ResourceKind.ANDROID_RES,
        qualifier: String? = "values-de",
        internal: String? = "de",
    ) = LocaleIssue(
        id = id,
        code = code,
        severity = severity,
        resourceRootPath = root,
        rootRelativePath = "res",
        profileId = "ANDROID_API_21",
        kind = kind,
        qualifier = qualifier,
        internalLocaleTag = internal,
        platformTag = null,
        canonicalQualifier = null,
        message = "message-${code.name}",
    )

    @Test
    fun includesMissingStaleAndIdenticalRowsOnly() {
        val scan = ScanResult(
            rows = listOf(
                row(RowStatus.UP_TO_DATE, key = "up"),
                row(RowStatus.READY, key = "ready"),
                row(RowStatus.ERROR, key = "error"),
                row(RowStatus.MISSING, key = "missing"),
                row(RowStatus.SOURCE_CHANGED, key = "stale"),
                row(RowStatus.IDENTICAL, key = "identical"),
            ),
            detectedLocales = setOf("de"),
        )
        val report = TranslationPreflightEvaluator.evaluate(scan, emptyList())
        assertFalse(report.isEmpty)
        assertEquals(listOf("identical", "missing", "stale"), report.rows.map { it.key })
        assertEquals(1, report.missingCount)
        assertEquals(1, report.sourceChangedCount)
        assertEquals(1, report.identicalCount)
        assertEquals(0, report.errorCount)
        assertTrue(report.summaryText().contains("Missing: 1"))
        assertTrue(report.summaryText().contains("source changed: 1"))
        assertTrue(report.summaryText().contains("identical to base: 1"))
    }

    @Test
    fun includesSharedBlockerCodesAndExcludesWarningsAndUnknownProfile() {
        val blockers = LocaleFolderEditability.applierBlockingIssueCodes
        assertEquals(
            setOf(
                LocaleIssueCode.SYNTAX_INVALID, LocaleIssueCode.UNKNOWN_TAG,
                LocaleIssueCode.UNBOUND_FOLDER, LocaleIssueCode.CONFLICT,
                LocaleIssueCode.BINDING_INVALID, LocaleIssueCode.STALE_BINDING,
            ),
            blockers,
        )
        val issues = blockers.map { issue(it, id = "b-${it.name}") } + listOf(
            issue(LocaleIssueCode.LEGACY_NEEDS_MIGRATION, id = "w-legacy", severity = LocaleIssueSeverity.WARNING),
            issue(LocaleIssueCode.PLAY_UNVERIFIED, id = "w-play"),
            issue(LocaleIssueCode.PLAY_REJECTED, id = "w-play-rej"),
            issue(LocaleIssueCode.RUNTIME_UNVERIFIED, id = "w-runtime"),
            issue(LocaleIssueCode.RUNTIME_MISMATCH, id = "w-runtime-mismatch"),
            issue(LocaleIssueCode.UNKNOWN_PROFILE, id = "w-profile"),
            issue(LocaleIssueCode.ORPHAN_LOCALE_FOLDER, id = "w-orphan", severity = LocaleIssueSeverity.WARNING),
        )
        val report = TranslationPreflightEvaluator.evaluate(
            ScanResult(emptyList(), emptySet(), issues),
            readinessIssues = emptyList(),
        )
        assertEquals(blockers.map { "b-${it.name}" }.sorted(), report.issues.map { it.id }.sorted())
        assertTrue(report.rows.isEmpty())
        assertEquals(blockers.size, report.errorCount)
    }

    @Test
    fun mergesReadinessIssuesDistinctByIdAndFiltersDisabledAttribution() {
        val shared = issue(LocaleIssueCode.STALE_BINDING, id = "shared")
        val readinessOnly = issue(LocaleIssueCode.STALE_BINDING, id = "readiness-only", qualifier = null, internal = null)
        val disabled = issue(LocaleIssueCode.CONFLICT, id = "disabled-language", internal = "fr")
        val scan = ScanResult(emptyList(), emptySet(), listOf(shared, disabled))
        val report = TranslationPreflightEvaluator.evaluate(
            scan = scan,
            readinessIssues = listOf(shared, readinessOnly),
            disabledAttribution = { it.id == disabled.id },
        )
        assertEquals(listOf("readiness-only", "shared"), report.issues.map { it.id }.sorted())
    }

    @Test
    fun formatsNullQualifierAndKeySafelyAndSortsDeterministically() {
        val rootIssue = issue(
            LocaleIssueCode.CONFLICT,
            id = "settings-invalid",
            qualifier = null,
            internal = null,
        )
        val row = row(RowStatus.MISSING, key = "title")
        val report = TranslationPreflightEvaluator.evaluate(
            ScanResult(listOf(row), emptySet(), listOf(rootIssue)),
            emptyList(),
        )
        val details = report.detailsText()
        assertTrue(details.contains("(root-level)"))
        assertTrue(details.contains("title"))
        assertTrue(details.contains("CONFLICT"))
        assertTrue(report.summaryText().startsWith("LocalizePipe found 2 unfinished translation items."))
    }
}
