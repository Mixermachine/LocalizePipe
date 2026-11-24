package de.aarondietz.localizepipe.onboarding

import de.aarondietz.localizepipe.settings.RoutingMode

/**
 * Which warning box the page shows. This is the ONLY thing that decides it — a page never derives
 * the box from the failing axes itself, because that is how the earlier drafts ended up showing a
 * mode's numbers inside another mode's box (review 3, blocker 5).
 */
sealed interface Advice {
    /** The selected mode fits, or nothing is measured: no box, and the page says nothing. */
    data object None : Advice

    /**
     * Nothing that fits was found, so the only advice left is the operator's: go back and point at
     * a machine with enough resources. Reachable only when Small Hybrid itself fails.
     */
    data class Operator(val modeId: String, val axes: Set<Axis>) : Advice

    /**
     * The selected mode does not fit but a smaller one does. Names the mode that fits; never names
     * the one that failed as an alternative, because that would be advice to ignore the warning.
     */
    data class ModeNamed(val modeId: String, val axes: Set<Axis>) : Advice
}

object AdvicePolicy {
    /**
     * @param selected the mode the page has selected right now
     * @param selectedReport the report for [selected]'s requirements
     * @param smallHybridReport the report for Small Hybrid, always evaluated as the floor
     */
    fun decide(
        selected: RoutingMode,
        selectedReport: HardwareReport,
        smallHybridReport: HardwareReport,
    ): Advice {
        if (selectedReport.isMet) return Advice.None
        // The floor's report cannot be taken on trust: when Small Hybrid is the selection, its own
        // report IS the floor. Preferring the argument there would let a caller assert "Small fits"
        // while its report says otherwise, and the operator box would appear on a machine that
        // meets the floor (Part 8 invariant).
        val floor = if (selected == RoutingMode.SMALL_HYBRID) selectedReport else smallHybridReport
        // Small Hybrid is the floor (D3): "Small does not fit" is the same condition as "nothing
        // fits", so the only remaining advice is the operator's. This branch is what makes
        // Advice.Operator unreachable while Small Hybrid fits, and ModeAdviceTest asserts it.
        return when {
            selected != RoutingMode.SMALL_HYBRID && floor.isMet ->
                Advice.ModeNamed(modeId = RoutingMode.SMALL_HYBRID.name, axes = selectedReport.axes)

            else -> Advice.Operator(modeId = selected.name, axes = selectedReport.axes)
        }
    }
}
