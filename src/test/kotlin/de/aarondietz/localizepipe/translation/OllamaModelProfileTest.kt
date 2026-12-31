package de.aarondietz.localizepipe.translation

import de.aarondietz.localizepipe.generated.ModelCatalogGenerated
import de.aarondietz.localizepipe.settings.RoutingMode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Detection of locally tuned models, using the parameters a real daemon reported.
 *
 * The strings below are verbatim `/api/show` output from the machine this was built on: stock
 * index-translate tags carry no parameters at all, gemma ships `stop`/`top_k`/`top_p`, and the
 * hand-built `-opt` tags add `num_ctx`, `num_gpu` and `num_thread`. `index-translate:35b-opt`
 * pins `num_gpu 0` — the placement the plugin used to override and then rediscover by failing.
 */
class OllamaModelProfileTest {

    private val stockGemma = "stop                           \"<end_of_turn>\"\n" +
        "top_k                          64\n" +
        "top_p                          0.95"

    private val tunedGemma = "num_ctx                        2048\n" +
        "num_gpu                        999\n" +
        "num_thread                     8\n" +
        stockGemma

    private val tuned9b = "num_ctx                        2048\n" +
        "num_gpu                        999\n" +
        "num_thread                     8"

    private val tuned35b = "num_ctx                        2048\n" +
        "num_gpu                        0\n" +
        "num_thread                     8"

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
        profiles = mapOf(
            "index-translate:35b-opt" to OllamaModelProfile.from("index-translate:35b-opt", tuned35b, null),
            "index-translate:9b-opt" to OllamaModelProfile.from("index-translate:9b-opt", tuned9b, null),
            "translategemma:12b-opt" to OllamaModelProfile.from("translategemma:12b-opt", tunedGemma, null),
            "translategemma:12b" to OllamaModelProfile.from("translategemma:12b", stockGemma, null),
        ),
    )

    @Test
    fun parametersAreParsedFromTheRealShowFormat() {
        val parsed = OllamaModelProfile.parseParameters(tuned35b)
        assertEquals("2048", parsed["num_ctx"])
        assertEquals("0", parsed["num_gpu"])
        assertEquals("8", parsed["num_thread"])

        // Quoted values lose their quotes so they can be compared and shown.
        assertEquals("<end_of_turn>", OllamaModelProfile.parseParameters(stockGemma)["stop"])
        assertTrue(OllamaModelProfile.parseParameters(null).isEmpty())
        assertTrue(OllamaModelProfile.parseParameters("").isEmpty())
    }

    @Test
    fun stockSamplingDefaultsAreNotMistakenForTuning() {
        val stock = OllamaModelProfile.from("translategemma:12b", stockGemma, null)
        assertFalse("stop/top_k/top_p ship with the published model", stock.isTuned)
        assertNull(stock.tuningSummary())

        val empty = OllamaModelProfile.from("index-translate:9b", "", null)
        assertFalse(empty.isTuned)
    }

    @Test
    fun placementAndContextParametersCountAsTuning() {
        val tuned = OllamaModelProfile.from("index-translate:9b-opt", tuned9b, null)
        assertTrue(tuned.isTuned)
        assertEquals("num_gpu 999, num_ctx 2048, num_thread 8", tuned.tuningSummary())
        assertFalse(tuned.pinsCpuOnly)
    }

    @Test
    fun theHeavyVariantIsRecognisedAsCpuPinned() {
        val heavy = OllamaModelProfile.from("index-translate:35b-opt", tuned35b, null)
        assertTrue(heavy.isTuned)
        assertTrue("num_gpu 0 means every layer on the CPU", heavy.pinsCpuOnly)
        assertEquals("num_gpu 0, num_ctx 2048, num_thread 8", heavy.tuningSummary())
    }

    @Test
    fun theTunedVariantWinsOverTheStockTagWhenBothAreInstalled() {
        val heavy = ModelCatalogGenerated.family("index-translate-35b") ?: error("missing 35b")
        assertEquals("index-translate:35b-opt", realInstall.tagFor(heavy))

        val small = ModelCatalogGenerated.family("index-translate-9b") ?: error("missing 9b")
        assertEquals("index-translate:9b-opt", realInstall.tagFor(small))
    }

    @Test
    fun withoutProfilesTheExactStockTagStillWins() {
        // The previous behaviour, kept for the unreachable-daemon and no-profile cases.
        val noProfiles = InstalledModels.Known(realInstall.references)
        val heavy = ModelCatalogGenerated.family("index-translate-35b") ?: error("missing 35b")
        assertEquals("index-translate:35b", noProfiles.tagFor(heavy))
    }

    @Test
    fun feasibilitySaysWhenTheMachineWillRunItOnTheCpu() {
        val feasibility = ModelRouting.feasibility(
            mode = RoutingMode.SPECIFIC,
            installed = realInstall,
            freeDiskGb = 500,
            totalRamGb = 64,
            selectedFamilyId = "index-translate-35b",
        )
        assertTrue(feasibility.feasible)
        assertTrue(
            "detail must admit the CPU placement: ${feasibility.detail}",
            feasibility.detail.contains("index-translate:35b-opt") && feasibility.detail.contains("CPU"),
        )
    }
}
