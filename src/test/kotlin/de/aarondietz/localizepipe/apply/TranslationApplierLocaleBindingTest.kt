package de.aarondietz.localizepipe.apply

import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.testFramework.fixtures.BasePlatformTestCase
import de.aarondietz.localizepipe.model.LanguageAddTarget
import de.aarondietz.localizepipe.model.PlatformLocaleRegistry
import de.aarondietz.localizepipe.model.ProjectLocaleProfiles
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.model.RowStatus
import de.aarondietz.localizepipe.model.StringEntryRow
import de.aarondietz.localizepipe.scan.LanguageSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettingsStore
import de.aarondietz.localizepipe.scan.SettingsReadResult
import java.nio.file.Files

class TranslationApplierLocaleBindingTest : BasePlatformTestCase() {
    override fun setUp() {
        super.setUp()
        val base = project.basePath?.let { java.nio.file.Path.of(it) } ?: error("test project basePath missing")
        java.nio.file.Files.createDirectories(base)
        java.nio.file.Files.writeString(
            base.resolve("build.gradle.kts"),
            "android { defaultConfig { minSdk = 21 } }\n",
        )
    }

    fun testAddLanguageWithInitialSettingsCreatesBindingResolvesAndApplies() {
        val rootDir = Files.createTempDirectory("localizepipe-applier-")
        Files.createDirectories(rootDir.resolve("values"))
        Files.writeString(rootDir.resolve("values/strings.xml"), "<resources><string name=\"title\">Title</string></resources>\n")
        val root = LocalFileSystem.getInstance().refreshAndFindFileByPath(rootDir.toString().replace('\\', '/'))
        assertNotNull("resource root VFS refresh", root)
        val rootPath = root!!.path
        val target = LanguageAddTarget("root", rootPath, null, ResourceKind.ANDROID_RES, emptyList())
        val profileId = ProjectLocaleProfiles.forProject(project, ResourceKind.ANDROID_RES)
        removeAmbientSettings(rootPath)

        val result = TranslationApplier(project).addLanguage(
            localeTag = "cnr",
            targets = listOf(target),
            initialSettings = LanguageSettings(
                translationLocaleTag = "cnr-Latn",
                instructions = "Custom steering",
                instructionsProvenance = "CUSTOM",
                instructionMode = de.aarondietz.localizepipe.scan.InstructionMode.APPEND,
            ),
        )
        assertTrue(result.errors.joinToString("; "), result.errors.isEmpty())
        assertEquals(1, result.createdCount)
        val internalTag = result.resolvedInternalTags.getValue(rootPath)
        val canonicalCandidate = PlatformLocaleRegistry.canonicalCandidate(internalTag, ResourceKind.ANDROID_RES, profileId)
        assertNotNull(canonicalCandidate)
        val qualifier = canonicalCandidate!!.qualifier
        val localeFolder = root.findChild(qualifier)
        assertNotNull("canonical folder $qualifier must exist", localeFolder)
        val localeFile = localeFolder!!.findChild("strings.xml")
        assertNotNull(localeFile)

        val read = LocalizePipeSettingsStore.loadForRoot(rootPath, ResourceKind.ANDROID_RES) as SettingsReadResult.Ok
        val settings = LocalizePipeSettings(read.scope.languages, read.scope.folderBindings, read.scope.kind, read.scope.rootRelativePath, read.document.rootScopes)
        val binding = settings.folderBindings.singleOrNull()
        assertNotNull("new canonical folder must have a deterministic binding", binding)
        assertEquals(qualifier, binding!!.qualifier)
        assertEquals(internalTag, binding.localeTag)
        assertEquals("Custom steering", settings.languages[internalTag]?.instructions)

        val resolution = PlatformLocaleRegistry.resolveFolder(
            qualifier, ResourceKind.ANDROID_RES, profileId, rootPath, settings,
        )
        assertEquals(internalTag, resolution.resolvedInternalTag)
        assertTrue("rescan must not report UNBOUND_FOLDER: ${resolution.issues}", resolution.issues.none { it.code == de.aarondietz.localizepipe.model.LocaleIssueCode.UNBOUND_FOLDER })

        val row = StringEntryRow(
            id = "row",
            key = "title",
            baseText = "Title",
            localizedText = "",
            proposedText = "Naslov",
            localeTag = internalTag,
            localeQualifierRaw = qualifier.removePrefix("values-"),
            localeFilePath = localeFile!!.path,
            resourceRootPath = rootPath,
            moduleName = null,
            originKind = ResourceKind.ANDROID_RES,
            status = RowStatus.MISSING,
            rootRelativePath = LocalizePipeSettingsStore.rootRelativePath(rootPath),
        )
        val applied = TranslationApplier(project).apply(listOf(row))
        assertTrue(applied.errors.joinToString("; "), applied.errors.isEmpty())
        assertEquals(1, applied.appliedCount)
        val text = com.intellij.openapi.vfs.VfsUtil.loadText(localeFile)
        assertTrue("translation should be applied to bound canonical folder: $text", text.contains("Naslov"))
    }

    fun testAddLanguageWithoutInitialSettingsStillBindsAndResolves() {
        val rootDir = Files.createTempDirectory("localizepipe-applier-null-")
        Files.createDirectories(rootDir.resolve("values"))
        Files.writeString(rootDir.resolve("values/strings.xml"), "<resources><string name=\"title\">Title</string></resources>\n")
        val root = com.intellij.openapi.vfs.LocalFileSystem.getInstance().refreshAndFindFileByPath(rootDir.toString().replace('\\', '/'))
        assertNotNull("resource root VFS refresh", root)
        val rootPath = root!!.path
        val target = LanguageAddTarget("root", rootPath, null, ResourceKind.ANDROID_RES, emptyList())
        val profileId = ProjectLocaleProfiles.forProject(project, ResourceKind.ANDROID_RES)
        removeAmbientSettings(rootPath)

        val result = TranslationApplier(project).addLanguage(
            localeTag = "fr",
            targets = listOf(target),
            initialSettings = null,
        )
        assertTrue(result.errors.joinToString("; "), result.errors.isEmpty())
        assertEquals(1, result.createdCount)
        val internalTag = result.resolvedInternalTags.getValue(rootPath)
        val candidate = PlatformLocaleRegistry.canonicalCandidate(internalTag, ResourceKind.ANDROID_RES, profileId)
        assertNotNull(candidate)
        val folder = root.findChild(candidate!!.qualifier)
        assertNotNull("canonical folder ${candidate.qualifier} must exist", folder)

        val read = LocalizePipeSettingsStore.loadForRoot(rootPath, ResourceKind.ANDROID_RES) as SettingsReadResult.Ok
        val binding = read.scope.folderBindings.singleOrNull()
        assertNotNull("binding must persist even when no language row was initially requested", binding)
        assertEquals(candidate.qualifier, binding!!.qualifier)
        assertEquals(internalTag, binding.localeTag)
        assertTrue("no settings row is fabricated", read.scope.languages.isEmpty())
        val resolution = PlatformLocaleRegistry.resolveFolder(
            candidate.qualifier, ResourceKind.ANDROID_RES, profileId,
            rootPath,
            LocalizePipeSettings(read.scope.languages, read.scope.folderBindings, read.scope.kind, read.scope.rootRelativePath, read.document.rootScopes),
        )
        assertEquals(internalTag, resolution.resolvedInternalTag)
        assertTrue("no UNBOUND_FOLDER: ${resolution.issues}", resolution.issues.none { it.code == de.aarondietz.localizepipe.model.LocaleIssueCode.UNBOUND_FOLDER })
    }

    private fun removeAmbientSettings(rootPath: String) {
        val file = java.nio.file.Path.of(LocalizePipeSettingsStore.settingsFilePath(rootPath))
        Files.deleteIfExists(file)
    }
}
