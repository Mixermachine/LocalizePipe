package de.aarondietz.localizepipe.model

import de.aarondietz.localizepipe.generated.GeneratedTier
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/**
 * Step D acceptance: severity is computed against the model the user has selected today, and
 * absence of data never becomes a quality verdict.
 */
class SeverityTest {

    @Before
    fun reset() {
        SeverityEvaluator.clearCache()
    }

    @Test
    fun belarusianOnNineBIsAWarningWithTheKnockoutReason() {
        val severity = SeverityEvaluator.evaluate(
            selectedModelId = "index-translate:9b",
            localeTag = "be",
            sourceLocaleTag = "en",
        )
        // Seventeen acceptance in the plan: a RED language must show its derived tier and the
        // reason, never a bare 7.98 that looks green.
        assertEquals(SeverityState.WARN, severity.state)
        assertEquals(GeneratedTier.NOT_RECOMMENDED, severity.tier)
        assertEquals(SeverityCause.KNOCKOUT, severity.cause)
        assertEquals(7.98, severity.score!!, 0.0001)
        assertNotNull(severity.reason)
        assertTrue(
            "reason must name the failed sub-score, was: ${severity.reason}",
            severity.reason!!.contains("Script fidelity failed"),
        )
    }

    @Test
    fun arabicOnTwelveBIsClean() {
        val severity = SeverityEvaluator.evaluate("translategemma:12b", "ar", "en")
        assertEquals(SeverityState.NONE, severity.state)
        assertEquals(GeneratedTier.EXCELLENT, severity.tier)
        assertEquals(9.06, severity.score!!, 0.0001)
        assertNull(severity.betterFamilyId)
    }

    @Test
    fun severityIsModelRelativeNotLanguageFixed() {
        // am/12B was never measured; am/9B measured 5.09 and is bad. Same language, two answers.
        val onTwelveB = SeverityEvaluator.evaluate("translategemma:12b", "am", "en")
        assertEquals(SeverityState.NOT_MEASURED, onTwelveB.state)
        assertNull(onTwelveB.tier)

        val onNineB = SeverityEvaluator.evaluate("index-translate:9b", "am", "en")
        assertEquals(SeverityState.WARN, onNineB.state)
        assertEquals(5.09, onNineB.score!!, 0.0001)
        assertEquals(SeverityCause.SCORE, onNineB.cause)
    }

    @Test
    fun theConfiguredSourceLanguageIsNeverGraded() {
        // D-2: a project whose source is German shows no severity for German, whatever `en`
        // says in the export.
        val asTarget = SeverityEvaluator.evaluate("translategemma:12b", "de", "en")
        val asSource = SeverityEvaluator.evaluate("translategemma:12b", "de", "de")
        assertEquals(SeverityState.NOT_MEASURED, asSource.state)
        assertFalse("source tag must not be graded", asSource.score != null)
        // de has no shipped-configuration measurement at all, so even as a target it is unknown.
        assertEquals(SeverityState.NOT_MEASURED, asTarget.state)
    }

    @Test
    fun deprecatedAndUnknownModelsGetNoQualityStatement() {
        val deprecated = SeverityEvaluator.evaluate("translategemma:4b", "ar", "en")
        assertEquals(SeverityState.NOT_MEASURED, deprecated.state)
        assertTrue(deprecated.reason!!.contains("deprecated"))

        val unknown = SeverityEvaluator.evaluate("some-custom-model:7b", "ar", "en")
        assertEquals(SeverityState.NOT_MEASURED, unknown.state)
        assertNull(unknown.tier)

        val noneSelected = SeverityEvaluator.evaluate(null, "ar", "en")
        assertEquals(SeverityState.NOT_MEASURED, noneSelected.state)
    }

    @Test
    fun aBetterMeasuredFamilyProducesAHintNotAClaimThatItIsInstalled() {
        // ar/27B measures 9.01 EXCELLENT while ar/12B measures 9.06 EXCELLENT: same tier, higher
        // score, so the hint points at 12B without asserting that it is installed.
        val hint = SeverityEvaluator.evaluate("translategemma:27b", "ar", "en")
        assertEquals(SeverityState.HINT, hint.state)
        assertEquals("translategemma-12b", hint.betterFamilyId)
        // D-1: "installed" is unverifiable until Step E, so the reason must not promise an
        // upgrade path that exists.
        assertNotNull(hint.reason)
        assertFalse(hint.reason!!.contains("installed"))
    }

    @Test
    fun stepDNeverProducesTheRedStatesThatRequireRoutingOrInstallation() {
        val models = listOf(
            "translategemma:12b", "index-translate:9b", "translategemma:27b", "index-translate:35b",
        )
        val tags = listOf("be", "ar", "am", "kr", "aa", "fr", "de", "es", "hi")
        for (model in models) {
            for (tag in tags) {
                val severity = SeverityEvaluator.evaluate(model, tag, "en")
                assertFalse(
                    "$tag on $model produced ${severity.state}; red-upgrade needs E and red-floor/capped need F",
                    severity.isRed,
                )
            }
        }
    }

    @Test
    fun aKnockedOutHigherScoreIsNotCalledBetter() {
        // ar/9B scores 8.53 but is knocked out, so it is NOT recommended while 9.01 EXCELLENT
        // exists. Tier beats score here; a score-only comparison would invert this.
        val onNineB = SeverityEvaluator.evaluate("index-translate:9b", "ar", "en")
        assertEquals(SeverityState.WARN, onNineB.state)
        assertEquals(GeneratedTier.NOT_RECOMMENDED, onNineB.tier)
        assertEquals("translategemma-12b", onNineB.betterFamilyId)
    }

    @Test
    fun everyWarningCarriesACauseAndAReason() {
        for (tag in listOf("be", "am", "kr", "aa", "ml", "jv", "oc", "sm")) {
            for (model in listOf("translategemma:12b", "index-translate:9b")) {
                val severity = SeverityEvaluator.evaluate(model, tag, "en")
                if (severity.state != SeverityState.WARN) continue
                assertNotNull("$tag/$model warning without a cause", severity.cause)
                assertNotNull("$tag/$model warning without a reason", severity.reason)
                assertNotNull("$tag/$model warning without a score", severity.score)
                assertNotNull("$tag/$model warning without a tier", severity.tier)
            }
        }
    }

    @Test
    fun severityIndexCollapsesAliasPairs() {
        SeverityEvaluator.clearCache()
        val index = SeverityEvaluator.severityIndex(
            selectedModelId = "translategemma:12b",
            localeTags = listOf("he", "iw", "zh-Hans", "zh-CN"),
            sourceLocaleTag = "en",
        )
        // iw and he are the same language: one row, keyed by the canonical tag.
        assertEquals(index.keys.count { it.equals("he", ignoreCase = true) }, 1)
        assertTrue(index.containsKey("zh-CN"))
    }

    @Test
    fun renderingFiftyRowsReusesMemoizedVerdictsInsteadOfRecomputing() {
        // D-4/Acceptance: the row renderer must not build a map per row. Measured here by
        // reference equality: a memoised verdict is the *same instance* on the next refresh.
        val tags = de.aarondietz.localizepipe.generated.LanguageRoutingGenerated.all
            .map { it.tag }
            .take(60)
        val first = SeverityEvaluator.severityIndex("translategemma:12b", tags, "en")
        val second = SeverityEvaluator.severityIndex("translategemma:12b", tags, "en")

        assertEquals(first.size, second.size)
        // Alias rows collapse, so compare against the distinct display tags rather than 60.
        val distinct = tags.mapNotNull { LanguageTagResolver.displayTag(it) }.toSet().size
        assertEquals("one entry per distinct language", distinct, first.size)
        for (key in first.keys) {
            assertSame("$key was recomputed on the second refresh", first[key], second[key])
        }

        val single = SeverityEvaluator.evaluate("index-translate:9b", "be", "en")
        assertSame(single, SeverityEvaluator.evaluate("index-translate:9b", "be", "en"))
    }

    @Test
    fun theIndexUsesOneComputationPerLanguage() {
        val tags = listOf("be", "be", "ar", "ar", "am")
        val index = SeverityEvaluator.severityIndex("index-translate:9b", tags, "en")
        assertEquals(3, index.size)
        assertEquals(SeverityState.WARN, index["be"]!!.state)
    }
}
