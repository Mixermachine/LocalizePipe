package de.aarondietz.localizepipe.model

import de.aarondietz.localizepipe.generated.SteeringGenerated

enum class RecommendationSeverity {
    INFO,
    RECOMMENDATION,
    WARNING,
}

/**
 * Where an instruction text came from (D17). Stored as an enum-backed value, never inferred from
 * string equality: the settings store drops empty strings and the dialog copies text into the
 * project, so "same text as the dataset" proves nothing.
 */
enum class InstructionProvenance {
    /** Shipped verbatim from the measured dataset, at the recorded version. */
    SUPPLIED,

    /** Edited, pasted or otherwise no longer the measured text. */
    CUSTOM,
}

/**
 * A directive we actually measured for a language.
 *
 * [provenance] is a stored label of the form `SUPPLIED@<datasetVersion>` so a dataset bump does
 * not silently relabel an older measurement as current.
 */
data class SuppliedDirective(
    val localeTag: String,
    val text: String,
    val provenance: String,
)

data class LanguageRecommendation(
    val localeTag: String,
    val recommendedOverrideTag: String? = null,
    val recommendedInstructions: String? = null,
    val infoMessage: String,
    val severity: RecommendationSeverity = RecommendationSeverity.RECOMMENDATION,
    /** Non-null when [recommendedInstructions] came from the measured dataset (D6/D17). */
    val instructionProvenance: String? = null,
)

object LanguageRecommendationRegistry {
    private val recommendations = listOf(
        LanguageRecommendation(
            localeTag = "cnr",
            recommendedOverrideTag = "cnr-Latn",
            infoMessage = "TranslateGemma requires 'cnr-Latn' to avoid hallucinations. External LLMs may support direct 'cnr'. Android uses the platform locale 'sr-Latn-ME' with folder 'values-b+sr+Latn+ME'; Compose Multiplatform may use a different platform folder.",
            severity = RecommendationSeverity.RECOMMENDATION,
        ),
        LanguageRecommendation(
            localeTag = "cnr-Latn",
            recommendedOverrideTag = null,
            infoMessage = "TranslateGemma supports 'cnr-Latn' natively. Android uses the platform locale 'sr-Latn-ME' with folder 'values-b+sr+Latn+ME'. Compose Multiplatform uses a version-specific qualifier; use the shared language catalog and platform labels to avoid guessing a folder name.",
            severity = RecommendationSeverity.INFO,
        ),
        LanguageRecommendation(
            localeTag = "cnr-Cyrl",
            recommendedOverrideTag = "cnr-Latn",
            infoMessage = "Cyrillic Montenegrin often drifts into Russian in smaller translation models. 'cnr-Latn' is recommended unless using a frontier external LLM.",
            severity = RecommendationSeverity.WARNING,
        ),
        LanguageRecommendation(
            localeTag = "sr",
            recommendedOverrideTag = "sr-Latn",
            infoMessage = "Serbian supports both 'sr-Latn' (Latin) and 'sr-Cyrl' (Cyrillic). Overriding to 'sr-Latn' ensures modern mobile UI and prevents the model from switching between alphabets.",
            severity = RecommendationSeverity.RECOMMENDATION,
        ),
        LanguageRecommendation(
            localeTag = "sr-ME",
            recommendedOverrideTag = "cnr-Latn",
            infoMessage = "Pin 'cnr-Latn' (Ijekavian Latin) or 'sr-Latn' for consistent script and dialect in translation models.",
            severity = RecommendationSeverity.RECOMMENDATION,
        ),
        LanguageRecommendation(
            localeTag = "uz",
            recommendedOverrideTag = "uz-Latn",
            infoMessage = "Uzbek digital UIs exclusively use Latin script. Overriding to 'uz-Latn' prevents models from drifting into legacy Soviet Cyrillic.",
            severity = RecommendationSeverity.RECOMMENDATION,
        ),
        LanguageRecommendation(
            localeTag = "tk",
            recommendedOverrideTag = "tk-Latn",
            infoMessage = "Turkmen officially and digitally uses Latin script. Overriding to 'tk-Latn' prevents models from generating legacy Cyrillic.",
            severity = RecommendationSeverity.RECOMMENDATION,
        ),
        LanguageRecommendation(
            localeTag = "zh",
            recommendedOverrideTag = null,
            infoMessage = "Chinese uses multiple character sets: Simplified ('zh-CN' / 'zh-Hans') or Traditional ('zh-TW' / 'zh-Hant'). Set an override to prevent the model from mixing scripts.",
            severity = RecommendationSeverity.RECOMMENDATION,
        ),
        LanguageRecommendation(
            localeTag = "ku",
            recommendedOverrideTag = "ku-Latn",
            infoMessage = "Kurdish uses Latin script ('ku-Latn' / Kurmanji) or Arabic RTL ('ckb' / Sorani). Set 'ku-Latn' or 'ckb' to prevent script and layout mixing.",
            severity = RecommendationSeverity.WARNING,
        ),
        LanguageRecommendation(
            localeTag = "iu",
            recommendedOverrideTag = null,
            infoMessage = "Inuktitut uses multiple scripts: Canadian Aboriginal Syllabics ('iu-Cans') or Latin ('iu-Latn'). Set an override to prevent the model from switching alphabets.",
            severity = RecommendationSeverity.RECOMMENDATION,
        ),
        LanguageRecommendation(
            localeTag = "sd",
            recommendedOverrideTag = null,
            infoMessage = "Sindhi uses multiple alphabets: Arabic script ('sd-Arab') or Devanagari ('sd-Deva'). Set an override so the model does not switch alphabets.",
            severity = RecommendationSeverity.RECOMMENDATION,
        ),
        LanguageRecommendation(
            localeTag = "bjn-Arab",
            recommendedOverrideTag = "bjn-Latn",
            infoMessage = "TranslateGemma lists Banjarese in Arabic Jawi script ('bjn-Arab'), but everyday mobile users read Latin ('bjn-Latn').",
            severity = RecommendationSeverity.RECOMMENDATION,
        ),
        LanguageRecommendation(
            localeTag = "bm-Nkoo",
            recommendedOverrideTag = "bm-Latn",
            infoMessage = "TranslateGemma lists Bambara in N'Ko script ('bm-Nkoo'), but standard mobile apps in Mali use Latin ('bm-Latn').",
            severity = RecommendationSeverity.RECOMMENDATION,
        ),
    ).associateBy { normalizeTag(it.localeTag) }

    fun findRecommendation(localeTag: String?): LanguageRecommendation? {
        if (localeTag.isNullOrBlank()) return null
        val normalized = normalizeTag(localeTag)
        val direct = recommendations[normalized]
        if (direct != null) return direct

        // Dynamic check: If a base language has multiple recognized script variants (multi-script / multi-font),
        // advise the developer to pin an explicit script override so the LLM does not switch between alphabets.
        if (!normalized.contains('-')) {
            val variants = de.aarondietz.localizepipe.translation.TranslateGemmaLanguageMapper.scriptVariantsForLanguage(normalized)
            if (variants.size > 1) {
                val formattedVariants = variants.sorted().joinToString(" or ") { "'$normalized-$it'" }
                return LanguageRecommendation(
                    localeTag = localeTag.trim(),
                    recommendedOverrideTag = null,
                    infoMessage = "This language uses multiple scripts or alphabets ($formattedVariants). Set a translation override to prevent the model from switching between alphabets.",
                    severity = RecommendationSeverity.RECOMMENDATION,
                )
            }
        }

        return null
    }

    fun knownTags(): Set<String> {
        return recommendations.values.map { it.localeTag }.toSet()
    }

    /**
     * Resolve the measured directive exactly as the translation path does: raw effective tag,
     * raw row tag, then the display-tag fallback, with the family's text preferred when one was
     * measured for that model. A caller with no override passes the same tag for both locale
     * arguments. Returns null when no directive exists, never an empty placeholder.
     */
    fun measuredDirective(
        effectiveLocaleTag: String?,
        rowLocaleTag: String? = effectiveLocaleTag,
        familyId: String? = null,
    ): SuppliedDirective? {
        val effective = effectiveLocaleTag?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        val row = rowLocaleTag?.trim()?.takeIf { it.isNotEmpty() }
        fun lookup(tag: String): String? = SteeringGenerated.directive(tag, familyId)
        val text = lookup(effective)
            ?: row?.takeIf { it != effective }?.let(::lookup)
            ?: LanguageTagResolver.displayTag(effective)?.takeIf { it != effective }?.let(::lookup)
            ?: return null
        return SuppliedDirective(
            localeTag = effective,
            text = text,
            provenance = "SUPPLIED@${SteeringGenerated.DATASET_VERSION}",
        )
    }

    /**
     * Any per-model measured texts applicable to the same row, for the dialog to disclose that
     * the language-level text below is not the whole steering when future data adds them.
     */
    fun measuredFamilyDirectives(
        effectiveLocaleTag: String?,
        rowLocaleTag: String? = effectiveLocaleTag,
    ): List<Triple<String, String, String>> {
        val effective = effectiveLocaleTag?.trim()?.takeIf { it.isNotEmpty() } ?: return emptyList()
        val row = rowLocaleTag?.trim()?.takeIf { it.isNotEmpty() }
        val candidates = listOfNotNull(
            effective,
            row,
            LanguageTagResolver.displayTag(effective),
        ).distinct()
        return SteeringGenerated.familyDirectives.filter { it.first in candidates }
    }

    /**
     * D-6: the measured directive for a language, whether or not it also has an advisory.
     *
     * 119 tags ship a directive; the other 112 have none and must stay distinguishable from
     * "not looked at yet", which is why this returns null rather than an empty string.
     */
    fun suppliedDirective(localeTag: String?): SuppliedDirective? =
        measuredDirective(localeTag, localeTag)

    /** Number of tags that ship a measured directive; 0 means the table was not generated. */
    fun suppliedDirectiveCount(): Int = SteeringGenerated.count

    /**
     * D-6/D-17: classify the text currently stored for a language.
     *
     * A stored copy that matches the measured text is still `SUPPLIED@<version>` only when the
     * stored provenance says so; an edit flips it to `CUSTOM`.
     */
    fun provenanceFor(localeTag: String?, storedText: String?, storedProvenance: String?): InstructionProvenance {
        if (storedText.isNullOrBlank()) return InstructionProvenance.CUSTOM
        val supplied = suppliedDirective(localeTag) ?: return InstructionProvenance.CUSTOM
        if (storedProvenance.isNullOrBlank()) {
            // Pre-existing projects have text but no label: treat identical text as supplied so a
            // user is not told their measurement was discarded, but never silently upgrade text
            // that differs.
            return if (storedText.trim() == supplied.text.trim()) InstructionProvenance.SUPPLIED else InstructionProvenance.CUSTOM
        }
        return if (storedProvenance.startsWith("SUPPLIED") && storedText.trim() == supplied.text.trim()) {
            InstructionProvenance.SUPPLIED
        } else {
            InstructionProvenance.CUSTOM
        }
    }

    /**
     * A recommendation for a language that has a measured directive but no advisory text, so the
     * "apply" path is reachable for all 119 supplied entries (D-7).
     */
    fun directiveRecommendation(localeTag: String?): LanguageRecommendation? {
        val supplied = suppliedDirective(localeTag) ?: return null
        return LanguageRecommendation(
            localeTag = supplied.localeTag,
            recommendedOverrideTag = null,
            recommendedInstructions = supplied.text,
            infoMessage = "A measured steering directive exists for this language (${supplied.provenance}).",
            severity = RecommendationSeverity.INFO,
            instructionProvenance = supplied.provenance,
        )
    }

    private fun normalizeTag(tag: String): String {
        return tag.trim().replace('_', '-').lowercase()
    }
}
