package de.aarondietz.localizepipe.model

import de.aarondietz.localizepipe.generated.GeneratedLanguage
import de.aarondietz.localizepipe.generated.LanguageRoutingGenerated

/**
 * One resolver for every tag shape a user can end up with (plan D-3, review F6/F11).
 *
 * The dataset is keyed by exact BCP-47 tags with script subtags spelled the Android way
 * (`zh-CN`, `sd-Arab`). Android projects, IntelliJ settings and legacy tooling all hand us
 * different spellings of the same language, so "one user choice, two contradictory rows" was
 * possible. Everything funnels through here.
 */
object LanguageTagResolver {

    /** Legacy ISO codes that must resolve to the modern row the dataset actually measured. */
    private val LEGACY_TAGS = mapOf(
        "iw" to "he",
        "in" to "id",
        "ji" to "yi",
    )

    /** Script-qualified spellings that the dataset does not carry as separate rows. */
    private val QUALIFIER_ALIASES = mapOf(
        "zh-hans" to "zh-cn",
        "zh-hant" to "zh-tw",
        "zh-hans-cn" to "zh-cn",
        "zh-hant-tw" to "zh-tw",
    )

    /** Lowercase tag -> generated row. Built once; the generated table is already canonical. */
    private val byLowerTag: Map<String, GeneratedLanguage> by lazy {
        LanguageRoutingGenerated.all.associateBy { it.tag.lowercase() }
    }

    /** Lowercase alias -> canonical tag, from the export's own `aliasOf` column. */
    private val aliasByLowerTag: Map<String, String> by lazy {
        LanguageRoutingGenerated.all
            .mapNotNull { language -> language.aliasOf?.let { language.tag.lowercase() to it.lowercase() } }
            .toMap()
    }

    /** Canonical spelling of a tag as it appears in the dataset, or null when not a target. */
    /** Raw dataset-row lookup: exact tag, including alias rows; never base-fallback/aliases. */
    fun rawTag(tag: String?): String? {
        val normalized = normalizeKey(tag) ?: return null
        return byLowerTag[normalized]?.tag
    }

    fun canonicalTag(tag: String?): String? {
        val normalized = normalizeKey(tag) ?: return null
        val resolved = resolveKey(normalized) ?: return null
        return byLowerTag[resolved]?.tag
    }

    /** The generated row for a tag, after legacy/qualifier/alias resolution. */
    fun language(tag: String?): GeneratedLanguage? {
        val normalized = normalizeKey(tag) ?: return null
        val resolved = resolveKey(normalized) ?: return null
        return byLowerTag[resolved]
    }

    /**
     * Resolve a tag to the canonical row it should be *displayed* as, collapsing alias pairs so a
     * project containing both `he` and `iw` shows them as one language.
     */
    fun displayTag(tag: String?): String? {
        val language = language(tag) ?: return null
        return aliasByLowerTag[language.tag.lowercase()]?.let { canonical ->
            byLowerTag[canonical]?.tag
        } ?: language.tag
    }

    /** True when two tags are the same language after aliasing (e.g. `he` and `iw`). */
    fun sameLanguage(a: String?, b: String?): Boolean {
        val left = displayTag(a) ?: return false
        val right = displayTag(b) ?: return false
        return left.equals(right, ignoreCase = true)
    }

    fun isKnownTarget(tag: String?): Boolean = language(tag) != null

    private fun normalizeKey(tag: String?): String? {
        val trimmed = tag?.trim()?.replace('_', '-')?.takeIf { it.isNotEmpty() } ?: return null
        return trimmed.lowercase()
    }

    private fun resolveKey(normalized: String): String? {
        LEGACY_TAGS[normalized]?.let { return it }
        QUALIFIER_ALIASES[normalized]?.let { return it }
        if (byLowerTag.containsKey(normalized)) return normalized
        aliasByLowerTag[normalized]?.let { return it }
        // Fall back to the bare language subtag so `de-AT` resolves to `de` rather than nothing.
        val base = normalized.substringBefore('-')
        return when {
            byLowerTag.containsKey(base) -> base
            aliasByLowerTag.containsKey(base) -> aliasByLowerTag[base]
            LEGACY_TAGS.containsKey(base) -> LEGACY_TAGS[base]
            else -> null
        }
    }

}
