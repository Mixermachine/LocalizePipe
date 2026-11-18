package de.aarondietz.localizepipe.translation

import de.aarondietz.localizepipe.generated.LanguageRoutingGenerated
import de.aarondietz.localizepipe.generated.ModelCatalogGenerated
import de.aarondietz.localizepipe.settings.RoutingMode
import de.aarondietz.localizepipe.settings.TranslationProviderType
import de.aarondietz.localizepipe.settings.TranslationSettingsService
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/**
 * Step E acceptance: the modes resolve from the measured table, small hybrid never escalates, and
 * an infeasible mode is refused rather than downgraded.
 */
class ModelRoutingTest {

    private val smallFamilies = setOf("translategemma-12b", "index-translate-9b")
    private val heavyFamilies = setOf("translategemma-27b", "index-translate-35b")

    @Before
    fun reset() {
        de.aarondietz.localizepipe.model.SeverityEvaluator.clearCache()
    }

    @Test
    fun smallHybridNeverSelectsAHeavyFamilyForAnyLanguage() {
        var resolved = 0
        for (language in LanguageRoutingGenerated.all) {
            val decision = ModelRouting.effectiveModel(
                mode = RoutingMode.SMALL_HYBRID,
                localeTag = language.tag,
                selectedFamilyId = "translategemma-12b",
            )
            if (decision is ModelRouting.Decision.Resolved) {
                resolved++
                assertTrue(
                    "${language.tag} resolved to a heavy family in small hybrid",
                    decision.family.familyId in smallFamilies,
                )
            }
        }
        // The set is not empty, so the assertion above has real coverage.
        assertTrue("small hybrid resolved almost nothing: $resolved", resolved > 100)
    }

    @Test
    fun smallHybridReturnsNotMeasuredRatherThanEscalating() {
        // de has no shipped-configuration measurement at all: small hybrid must say so, not quietly
        // reach for a 27B.
        val decision = ModelRouting.effectiveModel(RoutingMode.SMALL_HYBRID, "de", "translategemma-12b")
        assertTrue(decision is ModelRouting.Decision.NotMeasured)
    }

    @Test
    fun extendedHybridMayUseAHeavyFamilyAndSaysWhich() {
        val decision = ModelRouting.effectiveModel(RoutingMode.EXTENDED_HYBRID, "be", "translategemma-12b")
        assertTrue(decision is ModelRouting.Decision.Resolved)
        val resolved = decision as ModelRouting.Decision.Resolved
        // be: small families are knocked out, 27B measures 8.44 GOOD.
        assertTrue("be should reach a heavy family in extended hybrid", resolved.family.familyId in heavyFamilies)
        assertEquals("GOOD", resolved.tier)
    }

    @Test
    fun specificModeHonoursTheSelectionEvenWhenTheDataDisagrees() {
        val decision = ModelRouting.effectiveModel(RoutingMode.SPECIFIC, "ar", "index-translate-9b")
        assertTrue(decision is ModelRouting.Decision.Resolved)
        assertEquals("index-translate-9b", (decision as ModelRouting.Decision.Resolved).family.familyId)
        // ar/9B is knocked out at 8.53; the mode reports it instead of substituting.
        assertEquals("NOT_RECOMMENDED", decision.tier)
    }

    @Test
    fun specificModeWithoutASelectionIsBlockedNotGuessed() {
        val decision = ModelRouting.effectiveModel(RoutingMode.SPECIFIC, "ar", null)
        assertTrue(decision is ModelRouting.Decision.Blocked)
    }

    @Test
    fun anInstalledButWorseFamilyBeatsABetterUninstalledOneOnlyWhenInstalledIsKnown() {
        // ar: 12B is EXCELLENT 9.06, 9B is knocked out. With 9B installed we take 9B; with an
        // unknown set we take the better measured family. That is the actual invariant, asserted
        // here rather than described.
        val known = ModelRouting.effectiveModel(
            RoutingMode.SMALL_HYBRID, "ar", "translategemma-12b",
            InstalledModels.Known(setOf("index-translate:9b")),
        ) as ModelRouting.Decision.Resolved
        val unknown = ModelRouting.effectiveModel(
            RoutingMode.SMALL_HYBRID, "ar", "translategemma-12b", InstalledModels.Unknown,
        ) as ModelRouting.Decision.Resolved
        assertEquals("index-translate-9b", known.family.familyId)
        assertEquals("translategemma-12b", unknown.family.familyId)
        assertNotEquals(known.family.familyId, unknown.family.familyId)
    }

    @Test
    fun installedFamiliesArePreferredButUnknownInstallationDoesNotReorderTheTable() {
        val unknown = ModelRouting.effectiveModel(RoutingMode.SMALL_HYBRID, "ar", "translategemma-12b")
        val installedOnly9B = ModelRouting.effectiveModel(
            mode = RoutingMode.SMALL_HYBRID,
            localeTag = "ar",
            selectedFamilyId = "translategemma-12b",
            installed = InstalledModels.Known(setOf("index-translate:9b")),
        )
        // ar/12B is EXCELLENT 9.06 and ar/9B is knocked out; with 9B installed we still take the
        // installed family rather than pretending a missing model is usable.
        assertEquals("translategemma-12b", (unknown as ModelRouting.Decision.Resolved).family.familyId)
        assertEquals("index-translate-9b", (installedOnly9B as ModelRouting.Decision.Resolved).family.familyId)
    }

    @Test
    fun aNineBMachineCanActuallyUseSpecificNineB() {
        // D9, and gate review 7 finding 2: SPECIFIC must be judged on the SELECTED family, not on
        // the whole catalog. A 12 GB machine with 9B selected is feasible, full stop.
        val feasibility = ModelRouting.feasibility(
            mode = RoutingMode.SPECIFIC,
            installed = InstalledModels.Known(setOf("index-translate:9b")),
            freeDiskGb = 100,
            totalRamGb = 12,
            selectedFamilyId = "index-translate-9b",
        )
        assertTrue("12 GB with 9B selected must be feasible: ${feasibility.detail}", feasibility.feasible)
        assertEquals(6.4, feasibility.storageGb, 0.001)
        assertTrue(feasibility.missingFamilies.isEmpty())
    }

    @Test
    fun specificModeWithoutASelectionIsInfeasibleWithAPickOneMessage() {
        val feasibility = ModelRouting.feasibility(
            mode = RoutingMode.SPECIFIC,
            installed = InstalledModels.Unknown,
            freeDiskGb = 100,
            totalRamGb = 64,
            selectedFamilyId = null,
        )
        assertFalse(feasibility.feasible)
        assertTrue(feasibility.detail.contains("no model is selected"))
    }

    @Test
    fun theNineBAlternativeIsOnlyOfferedWhenItActuallyFits() {
        // 20 GB cannot run the 27B the user selected; 9B fits and should be named.
        val big = ModelRouting.feasibility(
            mode = RoutingMode.SPECIFIC,
            installed = InstalledModels.Unknown,
            freeDiskGb = 100,
            totalRamGb = 20,
            selectedFamilyId = "translategemma-27b",
        )
        assertFalse(big.feasible)
        assertTrue(big.detail.contains("Index-Translate 9B"))

        // 4 GB cannot run 9B either, so the evaluator must not claim it can.
        val tiny = ModelRouting.feasibility(
            mode = RoutingMode.SPECIFIC,
            installed = InstalledModels.Unknown,
            freeDiskGb = 100,
            totalRamGb = 4,
            selectedFamilyId = "translategemma-27b",
        )
        assertFalse(tiny.feasible)
        assertFalse("4 GB cannot run a 6.4 GB model; do not promise it", tiny.detail.contains("is a valid specific-model choice"))
    }

    @Test
    fun unknownRamOrDiskIsNotTreatedAsSufficient() {
        val noRam = ModelRouting.feasibility(RoutingMode.SMALL_HYBRID, InstalledModels.Unknown, 500, null)
        assertFalse("unknown RAM must not pass feasibility", noRam.feasible)
        val noDisk = ModelRouting.feasibility(RoutingMode.SMALL_HYBRID, InstalledModels.Unknown, null, 64)
        assertFalse("unknown free disk must not pass feasibility", noDisk.feasible)
    }

    @Test
    fun aGenerousMachineIsFeasibleInEveryMode() {
        for (mode in RoutingMode.entries) {
            val feasibility = ModelRouting.feasibility(
                mode = mode,
                installed = InstalledModels.Known(emptySet()),
                freeDiskGb = 1000,
                totalRamGb = 128,
                // SPECIFIC is judged on the selected family, so it needs one to be feasible at all.
                selectedFamilyId = if (mode == RoutingMode.SPECIFIC) "translategemma-12b" else null,
            )
            assertTrue("$mode should be feasible on a 128 GB machine: ${feasibility.detail}", feasibility.feasible)
        }
    }

    @Test
    fun unreachableOllamaDoesNotMakeEveryModeInfeasible() {
        // UNKNOWN must not degrade into "nothing installed".
        val known = ModelRouting.feasibility(RoutingMode.SMALL_HYBRID, InstalledModels.Known(emptySet()), 1000, 128)
        val unknown = ModelRouting.feasibility(RoutingMode.SMALL_HYBRID, InstalledModels.Unknown, 1000, 128)
        assertTrue(unknown.feasible)
        assertTrue(known.missingFamilies.isNotEmpty())
        assertTrue(unknown.missingFamilies.isEmpty())
    }

    @Test
    fun residencyGroupingKeepsOneFamilyPerGroupAndActuallyReorders() {
        // Gate review 7 called the previous assertions vacuous: they followed from the map's
        // construction. This one names the families and checks the interleaved input is grouped.
        val tags = listOf("be", "ar", "kr", "es", "hi", "am")
        val groups = ModelRouting.groupByEffectiveModel(
            items = tags,
            localeTagOf = { it },
            resolve = { ModelRouting.effectiveModel(RoutingMode.EXTENDED_HYBRID, it, "translategemma-12b") },
        )
        assertEquals(tags.size, groups.sumOf { it.second.size })
        assertEquals("a language must appear exactly once", tags.sorted(), groups.flatMap { it.second }.sorted())
        // be needs a heavy family while ar does not; grouping must separate them, so a batch does
        // not toggle residency on every row.
        val heavyGroups = groups.filter { it.second.contains("be") }
        val arGroup = groups.first { it.second.contains("ar") }
        assertTrue("be and ar must land in different groups", heavyGroups.none { it == arGroup })
        // And the ordering is by family id, so the output is deterministic.
        assertEquals(groups.map { it.first }.sorted(), groups.map { it.first })
    }

    @Test
    fun modeFamilySetsMatchTheCatalogAndNeverIncludeADeprecatedFamily() {
        for (mode in RoutingMode.entries) {
            for (familyId in mode.familyIds) {
                val family = ModelCatalogGenerated.family(familyId)
                assertNotNull("$mode references unknown family $familyId", family)
                assertFalse("$mode references deprecated $familyId", family!!.deprecated)
            }
        }
        // Check the DATA, not the enum's own definition of itself.
        assertTrue(
            "small hybrid family list must contain no heavy family",
            RoutingMode.SMALL_HYBRID.familyIds.none { it in heavyFamilies },
        )
    }

    @Test
    fun routingModePersistsAndMigratesAManualUserToSpecific() {
        val fresh = TranslationSettingsService()
        // Nothing stored and no manual flag: the recommended default.
        assertEquals(RoutingMode.SMALL_HYBRID, fresh.routingMode)

        // A manual model choice written before modes existed migrates to SPECIFIC, model unchanged.
        fresh.ollamaModel = "translategemma:12b"
        assertEquals(RoutingMode.SPECIFIC, fresh.routingMode)

        // An explicit mode is stored and wins over the migration heuristic.
        fresh.routingMode = RoutingMode.EXTENDED_HYBRID
        assertEquals(RoutingMode.EXTENDED_HYBRID, fresh.routingMode)
        fresh.routingMode = RoutingMode.SMALL_HYBRID
        assertEquals(RoutingMode.SMALL_HYBRID, fresh.routingMode)
        assertEquals("translategemma:12b", fresh.ollamaModel)
    }

    @Test
    fun aManualLegacyFourBUserIsNotMovedIntoAModeThatExcludesIt() {
        val service = TranslationSettingsService()
        service.ollamaModel = "translategemma:4b"
        assertEquals(RoutingMode.SPECIFIC, service.routingMode)
        // SPECIFIC's family set is the whole catalog, so a 4B selection is representable.
        assertTrue(RoutingMode.SPECIFIC.familyIds.isNotEmpty())
        assertEquals("translategemma-4b", service.selectedFamilyId())
    }

    @Test
    fun providerSwitchDoesNotHideTheSelectedFamily() {
        val service = TranslationSettingsService()
        service.ollamaModel = "index-translate:9b"
        assertEquals("index-translate-9b", service.selectedFamilyId())
        service.huggingFaceModel = "google/translategemma-27b-it"
        service.toggleProvider()
        assertEquals("translategemma-27b", service.selectedFamilyId())
        assertNotEquals(TranslationProviderType.OLLAMA, service.providerType)
    }

    @Test
    fun decisionReasonsAreAlwaysPresent() {
        for (mode in RoutingMode.entries) {
            for (tag in listOf("ar", "be", "de", "am", "aa")) {
                val decision = ModelRouting.effectiveModel(mode, tag, "translategemma-12b")
                when (decision) {
                    is ModelRouting.Decision.Resolved -> assertTrue(decision.reason.isNotBlank())
                    is ModelRouting.Decision.NotMeasured -> assertTrue(decision.reason.isNotBlank())
                    is ModelRouting.Decision.Blocked -> assertTrue(decision.reason.isNotBlank())
                }
            }
        }
    }

    @Test
    fun unknownTagsAreNotMeasured() {
        val decision = ModelRouting.effectiveModel(RoutingMode.SMALL_HYBRID, "xx-YY", "translategemma-12b")
        assertTrue(decision is ModelRouting.Decision.NotMeasured)
        assertNotNull((decision as ModelRouting.Decision.NotMeasured).reason)
        assertNull(ModelRouting.effectiveModel(RoutingMode.SMALL_HYBRID, null, null) as? ModelRouting.Decision.Resolved)
    }
}
