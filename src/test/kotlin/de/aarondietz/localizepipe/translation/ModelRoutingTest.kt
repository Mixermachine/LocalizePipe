package de.aarondietz.localizepipe.translation

import de.aarondietz.localizepipe.generated.LanguageRoutingGenerated
import de.aarondietz.localizepipe.generated.ModelCatalogGenerated
import de.aarondietz.localizepipe.settings.RoutingMode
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
        // tk-Cyrl has no canonical measurement on either small family (both cells INDETERMINATE): small hybrid
        // must say so, not quietly reach for a 27B.
        val decision = ModelRouting.effectiveModel(RoutingMode.SMALL_HYBRID, "tk-Cyrl", "translategemma-12b")
        assertTrue(decision is ModelRouting.Decision.NotMeasured)
    }

    @Test
    fun extendedHybridNeverPicksAnUnmeasuredHeavyFamily() {
        // heavy-families-contract: heavy families carry no harmRate at this delivery, so extended hybrid
        // resolves from the measured small families only. For be that is 9B GOOD (harm rate 0.0355).
        val decision = ModelRouting.effectiveModel(RoutingMode.EXTENDED_HYBRID, "be", "translategemma-12b")
        assertTrue(decision is ModelRouting.Decision.Resolved)
        val resolved = decision as ModelRouting.Decision.Resolved
        assertTrue("be resolved to an unmeasured family ${resolved.family.familyId}", resolved.family.familyId in smallFamilies)
        assertEquals("index-translate-9b", resolved.family.familyId)
        assertEquals("GOOD", resolved.tier)
        for (language in LanguageRoutingGenerated.all) {
            val d = ModelRouting.effectiveModel(RoutingMode.EXTENDED_HYBRID, language.tag, "translategemma-12b")
            if (d is ModelRouting.Decision.Resolved) {
                assertTrue("${language.tag} resolved to heavy ${d.family.familyId} with heavy families unmeasured", d.family.familyId in smallFamilies)
            }
        }
    }

    @Test
    fun specificModeHonoursTheSelectionEvenWhenTheDataDisagrees() {
        val decision = ModelRouting.effectiveModel(RoutingMode.SPECIFIC, "am", "translategemma-12b")
        assertTrue(decision is ModelRouting.Decision.Resolved)
        assertEquals("translategemma-12b", (decision as ModelRouting.Decision.Resolved).family.familyId)
        // am/12B measures NOT_RECOMMENDED (harm rate 0.2866) while 9B is the better small family; the mode
        // reports the user's selection instead of substituting.
        assertEquals("NOT_RECOMMENDED", decision.tier)
    }

    @Test
    fun specificModeWithoutASelectionIsBlockedNotGuessed() {
        val decision = ModelRouting.effectiveModel(RoutingMode.SPECIFIC, "ar", null)
        assertTrue(decision is ModelRouting.Decision.Blocked)
    }

    @Test
    fun anInstalledButWorseFamilyBeatsABetterUninstalledOneOnlyWhenInstalledIsKnown() {
        // am: both small families measure NOT_RECOMMENDED, with 12B (harm 1092) better than 9B (harm 1103).
        // With 9B installed we take 9B; with an unknown set we take the better measured family. That is the
        // actual invariant, asserted here rather than described.
        val known = ModelRouting.effectiveModel(
            RoutingMode.SMALL_HYBRID, "am", "translategemma-12b",
            InstalledModels.Known(setOf("index-translate:9b")),
        ) as ModelRouting.Decision.Resolved
        val unknown = ModelRouting.effectiveModel(
            RoutingMode.SMALL_HYBRID, "am", "translategemma-12b", InstalledModels.Unknown,
        ) as ModelRouting.Decision.Resolved
        assertEquals("index-translate-9b", known.family.familyId)
        assertEquals("translategemma-12b", unknown.family.familyId)
        assertNotEquals(known.family.familyId, unknown.family.familyId)
    }


    @Test
    fun everyLanguageIsPlannedExactlyOnceAcrossBatchBoundaries() {
        val tags = LanguageRoutingGenerated.all.map { it.tag }
        val plan = ModelRouting.planExecution(
            localeTags = tags,
            mode = RoutingMode.EXTENDED_HYBRID,
            selectedFamilyId = "translategemma-12b",
            installed = InstalledModels.Unknown,
        )
        // 1. A partition, not a filter: every row is planned exactly once.
        assertEquals(tags.size, plan.order.size)
        assertEquals((0 until tags.size).toList().sorted(), plan.order.sorted())
        // 2. All rows of one model are contiguous, so the model is loaded once per batch.
        val callTags = plan.order.map { index ->
            (plan.decisions.getValue(index) as? ModelRouting.Decision.Resolved)?.callTag
        }
        val seen = HashSet<String>()
        var previous: String? = null
        for (tag in callTags) {
            if (tag == null) continue
            if (tag != previous) {
                assertFalse("model $tag appears in two separate batches", tag in seen)
                seen.add(tag)
            }
            previous = tag
        }
        // 3. One unload point per batch, and each names that batch's model.
        assertEquals(seen.size, plan.batchCount)
        assertEquals(callTags.filterNotNull().toSet(), plan.unloadAfter.values.toSet())
        // 4. The unload happens after the LAST row of the batch, never mid-batch.
        for ((rowIndex, tag) in plan.unloadAfter) {
            val position = plan.order.indexOf(rowIndex)
            assertTrue("unload point must not be the first row of a batch", position >= 1)
            assertEquals(tag, callTags[position])
        }
    }

    @Test
    fun unroutableRowsAreDrainedBeforeAnyModelIsLoaded() {
        val plan = ModelRouting.planExecution(
            localeTags = listOf("ar", "", "zz-not-a-language", "be"),
            mode = RoutingMode.SPECIFIC,
            selectedFamilyId = "translategemma-12b",
            installed = InstalledModels.Unknown,
        )
        // Rows that cannot be routed come first, so they never interleave with a resident model.
        val routable = plan.order.filter { plan.decisions.getValue(it) is ModelRouting.Decision.Resolved }
        val unroutable = plan.order.filter { plan.decisions.getValue(it) !is ModelRouting.Decision.Resolved }
        assertEquals(unroutable + routable, plan.order)
        assertTrue(unroutable.isNotEmpty())
        // And they carry no unload point of their own.
        assertTrue(unroutable.none { it in plan.unloadAfter })
    }

    @Test
    fun specificModePlansOneBatchAndUnloadsItAtTheEnd() {
        val plan = ModelRouting.planExecution(
            localeTags = listOf("ar", "be", "hi", "kr"),
            mode = RoutingMode.SPECIFIC,
            selectedFamilyId = "translategemma-12b",
            installed = InstalledModels.Known(setOf("translategemma:12b")),
        )
        assertEquals(1, plan.batchCount)
        assertEquals("translategemma:12b", plan.unloadAfter.values.single())
        // The unload point is the final row, so nothing stays resident after the run.
        assertEquals(plan.order.last(), plan.unloadAfter.keys.single())
    }

    @Test
    fun anEmptyRowSetPlansNoWorkAndNoUnload() {
        val plan = ModelRouting.planExecution(emptyList(), RoutingMode.EXTENDED_HYBRID, null, InstalledModels.Unknown)
        assertTrue(plan.order.isEmpty())
        assertEquals(0, plan.batchCount)
    }

    @Test
    fun installedFamiliesArePreferredButUnknownInstallationDoesNotReorderTheTable() {
        val unknown = ModelRouting.effectiveModel(RoutingMode.SMALL_HYBRID, "am", "translategemma-12b")
        val installedOnly9B = ModelRouting.effectiveModel(
            mode = RoutingMode.SMALL_HYBRID,
            localeTag = "am",
            selectedFamilyId = "translategemma-12b",
            installed = InstalledModels.Known(setOf("index-translate:9b")),
        )
        // am/12B (harm 1092) is better than am/9B (harm 1103) but both are NOT_RECOMMENDED; with 9B installed
        // we still take the installed family rather than pretending a missing model is usable.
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
        val tags = listOf("be", "bg", "kr", "es", "hi", "am")
        val groups = ModelRouting.groupByEffectiveModel(
            items = tags,
            localeTagOf = { it },
            resolve = { ModelRouting.effectiveModel(RoutingMode.EXTENDED_HYBRID, it, "translategemma-12b") },
        )
        assertEquals(tags.size, groups.sumOf { it.second.size })
        assertEquals("a language must appear exactly once", tags.sorted(), groups.flatMap { it.second }.sorted())
        // be resolves 9B while bg resolves 12B; grouping must separate them, so a batch does
        // not toggle residency on every row.
        val beGroups = groups.filter { it.second.contains("be") }
        val bgGroup = groups.first { it.second.contains("bg") }
        assertTrue("be and bg must land in different groups", beGroups.none { it == bgGroup })
        // And the ordering is by family id, so the output is deterministic.
        assertEquals(groups.map { it.first }.sorted(), groups.map { it.first })
    }

    @Test
    fun planBatchesRunTheCheapestModelFirst() {
        // Input is deliberately costlier-first; the plan must reorder by cost, because a batch
        // starts with a load the user waits through. am -> 12B (8.1 GB), az -> 9B (6.4 GB).
        val tags = listOf("am", "az")
        val plan = ModelRouting.planExecution(
            localeTags = tags,
            mode = RoutingMode.EXTENDED_HYBRID,
            selectedFamilyId = "translategemma-12b",
            installed = InstalledModels.Unknown,
        )
        assertEquals(listOf("index-translate:9b", "translategemma:12b"), plan.batches.map { it.callTag })
        // The row order follows the batches, so the unload sequence is the same story.
        assertEquals(plan.batches.flatMap { it.rowIndices }, plan.order)
        assertEquals(listOf("index-translate:9b", "translategemma:12b"), plan.unloadAfter.values.toList())
        assertEquals(plan.order.size, plan.batchPositionByRow.size)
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

        // A file written before modes existed, by a user who had picked a model, migrates to
        // SPECIFIC once on load - the model is never silently dropped from the request.
        val legacy = TranslationSettingsService.TranslationState().apply {
            ollamaModel = "translategemma:12b"
            ollamaModelManuallySelected = true
        }
        fresh.loadState(legacy)
        assertEquals(RoutingMode.SPECIFIC, fresh.routingMode)

        // An explicit mode is stored and wins over the migration. Extended hybrid is hidden from
        // the UI until the heavy families are measured: a stored EXTENDED resolves to Small hybrid.
        fresh.routingMode = RoutingMode.EXTENDED_HYBRID
        assertEquals(RoutingMode.SMALL_HYBRID, fresh.routingMode)
        fresh.routingMode = RoutingMode.SMALL_HYBRID
        assertEquals(RoutingMode.SMALL_HYBRID, fresh.routingMode)
        assertEquals("translategemma:12b", fresh.ollamaModel)
    }

    @Test
    fun aManualLegacyFourBUserIsNotMovedIntoAModeThatExcludesIt() {
        val service = TranslationSettingsService()
        service.loadState(
            TranslationSettingsService.TranslationState().apply {
                ollamaModel = "translategemma:4b"
                ollamaModelManuallySelected = true
            },
        )
        assertEquals(RoutingMode.SPECIFIC, service.routingMode)
        // SPECIFIC's family set is the whole catalog, so a 4B selection is representable.
        assertTrue(RoutingMode.SPECIFIC.familyIds.isNotEmpty())
        assertEquals("translategemma-4b", service.selectedFamilyId())
    }

    @Test
    fun theSelectedFamilyFollowsTheChosenModel() {
        val service = TranslationSettingsService()
        service.ollamaModel = "index-translate:9b"
        assertEquals("index-translate-9b", service.selectedFamilyId())

        service.ollamaModel = "translategemma:27b"
        assertEquals("translategemma-27b", service.selectedFamilyId())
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
