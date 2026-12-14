package de.aarondietz.localizepipe.model

/**
 * Compact, allocation-light rendering of a [Severity] for a language row (Step D-4).
 *
 * Deliberately quiet:
 *  - `NONE` prints nothing — a good language needs no badge.
 *  - `HINT` and `WARN` print a short suffix, because those are actionable.
 *  - `NOT_MEASURED` prints a suffix only when the language has *some* measurement. For the 75
 *    `UNSUPPORTED_LOCAL` and 15 unmeasurable languages, absence is the normal state and painting
 *    them red would be the exact behaviour the plan forbids (review F2).
 */
object LanguageSeverityIndicator {

    fun suffix(severity: Severity, localeTag: String?): String = when (severity.state) {
        SeverityState.NONE -> ""
        SeverityState.HINT -> " · better model measured"
        SeverityState.WARN -> " · below quality bar"
        SeverityState.RED_UPGRADE -> " · upgrade available"
        SeverityState.RED_MODE_CAPPED -> " · another mode does better"
        SeverityState.RED_FLOOR -> " · no local model reaches the bar"
        SeverityState.NOT_MEASURED ->
            if (hasAnyMeasurement(localeTag)) " · not measured on this model" else ""
    }

    /** One-line explanation for a tooltip; never claims more than the data supports. */
    fun tooltip(severity: Severity): String? = when (severity.state) {
        SeverityState.NONE -> null
        SeverityState.NOT_MEASURED -> severity.reason ?: "not measured"
        else -> listOfNotNull(severity.reason, severity.betterFamilyId?.let { "better measured: $it" })
            .joinToString(" · ")
            .ifBlank { null }
    }

    /** True when at least one family was measured for this language. */
    fun hasAnyMeasurement(localeTag: String?): Boolean {
        val language = LanguageTagResolver.language(localeTag) ?: return false
        return language.cells.any { it.harmRate != null }
    }
}
