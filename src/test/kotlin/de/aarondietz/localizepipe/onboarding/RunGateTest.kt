package de.aarondietz.localizepipe.onboarding

import de.aarondietz.localizepipe.settings.RoutingMode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Phase 2: which runs start. Only an absent model blocks; a short requirement is an attempt with a
 * note, because detection can be wrong and a wrong red mark must never stop the product.
 */
class RunGateTest {

    private val small = HardwareRequirements.forMode(RoutingMode.SMALL_HYBRID)
    private val extended = HardwareRequirements.forMode(RoutingMode.EXTENDED_HYBRID)

    @Test
    fun aMachineThatMeetsTheRequirementJustProceeds() {
        val decision = RunGate.decide(
            RoutingMode.EXTENDED_HYBRID, extended,
            memoryAvailableGb = 30.0, diskAvailableGb = 55.0, missingModels = emptyList(),
        )

        assertEquals(RunDecision.Proceed, decision)
    }

    @Test
    fun anAbsentModelBlocksBecauseItIsAFact() {
        val decision = RunGate.decide(
            RoutingMode.SMALL_HYBRID, small,
            memoryAvailableGb = 64.0, diskAvailableGb = 500.0,
            missingModels = listOf("index-translate:9b"),
        )

        assertTrue(decision is RunDecision.Block)
        assertTrue((decision as RunDecision.Block).message.contains("index-translate:9b"))
    }

    @Test
    fun aShortRequirementAttemptsInsteadOfBlocking() {
        val decision = RunGate.decide(
            RoutingMode.EXTENDED_HYBRID, extended,
            memoryAvailableGb = 16.0, diskAvailableGb = 124.0, missingModels = emptyList(),
        )

        assertTrue("an unmet requirement must not block", decision is RunDecision.Attempt)
    }

    @Test
    fun aMissingModelBlocksEvenWhenTheHardwareIsAlsoShort() {
        // The fact wins over the prediction: the message names the model, not the machine.
        val decision = RunGate.decide(
            RoutingMode.EXTENDED_HYBRID, extended,
            memoryAvailableGb = 16.0, diskAvailableGb = 20.0,
            missingModels = listOf("translategemma:27b"),
        )

        assertTrue(decision is RunDecision.Block)
        assertTrue((decision as RunDecision.Block).message.contains("translategemma:27b"))
    }

    @Test
    fun anUnknownMeasurementAttemptsRatherThanBlocking() {
        val decision = RunGate.decide(
            RoutingMode.EXTENDED_HYBRID, extended,
            memoryAvailableGb = null, diskAvailableGb = null, missingModels = emptyList(),
        )

        assertEquals(RunDecision.Proceed, decision)
    }

    @Test
    fun theNoteNamesOnlyTheAxesThatFailed() {
        val memoryOnly = RunGate.decide(
            RoutingMode.EXTENDED_HYBRID, extended,
            memoryAvailableGb = 16.0, diskAvailableGb = 124.0, missingModels = emptyList(),
        )
        val note = (memoryOnly as RunDecision.Attempt).note
        assertEquals("Extended hybrid needs 30GB RAM (this machine has 16GB)", note)
        assertTrue("a passing axis must not be mentioned", !note.contains("disk"))

        val diskOnly = RunGate.decide(
            RoutingMode.EXTENDED_HYBRID, extended,
            memoryAvailableGb = 64.0, diskAvailableGb = 20.0, missingModels = emptyList(),
        )
        assertEquals(
            "Extended hybrid needs 55GB free disk (20GB are free)",
            (diskOnly as RunDecision.Attempt).note,
        )
    }

    @Test
    fun bothAxesShortProducesOneSentenceWithBoth() {
        val decision = RunGate.decide(
            RoutingMode.EXTENDED_HYBRID, extended,
            memoryAvailableGb = 16.0, diskAvailableGb = 20.0, missingModels = emptyList(),
        )

        assertEquals(
            "Extended hybrid needs 30GB RAM (this machine has 16GB) and 55GB free disk (20GB are free)",
            (decision as RunDecision.Attempt).note,
        )
    }

    @Test
    fun theBoundaryIsInclusiveOnBothAxes() {
        // 13.9 of 14 and 14.9 of 15 are short; exactly 14 / 15 is not.
        val justUnder = RunGate.decide(
            RoutingMode.SMALL_HYBRID, small,
            memoryAvailableGb = 13.9, diskAvailableGb = 14.9, missingModels = emptyList(),
        )
        assertTrue(justUnder is RunDecision.Attempt)

        val exactly = RunGate.decide(
            RoutingMode.SMALL_HYBRID, small,
            memoryAvailableGb = 14.0, diskAvailableGb = 15.0, missingModels = emptyList(),
        )
        assertEquals(RunDecision.Proceed, exactly)
    }
}
