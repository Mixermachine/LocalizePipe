package de.aarondietz.localizepipe.scan

import de.aarondietz.localizepipe.model.FolderBinding
import de.aarondietz.localizepipe.model.ResourceKind
import org.junit.Assert.*
import org.junit.Test
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path

class RootScopedPersistenceTest {
    private fun tempParent(): Path = Files.createTempDirectory("localizepipe-root-scope-")
    private fun cleanup(vararg dirs: Path) { dirs.forEach { runCatching { Files.walk(it).use { s -> s.sorted(Comparator.reverseOrder()).forEach { p -> Files.deleteIfExists(p) } } } } }

    @Test fun twoRootsSharingParentRetainIndependentLanguagesBindingsAndHashes() {
        val parent = tempParent()
        val res = parent.resolve("res")
        val compose = parent.resolve("composeResources")
        Files.createDirectories(res)
        Files.createDirectories(compose)
        try {
            val settingsA = LocalizePipeSettingsStore.updateRootScope(res.toString(), ResourceKind.ANDROID_RES) { scope ->
                val binding = FolderBinding(1, "b1", "sr-Latn-ME", "values-b+sr+Latn+ME", "cnr", "op")
                scope.copy(languages = mapOf("cnr" to LanguageSettings(instructions = "A", instructionMode = InstructionMode.APPEND)), folderBindings = listOf(binding))
            }
            assertTrue(settingsA is SettingsWriteResult.Ok)
            val settingsB = LocalizePipeSettingsStore.updateRootScope(compose.toString(), ResourceKind.COMPOSE_RESOURCES) { scope ->
                scope.copy(languages = mapOf("cnr" to LanguageSettings(instructions = "B")), folderBindings = emptyList())
            }
            assertTrue(settingsB is SettingsWriteResult.Ok)

            val readA = LocalizePipeSettingsStore.loadForRoot(res.toString(), ResourceKind.ANDROID_RES) as SettingsReadResult.Ok
            val readB = LocalizePipeSettingsStore.loadForRoot(compose.toString(), ResourceKind.COMPOSE_RESOURCES) as SettingsReadResult.Ok
            assertEquals("A", readA.scope.languages["cnr"]?.instructions)
            assertEquals("B", readB.scope.languages["cnr"]?.instructions)
            assertEquals(1, readA.scope.folderBindings.size)
            assertTrue(readB.scope.folderBindings.isEmpty())
            assertEquals(2, readA.document.rootScopes.size)
            val raw = Files.readString(Path.of(LocalizePipeSettingsStore.settingsFilePath(res.toString())))
            assertTrue(raw.contains("\"schemaVersion\": 2"))
            assertTrue(raw.contains("ANDROID_RES:res"))
            assertTrue(raw.contains("COMPOSE_RESOURCES:composeResources"))

            val metaA = SourceChangeMetadataStore.updateForRoot(res.toString(), ResourceKind.ANDROID_RES) { m ->
                SourceChangeMetadataStore.upsertHash(m, "cnr", "title", "1111111111111111")
            }
            assertTrue(metaA is SourceMetadataWriteResult.Ok)
            val metaB = SourceChangeMetadataStore.updateForRoot(compose.toString(), ResourceKind.COMPOSE_RESOURCES) { m ->
                SourceChangeMetadataStore.upsertHash(m, "cnr", "title", "2222222222222222")
            }
            assertTrue(metaB is SourceMetadataWriteResult.Ok)
            val loadedA = SourceChangeMetadataStore.loadForRoot(res.toString(), ResourceKind.ANDROID_RES) as SourceMetadataReadResult.Ok
            val loadedB = SourceChangeMetadataStore.loadForRoot(compose.toString(), ResourceKind.COMPOSE_RESOURCES) as SourceMetadataReadResult.Ok
            assertEquals("1111111111111111", SourceChangeMetadataStore.hashFor(loadedA.metadata, "cnr", "title"))
            assertEquals("2222222222222222", SourceChangeMetadataStore.hashFor(loadedB.metadata, "cnr", "title"))
        } finally { cleanup(parent) }
    }

    @Test fun bindingWithDefaultRowSurvivesAndFileIsRetained() {
        val parent = tempParent(); val res = parent.resolve("res"); Files.createDirectories(res)
        try {
            val binding = FolderBinding(1, "b1", "sr-Latn-ME", "values-b+sr+Latn+ME", "sr-ME", "op")
            val write = LocalizePipeSettingsStore.updateRootScope(res.toString(), ResourceKind.ANDROID_RES) { scope ->
                scope.copy(languages = emptyMap(), folderBindings = listOf(binding))
            }
            assertTrue(write is SettingsWriteResult.Ok)
            val read = LocalizePipeSettingsStore.loadForRoot(res.toString(), ResourceKind.ANDROID_RES) as SettingsReadResult.Ok
            assertTrue(read.scope.languages.isEmpty())
            assertEquals(listOf("sr-ME"), read.scope.folderBindings.map { it.localeTag })
            assertTrue(Files.exists(Path.of(LocalizePipeSettingsStore.settingsFilePath(res.toString()))))
            // update preserved binding while clearing languages again
            val another = LocalizePipeSettingsStore.updateRootScope(res.toString(), ResourceKind.ANDROID_RES) { scope -> scope.copy(languages = emptyMap()) }
            assertTrue(another is SettingsWriteResult.Ok)
            val reread = LocalizePipeSettingsStore.loadForRoot(res.toString(), ResourceKind.ANDROID_RES) as SettingsReadResult.Ok
            assertEquals(1, reread.scope.folderBindings.size)
        } finally { cleanup(parent) }
    }

    @Test fun malformedOrFutureSettingsAbortWithoutMutation() {
        val parent = tempParent(); val res = parent.resolve("res"); Files.createDirectories(res)
        try {
            val file = Path.of(LocalizePipeSettingsStore.settingsFilePath(res.toString()))
            val corrupt = "{ not json"
            Files.writeString(file, corrupt, StandardCharsets.UTF_8)
            val result = LocalizePipeSettingsStore.updateRootScope(res.toString(), ResourceKind.ANDROID_RES) { scope -> scope.copy(languages = mapOf("de" to LanguageSettings(disabled = true))) }
            assertTrue(result is SettingsWriteResult.Failure)
            assertEquals(SettingsFailureCode.MALFORMED_JSON, (result as SettingsWriteResult.Failure).code)
            assertEquals(corrupt, Files.readString(file))

            val future = """{"schemaVersion":99,"rootScopes":{}}"""
            Files.writeString(file, future, StandardCharsets.UTF_8)
            val result2 = LocalizePipeSettingsStore.updateRootScope(res.toString(), ResourceKind.ANDROID_RES) { scope -> scope }
            assertTrue(result2 is SettingsWriteResult.Failure)
            assertEquals(SettingsFailureCode.UNSUPPORTED_SCHEMA_VERSION, (result2 as SettingsWriteResult.Failure).code)
            assertEquals(future, Files.readString(file))
        } finally { cleanup(parent) }
    }

    @Test fun malformedLanguageSettingsFieldsAbortWithoutMutation() {
        val malformedLanguageObjects = listOf(
            """{"instructions":{"nested":"x"}}""",
            """{"instructions":123}""",
            """{"instructions":["x"]}""",
            """{"instructions":true}""",
            """{"instructions":null}""",
            """{"instructions":"   "}""",
            """{"instructions":"Keep","instructionsProvenance":{"x":1}}""",
            """{"instructions":"Keep","instructionsProvenance":123}""",
            """{"instructions":"Keep","instructionsProvenance":"   "}""",
            """{"instructions":"Keep","instructionMode":1}""",
            """{"instructions":"Keep","instructionMode":"sideways"}""",
            """{"instructions":"Keep","instructionMode":true}""",
            """{"instructionMode":"append"}""",
            """{"instructionsProvenance":"CUSTOM"}""",
            """{"disabled":"true"}""",
            """{"disabled":null}""",
            """{"translationLocaleTag":123}""",
            """{"translationLocaleTag":"   "}""",
            """{"unknownField":"dropped"}""",
        )
        for (languageObject in malformedLanguageObjects) {
            val legacy = """{"languages":{"de":$languageObject}}"""
            val v2 = """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"kind":"ANDROID_RES","rootRelativePath":"res","languages":{"de":$languageObject},"folderBindings":[]}}}"""
            for ((label, raw) in listOf("legacy" to legacy, "v2" to v2)) {
                val parent = tempParent(); val res = parent.resolve("res"); Files.createDirectories(res)
                try {
                    val file = Path.of(LocalizePipeSettingsStore.settingsFilePath(res.toString()))
                    Files.writeString(file, raw, StandardCharsets.UTF_8)
                    val load = LocalizePipeSettingsStore.loadForRoot(res.toString(), ResourceKind.ANDROID_RES)
                    assertTrue("$label raw=$raw must fail load", load is SettingsReadResult.Failure)
                    assertEquals("$label raw=$raw load code", SettingsFailureCode.INVALID_STRUCTURE, (load as SettingsReadResult.Failure).code)
                    val update = LocalizePipeSettingsStore.updateRootScope(res.toString(), ResourceKind.ANDROID_RES) { scope ->
                        scope.copy(languages = mapOf("fr" to LanguageSettings(instructions = "OverwriteAttempt")))
                    }
                    assertTrue("$label raw=$raw update must fail", update is SettingsWriteResult.Failure)
                    assertEquals("$label raw=$raw update code", SettingsFailureCode.INVALID_STRUCTURE, (update as SettingsWriteResult.Failure).code)
                    assertEquals("$label raw=$raw must remain byte-identical", raw, Files.readString(file, StandardCharsets.UTF_8))
                } finally { cleanup(parent) }
            }
        }
    }

    @Test fun wrongTypedSettingsAndMetadataFieldsFailClosedWithoutExceptionOrMutation() {
        val settingsSamples = listOf(
            """{"description_of_file":{}}""",
            """{"languages":[]}""",
            """{"languages":"bad"}""",
            """{"folderBindings":"not-array"}""",
            """{"folderBindings":{}}""",
            """{"folderBindings":null}""",
            """{"folderBindings":42}""",
            """{"schemaVersion":{},"rootScopes":{}}""",
            """{"schemaVersion":[],"rootScopes":{}}""",
            """{"schemaVersion":null,"rootScopes":{}}""",
            """{"schemaVersion":"2","rootScopes":{}}""",
            """{"schemaVersion":true,"rootScopes":{}}""",
            """{"schemaVersion":2,"rootScopes":[]}""",
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"kind":[],"rootRelativePath":"res","languages":{},"folderBindings":[]}}}""",
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"kind":{},"rootRelativePath":"res","languages":{},"folderBindings":[]}}}""",
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"kind":null,"rootRelativePath":"res","languages":{},"folderBindings":[]}}}""",
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"kind":2,"rootRelativePath":"res","languages":{},"folderBindings":[]}}}""",
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"kind":"ANDROID_RES","rootRelativePath":[],"languages":{},"folderBindings":[]}}}""",
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"kind":"ANDROID_RES","rootRelativePath":{},"languages":{},"folderBindings":[]}}}""",
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"kind":"ANDROID_RES","rootRelativePath":null,"languages":{},"folderBindings":[]}}}""",
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"kind":"ANDROID_RES","rootRelativePath":2,"languages":{},"folderBindings":[]}}}""",
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"kind":"ANDROID_RES","rootRelativePath":"res","languages":[],"folderBindings":[]}}}""",
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"kind":"ANDROID_RES","rootRelativePath":"res","languages":{},"folderBindings":"not-array"}}}""",
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"kind":"ANDROID_RES","rootRelativePath":"res","languages":{},"folderBindings":{}}}}""",
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"kind":"ANDROID_RES","rootRelativePath":"res","languages":{},"folderBindings":null}}}""",
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"kind":"ANDROID_RES","rootRelativePath":"res","languages":{},"folderBindings":42}}}""",
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"kind":"ANDROID_RES","rootRelativePath":"res","languages":{},"folderBindings":[],"future":true}}}""",
            """{"schemaVersion":2,"rootScopes":{},"future":true}""",
        )
        for (raw in settingsSamples) {
            val parent = tempParent(); val res = parent.resolve("res"); Files.createDirectories(res)
            try {
                val file = Path.of(LocalizePipeSettingsStore.settingsFilePath(res.toString()))
                Files.writeString(file, raw, StandardCharsets.UTF_8)
                val load = runCatching { LocalizePipeSettingsStore.loadForRoot(res.toString(), ResourceKind.ANDROID_RES) }
                    .getOrElse { error("settings load threw for $raw: $it") }
                assertTrue("settings raw=$raw must fail load: $load", load is SettingsReadResult.Failure)
                assertEquals("settings raw=$raw code", SettingsFailureCode.INVALID_STRUCTURE, (load as SettingsReadResult.Failure).code)
                val update = runCatching {
                    LocalizePipeSettingsStore.updateRootScope(res.toString(), ResourceKind.ANDROID_RES) { scope ->
                        scope.copy(languages = mapOf("fr" to LanguageSettings(instructions = "Attempt")))
                    }
                }.getOrElse { error("settings update threw for $raw: $it") }
                assertTrue("settings raw=$raw update must fail: $update", update is SettingsWriteResult.Failure)
                assertEquals("settings raw=$raw update code", SettingsFailureCode.INVALID_STRUCTURE, (update as SettingsWriteResult.Failure).code)
                assertEquals("settings raw=$raw must remain byte-identical", raw, Files.readString(file, StandardCharsets.UTF_8))
            } finally { cleanup(parent) }
        }

        val metadataSamples = listOf(
            """{"description_of_file":{}}""",
            """{"description_of_file":123}""",
            """{"de":"not-an-object"}""",
            """{"schemaVersion":{},"rootScopes":{}}""",
            """{"schemaVersion":[],"rootScopes":{}}""",
            """{"schemaVersion":null,"rootScopes":{}}""",
            """{"schemaVersion":"2","rootScopes":{}}""",
            """{"schemaVersion":true,"rootScopes":{}}""",
            """{"schemaVersion":2,"rootScopes":[]}""",
            """{"schemaVersion":2,"rootScopes":"bad"}""",
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":"not-object"}}""",
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"localeHashes":[]}}}""",
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"localeHashes":{"de":"not-object"}}}}""",
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"localeHashes":{"de":{"title":123}}}}}""",
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"localeHashes":{"de":{"title":""}}}}}""",
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"localeHashes":{},"future":true}}}""",
            """{"schemaVersion":2,"rootScopes":{},"future":true}""",
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"localeHashes":{"":{"title":"hash"}}}}}""",
            """{"schemaVersion":2,"rootScopes":{"ANDROID_RES:res":{"localeHashes":{"de":{"":"hash"}}}}}""",
        )
        for (raw in metadataSamples) {
            val parent = tempParent(); val res = parent.resolve("res"); Files.createDirectories(res)
            try {
                val file = Path.of(SourceChangeMetadataStore.metadataFilePath(res.toString()))
                Files.writeString(file, raw, StandardCharsets.UTF_8)
                val parsed = runCatching { SourceChangeMetadataStore.parseForRoot(raw, res.toString(), ResourceKind.ANDROID_RES) }
                    .getOrElse { error("metadata parse threw for $raw: $it") }
                assertTrue("metadata raw=$raw must fail parse: $parsed", parsed is SourceMetadataReadResult.Failure)
                assertEquals("metadata raw=$raw parse code", SettingsFailureCode.INVALID_STRUCTURE, (parsed as SourceMetadataReadResult.Failure).code)
                val load = runCatching { SourceChangeMetadataStore.loadForRoot(res.toString(), ResourceKind.ANDROID_RES) }
                    .getOrElse { error("metadata load threw for $raw: $it") }
                assertTrue("metadata raw=$raw must fail load: $load", load is SourceMetadataReadResult.Failure)
                val update = runCatching {
                    SourceChangeMetadataStore.updateForRoot(res.toString(), ResourceKind.ANDROID_RES) { m ->
                        SourceChangeMetadataStore.upsertHash(m, "fr", "title", "newhash")
                    }
                }.getOrElse { error("metadata update threw for $raw: $it") }
                assertTrue("metadata raw=$raw update must fail: $update", update is SourceMetadataWriteResult.Failure)
                assertEquals("metadata raw=$raw update code", SettingsFailureCode.INVALID_STRUCTURE, (update as SourceMetadataWriteResult.Failure).code)
                assertEquals("metadata raw=$raw must remain byte-identical", raw, Files.readString(file, StandardCharsets.UTF_8))
            } finally { cleanup(parent) }
        }
    }

    @Test fun ambiguousLegacyFlatFilesArePreserved() {
        val parent = tempParent(); val res = parent.resolve("res"); val compose = parent.resolve("composeResources")
        Files.createDirectories(res); Files.createDirectories(compose)
        try {
            val file = Path.of(LocalizePipeSettingsStore.settingsFilePath(res.toString()))
            val legacy = """{"languages":{"cnr":{"translationLocaleTag":"cnr-Latn"}}}"""
            Files.writeString(file, legacy, StandardCharsets.UTF_8)
            val read = LocalizePipeSettingsStore.loadForRoot(res.toString(), ResourceKind.ANDROID_RES)
            assertTrue(read is SettingsReadResult.Failure)
            assertEquals(SettingsFailureCode.AMBIGUOUS_LEGACY_SCOPE, (read as SettingsReadResult.Failure).code)
            val write = LocalizePipeSettingsStore.updateRootScope(res.toString(), ResourceKind.ANDROID_RES) { it }
            assertTrue(write is SettingsWriteResult.Failure)
            assertEquals(legacy, Files.readString(file))
        } finally { cleanup(parent) }
    }

    @Test fun arbitraryValidTagBindingAcceptedAndDuplicateBindingsRejected() {
        val parent = tempParent(); val res = parent.resolve("res"); Files.createDirectories(res)
        try {
            val binding = FolderBinding(1, "b1", "fr-CA", "values-b+fr+CA", "fr-CA", "op")
            val write = LocalizePipeSettingsStore.updateRootScope(res.toString(), ResourceKind.ANDROID_RES) { scope ->
                scope.copy(folderBindings = listOf(binding))
            }
            assertTrue(write is SettingsWriteResult.Ok)
            val read = LocalizePipeSettingsStore.loadForRoot(res.toString(), ResourceKind.ANDROID_RES) as SettingsReadResult.Ok
            assertEquals("fr-CA", read.scope.folderBindings.single().localeTag)

            val d1 = FolderBinding(1, "b1", "sr-Latn-ME", "values-b+sr+Latn+ME", "cnr", "op")
            val d2 = FolderBinding(1, "b2", "sr-Latn-ME", "values-b+sr+Latn+ME", "sr-ME", "op")
            val raw = LocalizePipeSettingsStore.serializeDocument(SettingsDocument(2, mapOf("ANDROID_RES:res" to RootScopeSettings(ResourceKind.ANDROID_RES, "res", emptyMap(), listOf(d1, d2)))))
            val parsed = LocalizePipeSettingsStore.parseDocumentStrict(raw)
            assertTrue(parsed is SettingsParseResult.Failure)
        } finally { cleanup(parent) }
    }

    @Test fun malformedLegacySourceHashesAreStrictlyRejectedWithoutMutation() {
        val malformedSamples = listOf(
            """{"de":{"title":123}}""",
            """{"de":{"title":""}}""",
            """{"de":{"title":["array"]}}""",
            """{"de":{"title":{"nested":"object"}}}""",
            """{"de":{"title":null}}""",
            """{"de":{"":"blank-key"}}""",
            """{"":{"title":"hash"}}""",
            """{"de":"not-an-object"}""",
            """{"schemaVersion":1,"rootScopes":{},"de":{"title":"hash"}}""",
        )
        for (raw in malformedSamples) {
            val parent = tempParent(); val res = parent.resolve("res"); Files.createDirectories(res)
            try {
                val metaFile = Path.of(SourceChangeMetadataStore.metadataFilePath(res.toString()))
                Files.writeString(metaFile, raw, StandardCharsets.UTF_8)
                val parsed = SourceChangeMetadataStore.parseForRoot(raw, res.toString(), ResourceKind.ANDROID_RES)
                assertTrue("raw=$raw should fail strictly", parsed is SourceMetadataReadResult.Failure)
                val update = SourceChangeMetadataStore.updateForRoot(res.toString(), ResourceKind.ANDROID_RES) { m ->
                    SourceChangeMetadataStore.upsertHash(m, "de", "title", "newhash")
                }
                assertTrue("raw=$raw update must fail", update is SourceMetadataWriteResult.Failure)
                assertEquals("raw=$raw must be untouched", raw, Files.readString(metaFile, StandardCharsets.UTF_8))
            } finally { cleanup(parent) }
        }
    }

    @Test fun customMarkerSiblingRootsAreAmbiguousWhileUnrelatedSiblingsAreNot() {
        val parent = tempParent()
        val rootA = parent.resolve("res-a"); val rootB = parent.resolve("res-b")
        Files.createDirectories(rootA.resolve("values")); Files.createDirectories(rootB.resolve("values"))
        Files.writeString(rootA.resolve("values/strings.xml"), "<resources/>")
        Files.writeString(rootB.resolve("values/strings.xml"), "<resources/>")
        try {
            val legacySettings = """{"languages":{"de":{"translationLocaleTag":"de"}}}"""
            val legacyHashes = """{"de":{"title":"0123456789abcdef"}}"""
            val settingsFile = Path.of(LocalizePipeSettingsStore.settingsFilePath(rootA.toString()))
            val hashFile = Path.of(SourceChangeMetadataStore.metadataFilePath(rootA.toString()))
            Files.writeString(settingsFile, legacySettings, StandardCharsets.UTF_8)
            Files.writeString(hashFile, legacyHashes, StandardCharsets.UTF_8)
            val readSettings = LocalizePipeSettingsStore.loadForRoot(rootA.toString(), ResourceKind.ANDROID_RES)
            assertTrue(readSettings is SettingsReadResult.Failure)
            assertEquals(SettingsFailureCode.AMBIGUOUS_LEGACY_SCOPE, (readSettings as SettingsReadResult.Failure).code)
            val writeSettings = LocalizePipeSettingsStore.updateRootScope(rootA.toString(), ResourceKind.ANDROID_RES) { it }
            assertTrue(writeSettings is SettingsWriteResult.Failure)
            assertEquals(SettingsFailureCode.AMBIGUOUS_LEGACY_SCOPE, (writeSettings as SettingsWriteResult.Failure).code)
            assertEquals(legacySettings, Files.readString(settingsFile, StandardCharsets.UTF_8))
            val readHashes = SourceChangeMetadataStore.loadForRoot(rootA.toString(), ResourceKind.ANDROID_RES)
            assertTrue(readHashes is SourceMetadataReadResult.Failure)
            assertEquals(SettingsFailureCode.AMBIGUOUS_LEGACY_SCOPE, (readHashes as SourceMetadataReadResult.Failure).code)
            val writeHashes = SourceChangeMetadataStore.updateForRoot(rootA.toString(), ResourceKind.ANDROID_RES) { it }
            assertTrue(writeHashes is SourceMetadataWriteResult.Failure)
            assertEquals(legacyHashes, Files.readString(hashFile, StandardCharsets.UTF_8))
        } finally { cleanup(parent) }

        val parent2 = tempParent()
        val res = parent2.resolve("res")
        Files.createDirectories(res.resolve("values"))
        Files.createDirectories(parent2.resolve("java/de/example"))
        Files.createDirectories(parent2.resolve("kotlin"))
        Files.createDirectories(parent2.resolve("assets"))
        Files.writeString(res.resolve("values/strings.xml"), "<resources/>")
        try {
            val legacySettings = """{"languages":{"de":{"translationLocaleTag":"de"}}}"""
            val legacyHashes = """{"de":{"title":"0123456789abcdef"}}"""
            val settingsFile = Path.of(LocalizePipeSettingsStore.settingsFilePath(res.toString()))
            val hashFile = Path.of(SourceChangeMetadataStore.metadataFilePath(res.toString()))
            Files.writeString(settingsFile, legacySettings, StandardCharsets.UTF_8)
            Files.writeString(hashFile, legacyHashes, StandardCharsets.UTF_8)
            val settingsRead = LocalizePipeSettingsStore.loadForRoot(res.toString(), ResourceKind.ANDROID_RES)
            assertTrue(settingsRead is SettingsReadResult.Ok)
            assertEquals("de", (settingsRead as SettingsReadResult.Ok).scope.languages.keys.single())
            val metaRead = SourceChangeMetadataStore.loadForRoot(res.toString(), ResourceKind.ANDROID_RES)
            assertTrue(metaRead is SourceMetadataReadResult.Ok)
            assertEquals("0123456789abcdef", SourceChangeMetadataStore.hashFor((metaRead as SourceMetadataReadResult.Ok).metadata, "de", "title"))
            val settingsWrite = LocalizePipeSettingsStore.updateRootScope(res.toString(), ResourceKind.ANDROID_RES) { scope ->
                scope.copy(languages = scope.languages + ("fr" to LanguageSettings(translationLocaleTag = "fr")))
            }
            assertTrue(settingsWrite is SettingsWriteResult.Ok)
            val hashWrite = SourceChangeMetadataStore.updateForRoot(res.toString(), ResourceKind.ANDROID_RES) { m ->
                SourceChangeMetadataStore.upsertHash(m, "fr", "title", "fedcba9876543210")
            }
            assertTrue(hashWrite is SourceMetadataWriteResult.Ok)
        } finally { cleanup(parent2) }
    }
}
