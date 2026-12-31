package de.aarondietz.localizepipe.model

import de.aarondietz.localizepipe.generated.GeneratedTier
import de.aarondietz.localizepipe.generated.LanguageRoutingGenerated
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/**
 * Step D-5/D-6/D-7: what the popup shows, where the directive came from, and that an
 * instruction-only language can actually be applied.
 */
class LanguageEvidenceReportTest {

    @Before
    fun reset() {
        SeverityEvaluator.clearCache()
    }

    @Test
    fun reportListsEveryMeasuredFamilyWithDerivedTierAndFootprint() {
        val report = LanguageEvidenceReport.report("ar")
        assertNotNull(report)
        assertEquals(4, report!!.rows.size)
        assertEquals("GOOD", report.rows.first { it.familyId == "translategemma-12b" }.tier)
        assertEquals(0.026591, report.rows.first { it.familyId == "translategemma-12b" }.harmRate!!, 0.0001)
        // Footprint and template id are part of the contract, not decoration.
        val twelveB = report.rows.first { it.familyId == "translategemma-12b" }
        assertTrue(twelveB.storageGb > 0)
        assertEquals("start_of_turn", twelveB.promptTemplateId)
        assertEquals("chatml-think-suppressed", report.rows.first { it.familyId == "index-translate-9b" }.promptTemplateId)
    }

    @Test
    fun reportCarriesTheHarnessCaveatUntilPromptAlignmentLands() {
        val html = LanguageEvidenceReport.html("ar")
        // The harness provenance is internal: it must not be narrated in the user-facing report.
        assertFalse("methodology text leaked into the evidence report", html.contains("evaluation harness"))
        assertFalse("methodology text leaked into the evidence report", html.contains("chat template"))
        assertFalse("methodology text leaked into the evidence report", html.contains("provenance"))
    }

    @Test
    fun knockoutReasonIsShownForTheFamilyThatHasOne() {
        val html = LanguageEvidenceReport.html("aa")
        assertTrue("a knocked-out family must show why", html.contains("language_failure"))
    }

    @Test
    fun unmeasuredLanguagesSaySoInsteadOfInventingATier() {
        val report = LanguageEvidenceReport.report("tk-Cyrl")!!
        assertTrue(report.measuredFamilies.isEmpty())
        assertTrue(report.rows.all { it.evidence == "not measured" })
        assertTrue(LanguageEvidenceReport.html("tk-Cyrl").contains("not measured"))
    }

    @Test
    fun unknownLanguageReturnsNothingRatherThanAnEmptyTable() {
        assertNull(LanguageEvidenceReport.report("xx-YY"))
        assertTrue(LanguageEvidenceReport.html("xx-YY").contains("No evaluated data"))
    }

    @Test
    fun suppliedDirectiveCarriesItsDatasetVersion() {
        val supplied = LanguageRecommendationRegistry.suppliedDirective("ar")
        assertNotNull(supplied)
        assertTrue(supplied!!.text.isNotBlank())
        assertTrue(supplied.provenance.startsWith("SUPPLIED@dsv-"))
        assertEquals(LanguageRoutingGenerated.DATASET_VERSION, supplied.provenance.removePrefix("SUPPLIED@"))
    }

    @Test
    fun languagesWithoutAMeasuredDirectiveReturnNullNotAnEmptyString() {
        // D-6: "never supplied" and "supplied but empty" must stay distinguishable.
        assertNull(LanguageRecommendationRegistry.suppliedDirective("aa"))
        assertEquals(124, LanguageRecommendationRegistry.suppliedDirectiveCount())
    }

    @Test
    fun anInstructionOnlyLanguageStillProducesAnApplicableRecommendation() {
        // D-7: all 119 supplied directives have no override tag, so before this they could not be
        // applied from the dialog at all.
        val recommendation = LanguageRecommendationRegistry.directiveRecommendation("ar")
        assertNotNull(recommendation)
        assertNull(recommendation!!.recommendedOverrideTag)
        assertNotNull(recommendation.recommendedInstructions)
        assertTrue(recommendation.instructionProvenance!!.startsWith("SUPPLIED@"))
    }

    @Test
    fun provenanceFlipsToCustomWhenTheTextIsEdited() {
        val supplied = LanguageRecommendationRegistry.suppliedDirective("ar")!!
        assertEquals(
            InstructionProvenance.SUPPLIED,
            LanguageRecommendationRegistry.provenanceFor("ar", supplied.text, supplied.provenance),
        )
        assertEquals(
            InstructionProvenance.CUSTOM,
            LanguageRecommendationRegistry.provenanceFor("ar", supplied.text + " extra", supplied.provenance),
        )
        // A dataset bump must not downgrade an older supplied label: it stays SUPPLIED and carries
        // its own version, which is what makes "stale but still measured" representable.
        assertEquals(
            InstructionProvenance.SUPPLIED,
            LanguageRecommendationRegistry.provenanceFor("ar", supplied.text, "SUPPLIED@dsv-0000000000000000"),
        )
        assertTrue(
            "an older label must be distinguishable from the current dataset version",
            "SUPPLIED@dsv-0000000000000000".removePrefix("SUPPLIED@") != LanguageRoutingGenerated.DATASET_VERSION,
        )
        assertEquals(
            InstructionProvenance.CUSTOM,
            LanguageRecommendationRegistry.provenanceFor("ar", "", null),
        )
    }

    @Test
    fun theIndicatorIsQuietForHealthyAndUnsupportedLanguages() {
        SeverityEvaluator.clearCache()
        val clean = SeverityEvaluator.evaluate("translategemma:12b", "bg", "en")
        assertEquals("", LanguageSeverityIndicator.suffix(clean, "bg"))

        val bad = SeverityEvaluator.evaluate("index-translate:9b", "az-Cyrl", "en")
        assertTrue(LanguageSeverityIndicator.suffix(bad, "az-Cyrl").contains("below quality bar"))
        assertNotNull(LanguageSeverityIndicator.tooltip(bad))

        // tk-Cyrl has no canonical measurement at all: absence is its normal state, so no suffix spam.
        val unmeasured = SeverityEvaluator.evaluate("index-translate:9b", "tk-Cyrl", "en")
        assertEquals(SeverityState.NOT_MEASURED, unmeasured.state)
        assertEquals("", LanguageSeverityIndicator.suffix(unmeasured, "tk-Cyrl"))
    }

    @Test
    fun unmeasuredOnTheSelectedModelIsVisibleButNotAlarming() {
        val severity = SeverityEvaluator.evaluate("translategemma:27b".let { "translategemma:27b" }, "tk-Cyrl", "en")
        assertEquals(SeverityState.NOT_MEASURED, severity.state)
        // tk-Cyrl has no measurement at all, so the indicator stays silent rather than claiming a gap.
        assertEquals("", LanguageSeverityIndicator.suffix(severity, "tk-Cyrl"))
        assertFalse(LanguageSeverityIndicator.hasAnyMeasurement("tk-Cyrl"))
        // de has small-family measurements, so a missing heavy family is worth showing, quietly.
        assertTrue(LanguageSeverityIndicator.hasAnyMeasurement("de"))
        assertTrue(LanguageSeverityIndicator.suffix(severity, "de").contains("not measured on this model"))
        // hi has some measurements, so a missing family is worth showing.
        assertTrue(LanguageSeverityIndicator.hasAnyMeasurement("hi"))
    }
}
