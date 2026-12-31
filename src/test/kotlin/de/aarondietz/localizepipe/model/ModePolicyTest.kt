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
    fun aBelowBarLanguageWithBothSmallFamiliesMeasuredIsASmallHybridFloor() {
        // am: both small families measured and both NOT_RECOMMENDED (harm rate 0.2866 / 0.2055), the
        // heavy families unmeasured at this delivery. With no mode reaching the bar, that is the floor.
        val severity = SeverityEvaluator.evaluateForMode(
            mode = RoutingMode.SMALL_HYBRID,
            localeTag = "am",
            selectedFamilyId = "translategemma-12b",
            sourceLocaleTag = "en",
        )
        assertEquals(SeverityState.RED_FLOOR, severity.state)
        assertEquals(de.aarondietz.localizepipe.generated.GeneratedTier.NOT_RECOMMENDED, severity.tier)
        assertNotNull(severity.cause)
        assertNotNull(severity.reason)
    }

    @Test
    fun aHalfMeasuredBelowBarLanguageIsRefusedToo() {
        // az-Cyrl: 9B measured NOT_RECOMMENDED, 12B never measured. Operator ruling (2026-12-15):
        // every language whose best measured cell is below the bar is refused, partials included.
        val severity = SeverityEvaluator.evaluateForMode(
            RoutingMode.SMALL_HYBRID, "az-Cyrl", "translategemma-12b", sourceLocaleTag = "en",
        )
        assertEquals(SeverityState.RED_FLOOR, severity.state)
        assertTrue(severity.isRed)
        assertEquals(de.aarondietz.localizepipe.generated.GeneratedTier.NOT_RECOMMENDED, severity.tier)
    }

    @Test
    fun anUnmeasuredLanguageIsNotAFloor() {
        // tk-Cyrl has no measurement at all (both cells INDETERMINATE): absence must not become "no local model works".
        val severity = SeverityEvaluator.evaluateForMode(
            RoutingMode.SMALL_HYBRID, "tk-Cyrl", "translategemma-12b", sourceLocaleTag = "en",
        )
        assertEquals(SeverityState.NOT_MEASURED, severity.state)
    }

    @Test
    fun bothHybridModesRefuseAllOneHundredSixtyBelowBarLanguages() {
        // 2026-12-18 live re-settlement + sc shipment: 159 RED languages (137 floor + 22 partial) are refused
        // in Small hybrid and in Extended hybrid. Heavy families are unmeasured at this delivery,
        // so Extended resolves the same measured small families and must produce the same verdict.
        for (mode in listOf(RoutingMode.SMALL_HYBRID, RoutingMode.EXTENDED_HYBRID)) {
            var red = 0
            var floor = 0
            for (language in LanguageRoutingGenerated.all) {
                if (language.support.name == "SOURCE") continue
                val severity = SeverityEvaluator.evaluateForMode(
                    mode = mode,
                    localeTag = language.tag,
                    selectedFamilyId = "translategemma-12b",
                    sourceLocaleTag = "en",
                )
                if (severity.isRed) red++
                if (severity.state == SeverityState.RED_FLOOR) {
                    floor++
                    assertNotNull("$mode/${language.tag} floored without a tier", severity.tier)
                    assertNotNull("$mode/${language.tag} floored without a reason", severity.reason)
                }
            }
            assertEquals("$mode must refuse every below-bar language", 159, red)
            assertEquals("$mode floor count", 159, floor)
        }
    }

    @Test
    fun theUnmeasurableLanguagesStayNotMeasuredInBothHybridModes() {
        for (mode in listOf(RoutingMode.SMALL_HYBRID, RoutingMode.EXTENDED_HYBRID)) {
            for (tag in listOf("tk-Cyrl")) {
                val severity = SeverityEvaluator.evaluateForMode(
                    mode, tag, "translategemma-12b", sourceLocaleTag = "en",
                )
                assertEquals("$mode/$tag", SeverityState.NOT_MEASURED, severity.state)
                assertFalse("$mode/$tag must not be red", severity.isRed)
            }
        }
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
            if (nineB.harmRate == null || twelveB.harmRate == null) continue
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
        // another one clears the bar. 'be' resolves the installed 9B (GOOD) in Extended hybrid.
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
        // carrying NOT_EVALUATED and the reason "score —". tk-Cyrl is still unmeasured on both small families.
        val severity = SeverityEvaluator.evaluateForMode(
            mode = RoutingMode.SPECIFIC,
            localeTag = "tk-Cyrl",
            selectedFamilyId = "translategemma-12b",
            sourceLocaleTag = "en",
        )
        assertEquals(SeverityState.NOT_MEASURED, severity.state)
        assertNull(severity.tier)
        assertNull(severity.harmRate)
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
            RoutingMode.EXTENDED_HYBRID, "bg", "translategemma-12b", sourceLocaleTag = "en",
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
            RoutingMode.SMALL_HYBRID, "am", "translategemma-12b", InstalledModels.Unknown, "en",
        )
        val known = SeverityEvaluator.evaluateForMode(
            RoutingMode.SMALL_HYBRID, "am", "translategemma-12b",
            InstalledModels.Known(setOf("translategemma:27b")), "en",
        )
        assertEquals(unknown.state, known.state)
        assertEquals(SeverityState.RED_FLOOR, unknown.state)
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
