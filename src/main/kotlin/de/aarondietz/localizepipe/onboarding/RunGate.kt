package de.aarondietz.localizepipe.onboarding

import de.aarondietz.localizepipe.settings.RoutingMode

/**
 * Whether a translation run may start.
 *
 * D3 amended 2026-11-20: hardware requirements are ADVICE. Only a missing model blocks, because
 * that is a fact about the machine rather than a prediction about it. An unmet requirement lets the
 * run happen and produces a message afterwards if it fails.
 */
sealed interface RunDecision {
    data object Proceed : RunDecision

    /** Nothing can run: the model is not installed. [message] is what the user is told. */
    data class Block(val message: String) : RunDecision

    /**
     * Start anyway, and have [note] ready in case the run fails. The note names the requirement the
     * machine does not meet, in the same words as the wizard's chips.
     */
    data class Attempt(val note: String) : RunDecision
}

object RunGate {
    fun decide(
        mode: RoutingMode,
        requirements: Requirements,
        memoryAvailableGb: Double?,
        diskAvailableGb: Double?,
        missingModels: List<String>,
    ): RunDecision {
        // A model that is not installed is not a prediction. It is the one true block.
        if (missingModels.isNotEmpty()) {
            return RunDecision.Block("${mode.label} needs a model that is not installed: ${missingModels.joinToString(", ")}")
        }
        val report = requirements.evaluate(memoryAvailableGb, diskAvailableGb)
        if (report.isMet) return RunDecision.Proceed
        return RunDecision.Attempt(describeShortfall(mode, report))
    }

    /**
     * The sentence a failed attempt ends with. Axes are described independently and joined, so a
     * machine that is short on both says both, and one that is short on disk does not mention RAM.
     */
    fun describeShortfall(mode: RoutingMode, report: HardwareReport): String {
        val parts = buildList {
            (report.memory as? AxisResult.Short)?.let { add("${gb(it.needGb)} RAM (this machine has ${gb(it.haveGb)})") }
            (report.disk as? AxisResult.Short)?.let { add("${gb(it.needGb)} free disk (${gb(it.haveGb)} are free)") }
        }
        val need = if (parts.isEmpty()) "its requirements" else parts.joinToString(" and ")
        return "${mode.label} needs $need"
    }

    private fun gb(value: Double): String {
        val whole = value.toLong()
        return if (value == whole.toDouble()) "${whole}GB" else "${value}GB"
    }
}
