package de.aarondietz.localizepipe.apply

import de.aarondietz.localizepipe.model.PlatformLocaleRegistry
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.scan.InstructionMode
import de.aarondietz.localizepipe.scan.LanguageSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettingsStore
import de.aarondietz.localizepipe.scan.SettingsReadResult
import de.aarondietz.localizepipe.scan.SourceChangeMetadataStore
import de.aarondietz.localizepipe.scan.SourceMetadataReadResult
import org.junit.Assert.*
import org.junit.Test
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path

class LocaleMigrationEngineTest {
    private data class Fixture(val parent: Path, val root: Path, val journal: Path)

    private fun fixture(): Fixture {
        val parent = Files.createTempDirectory("localizepipe-migration-")
        val root = parent.resolve("res")
        Files.createDirectories(root.resolve("values"))
        Files.writeString(root.resolve("values/strings.xml"), "<resources><string name=\"title\">Title</string></resources>\n")
        Files.createDirectories(root.resolve("values-cnr"))
        Files.writeString(root.resolve("values-cnr/strings.xml"), "<resources><string name=\"title\">Naslov</string></resources>\n")
        val settings = LocalizePipeSettingsStore.updateRootScope(root.toString(), ResourceKind.ANDROID_RES) { scope ->
            scope.copy(languages = mapOf("cnr" to LanguageSettings(
                translationLocaleTag = "cnr-Latn",
                disabled = false,
                instructions = "Custom steering",
                instructionsProvenance = "CUSTOM",
                instructionMode = InstructionMode.APPEND,
            )))
        }
        assertTrue(settings is de.aarondietz.localizepipe.scan.SettingsWriteResult.Ok)
        val meta = SourceChangeMetadataStore.updateForRoot(root.toString(), ResourceKind.ANDROID_RES) { m ->
            SourceChangeMetadataStore.upsertHash(m, "cnr", "title", "0123456789abcdef")
        }
        assertTrue(meta is de.aarondietz.localizepipe.scan.SourceMetadataWriteResult.Ok)
        return Fixture(parent, root, Path.of(LocaleMigrationEngine.journalPath(root.toString(), ResourceKind.ANDROID_RES)))
    }

    private fun cleanup(f: Fixture) {
        runCatching { Files.walk(f.parent).use { s -> s.sorted(Comparator.reverseOrder()).forEach { Files.deleteIfExists(it) } } }
    }

    private fun request(f: Fixture) = MigrationRequest(
        resourceRootPath = f.root.toString(),
        kind = ResourceKind.ANDROID_RES,
        profileId = PlatformLocaleRegistry.ANDROID_DEFAULT_PROFILE,
        sourceQualifier = "values-cnr",
        targetQualifier = "values-b+sr+Latn+ME",
        preservedLocaleTag = "cnr",
    )

    @Test fun migratesFolderAndPreservesIdentitySettingsHashesAndBinding() {
        val f = fixture()
        try {
            val preview = LocaleMigrationEngine.preview(request(f))
            assertTrue(preview is MigrationPreviewResult.Valid)
            val p = (preview as MigrationPreviewResult.Valid).preview
            assertEquals("values-cnr", p.sourceQualifier)
            assertEquals("values-b+sr+Latn+ME", p.targetQualifier)
            assertEquals("cnr", p.preservedLocaleTag)
            assertTrue(p.affectedLanguages.containsKey("cnr"))

            val outcome = LocaleMigrationEngine.migrate(request(f))
            assertTrue(outcome.toString(), outcome is LocaleMigrationOutcome.Completed)
            assertFalse(Files.exists(f.root.resolve("values-cnr")))
            assertTrue(Files.isDirectory(f.root.resolve("values-b+sr+Latn+ME")))
            assertFalse(Files.exists(f.journal))
            val strings = Files.readString(f.root.resolve("values-b+sr+Latn+ME/strings.xml"))
            assertTrue(strings.contains("Naslov"))

            val settings = LocalizePipeSettingsStore.loadForRoot(f.root.toString(), ResourceKind.ANDROID_RES) as SettingsReadResult.Ok
            val cnr = settings.scope.languages["cnr"]
            assertNotNull("preserved internal key must survive", cnr)
            assertEquals("cnr-Latn", cnr?.translationLocaleTag)
            assertEquals("Custom steering", cnr?.instructions)
            assertEquals("CUSTOM", cnr?.instructionsProvenance)
            assertEquals(InstructionMode.APPEND, cnr?.instructionMode)
            val binding = settings.scope.folderBindings.single()
            assertEquals("cnr", binding.localeTag)
            assertEquals("values-b+sr+Latn+ME", binding.qualifier)
            assertEquals("sr-Latn-ME", binding.platformTag)

            val meta = SourceChangeMetadataStore.loadForRoot(f.root.toString(), ResourceKind.ANDROID_RES) as SourceMetadataReadResult.Ok
            assertEquals("0123456789abcdef", SourceChangeMetadataStore.hashFor(meta.metadata, "cnr", "title"))
            val resolved = PlatformLocaleRegistry.resolveFolder("values-b+sr+Latn+ME", ResourceKind.ANDROID_RES, PlatformLocaleRegistry.ANDROID_DEFAULT_PROFILE, "res",
                de.aarondietz.localizepipe.scan.LocalizePipeSettingsStore.readScopeLenient(f.root.toString(), ResourceKind.ANDROID_RES))
            assertEquals("cnr", resolved.resolvedInternalTag)
            assertEquals(binding.id, resolved.binding?.id)
        } finally { cleanup(f) }
    }

    @Test fun refusesCrossLanguageMigrationWhenPreservedIdentityBelongsToDifferentGroup() {
        val f = fixture()
        try {
            Files.createDirectories(f.root.resolve("values-he"))
            Files.writeString(f.root.resolve("values-he/strings.xml"), "<resources><string name=\"title\">כותרת</string></resources>\n")
            val cross = MigrationRequest(
                resourceRootPath = f.root.toString(),
                kind = ResourceKind.ANDROID_RES,
                profileId = PlatformLocaleRegistry.ANDROID_DEFAULT_PROFILE,
                sourceQualifier = "values-he",
                targetQualifier = "values-fr",
                preservedLocaleTag = "fr",
            )
            val preview = LocaleMigrationEngine.preview(cross)
            assertTrue(preview is MigrationPreviewResult.Blocked)
            assertEquals("IDENTITY_MISMATCH", (preview as MigrationPreviewResult.Blocked).code)
            assertFalse(Files.exists(f.journal))

            val valid = MigrationRequest(
                resourceRootPath = f.root.toString(),
                kind = ResourceKind.ANDROID_RES,
                profileId = PlatformLocaleRegistry.ANDROID_DEFAULT_PROFILE,
                sourceQualifier = "values-he",
                targetQualifier = "values-iw",
                preservedLocaleTag = "he",
            )
            val validPreview = LocaleMigrationEngine.preview(valid)
            // Group identity matches; the verified target canonical for 'he' is values-iw.
            assertTrue(validPreview.toString(), validPreview is MigrationPreviewResult.Valid)
            assertEquals(PlatformLocaleRegistry.bindingId(
                LocalizePipeSettingsStore.scopeKey(ResourceKind.ANDROID_RES, LocalizePipeSettingsStore.rootRelativePath(f.root.toString())),
                "he",
                "values-iw",
            ), (validPreview as MigrationPreviewResult.Valid).preview.binding.id)

            // A pre-existing source/preserved binding must be explicitly resolved before migration.
            LocalizePipeSettingsStore.updateRootScope(f.root.toString(), ResourceKind.ANDROID_RES) { scope ->
                scope.copy(folderBindings = listOf(de.aarondietz.localizepipe.model.FolderBinding(1, "existing", "fr", "values-fr", "he", "op")))
            }
            val guarded = LocaleMigrationEngine.preview(valid)
            assertTrue(guarded is MigrationPreviewResult.Blocked)
            assertEquals("BINDING_CONFLICT", (guarded as MigrationPreviewResult.Blocked).code)
        } finally { cleanup(f) }
    }

    @Test fun recoversAfterCrashAtEveryPhaseBoundary() {
        val faultPoints = listOf("journal-created", "binding-written", "journal-rename-step", "folder-renamed", "journal-verify-step")
        for (fault in faultPoints) {
            val f = fixture()
            try {
                val crashed = LocaleMigrationEngine.migrate(request(f)) { stage ->
                    if (stage == fault) throw IllegalStateException("injected crash at $stage")
                }
                assertTrue("$fault should leave migration incomplete", crashed is LocaleMigrationOutcome.Blocked)
                assertTrue("$fault must retain journal", Files.exists(f.journal))
                val recovery = LocaleMigrationEngine.recover(f.root.toString(), ResourceKind.ANDROID_RES, PlatformLocaleRegistry.ANDROID_DEFAULT_PROFILE)
                assertTrue("$fault recovery: $recovery", recovery is RecoveryOutcome.Completed)
                assertTrue("$fault target exists", Files.isDirectory(f.root.resolve("values-b+sr+Latn+ME")))
                assertFalse("$fault source gone", Files.exists(f.root.resolve("values-cnr")))
                assertFalse("$fault journal removed", Files.exists(f.journal))
                val settings = LocalizePipeSettingsStore.loadForRoot(f.root.toString(), ResourceKind.ANDROID_RES) as SettingsReadResult.Ok
                assertEquals("$fault identity", "cnr", settings.scope.languages.keys.single())
                assertEquals("Custom steering", settings.scope.languages["cnr"]?.instructions)
                assertEquals("cnr", settings.scope.folderBindings.single().localeTag)
            } finally { cleanup(f) }
        }
    }

    @Test fun blocksOnTargetConflictAndCorruptJournalWithoutMutation() {
        val f = fixture()
        try {
            Files.createDirectories(f.root.resolve("values-b+sr+Latn+ME"))
            Files.writeString(f.root.resolve("values-b+sr+Latn+ME/strings.xml"), "<resources><string name=\"title\">Existing</string></resources>\n")
            val preflight = LocaleMigrationEngine.preview(request(f))
            assertTrue(preflight is MigrationPreviewResult.Blocked)
            assertEquals("TARGET_EXISTS", (preflight as MigrationPreviewResult.Blocked).code)
            assertFalse(Files.exists(f.journal))

            Files.walk(f.root.resolve("values-b+sr+Latn+ME")).use { stream ->
                stream.sorted(Comparator.reverseOrder()).forEach { Files.deleteIfExists(it) }
            }
            Files.writeString(f.journal, "{bad journal", StandardCharsets.UTF_8)
            val recovery = LocaleMigrationEngine.recover(f.root.toString(), ResourceKind.ANDROID_RES, PlatformLocaleRegistry.ANDROID_DEFAULT_PROFILE)
            assertTrue(recovery is RecoveryOutcome.Diagnostic)
            assertEquals("CORRUPT_JOURNAL", (recovery as RecoveryOutcome.Diagnostic).code)
            assertTrue(Files.exists(f.root.resolve("values-cnr")))
            assertTrue(Files.exists(f.journal))
        } finally { cleanup(f) }
    }

    @Test fun blocksExternalEditAfterJournalAndWhenBothFoldersPresent() {
        val f = fixture()
        try {
            LocaleMigrationEngine.migrate(request(f)) { stage ->
                if (stage == "journal-rename-step") throw IllegalStateException("stop before rename")
            }
            // External source edit after journal: recovery must conflict, not overwrite.
            Files.writeString(f.root.resolve("values-cnr/strings.xml"), "<resources><string name=\"title\">Edited</string></resources>\n")
            val recovery = LocaleMigrationEngine.recover(f.root.toString(), ResourceKind.ANDROID_RES, PlatformLocaleRegistry.ANDROID_DEFAULT_PROFILE)
            assertTrue(recovery is RecoveryOutcome.Diagnostic)
            assertEquals("SOURCE_CHANGED", (recovery as RecoveryOutcome.Diagnostic).code)
            assertTrue(Files.exists(f.journal))
        } finally { cleanup(f) }
    }
}
