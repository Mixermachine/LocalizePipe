package de.aarondietz.localizepipe.model

import de.aarondietz.localizepipe.generated.GeneratedCell
import de.aarondietz.localizepipe.generated.GeneratedEvidence
import de.aarondietz.localizepipe.generated.GeneratedLanguage
import de.aarondietz.localizepipe.generated.GeneratedModelFamily
import de.aarondietz.localizepipe.generated.GeneratedTier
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

    private const val GOOD_THRESHOLD = 7.5
    private const val ACCEPTABLE_THRESHOLD = 6.0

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
