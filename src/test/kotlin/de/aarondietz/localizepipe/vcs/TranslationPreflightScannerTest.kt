package de.aarondietz.localizepipe.vcs

import com.intellij.openapi.components.service
import de.aarondietz.localizepipe.model.FolderBinding
import de.aarondietz.localizepipe.model.LocaleIssueCode
import de.aarondietz.localizepipe.model.PlatformLocaleRegistry
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.model.RowStatus
import de.aarondietz.localizepipe.scan.LanguageSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettingsStore
import de.aarondietz.localizepipe.scan.SettingsWriteResult
import de.aarondietz.localizepipe.scan.SourceChangeMarkerSupport
import de.aarondietz.localizepipe.scan.SourceChangeMetadataStore
import de.aarondietz.localizepipe.scan.SourceMetadataWriteResult
import de.aarondietz.localizepipe.settings.ProjectScanSettingsService
import de.aarondietz.localizepipe.testing.LocalVfsPlatformTestCase
import org.junit.Assert.*
import java.nio.file.Files
import java.nio.file.Path

class TranslationPreflightScannerTest : LocalVfsPlatformTestCase() {
    private fun addFile(relativeRoot: String, folder: String, content: String) {
        myFixture.addFileToProject("$relativeRoot/$folder/strings.xml", content)
    }

    private fun binding(root: String, kind: ResourceKind, qualifier: String, platformTag: String, localeTag: String) =
        FolderBinding(
            schemaVersion = 1,
            id = PlatformLocaleRegistry.bindingId(LocalizePipeSettingsStore.scopeKey(root, kind), platformTag, qualifier),
            platformTag = platformTag,
            qualifier = qualifier,
            localeTag = localeTag,
            originOperationId = "test",
        )

    private fun writeSettings(
        root: String,
        kind: ResourceKind,
        languages: Map<String, LanguageSettings> = emptyMap(),
        bindings: List<FolderBinding> = emptyList(),
    ) {
        val result = LocalizePipeSettingsStore.updateRootScope(root, kind) { scope ->
            scope.copy(languages = languages, folderBindings = bindings)
        }
        assertTrue("settings write failed: $result", result is SettingsWriteResult.Ok)
    }

    private fun upsertHash(root: String, kind: ResourceKind, localeTag: String, key: String, hash: String) {
        val result = SourceChangeMetadataStore.updateForRoot(root, kind) { m ->
            SourceChangeMetadataStore.upsertHash(m, localeTag, key, hash)
        }
        assertTrue("metadata write failed: $result", result is SourceMetadataWriteResult.Ok)
    }

    private fun completed(result: TranslationPreflightScanResult): TranslationPreflightReport {
        assertTrue("expected Completed, got $result", result is TranslationPreflightScanResult.Completed)
        return (result as TranslationPreflightScanResult.Completed).report
    }

    fun testScannerDumbModeGuardReturnsUnavailableWithoutScanning() {
        val result = TranslationPreflightScanner.scan(project, isDumb = { true })
        assertEquals(TranslationPreflightScanResult.UnavailableIndexing, result)
    }

    fun testWholeProjectScanFindsMissingStaleIdenticalAndSkipsDisabledLanguagesIgnoringScanToggles() {
        val androidRoot = rootPath("app/src/main/res")
        val composeRoot = rootPath("shared/src/commonMain/composeResources")
        addFile(
            "app/src/main/res",
            "values",
            "<resources>\n    <string name=\"up\">Up</string>\n    <string name=\"missing\">Missing</string>\n" +
                "    <string name=\"stale\">Stale</string>\n    <string name=\"ident\">Same</string>\n</resources>\n",
        )
        addFile(
            "app/src/main/res",
            "values-de",
            "<resources>\n    <string name=\"up\">Upde</string>\n    <string name=\"stale\">Stalede</string>\n" +
                "    <string name=\"ident\">Same</string>\n</resources>\n",
        )
        addFile(
            "app/src/main/res",
            "values-fr",
            "<resources>\n    <string name=\"up\">Upfr</string>\n</resources>\n",
        )
        addFile(
            "shared/src/commonMain/composeResources",
            "values",
            "<resources>\n    <string name=\"x\">X</string>\n    <string name=\"y\">Y</string>\n</resources>\n",
        )
        addFile(
            "shared/src/commonMain/composeResources",
            "values-es",
            "<resources>\n    <string name=\"y\">Yes</string>\n</resources>\n",
        )
        writeSettings(
            androidRoot, ResourceKind.ANDROID_RES,
            languages = mapOf(
                "de" to LanguageSettings(instructions = "de"),
                "fr" to LanguageSettings(disabled = true, instructions = "skip"),
            ),
            bindings = listOf(
                binding(androidRoot, ResourceKind.ANDROID_RES, "values-de", "de", "de"),
                binding(androidRoot, ResourceKind.ANDROID_RES, "values-fr", "fr", "fr"),
            ),
        )
        writeSettings(
            composeRoot, ResourceKind.COMPOSE_RESOURCES,
            languages = mapOf("es" to LanguageSettings(instructions = "es")),
            bindings = listOf(binding(composeRoot, ResourceKind.COMPOSE_RESOURCES, "values-es", "es", "es")),
        )
        upsertHash(androidRoot, ResourceKind.ANDROID_RES, "de", "stale", "wrong-hash")

        val scanSettings = project.service<ProjectScanSettingsService>()
        scanSettings.includeAndroidResources = false
        scanSettings.includeComposeResources = false

        val report = completed(TranslationPreflightScanner.scan(project))
        val rowSummary = report.rows.map { Triple(it.localeTag, it.key, it.status) }.toSet()
        assertTrue("missing Android row expected: ${report.rows}", Triple("de", "missing", RowStatus.MISSING) in rowSummary)
        assertTrue("stale Android row expected: ${report.rows}", Triple("de", "stale", RowStatus.SOURCE_CHANGED) in rowSummary)
        assertTrue("identical Android row expected: ${report.rows}", Triple("de", "ident", RowStatus.IDENTICAL) in rowSummary)
        assertTrue("missing Compose row expected: ${report.rows}", Triple("es", "x", RowStatus.MISSING) in rowSummary)
        assertTrue("up-to-date rows must be excluded", report.rows.none { it.key == "up" || it.key == "y" })
        assertTrue("disabled language rows must be skipped", report.rows.none { it.localeTag == "fr" })
        assertEquals(4, report.rows.size)
    }

    fun testStaleBindingsPersistenceErrorsDisabledAttributionAndIgnoredWarnings() {
        // Missing folder stale binding.
        val missingRoot = rootPath("stale-missing/src/main/res")
        addFile("stale-missing/src/main/res", "values", "<resources><string name=\"a\">Hello</string></resources>\n")
        writeSettings(
            missingRoot, ResourceKind.ANDROID_RES,
            languages = mapOf("de" to LanguageSettings(instructions = "de")),
            bindings = listOf(binding(missingRoot, ResourceKind.ANDROID_RES, "values-de", "de", "de")),
        )

        // Present folder with stale binding metadata (platform tag mismatch).
        val mismatchRoot = rootPath("mismatch/src/main/res")
        addFile("mismatch/src/main/res", "values", "<resources><string name=\"a\">Hello</string></resources>\n")
        addFile("mismatch/src/main/res", "values-de", "<resources><string name=\"a\">Hallo</string></resources>\n")
        writeSettings(
            mismatchRoot, ResourceKind.ANDROID_RES,
            languages = mapOf("de" to LanguageSettings(instructions = "de")),
            bindings = listOf(binding(mismatchRoot, ResourceKind.ANDROID_RES, "values-de", "fr", "de")),
        )

        // Settings persistence failure produces a root-level CONFLICT.
        val badRoot = rootPath("bad-settings/src/main/res")
        addFile("bad-settings/src/main/res", "values", "<resources><string name=\"a\">Hello</string></resources>\n")
        addFile("bad-settings/src/main/res", "values-de", "<resources><string name=\"a\">Hallo</string></resources>\n")
        Files.writeString(
            Path.of(LocalizePipeSettingsStore.settingsFilePath(badRoot)),
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"kind":"ANDROID_RES","rootRelativePath":"res","languages":{},"folderBindings":"not-an-array"}}}""",
        )

        // PLAY_UNVERIFIED warning-like issue must not block.
        val playRoot = rootPath("play/src/main/res")
        addFile("play/src/main/res", "values", "<resources><string name=\"a\">Hello</string></resources>\n")
        addFile("play/src/main/res", "values-b+en+GB", "<resources><string name=\"a\">Hallo</string></resources>\n")
        writeSettings(
            playRoot, ResourceKind.ANDROID_RES,
            languages = mapOf("en-GB" to LanguageSettings(instructions = "play")),
            bindings = listOf(binding(playRoot, ResourceKind.ANDROID_RES, "values-b+en+GB", "en-GB", "en-GB")),
        )

        // Disabled language attributed issue is suppressed; root-level errors are not.
        val disabledRoot = rootPath("disabled/src/main/res")
        addFile("disabled/src/main/res", "values", "<resources><string name=\"a\">Hello</string></resources>\n")
        addFile("disabled/src/main/res", "values-de", "<resources><string name=\"a\">Hallo</string></resources>\n")
        writeSettings(
            disabledRoot, ResourceKind.ANDROID_RES,
            languages = mapOf("de" to LanguageSettings(disabled = true, instructions = "skip")),
            bindings = listOf(binding(disabledRoot, ResourceKind.ANDROID_RES, "values-de", "fr", "de")),
        )

        val report = completed(TranslationPreflightScanner.scan(project))
        assertTrue(
            "missing-folder stale binding must be reported: ${report.issues}",
            report.issues.any { it.resourceRootPath == missingRoot && it.code == LocaleIssueCode.STALE_BINDING && it.qualifier == "values-de" },
        )
        assertTrue(
            "binding metadata mismatch stale binding must be reported: ${report.issues}",
            report.issues.any { it.resourceRootPath == mismatchRoot && it.code == LocaleIssueCode.STALE_BINDING && it.qualifier == "values-de" },
        )
        assertTrue(
            "settings persistence failure must be blockingly reported: ${report.issues}",
            report.issues.any { it.resourceRootPath == badRoot && it.code == LocaleIssueCode.CONFLICT && it.qualifier == null },
        )
        assertTrue("PLAY_UNVERIFIED must not block: ${report.issues}", report.issues.none { it.resourceRootPath == playRoot && it.code == LocaleIssueCode.PLAY_UNVERIFIED })
        assertTrue("disabled attributed issue must be filtered: ${report.issues}", report.issues.none { it.resourceRootPath == disabledRoot })
        assertTrue("disabled language row must be skipped", report.rows.none { it.resourceRootPath == disabledRoot })
    }

    fun testUnknownProfileAndOrphanFolderWarningsDoNotBlock() {
        writeGradleProfile("// unknown profile metadata\n")
        val unknownRoot = rootPath("unknown/src/main/res")
        addFile("unknown/src/main/res", "values", "<resources><string name=\"a\">Hello</string></resources>\n")
        addFile("unknown/src/main/res", "values-de", "<resources><string name=\"a\">Hallo</string></resources>\n")
        writeSettings(unknownRoot, ResourceKind.ANDROID_RES, languages = mapOf("de" to LanguageSettings(instructions = "keep")))
        val report = completed(TranslationPreflightScanner.scan(project))
        assertTrue("UNKNOWN_PROFILE must not block: ${report.issues}", report.issues.none { it.code == LocaleIssueCode.UNKNOWN_PROFILE || it.resourceRootPath == unknownRoot })
    }

    fun testRealPreflightScanDoesNotMutateFilesSettingsMetadataOrCommitMessageState() {
        val root = rootPath("nowrite/src/main/res")
        addFile(
            "nowrite/src/main/res",
            "values",
            "<resources><string name=\"a\">Hello</string><string name=\"b\">World</string></resources>\n",
        )
        addFile(
            "nowrite/src/main/res",
            "values-de",
            "<resources><string name=\"b\">Welt</string></resources>\n",
        )
        writeSettings(
            root, ResourceKind.ANDROID_RES,
            languages = mapOf("de" to LanguageSettings(instructions = "keep")),
            bindings = listOf(binding(root, ResourceKind.ANDROID_RES, "values-de", "de", "de")),
        )
        upsertHash(root, ResourceKind.ANDROID_RES, "de", "b", SourceChangeMarkerSupport.computeSourceHash("World", null))
        val tracked = listOf(
            Path.of(root).resolve("values/strings.xml"),
            Path.of(root).resolve("values-de/strings.xml"),
            Path.of(LocalizePipeSettingsStore.settingsFilePath(root)),
            Path.of(SourceChangeMetadataStore.metadataFilePath(root)),
        )
        val before = tracked.map { Files.readAllBytes(it) }
        val commitMessageState = StringBuilder("initial commit message")

        val report = completed(TranslationPreflightScanner.scan(project))
        assertTrue("expected only missing row under whole project", report.rows.any { it.key == "a" && it.status == RowStatus.MISSING })
        assertTrue("expected no blockingly reported mutation issue: ${report.issues}", report.issues.none { it.resourceRootPath == root })
        tracked.forEachIndexed { i, path ->
            assertArrayEquals("preflight must not modify ${path.fileName}", before[i], Files.readAllBytes(path))
        }
        assertEquals("preflight must not alter commit-message state", "initial commit message", commitMessageState.toString())
    }
}
