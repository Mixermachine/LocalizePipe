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
    fun arabicResolvesToTheSteeredGoodRunNotTheVariant() {
        val ar = LanguageRoutingGenerated.language("ar")
        assertNotNull(ar)
        val twelveB = ar!!.cell("translategemma-12b")
        assertNotNull(twelveB)
        assertEquals(0.026591, twelveB!!.harmRate!!, 0.0001)
        assertEquals(GeneratedTier.GOOD, twelveB.tier)
        assertEquals("v3:steering-gapW1-A0r2", twelveB.sourceRun)
        assertFalse(twelveB.knockout)
    }

    @Test
    fun belarusianIsSupportedOnTheSmallFamiliesWhileHeavyFamiliesStayUnmeasured() {
        val be = LanguageRoutingGenerated.language("be")!!
        assertEquals(GeneratedSupport.SUPPORTED, be.support)
        assertEquals("index-translate-9b", be.bestFamily)
        assertEquals("index-translate-9b", be.minSufficientFamily)
        val nineB = be.cell("index-translate-9b")!!
        assertEquals(GeneratedTier.GOOD, nineB.tier)
        assertEquals(0.035455, nineB.harmRate!!, 0.0001)
        assertFalse(nineB.knockout)
        val twentySevenB = be.cell("translategemma-27b")!!
        assertEquals(GeneratedEvidence.NOT_MEASURED, twentySevenB.evidence)
        assertNull(twentySevenB.harmRate)
    }

    @Test
    fun hindiShipsTheNinthBillionFamilyAndNotTheUnmeasuredHeavyOne() {
        val hi = LanguageRoutingGenerated.language("hi")!!
        assertEquals("index-translate-9b", hi.bestFamily)
        val twentySevenB = hi.cell("translategemma-27b")!!
        assertEquals(GeneratedEvidence.NOT_MEASURED, twentySevenB.evidence)
        assertNull("a not-measured cell must never carry a score", twentySevenB.harmRate)
    }

    @Test
    fun amharicIsIndeterminateRatherThanUnsupported() {
        val am = LanguageRoutingGenerated.language("am")!!
        assertEquals(GeneratedSupport.INDETERMINATE, am.support)
        // v3: both small families are measured and both NOT_RECOMMENDED; the heavy families are unmeasured.
        assertEquals(GeneratedEvidence.MEASURED, am.cell("translategemma-12b")!!.evidence)
        assertEquals(GeneratedTier.NOT_RECOMMENDED, am.cell("translategemma-12b")!!.tier)
        assertEquals(GeneratedEvidence.MEASURED, am.cell("index-translate-9b")!!.evidence)
        assertEquals(GeneratedEvidence.NOT_MEASURED, am.cell("translategemma-27b")!!.evidence)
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
                        assertNull("${language.tag}/${cell.familyId} is not measured but has a score", cell.harmRate)
                        assertEquals(GeneratedTier.NOT_EVALUATED, cell.tier)
                    }
                    GeneratedEvidence.MEASURED -> {
                        assertNotNull("${language.tag}/${cell.familyId} is measured but has no score", cell.harmRate)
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
    fun unsupportedLocalRequiresAllFourFamiliesMeasured() {
        var unsupported = 0
        for (language in LanguageRoutingGenerated.all) {
            val reaches = language.cells.any { it.tier in okTiers }
            if (language.support == GeneratedSupport.UNSUPPORTED_LOCAL) {
                unsupported++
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
        // Under heavy-families-contract no language has all four families measured, so UNSUPPORTED_LOCAL is 0:
        // After the 2026-12-18 live re-settlement and sc shipment: 110 languages reach ACCEPTABLE on a small
        // family (SUPPORTED) and 160 do not (INDETERMINATE).
        assertEquals(0, unsupported)
        assertEquals(110, LanguageRoutingGenerated.all.count { it.support == GeneratedSupport.SUPPORTED })
        assertEquals(160, LanguageRoutingGenerated.all.count { it.support == GeneratedSupport.INDETERMINATE })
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
        // v3 measures every cell under the current directive text, with a stamp, by one reviewer.
        assertEquals("every v3 cell carries its judge stamp", 0, unstamped)
        assertEquals("no v3 cell predates a directive rewrite", 0, beforeRewrite)
        assertEquals(setOf("openai/gpt-6.2-sol"), judges)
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
        // 124 of 271 tags ship a directive after sc joined on 2026-12-18; the rest resolve to null, which is the honest answer for a language
        // nobody ever measured steering on (D6). 119 -> 120 when `sa` was promoted from the steering programme, and
        // 120 -> 123 when the operator released tt-Latn, bjn-Latn and uz-Cyrl on 2026-12-10. Those three are NOT
        // certified: they reproduced their direction on fresh samples but failed the acceptance gates, and the release
        // is recorded in eval/steering/operator_releases.json so the decision stays reviewable against its evidence.
        // The dataset is the source of truth, so the fixture follows it rather than the reverse.
        assertEquals(124, SteeringGenerated.count)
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
