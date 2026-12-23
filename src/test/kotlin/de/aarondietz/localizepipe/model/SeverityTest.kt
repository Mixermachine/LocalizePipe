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
    fun aKnockedOutLanguageOnNineBIsAWarningWithTheKnockoutReason() {
        // aa/9B is a v3 language_failure knockout: NOT_RECOMMENDED at harm rate 1.0, with the
        // exporter's knockout reason; aa/12B has no baseline measurement at all.
        val severity = SeverityEvaluator.evaluate(
            selectedModelId = "index-translate:9b",
            localeTag = "aa",
            sourceLocaleTag = "en",
        )
        assertEquals(SeverityState.WARN, severity.state)
        assertEquals(GeneratedTier.NOT_RECOMMENDED, severity.tier)
        assertEquals(SeverityCause.KNOCKOUT, severity.cause)
        assertEquals(1.0, severity.harmRate!!, 0.0001)
        assertNotNull(severity.reason)
        assertTrue(
            "reason must name the knockout, was: ${severity.reason}",
            severity.reason!!.contains("language_failure"),
        )
        val unmeasured = SeverityEvaluator.evaluate("translategemma:12b", "aa", "en")
        assertEquals(SeverityState.NOT_MEASURED, unmeasured.state)
        assertNull(unmeasured.tier)
    }

    @Test
    fun arabicOnTwelveBIsHintBecauseNineBIsBetter() {
        val severity = SeverityEvaluator.evaluate("translategemma:12b", "ar", "en")
        assertEquals(SeverityState.HINT, severity.state)
        assertEquals(GeneratedTier.GOOD, severity.tier)
        assertEquals(0.026591, severity.harmRate!!, 0.0001)
        assertEquals("index-translate-9b", severity.betterFamilyId)
    }

    @Test
    fun severityIsModelRelativeNotLanguageFixed() {
        // az-Cyrl/12B was never measured; az-Cyrl/9B is measured NOT_RECOMMENDED. Same language, two answers.
        val onTwelveB = SeverityEvaluator.evaluate("translategemma:12b", "az-Cyrl", "en")
        assertEquals(SeverityState.NOT_MEASURED, onTwelveB.state)
        assertNull(onTwelveB.tier)

        val onNineB = SeverityEvaluator.evaluate("index-translate:9b", "az-Cyrl", "en")
        assertEquals(SeverityState.WARN, onNineB.state)
        assertEquals(0.821136, onNineB.harmRate!!, 0.0001)
        assertEquals(SeverityCause.SCORE, onNineB.cause)
    }

    @Test
    fun theConfiguredSourceLanguageIsNeverGraded() {
        // D-2: a project whose source is German shows no severity for German, whatever `en`
        // says in the export.
        val asTarget = SeverityEvaluator.evaluate("translategemma:12b", "de", "en")
        val asSource = SeverityEvaluator.evaluate("translategemma:12b", "de", "de")
        assertEquals(SeverityState.NOT_MEASURED, asSource.state)
        assertFalse("source tag must not be graded", asSource.harmRate != null)
        // de is measured as a target now (12B GOOD, 9B better), so as a target it is a HINT, never silent.
        assertEquals(SeverityState.HINT, asTarget.state)
        assertEquals("index-translate-9b", asTarget.betterFamilyId)
        // A language with no measurement at all stays NOT_MEASURED in both roles.
        assertEquals(SeverityState.NOT_MEASURED, SeverityEvaluator.evaluate("translategemma:12b", "tk-Cyrl", "en").state)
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
        // de/12B measures GOOD (0.0534) while de/9B measures EXCELLENT (0.0030): the hint points at 9B
        // without asserting that it is installed.
        val hint = SeverityEvaluator.evaluate("translategemma:12b", "de", "en")
        assertEquals(SeverityState.HINT, hint.state)
        assertEquals("index-translate-9b", hint.betterFamilyId)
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
    fun aKnockedOutCellIsNeverNamedAsTheBetterFamily() {
        // li: 12B measures ACCEPTABLE (0.0948, below GOOD -> WARN by score), 9B is knocked out
        // (language_failure). The better-tier 12B is not told 9B is better, and the warning on 9B points at 12B.
        val onTwelveB = SeverityEvaluator.evaluate("translategemma:12b", "li", "en")
        assertEquals(SeverityState.WARN, onTwelveB.state)
        assertEquals(GeneratedTier.ACCEPTABLE, onTwelveB.tier)
        assertEquals(SeverityCause.SCORE, onTwelveB.cause)
        assertNull(onTwelveB.betterFamilyId)
        val onNineB = SeverityEvaluator.evaluate("index-translate:9b", "li", "en")
        assertEquals(SeverityState.WARN, onNineB.state)
        assertEquals(GeneratedTier.NOT_RECOMMENDED, onNineB.tier)
        assertEquals(SeverityCause.KNOCKOUT, onNineB.cause)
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
                assertNotNull("$tag/$model warning without a score", severity.harmRate)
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
        assertEquals(SeverityState.WARN, index["am"]!!.state)
    }
}
