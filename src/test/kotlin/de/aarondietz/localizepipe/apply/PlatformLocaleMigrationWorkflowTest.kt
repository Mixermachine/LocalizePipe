package de.aarondietz.localizepipe.apply

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.openapi.vfs.VirtualFileManager
import de.aarondietz.localizepipe.model.FolderBinding
import de.aarondietz.localizepipe.model.LanguageAddTarget
import de.aarondietz.localizepipe.model.LocaleIssueCode
import de.aarondietz.localizepipe.model.LocaleIssueProjector
import de.aarondietz.localizepipe.model.PlatformLocaleRegistry
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.model.ScanOptions
import de.aarondietz.localizepipe.model.ScanScope
import de.aarondietz.localizepipe.model.StringEntryRow
import de.aarondietz.localizepipe.scan.InstructionMode
import de.aarondietz.localizepipe.scan.LanguageSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettingsStore
import de.aarondietz.localizepipe.scan.SettingsReadResult
import de.aarondietz.localizepipe.scan.SourceChangeMarkerSupport
import de.aarondietz.localizepipe.scan.SourceChangeMetadataStore
import de.aarondietz.localizepipe.scan.SourceMetadataReadResult
import de.aarondietz.localizepipe.scan.StringsXmlScanner
import de.aarondietz.localizepipe.testing.LocalVfsPlatformTestCase
import de.aarondietz.localizepipe.ui.dialog.LanguageSettingsDialog
import de.aarondietz.localizepipe.ui.dialog.explicitRebindFolderBindings
import de.aarondietz.localizepipe.ui.dialog.explicitRemoveFolderBindings
import de.aarondietz.localizepipe.ui.toolwindow.ToolWindowUiState
import org.junit.Assert.*
import java.nio.file.Files
import java.nio.file.Path
import javax.swing.JButton
import javax.swing.JCheckBox
import javax.swing.JTable

class PlatformLocaleMigrationWorkflowTest : LocalVfsPlatformTestCase() {
    private val baseXml = "<resources><string name=\"title\">Title</string><string name=\"greeting\">Greeting</string></resources>\n"
    private val titleOnlyXml = "<resources><string name=\"title\">Naslov</string></resources>\n"

    private fun options(trackSourceChanges: Boolean = true) = ScanOptions(
        scope = ScanScope.WHOLE_PROJECT,
        includeAndroidResources = true,
        includeComposeResources = true,
        includeIdenticalToBase = true,
        trackSourceChanges = trackSourceChanges,
        currentModuleName = null,
    )

    private fun addResource(relativeRoot: String, folder: String, content: String) {
        val suffix = if (folder == "values") "values/strings.xml" else "$folder/strings.xml"
        myFixture.addFileToProject("$relativeRoot/$suffix", content)
    }

    private fun writeSettings(
        root: String,
        kind: ResourceKind,
        languages: Map<String, LanguageSettings>,
        bindings: List<FolderBinding> = emptyList(),
    ) {
        val result = LocalizePipeSettingsStore.updateRootScope(root, kind) { scope ->
            scope.copy(languages = languages, folderBindings = bindings)
        }
        assertTrue("settings write failed: $result", result is de.aarondietz.localizepipe.scan.SettingsWriteResult.Ok)
    }

    private fun readSettings(root: String, kind: ResourceKind): LocalizePipeSettings {
        val read = LocalizePipeSettingsStore.loadForRoot(root, kind)
        assertTrue("settings load failed: $read", read is SettingsReadResult.Ok)
        val ok = read as SettingsReadResult.Ok
        return LocalizePipeSettings(ok.scope.languages, ok.scope.folderBindings, ok.scope.kind, ok.scope.rootRelativePath, ok.document.rootScopes)
    }

    private fun upsertHash(root: String, kind: ResourceKind, localeTag: String, key: String, hash: String) {
        val result = SourceChangeMetadataStore.updateForRoot(root, kind) { m ->
            SourceChangeMetadataStore.upsertHash(m, localeTag, key, hash)
        }
        assertTrue("metadata write failed: $result", result is de.aarondietz.localizepipe.scan.SourceMetadataWriteResult.Ok)
    }

    private fun metadata(root: String, kind: ResourceKind) = (SourceChangeMetadataStore.loadForRoot(root, kind) as SourceMetadataReadResult.Ok).metadata

    private fun refreshRoot(root: String) {
        // Reconcile files through ordinary VFS file create/delete/content events. Directory
        // refresh/move/delete events initialize the broken bundled JS/Vue service in this
        // test IDE, so stale VFS directory nodes are simply left empty and ignored by the
        // FilenameIndex-based scanner.
        val rootPath = Path.of(root).toAbsolutePath().normalize()
        val lfs = LocalFileSystem.getInstance()
        fun norm(path: Path): String = path.toAbsolutePath().normalize().toString().replace('\\', '/')
        val rootVf = lfs.findFileByPath(norm(rootPath)) ?: error("VFS root missing: $root")
        val diskFiles = Files.walk(rootPath).use { stream ->
            stream.filter { Files.isRegularFile(it) }.map { it.toAbsolutePath().normalize() }.sorted().toList()
        }
        val vfsFiles = mutableListOf<VirtualFile>()
        fun collectFiles(vf: VirtualFile) {
            for (child in vf.children) {
                if (child.isDirectory) collectFiles(child) else vfsFiles += child
            }
        }
        collectFiles(rootVf)
        val diskByPath = diskFiles.associateBy { norm(it) }
        val vfsByPath = vfsFiles.associateBy { norm(Path.of(it.path)) }
        val fixtureBase = fixtureBasePath().toAbsolutePath().normalize()
        for (diskFile in diskFiles) {
            if (norm(diskFile) !in vfsByPath) {
                val relative = fixtureBase.relativize(diskFile).toString().replace('\\', '/')
                myFixture.addFileToProject(relative, Files.readString(diskFile))
            }
        }
        ApplicationManager.getApplication().runWriteAction {
            for (vfsFile in vfsFiles) {
                val diskFile = diskByPath[norm(Path.of(vfsFile.path))]
                if (diskFile == null) {
                    vfsFile.delete(this)
                } else {
                    val bytes = Files.readAllBytes(diskFile)
                    if (!vfsFile.contentsToByteArray().contentEquals(bytes)) vfsFile.setBinaryContent(bytes)
                }
            }
        }
    }

    private fun binding(root: String, kind: ResourceKind, qualifier: String, platformTag: String, localeTag: String, origin: String = "op") =
        FolderBinding(
            schemaVersion = 1,
            id = PlatformLocaleRegistry.bindingId(LocalizePipeSettingsStore.scopeKey(root, kind), platformTag, qualifier),
            platformTag = platformTag,
            qualifier = qualifier,
            localeTag = localeTag,
            originOperationId = origin,
        )

    private fun findButton(container: java.awt.Container, name: String): JButton? {
        for (child in container.components) {
            if (child is JButton && child.name == name) return child
            if (child is java.awt.Container) findButton(child, name)?.let { return it }
        }
        return null
    }

    private fun findTable(container: java.awt.Container): JTable? {
        for (child in container.components) {
            if (child is JTable) return child
            if (child is java.awt.Container) findTable(child)?.let { return it }
        }
        return null
    }

    fun testLegacyMigrationToWorkingStatePreservesSettingsHashesAndDialogSave() {
        val root = rootPath("app/src/main/res")
        addResource("app/src/main/res", "values", baseXml)
        addResource("app/src/main/res", "values-cnr", titleOnlyXml)

        val titleHash = SourceChangeMarkerSupport.computeSourceHash("Title", null)
        val greetingHash = SourceChangeMarkerSupport.computeSourceHash("Greeting", null)
        val cnrSettings = LanguageSettings(
            translationLocaleTag = "cnr-Latn",
            disabled = false,
            instructions = "Custom steering",
            instructionsProvenance = "CUSTOM",
            instructionMode = InstructionMode.APPEND,
        )
        writeSettings(
            root, ResourceKind.ANDROID_RES,
            mapOf("cnr" to cnrSettings, "de" to LanguageSettings(disabled = true, instructions = "Deutsch")),
        )
        upsertHash(root, ResourceKind.ANDROID_RES, "cnr", "title", titleHash)
        val originalBytes = Files.readAllBytes(Path.of(root).resolve("values-cnr/strings.xml"))

        val scanner = StringsXmlScanner(project)
        val issues = scanner.scanLocaleReadiness(options())
        val legacy = issues.single { it.code == LocaleIssueCode.LEGACY_NEEDS_MIGRATION && it.qualifier == "values-cnr" }
        assertEquals(root, legacy.resourceRootPath)
        assertEquals(ResourceKind.ANDROID_RES, legacy.kind)
        assertEquals("ANDROID_API_21", legacy.profileId)
        assertEquals("cnr", legacy.internalLocaleTag)
        assertEquals("cnr", legacy.targetInternalTag)
        assertEquals("values-b+sr+Latn+ME", legacy.canonicalQualifier)

        val request = MigrationRequest(
            resourceRootPath = root,
            kind = ResourceKind.ANDROID_RES,
            profileId = "ANDROID_API_21",
            sourceQualifier = "values-cnr",
            targetQualifier = "values-b+sr+Latn+ME",
            preservedLocaleTag = "cnr",
        )
        assertTrue("preview must be valid: ${LocaleMigrationEngine.preview(request)}", LocaleMigrationEngine.preview(request) is MigrationPreviewResult.Valid)
        val outcome = LocaleMigrationEngine.migrate(request)
        assertTrue("migration must complete: $outcome", outcome is LocaleMigrationOutcome.Completed)
        val canonicalFolder = Path.of(root).resolve("values-b+sr+Latn+ME")
        assertFalse(Files.exists(Path.of(root).resolve("values-cnr")))
        assertTrue(Files.isDirectory(canonicalFolder))
        assertArrayEquals(originalBytes, Files.readAllBytes(canonicalFolder.resolve("strings.xml")))
        assertFalse(Files.exists(Path.of(LocaleMigrationEngine.journalPath(root, ResourceKind.ANDROID_RES))))

        val afterSettings = readSettings(root, ResourceKind.ANDROID_RES)
        assertEquals(cnrSettings, afterSettings.languages["cnr"])
        assertEquals(true, afterSettings.languages["de"]?.disabled)
        assertEquals("Deutsch", afterSettings.languages["de"]?.instructions)
        val keptBinding = afterSettings.folderBindings.single()
        assertEquals("values-b+sr+Latn+ME", keptBinding.qualifier)
        assertEquals("cnr", keptBinding.localeTag)
        assertEquals("sr-Latn-ME", keptBinding.platformTag)
        val afterMeta = metadata(root, ResourceKind.ANDROID_RES)
        assertEquals(titleHash, SourceChangeMetadataStore.hashFor(afterMeta, "cnr", "title"))

        refreshRoot(root)
        val cleanIssues = scanner.scanLocaleReadiness(options())
        val blockingForRoot = cleanIssues.filter {
            it.resourceRootPath == root && it.code in setOf(
                LocaleIssueCode.LEGACY_NEEDS_MIGRATION, LocaleIssueCode.UNBOUND_FOLDER,
                LocaleIssueCode.CONFLICT, LocaleIssueCode.BINDING_INVALID, LocaleIssueCode.SYNTAX_INVALID,
            )
        }
        assertTrue("migrated folder must be clean: $blockingForRoot", blockingForRoot.isEmpty())

        val scanned = scanner.scan(options())
        val greetingRow = scanned.rows.single { it.key == "greeting" && it.localeTag == "cnr" }
        assertEquals(ResourceKind.ANDROID_RES, greetingRow.originKind)
        assertEquals(root, greetingRow.resourceRootPath)
        assertTrue("row must point at canonical folder: ${greetingRow.localeFilePath}", greetingRow.localeFilePath?.replace('\\', '/')?.endsWith("/values-b+sr+Latn+ME/strings.xml") == true)
        val applied = TranslationApplier(project).apply(listOf(greetingRow.copy(proposedText = "Zdravo")))
        assertTrue("apply errors: ${applied.errors}", applied.errors.isEmpty())
        assertEquals(1, applied.appliedCount)
        val migratedText = Files.readString(canonicalFolder.resolve("strings.xml"))
        assertTrue("translation must be written to canonical folder: $migratedText", migratedText.contains("Zdravo"))
        val appliedMeta = metadata(root, ResourceKind.ANDROID_RES)
        assertEquals(titleHash, SourceChangeMetadataStore.hashFor(appliedMeta, "cnr", "title"))
        assertEquals(greetingHash, SourceChangeMetadataStore.hashFor(appliedMeta, "cnr", "greeting"))
        val rescan = scanner.scan(options())
        assertTrue("applied row must be stable/up-to-date", rescan.rows.none { it.key == "greeting" && it.localeTag == "cnr" })

        val targets = scanner.scanLanguageTargets(options())
        val state = ToolWindowUiState(
            languageTargets = targets,
            detectedLocales = rescan.detectedLocales,
            localeIssues = scanner.scanLocaleReadiness(options()),
        )
        val dialog = LanguageSettingsDialog(
            project = project,
            stateProvider = { state },
            settingsProvider = { mapOf(root to readSettings(root, ResourceKind.ANDROID_RES)) },
            saveConsumer = {},
            profileProvider = { "ANDROID_API_21" },
        )
        val panel = dialog.buildCenterPanelForTest()
        val table = findTable(panel)!!
        var selected = false
        for (i in 0 until table.rowCount) {
            table.setRowSelectionInterval(i, i)
            if (dialog.selectedRowForTest()?.rootResourceRootPath == root && dialog.selectedRowForTest()?.localeTag == "cnr") {
                selected = true
                break
            }
        }
        assertTrue("canonical cnr row must exist after migration", selected)
        assertEquals(1, (0 until table.rowCount).count { i ->
            table.setRowSelectionInterval(i, i)
            dialog.selectedRowForTest()?.rootResourceRootPath == root && dialog.selectedRowForTest()?.internalLocaleTag == "cnr"
        })
        val migrateButton = findButton(panel, "migrateLocaleFolder")!!
        assertFalse("clean row must not offer migration", migrateButton.isEnabled)
        val saved = dialog.settingsForSave()
        val savedScope = saved[root]!!
        assertEquals(cnrSettings, savedScope.languages["cnr"])
        assertEquals(true, savedScope.languages["de"]?.disabled)
        assertEquals(listOf("values-b+sr+Latn+ME"), savedScope.folderBindings.map { it.qualifier })
        assertEquals("cnr", savedScope.folderBindings.single().localeTag)
    }

    fun testLegacyMigrationToWorkingStatePreservesAliasIdentity() {
        val root = rootPath("app/src/main/res")
        val aliasKey = "cnr-Latn"
        addResource("app/src/main/res", "values", baseXml)
        addResource("app/src/main/res", "values-cnr", titleOnlyXml)
        val aliasSettings = LanguageSettings(
            translationLocaleTag = "cnr-Latn",
            instructions = "Alias steering",
            instructionsProvenance = "CUSTOM",
            instructionMode = InstructionMode.APPEND,
        )
        writeSettings(root, ResourceKind.ANDROID_RES, mapOf(aliasKey to aliasSettings))
        val titleHash = SourceChangeMarkerSupport.computeSourceHash("Title", null)
        upsertHash(root, ResourceKind.ANDROID_RES, aliasKey, "title", titleHash)
        val scanner = StringsXmlScanner(project)
        val legacy = scanner.scanLocaleReadiness(options()).single {
            it.resourceRootPath == root && it.qualifier == "values-cnr" && it.code == LocaleIssueCode.LEGACY_NEEDS_MIGRATION
        }
        assertEquals(aliasKey, legacy.internalLocaleTag)
        assertEquals(aliasKey, legacy.targetInternalTag)
        assertTrue(LocaleIssueProjector.matchesRow(legacy, root, ResourceKind.ANDROID_RES, aliasKey, aliasKey))

        val request = MigrationRequest(root, ResourceKind.ANDROID_RES, "ANDROID_API_21", "values-cnr", "values-b+sr+Latn+ME", aliasKey)
        assertTrue("preview must be valid: ${LocaleMigrationEngine.preview(request)}", LocaleMigrationEngine.preview(request) is MigrationPreviewResult.Valid)
        assertTrue(LocaleMigrationEngine.migrate(request) is LocaleMigrationOutcome.Completed)
        val afterSettings = readSettings(root, ResourceKind.ANDROID_RES)
        assertEquals(setOf(aliasKey), afterSettings.languages.keys)
        assertEquals(aliasSettings, afterSettings.languages[aliasKey])
        assertEquals(aliasKey, afterSettings.folderBindings.single().localeTag)
        assertEquals(titleHash, SourceChangeMetadataStore.hashFor(metadata(root, ResourceKind.ANDROID_RES), aliasKey, "title"))

        refreshRoot(root)
        val issuesAfter = scanner.scanLocaleReadiness(options()).filter { it.resourceRootPath == root }
        assertTrue("migrated alias folder must be clean: $issuesAfter", issuesAfter.none {
            it.code in setOf(LocaleIssueCode.LEGACY_NEEDS_MIGRATION, LocaleIssueCode.SYNTAX_INVALID, LocaleIssueCode.CONFLICT, LocaleIssueCode.UNBOUND_FOLDER, LocaleIssueCode.BINDING_INVALID)
        })
        val row = scanner.scan(options()).rows.single { it.resourceRootPath == root && it.localeTag == aliasKey && it.key == "greeting" }
        assertTrue(row.localeFilePath?.replace('\\', '/')?.endsWith("/values-b+sr+Latn+ME/strings.xml") == true)
        val applied = TranslationApplier(project).apply(listOf(row.copy(proposedText = "Zdravo alias")))
        assertTrue(applied.errors.joinToString("; "), applied.errors.isEmpty())
        assertEquals(1, applied.appliedCount)
        assertTrue(Files.readString(Path.of(root).resolve("values-b+sr+Latn+ME/strings.xml")).contains("Zdravo alias"))
        assertEquals(
            SourceChangeMarkerSupport.computeSourceHash("Greeting", null),
            SourceChangeMetadataStore.hashFor(metadata(root, ResourceKind.ANDROID_RES), aliasKey, "greeting"),
        )
        assertEquals(aliasKey, readSettings(root, ResourceKind.ANDROID_RES).languages.keys.single())
    }

    fun testSameBasenameMultiRootMigrationIsolationAndIndependentApply() {
        val rootA = rootPath("app/src/main/res")
        val rootB = rootPath("feature/src/main/res")
        addResource("app/src/main/res", "values", baseXml)
        addResource("app/src/main/res", "values-cnr", titleOnlyXml)
        addResource("feature/src/main/res", "values", baseXml)
        addResource("feature/src/main/res", "values-cnr", titleOnlyXml)
        val hashA = SourceChangeMarkerSupport.computeSourceHash("Title", null)
        val hashB = hashA
        writeSettings(rootA, ResourceKind.ANDROID_RES, mapOf("cnr" to LanguageSettings(instructions = "A")))
        writeSettings(rootB, ResourceKind.ANDROID_RES, mapOf("cnr" to LanguageSettings(instructions = "B")))
        upsertHash(rootA, ResourceKind.ANDROID_RES, "cnr", "title", hashA)
        upsertHash(rootB, ResourceKind.ANDROID_RES, "cnr", "title", hashB)

        val scanner = StringsXmlScanner(project)
        val issues = scanner.scanLocaleReadiness(options())
        val warningA = issues.single { it.code == LocaleIssueCode.LEGACY_NEEDS_MIGRATION && it.qualifier == "values-cnr" && it.resourceRootPath == rootA }
        val warningB = issues.single { it.code == LocaleIssueCode.LEGACY_NEEDS_MIGRATION && it.qualifier == "values-cnr" && it.resourceRootPath == rootB }
        assertNotEquals(warningA.id, warningB.id)
        assertEquals("res", warningA.rootRelativePath)
        assertEquals("res", warningB.rootRelativePath)

        val requestA = MigrationRequest(rootA, ResourceKind.ANDROID_RES, "ANDROID_API_21", "values-cnr", "values-b+sr+Latn+ME", "cnr")
        assertTrue(LocaleMigrationEngine.migrate(requestA) is LocaleMigrationOutcome.Completed)
        refreshRoot(rootA)
        val issuesAfterA = scanner.scanLocaleReadiness(options())
        assertTrue(issuesAfterA.none { it.resourceRootPath == rootA && it.code == LocaleIssueCode.LEGACY_NEEDS_MIGRATION && it.qualifier == "values-cnr" })
        assertTrue("root B must still keep legacy warning", issuesAfterA.any { it.resourceRootPath == rootB && it.code == LocaleIssueCode.LEGACY_NEEDS_MIGRATION && it.qualifier == "values-cnr" })
        assertTrue(Files.isDirectory(Path.of(rootB).resolve("values-cnr")))
        assertFalse(Files.exists(Path.of(rootB).resolve("values-b+sr+Latn+ME")))
        assertEquals("B", readSettings(rootB, ResourceKind.ANDROID_RES).languages["cnr"]?.instructions)
        assertEquals(hashB, SourceChangeMetadataStore.hashFor(metadata(rootB, ResourceKind.ANDROID_RES), "cnr", "title"))
        assertEquals("A", readSettings(rootA, ResourceKind.ANDROID_RES).languages["cnr"]?.instructions)

        val rowA = scanner.scan(options()).rows.single { it.key == "greeting" && it.localeTag == "cnr" && it.resourceRootPath == rootA }
        val applyA = TranslationApplier(project).apply(listOf(rowA.copy(proposedText = "A-translation")))
        assertTrue(applyA.errors.joinToString("; "), applyA.errors.isEmpty())
        assertTrue(Files.readString(Path.of(rootA).resolve("values-b+sr+Latn+ME/strings.xml")).contains("A-translation"))
        assertTrue(Files.readString(Path.of(rootB).resolve("values-cnr/strings.xml")).contains("Naslov"))
        val bytesBeforeB = Files.readAllBytes(Path.of(rootB).resolve("values-cnr/strings.xml"))

        val requestB = MigrationRequest(rootB, ResourceKind.ANDROID_RES, "ANDROID_API_21", "values-cnr", "values-b+sr+Latn+ME", "cnr")
        assertTrue(LocaleMigrationEngine.migrate(requestB) is LocaleMigrationOutcome.Completed)
        refreshRoot(rootB)
        assertTrue(scanner.scanLocaleReadiness(options()).none { it.resourceRootPath in setOf(rootA, rootB) && it.code == LocaleIssueCode.LEGACY_NEEDS_MIGRATION })
        val rowB = scanner.scan(options()).rows.single { it.key == "greeting" && it.localeTag == "cnr" && it.resourceRootPath == rootB }
        assertEquals(bytesBeforeB.toList(), Files.readAllBytes(Path.of(rootB).resolve("values-b+sr+Latn+ME/strings.xml")).toList())
        val applyB = TranslationApplier(project).apply(listOf(rowB.copy(proposedText = "B-translation")))
        assertTrue(applyB.errors.joinToString("; "), applyB.errors.isEmpty())
        assertTrue(Files.readString(Path.of(rootB).resolve("values-b+sr+Latn+ME/strings.xml")).contains("B-translation"))
        assertEquals(SourceChangeMarkerSupport.computeSourceHash("Greeting", null), SourceChangeMetadataStore.hashFor(metadata(rootB, ResourceKind.ANDROID_RES), "cnr", "greeting"))
        assertTrue(Files.readString(Path.of(rootA).resolve("values-b+sr+Latn+ME/strings.xml")).contains("A-translation"))
    }

    fun testAndroidAndComposeSameQualifierAreKindProfileScopedThroughMigration() {
        val androidRoot = rootPath("lib/src/main/res")
        val composeRoot = rootPath("shared/src/commonMain/composeResources")
        addResource("lib/src/main/res", "values", baseXml)
        addResource("lib/src/main/res", "values-en-rGB", titleOnlyXml)
        addResource("shared/src/commonMain/composeResources", "values", baseXml)
        addResource("shared/src/commonMain/composeResources", "values-en-rGB", titleOnlyXml)
        writeSettings(
            androidRoot, ResourceKind.ANDROID_RES, mapOf("en-GB" to LanguageSettings(instructions = "android")),
            bindings = listOf(binding(androidRoot, ResourceKind.ANDROID_RES, "values-en-rGB", "en-GB", "en-GB")),
        )
        writeSettings(composeRoot, ResourceKind.COMPOSE_RESOURCES, mapOf("en-GB" to LanguageSettings(instructions = "compose")))

        val scanner = StringsXmlScanner(project)
        val issues = scanner.scanLocaleReadiness(options())
        val legacy = issues.filter { it.code == LocaleIssueCode.LEGACY_NEEDS_MIGRATION && it.qualifier == "values-en-rGB" }
        assertEquals(1, legacy.size)
        assertEquals(composeRoot, legacy.single().resourceRootPath)
        assertEquals("COMPOSE_1_10", legacy.single().profileId)
        assertEquals("values-b+en+GB", legacy.single().canonicalQualifier)
        assertTrue(issues.none { it.resourceRootPath == androidRoot && it.qualifier == "values-en-rGB" && it.code == LocaleIssueCode.LEGACY_NEEDS_MIGRATION })
        val androidResolution = PlatformLocaleRegistry.resolveFolder(
            "values-en-rGB", ResourceKind.ANDROID_RES, "ANDROID_API_21", androidRoot, readSettings(androidRoot, ResourceKind.ANDROID_RES),
        )
        assertTrue(androidResolution.acceptedRelease)
        assertTrue(androidResolution.issues.isEmpty())

        val request = MigrationRequest(composeRoot, ResourceKind.COMPOSE_RESOURCES, "COMPOSE_1_10", "values-en-rGB", "values-b+en+GB", "en-GB")
        assertTrue("compose migration preview: ${LocaleMigrationEngine.preview(request)}", LocaleMigrationEngine.preview(request) is MigrationPreviewResult.Valid)
        assertTrue(LocaleMigrationEngine.migrate(request) is LocaleMigrationOutcome.Completed)
        refreshRoot(composeRoot)
        assertTrue(scanner.scanLocaleReadiness(options()).none { it.resourceRootPath == composeRoot && it.code == LocaleIssueCode.LEGACY_NEEDS_MIGRATION })
        assertTrue(Files.isDirectory(Path.of(androidRoot).resolve("values-en-rGB")))
        val row = scanner.scan(options()).rows.single { it.key == "greeting" && it.localeTag == "en-GB" && it.resourceRootPath == composeRoot }
        val applied = TranslationApplier(project).apply(listOf(row.copy(proposedText = "Hello")))
        assertTrue(applied.errors.joinToString("; "), applied.errors.isEmpty())
        assertTrue(Files.readString(Path.of(composeRoot).resolve("values-b+en+GB/strings.xml")).contains("Hello"))
        assertTrue(Files.readString(Path.of(androidRoot).resolve("values-en-rGB/strings.xml")).contains("Naslov"))
    }

    fun testComposeAcceptedAlternatesAndCanonicalAreOperableWithoutWarnings() {
        val cnrRoot = rootPath("shared/src/commonMain/composeResources")
        val enRoot = rootPath("shared2/src/commonMain/composeResources")
        addResource("shared/src/commonMain/composeResources", "values", baseXml)
        addResource("shared/src/commonMain/composeResources", "values-cnr", titleOnlyXml)
        addResource("shared2/src/commonMain/composeResources", "values", baseXml)
        addResource("shared2/src/commonMain/composeResources", "values-b+en+GB", titleOnlyXml)
        writeSettings(
            cnrRoot, ResourceKind.COMPOSE_RESOURCES, mapOf("cnr" to LanguageSettings(instructions = "accepted")),
            bindings = listOf(binding(cnrRoot, ResourceKind.COMPOSE_RESOURCES, "values-cnr", "cnr-Latn", "cnr")),
        )
        writeSettings(
            enRoot, ResourceKind.COMPOSE_RESOURCES, mapOf("en-GB" to LanguageSettings(instructions = "canonical")),
            bindings = listOf(binding(enRoot, ResourceKind.COMPOSE_RESOURCES, "values-b+en+GB", "en-GB", "en-GB")),
        )

        val scanner = StringsXmlScanner(project)
        val issues = scanner.scanLocaleReadiness(options())
        assertTrue("accepted alternate/canonical must not warn: $issues", issues.none { it.resourceRootPath in setOf(cnrRoot, enRoot) })
        val cnrResolution = PlatformLocaleRegistry.resolveFolder(
            "values-cnr", ResourceKind.COMPOSE_RESOURCES, "COMPOSE_1_10", cnrRoot, readSettings(cnrRoot, ResourceKind.COMPOSE_RESOURCES),
        )
        assertTrue(cnrResolution.acceptedRelease)
        assertEquals("values-b+cnr+Latn", cnrResolution.canonicalQualifier)
        assertTrue(cnrResolution.issues.isEmpty())

        val rows = scanner.scan(options()).rows
        val rowCnr = rows.single { it.localeTag == "cnr" && it.resourceRootPath == cnrRoot && it.key == "greeting" }
        val rowEn = rows.single { it.localeTag == "en-GB" && it.resourceRootPath == enRoot && it.key == "greeting" }
        val apply = TranslationApplier(project).apply(
            listOf(rowCnr.copy(proposedText = "Zdravo"), rowEn.copy(proposedText = "Hello")),
        )
        assertTrue("accepted alternate/canonical apply errors: ${apply.errors}", apply.errors.isEmpty())
        assertEquals(2, apply.appliedCount)
        assertTrue(Files.readString(Path.of(cnrRoot).resolve("values-cnr/strings.xml")).contains("Zdravo"))
        assertTrue(Files.readString(Path.of(enRoot).resolve("values-b+en+GB/strings.xml")).contains("Hello"))
    }

    fun testCompose19RuntimeUnverifiedIsWarningNotWorkingMigrationTarget() {
        writeGradleProfile("android { defaultConfig { minSdk = 21 } }\norg.jetbrains.compose version \"1.9.0\"\n")
        val root = rootPath("shared/src/commonMain/composeResources")
        addResource("shared/src/commonMain/composeResources", "values", baseXml)
        addResource("shared/src/commonMain/composeResources", "values-en-rGB", titleOnlyXml)
        addResource("shared/src/commonMain/composeResources", "values-cnr", titleOnlyXml)
        writeSettings(
            root, ResourceKind.COMPOSE_RESOURCES,
            mapOf("en-GB" to LanguageSettings(), "cnr" to LanguageSettings()),
            bindings = listOf(binding(root, ResourceKind.COMPOSE_RESOURCES, "values-cnr", "cnr-Latn", "cnr")),
        )
        val scanner = StringsXmlScanner(project)
        val issues = scanner.scanLocaleReadiness(options())
        assertEquals("", "COMPOSE_1_9", ProjectLocaleProfilesProxy.profile(project, ResourceKind.COMPOSE_RESOURCES))
        val runtimeIssue = issues.single { it.resourceRootPath == root && it.code == LocaleIssueCode.RUNTIME_UNVERIFIED && it.qualifier == "values-cnr" }
        assertEquals("COMPOSE_1_9", runtimeIssue.profileId)
        val unverified = PlatformLocaleRegistry.resolveFolder(
            "values-b+en+GB", ResourceKind.COMPOSE_RESOURCES, "COMPOSE_1_9", root, LocalizePipeSettings(),
        )
        assertFalse(unverified.acceptedRelease)
        assertTrue(unverified.issues.any { it.code == LocaleIssueCode.RUNTIME_UNVERIFIED })
        val refusal = PlatformLocaleRegistry.addRefusal(unverified.candidate!!, "COMPOSE_1_9")
        assertNotNull("runtime-unverified target must refuse new creation/migration", refusal)
        assertEquals(LocaleIssueCode.RUNTIME_UNVERIFIED, refusal!!.code)

        val request = MigrationRequest(root, ResourceKind.COMPOSE_RESOURCES, "COMPOSE_1_9", "values-en-rGB", "values-b+en+GB", "en-GB")
        val preview = LocaleMigrationEngine.preview(request)
        assertTrue(preview is MigrationPreviewResult.Blocked)
        assertTrue("unverified target must not be a migration target: $preview", (preview as MigrationPreviewResult.Blocked).code in setOf("TARGET_NOT_ACCEPTED", "TARGET_EXISTS"))
        val legacyIssue = issues.firstOrNull { it.resourceRootPath == root && it.code == LocaleIssueCode.LEGACY_NEEDS_MIGRATION && it.qualifier == "values-en-rGB" }
        // Compose 1.9 has no working target; existing syntax-valid folder remains readable with warning.
        assertNotNull(legacyIssue)
    }

    fun testConflictBlockedThenExplicitRemoveAndMigrationApply() {
        val root = rootPath("app/src/main/res")
        addResource("app/src/main/res", "values", baseXml)
        addResource("app/src/main/res", "values-cnr", titleOnlyXml)
        val cross = binding(root, ResourceKind.ANDROID_RES, "values-cnr", "de", "de")
        writeSettings(root, ResourceKind.ANDROID_RES, mapOf("cnr" to LanguageSettings(instructions = "keep")), listOf(cross))

        val scanner = StringsXmlScanner(project)
        val issues = scanner.scanLocaleReadiness(options())
        val invalid = issues.single { it.resourceRootPath == root && it.code == LocaleIssueCode.BINDING_INVALID && it.qualifier == "values-cnr" }
        assertEquals(ResourceKind.ANDROID_RES, invalid.kind)
        assertEquals("ANDROID_API_21", invalid.profileId)

        val request = MigrationRequest(root, ResourceKind.ANDROID_RES, "ANDROID_API_21", "values-cnr", "values-b+sr+Latn+ME", "cnr")
        val blocked = LocaleMigrationEngine.preview(request)
        assertTrue(blocked is MigrationPreviewResult.Blocked)
        assertEquals("BINDING_CONFLICT", (blocked as MigrationPreviewResult.Blocked).code)

        val fixed = LocalizePipeSettingsStore.updateRootScope(root, ResourceKind.ANDROID_RES) { scope ->
            scope.copy(folderBindings = explicitRemoveFolderBindings(scope.folderBindings, "cnr", "values-cnr"))
        }
        assertTrue(fixed is de.aarondietz.localizepipe.scan.SettingsWriteResult.Ok)
        assertTrue(LocaleMigrationEngine.preview(request) is MigrationPreviewResult.Valid)
        assertTrue(LocaleMigrationEngine.migrate(request) is LocaleMigrationOutcome.Completed)
        refreshRoot(root)
        val clean = scanner.scanLocaleReadiness(options())
        assertTrue(clean.none { it.resourceRootPath == root && it.code in setOf(LocaleIssueCode.LEGACY_NEEDS_MIGRATION, LocaleIssueCode.UNBOUND_FOLDER, LocaleIssueCode.CONFLICT, LocaleIssueCode.BINDING_INVALID) })
        assertEquals("keep", readSettings(root, ResourceKind.ANDROID_RES).languages["cnr"]?.instructions)
        val row = scanner.scan(options()).rows.single { it.key == "greeting" && it.localeTag == "cnr" }
        val applied = TranslationApplier(project).apply(listOf(row.copy(proposedText = "Zdravo")))
        assertTrue("post-repair apply errors: ${applied.errors}", applied.errors.isEmpty())
        assertTrue(Files.readString(Path.of(root).resolve("values-b+sr+Latn+ME/strings.xml")).contains("Zdravo"))
    }

    fun testCrashRecoveryResumesForwardToWorkingState() {
        val root = rootPath("app/src/main/res")
        addResource("app/src/main/res", "values", baseXml)
        addResource("app/src/main/res", "values-cnr", titleOnlyXml)
        val titleHash = SourceChangeMarkerSupport.computeSourceHash("Title", null)
        writeSettings(root, ResourceKind.ANDROID_RES, mapOf("cnr" to LanguageSettings(instructions = "recover", instructionMode = InstructionMode.APPEND)))
        upsertHash(root, ResourceKind.ANDROID_RES, "cnr", "title", titleHash)
        val request = MigrationRequest(root, ResourceKind.ANDROID_RES, "ANDROID_API_21", "values-cnr", "values-b+sr+Latn+ME", "cnr")

        val crashed = LocaleMigrationEngine.migrate(request) { stage ->
            if (stage == "journal-rename-step") throw IllegalStateException("injected crash at $stage")
        }
        assertTrue(crashed is LocaleMigrationOutcome.Blocked)
        assertTrue(Files.exists(Path.of(LocaleMigrationEngine.journalPath(root, ResourceKind.ANDROID_RES))))
        val recovery = LocaleMigrationEngine.recover(root, ResourceKind.ANDROID_RES, "ANDROID_API_21")
        assertTrue("recovery must complete: $recovery", recovery is RecoveryOutcome.Completed)
        assertFalse(Files.exists(Path.of(LocaleMigrationEngine.journalPath(root, ResourceKind.ANDROID_RES))))
        assertFalse(Files.exists(Path.of(root).resolve("values-cnr")))
        assertTrue(Files.isDirectory(Path.of(root).resolve("values-b+sr+Latn+ME")))
        val settings = readSettings(root, ResourceKind.ANDROID_RES)
        assertEquals("recover", settings.languages["cnr"]?.instructions)
        assertEquals(InstructionMode.APPEND, settings.languages["cnr"]?.instructionMode)
        assertEquals("cnr", settings.folderBindings.single().localeTag)
        assertEquals(titleHash, SourceChangeMetadataStore.hashFor(metadata(root, ResourceKind.ANDROID_RES), "cnr", "title"))
        refreshRoot(root)
        val scanner = StringsXmlScanner(project)
        assertTrue(scanner.scanLocaleReadiness(options()).none { it.resourceRootPath == root && it.code == LocaleIssueCode.LEGACY_NEEDS_MIGRATION })
        val row = scanner.scan(options()).rows.single { it.key == "greeting" && it.localeTag == "cnr" }
        val applied = TranslationApplier(project).apply(listOf(row.copy(proposedText = "Zdravo")))
        assertTrue(applied.errors.joinToString("; "), applied.errors.isEmpty())
        assertTrue(Files.readString(Path.of(root).resolve("values-b+sr+Latn+ME/strings.xml")).contains("Zdravo"))
    }

    fun testUnknownProfileExistingFolderStaysOperableAndUpdatesRealRootHash() {
        writeGradleProfile("// no minSdk metadata\n")
        val root = rootPath("app/src/main/res")
        addResource("app/src/main/res", "values", baseXml)
        addResource("app/src/main/res", "values-b+sr+Latn+ME", titleOnlyXml)
        val titleHash = SourceChangeMarkerSupport.computeSourceHash("Title", null)
        writeSettings(
            root, ResourceKind.ANDROID_RES, mapOf("cnr" to LanguageSettings(instructions = "unknown-profile")),
            bindings = listOf(binding(root, ResourceKind.ANDROID_RES, "values-b+sr+Latn+ME", "sr-Latn-ME", "cnr")),
        )
        upsertHash(root, ResourceKind.ANDROID_RES, "cnr", "title", titleHash)

        val scanner = StringsXmlScanner(project)
        val issues = scanner.scanLocaleReadiness(options())
        val unknown = issues.single { it.resourceRootPath == root && it.code == LocaleIssueCode.UNKNOWN_PROFILE }
        assertNull(unknown.profileId)
        assertEquals("UNKNOWN_PROFILE", LocaleIssueProjector.profileToken(unknown.profileId))
        assertEquals(ResourceKind.ANDROID_RES, unknown.kind)

        val rows = scanner.scan(options()).rows
        val row = rows.single { it.key == "greeting" && it.localeTag == "cnr" && it.resourceRootPath == root }
        val beforeSettings = readSettings(root, ResourceKind.ANDROID_RES)
        val applied = TranslationApplier(project).apply(listOf(row.copy(proposedText = "Zdravo")))
        assertTrue("existing syntax-valid folder must apply under unknown profile: ${applied.errors}", applied.errors.isEmpty())
        assertEquals(1, applied.appliedCount)
        assertTrue(Files.readString(Path.of(root).resolve("values-b+sr+Latn+ME/strings.xml")).contains("Zdravo"))
        assertEquals(titleHash, SourceChangeMetadataStore.hashFor(metadata(root, ResourceKind.ANDROID_RES), "cnr", "title"))
        assertEquals(SourceChangeMarkerSupport.computeSourceHash("Greeting", null), SourceChangeMetadataStore.hashFor(metadata(root, ResourceKind.ANDROID_RES), "cnr", "greeting"))
        val afterSettings = readSettings(root, ResourceKind.ANDROID_RES)
        assertEquals(beforeSettings.folderBindings, afterSettings.folderBindings)
        assertEquals(beforeSettings.languages, afterSettings.languages)

        writeGradleProfile("android { defaultConfig { minSdk = 21 } }\n")
        val supportedIssues = scanner.scanLocaleReadiness(options())
        assertTrue(supportedIssues.none {
            it.resourceRootPath == root && it.code in setOf(
                LocaleIssueCode.UNKNOWN_PROFILE, LocaleIssueCode.LEGACY_NEEDS_MIGRATION,
                LocaleIssueCode.UNBOUND_FOLDER, LocaleIssueCode.BINDING_INVALID, LocaleIssueCode.CONFLICT,
            )
        })
    }









    private fun untickOnboardingTargetAndCommit(
        session: de.aarondietz.localizepipe.ui.onboarding.WizardSession,
        page: de.aarondietz.localizepipe.ui.onboarding.WizardPage,
        tag: String,
        done: () -> Boolean,
    ) {
        val component = page.component()
        fun boxes(c: java.awt.Container): List<JCheckBox> {
            val out = mutableListOf<JCheckBox>()
            for (child in c.components) {
                if (child is JCheckBox) out += child
                if (child is java.awt.Container) out += boxes(child)
            }
            return out
        }
        val label = de.aarondietz.localizepipe.model.LocaleDisplayUtil.localeDisplayLabel(tag)
        val box = boxes(component).firstOrNull { it.text == label }
            ?: error("Missing onboarding checkbox for $tag ($label)")
        assertTrue("Saved target $tag should start ticked", box.isSelected)
        box.doClick()
        assertFalse("Unticking $tag must clear the checkbox", box.isSelected)
        page.commit()
        val deadline = System.nanoTime() + 5_000_000_000L
        var last: Throwable? = null
        while (System.nanoTime() < deadline) {
            try {
                if (done()) return
            } catch (t: Throwable) {
                last = t
            }
            Thread.sleep(25)
        }
        fail("Onboarding commit did not persist in time${last?.let { ": $it" } ?: ""}")
    }

    fun testOnboardingUntickingSavedTargetRemovesRowAndPreservesSteeringDisabledRowsAndBindings() {
        writeGradleProfile("android { defaultConfig { minSdk = 21 } }\n")
        val base = Path.of(project.basePath!!).toAbsolutePath().normalize()
        val root = base.resolve("src/main/res").toString().replace('\\', '/')
        Files.createDirectories(Path.of(root).resolve("values"))
        Files.writeString(Path.of(root).resolve("values/strings.xml"), baseXml)
        Files.createDirectories(Path.of(root).resolve("values-de"))
        Files.writeString(Path.of(root).resolve("values-de/strings.xml"), titleOnlyXml)
        val deBinding = binding(root, ResourceKind.ANDROID_RES, "values-de", "de", "de")
        writeSettings(
            root, ResourceKind.ANDROID_RES,
            mapOf(
                "fr" to LanguageSettings(translationLocaleTag = "fr"),
                "de" to LanguageSettings(translationLocaleTag = "de", instructions = "keep steering"),
                "es" to LanguageSettings(translationLocaleTag = "es", disabled = true),
            ),
            bindings = listOf(deBinding),
        )
        val session = de.aarondietz.localizepipe.ui.onboarding.WizardSession(
            project,
            de.aarondietz.localizepipe.settings.TranslationSettingsService(),
            de.aarondietz.localizepipe.settings.ProjectScanSettingsService(),
        )
        val page = de.aarondietz.localizepipe.ui.onboarding.LanguagesPage(session)
        untickOnboardingTargetAndCommit(session, page, "fr") {
            !readSettings(root, ResourceKind.ANDROID_RES).languages.containsKey("fr")
        }
        val saved = readSettings(root, ResourceKind.ANDROID_RES)
        assertFalse("Unticked saved fr row must be removed: ${saved.languages.keys}", saved.languages.containsKey("fr"))
        assertEquals("keep steering", saved.languages["de"]?.instructions)
        assertTrue("disabled row must be preserved", saved.languages["es"]?.disabled == true)
        assertEquals("existing bindings preserved", listOf(deBinding), saved.folderBindings)
    }

    fun testOnboardingUnknownProfileUntickingSavedTargetRemovesRowWithoutCreatingBindings() {
        writeGradleProfile("// no android minSdk / compose version metadata\n")
        val base = Path.of(project.basePath!!).toAbsolutePath().normalize()
        val root = base.resolve("src/main/res").toString().replace('\\', '/')
        Files.createDirectories(Path.of(root).resolve("values"))
        Files.writeString(Path.of(root).resolve("values/strings.xml"), baseXml)
        writeSettings(
            root, ResourceKind.ANDROID_RES,
            mapOf(
                "fr" to LanguageSettings(translationLocaleTag = "fr"),
                "de" to LanguageSettings(translationLocaleTag = "de", instructions = "keep steering"),
            ),
        )
        val session = de.aarondietz.localizepipe.ui.onboarding.WizardSession(
            project,
            de.aarondietz.localizepipe.settings.TranslationSettingsService(),
            de.aarondietz.localizepipe.settings.ProjectScanSettingsService(),
        )
        val page = de.aarondietz.localizepipe.ui.onboarding.LanguagesPage(session)
        untickOnboardingTargetAndCommit(session, page, "fr") {
            !readSettings(root, ResourceKind.ANDROID_RES).languages.containsKey("fr")
        }
        val saved = readSettings(root, ResourceKind.ANDROID_RES)
        assertFalse("Unticked saved fr row must be removed under unknown profile", saved.languages.containsKey("fr"))
        assertEquals("keep steering", saved.languages["de"]?.instructions)
        assertTrue("unknown profile must not create bindings: ${saved.folderBindings}", saved.folderBindings.isEmpty())
    }


    fun testUppercaseLegacyLanguageSpellingsAreDiagnosticOnlyAcrossKinds() {
        writeGradleProfile("android { defaultConfig { minSdk = 21 } }\norg.jetbrains.compose version \"1.10.0\"\n")
        val androidRel = "uppercase-legacy/src/main/res"
        val composeRel = "shared/src/commonMain/composeResources"
        val androidRoot = rootPath(androidRel)
        val composeRoot = rootPath(composeRel)
        addResource(androidRel, "values", baseXml)
        addResource(androidRel, "values-EN", titleOnlyXml)
        addResource(androidRel, "values-EN-rGB", titleOnlyXml)
        addResource(androidRel, "values-En-rUS", titleOnlyXml)
        addResource(composeRel, "values", baseXml)
        addResource(composeRel, "values-EN", titleOnlyXml)
        addResource(composeRel, "values-EN-rGB", titleOnlyXml)
        val malformedFiles = listOf(
            Path.of(androidRoot).resolve("values-EN/strings.xml"),
            Path.of(androidRoot).resolve("values-EN-rGB/strings.xml"),
            Path.of(androidRoot).resolve("values-En-rUS/strings.xml"),
            Path.of(composeRoot).resolve("values-EN/strings.xml"),
            Path.of(composeRoot).resolve("values-EN-rGB/strings.xml"),
        )
        val before = malformedFiles.map { Files.readAllBytes(it) }
        val scanner = StringsXmlScanner(project)
        val scan = scanner.scan(options())
        assertTrue(
            "uppercase legacy folders must not produce rows",
            scan.rows.none { row ->
                row.resourceRootPath in setOf(androidRoot, composeRoot) &&
                    malformedFiles.any { it.toString().replace('\\', '/') == row.localeFilePath?.replace('\\', '/') }
            },
        )
        val readiness = scanner.scanLocaleReadiness(options())
        for (folder in listOf("values-EN", "values-EN-rGB", "values-En-rUS")) {
            assertTrue(
                "Android $folder must report blocking SYNTAX_INVALID: $readiness",
                readiness.any {
                    it.resourceRootPath == androidRoot && it.qualifier == folder &&
                        it.code == LocaleIssueCode.SYNTAX_INVALID &&
                        it.severity == de.aarondietz.localizepipe.model.LocaleIssueSeverity.BLOCKING
                },
            )
        }
        for (folder in listOf("values-EN", "values-EN-rGB")) {
            assertTrue(
                "Compose $folder must report blocking SYNTAX_INVALID: $readiness",
                readiness.any {
                    it.resourceRootPath == composeRoot && it.qualifier == folder &&
                        it.code == LocaleIssueCode.SYNTAX_INVALID &&
                        it.severity == de.aarondietz.localizepipe.model.LocaleIssueSeverity.BLOCKING
                },
            )
        }
        data class MalRow(val root: String, val path: String, val tag: String, val kind: ResourceKind, val qualifier: String)
        val malRows = listOf(
            MalRow(androidRoot, malformedFiles[0].toString().replace('\\', '/'), "en", ResourceKind.ANDROID_RES, "EN"),
            MalRow(composeRoot, malformedFiles[3].toString().replace('\\', '/'), "en", ResourceKind.COMPOSE_RESOURCES, "EN"),
        ).mapIndexed { i, m ->
            StringEntryRow(
                id = "uppercase-malformed-$i",
                key = "title",
                baseText = "Title",
                localizedText = null,
                proposedText = "ShouldNotWrite",
                localeTag = m.tag,
                localeQualifierRaw = m.qualifier,
                localeFilePath = m.path,
                resourceRootPath = m.root,
                moduleName = null,
                originKind = m.kind,
                status = de.aarondietz.localizepipe.model.RowStatus.MISSING,
                rootRelativePath = if (m.kind == ResourceKind.ANDROID_RES) "res" else "composeResources",
                internalLocaleTag = m.tag,
            )
        }
        val applied = TranslationApplier(project).apply(malRows)
        assertEquals(0, applied.appliedCount)
        assertTrue("uppercase malformed apply must be refused: ${applied.errors}", applied.errors.isNotEmpty())
        before.forEachIndexed { i, bytes -> assertArrayEquals("malformed folder $i bytes unchanged after apply", bytes, Files.readAllBytes(malformedFiles[i])) }
        assertNull(SourceChangeMetadataStore.hashFor(metadata(androidRoot, ResourceKind.ANDROID_RES), "en", "title"))
        assertNull(SourceChangeMetadataStore.hashFor(metadata(composeRoot, ResourceKind.COMPOSE_RESOURCES), "en", "title"))
        val androidPreview = LocaleMigrationEngine.preview(
            MigrationRequest(androidRoot, ResourceKind.ANDROID_RES, "ANDROID_API_21", "values-EN", "values-en", "en"),
        )
        assertTrue("uppercase source must not be a valid migration: $androidPreview", androidPreview is MigrationPreviewResult.Blocked)
        val composePreview = LocaleMigrationEngine.preview(
            MigrationRequest(composeRoot, ResourceKind.COMPOSE_RESOURCES, "COMPOSE_1_10", "values-EN-rGB", "values-b+en+GB", "en-GB"),
        )
        assertTrue("uppercase compose source must not be a valid migration: $composePreview", composePreview is MigrationPreviewResult.Blocked)
    }

    fun testMalformedBPlusRawRSubtagsStayUntouchedAndRefused() {
        writeGradleProfile("android { defaultConfig { minSdk = 21 } }\n")
        val relative = "malformed-b-plus-r/src/main/res"
        val root = rootPath(relative)
        addResource(relative, "values", baseXml)
        addResource(relative, "values-b+en+rUS", titleOnlyXml)
        addResource(relative, "values-b+de+rCH", titleOnlyXml)
        addResource(relative, "values-b+en+Latn+rUS", titleOnlyXml)
        val malformedFiles = listOf(
            "values-b+en+rUS/strings.xml",
            "values-b+de+rCH/strings.xml",
            "values-b+en+Latn+rUS/strings.xml",
        ).map { Path.of(root).resolve(it) }
        val before = malformedFiles.map { Files.readAllBytes(it) }
        val scanner = StringsXmlScanner(project)
        val scan = scanner.scan(options())
        assertTrue(
            "malformed b+ folders must not produce operable rows",
            scan.rows.none { row -> row.resourceRootPath == root && malformedFiles.any { it.toString().replace('\\', '/') == row.localeFilePath?.replace('\\', '/') } },
        )
        val readiness = scanner.scanLocaleReadiness(options()).filter { it.resourceRootPath == root }
        for (folder in listOf("values-b+en+rUS", "values-b+de+rCH", "values-b+en+Latn+rUS")) {
            assertTrue(
                "$folder must report blocking SYNTAX_INVALID: $readiness",
                readiness.any { it.qualifier == folder && it.code == LocaleIssueCode.SYNTAX_INVALID && it.severity == de.aarondietz.localizepipe.model.LocaleIssueSeverity.BLOCKING },
            )
        }
        val rebindRefused = try {
            explicitRebindFolderBindings(
                emptyList(), emptyMap(), ResourceKind.ANDROID_RES, "ANDROID_API_21",
                "en-US", "values-b+en+rUS", "en-US", "scope",
            )
            false
        } catch (e: IllegalStateException) {
            e.message?.contains("refused") == true
        }
        assertTrue("malformed b+ folders must not be rebindable", rebindRefused)
        val preview = LocaleMigrationEngine.preview(
            MigrationRequest(root, ResourceKind.ANDROID_RES, "ANDROID_API_21", "values-b+en+rUS", "values-en-rUS", "en-US"),
        )
        assertTrue("malformed source migration must be blocked: $preview", preview is MigrationPreviewResult.Blocked)
        val malRow = StringEntryRow(
            id = "malformed-b-plus",
            key = "title",
            baseText = "Title",
            localizedText = null,
            proposedText = "ShouldNotWrite",
            localeTag = "en-US",
            localeQualifierRaw = "b+en+rUS",
            localeFilePath = malformedFiles[0].toString().replace('\\', '/'),
            resourceRootPath = root,
            moduleName = null,
            originKind = ResourceKind.ANDROID_RES,
            status = de.aarondietz.localizepipe.model.RowStatus.MISSING,
            rootRelativePath = "res",
            internalLocaleTag = "en-US",
        )
        val applied = TranslationApplier(project).apply(listOf(malRow))
        assertEquals(0, applied.appliedCount)
        assertTrue(
            "malformed b+ apply must be refused: ${applied.errors}",
            applied.errors.any { it.contains("malformed", ignoreCase = true) || it.contains("Migrate or resolve") },
        )
        before.forEachIndexed { i, bytes -> assertArrayEquals("malformed folder $i bytes unchanged after apply", bytes, Files.readAllBytes(malformedFiles[i])) }
        assertNull(SourceChangeMetadataStore.hashFor(metadata(root, ResourceKind.ANDROID_RES), "en-US", "title"))

        val added = TranslationApplier(project).addLanguage(
            localeTag = "fr",
            targets = listOf(LanguageAddTarget("root", root, null, ResourceKind.ANDROID_RES, emptyList())),
            initialSettings = null,
        )
        assertTrue("add language fr errors: ${added.errors}", added.errors.isEmpty())
        assertEquals(1, added.createdCount)
        assertTrue("canonical values-fr created", Files.isRegularFile(Path.of(root).resolve("values-fr/strings.xml")))
        before.forEachIndexed { i, bytes -> assertArrayEquals("malformed folder $i bytes unchanged after add", bytes, Files.readAllBytes(malformedFiles[i])) }
    }

    fun testAddLanguageIgnoresMalformedSiblingAndLeavesBytesUntouched() {
        writeGradleProfile("android { defaultConfig { minSdk = 21 } }\n")
        val relative = "add-language-malformed/src/main/res"
        val root = rootPath(relative)
        addResource(relative, "values", baseXml)
        addResource(relative, "values-en-GB", baseXml)
        val malformedFile = Path.of(root).resolve("values-en-GB/strings.xml")
        val malformedBytes = Files.readAllBytes(malformedFile)
        val target = LanguageAddTarget("root", root, null, ResourceKind.ANDROID_RES, emptyList())
        val scanner = StringsXmlScanner(project)
        assertTrue(
            "malformed folder must not count as an existing en-GB locale",
            scanner.scanLanguageTargets(options()).single { it.resourceRootPath == root }.existingLocaleTags.none { it.equals("en-GB", ignoreCase = true) },
        )
        val result = TranslationApplier(project).addLanguage(
            localeTag = "en-GB",
            targets = listOf(target),
            initialSettings = null,
        )
        assertTrue("add language errors: ${result.errors}", result.errors.isEmpty())
        assertEquals(1, result.createdCount)
        assertTrue("canonical values-en-rGB must be created", Files.isRegularFile(Path.of(root).resolve("values-en-rGB/strings.xml")))
        assertArrayEquals("malformed sibling bytes must remain untouched", malformedBytes, Files.readAllBytes(malformedFile))
        val issues = scanner.scanLocaleReadiness(options()).filter { it.resourceRootPath == root }
        assertTrue(
            "rescan must carry SYNTAX_INVALID for malformed sibling only: $issues",
            issues.any { it.qualifier == "values-en-GB" && it.code == LocaleIssueCode.SYNTAX_INVALID } &&
                issues.none { it.qualifier == "values-en-rGB" },
        )
    }

    fun testComposeMigrationIgnoresMalformedSiblingAndKeepsBytesUntouched() {
        writeGradleProfile("android { defaultConfig { minSdk = 21 } }\norg.jetbrains.compose version \"1.10.0\"\n")
        val relative = "compose-migration-malformed/src/commonMain/composeResources"
        val root = rootPath(relative)
        addResource(relative, "values", baseXml)
        addResource(relative, "values-en-rGB", titleOnlyXml)
        addResource(relative, "values-en-GB", baseXml)
        writeSettings(root, ResourceKind.COMPOSE_RESOURCES, mapOf("en-GB" to LanguageSettings(instructions = "migrate")))
        val malformedFile = Path.of(root).resolve("values-en-GB/strings.xml")
        val malformedBytes = Files.readAllBytes(malformedFile)
        val request = MigrationRequest(root, ResourceKind.COMPOSE_RESOURCES, "COMPOSE_1_10", "values-en-rGB", "values-b+en+GB", "en-GB")
        val preview = LocaleMigrationEngine.preview(request)
        assertTrue("malformed sibling must not block preview: $preview", preview is MigrationPreviewResult.Valid)
        val migrated = LocaleMigrationEngine.migrate(request)
        assertTrue("migration must complete: $migrated", migrated is LocaleMigrationOutcome.Completed)
        refreshRoot(root)
        assertArrayEquals("malformed sibling bytes must remain untouched", malformedBytes, Files.readAllBytes(malformedFile))
        assertTrue(Files.isRegularFile(Path.of(root).resolve("values-b+en+GB/strings.xml")))
        val scanner = StringsXmlScanner(project)
        val issues = scanner.scanLocaleReadiness(options()).filter { it.resourceRootPath == root }
        assertTrue("malformed folder still diagnosed: $issues", issues.any { it.qualifier == "values-en-GB" && it.code == LocaleIssueCode.SYNTAX_INVALID })
        assertTrue("legacy issue gone: $issues", issues.none { it.code == LocaleIssueCode.LEGACY_NEEDS_MIGRATION })
        val row = scanner.scan(options()).rows.single { it.key == "greeting" && it.localeTag == "en-GB" && it.resourceRootPath == root }
        val applied = TranslationApplier(project).apply(listOf(row.copy(proposedText = "Hello")))
        assertTrue("post-migration apply errors: ${applied.errors}", applied.errors.isEmpty())
        assertTrue(Files.readString(Path.of(root).resolve("values-b+en+GB/strings.xml")).contains("Hello"))
        assertArrayEquals("post-migration malformed bytes must remain untouched", malformedBytes, Files.readAllBytes(malformedFile))
    }

    fun testKeyTranslationsDialogExcludesMalformedUnsupportedUnboundAndDuplicateVariants() {
        writeGradleProfile("// no minSdk metadata --> unknown profile\n")
        val relative = "key-dialog-variants/src/main/res"
        val root = rootPath(relative)
        addResource(relative, "values", baseXml)
        addResource(relative, "values-de", titleOnlyXml)
        addResource(relative, "values-en-GB", titleOnlyXml)
        addResource(relative, "values-de-rCH-1996", titleOnlyXml)
        addResource(relative, "values-b+sr+Latn+ME", titleOnlyXml)
        writeSettings(root, ResourceKind.ANDROID_RES, mapOf("de" to LanguageSettings(instructions = "valid-de")))
        val scanner = StringsXmlScanner(project)
        val scan = scanner.scan(options())
        val group = de.aarondietz.localizepipe.model.GroupedStringRows.fromRows(scan.rows)
            .single { it.resourceRootPath == root && it.key == "greeting" }
        assertEquals(listOf("de"), group.rows.map { it.localeTag })
        val dialog = de.aarondietz.localizepipe.ui.dialog.KeyTranslationsDialog(project, group)
        val variants = dialog.allVariantRowsForTest()
        assertEquals("only established valid variant may appear", listOf("de"), variants.map { it.localeTag })
        assertTrue(
            "malformed/unsupported/unbound variants must not be navigable",
            variants.none { row ->
                val path = row.localeFilePath?.replace('\\', '/').orEmpty()
                path.contains("/values-en-GB/") || path.contains("/values-de-rCH-1996/") ||
                    path.contains("/values-b+sr+Latn+ME/")
            },
        )
    }

    fun testDuplicateConflictFoldersDoNotEnterMarkersOrDeletionUntilResolved() {
        val relative = "duplicate-markers/src/main/res"
        val root = rootPath(relative)
        addResource(relative, "values", baseXml)
        addResource(relative, "values-cnr", titleOnlyXml)
        addResource(relative, "values-b+sr+Latn+ME", titleOnlyXml)
        writeSettings(
            root, ResourceKind.ANDROID_RES,
            mapOf("cnr" to LanguageSettings(instructions = "duplicate")),
            bindings = listOf(binding(root, ResourceKind.ANDROID_RES, "values-b+sr+Latn+ME", "sr-Latn-ME", "cnr")),
        )
        val scanner = StringsXmlScanner(project)
        val conflicts = scanner.scanLocaleReadiness(options()).filter {
            it.resourceRootPath == root && it.code == LocaleIssueCode.CONFLICT
        }
        assertTrue("duplicate fixture must report conflicts: $conflicts", conflicts.isNotEmpty())

        SourceChangeMarkerManager(project).populateMarkers()
        val before = metadata(root, ResourceKind.ANDROID_RES)
        assertNull(
            "duplicate-conflict folders must not contribute marker hashes",
            SourceChangeMetadataStore.hashFor(before, "cnr", "title"),
        )
        val targetsBefore = scanner.scanDeletionTargets(options()).filter { it.resourceRootPath == root }
        assertTrue("duplicate-conflict folders must not produce deletion targets: $targetsBefore", targetsBefore.isEmpty())

        // Explicit operator resolution removes the conflicting legacy folder; markers/deletion resume.
        Files.delete(Path.of(root).resolve("values-cnr/strings.xml"))
        Files.delete(Path.of(root).resolve("values-cnr"))
        refreshRoot(root)
        assertTrue(
            "post-resolution scan must be conflict-free",
            scanner.scanLocaleReadiness(options()).none { it.resourceRootPath == root && it.code == LocaleIssueCode.CONFLICT },
        )
        SourceChangeMarkerManager(project).populateMarkers()
        val after = metadata(root, ResourceKind.ANDROID_RES)
        assertEquals(
            SourceChangeMarkerSupport.computeSourceHash("Title", null),
            SourceChangeMetadataStore.hashFor(after, "cnr", "title"),
        )
        val targetsAfter = scanner.scanDeletionTargets(options()).filter { it.resourceRootPath == root && it.key == "title" }
        assertEquals(1, targetsAfter.size)
        assertEquals(1, targetsAfter.single().localeEntries.size)
        assertTrue(
            targetsAfter.single().localeEntries.single().localeFilePath.replace('\\', '/').contains("/values-b+sr+Latn+ME/"),
        )
    }

    fun testMalformedSyntaxIssueDoesNotProjectOntoValidSiblingDialogRow() {
        val relative = "malformed-dialog/src/main/res"
        val root = rootPath(relative)
        addResource(relative, "values", baseXml)
        addResource(relative, "values-en-GB", titleOnlyXml)
        addResource(relative, "values-en-rGB", titleOnlyXml)
        writeSettings(
            root, ResourceKind.ANDROID_RES,
            mapOf("en-GB" to LanguageSettings(instructions = "dialog-valid")),
            bindings = listOf(binding(root, ResourceKind.ANDROID_RES, "values-en-rGB", "en-GB", "en-GB")),
        )
        val scanner = StringsXmlScanner(project)
        val readiness = scanner.scanLocaleReadiness(options())
        val malformed = readiness.single {
            it.resourceRootPath == root && it.qualifier == "values-en-GB" && it.code == LocaleIssueCode.SYNTAX_INVALID
        }
        assertFalse("malformed syntax issue must not be migratable", malformed.migratable)
        assertFalse(
            "malformed syntax issue must not project onto the valid sibling language row",
            LocaleIssueProjector.matchesRow(malformed, root, ResourceKind.ANDROID_RES, "en-GB", "en-GB"),
        )
        val scan = scanner.scan(options())
        val state = ToolWindowUiState(
            languageTargets = scanner.scanLanguageTargets(options()),
            detectedLocales = scan.detectedLocales,
            localeIssues = readiness,
        )
        val dialog = LanguageSettingsDialog(
            project = project,
            stateProvider = { state },
            settingsProvider = { mapOf(root to readSettings(root, ResourceKind.ANDROID_RES)) },
            saveConsumer = {},
            profileProvider = { "ANDROID_API_21" },
        )
        val panel = dialog.buildCenterPanelForTest()
        val table = findTable(panel)!!
        var selected = false
        for (i in 0 until table.rowCount) {
            table.setRowSelectionInterval(i, i)
            val row = dialog.selectedRowForTest()
            if (row?.rootResourceRootPath == root && row.internalLocaleTag == "en-GB") {
                selected = true
                break
            }
        }
        assertTrue("valid en-GB row must exist", selected)
        assertFalse("valid row must not offer migration because of malformed sibling", findButton(panel, "migrateLocaleFolder")!!.isEnabled)
        val labels = mutableListOf<javax.swing.JLabel>()
        fun collectLabels(component: java.awt.Component) {
            if (component is javax.swing.JLabel) labels += component
            if (component is java.awt.Container) component.components.forEach(::collectLabels)
        }
        collectLabels(panel)
        assertTrue(
            "valid row detail must not display malformed sibling SYNTAX_INVALID; labels=${labels.map { it.text }}",
            labels.none { it.text?.contains("SYNTAX_INVALID") == true },
        )
    }

    fun testUnknownProfileComposeValuesCnrPreservesIdentityAndApplies() {
        writeGradleProfile("// no minSdk / compose version metadata --> unknown profile\n")
        assertTrue(PlatformLocaleRegistry.qualifierValidForKind("values-cnr", ResourceKind.COMPOSE_RESOURCES))
        assertFalse(PlatformLocaleRegistry.qualifierValidForKind("values-cnr", ResourceKind.ANDROID_RES))

        // Single settings row establishes cnr-Latn identity.
        val rowRelative = "unknown-compose-cnr/src/commonMain/composeResources"
        val rowRoot = rootPath(rowRelative)
        addResource(rowRelative, "values", baseXml)
        addResource(rowRelative, "values-cnr", titleOnlyXml)
        writeSettings(rowRoot, ResourceKind.COMPOSE_RESOURCES, mapOf("cnr-Latn" to LanguageSettings(instructions = "compose-cnr")))
        val scanner = StringsXmlScanner(project)
        val readiness = scanner.scanLocaleReadiness(options()).filter { it.resourceRootPath == rowRoot }
        assertTrue("unknown profile warning required: $readiness", readiness.any { it.code == LocaleIssueCode.UNKNOWN_PROFILE })
        assertTrue("values-cnr must not be syntax-invalid under unknown Compose profile: $readiness", readiness.none { it.code == LocaleIssueCode.SYNTAX_INVALID })
        val row = scanner.scan(options()).rows.single {
            it.resourceRootPath == rowRoot && it.localeTag == "cnr-Latn" && it.key == "greeting"
        }
        val resolved = PlatformLocaleRegistry.resolveFolder(
            "values-cnr", ResourceKind.COMPOSE_RESOURCES, null, rowRoot, readSettings(rowRoot, ResourceKind.COMPOSE_RESOURCES),
        )
        assertTrue(resolved.syntaxValid)
        assertFalse("unknown profile must not grant canonical/release status", resolved.acceptedRelease)
        assertEquals("cnr-Latn", resolved.resolvedInternalTag)
        val applied = TranslationApplier(project).apply(listOf(row.copy(proposedText = "ZdravoCompose")))
        assertTrue("unknown-profile Compose values-cnr apply failed: ${applied.errors}", applied.errors.isEmpty())
        assertEquals(1, applied.appliedCount)
        assertTrue(Files.readString(Path.of(rowRoot).resolve("values-cnr/strings.xml")).contains("ZdravoCompose"))
        assertEquals(
            SourceChangeMarkerSupport.computeSourceHash("Greeting", null),
            SourceChangeMetadataStore.hashFor(metadata(rowRoot, ResourceKind.COMPOSE_RESOURCES), "cnr-Latn", "greeting"),
        )

        // Binding-only preserved identity cnr resolves through unique binding.
        val bindRelative = "unknown-compose-cnr-binding/src/commonMain/composeResources"
        val bindRoot = rootPath(bindRelative)
        addResource(bindRelative, "values", baseXml)
        addResource(bindRelative, "values-cnr", titleOnlyXml)
        writeSettings(
            bindRoot, ResourceKind.COMPOSE_RESOURCES, emptyMap(),
            bindings = listOf(binding(bindRoot, ResourceKind.COMPOSE_RESOURCES, "values-cnr", "cnr-Latn", "cnr")),
        )
        val bindResolved = PlatformLocaleRegistry.resolveFolder(
            "values-cnr", ResourceKind.COMPOSE_RESOURCES, null, bindRoot, readSettings(bindRoot, ResourceKind.COMPOSE_RESOURCES),
        )
        assertEquals("cnr", bindResolved.binding?.localeTag)
        assertEquals("cnr", bindResolved.resolvedInternalTag)
        val bindRow = scanner.scan(options()).rows.single {
            it.resourceRootPath == bindRoot && it.localeTag == "cnr" && it.key == "greeting"
        }
        val bindApplied = TranslationApplier(project).apply(listOf(bindRow.copy(proposedText = "ZdravoBind")))
        assertTrue("unknown-profile Compose binding-only apply failed: ${bindApplied.errors}", bindApplied.errors.isEmpty())
        assertTrue(Files.readString(Path.of(bindRoot).resolve("values-cnr/strings.xml")).contains("ZdravoBind"))
        assertEquals(
            SourceChangeMarkerSupport.computeSourceHash("Greeting", null),
            SourceChangeMetadataStore.hashFor(metadata(bindRoot, ResourceKind.COMPOSE_RESOURCES), "cnr", "greeting"),
        )
    }

    fun testExistingFileApplyRejectsLocaleFilePathOutsideResourceRoot() {
        val rootARel = "cross-root-a/src/main/res"
        val rootBRel = "cross-root-b/src/main/res"
        val rootA = rootPath(rootARel)
        val rootB = rootPath(rootBRel)
        for ((rel, root) in listOf(rootARel to rootA, rootBRel to rootB)) {
            addResource(rel, "values", baseXml)
            addResource(rel, "values-de", titleOnlyXml)
            writeSettings(
                root, ResourceKind.ANDROID_RES,
                mapOf("de" to LanguageSettings(instructions = "root-$rel")),
                bindings = listOf(binding(root, ResourceKind.ANDROID_RES, "values-de", "de", "de")),
            )
        }
        val fileA = Path.of(rootA).resolve("values-de/strings.xml")
        val fileB = Path.of(rootB).resolve("values-de/strings.xml")
        val beforeA = Files.readAllBytes(fileA)
        val beforeB = Files.readAllBytes(fileB)
        val crossRow = StringEntryRow(
            id = "cross-root-stale",
            key = "greeting",
            baseText = "Greeting",
            localizedText = null,
            proposedText = "ShouldNotWriteCrossRoot",
            localeTag = "de",
            localeQualifierRaw = "de",
            localeFilePath = fileB.toString().replace('\\', '/'),
            resourceRootPath = rootA,
            moduleName = null,
            originKind = ResourceKind.ANDROID_RES,
            status = de.aarondietz.localizepipe.model.RowStatus.MISSING,
            rootRelativePath = "res",
            internalLocaleTag = "de",
        )
        val applied = TranslationApplier(project).apply(listOf(crossRow))
        assertEquals(0, applied.appliedCount)
        assertTrue("cross-root localeFilePath must be refused: ${applied.errors}", applied.errors.any { it.contains("IDENTITY_MISMATCH") })
        assertArrayEquals("root A file must stay untouched", beforeA, Files.readAllBytes(fileA))
        assertArrayEquals("root B file must stay untouched", beforeB, Files.readAllBytes(fileB))
        assertNull(SourceChangeMetadataStore.hashFor(metadata(rootA, ResourceKind.ANDROID_RES), "de", "greeting"))
        assertNull(SourceChangeMetadataStore.hashFor(metadata(rootB, ResourceKind.ANDROID_RES), "de", "greeting"))
    }

    fun testMarkerPopulateAndDeleteSkipMalformedAndUnsupportedFolders() {
        val malformedRel = "markers-malformed/src/main/res"
        val malformedRoot = rootPath(malformedRel)
        addResource(malformedRel, "values", baseXml)
        addResource(malformedRel, "values-en-rGB", titleOnlyXml)
        addResource(malformedRel, "values-en-GB", baseXml)
        writeSettings(
            malformedRoot, ResourceKind.ANDROID_RES,
            mapOf("en-GB" to LanguageSettings(instructions = "marker-valid")),
            bindings = listOf(binding(malformedRoot, ResourceKind.ANDROID_RES, "values-en-rGB", "en-GB", "en-GB")),
        )
        val unsupportedRel = "markers-unsupported/src/main/res"
        val unsupportedRoot = rootPath(unsupportedRel)
        addResource(unsupportedRel, "values", baseXml)
        addResource(unsupportedRel, "values-de-rCH-1996", baseXml)
        writeSettings(
            unsupportedRoot, ResourceKind.ANDROID_RES,
            mapOf("de-CH-1996" to LanguageSettings(instructions = "marker-unsupported")),
        )

        SourceChangeMarkerManager(project).populateMarkers()
        val malformedMeta = metadata(malformedRoot, ResourceKind.ANDROID_RES)
        assertEquals(
            SourceChangeMarkerSupport.computeSourceHash("Title", null),
            SourceChangeMetadataStore.hashFor(malformedMeta, "en-GB", "title"),
        )
        assertNull(
            "malformed values-en-GB must not contribute marker hashes",
            SourceChangeMetadataStore.hashFor(malformedMeta, "en-GB", "greeting"),
        )
        val unsupportedMeta = metadata(unsupportedRoot, ResourceKind.ANDROID_RES)
        assertNull(SourceChangeMetadataStore.hashFor(unsupportedMeta, "de-CH-1996", "title"))
        assertNull(SourceChangeMetadataStore.hashFor(unsupportedMeta, "de-CH-1996", "greeting"))
        assertNull(SourceChangeMetadataStore.hashFor(unsupportedMeta, "de-CH", "title"))

        val scanner = StringsXmlScanner(project)
        val targets = scanner.scanDeletionTargets(options())
        val malformedTitle = targets.single { it.resourceRootPath == malformedRoot && it.key == "title" }
        assertEquals(1, malformedTitle.localeEntries.size)
        assertEquals("en-GB", malformedTitle.localeEntries.single().localeTag)
        assertTrue(
            "malformed values-en-GB must not appear in deletion targets",
            malformedTitle.localeEntries.none { it.localeFilePath.replace('\\', '/').contains("/values-en-GB/") },
        )
        assertTrue(
            "malformed-only extra key must not produce a deletion target",
            targets.none { it.resourceRootPath == malformedRoot && it.key == "greeting" },
        )
        assertTrue(
            "unsupported construct folder must not produce deletion targets",
            targets.none { it.resourceRootPath == unsupportedRoot },
        )
    }

    fun testMarkerPopulateAndDeleteSkipUnknownProfileUnboundFolders() {
        writeGradleProfile("// no minSdk metadata --> unknown profile\n")
        val rel = "markers-unknown/src/main/res"
        val root = rootPath(rel)
        addResource(rel, "values", baseXml)
        addResource(rel, "values-b+sr+Latn+ME", titleOnlyXml)
        val scanner = StringsXmlScanner(project)
        assertTrue(
            "unknown-profile zero-row folder must be UNBOUND_FOLDER",
            scanner.scanLocaleReadiness(options()).any {
                it.resourceRootPath == root && it.qualifier == "values-b+sr+Latn+ME" && it.code == LocaleIssueCode.UNBOUND_FOLDER
            },
        )
        SourceChangeMarkerManager(project).populateMarkers()
        val md = metadata(root, ResourceKind.ANDROID_RES)
        assertNull(SourceChangeMetadataStore.hashFor(md, "sr-Latn-ME", "title"))
        assertNull(SourceChangeMetadataStore.hashFor(md, "cnr-Latn", "title"))
        val targets = scanner.scanDeletionTargets(options()).filter { it.resourceRootPath == root }
        assertTrue("unknown-profile unbound folder must not produce deletion targets: $targets", targets.isEmpty())
    }

    fun testMalformedFolderDoesNotConflictWithValidCanonicalOrAlternatePairs() {
        val scanner = StringsXmlScanner(project)
        val pairs = listOf(
            "malformed-canonical/src/main/res" to "values-en-rGB",
            "malformed-alternate/src/main/res" to "values-b+en+GB",
        )
        for ((relativeRoot, validFolder) in pairs) {
            val root = rootPath(relativeRoot)
            addResource(relativeRoot, "values", baseXml)
            addResource(relativeRoot, "values-en-GB", titleOnlyXml)
            addResource(relativeRoot, validFolder, titleOnlyXml)
            writeSettings(
                root, ResourceKind.ANDROID_RES,
                mapOf("en-GB" to LanguageSettings(instructions = "valid-$validFolder")),
                bindings = listOf(binding(root, ResourceKind.ANDROID_RES, validFolder, "en-GB", "en-GB")),
            )
        }
        val allReadiness = scanner.scanLocaleReadiness(options())
        for ((relativeRoot, validFolder) in pairs) {
            val root = rootPath(relativeRoot)
            val rootIssues = allReadiness.filter { it.resourceRootPath == root }
            val malformedBlocking = rootIssues.filter { it.qualifier == "values-en-GB" && it.severity == de.aarondietz.localizepipe.model.LocaleIssueSeverity.BLOCKING }
            assertEquals(
                "malformed folder must emit exactly one blocking SYNTAX_INVALID in $relativeRoot: $malformedBlocking",
                listOf(LocaleIssueCode.SYNTAX_INVALID),
                malformedBlocking.map { it.code },
            )
            val syntax = malformedBlocking.single()
            assertFalse("malformed syntax issue must not be migratable", syntax.migratable)
            assertNull("malformed syntax issue must not carry a migration target", syntax.targetInternalTag)
            assertTrue(
                "malformed folder must not emit conflict on valid $validFolder: $rootIssues",
                rootIssues.none { it.code == LocaleIssueCode.CONFLICT },
            )
            assertTrue(
                "malformed folder must not emit blocking LEGACY_NEEDS_MIGRATION",
                rootIssues.none { it.qualifier == "values-en-GB" && it.code == LocaleIssueCode.LEGACY_NEEDS_MIGRATION },
            )
        }

        val acceptedTargets = scanner.scanLanguageTargets(options()).filter {
            it.resourceRootPath in pairs.map { (rel, _) -> rootPath(rel) }
        }
        assertEquals(2, acceptedTargets.size)
        for (target in acceptedTargets) {
            assertEquals(listOf("en-GB"), target.existingLocaleTags)
        }

        // Valid canonical folder remains operable; malformed sibling bytes stay untouched.
        val canonRoot = rootPath(pairs[0].first)
        val canonFile = Path.of(canonRoot).resolve("values-en-rGB/strings.xml")
        val malformedCanonFile = Path.of(canonRoot).resolve("values-en-GB/strings.xml")
        val malformedCanonBefore = Files.readAllBytes(malformedCanonFile)
        val canonRow = scanner.scan(options()).rows.single {
            it.resourceRootPath == canonRoot && it.localeTag == "en-GB" && it.key == "greeting"
        }
        val canonApply = TranslationApplier(project).apply(listOf(canonRow.copy(proposedText = "HelloCanonical")))
        assertTrue("valid canonical pair folder must stay operable: ${canonApply.errors}", canonApply.errors.isEmpty())
        assertEquals(1, canonApply.appliedCount)
        assertTrue(Files.readString(canonFile).contains("HelloCanonical"))
        assertEquals(SourceChangeMarkerSupport.computeSourceHash("Greeting", null), SourceChangeMetadataStore.hashFor(metadata(canonRoot, ResourceKind.ANDROID_RES), "en-GB", "greeting"))
        assertArrayEquals(malformedCanonBefore, Files.readAllBytes(malformedCanonFile))

        // Valid exact alternate folder remains operable; malformed sibling bytes stay untouched.
        val altRoot = rootPath(pairs[1].first)
        val altFile = Path.of(altRoot).resolve("values-b+en+GB/strings.xml")
        val malformedAltFile = Path.of(altRoot).resolve("values-en-GB/strings.xml")
        val malformedAltBefore = Files.readAllBytes(malformedAltFile)
        val altRow = scanner.scan(options()).rows.single {
            it.resourceRootPath == altRoot && it.localeTag == "en-GB" && it.key == "greeting"
        }
        val altApply = TranslationApplier(project).apply(listOf(altRow.copy(proposedText = "HelloAlternate")))
        assertTrue("valid alternate pair folder must stay operable: ${altApply.errors}", altApply.errors.isEmpty())
        assertEquals(1, altApply.appliedCount)
        assertTrue(Files.readString(altFile).contains("HelloAlternate"))
        assertEquals(SourceChangeMarkerSupport.computeSourceHash("Greeting", null), SourceChangeMetadataStore.hashFor(metadata(altRoot, ResourceKind.ANDROID_RES), "en-GB", "greeting"))
        assertArrayEquals(malformedAltBefore, Files.readAllBytes(malformedAltFile))

        // New-file preflight must not treat malformed values-en-GB as owning canonical values-en-rGB.
        val createRelative = "malformed-newfile/src/main/res"
        val createRoot = rootPath(createRelative)
        addResource(createRelative, "values", baseXml)
        addResource(createRelative, "values-en-GB", titleOnlyXml)
        writeSettings(createRoot, ResourceKind.ANDROID_RES, mapOf("en-GB" to LanguageSettings(instructions = "create")))
        val newRow = StringEntryRow(
            id = "malformed-newfile-row", key = "greeting", baseText = "Greeting", localizedText = null,
            proposedText = "HelloCreated", localeTag = "en-GB", localeQualifierRaw = "en-rGB",
            localeFilePath = null, resourceRootPath = createRoot, moduleName = null,
            originKind = ResourceKind.ANDROID_RES, status = de.aarondietz.localizepipe.model.RowStatus.MISSING,
            rootRelativePath = "res", internalLocaleTag = "en-GB",
        )
        val created = TranslationApplier(project).apply(listOf(newRow))
        assertTrue("malformed sibling must not block creating legitimate canonical folder: ${created.errors}", created.errors.isEmpty())
        assertEquals(1, created.appliedCount)
        assertTrue(Files.exists(Path.of(createRoot).resolve("values-en-rGB/strings.xml")))
        assertTrue(Files.readString(Path.of(createRoot).resolve("values-en-rGB/strings.xml")).contains("HelloCreated"))
    }

    fun testUnknownProfileStaleRowSiblingConflictRefusedBeforeWrite() {
        writeGradleProfile("// no minSdk metadata --> unknown profile\n")
        val root = rootPath("unknown-sibling/src/main/res")
        addResource("unknown-sibling/src/main/res", "values", baseXml)
        addResource("unknown-sibling/src/main/res", "values-en-rGB", titleOnlyXml)
        addResource("unknown-sibling/src/main/res", "values-b+en+GB", titleOnlyXml)
        writeSettings(root, ResourceKind.ANDROID_RES, mapOf("en-GB" to LanguageSettings(instructions = "sibling")))
        val scanner = StringsXmlScanner(project)
        val conflicts = scanner.scanLocaleReadiness(options()).filter {
            it.resourceRootPath == root && it.code == LocaleIssueCode.CONFLICT
        }
        assertEquals(
            "both duplicate unknown-profile sibling folders must conflict",
            setOf("values-en-rGB", "values-b+en+GB"),
            conflicts.mapNotNull { it.qualifier }.toSet(),
        )
        assertTrue(scanner.scan(options()).rows.none { it.resourceRootPath == root && it.key == "greeting" })

        val folderFile = Path.of(root).resolve("values-en-rGB/strings.xml")
        val siblingFile = Path.of(root).resolve("values-b+en+GB/strings.xml")
        val beforeBytes = Files.readAllBytes(folderFile)
        val siblingBefore = Files.readAllBytes(siblingFile)
        val staleRow = StringEntryRow(
            id = "unknown-sibling-stale", key = "greeting", baseText = "Greeting", localizedText = null,
            proposedText = "ShouldNotWrite", localeTag = "en-GB", localeQualifierRaw = "en-rGB",
            localeFilePath = folderFile.toString().replace('\\', '/'), resourceRootPath = root, moduleName = null,
            originKind = ResourceKind.ANDROID_RES, status = de.aarondietz.localizepipe.model.RowStatus.MISSING,
            rootRelativePath = "res", internalLocaleTag = "en-GB",
        )
        val refused = TranslationApplier(project).apply(listOf(staleRow))
        assertEquals(0, refused.appliedCount)
        assertTrue("unknown-profile stale row must fail sibling conflict preflight: ${refused.errors}", refused.errors.any { it.contains("CONFLICT") })
        assertArrayEquals(beforeBytes, Files.readAllBytes(folderFile))
        assertArrayEquals(siblingBefore, Files.readAllBytes(siblingFile))
        assertNull(SourceChangeMetadataStore.hashFor(metadata(root, ResourceKind.ANDROID_RES), "en-GB", "greeting"))
    }

    fun testUnknownProfileDeprecatedLiteralFoldersResolveProductBindings() {
        writeGradleProfile("// no minSdk metadata --> unknown profile\n")
        val root = rootPath("legacy-unknown/src/main/res")
        addResource("legacy-unknown/src/main/res", "values", baseXml)
        addResource("legacy-unknown/src/main/res", "values-iw", titleOnlyXml)
        addResource("legacy-unknown/src/main/res", "values-in", titleOnlyXml)
        addResource("legacy-unknown/src/main/res", "values-ji", titleOnlyXml)
        val languageSettings = mapOf(
            "he" to LanguageSettings(instructions = "legacy-he"),
            "id" to LanguageSettings(instructions = "legacy-id"),
            "yi" to LanguageSettings(instructions = "legacy-yi"),
        )
        // Product binding writers persist candidate.bcp47Tag (he/id/yi), not deprecated folder literals.
        val autoBindings = PlatformLocaleRegistry.ensureCanonicalBindings(
            root, ResourceKind.ANDROID_RES, "ANDROID_API_21", languageSettings, emptyList(),
        )
        assertEquals(
            mapOf("values-iw" to "he", "values-in" to "id", "values-ji" to "yi"),
            autoBindings.associate { it.qualifier to it.platformTag },
        )
        writeSettings(root, ResourceKind.ANDROID_RES, languageSettings, autoBindings)

        val scanner = StringsXmlScanner(project)
        val readiness = scanner.scanLocaleReadiness(options()).filter { it.resourceRootPath == root }
        assertTrue(readiness.any { it.code == LocaleIssueCode.UNKNOWN_PROFILE })
        assertTrue("product bindings for deprecated literal folders must not be mis-bound: $readiness",
            readiness.none { it.code == LocaleIssueCode.BINDING_INVALID })
        val settings = readSettings(root, ResourceKind.ANDROID_RES)
        for ((qualifier, localeTag) in listOf("values-iw" to "he", "values-in" to "id", "values-ji" to "yi")) {
            val resolved = PlatformLocaleRegistry.resolveFolder(qualifier, ResourceKind.ANDROID_RES, null, root, settings)
            assertEquals(localeTag, resolved.resolvedInternalTag)
            assertTrue("unexpected issues for $qualifier: ${resolved.issues}", resolved.issues.none { it.code == LocaleIssueCode.BINDING_INVALID })
        }
        val rows = scanner.scan(options()).rows.filter { it.resourceRootPath == root && it.key == "greeting" }
        assertEquals(setOf("he", "id", "yi"), rows.map { it.localeTag }.toSet())
        val applied = TranslationApplier(project).apply(rows.map { it.copy(proposedText = "Hello-${it.localeTag}") })
        assertTrue("unknown-profile deprecated literal apply failed: ${applied.errors}", applied.errors.isEmpty())
        assertEquals(3, applied.appliedCount)
        val md = metadata(root, ResourceKind.ANDROID_RES)
        for ((qualifier, localeTag) in listOf("values-iw" to "he", "values-in" to "id", "values-ji" to "yi")) {
            assertTrue(Files.readString(Path.of(root).resolve("$qualifier/strings.xml")).contains("Hello-$localeTag"))
            assertEquals(SourceChangeMarkerSupport.computeSourceHash("Greeting", null), SourceChangeMetadataStore.hashFor(md, localeTag, "greeting"))
        }
        assertNull(SourceChangeMetadataStore.hashFor(md, "iw", "greeting"))
        assertNull(SourceChangeMetadataStore.hashFor(md, "in", "greeting"))
        assertNull(SourceChangeMetadataStore.hashFor(md, "ji", "greeting"))

        // A genuinely cross-platform binding (platformTag fr) still refuses under unknown profile.
        val crossBindings = autoBindings.map { if (it.qualifier == "values-iw") it.copy(platformTag = "fr") else it }
        writeSettings(root, ResourceKind.ANDROID_RES, languageSettings, crossBindings)
        val cross = PlatformLocaleRegistry.resolveFolder(
            "values-iw", ResourceKind.ANDROID_RES, null, root, readSettings(root, ResourceKind.ANDROID_RES),
        )
        assertTrue(cross.issues.any { it.code == LocaleIssueCode.BINDING_INVALID })
        assertNull(cross.resolvedInternalTag)
        val crossReadiness = scanner.scanLocaleReadiness(options()).filter { it.resourceRootPath == root }
        assertTrue(crossReadiness.any { it.qualifier == "values-iw" && it.code == LocaleIssueCode.BINDING_INVALID })
        val iwFile = Path.of(root).resolve("values-iw/strings.xml")
        val bytesBefore = Files.readAllBytes(iwFile)
        val hashBefore = SourceChangeMetadataStore.hashFor(metadata(root, ResourceKind.ANDROID_RES), "he", "greeting")
        val refused = TranslationApplier(project).apply(listOf(rows.first { it.localeTag == "he" }.copy(proposedText = "ShouldNotWrite")))
        assertEquals(0, refused.appliedCount)
        assertTrue("cross-platform binding must refuse: ${refused.errors}", refused.errors.any { it.contains("BINDING_INVALID") || it.contains("IDENTITY_MISMATCH") || it.contains("conflict") })
        assertArrayEquals(bytesBefore, Files.readAllBytes(iwFile))
        assertEquals(hashBefore, SourceChangeMetadataStore.hashFor(metadata(root, ResourceKind.ANDROID_RES), "he", "greeting"))
        assertNull(SourceChangeMetadataStore.hashFor(metadata(root, ResourceKind.ANDROID_RES), "fr", "greeting"))
    }

    fun testUnknownProfileAmbiguousOrMissingSettingsRowsCannotInventIdentity() {
        writeGradleProfile("// no minSdk metadata --> unknown profile\n")
        val root = rootPath("ambiguous-unknown/src/main/res")
        addResource("ambiguous-unknown/src/main/res", "values", baseXml)
        addResource("ambiguous-unknown/src/main/res", "values-b+sr+Latn+ME", titleOnlyXml)
        writeSettings(root, ResourceKind.ANDROID_RES, mapOf("cnr" to LanguageSettings(instructions = "single")))
        val scanner = StringsXmlScanner(project)
        val singleRows = scanner.scan(options()).rows.filter { it.resourceRootPath == root && it.key == "greeting" }
        assertEquals("single matching settings row must establish one row", 1, singleRows.size)
        val row = singleRows.single()
        assertEquals("cnr", row.localeTag)

        // Multiple matching alias rows without a binding: fail closed, never invent sr-Latn-ME.
        writeSettings(
            root, ResourceKind.ANDROID_RES,
            mapOf("cnr" to LanguageSettings(instructions = "first"), "cnr-Latn" to LanguageSettings(instructions = "second")),
        )
        val readiness = scanner.scanLocaleReadiness(options()).filter { it.resourceRootPath == root }
        val unbound = readiness.single { it.code == LocaleIssueCode.UNBOUND_FOLDER && it.qualifier == "values-b+sr+Latn+ME" }
        assertEquals(de.aarondietz.localizepipe.model.LocaleIssueSeverity.BLOCKING, unbound.severity)
        assertNull(unbound.profileId)
        assertTrue(readiness.any { it.code == LocaleIssueCode.UNKNOWN_PROFILE })
        assertTrue(scanner.scan(options()).rows.none { it.resourceRootPath == root && it.key == "greeting" })

        val folderFile = Path.of(root).resolve("values-b+sr+Latn+ME/strings.xml")
        val bytesBefore = Files.readAllBytes(folderFile)
        val refused = TranslationApplier(project).apply(listOf(row.copy(proposedText = "ShouldNotWrite")))
        assertEquals(0, refused.appliedCount)
        assertTrue("ambiguous settings rows must refuse apply: ${refused.errors}", refused.errors.any { it.contains("UNBOUND_FOLDER") || it.contains("conflict") })
        assertArrayEquals(bytesBefore, Files.readAllBytes(folderFile))
        val md = metadata(root, ResourceKind.ANDROID_RES)
        assertNull(SourceChangeMetadataStore.hashFor(md, "cnr", "greeting"))
        assertNull(SourceChangeMetadataStore.hashFor(md, "cnr-Latn", "greeting"))
        assertNull(SourceChangeMetadataStore.hashFor(md, "sr-Latn-ME", "greeting"))

        // Zero matching settings rows and no binding likewise block without inventing parsed identity.
        val zero = PlatformLocaleRegistry.resolveFolder(
            "values-b+sr+Latn+ME", ResourceKind.ANDROID_RES, null, root, LocalizePipeSettings(),
        )
        assertNull(zero.resolvedInternalTag)
        assertTrue(zero.issues.any { it.code == LocaleIssueCode.UNBOUND_FOLDER && it.severity == de.aarondietz.localizepipe.model.LocaleIssueSeverity.BLOCKING })
    }

    fun testArbitraryAndroidBPlusExactAlternateResolvesBindsAndApplies() {
        val root = rootPath("feature/src/main/res")
        addResource("feature/src/main/res", "values", baseXml)
        addResource("feature/src/main/res", "values-b+aa+ET", titleOnlyXml)
        writeSettings(root, ResourceKind.ANDROID_RES, mapOf("aa-ET" to LanguageSettings(instructions = "arbitrary")))
        val scanner = StringsXmlScanner(project)

        // Settings row without a binding: the exact b+ alternate is blocking-unbound but is
        // resolvable and repairable via explicit rebind (not stuck on Android canonical spelling).
        val unbound = PlatformLocaleRegistry.resolveFolder(
            "values-b+aa+ET", ResourceKind.ANDROID_RES, "ANDROID_API_21", root, readSettings(root, ResourceKind.ANDROID_RES),
        )
        assertTrue(unbound.syntaxValid)
        assertEquals("aa-ET", unbound.candidate?.internalTag)
        assertEquals("values-b+aa+ET", unbound.candidate?.qualifier)
        assertTrue(unbound.issues.any { it.code == LocaleIssueCode.UNBOUND_FOLDER })
        assertTrue(PlatformLocaleRegistry.bindingIdentityMatchesQualifier("aa-ET", "values-b+aa+ET", ResourceKind.ANDROID_RES, "ANDROID_API_21"))
        assertEquals("aa-ET", PlatformLocaleRegistry.candidateForFolderQualifier("values-b+aa+ET", ResourceKind.ANDROID_RES, "ANDROID_API_21")?.bcp47Tag)

        val rebound = LocalizePipeSettingsStore.updateRootScope(root, ResourceKind.ANDROID_RES) { scope ->
            val list = explicitRebindFolderBindings(
                existingBindings = scope.folderBindings,
                languages = scope.languages,
                kind = ResourceKind.ANDROID_RES,
                profileId = "ANDROID_API_21",
                preservedTag = "aa-ET",
                qualifier = "values-b+aa+ET",
                platformTag = "aa-ET",
                scopeKey = LocalizePipeSettingsStore.scopeKey(ResourceKind.ANDROID_RES, LocalizePipeSettingsStore.rootRelativePath(root)),
            )
            scope.copy(folderBindings = list)
        }
        assertTrue("explicit rebind of exact arbitrary alternate must succeed: $rebound", rebound is de.aarondietz.localizepipe.scan.SettingsWriteResult.Ok)
        val reboundSettings = readSettings(root, ResourceKind.ANDROID_RES)
        assertEquals(listOf("values-b+aa+ET" to "aa-ET"), reboundSettings.folderBindings.map { it.qualifier to it.localeTag })

        val resolved = PlatformLocaleRegistry.resolveFolder(
            "values-b+aa+ET", ResourceKind.ANDROID_RES, "ANDROID_API_21", root, reboundSettings,
        )
        assertTrue(resolved.issues.none { it.code in setOf(LocaleIssueCode.UNBOUND_FOLDER, LocaleIssueCode.BINDING_INVALID, LocaleIssueCode.SYNTAX_INVALID, LocaleIssueCode.UNKNOWN_TAG) })
        assertEquals("aa-ET", resolved.resolvedInternalTag)
        assertEquals("values-b+aa+ET", resolved.candidate?.qualifier)

        val row = scanner.scan(options()).rows.single { it.key == "greeting" && it.localeTag == "aa-ET" && it.resourceRootPath == root }
        val applied = TranslationApplier(project).apply(listOf(row.copy(proposedText = "Hello")))
        assertTrue("arbitrary b+ alternate apply failed: ${applied.errors}", applied.errors.isEmpty())
        assertEquals(1, applied.appliedCount)
        val arbitraryFile = Path.of(root).resolve("values-b+aa+ET/strings.xml")
        assertTrue(Files.readString(arbitraryFile).contains("Hello"))
        val readiness = scanner.scanLocaleReadiness(options()).filter { it.resourceRootPath == root && it.qualifier == "values-b+aa+ET" }
        assertTrue("post-apply readiness must not block arbitrary alternate: $readiness", readiness.none {
            it.code in setOf(LocaleIssueCode.UNBOUND_FOLDER, LocaleIssueCode.BINDING_INVALID, LocaleIssueCode.SYNTAX_INVALID, LocaleIssueCode.UNKNOWN_TAG, LocaleIssueCode.CONFLICT)
        })
        assertTrue(scanner.scan(options()).rows.none { it.key == "greeting" && it.localeTag == "aa-ET" && it.resourceRootPath == root })

        // Fresh root with the manual binding already present resolves/apply/rescan directly.
        val manualRoot = rootPath("feature2/src/main/res")
        addResource("feature2/src/main/res", "values", baseXml)
        addResource("feature2/src/main/res", "values-b+aa+ET", titleOnlyXml)
        writeSettings(
            manualRoot, ResourceKind.ANDROID_RES, mapOf("aa-ET" to LanguageSettings()),
            bindings = listOf(binding(manualRoot, ResourceKind.ANDROID_RES, "values-b+aa+ET", "aa-ET", "aa-ET")),
        )
        val manualResolved = PlatformLocaleRegistry.resolveFolder(
            "values-b+aa+ET", ResourceKind.ANDROID_RES, "ANDROID_API_21", manualRoot, readSettings(manualRoot, ResourceKind.ANDROID_RES),
        )
        assertEquals("aa-ET", manualResolved.resolvedInternalTag)
        assertEquals("aa-ET", manualResolved.binding?.localeTag)
        val manualRow = scanner.scan(options()).rows.single { it.key == "greeting" && it.localeTag == "aa-ET" && it.resourceRootPath == manualRoot }
        val manualApply = TranslationApplier(project).apply(listOf(manualRow.copy(proposedText = "Manual")))
        assertTrue("manual arbitrary b+ binding apply failed: ${manualApply.errors}", manualApply.errors.isEmpty())
        assertTrue(Files.readString(Path.of(manualRoot).resolve("values-b+aa+ET/strings.xml")).contains("Manual"))
        assertTrue(scanner.scan(options()).rows.none { it.key == "greeting" && it.localeTag == "aa-ET" && it.resourceRootPath == manualRoot })
    }

    fun testUnknownProfileBindingOnlyIdentityAndCrossIdentityBindingRefusal() {
        writeGradleProfile("// no minSdk metadata --> unknown profile\n")
        val root = rootPath("unknown/src/main/res")
        addResource("unknown/src/main/res", "values", baseXml)
        addResource("unknown/src/main/res", "values-b+sr+Latn+ME", titleOnlyXml)
        val onlyBinding = binding(root, ResourceKind.ANDROID_RES, "values-b+sr+Latn+ME", "sr-Latn-ME", "cnr")
        writeSettings(root, ResourceKind.ANDROID_RES, emptyMap(), listOf(onlyBinding))
        val scanner = StringsXmlScanner(project)
        val readiness = scanner.scanLocaleReadiness(options()).filter { it.resourceRootPath == root }
        assertTrue(readiness.any { it.code == LocaleIssueCode.UNKNOWN_PROFILE })
        assertTrue("binding-only identity must not be mis-bound: $readiness", readiness.none { it.code == LocaleIssueCode.BINDING_INVALID })

        val row = scanner.scan(options()).rows.single { it.key == "greeting" && it.resourceRootPath == root }
        assertEquals("cnr", row.localeTag)
        assertEquals("cnr", row.internalLocaleTag)
        val applied = TranslationApplier(project).apply(listOf(row.copy(proposedText = "Zdravo")))
        assertTrue("binding-only unknown-profile apply failed: ${applied.errors}", applied.errors.isEmpty())
        assertEquals(1, applied.appliedCount)
        val folderFile = Path.of(root).resolve("values-b+sr+Latn+ME/strings.xml")
        assertTrue(Files.readString(folderFile).contains("Zdravo"))
        val md = metadata(root, ResourceKind.ANDROID_RES)
        assertEquals(SourceChangeMarkerSupport.computeSourceHash("Greeting", null), SourceChangeMetadataStore.hashFor(md, "cnr", "greeting"))
        assertNull("must not write hash under parsed folder tag when a preserved binding identity exists", SourceChangeMetadataStore.hashFor(md, "sr-Latn-ME", "greeting"))
        assertEquals(listOf(onlyBinding), readSettings(root, ResourceKind.ANDROID_RES).folderBindings)

        // Cross-identity binding: folder remains sr-Latn-ME, but binding claims de. Resolution
        // must surface the binding and flag BINDING_INVALID; applying a stale preserved row
        // must be refused without touching file or hash.
        val crossIdentity = binding(root, ResourceKind.ANDROID_RES, "values-b+sr+Latn+ME", "sr-Latn-ME", "de")
        writeSettings(root, ResourceKind.ANDROID_RES, emptyMap(), listOf(crossIdentity))
        val crossResolution = PlatformLocaleRegistry.resolveFolder(
            "values-b+sr+Latn+ME", ResourceKind.ANDROID_RES, null, root, readSettings(root, ResourceKind.ANDROID_RES),
        )
        assertNotNull(crossResolution.binding)
        assertEquals("de", crossResolution.binding?.localeTag)
        assertNull(crossResolution.resolvedInternalTag)
        assertTrue(crossResolution.issues.any { it.code == LocaleIssueCode.BINDING_INVALID })
        val crossReadiness = scanner.scanLocaleReadiness(options()).filter { it.resourceRootPath == root }
        assertTrue("cross-identity binding must surface BINDING_INVALID: $crossReadiness", crossReadiness.any { it.code == LocaleIssueCode.BINDING_INVALID && it.qualifier == "values-b+sr+Latn+ME" })
        val bytesBefore = Files.readAllBytes(folderFile)
        val hashBefore = SourceChangeMetadataStore.hashFor(metadata(root, ResourceKind.ANDROID_RES), "cnr", "greeting")
        val refused = TranslationApplier(project).apply(listOf(row.copy(proposedText = "ShouldNotWrite")))
        assertEquals(0, refused.appliedCount)
        assertTrue("cross-identity binding apply must be refused: ${refused.errors}", refused.errors.any { it.contains("BINDING_INVALID") || it.contains("IDENTITY_MISMATCH") || it.contains("conflict") })
        assertArrayEquals(bytesBefore, Files.readAllBytes(folderFile))
        assertEquals(hashBefore, SourceChangeMetadataStore.hashFor(metadata(root, ResourceKind.ANDROID_RES), "cnr", "greeting"))
        assertNull(SourceChangeMetadataStore.hashFor(metadata(root, ResourceKind.ANDROID_RES), "de", "greeting"))

        // Duplicate exact-qualifier bindings are a blocking conflict, not an arbitrary pick.
        val duplicateBindings = listOf(
            onlyBinding.copy(id = "dup-binding-1", originOperationId = "op1"),
            onlyBinding.copy(id = "dup-binding-2", originOperationId = "op2"),
        )
        val duplicateSettings = readSettings(root, ResourceKind.ANDROID_RES).copy(folderBindings = duplicateBindings)
        val duplicateResolution = PlatformLocaleRegistry.resolveFolder(
            "values-b+sr+Latn+ME", ResourceKind.ANDROID_RES, null, root, duplicateSettings,
        )
        assertNull(duplicateResolution.binding)
        assertNull(duplicateResolution.resolvedInternalTag)
        assertTrue(duplicateResolution.issues.any { it.code == LocaleIssueCode.CONFLICT })
        // Persisting the duplicate file is rejected closed by strict settings loading; the applier
        // must refuse the stale row and leave file/hash untouched.
        writeSettings(root, ResourceKind.ANDROID_RES, emptyMap(), duplicateBindings)
        val duplicateRefused = TranslationApplier(project).apply(listOf(row.copy(proposedText = "ShouldNotWriteDup")))
        assertEquals(0, duplicateRefused.appliedCount)
        assertTrue("duplicate binding file must fail closed: ${duplicateRefused.errors}", duplicateRefused.errors.any { it.contains("Settings persistence error") || it.contains("CONFLICT") })
        assertArrayEquals(bytesBefore, Files.readAllBytes(folderFile))
    }

    fun testAndroidUnverifiedDynamicFolderOperableWithWarningAndNewWritesRefused() {
        val root = rootPath("app/src/main/res")
        addResource("app/src/main/res", "values", baseXml)
        addResource("app/src/main/res", "values-b+en+GB", titleOnlyXml)
        writeSettings(
            root, ResourceKind.ANDROID_RES, mapOf("en-GB" to LanguageSettings()),
            bindings = listOf(binding(root, ResourceKind.ANDROID_RES, "values-b+en+GB", "en-GB", "en-GB")),
        )
        val scanner = StringsXmlScanner(project)
        val issues = scanner.scanLocaleReadiness(options())
        val unverified = issues.single { it.resourceRootPath == root && it.qualifier == "values-b+en+GB" && it.code == LocaleIssueCode.PLAY_UNVERIFIED }
        assertEquals(ResourceKind.ANDROID_RES, unverified.kind)
        assertEquals("ANDROID_API_21", unverified.profileId)
        assertEquals("values-en-rGB", unverified.canonicalQualifier)
        val resolution = PlatformLocaleRegistry.resolveFolder(
            "values-b+en+GB", ResourceKind.ANDROID_RES, "ANDROID_API_21", root,
            readSettings(root, ResourceKind.ANDROID_RES),
        )
        assertTrue(resolution.syntaxValid)
        assertFalse(resolution.acceptedRelease)
        assertEquals("values-b+en+GB", resolution.candidate?.qualifier)
        assertEquals("en-GB", resolution.candidate?.internalTag)
        val refusal = PlatformLocaleRegistry.addRefusal(resolution.candidate!!, "ANDROID_API_21")
        assertNotNull(refusal)
        assertEquals(LocaleIssueCode.PLAY_UNVERIFIED, refusal!!.code)

        val row = scanner.scan(options()).rows.single { it.key == "greeting" && it.localeTag == "en-GB" && it.resourceRootPath == root }
        val applied = TranslationApplier(project).apply(listOf(row.copy(proposedText = "Hello")))
        assertTrue("existing unverified valid folder must stay translatable: ${applied.errors}", applied.errors.isEmpty())
        assertEquals(1, applied.appliedCount)
        assertTrue(Files.readString(Path.of(root).resolve("values-b+en+GB/strings.xml")).contains("Hello"))
        assertFalse("folder must not be renamed implicitly", Files.exists(Path.of(root).resolve("values-en-rGB")))
        assertEquals(SourceChangeMarkerSupport.computeSourceHash("Greeting", null), SourceChangeMetadataStore.hashFor(metadata(root, ResourceKind.ANDROID_RES), "en-GB", "greeting"))
    }

    fun testMalformedExistingFolderRefusedByApplierWithoutMutation() {
        val root = rootPath("app/src/main/res")
        addResource("app/src/main/res", "values", baseXml)
        addResource("app/src/main/res", "values-en-GB", titleOnlyXml)
        writeSettings(root, ResourceKind.ANDROID_RES, mapOf("en-GB" to LanguageSettings()))
        val malformedFile = Path.of(root).resolve("values-en-GB/strings.xml")
        val before = Files.readAllBytes(malformedFile)
        val scanner = StringsXmlScanner(project)
        val issue = scanner.scanLocaleReadiness(options()).single { it.resourceRootPath == root && it.code == LocaleIssueCode.SYNTAX_INVALID && it.qualifier == "values-en-GB" }
        assertEquals(ResourceKind.ANDROID_RES, issue.kind)
        assertEquals("ANDROID_API_21", issue.profileId)
        val row = StringEntryRow(
            id = "malformed-row", key = "greeting", baseText = "Greeting", localizedText = null,
            proposedText = "ShouldNotWrite", localeTag = "en-GB", localeQualifierRaw = "en-GB",
            localeFilePath = malformedFile.toString().replace('\\', '/'), resourceRootPath = root,
            moduleName = null, originKind = ResourceKind.ANDROID_RES, status = de.aarondietz.localizepipe.model.RowStatus.MISSING,
            rootRelativePath = "res",
        )
        val applied = TranslationApplier(project).apply(listOf(row))
        assertEquals(0, applied.appliedCount)
        assertTrue(applied.errors.isNotEmpty())
        assertArrayEquals(before, Files.readAllBytes(malformedFile))
        assertNull(SourceChangeMetadataStore.hashFor(metadata(root, ResourceKind.ANDROID_RES), "en-GB", "greeting"))
    }

    fun testMalformedEmptySubtagFoldersAreRejectedByReadinessAndApplier() {
        val root = rootPath("app/src/main/res")
        addResource("app/src/main/res", "values", baseXml)
        val malformedFolders = listOf(
            "values-b+en++US", "values-en--US", "values-b+en-rUS", "values-b+zh-Hant",
            "values-b+en_US", "values-en-rgb",
        )
        for (folder in malformedFolders) addResource("app/src/main/res", folder, titleOnlyXml)
        val scanner = StringsXmlScanner(project)
        val issues = scanner.scanLocaleReadiness(options()).filter { it.resourceRootPath == root && it.qualifier in malformedFolders }
        for (folder in malformedFolders) {
            val folderIssues = issues.filter { it.qualifier == folder }
            assertTrue("expected blocking SYNTAX_INVALID issue for $folder: $folderIssues", folderIssues.any {
                it.severity == de.aarondietz.localizepipe.model.LocaleIssueSeverity.BLOCKING &&
                    it.code == LocaleIssueCode.SYNTAX_INVALID
            })
        }
        assertTrue("malformed syntax folders must not produce rows: ${scanner.scan(options()).rows}",
            scanner.scan(options()).rows.none { it.localeTag in setOf("en-US", "zh-Hant", "en-GB") })

        for ((folder, localeTag, qualifierRaw) in listOf(
            Triple("values-b+en++US", "en-US", "b+en++US"),
            Triple("values-en--US", "en-US", "en-US"),
            Triple("values-b+en-rUS", "en-US", "b+en-rUS"),
            Triple("values-b+zh-Hant", "zh-Hant", "b+zh-Hant"),
            Triple("values-b+en_US", "en-US", "b+en_US"),
            Triple("values-en-rgb", "en-GB", "en-GB"),
        )) {
            val malformedFile = Path.of(root).resolve(folder).resolve("strings.xml")
            val before = Files.readAllBytes(malformedFile)
            val row = StringEntryRow(
                id = "malformed-empty-$folder", key = "greeting", baseText = "Greeting", localizedText = null,
                proposedText = "ShouldNotWrite", localeTag = localeTag, localeQualifierRaw = qualifierRaw,
                localeFilePath = malformedFile.toString().replace('\\', '/'), resourceRootPath = root,
                moduleName = null, originKind = ResourceKind.ANDROID_RES, status = de.aarondietz.localizepipe.model.RowStatus.MISSING,
                rootRelativePath = "res",
            )
            val applied = TranslationApplier(project).apply(listOf(row))
            assertEquals("malformed empty-subtag folder $folder must be refused", 0, applied.appliedCount)
            assertTrue(applied.errors.isNotEmpty())
            assertArrayEquals("malformed file bytes must be untouched for $folder", before, Files.readAllBytes(malformedFile))
        }
        assertNull(SourceChangeMetadataStore.hashFor(metadata(root, ResourceKind.ANDROID_RES), "en-US", "greeting"))
    }

    fun testMalformedTypedSettingsAndMetadataFilesSurfaceScannerIssuesWithoutMutation() {
        val root = rootPath("app/src/main/res")
        addResource("app/src/main/res", "values", baseXml)
        addResource("app/src/main/res", "values-b+sr+Latn+ME", titleOnlyXml)
        val settingsRaw = """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"kind":"ANDROID_RES","rootRelativePath":"res","languages":{},"folderBindings":"not-an-array"}}}"""
        val metadataRaw = """{"schemaVersion":{},"rootScopes":{}}"""
        val settingsFile = Path.of(LocalizePipeSettingsStore.settingsFilePath(root))
        val metadataFile = Path.of(SourceChangeMetadataStore.metadataFilePath(root))
        Files.writeString(settingsFile, settingsRaw, java.nio.charset.StandardCharsets.UTF_8)
        Files.writeString(metadataFile, metadataRaw, java.nio.charset.StandardCharsets.UTF_8)
        val scanner = StringsXmlScanner(project)
        val allIssues = runCatching { scanner.scan(options()).localeIssues + scanner.scanLocaleReadiness(options()) }.getOrElse {
            error("scanner must not throw on malformed typed persisted data: $it")
        }
        val issues = allIssues.distinctBy { it.id }
        assertTrue("settings persistence issue must surface: $issues", issues.any {
            it.resourceRootPath == root && it.message.contains("Settings persistence error INVALID_STRUCTURE")
        })
        assertTrue("metadata persistence issue must surface: $issues", issues.any {
            it.resourceRootPath == root && it.message.contains("Source hash persistence error INVALID_STRUCTURE")
        })
        val settingsUpdate = LocalizePipeSettingsStore.updateRootScope(root, ResourceKind.ANDROID_RES) { scope ->
            scope.copy(languages = mapOf("cn" to LanguageSettings(instructions = "attempt")))
        }
        assertTrue(settingsUpdate is de.aarondietz.localizepipe.scan.SettingsWriteResult.Failure)
        val metadataUpdate = SourceChangeMetadataStore.updateForRoot(root, ResourceKind.ANDROID_RES) { m ->
            SourceChangeMetadataStore.upsertHash(m, "cn", "title", "hash")
        }
        assertTrue(metadataUpdate is de.aarondietz.localizepipe.scan.SourceMetadataWriteResult.Failure)
        assertEquals(settingsRaw, Files.readString(settingsFile, java.nio.charset.StandardCharsets.UTF_8))
        assertEquals(metadataRaw, Files.readString(metadataFile, java.nio.charset.StandardCharsets.UTF_8))
    }

    fun testNewFileApplyRefusesConflictingBindingsAndDivergentIdentityBeforeWriting() {
        val root = rootPath("app/src/main/res")
        addResource("app/src/main/res", "values", baseXml)

        fun rowFor(localeTag: String, internalLocaleTag: String, filePath: String? = null) = StringEntryRow(
            id = "new-preflight-$localeTag-$internalLocaleTag",
            key = "greeting",
            baseText = "Greeting",
            localizedText = null,
            proposedText = "ShouldNotWrite",
            localeTag = localeTag,
            localeQualifierRaw = "b+sr+Latn+ME",
            localeFilePath = filePath,
            resourceRootPath = root,
            moduleName = null,
            originKind = ResourceKind.ANDROID_RES,
            status = de.aarondietz.localizepipe.model.RowStatus.MISSING,
            rootRelativePath = "res",
            internalLocaleTag = internalLocaleTag,
        )

        // 1) Conflicting binding for the target canonical qualifier must be refused before creating files.
        val conflictingQualifierBinding = binding(root, ResourceKind.ANDROID_RES, "values-b+sr+Latn+ME", "de", "de")
        writeSettings(
            root, ResourceKind.ANDROID_RES, mapOf("cnr" to LanguageSettings(instructions = "keep")),
            bindings = listOf(conflictingQualifierBinding),
        )
        val targetFolder = Path.of(root).resolve("values-b+sr+Latn+ME")
        val conflictApply = TranslationApplier(project).apply(listOf(rowFor("cnr", "cnr")))
        assertEquals(0, conflictApply.appliedCount)
        assertTrue("conflicting binding must fail before filesystem write: ${conflictApply.errors}",
            conflictApply.errors.any { it.contains("CONFLICT") || it.contains("Cannot bind") })
        assertFalse("refused new-file apply must not leave target folder", Files.exists(targetFolder))
        val settingsAfterConflict = readSettings(root, ResourceKind.ANDROID_RES)
        assertEquals(listOf(conflictingQualifierBinding), settingsAfterConflict.folderBindings)
        assertNull(SourceChangeMetadataStore.hashFor(metadata(root, ResourceKind.ANDROID_RES), "cnr", "greeting"))

        // 2) Same preserved identity already bound to another folder must also be refused before writing.
        val conflictingIdentityBinding = binding(root, ResourceKind.ANDROID_RES, "values-cnr", "cnr", "cnr")
        writeSettings(
            root, ResourceKind.ANDROID_RES, mapOf("cnr" to LanguageSettings(instructions = "keep")),
            bindings = listOf(conflictingIdentityBinding),
        )
        val identityConflictApply = TranslationApplier(project).apply(listOf(rowFor("cnr", "cnr")))
        assertEquals(0, identityConflictApply.appliedCount)
        assertTrue("identity binding conflict must be refused: ${identityConflictApply.errors}",
            identityConflictApply.errors.any { it.contains("CONFLICT") })
        assertFalse(Files.exists(targetFolder))
        assertEquals(listOf(conflictingIdentityBinding), readSettings(root, ResourceKind.ANDROID_RES).folderBindings)

        // 3) Divergent row.localeTag/internalLocaleTag must be refused in both new-file and existing-file branches.
        writeSettings(root, ResourceKind.ANDROID_RES, mapOf("cnr" to LanguageSettings(instructions = "keep")))
        val divergentNew = TranslationApplier(project).apply(listOf(rowFor("cnr", "de")))
        assertEquals(0, divergentNew.appliedCount)
        assertTrue("divergent identity new-file row must be refused: ${divergentNew.errors}",
            divergentNew.errors.any { it.contains("IDENTITY_MISMATCH") })
        assertFalse("divergent new-file row must not create target folder", Files.exists(targetFolder))

        addResource("app/src/main/res", "values-b+sr+Latn+ME", titleOnlyXml)
        val canonicalFile = targetFolder.resolve("strings.xml")
        val existingBytes = Files.readAllBytes(canonicalFile)
        upsertHash(root, ResourceKind.ANDROID_RES, "cnr", "title", "before-divergent")
        val divergentExisting = TranslationApplier(project).apply(listOf(
            rowFor("cnr", "de", canonicalFile.toString().replace('\\', '/')),
        ))
        assertEquals(0, divergentExisting.appliedCount)
        assertTrue("divergent identity existing-file row must be refused: ${divergentExisting.errors}",
            divergentExisting.errors.any { it.contains("IDENTITY_MISMATCH") })
        assertArrayEquals("existing file must remain untouched", existingBytes, Files.readAllBytes(canonicalFile))
        assertEquals("before-divergent", SourceChangeMetadataStore.hashFor(metadata(root, ResourceKind.ANDROID_RES), "cnr", "title"))
        assertEquals(listOf("cnr"), readSettings(root, ResourceKind.ANDROID_RES).languages.keys.toList())
    }

    fun testDuplicateFolderExplicitResolutionAndStaleRowRefusalThenRepair() {
        val root = rootPath("app/src/main/res")
        addResource("app/src/main/res", "values", baseXml)
        addResource("app/src/main/res", "values-b+sr+Latn+ME", titleOnlyXml)
        writeSettings(
            root, ResourceKind.ANDROID_RES, mapOf("cnr" to LanguageSettings(instructions = "dup")),
            bindings = listOf(binding(root, ResourceKind.ANDROID_RES, "values-b+sr+Latn+ME", "sr-Latn-ME", "cnr")),
        )
        val scanner = StringsXmlScanner(project)
        val initialRow = scanner.scan(options()).rows.single { it.key == "greeting" && it.localeTag == "cnr" && it.resourceRootPath == root }
        upsertHash(root, ResourceKind.ANDROID_RES, "cnr", "greeting", "hash-before-duplicate")
        val canonicalFile = Path.of(root).resolve("values-b+sr+Latn+ME/strings.xml")
        val canonicalBeforeDuplicate = Files.readAllBytes(canonicalFile)
        addResource("app/src/main/res", "values-cnr", titleOnlyXml)
        val legacyFile = Path.of(root).resolve("values-cnr/strings.xml")
        val legacyBeforeDuplicate = Files.readAllBytes(legacyFile)
        assertTrue("duplicate folders must not emit operable rows for the conflicted identity",
            scanner.scan(options()).rows.none { it.localeTag == "cnr" && it.resourceRootPath == root })
        val refusedDuplicateApply = TranslationApplier(project).apply(listOf(initialRow.copy(proposedText = "DuplicateShouldNotWrite")))
        assertEquals(0, refusedDuplicateApply.appliedCount)
        assertTrue("duplicate sibling apply must be refused with CONFLICT: ${refusedDuplicateApply.errors}",
            refusedDuplicateApply.errors.any { it.contains("CONFLICT") })
        assertArrayEquals(canonicalBeforeDuplicate, Files.readAllBytes(canonicalFile))
        assertArrayEquals(legacyBeforeDuplicate, Files.readAllBytes(legacyFile))
        assertEquals("hash-before-duplicate", SourceChangeMetadataStore.hashFor(metadata(root, ResourceKind.ANDROID_RES), "cnr", "greeting"))
        val duplicateIssues = scanner.scanLocaleReadiness(options()).filter {
            it.resourceRootPath == root && it.qualifier in setOf("values-b+sr+Latn+ME", "values-cnr") &&
                it.code == LocaleIssueCode.CONFLICT && it.relatedQualifiers.isNotEmpty()
        }
        assertTrue("expected per-folder duplicate conflict issues: $duplicateIssues", duplicateIssues.map { it.qualifier }.toSet().containsAll(setOf("values-b+sr+Latn+ME", "values-cnr")))
        assertTrue(duplicateIssues.none { it.qualifier!!.contains(",") })
        assertTrue(Files.isDirectory(Path.of(root).resolve("values-cnr")))
        assertTrue(Files.isDirectory(Path.of(root).resolve("values-b+sr+Latn+ME")))

        // Explicit operator resolution removes the duplicate legacy folder (never automatic merge/delete).
        Files.delete(Path.of(root).resolve("values-cnr/strings.xml"))
        Files.delete(Path.of(root).resolve("values-cnr"))
        refreshRoot(root)
        val afterResolution = scanner.scanLocaleReadiness(options())
        assertTrue(afterResolution.none { it.resourceRootPath == root && it.code == LocaleIssueCode.CONFLICT })
        val cleanRow = scanner.scan(options()).rows.single { it.key == "greeting" && it.localeTag == "cnr" }
        val cleanApply = TranslationApplier(project).apply(listOf(cleanRow.copy(proposedText = "Zdravo")))
        assertTrue(cleanApply.errors.joinToString("; "), cleanApply.errors.isEmpty())

        // Stale-row workflow in a fresh root: scan a row, externally change binding identity,
        // apply is refused with IDENTITY_MISMATCH and file/hash untouched; explicit remove+rebind
        // restores a working row that applies and rescans stable.
        val staleRoot = rootPath("feature/src/main/res")
        addResource("feature/src/main/res", "values", baseXml)
        addResource("feature/src/main/res", "values-b+sr+Latn+ME", titleOnlyXml)
        writeSettings(
            staleRoot, ResourceKind.ANDROID_RES, mapOf("cnr" to LanguageSettings(instructions = "stale")),
            bindings = listOf(binding(staleRoot, ResourceKind.ANDROID_RES, "values-b+sr+Latn+ME", "sr-Latn-ME", "cnr")),
        )
        val staleRow = scanner.scan(options()).rows.single { it.key == "greeting" && it.localeTag == "cnr" && it.resourceRootPath == staleRoot }
        val staleFile = Path.of(staleRoot).resolve("values-b+sr+Latn+ME/strings.xml")
        val beforeBytes = Files.readAllBytes(staleFile)
        // External binding change to another alias in the same group.
        val changed = LocalizePipeSettingsStore.updateRootScope(staleRoot, ResourceKind.ANDROID_RES) { scope ->
            scope.copy(folderBindings = scope.folderBindings.map { it.copy(localeTag = "cnr-Latn") })
        }
        assertTrue(changed is de.aarondietz.localizepipe.scan.SettingsWriteResult.Ok)
        val refused = TranslationApplier(project).apply(listOf(staleRow.copy(proposedText = "StaleTranslation")))
        assertEquals(0, refused.appliedCount)
        assertTrue("stale row must fail with IDENTITY_MISMATCH: ${refused.errors}", refused.errors.any { it.contains("IDENTITY_MISMATCH") })
        assertArrayEquals(beforeBytes, Files.readAllBytes(staleFile))
        assertNull(SourceChangeMetadataStore.hashFor(metadata(staleRoot, ResourceKind.ANDROID_RES), "cnr", "greeting"))

        // Explicitly remove the alternate binding then explicitly rebind the preserved identity.
        val repaired = LocalizePipeSettingsStore.updateRootScope(staleRoot, ResourceKind.ANDROID_RES) { scope ->
            val removed = explicitRemoveFolderBindings(scope.folderBindings, "cnr-Latn", "values-b+sr+Latn+ME")
            val rebound = explicitRebindFolderBindings(
                existingBindings = removed,
                languages = scope.languages,
                kind = ResourceKind.ANDROID_RES,
                profileId = "ANDROID_API_21",
                preservedTag = "cnr",
                qualifier = "values-b+sr+Latn+ME",
                platformTag = "sr-Latn-ME",
                scopeKey = LocalizePipeSettingsStore.scopeKey(ResourceKind.ANDROID_RES, LocalizePipeSettingsStore.rootRelativePath(staleRoot)),
            )
            scope.copy(folderBindings = rebound)
        }
        assertTrue(repaired is de.aarondietz.localizepipe.scan.SettingsWriteResult.Ok)
        val freshRow = scanner.scan(options()).rows.single { it.key == "greeting" && it.localeTag == "cnr" && it.resourceRootPath == staleRoot }
        val freshApply = TranslationApplier(project).apply(listOf(freshRow.copy(proposedText = "FreshTranslation")))
        assertTrue("post-repair apply: ${freshApply.errors}", freshApply.errors.isEmpty())
        assertEquals(1, freshApply.appliedCount)
        assertTrue(Files.readString(staleFile).contains("FreshTranslation"))
        assertEquals(SourceChangeMarkerSupport.computeSourceHash("Greeting", null), SourceChangeMetadataStore.hashFor(metadata(staleRoot, ResourceKind.ANDROID_RES), "cnr", "greeting"))
        assertTrue(scanner.scan(options()).rows.none { it.key == "greeting" && it.localeTag == "cnr" && it.resourceRootPath == staleRoot })
    }
}

private object ProjectLocaleProfilesProxy {
    fun profile(project: com.intellij.openapi.project.Project, kind: ResourceKind): String? =
        de.aarondietz.localizepipe.model.ProjectLocaleProfiles.forProject(project, kind)
}
