package de.aarondietz.localizepipe.onboarding

import de.aarondietz.localizepipe.generated.ModelCatalogGenerated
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
    /**
     * @param missingFamilies families the mode wants that are not installed, from
     *   `ModelRouting.feasibility().missingFamilies`
     * @param consideredFamilies how many families the mode actually needs a choice from: 1 for
     *   SPECIFIC, the mode's whole set for a hybrid
     * @param configuredModelMissing SPECIFIC mode with nothing selected — a fact, not a prediction
     */
    fun decide(
        mode: RoutingMode,
        requirements: Requirements,
        memoryAvailableGb: Double?,
        diskAvailableGb: Double?,
        missingFamilies: List<String>,
        consideredFamilies: Int = mode.familyIds.size,
        configuredModelMissing: Boolean = false,
    ): RunDecision {
        if (configuredModelMissing) {
            // Same sentence as the batch path, so one fact does not get two vocabularies.
            return RunDecision.Block("No model selected. Open Settings › LocalizePipe and pick a model.")
        }
        // A hybrid is usable while ANY of its families is installed: per-language routing prefers
        // what is there, so one missing family is not a reason to refuse the whole run. Only a mode
        // with nothing usable at all blocks.
        if (missingFamilies.isNotEmpty() && missingFamilies.size >= consideredFamilies) {
            return RunDecision.Block(
                "${mode.label} needs a model that is not installed: ${describe(missingFamilies)}. " +
                    "Open Settings to download it.",
            )
        }
        val report = requirements.evaluate(memoryAvailableGb, diskAvailableGb)
        if (report.isMet) return RunDecision.Proceed
        return RunDecision.Attempt(describeShortfall(mode, report))
    }

    /**
     * Display names are what the feasibility report carries; the reference is what the user has to
     * paste into Ollama. For `index-translate` those differ — the registry has no such tag, so a
     * message that only says "Index-Translate 9B" sends the user to a 404.
     */
    private fun describe(missingFamilies: List<String>): String =
        missingFamilies.joinToString(", ") { name ->
            val family = ModelCatalogGenerated.families.firstOrNull { it.displayName == name }
            val reference = family?.installReference?.takeIf { it.isNotBlank() } ?: family?.ollamaTag
            if (reference == null) name else "$name ($reference)"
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
