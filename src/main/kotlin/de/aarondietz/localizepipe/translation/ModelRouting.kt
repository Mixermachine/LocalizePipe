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
    data class Known(
        val references: Set<String>,
        /** `/api/show` artifacts per reference, when the machine could be asked. */
        val profiles: Map<String, OllamaModelProfile> = emptyMap(),
    ) : InstalledModels() {
        private val ordered: List<String> = references.toList()
        /**
         * `planExecution` asks per row, and each answer scans every installed reference. This class
         * already carries a note about that shape of cost being a measured bug once (a /api/tags
         * request per comparison), so the result is cached per family: the instance is immutable.
         */
        private val candidatesCache = java.util.concurrent.ConcurrentHashMap<String, List<String>>()
        /** Normalized references: lower-case, `hf.co/` stripped, so HF pulls match their repo id. */
        private val normalized: List<String> = ordered.map { normalize(it) }
        private val profilesByNormalized: Map<String, OllamaModelProfile> =
            profiles.entries.associate { normalize(it.key) to it.value }

        fun profileFor(reference: String): OllamaModelProfile? =
            profiles[reference] ?: profilesByNormalized[normalize(reference)]

        /**
         * The concrete reference that satisfies [family], or null.
         *
         * Exact equality was not enough: a real Ollama install reports `index-translate:9b-opt`,
         * `hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M` and similar, and calling those "not
         * installed" made the plugin print a false install hint, skip installed-preference, and
         * claim an upgrade was available on a machine that already had the better model.
         *
         * A machine that re-created a tag with `PARAMETER num_gpu 0` has already decided how the
         * model must be placed. Calling the stock tag instead threw that away and rediscovered the
         * same answer by failing to load: the tuned reference wins over the plain one.
         */
        fun resolveReference(family: GeneratedModelFamily): String? {
            val candidates = candidatesFor(family)
            candidates.firstOrNull { profileFor(it)?.isTuned == true }?.let { return it }
            return candidates.firstOrNull()
        }

        /**
         * Every installed reference that satisfies [family], in the order the resolver preferred
         * before profiles existed: exact tag, then aliases, then `-opt` variants, then HF pulls.
         * Keeping that order is what makes the tuned-first rule the only behavioural change.
         */
        private fun candidatesFor(family: GeneratedModelFamily): List<String> =
            candidatesCache.getOrPut(family.familyId) { computeCandidates(family) }

        private fun computeCandidates(family: GeneratedModelFamily): List<String> {
            val repo = family.hfRepoId?.let { normalize(it) }
            val tag = normalize(family.ollamaTag)
            val aliases = family.aliases.map { normalize(it) }.toSet()
            fun matches(reference: String, predicate: (String) -> Boolean): Boolean =
                predicate(normalize(reference))

            val exact = ordered.filter { matches(it) { name -> name == tag } }
            val byAlias = ordered.filter { matches(it) { name -> name in aliases } }
            val variants = ordered.filter { matches(it) { name -> name == "$tag-opt" } }
            val pulls = if (repo == null) emptyList() else ordered.filter {
                matches(it) { name -> name == repo || name.startsWith("$repo:") }
            }
            // Last tier: a local copy of THIS family's own tag (`index-translate:9b-copy`), which
            // routing's familyForTag accepts and the four tiers above did not. Deliberately keyed on
            // this family's tag rather than delegating to familyForTag, whose final rule is a bare
            // prefix: `index-translate:9b-35b-trial` would otherwise be installed as the 9B and then
            // called, which is a different model than the measured row.
            val copies = ordered.filter { reference ->
                matches(reference) { name ->
                    name.startsWith("$tag-") &&
                        // `translategemma:12b-27b-merge` is a merge, not a copy: a suffix that
                        // names another family's size is a different model, and calling it would
                        // run something the catalogue never measured.
                        !OTHER_SIZE_TOKEN.containsMatchIn(name.removePrefix("$tag"))
                }
            }
            return (exact + byAlias + variants + pulls + copies).distinct()
        }

        fun hasAnyOf(family: GeneratedModelFamily): Boolean = resolveReference(family) != null

        private fun normalize(reference: String): String =
            reference.trim().lowercase().removePrefix("hf.co/")

        /** `-9b`, `:27b`, `_12b` … anywhere in a tag suffix. */
        private val OTHER_SIZE_TOKEN = Regex("""(^|[-:_])(4b|9b|12b|27b|35b)([-:_]|$)""")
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
        // default for a hybrid, and it is what keeps residency comfortable. Ascending keys with
        // `first()` say that plainly; the old `maxWith` + `thenByDescending` was correct but read
        // like the opposite, which is exactly how it got reported as a defect.
        // `pool` is non-empty because `candidates.isEmpty()` returned above, so `first()` cannot throw.
        val best = pool.sortedWith(
            compareByDescending<Triple<GeneratedModelFamily, Double, GeneratedTier>> { rankOf(it.third) }
                .thenByDescending { it.second }
                .thenBy { it.first.storageGb }
                .thenBy { it.first.runtimeGb ?: it.first.storageGb }
                .thenBy { it.first.familyId },
        ).first()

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

        // A tuned tag that pins the CPU is not a GPU candidate, and saying "ready" without saying
        // so hides the fact that the machine cannot place it on the device at all.
        val cpuPinned = families.mapNotNull { family ->
            when (installed) {
                is InstalledModels.Known -> {
                    val reference = installed.resolveReference(family)
                    if (reference != null && installed.profileFor(reference)?.pinsCpuOnly == true) reference else null
                }
                InstalledModels.Unknown -> null
            }
        }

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
            cpuPinned.isNotEmpty() ->
                "ready; ${cpuPinned.joinToString(", ")} is tuned on this machine to run on the CPU (num_gpu 0)"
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
    /**
     * One model's share of a run: every row that will call it, and what it costs to hold.
     *
     * Cost ordering matters because a batch is preceded by a load the user waits through. The
     * cheapest model first keeps the first wait short, and the sequence never has two models
     * resident at once regardless of the order.
     */
    data class Batch(
        val callTag: String,
        val rowIndices: List<Int>,
        val storageGb: Double,
        val runtimeGb: Double,
    ) {
        val costGb: Double get() = runtimeGb.coerceAtLeast(storageGb)
    }

    data class ExecutionPlan(
        val order: List<Int>,
        val decisions: Map<Int, Decision>,
        /** Row index whose processing completes a batch -> the tag to unload afterwards. */
        val unloadAfter: Map<Int, String>,
        /** The same batches, in execution order, for display and lifecycle reporting. */
        val batches: List<Batch> = emptyList(),
    ) {
        val batchCount: Int get() = unloadAfter.size

        /** Row index -> position in [batches], or -1 for rows that are not routed at all. */
        val batchPositionByRow: Map<Int, Int> = buildMap {
            batches.forEachIndexed { position, batch ->
                batch.rowIndices.forEach { put(it, position) }
            }
        }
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

        // Cheapest model first, then deterministic by tag. Ordering by tag alone was arbitrary:
        // it could put the 22 GB model first and make the user wait through the longest load for
        // the least benefit. Residency is unaffected -- batches never overlap.
        val orderedBatches = batches.entries
            .map { (callTag, indices) ->
                val family = familyForTag(callTag)
                Batch(
                    callTag = callTag,
                    rowIndices = indices,
                    storageGb = family?.storageGb ?: Double.MAX_VALUE,
                    runtimeGb = family?.runtimeGb ?: family?.storageGb ?: Double.MAX_VALUE,
                )
            }
            .sortedWith(
                compareBy<Batch> { it.costGb }
                    .thenBy { it.storageGb }
                    .thenBy { it.callTag },
            )
        val order = ArrayList<Int>(localeTags.size)
        order.addAll(unresolved)
        val unloadAfter = LinkedHashMap<Int, String>()
        for (batch in orderedBatches) {
            order.addAll(batch.rowIndices)
            // Unload after the last row of every batch, the final one included: when the run is
            // over that model is not needed either.
            unloadAfter[batch.rowIndices.last()] = batch.callTag
        }
        return ExecutionPlan(
            order = order,
            decisions = decisions,
            unloadAfter = unloadAfter,
            batches = orderedBatches,
        )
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
