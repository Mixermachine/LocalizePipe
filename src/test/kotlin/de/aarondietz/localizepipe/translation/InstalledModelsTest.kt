package de.aarondietz.localizepipe.translation

import de.aarondietz.localizepipe.generated.LanguageRoutingGenerated
import de.aarondietz.localizepipe.generated.ModelCatalogGenerated
import de.aarondietz.localizepipe.settings.RoutingMode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The references below are the nine tags a real Ollama install reported on this machine
 * (captured in `.pi/fixtures/ollama_tags_local.json`), not invented ones. That is the whole point:
 * the previous matcher compared exact strings, so `index-translate:9b-opt` and
 * `hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M` both read as "not installed".
 */
class InstalledModelsTest {

    private val realInstall = InstalledModels.Known(
        setOf(
            "translategemma:12b-opt",
            "index-translate:35b-opt",
            "index-translate:9b-opt",
            "index-translate:35b",
            "hf.co/IndexTeam/Index-Translate-35B-A3B-preview-GGUF:Q4_K_M",
            "index-translate:9b",
            "hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M",
            "translategemma:12b",
            "translategemma:27b",
        ),
    )

    @Test
    fun everyEvaluatedFamilyIsRecognizedOnARealInstall() {
        for (familyId in listOf("translategemma-12b", "translategemma-27b", "index-translate-9b", "index-translate-35b")) {
            val family = ModelCatalogGenerated.family(familyId) ?: error("missing $familyId")
            assertEquals("$familyId must be detected as installed", true, realInstall.isInstalled(family))
        }
    }

    @Test
    fun aDeprecatedFamilyThatIsNotPresentIsNotClaimed() {
        val fourB = ModelCatalogGenerated.family("translategemma-4b") ?: error("missing 4b")
        assertEquals(false, realInstall.isInstalled(fourB))
    }

    @Test
    fun anOptimizedVariantIsUsedAsTheCallTag() {
        // Only the -opt copy exists here for 12B's variant case; the plugin must call what is
        // there rather than a tag that would 404.
        val onlyOpt = InstalledModels.Known(setOf("index-translate:9b-opt"))
        val nineB = ModelCatalogGenerated.family("index-translate-9b") ?: error("missing 9b")
        assertEquals(true, onlyOpt.isInstalled(nineB))
        assertEquals("index-translate:9b-opt", onlyOpt.tagFor(nineB))
    }

    @Test
    fun anHuggingFacePullSatisfiesItsFamilyAndKeepsItsOwnTag() {
        val hfOnly = InstalledModels.Known(setOf("hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M"))
        val nineB = ModelCatalogGenerated.family("index-translate-9b") ?: error("missing 9b")
        assertEquals(true, hfOnly.isInstalled(nineB))
        assertEquals("hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M", hfOnly.tagFor(nineB))
    }

    @Test
    fun aDifferentHuggingFaceRepoDoesNotSatisfyAnUnrelatedFamily() {
        val other = InstalledModels.Known(setOf("hf.co/someone/Unrelated-GGUF:Q4_K_M"))
        val nineB = ModelCatalogGenerated.family("index-translate-9b") ?: error("missing 9b")
        assertFalse(other.hasAnyOf(nineB))
        // And the 35B repo must not satisfy the 9B family.
        val wrongSize = InstalledModels.Known(setOf("hf.co/IndexTeam/Index-Translate-35B-A3B-preview-GGUF:Q4_K_M"))
        assertFalse("the 35B pull must not satisfy the 9B family", wrongSize.hasAnyOf(nineB))
    }

    @Test
    fun aLocallyCopiedTagStillSatisfiesItsFamily() {
        // `ollama cp index-translate:9b index-translate:9b-copy` keeps the family in the prefix, so
        // familyForTag routes to it. Install detection must agree, or a machine with the model on
        // disk is told to download it again.
        val copied = InstalledModels.Known(setOf("index-translate:9b-copy"))
        val nineB = ModelCatalogGenerated.family("index-translate-9b") ?: error("missing 9b")

        assertTrue(copied.hasAnyOf(nineB))
        assertEquals("index-translate:9b-copy", copied.tagFor(nineB))
    }

    @Test
    fun aTagThatOnlySharesAPrefixIsNotACopyOfThisFamily() {
        // `index-translate:9b-35b-trial` starts with the 9B tag but is a different model. The copy
        // tier matches this family's own tag shapes, and familyForTag's looser prefix rule is not
        // used here for exactly this reason.
        val other = InstalledModels.Known(setOf("translategemma:12b-27b-merge"))
        val twelveB = ModelCatalogGenerated.family("translategemma-12b") ?: error("missing 12b")

        assertFalse("a merge of two families must not satisfy the smaller one", other.hasAnyOf(twelveB))
    }

    @Test
    fun exactTagStillResolvesAndUnknownNeverClaimsAnything() {
        val exact = InstalledModels.Known(setOf("translategemma:12b"))
        val twelveB = ModelCatalogGenerated.family("translategemma-12b") ?: error("missing 12b")
        assertEquals("translategemma:12b", exact.tagFor(twelveB))
        assertNull(InstalledModels.Unknown.isInstalled(twelveB))
        assertEquals("translategemma:12b", InstalledModels.Unknown.tagFor(twelveB))
    }

    @Test
    fun anEmptyInstallSetClaimsNothing() {
        val empty = InstalledModels.Known(emptySet())
        val allFamilies = LanguageRoutingGenerated.all.flatMap { it.cells }.map { it.familyId }.distinct()
            .mapNotNull { ModelCatalogGenerated.family(it) }
        for (family in allFamilies) {
            assertFalse("${family.familyId} claimed installed on an empty set", empty.hasAnyOf(family))
            assertEquals(family.ollamaTag, empty.tagFor(family))
        }
    }

    @Test
    fun installedPreferenceNowEngagesOnTheRealInstall() {
        // Before the fix the installed set matched nothing here beyond the plain tags, so on a
        // machine holding only the -opt copies the resolver could not prefer what was present.
        val decision = ModelRouting.effectiveModel(
            RoutingMode.SMALL_HYBRID, "ar", "translategemma-12b", InstalledModels.Known(setOf("index-translate:9b-opt")),
        ) as ModelRouting.Decision.Resolved
        assertEquals("index-translate-9b", decision.family.familyId)
        assertEquals("index-translate:9b-opt", decision.callTag)
        assertTrue(decision.installed == true)
    }
}
