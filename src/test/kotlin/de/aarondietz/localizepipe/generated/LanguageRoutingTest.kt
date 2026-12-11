package de.aarondietz.localizepipe.generated

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Fixture test for the generated alpha tables (plan B-6).
 *
 * These assertions are deliberately brittle in the places where the dataset itself was wrong
 * before: they would fail if `ar` reverted to the 8.23 variant run, if `hi` routed to the 27B
 * family it was never measured on, or if a `not measured` cell ever carried a score.
 */
class LanguageRoutingTest {

    private val okTiers = setOf(GeneratedTier.EXCELLENT, GeneratedTier.GOOD, GeneratedTier.ACCEPTABLE)

    @Test
    fun datasetCarriesAllTargetLanguages() {
        assertEquals(271, LanguageRoutingGenerated.all.size)
        assertEquals(271, LanguageRoutingGenerated.all.map { it.tag }.toSet().size)
        // Four families per language, always emitted together: a language without its four
        // cells would make "not measured" indistinguishable from "family missing".
        for (language in LanguageRoutingGenerated.all) {
            assertEquals(language.tag, 4, language.cells.size)
        }
    }

    @Test
    fun arabicResolvesToTheSteeredExcellentRunNotTheVariant() {
        val ar = LanguageRoutingGenerated.language("ar")
        assertNotNull(ar)
        val twelveB = ar!!.cell("translategemma-12b")
        assertNotNull(twelveB)
        assertEquals(9.06, twelveB!!.score!!, 0.0001)
        assertEquals(GeneratedTier.EXCELLENT, twelveB.tier)
        assertEquals("steered", twelveB.sourceRun)
        assertFalse(twelveB.knockout)
    }

    @Test
    fun belarusianIsKnockedOutOnSmallModelsButGoodOnHeavy() {
        val be = LanguageRoutingGenerated.language("be")!!
        val nineB = be.cell("index-translate-9b")!!
        assertEquals(GeneratedTier.NOT_RECOMMENDED, nineB.tier)
        assertTrue("be/9B must carry the knockout that caused its RED tier", nineB.knockout)
        val twentySevenB = be.cell("translategemma-27b")!!
        assertEquals(GeneratedTier.GOOD, twentySevenB.tier)
        // The whole point of red-mode-capped: small fails, heavy reaches ACCEPTABLE.
        assertEquals("translategemma-27b", be.minSufficientFamily)
    }

    @Test
    fun hindiShipsTheNinthBillionFamilyAndNotTheUnmeasuredHeavyOne() {
        val hi = LanguageRoutingGenerated.language("hi")!!
        assertEquals("index-translate-9b", hi.bestFamily)
        val twentySevenB = hi.cell("translategemma-27b")!!
        assertEquals(GeneratedEvidence.NOT_MEASURED, twentySevenB.evidence)
        assertNull("a not-measured cell must never carry a score", twentySevenB.score)
    }

    @Test
    fun amharicIsIndeterminateRatherThanUnsupported() {
        val am = LanguageRoutingGenerated.language("am")!!
        assertEquals(GeneratedSupport.INDETERMINATE, am.support)
        assertEquals(GeneratedEvidence.NOT_MEASURED, am.cell("translategemma-12b")!!.evidence)
        assertEquals(GeneratedEvidence.MEASURED, am.cell("index-translate-9b")!!.evidence)
        assertNull("INDETERMINATE is not a quality verdict, so it has no sufficient family", am.minSufficientFamily)
    }

    @Test
    fun englishIsTheSourceLanguage() {
        assertEquals(GeneratedSupport.SOURCE, LanguageRoutingGenerated.language("en")!!.support)
    }

    @Test
    fun notMeasuredCellsNeverCarryScoresAndMeasuredCellsAlwaysDo() {
        for (language in LanguageRoutingGenerated.all) {
            for (cell in language.cells) {
                when (cell.evidence) {
                    GeneratedEvidence.NOT_MEASURED -> {
                        assertNull("${language.tag}/${cell.familyId} is not measured but has a score", cell.score)
                        assertEquals(GeneratedTier.NOT_EVALUATED, cell.tier)
                    }
                    GeneratedEvidence.MEASURED -> {
                        assertNotNull("${language.tag}/${cell.familyId} is measured but has no score", cell.score)
                        assertTrue(
                            "${language.tag}/${cell.familyId} is measured but has no derived tier",
                            cell.tier != GeneratedTier.NOT_EVALUATED
                        )
                    }
                }
            }
        }
    }

    @Test
    fun redFloorRequiresAllFourFamiliesMeasured() {
        var redFloor = 0
        for (language in LanguageRoutingGenerated.all) {
            val reaches = language.cells.any { it.tier in okTiers }
            if (language.support == GeneratedSupport.UNSUPPORTED_LOCAL) {
                redFloor++
                assertFalse("${language.tag} is UNSUPPORTED_LOCAL but a family reaches ACCEPTABLE", reaches)
                assertTrue(
                    "${language.tag} is UNSUPPORTED_LOCAL without all four families measured; " +
                        "that state must be INDETERMINATE instead",
                    language.cells.all { it.evidence == GeneratedEvidence.MEASURED }
                )
            }
            if (language.support == GeneratedSupport.INDETERMINATE) {
                assertFalse("${language.tag} is INDETERMINATE but a family reaches ACCEPTABLE", reaches)
            }
        }
        // 73 all-four-measured-and-bad languages; the other 198 that reach nothing lack data. The count moved from
        // 75 when routing was re-exported over all 271 targets on 2026-12-10: sa and bjn-Latn lost the measured cells
        // that had been counted for them, and the 40 script-coverage tags enter as INDETERMINATE (no data), not as
        // UNSUPPORTED_LOCAL, because UNSUPPORTED_LOCAL is a claim about measurement, not about expectation.
        assertEquals(73, redFloor)
    }

    @Test
    fun aliasedTagsResolveToTheirCanonicalRow() {
        assertEquals("he", LanguageRoutingGenerated.canonicalTag("iw"))
        assertEquals("id", LanguageRoutingGenerated.canonicalTag("in"))
        assertEquals("yi", LanguageRoutingGenerated.canonicalTag("ji"))
        assertEquals("he", LanguageRoutingGenerated.canonicalTag("he"))
        assertEquals("de", LanguageRoutingGenerated.language("de")!!.tag)
    }

    @Test
    fun provenanceIsRecordedPerCellNotAssertedPerFamily() {
        var unstamped = 0
        var beforeRewrite = 0
        val judges = mutableSetOf<String>()
        for (language in LanguageRoutingGenerated.all) {
            for (cell in language.cells) {
                if (cell.evidence != GeneratedEvidence.MEASURED) continue
                cell.reviewerModel?.let { judges.add(it) }
                if (cell.provenance == "unstamped") {
                    unstamped++
                    assertNull("${language.tag}/${cell.familyId} is unstamped but carries a stamp", cell.stamp)
                }
                if (cell.directiveProvenance == "measured_before_rewrite") beforeRewrite++
                assertNotNull("${language.tag}/${cell.familyId} has no source run", cell.sourceRun)
            }
        }
        assertEquals("the 2026-11-12 steering campaign wrote 10 cells without a judge stamp", 10, unstamped)
        assertEquals("9 tags were measured before their directive text was rewritten", 27, beforeRewrite)
        // Quarantined second-judge cells must not leak into the compiled tables at all.
        assertFalse("quarantined glm-5.3 cells must not be compiled in", judges.any { it.contains("glm") })
    }

    @Test
    fun fourBIsDeprecatedAndBelongsToNoMode() {
        val fourB = ModelCatalogGenerated.family("translategemma-4b")
        assertNotNull("the deprecated 4B family must still parse a persisted setting", fourB)
        assertTrue(fourB!!.deprecated)
        assertFalse(fourB.evaluated)
        for (mode in listOf(
            ModelCatalogGenerated.specificFamilies,
            ModelCatalogGenerated.smallHybridFamilies,
            ModelCatalogGenerated.extendedHybridFamilies
        )) {
            assertFalse("a deprecated family must never appear in a mode", mode.contains("translategemma-4b"))
        }
    }

    @Test
    fun everyModeReferencesOnlyEvaluatedFamilies() {
        assertEquals(4, ModelCatalogGenerated.activeFamilies.size)
        assertEquals(1, ModelCatalogGenerated.deprecatedFamilies.size)
        for (mode in listOf(
            ModelCatalogGenerated.specificFamilies,
            ModelCatalogGenerated.smallHybridFamilies,
            ModelCatalogGenerated.extendedHybridFamilies
        )) {
            for (familyId in mode) {
                val family = ModelCatalogGenerated.family(familyId)
                assertNotNull("mode references unknown family $familyId", family)
                assertTrue("mode references unevaluated family $familyId", family!!.evaluated)
            }
        }
        // D3: the hardware promise that is small hybrid. It must never contain a heavy family.
        assertTrue(ModelCatalogGenerated.smallHybridFamilies.all { ModelCatalogGenerated.family(it)!!.size == "small" })
        assertEquals(2, ModelCatalogGenerated.smallHybridFamilies.size)
    }

    @Test
    fun steeringCoversOnlyMeasuredDirectives() {
        // 123 of 271 tags ship a directive; the rest resolve to null, which is the honest answer for a language
        // nobody ever measured steering on (D6). 119 -> 120 when `sa` was promoted from the steering programme, and
        // 120 -> 123 when the operator released tt-Latn, bjn-Latn and uz-Cyrl on 2026-12-10. Those three are NOT
        // certified: they reproduced their direction on fresh samples but failed the acceptance gates, and the release
        // is recorded in eval/steering/operator_releases.json so the decision stays reviewable against its evidence.
        // The dataset is the source of truth, so the fixture follows it rather than the reverse.
        assertEquals(123, SteeringGenerated.count)
        assertNull(SteeringGenerated.directive("aa"))
        val ar = SteeringGenerated.directive("ar")
        assertNotNull(ar)
        assertTrue(ar!!.isNotBlank())
        assertTrue("directives must be the positive canonical form", ar.contains("Copy") || ar.contains("copy") || ar.contains("Maintain") || ar.contains("Translate"))
    }

    @Test
    fun modelCatalogExposesProviderReferencesForPersistedSettings() {
        val byOllama = ModelCatalogGenerated.byProviderReference("translategemma:12b")
        assertNotNull(byOllama)
        assertEquals("translategemma-12b", byOllama!!.familyId)
        val byAlias = ModelCatalogGenerated.byProviderReference("translate-ix9b")
        assertEquals("index-translate-9b", byAlias!!.familyId)
        assertNull(ModelCatalogGenerated.byProviderReference("not-a-model"))
    }
}
