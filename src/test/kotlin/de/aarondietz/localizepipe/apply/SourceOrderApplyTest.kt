package de.aarondietz.localizepipe.apply

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.openapi.vfs.VfsUtil
import de.aarondietz.localizepipe.model.FolderBinding
import de.aarondietz.localizepipe.model.PlatformLocaleRegistry
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.model.RowStatus
import de.aarondietz.localizepipe.model.StringEntryRow
import de.aarondietz.localizepipe.scan.LanguageSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettingsStore
import de.aarondietz.localizepipe.scan.SettingsWriteResult
import de.aarondietz.localizepipe.testing.LocalVfsPlatformTestCase
import java.nio.file.Files
import java.nio.file.Path

class SourceOrderApplyTest : LocalVfsPlatformTestCase() {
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

    private fun row(
        root: String,
        kind: ResourceKind,
        folder: String,
        localeTag: String,
        key: String,
        baseText: String,
        proposedText: String,
        localizedText: String? = null,
        filePath: String? = null,
    ) = StringEntryRow(
        id = "row-${key}-${folder}",
        key = key,
        baseText = baseText,
        localizedText = localizedText,
        proposedText = proposedText,
        localeTag = localeTag,
        localeQualifierRaw = folder.removePrefix("values-"),
        localeFilePath = filePath,
        resourceRootPath = root,
        moduleName = null,
        originKind = kind,
        status = RowStatus.MISSING,
        rootRelativePath = LocalizePipeSettingsStore.rootRelativePath(root),
        internalLocaleTag = localeTag,
    )

    private fun read(root: String, folder: String): String =
        Files.readString(Path.of(root).resolve(folder).resolve("strings.xml"))

    private fun setupAndroidRoot(relativeRoot: String, base: String, localized: String? = null):
        Triple<String, Path, Path?> {
        val root = rootPath(relativeRoot)
        addFile(relativeRoot, "values", base)
        val localePath = if (localized != null) {
            addFile(relativeRoot, "values-de", localized)
            Path.of(root).resolve("values-de/strings.xml")
        } else null
        writeSettings(
            root,
            ResourceKind.ANDROID_RES,
            languages = mapOf("de" to LanguageSettings(instructions = "preserve-de")),
            bindings = listOf(binding(root, ResourceKind.ANDROID_RES, "values-de", "de", "de")),
        )
        return Triple(root, Path.of(root).resolve("values/strings.xml"), localePath)
    }

    fun testDefaultOffAppendsAtEndAndOptInSortsNewKeyWithExtrasAfterSourceKeys() {
        val base = "<resources>\n    <string name=\"a\">A</string>\n    <string name=\"b\">B</string>\n    <string name=\"c\">C</string>\n</resources>\n"
        val initial = "<resources>\n    <string name=\"b\">Bde</string>\n    <string name=\"a\">Ade</string>\n    <string name=\"z\">Extra</string>\n</resources>\n"
        val (offRoot, _, offPath) = setupAndroidRoot("off/src/main/res", base, initial)
        val off = TranslationApplier(project, { false }).apply(
            listOf(row(offRoot, ResourceKind.ANDROID_RES, "values-de", "de", "c", "C", "Cde", filePath = offPath.toString().replace('\\', '/'))),
        )
        assertTrue(off.errors.joinToString("; "), off.errors.isEmpty())
        assertEquals(1, off.appliedCount)
        val offText = read(offRoot, "values-de")
        assertTrue("default-off appends c at end: $offText", offText.indexOf("name=\"z\"") < offText.lastIndexOf("name=\"c\""))

        val (onRoot, _, onPath) = setupAndroidRoot("on/src/main/res", base, initial)
        val on = TranslationApplier(project, { true }).apply(
            listOf(row(onRoot, ResourceKind.ANDROID_RES, "values-de", "de", "c", "C", "Cde", filePath = onPath.toString().replace('\\', '/'))),
        )
        assertTrue(on.errors.joinToString("; "), on.errors.isEmpty())
        assertEquals(1, on.appliedCount)
        val onText = read(onRoot, "values-de")
        assertTrue(onText.indexOf("name=\"a\"") < onText.indexOf("name=\"b\""))
        assertTrue(onText.indexOf("name=\"b\"") < onText.indexOf("name=\"c\""))
        assertTrue(onText.indexOf("name=\"c\"") < onText.indexOf("name=\"z\""))
    }

    fun testValueOnlyUpdateInAlreadyOrderedFileIsWrittenWhenReorderChangedIsFalse() {
        val base = "<resources>\n    <string name=\"a\">A</string>\n    <string name=\"b\">B</string>\n</resources>\n"
        val initial = "<resources>\n    <string name=\"a\">Old</string>\n    <string name=\"b\">Bde</string>\n</resources>\n"
        val (root, _, localePath) = setupAndroidRoot("valueonly/src/main/res", base, initial)
        val result = TranslationApplier(project, { true }).apply(
            listOf(
                row(
                    root, ResourceKind.ANDROID_RES, "values-de", "de", "a", "A", "New",
                    localizedText = "Old", filePath = localePath.toString().replace('\\', '/'),
                ),
            ),
        )
        assertTrue(result.errors.joinToString("; "), result.errors.isEmpty())
        assertEquals(1, result.appliedCount)
        val text = read(root, "values-de")
        assertTrue(text.contains("<string name=\"a\">New</string>"))
        assertTrue(text.indexOf("name=\"a\"") < text.indexOf("name=\"b\""))
    }

    fun testSourceOrderCacheReusesUnchangedSourceAcrossRowsAndRefreshesWhenBaseChanges() {
        val base = "<resources>\n    <string name=\"a\">A</string>\n    <string name=\"b\">B</string>\n    <string name=\"c\">C</string>\n    <string name=\"d\">D</string>\n</resources>\n"
        val (root, basePath, localePath) = setupAndroidRoot("cache/src/main/res", base, "<resources>\n</resources>\n")
        var sourceReads = 0
        val applier = TranslationApplier(project, { true }) { file ->
            sourceReads++
            VfsUtil.loadText(file)
        }
        val localeTextPath = localePath.toString().replace('\\', '/')
        val first = applier.apply(
            listOf(
                row(root, ResourceKind.ANDROID_RES, "values-de", "de", "c", "C", "Cde", filePath = localeTextPath),
                row(root, ResourceKind.ANDROID_RES, "values-de", "de", "d", "D", "Dde", filePath = localeTextPath),
            ),
        )
        assertTrue(first.errors.joinToString("; "), first.errors.isEmpty())
        assertEquals(1, sourceReads)
        assertTrue("first row parse counted once for both rows", applier.sourceOrderReadCount() == 1)
        val orderedFirst = read(root, "values-de")
        assertTrue(orderedFirst.indexOf("name=\"c\"") < orderedFirst.indexOf("name=\"d\""))

        val baseVf = LocalFileSystem.getInstance().findFileByPath(basePath.toString().replace('\\', '/'))!!
        ApplicationManager.getApplication().runWriteAction {
            VfsUtil.saveText(
                baseVf,
                "<resources>\n    <string name=\"d\">D</string>\n    <string name=\"c\">C</string>\n    <string name=\"a\">A</string>\n    <string name=\"b\">B</string>\n</resources>\n",
            )
        }
        val second = applier.apply(
            listOf(row(root, ResourceKind.ANDROID_RES, "values-de", "de", "a", "A", "Ade", filePath = localeTextPath)),
        )
        assertTrue(second.errors.joinToString("; "), second.errors.isEmpty())
        assertEquals(2, sourceReads)
        val orderedSecond = read(root, "values-de")
        assertTrue(orderedSecond.indexOf("name=\"d\"") < orderedSecond.indexOf("name=\"c\""))
        assertTrue(orderedSecond.indexOf("name=\"c\"") < orderedSecond.indexOf("name=\"a\""))
    }

    fun testFailureIsCachedAndRetriedOnlyAfterSourceChanges() {
        val duplicateBase = "<resources><string name=\"a\">A</string><string name=\"a\">A2</string><string name=\"c\">C</string></resources>\n"
        val (root, basePath, localePath) = setupAndroidRoot("failurecache/src/main/res", duplicateBase, "<resources>\n</resources>\n")
        var sourceReads = 0
        val applier = TranslationApplier(project, { true }) { file ->
            sourceReads++
            VfsUtil.loadText(file)
        }
        val localeTextPath = localePath.toString().replace('\\', '/')
        val first = applier.apply(
            listOf(
                row(root, ResourceKind.ANDROID_RES, "values-de", "de", "c", "C", "Cde", filePath = localeTextPath),
                row(root, ResourceKind.ANDROID_RES, "values-de", "de", "a", "A", "Ade", filePath = localeTextPath),
            ),
        )
        assertTrue(first.errors.joinToString("; "), first.errors.isEmpty())
        assertEquals(1, sourceReads)
        val fallback = read(root, "values-de")
        assertTrue("valid translation still written on ambiguous source: $fallback", fallback.contains("Cde") && fallback.contains("Ade"))

        val baseVf = LocalFileSystem.getInstance().findFileByPath(basePath.toString().replace('\\', '/'))!!
        ApplicationManager.getApplication().runWriteAction {
            VfsUtil.saveText(
                baseVf,
                "<resources>\n    <string name=\"a\">A</string>\n    <string name=\"c\">C</string>\n</resources>\n",
            )
        }
        val second = applier.apply(
            listOf(row(root, ResourceKind.ANDROID_RES, "values-de", "de", "c", "C", "Cde2", localizedText = "Cde", filePath = localeTextPath)),
        )
        assertTrue(second.errors.joinToString("; "), second.errors.isEmpty())
        assertEquals(2, sourceReads)
        val fixed = read(root, "values-de")
        assertTrue(fixed.indexOf("name=\"a\"") < fixed.indexOf("name=\"c\""))
    }

    fun testMalformedTargetFallsBackToNormalUpsertWithoutBlockingTranslation() {
        val base = "<resources>\n    <string name=\"a\">A</string>\n    <string name=\"b\">B</string>\n</resources>\n"
        val malformed = "<resources>\n    <string name=\"b\">B & bad</string>\n</resources>\n"
        val (root, _, localePath) = setupAndroidRoot("malformedfallback/src/main/res", base, malformed)
        val result = TranslationApplier(project, { true }).apply(
            listOf(row(root, ResourceKind.ANDROID_RES, "values-de", "de", "a", "A", "Ade", filePath = localePath.toString().replace('\\', '/'))),
        )
        assertTrue(result.errors.joinToString("; "), result.errors.isEmpty())
        assertEquals(1, result.appliedCount)
        val text = read(root, "values-de")
        assertTrue("normal upsert output must be written un-reordered: $text", text.contains("B & bad") && text.contains("Ade"))
        assertTrue("fallback remains appended, not source-reordered: $text", text.indexOf("B & bad") < text.indexOf("Ade"))
    }

    fun testUserEditStillSkipsWhenSourceOrderEnabled() {
        val base = "<resources>\n    <string name=\"a\">A</string>\n    <string name=\"b\">B</string>\n</resources>\n"
        val initial = "<resources>\n    <string name=\"b\">Bde</string>\n    <string name=\"a\">HumanEdit</string>\n</resources>\n"
        val (root, _, localePath) = setupAndroidRoot("useredit/src/main/res", base, initial)
        val result = TranslationApplier(project, { true }).apply(
            listOf(
                row(
                    root, ResourceKind.ANDROID_RES, "values-de", "de", "a", "A", "Ade",
                    localizedText = "Old", filePath = localePath.toString().replace('\\', '/'),
                ),
            ),
        )
        assertTrue(result.errors.joinToString("; "), result.errors.isEmpty())
        assertEquals(0, result.appliedCount)
        assertEquals(initial, read(root, "values-de"))
    }

    fun testNewLanguageFileIsCreatedThenReorderedWithSourceOrder() {
        val base = "<resources>\n    <string name=\"a\">A</string>\n    <string name=\"b\">B</string>\n</resources>\n"
        val root = rootPath("newfile/src/main/res")
        addFile("newfile/src/main/res", "values", base)
        val applier = TranslationApplier(project, { true })
        val first = applier.apply(
            listOf(
                row(root, ResourceKind.ANDROID_RES, "values-fr", "fr", "b", "B", "Bfr", filePath = null),
            ),
        )
        assertTrue("new-file apply errors: ${first.errors}", first.errors.isEmpty())
        assertEquals(1, first.appliedCount)
        val frPath = Path.of(root).resolve("values-fr/strings.xml")
        assertTrue(Files.exists(frPath))
        val second = applier.apply(
            listOf(
                row(
                    root, ResourceKind.ANDROID_RES, "values-fr", "fr", "a", "A", "Afr",
                    filePath = frPath.toString().replace('\\', '/'),
                ),
            ),
        )
        assertTrue("existing-new-file apply errors: ${second.errors}", second.errors.isEmpty())
        assertEquals(1, second.appliedCount)
        val text = Files.readString(frPath)
        assertTrue("source order must put a before b: $text", text.indexOf("name=\"a\"") < text.indexOf("name=\"b\""))
    }
}
