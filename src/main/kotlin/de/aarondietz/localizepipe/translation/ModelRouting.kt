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
        private val ordered: List<String> = references.toList()
        /** Normalized references: lower-case, `hf.co/` stripped, so HF pulls match their repo id. */
        private val normalized: List<String> = ordered.map { normalize(it) }

        /**
         * The concrete reference that satisfies [family], or null.
         *
         * Exact equality was not enough: a real Ollama install reports `index-translate:9b-opt`,
         * `hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M` and similar, and calling those "not
         * installed" made the plugin print a false install hint, skip installed-preference, and
         * claim an upgrade was available on a machine that already had the better model.
         */
        fun resolveReference(family: GeneratedModelFamily): String? {
            ordered.firstOrNull { it == family.ollamaTag }?.let { return it }
            family.aliases.firstOrNull { ordered.contains(it) }?.let { return it }
            ordered.firstOrNull { it == "${family.ollamaTag}-opt" }?.let { return it }

            val repo = family.hfRepoId?.let { normalize(it) }
            val tag = normalize(family.ollamaTag)
            for (index in normalized.indices) {
                val reference = normalized[index]
                if (reference == tag) return ordered[index]
                if (repo != null && (reference == repo || reference.startsWith("$repo:"))) return ordered[index]
                // A derived variant of the same tag, e.g. `translategemma:12b-opt`.
                if (reference == "$tag-opt") return ordered[index]
            }
            return null
        }

        fun hasAnyOf(family: GeneratedModelFamily): Boolean = resolveReference(family) != null

        private fun normalize(reference: String): String =
            reference.trim().lowercase().removePrefix("hf.co/")
    }

    object Unknown : InstalledModels()

    fun isInstalled(family: GeneratedModelFamily): Boolean? = when (this) {
        is Known -> hasAnyOf(family)
        Unknown -> null
    }

    /** The tag to actually call, which is the installed variant when one exists. */
    fun tagFor(family: GeneratedModelFamily): String = when (this) {
        is Known -> resolveReference(family) ?: family.ollamaTag
        Unknown -> family.ollamaTag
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
            /** Concrete Ollama tag to call, which is the installed variant when it differs. */
            val callTag: String = family.ollamaTag,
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
            // No measurement is not a quality verdict: return NotMeasured rather than a Resolved
            // carrying NOT_EVALUATED, which the severity machine would have turned into a RED
            // "below the accepted quality bar (score —)" (gate review 7, finding 7).
            if (cell == null || cell.evidence != GeneratedEvidence.MEASURED || cell.score == null) {
                return Decision.NotMeasured("${family.displayName} was never measured for this language")
            }
            return Decision.Resolved(
                family = family,
                score = cell.score,
                tier = cell.tier.name,
                installed = installed.isInstalled(family),
                reason = "selected model",
                callTag = installed.tagFor(family),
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
        // Tier, then score, then the SMALLEST family: on a tie the cheaper model is the right
        // default for a hybrid, and it is what keeps residency comfortable.
        // `pool` is non-empty because `candidates.isEmpty()` returned above, so maxWith cannot throw.
        val best = pool.maxWith(
            compareBy<Triple<GeneratedModelFamily, Double, GeneratedTier>> { rankOf(it.third) }
                .thenBy { it.second }
                .thenByDescending { it.first.storageGb },
        )

        return Decision.Resolved(
            family = best.first,
            score = best.second,
            tier = best.third.name,
            installed = installed.isInstalled(best.first),
            reason = if (installedCandidates.isNotEmpty()) "best measured installed model" else "best measured model",
            callTag = installed.tagFor(best.first),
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
        selectedFamilyId: String? = null,
    ): Feasibility {
        // SPECIFIC is the mode where the user chose one model: measuring it against the whole
        // catalog made a 12 GB machine "infeasible" for a 6.4 GB model it can run perfectly well
        // (gate review 7, finding 2). Only the selected family counts.
        val familyIds = when (mode) {
            RoutingMode.SPECIFIC -> selectedFamilyId?.let { listOf(it) } ?: emptyList()
            else -> mode.familyIds
        }
        if (familyIds.isEmpty()) {
            return Feasibility(
                mode, false, 0.0, 0.0, emptyList(),
                "no model is selected; pick one in the provider settings",
            )
        }
        val families = familyIds.mapNotNull { ModelCatalogGenerated.family(it) }.filter { !it.deprecated }
        if (families.isEmpty()) {
            return Feasibility(mode, false, 0.0, 0.0, emptyList(), "the selected model is not in the evaluated catalog")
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

        // Only offer the alternative when it is genuinely cheaper than what was asked for.
        val alternative = ModelCatalogGenerated.family(SMALL_ALTERNATIVE_FAMILY_ID)
        val alternativeRam = alternative?.let { it.runtimeGb ?: it.storageGb }
        val offerAlternative = mode == RoutingMode.SPECIFIC &&
            ramProblem != null &&
            alternative != null &&
            alternativeRam != null &&
            (totalRamGb == null || totalRamGb >= alternativeRam)

        val detail = when {
            offerAlternative ->
                "$ramProblem. ${alternative!!.displayName} (${fmt(alternative.storageGb)} GB storage, " +
                    "about ${fmt(alternativeRam!!)} GB RAM) is a valid specific-model choice on this machine."
            diskProblem != null -> diskProblem
            ramProblem != null -> ramProblem
            missing.isNotEmpty() -> "not installed yet: ${missing.joinToString(", ")}"
            else -> "ready"
        }
        val feasible = diskProblem == null && ramProblem == null
        return Feasibility(mode, feasible, storage, requiredRam, missing, detail)
    }

    /**
     * Tag to use when nothing in the mode was measured for a language.
     *
     * A language with no measurement is an absence of evidence, not evidence of failure, so it
     * must not be harder to translate than a language the data says is bad. The caller decides
     * whether to use this; the routing table itself still reports "not measured".
     */
    fun fallbackTag(
        mode: RoutingMode,
        selectedFamilyId: String?,
        installed: InstalledModels,
    ): String? {
        val preferred = when (mode) {
            RoutingMode.SPECIFIC -> selectedFamilyId
            else -> mode.familyIds.lastOrNull()
        } ?: mode.familyIds.firstOrNull()
        val family = preferred?.let { ModelCatalogGenerated.family(it) } ?: return null
        if (family.deprecated) return null
        return installed.tagFor(family)
    }

    /**
     * Resolves the catalog family a concrete Ollama tag belongs to. Call tags are installed
     * variants (`index-translate:9b-opt`, the `hf.co` pull, ...), so an exact match is tried first
     * and a family-tag prefix second. Needed because the request shape is a property of the
     * family's declared template, not of the machine's spelling of the tag.
     */
    fun familyForTag(tag: String): GeneratedModelFamily? {
        val normalized = tag.trim()
        if (normalized.isEmpty()) return null
        val lower = normalized.lowercase()
        val families = ModelCatalogGenerated.families

        families.firstOrNull { it.ollamaTag == normalized }?.let { return it }
        families.firstOrNull { family -> family.aliases.any { it == normalized } }?.let { return it }
        // A machine that pulled the GGUF from Hugging Face holds `hf.co/<repo>:<quant>` instead of
        // the Ollama tag, and still runs the same family with the same template.
        families.firstOrNull { lower.startsWith("hf.co/" + it.hfRepoId.lowercase()) }?.let { return it }
        // Installed variants carry suffixes the catalog tag does not have (`:9b-opt`).
        return families.firstOrNull { lower.startsWith(it.ollamaTag.lowercase()) }
            ?: families.firstOrNull { family -> family.aliases.any { lower.startsWith(it.lowercase()) } }
    }

    /**
     * E-5 execution plan: which rows run, in what order, and where the model must be unloaded.
     *
     * Rows that cannot be routed are drained first so they never interleave with a loaded model.
     * Resolved rows are grouped by the concrete tag they will call, so each batch uses exactly one
     * model and the batch boundary is precisely the point where that model is no longer needed.
     */
    data class ExecutionPlan(
        val order: List<Int>,
        val decisions: Map<Int, Decision>,
        /** Row index whose processing completes a batch -> the tag to unload afterwards. */
        val unloadAfter: Map<Int, String>,
    ) {
        val batchCount: Int get() = unloadAfter.size
    }

    fun planExecution(
        localeTags: List<String>,
        mode: RoutingMode,
        selectedFamilyId: String?,
        installed: InstalledModels,
    ): ExecutionPlan {
        val decisions = HashMap<Int, Decision>(localeTags.size * 2)
        val batches = HashMap<String, MutableList<Int>>()
        val unresolved = ArrayList<Int>()

        for ((index, tag) in localeTags.withIndex()) {
            val decision = effectiveModel(mode, tag, selectedFamilyId, installed)
            decisions[index] = decision
            when (decision) {
                is Decision.Resolved -> batches.getOrPut(decision.callTag) { ArrayList() }.add(index)
                else -> unresolved.add(index)
            }
        }

        // Deterministic order, so the same inputs always unload in the same sequence.
        val orderedBatches = batches.entries.sortedBy { it.key }
        val order = ArrayList<Int>(localeTags.size)
        order.addAll(unresolved)
        val unloadAfter = LinkedHashMap<Int, String>()
        for ((callTag, indices) in orderedBatches) {
            order.addAll(indices)
            // Unload after the last row of every batch, the final one included: when the run is
            // over that model is not needed either.
            unloadAfter[indices.last()] = callTag
        }
        return ExecutionPlan(order = order, decisions = decisions, unloadAfter = unloadAfter)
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

    /** The evaluated family that fits below the 12B floor. */
    const val SMALL_ALTERNATIVE_FAMILY_ID = "index-translate-9b"

    private fun fmt(value: Double): String =
        if (value % 1.0 == 0.0) value.toInt().toString() else String.format(java.util.Locale.ROOT, "%.1f", value)
}
