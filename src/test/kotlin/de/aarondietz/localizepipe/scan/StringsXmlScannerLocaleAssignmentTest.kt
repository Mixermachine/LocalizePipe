package de.aarondietz.localizepipe.scan

import de.aarondietz.localizepipe.testing.LocalVfsPlatformTestCase
import de.aarondietz.localizepipe.apply.LocaleMigrationEngine
import de.aarondietz.localizepipe.apply.MigrationPreviewResult
import de.aarondietz.localizepipe.apply.MigrationRequest
import de.aarondietz.localizepipe.model.FolderBinding
import de.aarondietz.localizepipe.model.LocaleIssue
import de.aarondietz.localizepipe.model.LocaleIssueCode
import de.aarondietz.localizepipe.model.LocaleIssueProjector
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.model.ScanOptions
import de.aarondietz.localizepipe.model.ScanScope
import de.aarondietz.localizepipe.ui.dialog.LanguageSettingsRow
import org.junit.Assert.*
import java.nio.file.Files
import java.nio.file.Path

class StringsXmlScannerLocaleAssignmentTest : LocalVfsPlatformTestCase() {
    private val baseXml = "<resources><string name=\"title\">Title</string></resources>\n"
    private val localizedXml = "<resources><string name=\"title\">Naslov</string></resources>\n"


    private fun addResource(relativeRoot: String, folder: String, content: String) {
        val suffix = if (folder == "values") "values/strings.xml" else "$folder/strings.xml"
        myFixture.addFileToProject("$relativeRoot/$suffix", content)
    }

    private fun options() = ScanOptions(
        scope = ScanScope.WHOLE_PROJECT,
        includeAndroidResources = true,
        includeComposeResources = true,
        includeIdenticalToBase = true,
        trackSourceChanges = true,
        currentModuleName = null,
    )

    private fun setLanguages(root: String, kind: ResourceKind, vararg keys: String, bindings: List<FolderBinding> = emptyList()) {
        val write = LocalizePipeSettingsStore.updateRootScope(root, kind) { scope ->
            scope.copy(
                languages = keys.associateWith { LanguageSettings(instructions = "preserve-$it") },
                folderBindings = bindings,
            )
        }
        assertTrue("settings write failed: $write", write is SettingsWriteResult.Ok)
    }

    fun testSingleRootLegacyWarningHasExactAbsoluteRootKindProfileQualifierAndIdentity() {
        addResource("app/src/main/res", "values", baseXml)
        addResource("app/src/main/res", "values-cnr", localizedXml)
        val androidRoot = rootPath("app/src/main/res")
        setLanguages(androidRoot, ResourceKind.ANDROID_RES, "cnr")

        val issues = StringsXmlScanner(project).scanLocaleReadiness(options())
        val legacy = issues.single { it.code == LocaleIssueCode.LEGACY_NEEDS_MIGRATION && it.qualifier == "values-cnr" }
        assertEquals(androidRoot, legacy.resourceRootPath)
        assertEquals(LocaleIssueProjector.normalizeResourceRootPath(androidRoot), legacy.resourceRootPath)
        assertEquals("res", legacy.rootRelativePath)
        assertEquals(ResourceKind.ANDROID_RES, legacy.kind)
        assertEquals("ANDROID_API_21", legacy.profileId)
        assertEquals("cnr", legacy.internalLocaleTag)
        assertEquals("cnr", legacy.targetInternalTag)
        assertEquals("values-b+sr+Latn+ME", legacy.canonicalQualifier)
        assertTrue(legacy.id.contains(legacy.resourceRootPath))
        assertTrue(legacy.id.contains("ANDROID_API_21"))
        assertTrue(legacy.id.contains("values-cnr"))
        assertTrue(legacy.id.contains("LEGACY_NEEDS_MIGRATION"))
        assertTrue(legacy.message.contains("values-b+sr+Latn+ME"))
        assertFalse(legacy.message.contains("unmeasured", ignoreCase = true))
        assertFalse(legacy.message.contains("not measured", ignoreCase = true))
        assertTrue(issues.none { it.resourceRootPath != androidRoot })
        assertTrue(issues.none { it.qualifier == "values-b+sr+Latn+ME" && it.code == LocaleIssueCode.LEGACY_NEEDS_MIGRATION })
    }

    fun testTwoSameBasenameAndroidRootsKeepDistinctIssueIdsAssignmentAndMigrationRoot() {
        val rootA = rootPath("app/src/main/res")
        val rootB = rootPath("feature/src/main/res")
        addResource("app/src/main/res", "values", baseXml)
        addResource("app/src/main/res", "values-cnr", localizedXml)
        addResource("feature/src/main/res", "values", baseXml)
        addResource("feature/src/main/res", "values-cnr", localizedXml)
        setLanguages(rootA, ResourceKind.ANDROID_RES, "cnr")
        setLanguages(rootB, ResourceKind.ANDROID_RES, "cnr")

        val issues = StringsXmlScanner(project).scanLocaleReadiness(options())
        val legacyA = issues.single { it.code == LocaleIssueCode.LEGACY_NEEDS_MIGRATION && it.qualifier == "values-cnr" && it.resourceRootPath == rootA }
        val legacyB = issues.single { it.code == LocaleIssueCode.LEGACY_NEEDS_MIGRATION && it.qualifier == "values-cnr" && it.resourceRootPath == rootB }
        assertEquals("res", legacyA.rootRelativePath)
        assertEquals("res", legacyB.rootRelativePath)
        assertNotEquals(legacyA.id, legacyB.id)
        assertEquals("cnr", legacyA.internalLocaleTag)
        assertEquals("cnr", legacyB.internalLocaleTag)
        assertEquals("values-b+sr+Latn+ME", legacyA.canonicalQualifier)
        assertEquals("values-b+sr+Latn+ME", legacyB.canonicalQualifier)

        val rowA = LanguageSettingsRow(
            localeTag = "cnr", displayName = "cnr", rootResourceRootPath = rootA,
            originKind = ResourceKind.ANDROID_RES, rootRelativePath = "res", internalLocaleTag = "cnr",
        )
        val rowB = rowA.copy(rootResourceRootPath = rootB)
        assertTrue(LocaleIssueProjector.matchesRow(legacyA, rowA.rootResourceRootPath, rowA.originKind, rowA.internalLocaleTag, rowA.localeTag))
        assertFalse(LocaleIssueProjector.matchesRow(legacyA, rowB.rootResourceRootPath, rowB.originKind, rowB.internalLocaleTag, rowB.localeTag))
        assertTrue(LocaleIssueProjector.matchesRow(legacyB, rowB.rootResourceRootPath, rowB.originKind, rowB.internalLocaleTag, rowB.localeTag))
        assertFalse(LocaleIssueProjector.matchesRow(legacyB, rowA.rootResourceRootPath, rowA.originKind, rowA.internalLocaleTag, rowA.localeTag))

        val previewA = LocaleMigrationEngine.preview(
            MigrationRequest(
                resourceRootPath = legacyA.resourceRootPath,
                kind = legacyA.kind,
                profileId = legacyA.profileId,
                sourceQualifier = legacyA.qualifier!!,
                targetQualifier = legacyA.canonicalQualifier!!,
                preservedLocaleTag = legacyA.targetInternalTag!!,
            ),
        )
        assertTrue("preview must use selected absolute root: $previewA", previewA is MigrationPreviewResult.Valid)
        assertEquals(rootPath("app/src/main/res/values-cnr"), (previewA as MigrationPreviewResult.Valid).preview.sourcePath.replace('\\', '/'))
        assertNotEquals(rootPath("feature/src/main/res/values-cnr"), previewA.preview.sourcePath.replace('\\', '/'))
    }

    fun testAndroidAndComposeSameQualifierAreClassifiedByKindProfile() {
        val androidRoot = rootPath("app/src/main/res")
        val composeRoot = rootPath("shared/src/commonMain/composeResources")
        addResource("app/src/main/res", "values", baseXml)
        addResource("app/src/main/res", "values-en-rGB", localizedXml)
        addResource("shared/src/commonMain/composeResources", "values", baseXml)
        addResource("shared/src/commonMain/composeResources", "values-en-rGB", localizedXml)
        setLanguages(
            androidRoot, ResourceKind.ANDROID_RES, "en-GB",
            bindings = listOf(FolderBinding(1, "b-en", "en-GB", "values-en-rGB", "en-GB", "op")),
        )
        setLanguages(composeRoot, ResourceKind.COMPOSE_RESOURCES, "en-GB")

        val issues = StringsXmlScanner(project).scanLocaleReadiness(options())
        val legacy = issues.filter { it.code == LocaleIssueCode.LEGACY_NEEDS_MIGRATION && it.qualifier == "values-en-rGB" }
        assertEquals(1, legacy.size)
        val issue = legacy.single()
        assertEquals(composeRoot, issue.resourceRootPath)
        assertEquals(ResourceKind.COMPOSE_RESOURCES, issue.kind)
        assertEquals("COMPOSE_1_10", issue.profileId)
        assertEquals("values-b+en+GB", issue.canonicalQualifier)
        assertTrue(issues.none { it.resourceRootPath == androidRoot && it.qualifier == "values-en-rGB" })

        val preview = LocaleMigrationEngine.preview(
            MigrationRequest(composeRoot, ResourceKind.COMPOSE_RESOURCES, "COMPOSE_1_10", "values-en-rGB", "values-b+en+GB", "en-GB"),
        )
        assertTrue("compose legacy migration target must be accepted: $preview", preview is MigrationPreviewResult.Valid)
        val composeRow = LanguageSettingsRow(
            localeTag = "en-GB", displayName = "en-GB", rootResourceRootPath = composeRoot,
            originKind = ResourceKind.COMPOSE_RESOURCES, rootRelativePath = "composeResources", internalLocaleTag = "en-GB",
        )
        val androidRow = composeRow.copy(rootResourceRootPath = androidRoot, originKind = ResourceKind.ANDROID_RES, rootRelativePath = "res")
        assertTrue(LocaleIssueProjector.matchesRow(issue, composeRow.rootResourceRootPath, composeRow.originKind, composeRow.internalLocaleTag, composeRow.localeTag))
        assertFalse(LocaleIssueProjector.matchesRow(issue, androidRow.rootResourceRootPath, androidRow.originKind, androidRow.internalLocaleTag, androidRow.localeTag))
    }

    fun testMalformedAndUnregisteredSpellingsAssignToExactFolderKindProfile() {
        val androidRoot = rootPath("app/src/main/res")
        val composeRoot = rootPath("shared/src/commonMain/composeResources")
        addResource("app/src/main/res", "values", baseXml)
        addResource("app/src/main/res", "values-en-GB", localizedXml)
        addResource("app/src/main/res", "values-b+en+GB", localizedXml)
        addResource("shared/src/commonMain/composeResources", "values", baseXml)
        addResource("shared/src/commonMain/composeResources", "values-b+en+GB", localizedXml)

        val issues = StringsXmlScanner(project).scanLocaleReadiness(options())
        val malformed = issues.single { it.code == LocaleIssueCode.SYNTAX_INVALID && it.qualifier == "values-en-GB" }
        assertEquals(androidRoot, malformed.resourceRootPath)
        assertEquals(ResourceKind.ANDROID_RES, malformed.kind)
        assertEquals("ANDROID_API_21", malformed.profileId)
        assertEquals("en-GB", malformed.internalLocaleTag)
        assertEquals("values-en-GB", malformed.candidateFolderForTest())

        val unregistered = issues.single { it.code == LocaleIssueCode.PLAY_UNVERIFIED && it.qualifier == "values-b+en+GB" }
        assertEquals(androidRoot, unregistered.resourceRootPath)
        assertEquals(ResourceKind.ANDROID_RES, unregistered.kind)
        assertEquals("ANDROID_API_21", unregistered.profileId)
        assertEquals("en-GB", unregistered.internalLocaleTag)
        assertEquals("values-en-rGB", unregistered.canonicalQualifier)
        assertTrue(issues.none { it.resourceRootPath == composeRoot && it.qualifier == "values-b+en+GB" && it.code == LocaleIssueCode.SYNTAX_INVALID })
        assertTrue(issues.none { it.resourceRootPath == composeRoot && it.qualifier == "values-b+en+GB" && it.code == LocaleIssueCode.PLAY_UNVERIFIED })
    }

    private fun LocaleIssue.candidateFolderForTest(): String? = qualifier

    fun testBindingConflictHasNoTranslatableFrenchRowAndAssignsExactRoot() {
        val androidRoot = rootPath("app/src/main/res")
        addResource("app/src/main/res", "values", baseXml)
        addResource("app/src/main/res", "values-fr", "<resources><string name=\"title\">Titre</string></resources>\n")
        addResource("app/src/main/res", "values-de", "<resources><string name=\"title\">Titel</string></resources>\n")
        val validDeBinding = FolderBinding(1, "ok-de", "de", "values-de", "de", "op")
        setLanguages(
            androidRoot, ResourceKind.ANDROID_RES, "fr", "de",
            bindings = listOf(FolderBinding(1, "bad", "de", "values-fr", "de", "op"), validDeBinding),
        )

        val scanner = StringsXmlScanner(project)
        val issues = scanner.scanLocaleReadiness(options())
        val invalid = issues.single { it.code == LocaleIssueCode.BINDING_INVALID && it.qualifier == "values-fr" }
        assertEquals(androidRoot, invalid.resourceRootPath)
        assertEquals(ResourceKind.ANDROID_RES, invalid.kind)
        assertEquals("ANDROID_API_21", invalid.profileId)
        assertEquals("fr", invalid.internalLocaleTag)
        assertEquals("fr", invalid.targetInternalTag)
        assertTrue(invalid.message.contains("values-fr"))
        assertTrue(invalid.message.contains("de"))
        assertTrue("French folder issue must match French row",
            LocaleIssueProjector.matchesRow(invalid, androidRoot, ResourceKind.ANDROID_RES, "fr", "fr", "values-fr"))
        assertFalse("French folder issue must never match German row",
            LocaleIssueProjector.matchesRow(invalid, androidRoot, ResourceKind.ANDROID_RES, "de", "de", "values-de"))
        val foreignIdentityCopy = invalid.copy(internalLocaleTag = "de", targetInternalTag = "fr")
        assertFalse("owner-scope guard must reject foreign binding identity on a French folder issue",
            LocaleIssueProjector.matchesRow(foreignIdentityCopy, androidRoot, ResourceKind.ANDROID_RES, "de", "de", "values-de"))
        assertEquals(listOf(validDeBinding), de.aarondietz.localizepipe.ui.dialog.explicitRemoveFolderBindings(
            listOf(FolderBinding(1, "bad", "de", "values-fr", "de", "op"), validDeBinding), "fr", invalid.qualifier,
        ))
        assertTrue(invalid.message.contains("Remove or explicitly rebind", ignoreCase = true) || invalid.message.contains("rebind", ignoreCase = true))

        val scan = scanner.scan(options())
        assertTrue("binding-invalid folder must not yield a French row", scan.rows.none { it.localeFilePath?.replace('\\', '/')?.contains("/values-fr/") == true })
        assertTrue(scan.rows.none { it.localeTag == "fr" })
        assertTrue(scan.rows.none { it.localeFilePath?.replace('\\', '/')?.contains("/values-de/") == true })
    }

    fun testDuplicateFoldersEmitPerFolderIssuesWithRelatedQualifiersAndSinglePrimary() {
        val androidRoot = rootPath("app/src/main/res")
        addResource("app/src/main/res", "values", baseXml)
        addResource("app/src/main/res", "values-b+sr+Latn+ME", localizedXml)
        addResource("app/src/main/res", "values-cnr", localizedXml)
        setLanguages(
            androidRoot, ResourceKind.ANDROID_RES, "cnr",
            bindings = listOf(FolderBinding(1, "bind", "sr-Latn-ME", "values-b+sr+Latn+ME", "cnr", "op")),
        )

        val issues = StringsXmlScanner(project).scanLocaleReadiness(options())
        val duplicateFolderIssues = issues.filter {
            it.code == LocaleIssueCode.CONFLICT && it.relatedQualifiers.isNotEmpty() && it.qualifier in setOf("values-b+sr+Latn+ME", "values-cnr")
        }
        // There may be duplicate-folder and duplicate-target conflict groups; each emitted per folder.
        val legacyConflicts = duplicateFolderIssues.filter { it.message.contains("internal locale 'cnr'") }
        assertTrue("expected duplicate-folder issues per folder: $duplicateFolderIssues", legacyConflicts.size >= 2)
        val forNew = legacyConflicts.first { it.qualifier == "values-b+sr+Latn+ME" }
        val forLegacy = legacyConflicts.first { it.qualifier == "values-cnr" }
        assertEquals(listOf("values-cnr"), forNew.relatedQualifiers)
        assertEquals(listOf("values-b+sr+Latn+ME"), forLegacy.relatedQualifiers)
        assertNotEquals(forNew.id, forLegacy.id)
        assertTrue(legacyConflicts.all { it.resourceRootPath == androidRoot })
        assertTrue(legacyConflicts.all { !it.qualifier!!.contains(",") })
    }

    fun testPreservedAliasKeysAttachToTheirIssuesAndProjectorRows() {
        data class Case(val relativeRoot: String, val folder: String, val aliasKey: String)
        val cases = listOf(
            Case("alias1/src/main/res", "values-cnr", "cnr-Latn"),
            Case("alias2/src/main/res", "values-cnr", "sr-ME"),
            Case("alias3/src/main/res", "values-b+cnr+Latn", "cnr-Latn"),
            Case("alias4/src/main/res", "values-he", "iw"),
        )
        for (case in cases) {
            addResource(case.relativeRoot, "values", baseXml)
            addResource(case.relativeRoot, case.folder, localizedXml)
            val root = rootPath(case.relativeRoot)
            setLanguages(root, ResourceKind.ANDROID_RES, case.aliasKey)
        }
        val issues = StringsXmlScanner(project).scanLocaleReadiness(options())
        for (case in cases) {
            val root = rootPath(case.relativeRoot)
            val issue = issues.first {
                it.resourceRootPath == root && it.qualifier == case.folder && it.code == LocaleIssueCode.LEGACY_NEEDS_MIGRATION
            }
            assertEquals("issue must carry preserved alias for ${case.folder}", case.aliasKey, issue.internalLocaleTag)
            assertEquals(case.aliasKey, issue.targetInternalTag)
            assertTrue(
                "alias row must match issue: $issue",
                LocaleIssueProjector.matchesRow(issue, root, ResourceKind.ANDROID_RES, case.aliasKey, case.aliasKey),
            )
            val otherRoot = cases.first { it !== case }.let { rootPath(it.relativeRoot) }
            assertFalse(LocaleIssueProjector.matchesRow(issue, otherRoot, ResourceKind.ANDROID_RES, case.aliasKey, case.aliasKey))
        }
    }

    fun testDuplicateTargetConflictsCarryPerFolderIdentityAndMatchRows() {
        val relativeRoot = "duptarget/src/main/res"
        val root = rootPath(relativeRoot)
        addResource(relativeRoot, "values", baseXml)
        addResource(relativeRoot, "values-cnr", localizedXml)
        addResource(relativeRoot, "values-b+cnr+Latn", localizedXml)
        setLanguages(root, ResourceKind.ANDROID_RES, "cnr", "cnr-Latn")
        val scanner = StringsXmlScanner(project)
        val issues = scanner.scanLocaleReadiness(options()) + scanner.scan(options()).localeIssues
        val duplicateTargets = issues.filter {
            it.resourceRootPath == root && it.code == LocaleIssueCode.CONFLICT &&
                it.message.contains("maps to canonical target") && it.qualifier in setOf("values-cnr", "values-b+cnr+Latn")
        }.distinctBy { it.id }
        assertEquals("expected per-folder duplicate-target issues: $duplicateTargets", 2, duplicateTargets.size)
        val forCnr = duplicateTargets.single { it.qualifier == "values-cnr" }
        val forAlt = duplicateTargets.single { it.qualifier == "values-b+cnr+Latn" }
        assertEquals("cnr", forCnr.internalLocaleTag)
        assertEquals("cnr", forCnr.targetInternalTag)
        assertEquals("cnr-Latn", forAlt.internalLocaleTag)
        assertEquals("cnr-Latn", forAlt.targetInternalTag)
        assertEquals("values-b+sr+Latn+ME", forCnr.canonicalQualifier)
        assertEquals(listOf("values-b+cnr+Latn"), forCnr.relatedQualifiers)
        assertTrue(LocaleIssueProjector.matchesRow(forCnr, root, ResourceKind.ANDROID_RES, "cnr", "cnr", "values-cnr"))
        assertTrue(LocaleIssueProjector.matchesRow(forAlt, root, ResourceKind.ANDROID_RES, "cnr-Latn", "cnr-Latn", "values-b+cnr+Latn"))
        assertFalse(LocaleIssueProjector.matchesRow(forCnr, root, ResourceKind.COMPOSE_RESOURCES, "cnr", "cnr"))
        assertTrue("duplicate-target folders must not emit operable rows for the conflicted identity",
            scanner.scan(options()).rows.none { it.resourceRootPath == root })
    }

    fun testMergedScanAndReadinessDeduplicateConflictAndOrphanIssuesById() {
        val dupRelative = "dedup/src/main/res"
        val dupRoot = rootPath(dupRelative)
        addResource(dupRelative, "values", baseXml)
        addResource(dupRelative, "values-cnr", localizedXml)
        addResource(dupRelative, "values-b+sr+Latn+ME", localizedXml)
        setLanguages(
            dupRoot, ResourceKind.ANDROID_RES, "cnr",
            bindings = listOf(FolderBinding(1, "bind", "sr-Latn-ME", "values-b+sr+Latn+ME", "cnr", "op")),
        )
        val orphanRelative = "dedup-orphan/src/main/res"
        val orphanRoot = rootPath(orphanRelative)
        addResource(orphanRelative, "values-cnr", localizedXml)
        setLanguages(orphanRoot, ResourceKind.ANDROID_RES, "cnr")

        val scanner = StringsXmlScanner(project)
        val scanIssues = scanner.scan(options()).localeIssues
        val readinessIssues = scanner.scanLocaleReadiness(options())
        val merged = (scanIssues + readinessIssues).distinctBy { it.id }

        val rawDuplicates = (scanIssues + readinessIssues).filter {
            it.resourceRootPath == dupRoot && it.code == LocaleIssueCode.CONFLICT &&
                it.message.contains("resolves to internal locale 'cnr'")
        }
        assertEquals("each producer emits duplicate-folder issues for both folders", 4, rawDuplicates.size)
        val dedupedDuplicates = merged.filter {
            it.resourceRootPath == dupRoot && it.code == LocaleIssueCode.CONFLICT &&
                it.message.contains("resolves to internal locale 'cnr'")
        }
        assertEquals("merged banner state must count one issue per conflicted folder", 2, dedupedDuplicates.size)
        assertEquals(setOf("values-cnr", "values-b+sr+Latn+ME"), dedupedDuplicates.mapNotNull { it.qualifier }.toSet())
        val dedupedTargets = merged.filter {
            it.resourceRootPath == dupRoot && it.code == LocaleIssueCode.CONFLICT &&
                it.message.contains("maps to canonical target")
        }
        assertEquals(2, dedupedTargets.size)

        val rawOrphans = (scanIssues + readinessIssues).filter {
            it.resourceRootPath == orphanRoot && it.code == LocaleIssueCode.ORPHAN_LOCALE_FOLDER
        }
        assertEquals("both producers emit an orphan issue for the folder", 2, rawOrphans.size)
        val dedupedOrphans = merged.filter {
            it.resourceRootPath == orphanRoot && it.code == LocaleIssueCode.ORPHAN_LOCALE_FOLDER
        }
        assertEquals("merged banner state must count one orphan issue", 1, dedupedOrphans.size)
        assertEquals("cnr", dedupedOrphans.single().internalLocaleTag)
    }

    fun testOrphanAndStaleBindingIssuesAttachToCorrectRootFolder() {
        val androidRoot = rootPath("app/src/main/res")
        addResource("app/src/main/res", "values-cnr", localizedXml)
        setLanguages(
            androidRoot, ResourceKind.ANDROID_RES, "cnr",
            bindings = listOf(FolderBinding(1, "stale", "sr-Latn-ME", "values-cnr", "cnr", "op")),
        )
        val issues = StringsXmlScanner(project).scanLocaleReadiness(options())
        val orphan = issues.single { it.code == LocaleIssueCode.ORPHAN_LOCALE_FOLDER && it.qualifier == "values-cnr" }
        assertEquals(androidRoot, orphan.resourceRootPath)
        assertEquals("res", orphan.rootRelativePath)
        assertEquals(ResourceKind.ANDROID_RES, orphan.kind)
        assertEquals("ANDROID_API_21", orphan.profileId)
        val headerIssues = issues.filter { it.code == LocaleIssueCode.ORPHAN_LOCALE_FOLDER && it.message.contains("no base values") }
        assertTrue(headerIssues.isNotEmpty())
        assertTrue(headerIssues.all { it.resourceRootPath == androidRoot && it.qualifier == "values-cnr" })
    }


}
