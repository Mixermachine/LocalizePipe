package de.aarondietz.localizepipe.apply

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.components.service
import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.openapi.vfs.VfsUtil
import de.aarondietz.localizepipe.model.FolderBinding
import de.aarondietz.localizepipe.model.LocaleIssueCode
import de.aarondietz.localizepipe.model.PlatformLocaleRegistry
import de.aarondietz.localizepipe.model.ProjectLocaleProfiles
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.scan.LanguageSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettingsStore
import de.aarondietz.localizepipe.scan.SettingsReadResult
import de.aarondietz.localizepipe.scan.SettingsWriteResult
import de.aarondietz.localizepipe.settings.ProjectScanSettingsService
import de.aarondietz.localizepipe.testing.LocalVfsPlatformTestCase
import org.junit.Assert.*
import java.nio.file.Files
import java.nio.file.Path

class SourceOrderSyncManagerTest : LocalVfsPlatformTestCase() {
    private val base = "<resources>\n    <string name=\"a\">A</string>\n    <string name=\"b\">B</string>\n</resources>\n"
    private val reversed = "<resources>\n    <string name=\"b\">Btr</string>\n    <string name=\"a\">Atr</string>\n</resources>\n"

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

    private fun readSettings(root: String, kind: ResourceKind): LocalizePipeSettings {
        val read = LocalizePipeSettingsStore.loadForRoot(root, kind)
        assertTrue("settings load failed: $read", read is SettingsReadResult.Ok)
        val ok = read as SettingsReadResult.Ok
        return LocalizePipeSettings(ok.scope.languages, ok.scope.folderBindings, ok.scope.kind, ok.scope.rootRelativePath, ok.document.rootScopes)
    }

    private fun file(root: String, folder: String): Path = Path.of(root).resolve(folder).resolve("strings.xml")

    fun testSyncAllReordersAndroidAndComposeIgnoringScanTogglesAndIsIdempotent() {
        val androidRoot = rootPath("app/src/main/res")
        val composeRoot = rootPath("shared/src/commonMain/composeResources")
        addFile("app/src/main/res", "values", base)
        addFile(
            "app/src/main/res",
            "values-de",
            "<resources>\n    <string name=\"b\">Bde</string>\n    <string name=\"a\">Ade</string>\n    <string name=\"extra\">Extra</string>\n</resources>\n",
        )
        addFile("shared/src/commonMain/composeResources", "values", base)
        addFile("shared/src/commonMain/composeResources", "values-fr", "<resources>\n    <string name=\"b\">Bfr</string>\n    <string name=\"a\">Afr</string>\n</resources>\n")
        writeSettings(
            androidRoot, ResourceKind.ANDROID_RES,
            languages = mapOf("de" to LanguageSettings(instructions = "keep-de")),
            bindings = listOf(binding(androidRoot, ResourceKind.ANDROID_RES, "values-de", "de", "de")),
        )
        writeSettings(
            composeRoot, ResourceKind.COMPOSE_RESOURCES,
            languages = mapOf("fr" to LanguageSettings(instructions = "keep-fr")),
            bindings = listOf(binding(composeRoot, ResourceKind.COMPOSE_RESOURCES, "values-fr", "fr", "fr")),
        )
        val scanSettings = project.service<ProjectScanSettingsService>()
        val androidEnabled = scanSettings.includeAndroidResources
        val composeEnabled = scanSettings.includeComposeResources
        scanSettings.includeAndroidResources = false
        scanSettings.includeComposeResources = false
        try {
            val manager = SourceOrderSyncManager(project)
            val result = manager.syncAllTranslations()
            assertTrue(result.errors.joinToString("; "), result.errors.isEmpty())
            assertEquals(2, result.processedFiles)
            assertEquals(2, result.updatedFiles)
            assertEquals(0, result.unchangedFiles)
            assertEquals(0, result.skippedFiles)

            val androidText = Files.readString(file(androidRoot, "values-de"))
            assertTrue(androidText.indexOf("name=\"a\"") < androidText.indexOf("name=\"b\""))
            assertTrue(androidText.indexOf("name=\"b\"") < androidText.indexOf("name=\"extra\""))
            val composeText = Files.readString(file(composeRoot, "values-fr"))
            assertTrue(composeText.indexOf("name=\"a\"") < composeText.indexOf("name=\"b\""))
            assertEquals(base, Files.readString(file(androidRoot, "values")))
            assertEquals(base, Files.readString(file(composeRoot, "values")))

            val second = manager.syncAllTranslations()
            assertTrue(second.errors.joinToString("; "), second.errors.isEmpty())
            assertEquals(2, second.processedFiles)
            assertEquals(0, second.updatedFiles)
            assertEquals(2, second.unchangedFiles)
            assertEquals(0, second.skippedFiles)
        } finally {
            scanSettings.includeAndroidResources = androidEnabled
            scanSettings.includeComposeResources = composeEnabled
        }
    }

    fun testUnknownProfileSyntaxValidFolderIsEligible() {
        writeGradleProfile("// no minSdk metadata --> unknown profile\n")
        val root = rootPath("unknown/src/main/res")
        addFile("unknown/src/main/res", "values", base)
        addFile("unknown/src/main/res", "values-de", reversed.replace("Btr", "Bde").replace("Atr", "Ade"))
        writeSettings(root, ResourceKind.ANDROID_RES, languages = mapOf("de" to LanguageSettings(instructions = "keep")))
        assertNull(ProjectLocaleProfiles.forProject(project, ResourceKind.ANDROID_RES))
        val resolution = PlatformLocaleRegistry.resolveFolder(
            "values-de", ResourceKind.ANDROID_RES, null, root, readSettings(root, ResourceKind.ANDROID_RES),
        )
        assertTrue(resolution.issues.any { it.code == LocaleIssueCode.UNKNOWN_PROFILE })

        val result = SourceOrderSyncManager(project).syncAllTranslations()
        assertTrue(result.errors.joinToString("; "), result.errors.isEmpty())
        assertEquals(1, result.processedFiles)
        assertEquals(1, result.updatedFiles)
        assertEquals(0, result.skippedFiles)
        assertTrue(Files.readString(file(root, "values-de")).indexOf("name=\"a\"") < Files.readString(file(root, "values-de")).indexOf("name=\"b\""))
    }

    fun testPlayUnverifiedRuntimeUnverifiedAndApprovedLegacyFoldersAreEligible() {
        writeGradleProfile("android { defaultConfig { minSdk = 21 } }\norg.jetbrains.compose version \"1.9.0\"\n")
        val androidProfile = ProjectLocaleProfiles.forProject(project, ResourceKind.ANDROID_RES)
        val composeProfile = ProjectLocaleProfiles.forProject(project, ResourceKind.COMPOSE_RESOURCES)
        assertEquals("ANDROID_API_21", androidProfile)
        assertEquals("COMPOSE_1_9", composeProfile)

        val playRoot = rootPath("play/src/main/res")
        addFile("play/src/main/res", "values", base)
        addFile("play/src/main/res", "values-b+en+GB", reversed.replace("Btr", "Bplay").replace("Atr", "Aplay"))
        writeSettings(
            playRoot, ResourceKind.ANDROID_RES,
            languages = mapOf("en-GB" to LanguageSettings(instructions = "play")),
            bindings = listOf(binding(playRoot, ResourceKind.ANDROID_RES, "values-b+en+GB", "en-GB", "en-GB")),
        )
        val playResolution = PlatformLocaleRegistry.resolveFolder(
            "values-b+en+GB", ResourceKind.ANDROID_RES, androidProfile, playRoot, readSettings(playRoot, ResourceKind.ANDROID_RES),
        )
        assertTrue("expected PLAY_UNVERIFIED eligibility warning: ${playResolution.issues}", playResolution.issues.any { it.code == LocaleIssueCode.PLAY_UNVERIFIED })

        val legacyRoot = rootPath("legacy/src/main/res")
        addFile("legacy/src/main/res", "values", base)
        addFile("legacy/src/main/res", "values-cnr", reversed.replace("Btr", "Blegacy").replace("Atr", "Alegacy"))
        writeSettings(
            legacyRoot, ResourceKind.ANDROID_RES,
            languages = mapOf("cnr" to LanguageSettings(instructions = "legacy")),
            bindings = listOf(binding(legacyRoot, ResourceKind.ANDROID_RES, "values-cnr", "cnr", "cnr")),
        )
        val legacyResolution = PlatformLocaleRegistry.resolveFolder(
            "values-cnr", ResourceKind.ANDROID_RES, androidProfile, legacyRoot, readSettings(legacyRoot, ResourceKind.ANDROID_RES),
        )
        assertTrue("expected approved legacy mapping: ${legacyResolution.issues}", legacyResolution.approvedLegacyMapping)

        val composeRoot = rootPath("shared/src/commonMain/composeResources")
        addFile("shared/src/commonMain/composeResources", "values", base)
        addFile("shared/src/commonMain/composeResources", "values-b+ar+EG", reversed.replace("Btr", "Bcomp").replace("Atr", "Acomp"))
        writeSettings(
            composeRoot, ResourceKind.COMPOSE_RESOURCES,
            languages = mapOf("ar-EG" to LanguageSettings(instructions = "runtime")),
            bindings = listOf(binding(composeRoot, ResourceKind.COMPOSE_RESOURCES, "values-b+ar+EG", "ar-EG", "ar-EG")),
        )
        val composeResolution = PlatformLocaleRegistry.resolveFolder(
            "values-b+ar+EG", ResourceKind.COMPOSE_RESOURCES, composeProfile, composeRoot, readSettings(composeRoot, ResourceKind.COMPOSE_RESOURCES),
        )
        assertTrue("expected RUNTIME_UNVERIFIED warning: ${composeResolution.issues}", composeResolution.issues.any { it.code == LocaleIssueCode.RUNTIME_UNVERIFIED })

        val result = SourceOrderSyncManager(project).syncAllTranslations()
        assertTrue(result.errors.joinToString("; "), result.errors.isEmpty())
        assertEquals(3, result.processedFiles)
        assertEquals(3, result.updatedFiles)
        assertEquals(0, result.skippedFiles)
        for (path in listOf(
            file(playRoot, "values-b+en+GB"),
            file(legacyRoot, "values-cnr"),
            file(composeRoot, "values-b+ar+EG"),
        )) {
            val text = Files.readString(path)
            assertTrue("$path must be source ordered: $text", text.indexOf("name=\"a\"") < text.indexOf("name=\"b\""))
        }
    }

    fun testMalformedFoldersMalformedTargetsAndInvalidSettingsAreSkippedAndUntouched() {
        val goodRoot = rootPath("good/src/main/res")
        addFile("good/src/main/res", "values", base)
        addFile("good/src/main/res", "values-de", reversed.replace("Btr", "Bde").replace("Atr", "Ade"))
        addFile("good/src/main/res", "values-fr", "<resources>\n    <string name=\"b\">Bfr</string>\n")
        writeSettings(
            goodRoot, ResourceKind.ANDROID_RES,
            languages = mapOf(
                "de" to LanguageSettings(instructions = "de"),
                "fr" to LanguageSettings(instructions = "fr"),
            ),
            bindings = listOf(
                binding(goodRoot, ResourceKind.ANDROID_RES, "values-de", "de", "de"),
                binding(goodRoot, ResourceKind.ANDROID_RES, "values-fr", "fr", "fr"),
            ),
        )
        val malformedTargetBytes = Files.readAllBytes(file(goodRoot, "values-fr"))

        val syntaxRoot = rootPath("syntax/src/main/res")
        addFile("syntax/src/main/res", "values", base)
        addFile("syntax/src/main/res", "values-EN", reversed.replace("Btr", "Bsyn").replace("Atr", "Asyn"))
        writeSettings(syntaxRoot, ResourceKind.ANDROID_RES)
        val syntaxBytes = Files.readAllBytes(file(syntaxRoot, "values-EN"))

        val badSettingsRoot = rootPath("badsettings/src/main/res")
        addFile("badsettings/src/main/res", "values", base)
        addFile("badsettings/src/main/res", "values-de", reversed.replace("Btr", "Bbad").replace("Atr", "Abad"))
        val badSettingsFile = Path.of(LocalizePipeSettingsStore.settingsFilePath(badSettingsRoot))
        Files.writeString(
            badSettingsFile,
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"kind":"ANDROID_RES","rootRelativePath":"res","languages":{},"folderBindings":"not-an-array"}}}""",
        )

        val result = SourceOrderSyncManager(project).syncAllTranslations()
        assertEquals(4, result.processedFiles)
        assertEquals(1, result.updatedFiles)
        assertEquals(0, result.unchangedFiles)
        assertEquals(3, result.skippedFiles)
        assertTrue("expected malformed target/syntax/settings errors: ${result.errors}", result.errors.size >= 3)
        assertTrue(Files.readString(file(goodRoot, "values-de")).indexOf("name=\"a\"") < Files.readString(file(goodRoot, "values-de")).indexOf("name=\"b\""))
        assertArrayEquals("malformed target must stay byte-identical", malformedTargetBytes, Files.readAllBytes(file(goodRoot, "values-fr")))
        assertArrayEquals("syntax-invalid folder must stay byte-identical", syntaxBytes, Files.readAllBytes(file(syntaxRoot, "values-EN")))
        assertTrue("invalid-settings group must stay untouched", Files.readString(file(badSettingsRoot, "values-de")).contains("Bbad"))
    }

    fun testMissingAndDuplicateSourceSkipGroupsAndLeaveLocalizedFilesUntouched() {
        val noBaseRoot = rootPath("nobase/src/main/res")
        addFile("nobase/src/main/res", "values-de", reversed.replace("Btr", "Bnb").replace("Atr", "Anb"))
        val noBaseBytes = Files.readAllBytes(file(noBaseRoot, "values-de"))

        val duplicateRoot = rootPath("duplicate/src/main/res")
        addFile("duplicate/src/main/res", "values", "<resources><string name=\"a\">A</string><string name=\"a\">A2</string></resources>\n")
        addFile("duplicate/src/main/res", "values-de", reversed.replace("Btr", "Bdup").replace("Atr", "Adup"))
        writeSettings(
            duplicateRoot, ResourceKind.ANDROID_RES,
            languages = mapOf("de" to LanguageSettings(instructions = "de")),
            bindings = listOf(binding(duplicateRoot, ResourceKind.ANDROID_RES, "values-de", "de", "de")),
        )
        val duplicateBytes = Files.readAllBytes(file(duplicateRoot, "values-de"))

        val result = SourceOrderSyncManager(project).syncAllTranslations()
        assertEquals(2, result.processedFiles)
        assertEquals(0, result.updatedFiles)
        assertEquals(0, result.unchangedFiles)
        assertEquals(2, result.skippedFiles)
        assertEquals(2, result.errors.size)
        assertArrayEquals(noBaseBytes, Files.readAllBytes(file(noBaseRoot, "values-de")))
        assertArrayEquals(duplicateBytes, Files.readAllBytes(file(duplicateRoot, "values-de")))
    }

    fun testConcurrentEditBetweenReadAndWriteIsSkippedWithoutOverwriting() {
        val root = rootPath("concurrent/src/main/res")
        addFile("concurrent/src/main/res", "values", base)
        addFile("concurrent/src/main/res", "values-de", reversed.replace("Btr", "Bde").replace("Atr", "Ade"))
        writeSettings(
            root, ResourceKind.ANDROID_RES,
            languages = mapOf("de" to LanguageSettings(instructions = "de")),
            bindings = listOf(binding(root, ResourceKind.ANDROID_RES, "values-de", "de", "de")),
        )
        val manager = SourceOrderSyncManager(project)
        manager.beforeWriteHook = { changed ->
            VfsUtil.saveText(changed, "<resources>\n    <string name=\"b\">Concurrent</string>\n</resources>\n")
        }
        val result = manager.syncAllTranslations()
        assertEquals(1, result.processedFiles)
        assertEquals(0, result.updatedFiles)
        assertEquals(0, result.unchangedFiles)
        assertEquals(1, result.skippedFiles)
        assertEquals(1, result.errors.size)
        assertTrue(result.errors.single().contains("concurrently"))
        assertTrue(Files.readString(file(root, "values-de")).contains("Concurrent"))
    }

    fun testPerFileWriteErrorDoesNotAbortOtherFiles() {
        val root = rootPath("writeerror/src/main/res")
        addFile("writeerror/src/main/res", "values", base)
        addFile("writeerror/src/main/res", "values-de", reversed.replace("Btr", "Bde").replace("Atr", "Ade"))
        addFile("writeerror/src/main/res", "values-fr", reversed.replace("Btr", "Bfr").replace("Atr", "Afr"))
        writeSettings(
            root, ResourceKind.ANDROID_RES,
            languages = mapOf(
                "de" to LanguageSettings(instructions = "de"),
                "fr" to LanguageSettings(instructions = "fr"),
            ),
            bindings = listOf(
                binding(root, ResourceKind.ANDROID_RES, "values-de", "de", "de"),
                binding(root, ResourceKind.ANDROID_RES, "values-fr", "fr", "fr"),
            ),
        )
        val manager = SourceOrderSyncManager(project)
        manager.beforeWriteHook = { changed ->
            if (changed.path.replace('\\', '/').endsWith("/values-de/strings.xml")) {
                throw IllegalStateException("simulated write failure")
            }
        }
        val result = manager.syncAllTranslations()
        assertEquals(2, result.processedFiles)
        assertEquals(1, result.updatedFiles)
        assertEquals(1, result.skippedFiles)
        assertEquals(1, result.errors.size)
        assertTrue(result.errors.single().contains("simulated write failure"))
        assertTrue(Files.readString(file(root, "values-de")).contains("Bde"))
        assertTrue(Files.readString(file(root, "values-fr")).indexOf("name=\"a\"") < Files.readString(file(root, "values-fr")).indexOf("name=\"b\""))
    }

    fun testCancellationStopsBeforeWrites() {
        val root = rootPath("cancel/src/main/res")
        addFile("cancel/src/main/res", "values", base)
        addFile("cancel/src/main/res", "values-de", reversed.replace("Btr", "Bde").replace("Atr", "Ade"))
        writeSettings(
            root, ResourceKind.ANDROID_RES,
            languages = mapOf("de" to LanguageSettings(instructions = "de")),
            bindings = listOf(binding(root, ResourceKind.ANDROID_RES, "values-de", "de", "de")),
        )
        val before = Files.readString(file(root, "values-de"))
        val error = runCatching {
            SourceOrderSyncManager(project).syncAllTranslations(shouldCancel = { true })
        }.exceptionOrNull()
        assertTrue("expected ProcessCanceledException, got $error", error is com.intellij.openapi.progress.ProcessCanceledException)
        assertEquals(before, Files.readString(file(root, "values-de")))
    }
}
