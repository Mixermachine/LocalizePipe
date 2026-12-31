package de.aarondietz.localizepipe.translation.service

import de.aarondietz.localizepipe.model.RowStatus
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.model.StringEntryRow
import de.aarondietz.localizepipe.settings.RoutingMode
import de.aarondietz.localizepipe.settings.TranslationSettingsService
import de.aarondietz.localizepipe.translation.InstalledModels
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * D18: absence of a measurement must not be treated as more dangerous than a measurement that
 * says the model is bad. Before this the reverse was true: NOT_MEASURED hard-failed the row while
 * a RED_FLOOR language translated happily and was written to disk.
 */
class TranslationPolicyTest {

    @Test
    fun aBelowBarLanguageIsRefusedByDefaultWithAnOverrideHint() {
        val settings = settings()
        val service = LocalAiTranslationService(
            settings,
            installedModelsProvider = { InstalledModels.Unknown },
            sourceLocaleTagProvider = { "en" },
        )

        // 'am' has both small families measured NOT_RECOMMENDED: a RED_FLOOR in small hybrid, and the
        // default policy must refuse it.
        val result = service.translateRows(
            rows = listOf(row("k1", "am")),
            languageSettings = emptyMap(),
            onProgress = { _, _, _ -> },
            shouldCancel = { false },
        )
        val single = result.single()
        assertEquals(RowStatus.ERROR, single.status)
        assertTrue(
            "the refusal must name the override: ${single.message}",
            single.message?.contains("Allow translating below-bar or unmeasured languages") == true,
        )
    }

    @Test
    fun theOverrideLetsTheBelowBarLanguageThroughToTheProvider() {
        val settings = settings()
        settings.setAllowBelowBarTranslationsFromUi(true)
        val service = LocalAiTranslationService(
            settings,
            installedModelsProvider = { InstalledModels.Unknown },
            sourceLocaleTagProvider = { "en" },
        )

        val result = service.translateRows(
            rows = listOf(row("k1", "am")),
            languageSettings = emptyMap(),
            onProgress = { _, _, _ -> },
            shouldCancel = { false },
        )
        // With the override on, the row is no longer refused by policy: it reaches the provider
        // and fails there (nothing is listening in a unit test), which is the correct difference.
        assertTrue(
            "the row must get past the quality gate: ${result.single().message}",
            result.single().message?.contains("Allow translating below-bar or unmeasured languages") != true,
        )
    }

    @Test
    fun anUnmeasurableLanguageIsRefusedByDefaultUnderTheOperatorDecision() {
        val settings = settings()
        val service = LocalAiTranslationService(
            settings,
            installedModelsProvider = { InstalledModels.Unknown },
            sourceLocaleTagProvider = { "en" },
        )

        // tk-Cyrl has no canonical measurement at all (both cells INDETERMINATE). Operator decision
        // red-57-unmeasurable: "cannot measure" is not evidence of adequacy, so it is refused by default.
        val result = service.translateRows(
            rows = listOf(row("k1", "tk-Cyrl")),
            languageSettings = emptyMap(),
            onProgress = { _, _, _ -> },
            shouldCancel = { false },
        )
        val single = result.single()
        assertEquals(RowStatus.ERROR, single.status)
        assertTrue(
            "the refusal must name the override: ${single.message}",
            single.message?.contains("Allow translating below-bar or unmeasured languages") == true,
        )
    }

    @Test
    fun aPartialBelowBarLanguageIsRefusedByDefaultToo() {
        val settings = settings()
        val service = LocalAiTranslationService(
            settings,
            installedModelsProvider = { InstalledModels.Unknown },
            sourceLocaleTagProvider = { "en" },
        )

        // az-Cyrl: only 9B was measured, and it is NOT_RECOMMENDED. The 20 partial RED languages
        // are refused like the floors (operator ruling 2026-12-15).
        val result = service.translateRows(
            rows = listOf(row("k1", "az-Cyrl")),
            languageSettings = emptyMap(),
            onProgress = { _, _, _ -> },
            shouldCancel = { false },
        )
        val single = result.single()
        assertEquals(RowStatus.ERROR, single.status)
        assertTrue(
            "the refusal must name the override: ${single.message}",
            single.message?.contains("Allow translating below-bar or unmeasured languages") == true,
        )
    }

    private fun settings(): TranslationSettingsService = TranslationSettingsService().apply {
        state.routingModeName = RoutingMode.SMALL_HYBRID.name
        state.ollamaModel = "translategemma:12b"
        state.ollamaModelManuallySelected = true
        state.sourceLocaleTag = "en"
    }

    private fun row(id: String, locale: String) = StringEntryRow(
        id = id,
        key = id,
        baseText = "Settings",
        localizedText = null,
        proposedText = null,
        localeTag = locale,
        localeQualifierRaw = locale,
        localeFilePath = null,
        resourceRootPath = "",
        moduleName = null,
        originKind = ResourceKind.ANDROID_RES,
        status = RowStatus.MISSING,
    )
}
