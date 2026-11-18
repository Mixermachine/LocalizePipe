package de.aarondietz.localizepipe.translation

import de.aarondietz.localizepipe.generated.GeneratedEvidence
import de.aarondietz.localizepipe.generated.GeneratedModelFamily
import de.aarondietz.localizepipe.generated.GeneratedTier
import de.aarondietz.localizepipe.generated.ModelCatalogGenerated
import de.aarondietz.localizepipe.model.LanguageTagResolver
import de.aarondietz.localizepipe.settings.RoutingMode

/**
 * Which model is installed, as far as we can tell.
 *
 * `UNKNOWN` is a first-class state (E-2): Ollama being unreachable must not look like "nothing is
 * installed", or every mode would become infeasible and the user would be told to install
 * everything again.
 */
sealed class InstalledModels {
    data class Known(val references: Set<String>) : InstalledModels() {
        fun hasAnyOf(family: GeneratedModelFamily): Boolean =
            references.contains(family.ollamaTag) || family.aliases.any { references.contains(it) }
    }

    object Unknown : InstalledModels()

    fun isInstalled(family: GeneratedModelFamily): Boolean? = when (this) {
        is Known -> hasAnyOf(family)
        Unknown -> null
    }
}

/**
 * Resolution and feasibility for the three routing modes (D1/D3/D9, steps E and F).
 *
 * Every decision names the reason it was made, because a blocked or downgraded translation has to
 * explain itself rather than quietly use a different model.
 */
object ModelRouting {

    enum class TierRank { EXCELLENT, GOOD, ACCEPTABLE, NOT_RECOMMENDED }

    sealed class Decision {
        data class Resolved(
            val family: GeneratedModelFamily,
            val score: Double?,
            val tier: String,
            val installed: Boolean?,
            val reason: String,
        ) : Decision()

        /** No family in this mode's set was measured for the language. Never a fallback. */
        data class NotMeasured(val reason: String) : Decision()

        /** The mode cannot be used on this machine at all. Translation is refused, not downgraded. */
        data class Blocked(val reason: String) : Decision()
    }

    data class Feasibility(
        val mode: RoutingMode,
        val feasible: Boolean,
        val storageGb: Double,
        val requiredRamGb: Double,
        val missingFamilies: List<String>,
        val detail: String,
    )

    private fun rankOf(tier: GeneratedTier): Int = when (tier) {
        GeneratedTier.EXCELLENT -> 3
        GeneratedTier.GOOD -> 2
        GeneratedTier.ACCEPTABLE -> 1
        GeneratedTier.NOT_RECOMMENDED, GeneratedTier.NOT_EVALUATED -> 0
    }

    /**
     * E-3: resolve the model for one language.
     *
     * `SPECIFIC` returns the user's family whatever the data says — it is their explicit choice.
     * The hybrids prefer a language/family pair that is actually installed, but they never leave
     * their allowed set and never substitute a family the table does not name.
     */
    fun effectiveModel(
        mode: RoutingMode,
        localeTag: String?,
        selectedFamilyId: String?,
        installed: InstalledModels = InstalledModels.Unknown,
    ): Decision {
        val language = LanguageTagResolver.language(localeTag)
            ?: return Decision.NotMeasured("no evaluated data for ${localeTag ?: "this language"}")

        if (mode == RoutingMode.SPECIFIC) {
            val familyId = selectedFamilyId
                ?: return Decision.Blocked("no model is selected")
            val family = ModelCatalogGenerated.family(familyId)
                ?: return Decision.Blocked("the selected model is not in the evaluated catalog")
            val cell = language.cell(family.familyId)
            return Decision.Resolved(
                family = family,
                score = cell?.score,
                tier = cell?.tier?.name ?: "NOT_EVALUATED",
                installed = installed.isInstalled(family),
                reason = when {
                    cell == null || cell.evidence != GeneratedEvidence.MEASURED ->
                        "${family.displayName} was never measured for this language"
                    else -> "selected model"
                },
            )
        }

        val candidates = mode.familyIds.mapNotNull { familyId ->
            val family = ModelCatalogGenerated.family(familyId) ?: return@mapNotNull null
            if (family.deprecated) return@mapNotNull null
            val cell = language.cell(familyId) ?: return@mapNotNull null
            if (cell.evidence != GeneratedEvidence.MEASURED || cell.score == null) return@mapNotNull null
            Triple(family, cell.score, cell.tier)
        }

        if (candidates.isEmpty()) {
            return Decision.NotMeasured(
                "no measured model in ${mode.label} for this language" +
                    if (mode == RoutingMode.SMALL_HYBRID) " (small hybrid never escalates)" else "",
            )
        }

        // Prefer an installed family, then the best measured one. Unknown installation is not a
        // preference either way: it must not reorder the table.
        val installedCandidates = candidates.filter { installed.isInstalled(it.first) == true }
        val pool = installedCandidates.ifEmpty { candidates }
        val best = pool.maxWithOrNull(
            compareBy<Triple<GeneratedModelFamily, Double, GeneratedTier>> { rankOf(it.third) }
                .thenBy { it.second }
                .thenByDescending { it.first.storageGb },
        ) ?: pool.first()

        return Decision.Resolved(
            family = best.first,
            score = best.second,
            tier = best.third.name,
            installed = installed.isInstalled(best.first),
            reason = if (installedCandidates.isNotEmpty()) "best measured installed model" else "best measured model",
        )
    }

    /**
     * E-7/D9: feasibility is about the mode's family set, not about `recommendedSize()`.
     *
     * Storage is the sum of the families the mode can pick (they must all be available on disk
     * eventually). Runtime requirement follows the residency policy chosen in E-5: rows are
     * **grouped by effective model**, so at most one family is resident at a time and the RAM
     * requirement is therefore the largest single family in the set, not their sum.
     */
    fun feasibility(
        mode: RoutingMode,
        installed: InstalledModels,
        freeDiskGb: Long?,
        totalRamGb: Long?,
    ): Feasibility {
        val families = mode.familyIds.mapNotNull { ModelCatalogGenerated.family(it) }.filter { !it.deprecated }
        if (families.isEmpty()) {
            return Feasibility(mode, false, 0.0, 0.0, emptyList(), "no families configured for this mode")
        }
        val storage = families.sumOf { it.storageGb }
        val requiredRam = families.maxOf { it.runtimeGb ?: it.storageGb }

        val missing = when (installed) {
            is InstalledModels.Known -> families.filter { !installed.hasAnyOf(it) }.map { it.displayName }
            // Unreachable Ollama is not an installed-model verdict.
            InstalledModels.Unknown -> emptyList()
        }

        val diskProblem = when {
            freeDiskGb == null -> "free disk space could not be detected"
            missing.isEmpty() -> null
            freeDiskGb < storage -> "this mode needs about ${fmt(storage)} GB of storage and $freeDiskGb GB is free"
            else -> null
        }
        val ramProblem = when {
            totalRamGb == null -> "system RAM could not be detected"
            totalRamGb < requiredRam -> "this mode needs about ${fmt(requiredRam)} GB of RAM and $totalRamGb GB was detected"
            else -> null
        }

        val detail = when {
            mode == RoutingMode.SPECIFIC && ramProblem != null ->
                "$ramProblem. A 9B model (6.4 GB) is a valid specific-model choice on this machine."
            diskProblem != null -> diskProblem
            ramProblem != null -> ramProblem
            missing.isNotEmpty() -> "not installed yet: ${missing.joinToString(", ")}"
            else -> "ready"
        }
        val feasible = diskProblem == null && ramProblem == null
        return Feasibility(mode, feasible, storage, requiredRam, missing, detail)
    }

    /**
     * E-5 residency policy: group rows by the model they will use, so a batch never needs two
     * families resident at once.
     */
    fun <T> groupByEffectiveModel(
        items: List<T>,
        localeTagOf: (T) -> String,
        resolve: (String) -> Decision,
    ): List<Pair<String, List<T>>> {
        val byFamily = LinkedHashMap<String, MutableList<T>>()
        for (item in items) {
            val decision = resolve(localeTagOf(item))
            val key = (decision as? Decision.Resolved)?.family?.familyId ?: UNRESOLVED_KEY
            byFamily.getOrPut(key) { mutableListOf() }.add(item)
        }
        return byFamily.entries.sortedBy { it.key }.map { it.key to it.value.toList() }
    }

    const val UNRESOLVED_KEY = "(unresolved)"

    private fun fmt(value: Double): String =
        if (value % 1.0 == 0.0) value.toInt().toString() else String.format(java.util.Locale.ROOT, "%.1f", value)
}
