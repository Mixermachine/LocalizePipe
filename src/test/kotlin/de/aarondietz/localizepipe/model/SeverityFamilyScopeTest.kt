package de.aarondietz.localizepipe.model

import de.aarondietz.localizepipe.generated.ModelCatalogGenerated
import de.aarondietz.localizepipe.settings.RoutingMode
import de.aarondietz.localizepipe.translation.ModelRouting
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Which families the severity machine is allowed to reason about, and what wins a tie.
 *
 * The scope used to be a hand-written list of four ids. Deriving it from the catalog keeps a fifth
 * family from being invisible to the RED machinery while being fully visible to routing. The tie
 * rule is the operator's: if quality is equal, run the smaller model.
 */
class SeverityFamilyScopeTest {

    @Test
    fun theScopeIsTheEvaluatedNonDeprecatedCatalog() {
        // If this fails because a fifth family appeared, that is the signal to revisit the RED
        // states — not to edit the expectation quietly.
        val derived = ModelCatalogGenerated.families
            .filter { it.evaluated && !it.deprecated }
            .map { it.familyId }
        assertEquals(
            listOf("translategemma-12b", "index-translate-9b", "translategemma-27b", "index-translate-35b"),
            derived,
        )
        // The unevaluated/deprecated entry must stay outside the scope.
        assertTrue(ModelCatalogGenerated.families.any { it.familyId == "translategemma-4b" && !it.evaluated })
    }

    @Test
    fun aTieBetweenEqualScoringFamiliesResolvesToTheSmallerModel() {
        // ae: both small families are knocked out at harm rate 1.0 (v3 language_failure) — equal quality.
        // The 9B is smaller on disk, so it wins; the export names index-translate-9b too.
        val decision = ModelRouting.effectiveModel(RoutingMode.EXTENDED_HYBRID, "ae", "translategemma-12b")
        val resolved = decision as ModelRouting.Decision.Resolved
        assertEquals("index-translate-9b", resolved.family.familyId)
        assertEquals("NOT_RECOMMENDED", resolved.tier)

        val nine = ModelCatalogGenerated.family("index-translate-9b") ?: error("missing 9b")
        val twelve = ModelCatalogGenerated.family("translategemma-12b") ?: error("missing 12b")
        assertTrue("the tie must pick the smaller model", nine.storageGb < twelve.storageGb)
    }

    @Test
    fun smallHybridNeverConsidersTheHeavyFamilies() {
        // The smaller-model rule only reorders candidates *inside* the mode; it can never promote a
        // heavy family into a mode that excludes them.
        val decision = ModelRouting.effectiveModel(RoutingMode.SMALL_HYBRID, "be", "translategemma-12b")
        if (decision is ModelRouting.Decision.Resolved) {
            assertTrue(
                "small hybrid picked ${decision.family.familyId}",
                decision.family.familyId in ModelCatalogGenerated.smallHybridFamilies,
            )
        }
    }
}
