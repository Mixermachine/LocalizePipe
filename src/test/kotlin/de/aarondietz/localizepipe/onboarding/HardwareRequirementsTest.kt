package de.aarondietz.localizepipe.onboarding

import de.aarondietz.localizepipe.generated.ModelCatalogGenerated
import de.aarondietz.localizepipe.settings.RoutingMode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.ceil

/**
 * Phase 0: the requirement numbers the wizard's chips print, and the fact that a missing
 * measurement is never a failure.
 */
class HardwareRequirementsTest {

    @Test
    fun smallHybridDiskIsTheCatalogueSumRoundedUp() {
        val expected = ceil(
            ModelCatalogGenerated.smallHybridFamilies.distinct()
                .sumOf { ModelCatalogGenerated.family(it)?.storageGb ?: 0.0 },
        )

        assertEquals(15.0, HardwareRequirements.forMode(RoutingMode.SMALL_HYBRID).diskGb, 0.0001)
        assertEquals(expected, HardwareRequirements.forMode(RoutingMode.SMALL_HYBRID).diskGb, 0.0001)
    }

    @Test
    fun extendedDiskIsTheCatalogueSumRoundedUp() {
        val expected = ceil(
            ModelCatalogGenerated.extendedHybridFamilies.distinct()
                .sumOf { ModelCatalogGenerated.family(it)?.storageGb ?: 0.0 },
        )

        assertEquals(55.0, HardwareRequirements.forMode(RoutingMode.EXTENDED_HYBRID).diskGb, 0.0001)
        assertEquals(expected, HardwareRequirements.forMode(RoutingMode.EXTENDED_HYBRID).diskGb, 0.0001)
    }

    @Test
    fun memoryIsMeasuredNotSummed() {
        val small = HardwareRequirements.forMode(RoutingMode.SMALL_HYBRID)
        val extended = HardwareRequirements.forMode(RoutingMode.EXTENDED_HYBRID)

        assertEquals(14.0, small.memoryGb, 0.0001)
        assertEquals(30.0, extended.memoryGb, 0.0001)
        // One model is resident at a time, so the requirement must stay far below the sum of the
        // mode's files: 6.4 + 8.1 GB of weights do not need 14.5 GB of RAM.
        assertTrue(extended.memoryGb < extended.diskGb)
    }

    @Test
    fun specificModelRequiresItsOwnFootprint() {
        val requirement = HardwareRequirements.forMode(RoutingMode.SPECIFIC, "translategemma-12b")

        // runtimeGb 8.7 plus 5 GB of headroom, rounded up; disk is that family alone.
        assertEquals(14.0, requirement.memoryGb, 0.0001)
        assertEquals(9.0, requirement.diskGb, 0.0001)
    }

    @Test
    fun specificModelWithoutAChoiceFallsBackToTheFloor() {
        val requirement = HardwareRequirements.forMode(RoutingMode.SPECIFIC, null)

        assertEquals(HardwareRequirements.forMode(RoutingMode.SMALL_HYBRID), requirement)
    }

    @Test
    fun meetsTheBarExactlyIsNotShort() {
        val report = HardwareRequirements.forMode(RoutingMode.SMALL_HYBRID)
            .evaluate(memoryAvailableGb = 14.0, diskAvailableGb = 15.0)

        assertTrue(report.isMet)
        assertTrue(report.axes.isEmpty())
    }

    @Test
    fun eachAxisFailsIndependently() {
        val requirements = HardwareRequirements.forMode(RoutingMode.EXTENDED_HYBRID)

        val memoryOnly = requirements.evaluate(memoryAvailableGb = 16.0, diskAvailableGb = 124.0)
        assertEquals(setOf(Axis.MEMORY), memoryOnly.axes)
        assertEquals(AxisResult.Short(haveGb = 16.0, needGb = 30.0), memoryOnly.memory)
        assertEquals(AxisResult.Met, memoryOnly.disk)

        val diskOnly = requirements.evaluate(memoryAvailableGb = 31.0, diskAvailableGb = 20.0)
        assertEquals(setOf(Axis.DISK), diskOnly.axes)
        assertEquals(AxisResult.Short(haveGb = 20.0, needGb = 55.0), diskOnly.disk)

        val both = requirements.evaluate(memoryAvailableGb = 16.0, diskAvailableGb = 20.0)
        assertEquals(setOf(Axis.MEMORY, Axis.DISK), both.axes)
    }

    @Test
    fun anUnmeasurableAxisIsNeverAFailure() {
        val requirements = HardwareRequirements.forMode(RoutingMode.EXTENDED_HYBRID)

        val unknownDisk = requirements.evaluate(memoryAvailableGb = 31.0, diskAvailableGb = null)
        assertTrue(unknownDisk.isMet)

        val unknownBoth = requirements.evaluate(memoryAvailableGb = null, diskAvailableGb = null)
        assertTrue(unknownBoth.isMet)
    }

    @Test
    fun aKnownShortAxisStillFailsWhenTheOtherIsUnknown() {
        val report = HardwareRequirements.forMode(RoutingMode.EXTENDED_HYBRID)
            .evaluate(memoryAvailableGb = null, diskAvailableGb = 20.0)

        assertFalse(report.isMet)
        assertEquals(setOf(Axis.DISK), report.axes)
    }

    @Test
    fun aDiskThatIsTooSmallIsSaidSoWithNumbers() {
        val report = HardwareRequirements.forMode(RoutingMode.EXTENDED_HYBRID)
            .evaluate(memoryAvailableGb = 31.0, diskAvailableGb = 20.0)

        val note = diskShortNote(report)!!

        // Advice, not a shrug: both numbers are in the sentence, so it answers "how much".
        assertTrue(note, note.contains("20 GB is free"))
        assertTrue(note, note.contains("needs about"))
        assertTrue("the escape hatch must stay", note.contains("one at a time"))
    }

    @Test
    fun aDiskThatFitsSaysNothing() {
        val report = HardwareRequirements.forMode(RoutingMode.SMALL_HYBRID)
            .evaluate(memoryAvailableGb = 31.0, diskAvailableGb = 500.0)

        assertNull(diskShortNote(report))
    }

    @Test
    fun theNoteIsAboutDiskOnly() {
        // Short on RAM is not a reason to talk about disk on the page where models are installed.
        val shortOnMemory = Requirements(memoryGb = 30.0, diskGb = 10.0)
            .evaluate(memoryAvailableGb = 8.0, diskAvailableGb = 500.0)

        assertTrue(shortOnMemory.axes.contains(Axis.MEMORY))
        assertNull(diskShortNote(shortOnMemory))
    }
}
