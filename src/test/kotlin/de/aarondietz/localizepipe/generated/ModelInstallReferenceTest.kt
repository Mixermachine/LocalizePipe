package de.aarondietz.localizepipe.generated

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The reference we pull is not always the tag we call.
 *
 * `index-translate` is distributed only as a Hugging Face GGUF: the tags `index-translate:9b` and
 * `:35b` exist on a machine only because somebody created them there. Measured 2026-11-20 against
 * Ollama 0.40.7, pulling `index-translate:9b` answers `pull model manifest: file does not exist`,
 * while `hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M` pulls normally. Onboarding must therefore
 * pull [GeneratedModelFamily.installReference], not [GeneratedModelFamily.ollamaTag].
 */
class ModelInstallReferenceTest {

    @Test
    fun hfOnlyFamiliesInstallFromTheHuggingFaceGguf() {
        val nine = ModelCatalogGenerated.family("index-translate-9b")!!
        assertEquals("hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M", nine.installReference)
        assertNotEquals("a tag that does not exist upstream must not be pulled", nine.ollamaTag, nine.installReference)

        val heavy = ModelCatalogGenerated.family("index-translate-35b")!!
        assertEquals("hf.co/IndexTeam/Index-Translate-35B-A3B-preview-GGUF:Q4_K_M", heavy.installReference)
    }

    @Test
    fun registryFamiliesInstallByTheirOllamaTag() {
        listOf("translategemma-12b", "translategemma-27b", "translategemma-4b").forEach { familyId ->
            val family = ModelCatalogGenerated.family(familyId)!!
            assertEquals(familyId, family.ollamaTag, family.installReference)
        }
    }

    @Test
    fun everyFamilyNamesAReferenceThatCouldExistUpstream() {
        ModelCatalogGenerated.families.forEach { family ->
            assertTrue(family.familyId, family.installReference.isNotBlank())
            if (family.installReference.startsWith("hf.co/")) {
                assertTrue("${family.familyId}: an HF reference must carry a quantisation tag", family.installReference.contains(':'))
                assertTrue("${family.familyId}: the repo must match the catalog", family.installReference.contains(family.hfRepoId))
            }
        }
    }

    @Test
    fun theSettingsComboResolvesToTheInstallReference() {
        assertEquals(
            "hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M",
            ModelCatalogGenerated.byProviderReference("index-translate:9b")?.installReference,
        )
        // An alias must resolve too, otherwise a persisted custom name would pull the wrong thing.
        assertEquals("translategemma:12b", ModelCatalogGenerated.byProviderReference("translate-tg12b")?.installReference)
        assertNull(ModelCatalogGenerated.byProviderReference("nonsense:1b"))
    }
}
