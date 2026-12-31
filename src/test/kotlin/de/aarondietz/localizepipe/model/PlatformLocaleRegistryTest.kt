package de.aarondietz.localizepipe.model

import de.aarondietz.localizepipe.scan.LanguageSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettings
import org.junit.Assert.*
import org.junit.Test
import java.nio.file.Files

class PlatformLocaleRegistryTest {
    private val android = ResourceKind.ANDROID_RES
    private val compose = ResourceKind.COMPOSE_RESOURCES
    private val androidProfile = PlatformLocaleRegistry.ANDROID_DEFAULT_PROFILE
    private val composeProfile = PlatformLocaleRegistry.COMPOSE_DEFAULT_PROFILE

    private fun qualifier(tag: String, kind: ResourceKind = android, profile: String = androidProfile): String? =
        PlatformLocaleRegistry.canonicalCandidate(tag, kind, profile)?.qualifier

    @Test fun canonicalPlatformFolders() {
        assertEquals("values-b+sr+Latn+ME", qualifier("cnr"))
        assertEquals("values-b+sr+Latn+ME", qualifier("cnr-Latn"))
        assertEquals("values-b+sr+Latn+ME", qualifier("sr-ME"))
        assertEquals("values-b+sr+Cyrl+ME", qualifier("cnr-Cyrl"))
        assertEquals("values-b+ckb", qualifier("ckb"))
        assertEquals("values-b+ndc+ZW", qualifier("ndc-ZW"))
        assertEquals("values-iw", qualifier("he"))
        assertEquals("values-in", qualifier("id"))
        assertEquals("values-ji", qualifier("yi"))
        assertEquals("values-zh-rCN", qualifier("zh-CN"))
        assertEquals("values-zh-rTW", qualifier("zh-TW"))
        assertEquals("values-b+zh+Hans", qualifier("zh-Hans"))
        assertEquals("values-b+zh+Hant", qualifier("zh-Hant"))
        assertEquals("values-ro-rMD", qualifier("mo"))
        assertEquals("values-b+bih", qualifier("bh"))
    }

    @Test fun kindAndComposeProfilesDiffer() {
        assertEquals("values-b+cnr+Latn", qualifier("cnr", compose, composeProfile))
        assertEquals("values-b+cnr+Cyrl", qualifier("cnr-Cyrl", compose, composeProfile))
        assertEquals("values-he", qualifier("he", compose, composeProfile))
        assertEquals("values-id", qualifier("id", compose, composeProfile))
        assertEquals("values-b+en+GB", qualifier("en-GB", compose, composeProfile))
        val old = PlatformLocaleRegistry.canonicalCandidate("cnr-Latn", compose, "COMPOSE_1_9")
        assertNotNull(old)
        assertEquals("RUNTIME_UNVERIFIED", old!!.runtimeStatus)
    }

    @Test fun composeProfileResolutionIgnoresKotlinComposePluginAndDependencyCoordinates() {
        val withKotlinCompose = """
            id("org.jetbrains.kotlin.plugin.compose") version "2.0.21"
            id("org.jetbrains.compose") version "1.10.0"
        """.trimIndent()
        assertEquals("COMPOSE_1_10", ProjectLocaleProfiles.resolveCompose(withKotlinCompose))
        assertEquals(
            "COMPOSE_1_9",
            ProjectLocaleProfiles.resolveCompose("id(\"org.jetbrains.kotlin.plugin.compose\") version \"2.0.21\"\nid(\"org.jetbrains.compose\") version \"1.9.0\""),
        )
        val catalogAndDirect = """
            [versions]
            composeMultiplatform = "1.10.0"
            kotlin = "2.0.21"
            [plugins]
            compose = { id = "org.jetbrains.compose", version.ref = "composeMultiplatform" }
            kotlin-compose = { id = "org.jetbrains.kotlin.plugin.compose", version.ref = "kotlin" }
            [libraries]
            compose-ui = { module = "org.jetbrains.compose.ui:ui", version = "1.6.0" }
        """.trimIndent() + "\n" +
            "id(\"org.jetbrains.kotlin.plugin.compose\") version \"2.0.21\"\n" +
            "alias(libs.plugins.compose)\nalias(libs.plugins.kotlin.compose)"
        assertEquals("COMPOSE_1_10", ProjectLocaleProfiles.resolveCompose(catalogAndDirect))
        val dependencyCatalogOnly = """
            [versions]
            kotlin = "2.0.21"
            [libraries]
            compose-ui = { module = "org.jetbrains.compose.ui:ui", version = "1.10.0" }
        """.trimIndent() + "\nid(\"org.jetbrains.compose\") version \"1.9.0\""
        assertEquals("COMPOSE_1_9", ProjectLocaleProfiles.resolveCompose(dependencyCatalogOnly))
    }

    @Test fun unknownProfileRefusalReportsUnknownProfileEvenWithoutCandidate() {
        val refusal = PlatformLocaleRegistry.addRefusal(null, null)
        assertEquals(LocaleIssueCode.UNKNOWN_PROFILE, refusal?.code)
        assertEquals(LocaleIssueCode.UNKNOWN_PROFILE, PlatformLocaleRegistry.addRefusal(null, "UNKNOWN_PROFILE")?.code)
    }

    @Test fun profileResolutionFailsClosedForUnsupportedVersions() {
        assertEquals("ANDROID_API_21", ProjectLocaleProfiles.resolveAndroid("android { defaultConfig { minSdk = 21 } }"))
        assertEquals("ANDROID_API_21", ProjectLocaleProfiles.resolveAndroid("minSdk = 35"))
        assertEquals("ANDROID_API_36", ProjectLocaleProfiles.resolveAndroid("minSdk = 36"))
        assertNull(ProjectLocaleProfiles.resolveAndroid("minSdk = 19"))
        assertNull(ProjectLocaleProfiles.resolveAndroid("minSdk = 37"))
        assertNull(ProjectLocaleProfiles.resolveAndroid(""))
        assertNull(ProjectLocaleProfiles.resolveAndroid("// minSdk = 21\n"))
        assertNull(ProjectLocaleProfiles.resolveAndroid("/* minSdk = 21 */"))
        assertNull(ProjectLocaleProfiles.resolveAndroid("minSdk = notANumber"))
        assertNull(ProjectLocaleProfiles.resolveAndroid("minSdk = 21\nminSdk = 36"))
        assertNull("minSdk inside a string literal is not a declaration", ProjectLocaleProfiles.resolveAndroid("val note = \"minSdk = 21\""))
        assertNull("minSdk inside triple-quoted string is not a declaration", ProjectLocaleProfiles.resolveAndroid("val note = \"\"\"minSdk = 21\"\"\""))
        assertEquals("ANDROID_API_21", ProjectLocaleProfiles.resolveAndroid("android { defaultConfig { minSdk = \"21\" } }"))
        assertNull("unreferenced [versions] minSdk must not be guessed", ProjectLocaleProfiles.resolveAndroid("[versions]\nminSdk = \"24\""))
        assertEquals("COMPOSE_1_9", ProjectLocaleProfiles.resolveCompose("org.jetbrains.compose version \"1.9.0\""))
        assertEquals("COMPOSE_1_10", ProjectLocaleProfiles.resolveCompose("org.jetbrains.compose = \"1.10.1\""))
        assertNull(ProjectLocaleProfiles.resolveCompose("org.jetbrains.compose version \"1.8.2\""))
        assertNull(ProjectLocaleProfiles.resolveCompose("// org.jetbrains.compose version \"1.10.1\""))
        assertNull(ProjectLocaleProfiles.resolveCompose("id(\"org.jetbrains.compose\") version libs.versions.missing"))
        val catalog = """
            [versions]
            compose = "1.10.1"
            [plugins]
            compose = { id = "org.jetbrains.compose", version.ref = "compose" }
            // build:
            plugins { alias(libs.plugins.compose) }
        """.trimIndent()
        assertEquals("COMPOSE_1_10", ProjectLocaleProfiles.resolveCompose(catalog))
        // Arbitrary version-catalog references and unattached [versions] names are not evidence.
        val directRef = "[versions]\ncompose = \"1.9.3\"\nval v = libs.versions.compose.get()"
        assertNull("unrelated libs.versions reference must not guess Compose", ProjectLocaleProfiles.resolveCompose(directRef))
        assertNull("unattached composeMultiplatform version must not guess Compose", ProjectLocaleProfiles.resolveCompose("[versions]\ncomposeMultiplatform = \"1.10.0\""))
        assertNull("unrelated ktor alias must not guess Compose", ProjectLocaleProfiles.resolveCompose("[versions]\nktor = \"1.10.0\"\nval v = libs.versions.ktor.get()"))
        assertNull("unrelated coroutines alias must not guess Compose", ProjectLocaleProfiles.resolveCompose("[versions]\ncoroutines = \"1.9.0\"\nval c = libs.versions.coroutines.get()"))
        val directCatalogRef = """
            [versions]
            compose = "1.9.3"
            [plugins]
            compose = { id = "org.jetbrains.compose", version.ref = "compose" }
            plugins { alias(libs.plugins.compose) }
        """.trimIndent()
        assertEquals("COMPOSE_1_9", ProjectLocaleProfiles.resolveCompose(directCatalogRef))
        assertEquals("COMPOSE_1_9", ProjectLocaleProfiles.resolveCompose("[versions]\ncompose = \"1.9.3\"\nid(\"org.jetbrains.compose\") version libs.versions.compose.get()"))
        val composedWithUnrelated = """
            [versions]
            compose = "1.10.0"
            kotlin = "2.1.0"
            junit = "1.9.2"
            [plugins]
            compose = { id = "org.jetbrains.compose", version.ref = "compose" }
            plugins { alias(libs.plugins.compose) }
            val k = libs.versions.kotlin.get()
            val j = libs.versions.junit.get()
        """.trimIndent()
        assertEquals("COMPOSE_1_10", ProjectLocaleProfiles.resolveCompose(composedWithUnrelated))
        val dottedAccessor = """
            [versions]
            composeMultiplatform = "1.10.0"
            [plugins]
            compose-multiplatform = { id = "org.jetbrains.compose", version.ref = "composeMultiplatform" }
            plugins { alias(libs.plugins.compose.multiplatform) }
        """.trimIndent()
        assertEquals("COMPOSE_1_10", ProjectLocaleProfiles.resolveCompose(dottedAccessor))
        val conflicting = """
            [versions]
            compose = "1.9.3"
            [plugins]
            compose = { id = "org.jetbrains.compose", version.ref = "compose" }
            plugins { alias(libs.plugins.compose) }
            id("org.jetbrains.compose") version "1.10.0"
        """.trimIndent()
        assertNull(ProjectLocaleProfiles.resolveCompose(conflicting))
        val temp = Files.createTempDirectory("localizepipe-profile-")
        try {
            Files.writeString(temp.resolve("build.gradle.kts"), "android { defaultConfig { minSdk = 21 } }\n")
            assertEquals("ANDROID_API_21", ProjectLocaleProfiles.forBasePath(temp.toString(), android))
            Files.createDirectories(temp.resolve("gradle"))
            Files.writeString(
                temp.resolve("gradle/libs.versions.toml"),
                "[versions]\nminSdk = \"24\"\ncompose = \"1.10.0\"\n" +
                    "[plugins]\ncompose = { id = \"org.jetbrains.compose\", version.ref = \"compose\" }\n",
            )
            Files.writeString(temp.resolve("build.gradle.kts"), "// no sdk declaration\n")
            assertNull("unreferenced catalog minSdk must not resolve Android", ProjectLocaleProfiles.forBasePath(temp.toString(), android))
            assertNull("unreferenced catalog Compose plugin must not resolve Compose", ProjectLocaleProfiles.forBasePath(temp.toString(), compose))
            Files.writeString(temp.resolve("build.gradle.kts"), "plugins { alias(libs.plugins.compose) }\n")
            assertEquals("COMPOSE_1_10", ProjectLocaleProfiles.forBasePath(temp.toString(), compose))
            assertNull("catalog minSdk still must not resolve Android", ProjectLocaleProfiles.forBasePath(temp.toString(), android))
            Files.writeString(temp.resolve("build.gradle.kts"), "plugins { alias(libs.plugins.compose) }\nandroid { defaultConfig { minSdk = 24 } }\n")
            assertEquals("ANDROID_API_21", ProjectLocaleProfiles.forBasePath(temp.toString(), android))
            assertEquals("COMPOSE_1_10", ProjectLocaleProfiles.forBasePath(temp.toString(), compose))
            // Explicit direct Compose literal declaration in a script still resolves; catalog entry alone does not.
            assertNull(ProjectLocaleProfiles.resolveCompose("[plugins]\ncompose = { id = \"org.jetbrains.compose\", version = \"1.10.0\" }"))
            assertEquals("COMPOSE_1_10", ProjectLocaleProfiles.resolveCompose("id(\"org.jetbrains.compose\") version \"1.10.0\""))
            // Duplicate conflicting catalog alias fails closed.
            assertNull(
                ProjectLocaleProfiles.resolveCompose(
                    "[versions]\ncompose = \"1.10.0\"\ncompose = \"1.9.0\"\n" +
                        "[plugins]\ncompose = { id = \"org.jetbrains.compose\", version.ref = \"compose\" }\n" +
                        "plugins { alias(libs.plugins.compose) }",
                ),
            )
        } finally {
            Files.walk(temp).use { st -> st.sorted(Comparator.reverseOrder()).forEach { Files.deleteIfExists(it) } }
        }
    }

    @Test fun detectorSearchContract() {
        val cnr = PlatformLocaleRegistry.searchCatalog("cnr", android, androidProfile)
        assertTrue(cnr.isNotEmpty())
        assertEquals("cnr-Latn", cnr.first().defaultInternalTag)
        assertTrue("Cyrillic may also be listed", cnr.any { it.defaultInternalTag == "cnr-Cyrl" })
        assertEquals("cnr-Latn", PlatformLocaleRegistry.searchCatalog("cnr_Latn", android, androidProfile).first().defaultInternalTag)
        assertEquals("cnr-Latn", PlatformLocaleRegistry.searchCatalog("Montenegrin", android, androidProfile).first().defaultInternalTag)
        assertEquals("cnr-Latn", PlatformLocaleRegistry.searchCatalog("Montenegrin (Latin)", android, androidProfile).first().defaultInternalTag)
        assertEquals("cnr-Latn", PlatformLocaleRegistry.searchCatalog("sr-Latn-ME", android, androidProfile).first().defaultInternalTag)
        assertEquals("cnr-Latn", PlatformLocaleRegistry.searchCatalog("sr_Latn_ME", android, androidProfile).first().defaultInternalTag)
        assertEquals("cnr-Latn", PlatformLocaleRegistry.searchCatalog("values-b+sr+Latn+ME", android, androidProfile).first().defaultInternalTag)
        val cyr = PlatformLocaleRegistry.searchCatalog("cnr-Cyrl", android, androidProfile)
        assertEquals("cnr-Cyrl", cyr.first().defaultInternalTag)
        assertEquals("cnr-Cyrl", PlatformLocaleRegistry.searchCatalog("sr-Cyrl-ME", android, androidProfile).first().defaultInternalTag)
    }

    @Test fun chineseSearchIsTableDriven() {
        assertEquals("zh", PlatformLocaleRegistry.searchCatalog("zh", android, androidProfile).first().defaultInternalTag)
        val zh = PlatformLocaleRegistry.searchCatalog("zh", android, androidProfile).map { it.defaultInternalTag }
        assertTrue("zh search may list both scripts, never silently substitute one", zh.contains("zh-Hans") || zh.contains("zh-Hant"))
        assertEquals("zh-CN", PlatformLocaleRegistry.searchCatalog("zh-CN", android, androidProfile).first().defaultInternalTag)
        assertEquals("zh-TW", PlatformLocaleRegistry.searchCatalog("zh-TW", android, androidProfile).first().defaultInternalTag)
        assertEquals("zh-Hans", PlatformLocaleRegistry.searchCatalog("zh-Hans", android, androidProfile).first().defaultInternalTag)
        assertEquals("zh-Hant", PlatformLocaleRegistry.searchCatalog("zh-Hant", android, androidProfile).first().defaultInternalTag)
    }

    @Test fun arbitraryClassifierAndUnsupportedConstructs() {
        val dest = PlatformLocaleRegistry.classifyArbitraryTag("aa-ET", android, androidProfile)
        assertNotNull(dest)
        assertTrue(dest!!.qualifier.startsWith("values-"))
        assertEquals("UNVERIFIED", dest.playStatus)
        assertNull(PlatformLocaleRegistry.classifyArbitraryTag("xx-YY", android, androidProfile))
        assertNull(PlatformLocaleRegistry.classifyArbitraryTag("x-private", android, androidProfile))
        assertNull(PlatformLocaleRegistry.classifyArbitraryTag("en-US-u-ca-gregory", android, androidProfile))
    }

    @Test fun dynamicComposeCandidatesRemainRuntimeUnverified() {
        for (profile in listOf("COMPOSE_1_9", "COMPOSE_1_10")) {
            val classified = PlatformLocaleRegistry.classifyArbitraryTag("aa-ET", compose, profile)
            assertNotNull("dynamic Compose classifier must produce a candidate for $profile", classified)
            assertEquals("RUNTIME_UNVERIFIED", classified!!.runtimeStatus)
            assertFalse(PlatformLocaleRegistry.acceptedRelease(classified, profile))
            assertEquals(LocaleIssueCode.RUNTIME_UNVERIFIED, PlatformLocaleRegistry.addRefusal(classified, profile)?.code)

            val resolved = PlatformLocaleRegistry.resolveFolder("values-b+aa+ET", compose, profile, "res", LocalizePipeSettings())
            assertEquals("values-b+aa+ET", resolved.candidate?.qualifier)
            assertEquals("RUNTIME_UNVERIFIED", resolved.candidate?.runtimeStatus)
            assertFalse(resolved.acceptedRelease)
            assertTrue(resolved.issues.any { it.code == LocaleIssueCode.RUNTIME_UNVERIFIED && it.severity == LocaleIssueSeverity.BLOCKING })
            assertEquals(LocaleIssueCode.RUNTIME_UNVERIFIED, PlatformLocaleRegistry.addRefusal(resolved.candidate, profile)?.code)
        }
    }

    @Test fun malformedSeparatorsAreNeverNormalizedIntoValidIdentity() {
        for (bad in listOf("en--US", "-en-US", "en-US-", "en__US")) {
            assertNull("normalizeTag must reject '$bad'", PlatformLocaleRegistry.normalizeTag(bad))
            assertNull("classifier must reject '$bad'", PlatformLocaleRegistry.classifyArbitraryTag(bad, android, androidProfile))
        }
        for ((kind, profile) in listOf(android to androidProfile, compose to composeProfile)) {
            for (folder in listOf("values-b+en++US", "values-b++en+US", "values-b+en+US+", "values-en--US", "values-en-US-")) {
                val resolved = PlatformLocaleRegistry.resolveFolder(folder, kind, profile, "res", LocalizePipeSettings())
                assertFalse("$folder must not be syntax-valid", resolved.syntaxValid)
                assertFalse(resolved.acceptedRelease)
                assertNull("$folder must not normalize to a valid locale candidate", resolved.candidate)
                assertTrue(
                    "$folder must carry a blocking issue: ${resolved.issues}",
                    resolved.issues.any { it.severity == LocaleIssueSeverity.BLOCKING && it.code in setOf(LocaleIssueCode.SYNTAX_INVALID, LocaleIssueCode.UNKNOWN_TAG) },
                )
            }
        }
    }



    @Test fun uppercaseLegacyLanguageSpellingsAreRejectedNotCaseFolded() {
        val malformed = listOf("values-EN", "values-EN-rGB", "values-En-rUS")
        for (folder in malformed) {
            for ((kind, profile) in listOf(android to androidProfile, compose to composeProfile)) {
                val res = PlatformLocaleRegistry.resolveFolder(folder, kind, profile, "res", LocalizePipeSettings())
                assertFalse("$folder/$profile must be syntax-invalid", res.syntaxValid)
                assertFalse("$folder/$profile must not be accepted", res.acceptedRelease)
                assertNull("$folder/$profile must have no candidate", res.candidate)
                assertNull("$folder/$profile must not expose identity", res.resolvedInternalTag)
                assertNull("$folder/$profile must not expose parsed identity", res.parsedBcp47Tag)
                assertTrue(
                    "$folder/$profile must emit blocking SYNTAX_INVALID: ${res.issues}",
                    res.issues.any { it.code == LocaleIssueCode.SYNTAX_INVALID && it.severity == LocaleIssueSeverity.BLOCKING },
                )
            }
        }
        for ((kind, profile) in listOf(android to androidProfile, compose to composeProfile)) {
            val valid = PlatformLocaleRegistry.resolveFolder("values-en", kind, profile, "res", LocalizePipeSettings())
            assertTrue("values-en must stay valid", valid.syntaxValid)
            assertEquals("en", valid.resolvedInternalTag)
        }
    }

    @Test fun rawRSubtagsInsideBPlusAreRejectedByPositionalGrammar() {
        val malformed = listOf("values-b+en+rUS", "values-b+de+rCH", "values-b+en+Latn+rUS")
        for (folder in malformed) {
            for ((kind, profile) in listOf(android to androidProfile, compose to composeProfile)) {
                val res = PlatformLocaleRegistry.resolveFolder(folder, kind, profile, "res", LocalizePipeSettings())
                assertFalse("$folder/$profile must be syntax-invalid", res.syntaxValid)
                assertFalse("$folder/$profile must not be accepted", res.acceptedRelease)
                assertNull("$folder/$profile must have no candidate", res.candidate)
                assertNull("$folder/$profile must not expose identity", res.resolvedInternalTag)
                assertTrue(
                    "$folder/$profile must emit blocking SYNTAX_INVALID: ${res.issues}",
                    res.issues.any { it.code == LocaleIssueCode.SYNTAX_INVALID && it.severity == LocaleIssueSeverity.BLOCKING },
                )
                assertFalse(
                    "$folder/$profile must not match a binding identity",
                    PlatformLocaleRegistry.bindingIdentityMatchesQualifier("en-US", folder, kind, profile) ||
                        PlatformLocaleRegistry.bindingIdentityMatchesQualifier("de-CH", folder, kind, profile) ||
                        PlatformLocaleRegistry.bindingIdentityMatchesQualifier("en-Latn-US", folder, kind, profile),
                )
            }
        }
        assertTrue(PlatformLocaleRegistry.validateBindingTag("en-US", android, androidProfile))
        assertFalse(PlatformLocaleRegistry.validateBindingTag("en-rUS", android, androidProfile))
        assertFalse(PlatformLocaleRegistry.validateBindingTag("de-rCH", android, androidProfile))
    }

    @Test fun malformedBSegmentsAndLowercaseLegacyRegionAreRejected() {
        val malformedB = listOf("values-b+en-rUS", "values-b+zh-Hant", "values-b+en_US")
        for (folder in malformedB) {
            for ((kind, profile) in listOf(android to androidProfile, compose to composeProfile)) {
                val res = PlatformLocaleRegistry.resolveFolder(folder, kind, profile, "res", LocalizePipeSettings())
                assertFalse("$folder/$profile must not be syntax-valid", res.syntaxValid)
                assertFalse(res.acceptedRelease)
                assertTrue("$folder/$profile must emit SYNTAX_INVALID: ${res.issues}",
                    res.issues.any { it.code == LocaleIssueCode.SYNTAX_INVALID && it.severity == LocaleIssueSeverity.BLOCKING })
            }
        }
        for ((kind, profile) in listOf(android to androidProfile, compose to composeProfile)) {
            val lower = PlatformLocaleRegistry.resolveFolder("values-en-rgb", kind, profile, "res", LocalizePipeSettings())
            assertFalse("lowercase rRR must be invalid for $profile", lower.syntaxValid)
            assertFalse(lower.acceptedRelease)
            assertTrue("lowercase rRR must emit SYNTAX_INVALID: ${lower.issues}",
                lower.issues.any { it.code == LocaleIssueCode.SYNTAX_INVALID && it.severity == LocaleIssueSeverity.BLOCKING })
            assertEquals("lowercase legacy spelling must not collapse to en-GB", "en-rgb", lower.parsedBcp47Tag)
        }
    }

    @Test fun composeLiteralPluginDeclarationFormsAreResolved() {
        val forms = listOf(
            "id(\"org.jetbrains.compose\") version \"1.10.0\" apply false",
            "id(\"org.jetbrains.compose\") version \"1.10.0\" apply(false)",
            "id(\"org.jetbrains.compose\").version(\"1.10.0\")",
            "id(\"org.jetbrains.compose\") version(\"1.10.0\")",
            "id(\"org.jetbrains.compose\") version \"1.10.0\"",
            "id(\"org.jetbrains.compose\") version \"1.9.0\" apply false",
        )
        for (form in forms) {
            val expected = if (form.contains("1.9.0")) "COMPOSE_1_9" else "COMPOSE_1_10"
            assertEquals("form '$form'", expected, ProjectLocaleProfiles.resolveCompose(form))
        }
        assertNull(ProjectLocaleProfiles.resolveCompose("id(\"org.jetbrains.compose\") version \"1.10.0-beta\" apply false"))
        assertNull(ProjectLocaleProfiles.resolveCompose("id(\"org.jetbrains.compose\").version(\"1.10\" + suffix)"))
    }

    @Test fun malformedProfileMetadataIsRejectedNotGuessed() {
        for (bad in listOf(
            "minSdk = 21.5",
            "minSdk = 21foo",
            "minSdk = 21-22",
            "minSdk = 30 + 10",
            "minSdk = 21.0",
        )) {
            assertNull("Android metadata '$bad' must be unparseable", ProjectLocaleProfiles.resolveAndroid(bad))
        }
        for (bad in listOf(
            "org.jetbrains.compose version \"1.10-beta\"",
            "id(\"org.jetbrains.compose\") version \"1.10.0-beta\"",
            "org.jetbrains.compose = \"1.9.0-rc1\"",
            "composeMultiplatform = \"1.10.0-beta\"",
            "org.jetbrains.compose = \"1.10\" + suffix",
        )) {
            assertNull("Compose metadata '$bad' must be unparseable", ProjectLocaleProfiles.resolveCompose(bad))
        }
    }

    @Test fun resolverRequiresBindingForCanonicalWhenRowsExistAndPreservesKey() {
        val settingsWithRow = LocalizePipeSettings(
            languages = mapOf("cnr" to LanguageSettings(instructions = "Keep me")),
            folderBindings = emptyList(),
        )
        val unbound = PlatformLocaleRegistry.resolveFolder("values-b+sr+Latn+ME", android, androidProfile, "res", settingsWithRow)
        assertNull("unbound canonical folder must not guess a key", unbound.resolvedInternalTag)
        assertTrue(unbound.issues.any { it.code == LocaleIssueCode.UNBOUND_FOLDER })

        val binding = FolderBinding(
            id = PlatformLocaleRegistry.bindingId("ANDROID_RES:res", "sr-Latn-ME", "values-b+sr+Latn+ME"),
            platformTag = "sr-Latn-ME",
            qualifier = "values-b+sr+Latn+ME",
            localeTag = "cnr",
        )
        val bound = PlatformLocaleRegistry.resolveFolder(
            "values-b+sr+Latn+ME", android, androidProfile, "res",
            settingsWithRow.copy(folderBindings = listOf(binding)),
        )
        assertEquals("cnr", bound.resolvedInternalTag)
        assertTrue(bound.issues.none { it.code == LocaleIssueCode.UNBOUND_FOLDER })
        assertTrue(bound.acceptedRelease)
    }

    @Test fun legacyFolderIsWarnedButKeepsExistingIdentity() {
        val settings = LocalizePipeSettings(languages = mapOf("cnr" to LanguageSettings()))
        val res = PlatformLocaleRegistry.resolveFolder("values-cnr", android, androidProfile, "res", settings)
        assertEquals("cnr", res.resolvedInternalTag)
        assertTrue(res.issues.any { it.code == LocaleIssueCode.LEGACY_NEEDS_MIGRATION && it.severity == de.aarondietz.localizepipe.model.LocaleIssueSeverity.WARNING })
        assertTrue("approved legacy mapping must not also carry SYNTAX_INVALID: ${res.issues}", res.issues.none { it.code == LocaleIssueCode.SYNTAX_INVALID })
        assertTrue(res.approvedLegacyMapping)
        assertFalse(res.acceptedRelease)
    }

    @Test fun addPreflightRefusesDuplicatePlatformEquivalents() {
        val refusal = PlatformLocaleRegistry.addLanguageConflict(
            "cnr-Latn", android, androidProfile, listOf("cnr"), LocalizePipeSettings(),
        )
        assertNotNull(refusal)
        assertEquals(LocaleIssueCode.CONFLICT, refusal!!.code)
        assertNull(PlatformLocaleRegistry.addLanguageConflict("de", android, androidProfile, listOf("fr")))
    }

    @Test fun everyDatasetTagHasCanonicalCandidateForBothKinds() {
        val tags = LanguageRoutingGeneratedProxy.tags
        for (tag in tags) {
            assertNotNull("Android canonical missing for $tag", PlatformLocaleRegistry.canonicalCandidate(tag, android, androidProfile))
            assertNotNull("Compose canonical missing for $tag", PlatformLocaleRegistry.canonicalCandidate(tag, compose, composeProfile))
        }
    }

    @Test fun everyRegistryTagHasExplicitFailClosedClassification() {
        val tagRows = PlatformLocaleGenerated.tags
        assertTrue(tagRows.isNotEmpty())
        for (tag in tagRows) {
            val candidates = PlatformLocaleGenerated.candidates.filter { it.internalTag == tag.internalTag }
            assertTrue("${tag.internalTag} has no explicit candidate classification", candidates.isNotEmpty())
            if (!tag.ianaValid) {
                assertTrue("${tag.internalTag} IANA-invalid cannot be canonical/accepted",
                    candidates.none { it.policy == PlatformLocalePolicyClass.CANONICAL || it.policy == PlatformLocalePolicyClass.ACCEPTED_ALTERNATE })
            }
            val variants = Regex("""-(?:[0-9]{4}|[A-Za-z0-9]{5,8})""").containsMatchIn(tag.internalTag)
            if (variants) {
                assertTrue("$tag variant construct must fail closed",
                    candidates.none { it.policy == PlatformLocalePolicyClass.CANONICAL || it.policy == PlatformLocalePolicyClass.ACCEPTED_ALTERNATE })
            }
        }
    }

    @Test fun czrAndUnrepresentableVariantsAreFailClosedAndNeverCollapsed() {
        val czr = PlatformLocaleGenerated.tags.single { it.internalTag == "czr" }
        assertFalse(czr.ianaValid)
        assertTrue(PlatformLocaleGenerated.candidates.filter { it.internalTag == "czr" }.all { it.policy == PlatformLocalePolicyClass.UNSUPPORTED })
        assertNull(qualifier("czr"))
        assertNull(PlatformLocaleRegistry.classifyArbitraryTag("czr", android, androidProfile))
        val czrResolution = PlatformLocaleRegistry.resolveFolder(
            "values-b+czr", android, androidProfile, "res", LocalizePipeSettings(languages = mapOf("czr" to LanguageSettings())),
        )
        assertFalse(czrResolution.acceptedRelease)
        assertNull(czrResolution.canonicalQualifier)
        assertTrue(czrResolution.issues.any { it.code == LocaleIssueCode.SYNTAX_INVALID })
        // Existing unsupported folder is not rewritten to another tag.
        assertEquals("values-b+czr", czrResolution.folderName)

        val variant = PlatformLocaleGenerated.tags.single { it.internalTag == "de-CH-1996" }
        assertTrue(variant.ianaValid)
        val variantCandidates = PlatformLocaleGenerated.candidates.filter { it.internalTag == "de-CH-1996" }
        assertTrue(variantCandidates.all { it.policy == PlatformLocalePolicyClass.UNSUPPORTED })
        assertTrue(variantCandidates.none { it.qualifier == "values-de-rCH" })
        assertNull(qualifier("de-CH-1996"))
        assertNull(PlatformLocaleRegistry.classifyArbitraryTag("de-CH-1996", android, androidProfile))
        assertNull(PlatformLocaleRegistry.classifyArbitraryTag("aa-ET-1996", android, androidProfile))
        assertNull(PlatformLocaleRegistry.classifyArbitraryTag("aa-ET-zzzz", android, androidProfile))
        val variantResolution = PlatformLocaleRegistry.resolveFolder(
            "values-de-rCH-1996", android, androidProfile, "res", LocalizePipeSettings(languages = mapOf("de-CH-1996" to LanguageSettings())),
        )
        assertFalse(variantResolution.acceptedRelease)
        assertNull(variantResolution.canonicalQualifier)
        assertTrue(variantResolution.issues.any { it.code == LocaleIssueCode.SYNTAX_INVALID })
    }

    @Test fun extensionTagDoesNotShadowSupportedIdentity() {
        val tag = PlatformLocaleGenerated.tags.single { it.internalTag == "en-US-u-ca-gregory" }
        assertTrue(tag.ianaValid)
        val candidates = PlatformLocaleGenerated.candidates.filter { it.internalTag == "en-US-u-ca-gregory" }
        assertTrue(candidates.isNotEmpty())
        assertTrue(candidates.all { it.policy == PlatformLocalePolicyClass.UNSUPPORTED && it.qualifier.startsWith("unsupported:") })
        assertTrue(candidates.none { it.qualifier == "values-en-rUS" })
        assertNull(PlatformLocaleRegistry.classifyArbitraryTag("en-US-u-ca-gregory", android, androidProfile))
        val resolved = PlatformLocaleRegistry.resolveFolder("values-en-rUS", android, androidProfile, "res", LocalizePipeSettings())
        assertNotNull(resolved.candidate)
        assertEquals("en-US", resolved.candidate!!.internalTag)
        assertEquals("values-en-rUS", resolved.candidate!!.qualifier)
        assertFalse(resolved.acceptedRelease)
        assertTrue(resolved.issues.any { it.code == LocaleIssueCode.PLAY_UNVERIFIED })
    }

    @Test fun exactFolderSpellingNeverInheritsCanonicalEvidence() {
        val canonical = PlatformLocaleRegistry.resolveFolder("values-en-rGB", android, androidProfile, "res", LocalizePipeSettings())
        assertTrue(canonical.acceptedRelease)
        assertEquals("values-en-rGB", canonical.candidate?.qualifier)
        val malformed = PlatformLocaleRegistry.resolveFolder("values-en-GB", android, androidProfile, "res", LocalizePipeSettings())
        assertFalse(malformed.syntaxValid)
        assertFalse(malformed.acceptedRelease)
        assertEquals("values-en-GB", malformed.candidate?.qualifier)
        assertTrue(malformed.issues.any { it.code == LocaleIssueCode.SYNTAX_INVALID })

        val androidAlternate = PlatformLocaleRegistry.resolveFolder("values-b+en+GB", android, androidProfile, "res", LocalizePipeSettings())
        assertTrue(androidAlternate.syntaxValid)
        assertEquals("values-b+en+GB", androidAlternate.candidate?.qualifier)
        assertEquals("en-GB", androidAlternate.candidate?.internalTag)
        assertEquals(PlatformLocalePolicyClass.ACCEPTED_ALTERNATE, androidAlternate.candidate?.policy)
        assertEquals("UNVERIFIED", androidAlternate.candidate?.playStatus)
        assertEquals("values-en-rGB", androidAlternate.canonicalQualifier)
        assertFalse(androidAlternate.acceptedRelease)
        assertTrue(androidAlternate.issues.any { it.code == LocaleIssueCode.PLAY_UNVERIFIED })

        val composeCanonical = PlatformLocaleRegistry.resolveFolder("values-b+en+GB", compose, composeProfile, "res", LocalizePipeSettings())
        assertTrue(composeCanonical.acceptedRelease)
        assertEquals("values-b+en+GB", composeCanonical.candidate?.qualifier)
        assertTrue(composeCanonical.issues.isEmpty())

        val acceptedAlternate = PlatformLocaleRegistry.resolveFolder("values-cnr", compose, composeProfile, "res", LocalizePipeSettings())
        assertTrue(acceptedAlternate.acceptedRelease)
        assertEquals("values-cnr", acceptedAlternate.candidate?.qualifier)
        assertTrue(acceptedAlternate.issues.isEmpty())
    }

    @Test fun bindingIdentityMustBelongToFolderGroupOrExactArbitraryMapping() {
        val crossGroup = LocalizePipeSettings(
            languages = mapOf("fr" to LanguageSettings()),
            folderBindings = listOf(FolderBinding(1, "bad", "de", "values-fr", "de", "op")),
        )
        val rejected = PlatformLocaleRegistry.resolveFolder("values-fr", android, androidProfile, "res", crossGroup)
        assertNull(rejected.resolvedInternalTag)
        assertTrue(rejected.issues.any { it.code == LocaleIssueCode.BINDING_INVALID })
        assertFalse(rejected.acceptedRelease)

        for ((alias, platformTag) in listOf("cnr" to "sr-Latn-ME", "cnr-Latn" to "sr-Latn-ME", "sr-ME" to "sr-Latn-ME", "he" to "he", "iw" to "he")) {
            val qualifier = if (platformTag == "he") "values-iw" else "values-b+sr+Latn+ME"
            val settings = LocalizePipeSettings(
                languages = mapOf(alias to LanguageSettings()),
                folderBindings = listOf(FolderBinding(1, "ok-$alias", platformTag, qualifier, alias, "op")),
            )
            val ok = PlatformLocaleRegistry.resolveFolder(qualifier, android, androidProfile, "res", settings)
            assertEquals(alias, ok.resolvedInternalTag)
            assertTrue("$alias should be accepted: ${ok.issues}", ok.issues.none { it.code == LocaleIssueCode.BINDING_INVALID })
            assertTrue(ok.acceptedRelease)
        }

        val arbitrarySettings = LocalizePipeSettings(
            languages = mapOf("aa-ET" to LanguageSettings()),
            folderBindings = listOf(FolderBinding(1, "arb", "aa-ET", "values-aa-rET", "aa-ET", "op")),
        )
        val arbitrary = PlatformLocaleRegistry.resolveFolder("values-aa-rET", android, androidProfile, "res", arbitrarySettings)
        assertEquals("aa-ET", arbitrary.resolvedInternalTag)
        assertTrue(arbitrary.issues.none { it.code == LocaleIssueCode.BINDING_INVALID || it.code == LocaleIssueCode.UNBOUND_FOLDER })
        assertFalse(arbitrary.acceptedRelease)
        assertTrue(PlatformLocaleRegistry.bindingIdentityMatchesQualifier("aa-ET", "values-aa-rET", android, androidProfile))
        assertFalse(PlatformLocaleRegistry.bindingIdentityMatchesQualifier("fr", "values-aa-rET", android, androidProfile))
    }
}

internal object LanguageRoutingGeneratedProxy {
    val tags: List<String> get() = de.aarondietz.localizepipe.generated.LanguageRoutingGenerated.all.map { it.tag }
}
