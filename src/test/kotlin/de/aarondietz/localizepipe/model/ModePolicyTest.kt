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
        // Both heavy families measure 8.44 GOOD for be. Equal quality must run the smaller model, so
        // the capped message names the 27B (17.4 GB) rather than the 35B (22.3 GB). Before the export
        // tie-break was aligned with routing this assertion pinned index-translate-35b, which routing
        // would never have chosen.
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
                    assertTrue(
                        "$language.tag floored without all four families measured",
                        language.cells.all { it.evidence == de.aarondietz.localizepipe.generated.GeneratedEvidence.MEASURED },
                    )
                    // And nothing may reach the bar: that is the definition, not a side effect.
                    assertFalse(
                        "$language.tag floored while a family reaches ACCEPTABLE",
                        language.cells.any { it.tier == de.aarondietz.localizepipe.generated.GeneratedTier.ACCEPTABLE ||
                            it.tier == de.aarondietz.localizepipe.generated.GeneratedTier.GOOD ||
                            it.tier == de.aarondietz.localizepipe.generated.GeneratedTier.EXCELLENT },
                    )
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
                assertNotNull("${language.tag}/$mode red without a cause", severity.cause)
                assertNotNull("${language.tag}/$mode red without a reason", severity.reason)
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
    fun redUpgradeFiresOnlyWhenTheBetterInModeFamilyIsMissing() {
        // Gate review 7 called the previous version vacuous: with UNKNOWN installation the
        // resolution already picks the best family, so the branch could never fire. With a KNOWN
        // set where 12B is installed but 9B is not, a language whose 9B clears the bar must report
        // an upgrade rather than a floor.
        var upgrades = 0
        for (language in LanguageRoutingGenerated.all) {
            val nineB = language.cell("index-translate-9b") ?: continue
            val twelveB = language.cell("translategemma-12b") ?: continue
            if (nineB.score == null || twelveB.score == null) continue
            if (nineB.tier == GeneratedTierShim2.ACCEPTABLE_OR_BETTER && twelveB.tier == GeneratedTierShim2.ACCEPTABLE_OR_BETTER) continue

            val severity = SeverityEvaluator.evaluateForMode(
                mode = RoutingMode.SMALL_HYBRID,
                localeTag = language.tag,
                selectedFamilyId = "translategemma-12b",
                installed = InstalledModels.Known(setOf("translategemma:12b")),
                sourceLocaleTag = "en",
            )
            if (severity.state != SeverityState.RED_UPGRADE) continue
            upgrades++
            assertEquals("index-translate-9b", severity.betterFamilyId)
            assertNotNull(severity.reason)
            assertTrue("the reason must say the better model is missing", severity.reason!!.contains("not installed"))
        }
        assertTrue("at least one language must expose the upgrade path, otherwise this test proves nothing", upgrades > 0)
    }

    @Test
    fun anUnknownInstalledSetNeverClaimsAnUpgrade() {
        // Without a verified installation state, "would work if installed" is unprovable.
        for (language in LanguageRoutingGenerated.all) {
            val severity = SeverityEvaluator.evaluateForMode(
                RoutingMode.SMALL_HYBRID, language.tag, "translategemma-12b",
                InstalledModels.Unknown, "en",
            )
            assertFalse(
                "${language.tag} claimed an upgrade with an unknown installed set",
                severity.state == SeverityState.RED_UPGRADE,
            )
        }
    }

    @Test
    fun aFloorIsNeverProducedWhenAFamilyClearsTheBar() {
        // Gate review 7, finding 3: installed-preference can hand the resolver a worse family while
        // another one clears the bar. 'be' has 27B at 8.44 GOOD.
        val severity = SeverityEvaluator.evaluateForMode(
            mode = RoutingMode.EXTENDED_HYBRID,
            localeTag = "be",
            selectedFamilyId = "translategemma-12b",
            installed = InstalledModels.Known(setOf("index-translate:9b")),
            sourceLocaleTag = "en",
        )
        assertFalse(
            "be must not be floored while 27B and 35B measure 8.44 GOOD",
            severity.state == SeverityState.RED_FLOOR,
        )
    }

    @Test
    fun specificModeOnAnUnmeasuredModelIsNotMeasuredNotRed() {
        // Gate review 7, finding 7: a specific selection with no measurement used to become a RED
        // carrying NOT_EVALUATED and the reason "score —".
        val severity = SeverityEvaluator.evaluateForMode(
            mode = RoutingMode.SPECIFIC,
            localeTag = "de",
            selectedFamilyId = "translategemma-12b",
            sourceLocaleTag = "en",
        )
        assertEquals(SeverityState.NOT_MEASURED, severity.state)
        assertNull(severity.tier)
        assertNull(severity.score)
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

    private object GeneratedTierShim2 {
        val ACCEPTABLE_OR_BETTER: de.aarondietz.localizepipe.generated.GeneratedTier =
            de.aarondietz.localizepipe.generated.GeneratedTier.ACCEPTABLE
    }

    private object GeneratedTierShim {
        val EXCELLENT = "EXCELLENT"
        fun of(tier: de.aarondietz.localizepipe.generated.GeneratedTier?): String? = tier?.name
    }
}
