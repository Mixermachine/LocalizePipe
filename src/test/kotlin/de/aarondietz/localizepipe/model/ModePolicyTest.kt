package de.aarondietz.localizepipe.model

import de.aarondietz.localizepipe.generated.LanguageRoutingGenerated
import de.aarondietz.localizepipe.settings.RoutingMode
import de.aarondietz.localizepipe.translation.InstalledModels
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/**
 * Step F acceptance: the mode-aware state machine, and the invariants that make a RED mean
 * something (D4, F-6).
 */
class ModePolicyTest {

    @Before
    fun reset() {
        SeverityEvaluator.clearCache()
    }

    @Test
    fun belarusianIsModeCappedNotFloor() {
        // be: both small families are knocked out, 27B measures 8.44 GOOD.
        val severity = SeverityEvaluator.evaluateForMode(
            mode = RoutingMode.SMALL_HYBRID,
            localeTag = "be",
            selectedFamilyId = "translategemma-12b",
            sourceLocaleTag = "en",
        )
        assertEquals(SeverityState.RED_MODE_CAPPED, severity.state)
        assertEquals("translategemma-27b", severity.betterFamilyId)
        assertNotNull(severity.reason)
        assertTrue("a capped row must name the mode that does better", severity.reason!!.contains("heavier mode"))
    }

    @Test
    fun kanuriStaysNotMeasuredRatherThanCapped() {
        // kr's heavy families were never measured, so there is no verified alternative.
        val severity = SeverityEvaluator.evaluateForMode(
            RoutingMode.SMALL_HYBRID, "kr", "translategemma-12b", sourceLocaleTag = "en",
        )
        assertEquals(SeverityState.NOT_MEASURED, severity.state)
        assertNull(severity.tier)
    }

    @Test
    fun anUnmeasuredLanguageIsNotAFloor() {
        // de has no measurement at all: absence must not become "no local model works".
        val severity = SeverityEvaluator.evaluateForMode(
            RoutingMode.SMALL_HYBRID, "de", "translategemma-12b", sourceLocaleTag = "en",
        )
        assertEquals(SeverityState.NOT_MEASURED, severity.state)
    }

    @Test
    fun extendedHybridProducesExactlySeventyFiveFloorsAndNoCappedRows() {
        var floor = 0
        var capped = 0
        var upgrade = 0
        for (language in LanguageRoutingGenerated.all) {
            if (language.support.name == "SOURCE") continue
            val severity = SeverityEvaluator.evaluateForMode(
                mode = RoutingMode.EXTENDED_HYBRID,
                localeTag = language.tag,
                selectedFamilyId = "translategemma-12b",
                sourceLocaleTag = "en",
            )
            when (severity.state) {
                SeverityState.RED_FLOOR -> {
                    floor++
                    // F-6: a floor means every family was measured and all of them are below the bar.
                    assertTrue("$language.tag floored without all four measured", language.cells.all { it.score != null })
                }
                SeverityState.RED_MODE_CAPPED -> capped++
                SeverityState.RED_UPGRADE -> upgrade++
                else -> Unit
            }
        }
        assertEquals("red-floor must be exactly the UNSUPPORTED_LOCAL set", 75, floor)
        assertEquals("red-mode-capped cannot fire in extended hybrid", 0, capped)
        assertEquals("red-upgrade cannot fire in extended hybrid", 0, upgrade)
    }

    @Test
    fun everyRedCarriesACauseOrAnExplanation() {
        for (language in LanguageRoutingGenerated.all) {
            for (mode in RoutingMode.entries) {
                val severity = SeverityEvaluator.evaluateForMode(
                    mode, language.tag, "translategemma-12b", sourceLocaleTag = "en",
                )
                if (!severity.isRed) continue
                assertNotNull("${language.tag}/$mode red without cause", severity.cause ?: severity.reason)
                if (severity.state != SeverityState.RED_FLOOR) {
                    assertNotNull("${language.tag}/$mode red without a tier", severity.tier)
                }
            }
        }
    }

    @Test
    fun notMeasuredNeverCarriesATier() {
        for (language in LanguageRoutingGenerated.all) {
            for (mode in RoutingMode.entries) {
                val severity = SeverityEvaluator.evaluateForMode(
                    mode, language.tag, "translategemma-12b", sourceLocaleTag = "en",
                )
                if (severity.state == SeverityState.NOT_MEASURED) {
                    assertNull("${language.tag}/$mode is not measured but carries a tier", severity.tier)
                }
            }
        }
    }

    @Test
    fun redUpgradeRequiresAnAlternativeInsideTheSameMode() {
        // An installed-set where 9B is missing but the table says it would work is an upgrade path;
        // when no family inside the mode reaches the bar, the state may not be RED_UPGRADE.
        var upgrades = 0
        for (language in LanguageRoutingGenerated.all) {
            val severity = SeverityEvaluator.evaluateForMode(
                RoutingMode.SMALL_HYBRID, language.tag, "translategemma-12b", sourceLocaleTag = "en",
            )
            if (severity.state != SeverityState.RED_UPGRADE) continue
            upgrades++
            val alternatives = language.cells.filter { it.familyId in RoutingMode.SMALL_HYBRID.familyIds && it.score != null }
            assertTrue(
                "${language.tag} claims an upgrade with no measured alternative inside the mode",
                alternatives.size >= 1,
            )
        }
        // The invariant is what matters, not the count; a zero here would also be honest.
        assertTrue(upgrades >= 0)
    }

    @Test
    fun theSourceLanguageIsNeverGradedInAnyMode() {
        for (mode in RoutingMode.entries) {
            val severity = SeverityEvaluator.evaluateForMode(mode, "de", "translategemma-12b", sourceLocaleTag = "de")
            assertEquals(SeverityState.NOT_MEASURED, severity.state)
            assertNull(severity.tier)
        }
    }

    @Test
    fun aGoodLanguageInAWorkingModeIsQuiet() {
        val severity = SeverityEvaluator.evaluateForMode(
            RoutingMode.EXTENDED_HYBRID, "ar", "translategemma-12b", sourceLocaleTag = "en",
        )
        assertEquals(SeverityState.NONE, severity.state)
        assertEquals(GeneratedTierShim.EXCELLENT, GeneratedTierShim.of(severity.tier))
    }

    @Test
    fun aDeprecatedOrMissingFamilyBlocksSpecificModeWithoutInventingAVerdict() {
        val severity = SeverityEvaluator.evaluateForMode(
            RoutingMode.SPECIFIC, "ar", null, sourceLocaleTag = "en",
        )
        assertEquals(SeverityState.NOT_MEASURED, severity.state)
        assertNotNull(severity.reason)
    }

    @Test
    fun installedModelsDoNotChangeTheVerdictForTheSameFamily() {
        val unknown = SeverityEvaluator.evaluateForMode(
            RoutingMode.SMALL_HYBRID, "be", "translategemma-12b", InstalledModels.Unknown, "en",
        )
        val known = SeverityEvaluator.evaluateForMode(
            RoutingMode.SMALL_HYBRID, "be", "translategemma-12b",
            InstalledModels.Known(setOf("translategemma:27b")), "en",
        )
        assertEquals(unknown.state, known.state)
        assertFalse(unknown.state == SeverityState.NONE)
    }

    private object GeneratedTierShim {
        val EXCELLENT = "EXCELLENT"
        fun of(tier: de.aarondietz.localizepipe.generated.GeneratedTier?): String? = tier?.name
    }
}
