package de.aarondietz.localizepipe.translation.service

import de.aarondietz.localizepipe.settings.OllamaRuntimeMode
import de.aarondietz.localizepipe.translation.ModelRouting
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The request shape is a property of the family, not of the machine. index-translate declares
 * `chatml-think-suppressed`, and before this test the id was dead metadata: nothing read it, the
 * service sent a bare prompt through /api/generate, the model's own template opened a `<think>`
 * block, and the reasoning monologue streamed into the translation.
 */
class PromptTemplateTest {

    @Test
    fun everyInstalledSpellingResolvesToItsFamily() {
        // The three shapes a real machine holds (captured from a live /api/tags).
        assertEquals("index-translate-9b", ModelRouting.familyForTag("index-translate:9b")?.familyId)
        assertEquals("index-translate-9b", ModelRouting.familyForTag("index-translate:9b-opt")?.familyId)
        assertEquals(
            "index-translate-9b",
            ModelRouting.familyForTag("hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M")?.familyId,
        )
        assertEquals(
            "translategemma-12b",
            ModelRouting.familyForTag("hf.co/google/translategemma-12b-it:Q4_K_M")?.familyId,
        )
        assertNull(ModelRouting.familyForTag("unrelated-model:latest"))
    }

    @Test
    fun theHeavyRepositoryDoesNotResolveToTheSmallFamily() {
        // A prefix rule that ignored size would tell a 9B family it had been chosen for a 35B tag.
        assertEquals(
            "index-translate-35b",
            ModelRouting.familyForTag("hf.co/IndexTeam/Index-Translate-35B-A3B-preview-GGUF:Q4_K_M")?.familyId,
        )
    }

    @Test
    fun chatmlFamiliesDeclareSuppressedThinkingAndGemmaFamiliesDoNot() {
        val index = ModelRouting.familyForTag("index-translate:9b-opt")
        val gemma = ModelRouting.familyForTag("translategemma:12b-opt")
        assertEquals("chatml-think-suppressed", index?.promptTemplateId)
        assertEquals("start_of_turn", gemma?.promptTemplateId)
        assertTrue(index?.promptTemplateId?.contains("think") == true)
        assertFalse(gemma?.promptTemplateId?.contains("think") == true)
    }

    @Test
    fun theTargetLabelMatchesTheOneTheScoresWereMeasuredWith() {
        // Measured: "cnr_Latn" makes index-translate answer in Chinese; the display name does not.
        assertEquals(
            "Montenegrin (Latin)",
            LocalAiTranslationService.targetLabelFor("chatml-think-suppressed", "cnr_Latn", "cnr-Latn"),
        )
        assertEquals(
            "cnr_Latn",
            LocalAiTranslationService.targetLabelFor("start_of_turn", "cnr_Latn", "cnr-Latn"),
        )
        assertEquals(
            "eng_Latn",
            LocalAiTranslationService.targetLabelFor(null, "eng_Latn", "en"),
        )
    }

    @Test
    fun onlyThinkingFamiliesSuppressTheReasoningChannel() {
        val index = payload(suppressThinking = true).toString()
        val gemma = payload(suppressThinking = false).toString()

        assertTrue("index payload must carry think:false, was $index", index.contains("\"think\":false"))
        assertFalse("gemma payload must not carry a think flag, was $gemma", gemma.contains("\"think\""))
        // The rest of the request must be unchanged, so this is a narrow fix and not a rewrite.
        assertTrue(index.contains("\"stream\":true"))
        assertTrue(index.contains("\"prompt\":\"Translate from eng_Latn to Montenegrin (Latin)."))
    }

    @Test
    fun theHeavyFamilyResolvesThroughEveryInstalledSpelling() {
        // 35B is a DIFFERENT family from 9B, with its own weights and the same declared template.
        // A prefix rule written loosely would have resolved the 35B tags to the 9B family.
        val spellings = listOf(
            "index-translate:35b",
            "index-translate:35b-opt",
            "hf.co/IndexTeam/Index-Translate-35B-A3B-preview-GGUF:Q4_K_M",
        )
        for (tag in spellings) {
            assertEquals("tag=$tag", "index-translate-35b", ModelRouting.familyForTag(tag)?.familyId)
            assertEquals(
                "tag=$tag must receive the suppressed-think request shape",
                "chatml-think-suppressed",
                ModelRouting.familyForTag(tag)?.promptTemplateId,
            )
        }
    }

    @Test
    fun theHeavyFamilyGetsTheSameSuppressedThinkPayloadAsTheSmallOne() {
        val tag = "index-translate:35b-opt"
        val templateId = ModelRouting.familyForTag(tag)?.promptTemplateId
        val payload = LocalAiTranslationService.buildOllamaPayload(
            model = tag,
            prompt = LocalAiTranslationService.buildPrompt(
                baseText = "Settings",
                sourceLangCode = "eng_Latn",
                targetLangCode = LocalAiTranslationService.targetLabelFor(templateId, "cnr_Latn", "cnr-Latn"),
            ),
            temperature = 0.1f,
            runtimeMode = OllamaRuntimeMode.AUTO,
            suppressThinking = templateId?.contains("think") == true,
        ).toString()

        assertTrue("35B payload must carry think:false, was $payload", payload.contains("\"think\":false"))
        assertTrue("35B payload must name the measured label, was $payload", payload.contains("Montenegrin (Latin)"))
        assertTrue("35B payload must call the 35B model, was $payload", payload.contains("\"model\":\"index-translate:35b-opt\""))
    }

    @Test
    fun gpuAllocationFailuresAreRecognisedNarrowly() {
        // Both shapes captured from this machine: auto-fit, and an explicit layer count.
        val autoFit = "llama-server startup failed after projector CPU offload retry: llama-server " +
            "reported out-of-memory during startup: ggml_vulkan: Failed to allocate pinned memory\n" +
            "ggml_gallocr_reserve_n_impl: failed to allocate Vulkan0 buffer of size 285519872"
        val tooManyLayers = "llama-server process has terminated: exit status 1: " +
            "ggml_backend_buft_alloc_buffer_n_default: failed to allocate Vulkan0 buffer of size 1022241536 " +
            "error loading model: unable to allocate Vulkan0 buffer"
        assertTrue(LocalAiTranslationService.isGpuAllocationFailure(autoFit))
        assertTrue(LocalAiTranslationService.isGpuAllocationFailure(tooManyLayers))

        // A retry must not fire for anything else: a missing model is not a placement problem.
        assertFalse(LocalAiTranslationService.isGpuAllocationFailure("model 'foo' not found, try pulling it first"))
        assertFalse(LocalAiTranslationService.isGpuAllocationFailure("connection refused"))
        assertFalse(LocalAiTranslationService.isGpuAllocationFailure(null))
        assertFalse(LocalAiTranslationService.isGpuAllocationFailure(" "))
    }

    private fun payload(suppressThinking: Boolean) = LocalAiTranslationService.buildOllamaPayload(
        model = "index-translate:9b-opt",
        prompt = LocalAiTranslationService.buildPrompt(
            baseText = "Settings",
            sourceLangCode = "eng_Latn",
            targetLangCode = "Montenegrin (Latin)",
        ),
        temperature = 0.1f,
        runtimeMode = OllamaRuntimeMode.AUTO,
        suppressThinking = suppressThinking,
    )
}
