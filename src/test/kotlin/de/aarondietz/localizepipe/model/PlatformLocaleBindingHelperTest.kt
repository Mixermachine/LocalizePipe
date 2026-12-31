package de.aarondietz.localizepipe.model

import de.aarondietz.localizepipe.scan.LanguageSettings
import org.junit.Assert.*
import org.junit.Test
import java.nio.file.Files

class PlatformLocaleBindingHelperTest {
    @Test fun bindsExistingCanonicalFolderForSinglePersistedRow() {
        val parent = Files.createTempDirectory("localizepipe-bind-helper-")
        val root = parent.resolve("res")
        try {
            Files.createDirectories(root.resolve("values-b+sr+Latn+ME"))
            val profile = PlatformLocaleRegistry.ANDROID_DEFAULT_PROFILE
            val bindings = PlatformLocaleRegistry.ensureCanonicalBindings(
                resourceRootPath = root.toString(),
                kind = ResourceKind.ANDROID_RES,
                profileId = profile,
                languages = mapOf("cnr" to LanguageSettings(instructions = "custom")),
                existingBindings = emptyList(),
            )
            val binding = bindings.single()
            assertEquals("values-b+sr+Latn+ME", binding.qualifier)
            assertEquals("cnr", binding.localeTag)
            assertEquals("sr-Latn-ME", binding.platformTag)
            assertEquals(
                PlatformLocaleRegistry.bindingId(
                    de.aarondietz.localizepipe.scan.LocalizePipeSettingsStore.scopeKey(ResourceKind.ANDROID_RES, "res"),
                    "sr-Latn-ME", "values-b+sr+Latn+ME",
                ),
                binding.id,
            )
            // A second save preserves the explicit binding and never duplicates it.
            assertEquals(bindings, PlatformLocaleRegistry.ensureCanonicalBindings(
                root.toString(), ResourceKind.ANDROID_RES, profile,
                mapOf("cnr" to LanguageSettings(instructions = "changed")), bindings,
            ))
        } finally {
            Files.walk(parent).use { s -> s.sorted(Comparator.reverseOrder()).forEach { Files.deleteIfExists(it) } }
        }
    }

    @Test fun doesNotBindNonexistentAmbiguousOrAmbientFolders() {
        val root = Files.createTempDirectory("localizepipe-bind-skip-")
        try {
            val profile = PlatformLocaleRegistry.ANDROID_DEFAULT_PROFILE
            // Missing canonical folder.
            assertTrue(PlatformLocaleRegistry.ensureCanonicalBindings(
                root.toString(), ResourceKind.ANDROID_RES, profile,
                mapOf("cnr" to LanguageSettings()), emptyList(),
            ).isEmpty())
            // Existing canonical folder with two settings keys in the same group: never guess.
            Files.createDirectories(root.resolve("values-b+sr+Latn+ME"))
            assertTrue(PlatformLocaleRegistry.ensureCanonicalBindings(
                root.toString(), ResourceKind.ANDROID_RES, profile,
                mapOf("cnr" to LanguageSettings(), "cnr-Latn" to LanguageSettings()), emptyList(),
            ).isEmpty())
        } finally {
            Files.walk(root).use { s -> s.sorted(Comparator.reverseOrder()).forEach { Files.deleteIfExists(it) } }
        }
    }
}
