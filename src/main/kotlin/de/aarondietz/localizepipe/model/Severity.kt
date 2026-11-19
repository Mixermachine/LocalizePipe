package de.aarondietz.localizepipe.model

import de.aarondietz.localizepipe.generated.GeneratedCell
import de.aarondietz.localizepipe.generated.GeneratedEvidence
import de.aarondietz.localizepipe.generated.GeneratedLanguage
import de.aarondietz.localizepipe.generated.GeneratedModelFamily
import de.aarondietz.localizepipe.generated.GeneratedTier
import de.aarondietz.localizepipe.settings.RoutingMode
import de.aarondietz.localizepipe.translation.InstalledModels
import de.aarondietz.localizepipe.translation.ModelRouting
import de.aarondietz.localizepipe.generated.ModelCatalogGenerated
import java.util.concurrent.ConcurrentHashMap

/**
 * How much the evaluated data should worry the user about the model they have selected today.
 *
 * This is Step D's **interim, single-model** form of the D4 state machine: severity is computed
 * against the one model the user picked, because routing modes do not exist yet.
 *
 * Two states are declared but deliberately never produced here:
 *  - `RED_UPGRADE` requires proof that a better family is actually installed, and whole-family
 *    installation tracking arrives with Step E. Claiming an upgrade path we have not verified
 *    would be exactly the kind of unfounded assertion this alpha exists to remove.
 *  - `RED_FLOOR` requires all four families measured (D4), which Step F enforces.
 *
 * A language whose selected model was never measured is `NOT_MEASURED`, never a quality verdict.
 */
enum class SeverityState {
    /** Selected model is measured, good enough, and no measured family does better. */
    NONE,

    /** Selected model is fine, but another measured family scores higher. */
    HINT,

    /** Selected model is below GOOD. Carries the derived tier, the cause and a reason. */
    WARN,

    /** Below ACCEPTABLE and a verified-installed family reaches ACCEPTABLE. Produced in Step E. */
    RED_UPGRADE,

    /** Below ACCEPTABLE here, but another mode reaches ACCEPTABLE. Produced in Step F. */
    RED_MODE_CAPPED,

    /** No mode reaches ACCEPTABLE with all four families measured. Produced in Step F. */
    RED_FLOOR,

    /** No shipped-configuration measurement for the selected model. Never a quality verdict. */
    NOT_MEASURED,
}

enum class SeverityCause { SCORE, KNOCKOUT }

data class Severity(
    val state: SeverityState,
    val tier: GeneratedTier? = null,
    val score: Double? = null,
    val cause: SeverityCause? = null,
    val reason: String? = null,
    /** A family that measurably does better, when one exists. Never an installation claim in D. */
    val betterFamilyId: String? = null,
) {
    val isRed: Boolean
        get() = state == SeverityState.RED_UPGRADE ||
            state == SeverityState.RED_MODE_CAPPED ||
            state == SeverityState.RED_FLOOR

    companion object {
        val NOT_MEASURED = Severity(
            state = SeverityState.NOT_MEASURED,
            reason = "not measured",
        )
    }
}

object SeverityEvaluator {

    private val cache = ConcurrentHashMap<String, Severity>()

    /**
     * Resolve the family behind a raw model id (Ollama tag, HF repo id or alias).
     * Returns null for anything the catalog does not know, so an unknown model can never be
     * given a quality statement.
     */
    fun familyForModelId(modelId: String?): GeneratedModelFamily? {
        val id = modelId?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        ModelCatalogGenerated.byProviderReference(id)?.let { return it }
        val lower = id.lowercase()
        return ModelCatalogGenerated.families.firstOrNull { family ->
            family.ollamaTag.lowercase() == lower ||
                family.hfRepoId.lowercase() == lower ||
                family.aliases.any { it.lowercase() == lower }
        }
    }

    /**
     * @param sourceLocaleTag the *configured* source tag (D-2). The export's hardcoded `en` is
     *   irrelevant: a project whose source is `de` must show no severity for `de`.
     */
    fun evaluate(
        selectedModelId: String?,
        localeTag: String?,
        sourceLocaleTag: String?,
    ): Severity {
        if (localeTag.isNullOrBlank()) return Severity.NOT_MEASURED
        // D-2: never grade the language the project is written in.
        if (LanguageTagResolver.sameLanguage(localeTag, sourceLocaleTag)) return Severity.NOT_MEASURED

        val family = familyForModelId(selectedModelId) ?: return Severity.NOT_MEASURED
        val language = LanguageTagResolver.language(localeTag) ?: return Severity.NOT_MEASURED
        val cacheKey = "${family.familyId}|${language.tag}"
        cache[cacheKey]?.let { return it }

        val computed = evaluateUncached(family, language)
        cache[cacheKey] = computed
        return computed
    }

    /**
     * Step F: the full D4 state machine, keyed on `(mode, effectiveModel)`.
     *
     * Rules enforced here, and asserted by `ModePolicyTest`:
     *  - `RED_FLOOR` requires all four families measured and all below ACCEPTABLE;
     *  - `RED_UPGRADE` needs a family *inside the same mode* that reaches ACCEPTABLE (i.e. it would
     *    work if installed) and never fires in Extended hybrid;
     *  - `RED_MODE_CAPPED` needs another mode to reach ACCEPTABLE and never fires in Extended hybrid;
     *  - a language whose mode has no measurement stays `NOT_MEASURED`, never a RED.
     */
    fun evaluateForMode(
        mode: RoutingMode,
        localeTag: String?,
        selectedFamilyId: String?,
        installed: InstalledModels = InstalledModels.Unknown,
        sourceLocaleTag: String? = null,
    ): Severity {
        if (localeTag.isNullOrBlank()) return Severity.NOT_MEASURED
        if (LanguageTagResolver.sameLanguage(localeTag, sourceLocaleTag)) return Severity.NOT_MEASURED

        val language = LanguageTagResolver.language(localeTag) ?: return Severity.NOT_MEASURED
        val decision = ModelRouting.effectiveModel(mode, localeTag, selectedFamilyId, installed)

        // Nothing in this mode was measured. That is not a quality verdict unless the whole
        // catalog was measured and failed.
        if (decision is ModelRouting.Decision.Blocked) {
            return Severity(state = SeverityState.NOT_MEASURED, reason = decision.reason)
        }
        if (decision is ModelRouting.Decision.NotMeasured) {
            return floorOrNotMeasured(language, decision.reason)
        }

        val resolved = decision as ModelRouting.Decision.Resolved
        val tier = runCatching { GeneratedTier.valueOf(resolved.tier) }.getOrDefault(GeneratedTier.NOT_EVALUATED)
        val cell = language.cell(resolved.family.familyId)
        // A resolution without a measurement (or without a score) is an absence, not a quality
        // verdict: returning a RED here labelled the language "below the bar (score —)".
        if (tier == GeneratedTier.NOT_EVALUATED || resolved.score == null ||
            cell == null || cell.evidence != GeneratedEvidence.MEASURED
        ) {
            return Severity(state = SeverityState.NOT_MEASURED, reason = "not measured on this model")
        }
        val cause = if (cell?.knockout == true) SeverityCause.KNOCKOUT else SeverityCause.SCORE
        // Some non-knockout cells still carry a knockoutReason; quoting it under cause=SCORE made a
        // RED read like a knockout (gate review 7, minor).
        val reason = cell?.knockoutReason?.takeIf { it.isNotBlank() && cell.knockout }
            ?: "Below the accepted quality bar (score ${fmt(resolved.score)})"

        if (tier == GeneratedTier.EXCELLENT || tier == GeneratedTier.GOOD || tier == GeneratedTier.ACCEPTABLE) {
            // Tier first, score second, measured only: a knocked-out cell with a higher raw score
            // is not a better model, which is the lesson betterMeasuredFamily already encodes.
            val better = language.cells
                .filter { it.familyId != resolved.family.familyId && it.familyId in mode.familyIds }
                .filter { it.evidence == GeneratedEvidence.MEASURED && it.score != null }
                .filter { tierRankOf(it.tier) > tierRankOf(tier) || (tierRankOf(it.tier) == tierRankOf(tier) && (it.score ?: 0.0) > (resolved.score ?: 0.0)) }
                .maxWithOrNull(compareBy<GeneratedCell> { tierRankOf(it.tier) }.thenBy { it.score ?: 0.0 })
            return Severity(
                state = if (better != null) SeverityState.HINT else SeverityState.NONE,
                tier = tier,
                score = resolved.score,
                betterFamilyId = better?.familyId,
                reason = if (better != null) {
                    "${resolved.family.displayName} scores ${fmt(resolved.score)}; " +
                        "${ModelCatalogGenerated.family(better.familyId)?.displayName ?: better.familyId} measures ${fmt(better.score)}"
                } else null,
            )
        }

        // Below ACCEPTABLE from here on.
        val allFamiliesMeasured = SEVERITY_FAMILIES.all { familyId ->
            val c = language.cell(familyId)
            c != null && c.evidence == GeneratedEvidence.MEASURED
        }
        val noneReaches = !SEVERITY_FAMILIES.any { familyId ->
            val c = language.cell(familyId)
            c != null && c.evidence == GeneratedEvidence.MEASURED && tierRankOf(c.tier) >= TIER_ACCEPTABLE
        }
        if (mode == RoutingMode.EXTENDED_HYBRID) {
            // "All four measured" alone is not a floor: installed-preference can hand us a worse
            // family while another one clears the bar, and claiming "no model works" there would
            // be flatly false (gate review 7, finding 3).
            return if (allFamiliesMeasured && noneReaches) {
                Severity(SeverityState.RED_FLOOR, tier, resolved.score, cause, reason)
            } else {
                Severity(
                    SeverityState.NOT_MEASURED,
                    reason = if (allFamiliesMeasured) "a better measured model exists in this mode" else "not measured",
                )
            }
        }

        // RED_UPGRADE means: a family this mode is allowed to use would clear the bar, but it is
        // not installed. With an UNKNOWN installed set that cannot be verified, so the state is
        // withheld rather than guessed (gate review 7, finding 5).
        val inModeAlternative = language.cells
            .filter { it.familyId in mode.familyIds && it.familyId != resolved.family.familyId }
            .filter { it.evidence == GeneratedEvidence.MEASURED && tierRankOf(it.tier) >= TIER_ACCEPTABLE }
            .maxByOrNull { it.score ?: 0.0 }
        val installedSet = installed as? InstalledModels.Known
        val alternativeIsMissing = inModeAlternative != null && installedSet != null &&
            installedSet.isInstalled(ModelCatalogGenerated.family(inModeAlternative.familyId)!!) == false
        if (alternativeIsMissing) {
            return Severity(
                SeverityState.RED_UPGRADE, tier, resolved.score, cause,
                "$reason. ${ModelCatalogGenerated.family(inModeAlternative!!.familyId)?.displayName ?: inModeAlternative.familyId} " +
                    "measures ${fmt(inModeAlternative.score)} here but is not installed",
                betterFamilyId = inModeAlternative.familyId,
            )
        }

        // Another mode reaches the bar (e.g. only a heavy family does).
        val otherModeReaches = SEVERITY_FAMILIES
            .filter { it !in mode.familyIds }
            .any { familyId ->
                val c = language.cell(familyId)
                c != null && c.evidence == GeneratedEvidence.MEASURED && tierRankOf(c.tier) >= TIER_ACCEPTABLE
            }
        if (otherModeReaches) {
            val heavy = SEVERITY_FAMILIES
                .filter { it !in mode.familyIds }
                .mapNotNull { id -> language.cell(id)?.takeIf { tierRankOf(it.tier) >= TIER_ACCEPTABLE }?.let { id to it } }
                // Prefer the family the export itself names as best, so the message agrees with the
                // generated tables instead of picking a different family on a score tie.
                .sortedWith(
                    compareByDescending<Pair<String, GeneratedCell>> { it.first == language.bestFamily }
                        .thenByDescending { it.second.score ?: 0.0 }
                        // Equal score, neither is the export's named best: run the smaller model.
                        .thenBy { ModelCatalogGenerated.family(it.first)?.storageGb ?: Double.MAX_VALUE }
                        .thenBy { it.first },
                )
                .firstOrNull()
            return Severity(
                state = SeverityState.RED_MODE_CAPPED,
                tier = tier,
                score = resolved.score,
                cause = cause,
                reason = "$reason. A heavier mode does better" +
                    (heavy?.let { " (${ModelCatalogGenerated.family(it.first)?.displayName ?: it.first} at ${fmt(it.second.score)})" } ?: ""),
                betterFamilyId = heavy?.first,
            )
        }

        return if (allFamiliesMeasured) {
            Severity(SeverityState.RED_FLOOR, tier, resolved.score, cause, reason)
        } else {
            Severity(SeverityState.NOT_MEASURED, reason = "not measured")
        }
    }

    private fun floorOrNotMeasured(language: GeneratedLanguage, notMeasuredReason: String): Severity {
        val allFamiliesMeasured = SEVERITY_FAMILIES.all { familyId ->
            val c = language.cell(familyId)
            c != null && c.evidence == GeneratedEvidence.MEASURED
        }
        val anyReaches = SEVERITY_FAMILIES.any { familyId ->
            val c = language.cell(familyId)
            c != null && tierRankOf(c.tier) >= TIER_ACCEPTABLE
        }
        return if (allFamiliesMeasured && !anyReaches) {
            Severity(SeverityState.RED_FLOOR, reason = "no mode reaches the accepted quality bar")
        } else {
            Severity(SeverityState.NOT_MEASURED, reason = notMeasuredReason)
        }
    }

    private fun tierRankOf(tier: GeneratedTier): Int = when (tier) {
        GeneratedTier.EXCELLENT -> 3
        GeneratedTier.GOOD -> 2
        GeneratedTier.ACCEPTABLE -> 1
        GeneratedTier.NOT_RECOMMENDED, GeneratedTier.NOT_EVALUATED -> 0
    }

    /**
     * Every family the severity machine reasons about: the evaluated, non-deprecated entries of the
     * generated catalog. Deriving it is what stops a fifth family from being invisible to the RED
     * machinery while being fully visible to routing.
     */
    private val SEVERITY_FAMILIES: List<String> =
        ModelCatalogGenerated.families.filter { it.evaluated && !it.deprecated }.map { it.familyId }

    /**
     * Mode-aware memo for the row renderer. This is the one the UI uses: without it the RED states
     * from Step F were computed by nothing but tests (gate review 7, finding 4).
     */
    fun modeIndex(
        mode: RoutingMode,
        localeTags: Collection<String>,
        selectedFamilyId: String?,
        installed: InstalledModels = InstalledModels.Unknown,
        sourceLocaleTag: String? = null,
    ): Map<String, Severity> {
        val index = HashMap<String, Severity>(localeTags.size * 2)
        for (tag in localeTags) {
            val display = LanguageTagResolver.displayTag(tag) ?: tag
            val key = "$mode|${selectedFamilyId ?: "-"}|$display|$sourceLocaleTag"
            index[display] = cache.computeIfAbsent(key) {
                evaluateForMode(mode, display, selectedFamilyId, installed, sourceLocaleTag)
            }
        }
        return index
    }

    /** D-4: the indicator is a precomputed, memoized map; the row renderer only looks it up. */
    fun severityIndex(
        selectedModelId: String?,
        localeTags: Collection<String>,
        sourceLocaleTag: String?,
    ): Map<String, Severity> {
        val index = HashMap<String, Severity>(localeTags.size * 2)
        for (tag in localeTags) {
            val display = LanguageTagResolver.displayTag(tag) ?: tag
            index[display] = evaluate(selectedModelId, display, sourceLocaleTag)
        }
        return index
    }

    /** Visible for tests: the memo is per-process and must not leak between scenarios. */
    fun clearCache() = cache.clear()

    private fun evaluateUncached(family: GeneratedModelFamily, language: GeneratedLanguage): Severity {
        if (family.deprecated) {
            // A deprecated family is retained only for legacy parse; it was never evaluated.
            return Severity(
                state = SeverityState.NOT_MEASURED,
                reason = "${family.displayName} is deprecated and was never evaluated",
            )
        }
        val cell = language.cell(family.familyId) ?: return Severity.NOT_MEASURED
        if (cell.evidence != GeneratedEvidence.MEASURED || cell.score == null) {
            return Severity.NOT_MEASURED
        }

        val better = betterMeasuredFamily(language, family.familyId, cell)
        val cause = if (cell.knockout) SeverityCause.KNOCKOUT else SeverityCause.SCORE
        val reason = reasonText(cell, cause)

        return when {
            cell.tier == GeneratedTier.EXCELLENT || cell.tier == GeneratedTier.GOOD -> {
                if (better != null) {
                    Severity(
                        state = SeverityState.HINT,
                        tier = cell.tier,
                        score = cell.score,
                        betterFamilyId = better.familyId,
                        reason = "${family.displayName} scores ${fmt(cell.score)}; " +
                            "${better.displayName} measures ${fmt(better.measuredScore)} for this language",
                    )
                } else {
                    Severity(state = SeverityState.NONE, tier = cell.tier, score = cell.score)
                }
            }
            else -> Severity(
                state = SeverityState.WARN,
                tier = cell.tier,
                score = cell.score,
                cause = cause,
                reason = reason,
                betterFamilyId = better?.familyId,
            )
        }
    }

    private data class BetterFamily(
        val familyId: String,
        val displayName: String,
        val measuredScore: Double,
        val tierRank: Int,
    )

    private const val TIER_ACCEPTABLE = 1

    private fun tierRank(tier: GeneratedTier): Int = when (tier) {
        GeneratedTier.EXCELLENT -> 3
        GeneratedTier.GOOD -> 2
        GeneratedTier.ACCEPTABLE -> 1
        GeneratedTier.NOT_RECOMMENDED, GeneratedTier.NOT_EVALUATED -> 0
    }

    /**
     * A family counts as better only if it is measured, reaches at least ACCEPTABLE, and beats the
     * current cell on **tier first, score second**. Comparing raw scores alone would call a
     * knocked-out 8.53 "better" than a clean 7.6, which is the same score-worship the knockout
     * rule exists to prevent.
     */
    private fun betterMeasuredFamily(
        language: GeneratedLanguage,
        familyId: String,
        current: GeneratedCell,
    ): BetterFamily? {
        val currentScore = current.score ?: return null
        val currentRank = tierRank(current.tier)
        val candidates = language.cells
            .filter { it.familyId != familyId }
            .mapNotNull { cell ->
                val family = ModelCatalogGenerated.family(cell.familyId) ?: return@mapNotNull null
                if (family.deprecated) return@mapNotNull null
                if (cell.evidence != GeneratedEvidence.MEASURED) return@mapNotNull null
                val score = cell.score ?: return@mapNotNull null
                val rank = tierRank(cell.tier)
                if (rank < TIER_ACCEPTABLE) return@mapNotNull null
                val better = rank > currentRank || (rank == currentRank && score > currentScore)
                if (!better) return@mapNotNull null
                BetterFamily(family.familyId, family.displayName, score, rank)
            }
        return candidates.maxWithOrNull(compareBy<BetterFamily> { it.tierRank }.thenBy { it.measuredScore })
    }

    private fun reasonText(cell: GeneratedCell, cause: SeverityCause): String {
        val score = fmt(cell.score)
        // Prefer the exporter's own wording: it names the sub-score that tripped, e.g.
        // "Script fidelity failed (8.8 < 9.0)". A RED row must never be a bare number.
        cell.knockoutReason?.takeIf { it.isNotBlank() }?.let { return it }
        return when (cause) {
            SeverityCause.KNOCKOUT -> "Knockout at score $score"
            SeverityCause.SCORE -> "Below the accepted quality bar (score $score)"
        }
    }

    private fun fmt(value: Double?): String =
        if (value == null) "—" else String.format(java.util.Locale.ROOT, "%.2f", value)
}
