package de.aarondietz.localizepipe.onboarding

import de.aarondietz.localizepipe.settings.RoutingMode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The box is chosen by [AdvicePolicy] and nothing else. These are the states page 3 has to render,
 * including the one that must be unreachable.
 */
class AdviceTest {

    private val fits = HardwareReport(memory = AxisResult.Met, disk = AxisResult.Met)
    private val shortMemory = HardwareReport(
        memory = AxisResult.Short(haveGb = 16.0, needGb = 30.0),
        disk = AxisResult.Met,
    )
    private val shortBoth = HardwareReport(
        memory = AxisResult.Short(haveGb = 16.0, needGb = 30.0),
        disk = AxisResult.Short(haveGb = 20.0, needGb = 55.0),
    )

    @Test
    fun aFittingModeGetsNoBoxAtAll() {
        assertEquals(
            Advice.None,
            AdvicePolicy.decide(RoutingMode.EXTENDED_HYBRID, selectedReport = fits, smallHybridReport = fits),
        )
    }

    @Test
    fun extendedShortWhileSmallFitsNamesSmall() {
        val advice = AdvicePolicy.decide(
            RoutingMode.EXTENDED_HYBRID,
            selectedReport = shortBoth,
            smallHybridReport = fits,
        )

        assertEquals(
            Advice.ModeNamed(modeId = RoutingMode.SMALL_HYBRID.name, axes = setOf(Axis.MEMORY, Axis.DISK)),
            advice,
        )
    }

    @Test
    fun aFailingSingleModelIsPointedAtSmallHybrid() {
        // A single model that does not fit is still a mode whose need is above Small Hybrid's, so
        // the box names the mode that does fit rather than giving up on the machine.
        val advice = AdvicePolicy.decide(
            RoutingMode.SPECIFIC,
            selectedReport = shortMemory,
            smallHybridReport = fits,
        )

        assertEquals(
            Advice.ModeNamed(modeId = RoutingMode.SMALL_HYBRID.name, axes = setOf(Axis.MEMORY)),
            advice,
        )
    }

    @Test
    fun aFailingSingleModelOnATooSmallMachineGetsTheOperatorBox() {
        val advice = AdvicePolicy.decide(
            RoutingMode.SPECIFIC,
            selectedReport = shortMemory,
            smallHybridReport = shortMemory,
        )

        assertEquals(Advice.Operator(modeId = RoutingMode.SPECIFIC.name, axes = setOf(Axis.MEMORY)), advice)
    }

    @Test
    fun smallFailingIsTheSameConditionAsNothingFitting() {
        val advice = AdvicePolicy.decide(
            RoutingMode.EXTENDED_HYBRID,
            selectedReport = shortBoth,
            smallHybridReport = shortBoth,
        )

        assertEquals(Advice.Operator(modeId = RoutingMode.EXTENDED_HYBRID.name, axes = shortBoth.axes), advice)
    }

    @Test
    fun theOperatorBoxIsUnreachableWhileSmallHybridFits() {
        // Small Hybrid is the floor, so a fitting floor leaves nothing but "use the smaller mode".
        for (mode in listOf(RoutingMode.EXTENDED_HYBRID, RoutingMode.SPECIFIC)) {
            for (report in listOf(shortMemory, shortBoth)) {
                val advice = AdvicePolicy.decide(mode, selectedReport = report, smallHybridReport = fits)
                assertTrue(
                    "operator box leaked for $mode with a fitting Small Hybrid",
                    advice !is Advice.Operator,
                )
            }
        }
    }

    @Test
    fun whenSmallHybridIsSelectedItsOwnReportIsTheFloor() {
        // A caller cannot talk the policy into "Small fits" while Small's own report says it does
        // not: the argument is ignored for that selection, and the operator box is then correct.
        val advice = AdvicePolicy.decide(
            RoutingMode.SMALL_HYBRID,
            selectedReport = shortBoth,
            smallHybridReport = fits,
        )

        assertEquals(Advice.Operator(modeId = RoutingMode.SMALL_HYBRID.name, axes = shortBoth.axes), advice)
    }

    @Test
    fun aNamedModeIsNeverTheOneThatFailed() {
        val advice = AdvicePolicy.decide(
            RoutingMode.EXTENDED_HYBRID,
            selectedReport = shortBoth,
            smallHybridReport = fits,
        )

        assertTrue(advice is Advice.ModeNamed)
        assertTrue((advice as Advice.ModeNamed).modeId != RoutingMode.EXTENDED_HYBRID.name)
    }
}
