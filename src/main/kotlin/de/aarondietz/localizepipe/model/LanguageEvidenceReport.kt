package de.aarondietz.localizepipe.model

import de.aarondietz.localizepipe.generated.GeneratedCell
import de.aarondietz.localizepipe.generated.GeneratedEvidence
import de.aarondietz.localizepipe.generated.LanguageRoutingGenerated
import de.aarondietz.localizepipe.generated.ModelCatalogGenerated
import de.aarondietz.localizepipe.generated.SteeringGenerated
import java.util.Locale

/**
 * Read-only evidence panel content (Step D-5).
 *
 * Shows the four measured families for one language, straight from the generated tables, with the
 * provenance the alpha contract requires:
 *  - the **derived** tier, never the judge's stored tier;
 *  - footprint, and whether the family is `evaluated` at all;
 *  - the declared `promptTemplateId` per family;
 *  - the knockout reason where one exists;
 *  - the supplied directive with its provenance.
 *
 * Nothing here changes what the plugin does; it exists so the user can see why a language is
 * flagged before acting on it.
 *
 * Provenance note, recorded here on purpose and deliberately **not** rendered: the scores were
 * produced by the evaluation harness, whose ChatML scaffold went through `/api/generate` without
 * `raw:true` (so the model read the markup as plain text) and whose reasoning was stripped afterwards.
 * Production now sends the declared template and suppresses thinking. Re-measurement is judge-quota
 * bound and tracked in the plan under D16. This is internal engineering context; a user looking for
 * "should I ship this language" does not need it, and putting it on screen was noise.
 */
object LanguageEvidenceReport {

    data class Row(
        val familyId: String,
        val displayName: String,
        /** harmRate, lower is better; null when the family is not measured. */
        val harmRate: Double?,
        val tier: String,
        val evidence: String,
        val storageGb: Double,
        val runtimeGb: Double?,
        val evaluated: Boolean,
        val deprecated: Boolean,
        val promptTemplateId: String,
        val knockout: Boolean,
        val knockoutReason: String?,
        val stamp: String?,
        val reviewerModel: String?,
    )

    data class Report(
        val tag: String,
        val displayName: String,
        val support: String,
        val bestFamily: String?,
        val minSufficientFamily: String?,
        val rows: List<Row>,
        val directive: String?,
        val directiveProvenance: String?,
        val datasetVersion: String,
    ) {
        /** Families that were actually measured, for "what do we really know" statements. */
        val measuredFamilies: List<Row> get() = rows.filter { it.evidence == "measured" }
    }

    fun report(localeTag: String?): Report? {
        val language = LanguageTagResolver.language(localeTag) ?: return null
        val rows = language.cells.map { cell -> row(cell) }
        val directive = SteeringGenerated.directive(language.tag)
        val anyProvenance = language.cells.firstOrNull { it.directiveProvenance != null }?.directiveProvenance
        return Report(
            tag = language.tag,
            displayName = language.displayName,
            support = language.support.name,
            bestFamily = language.bestFamily,
            minSufficientFamily = language.minSufficientFamily,
            rows = rows,
            directive = directive,
            directiveProvenance = when {
                directive == null -> "none"
                anyProvenance == "measured_before_rewrite" -> "SUPPLIED@${LanguageRoutingGenerated.DATASET_VERSION} (measured before a directive rewrite)"
                else -> "SUPPLIED@${LanguageRoutingGenerated.DATASET_VERSION}"
            },
            datasetVersion = LanguageRoutingGenerated.DATASET_VERSION,
        )
    }

    /** Tooltip / panel body. Plain HTML, no images, safe to hand to a Swing label. */
    fun html(localeTag: String?, machineNotes: List<String> = emptyList()): String {
        val report = report(localeTag) ?: return "<html><body>No evaluated data for this language.</body></html>"
        return buildString {
            append("<html><body style='width: 460px;'>")
            append("<b>${escape(report.displayName)} (${escape(report.tag)})</b><br>")
            append("Support: <b>${escape(humanLabel(report.support))}</b>")
            report.bestFamily?.let { append(" &middot; best measured: ${escape(displayNameOf(it))}") }
            report.minSufficientFamily?.let { append(" &middot; smallest sufficient: ${escape(displayNameOf(it))}") }
            append("<br><br><table cellspacing='0' cellpadding='2'>")
            append("<tr><td><b>model</b></td><td><b>harm rate</b></td><td><b>tier</b></td><td><b>footprint</b></td></tr>")
            for (row in report.rows) {
                append("<tr>")
                append("<td>${escape(row.displayName)}${if (row.deprecated) " (deprecated)" else ""}</td>")
                append("<td>${row.harmRate?.let { fmtHarmRate(it) } ?: "&mdash;"}</td>")
                append("<td>${if (row.evidence == "measured") escape(humanLabel(row.tier)) else "not measured"}</td>")
                append("<td>${fmt(row.storageGb)} GB${row.runtimeGb?.let { " / " + fmt(it) + " GB runtime" } ?: ""}</td>")
                append("</tr>")
                if (row.knockout && !row.knockoutReason.isNullOrBlank()) {
                    append("<tr><td colspan='4'>&nbsp;&nbsp;<i>${escape(row.knockoutReason)}</i></td></tr>")
                }
            }
            append("</table><br>")
            report.directive?.let {
                append("<br><b>Supplied directive</b> (${escape(report.directiveProvenance ?: "unknown")})<br>")
                append("<i>${escape(it)}</i><br>")
            } ?: append("<br>No measured steering directive for this language.<br>")
            if (machineNotes.isNotEmpty()) {
                append("<br><b>This machine</b><br>")
                append("<i>Models re-created here with their own Modelfile settings are called instead of the stock tag.</i><br>")
                for (note in machineNotes) append("&bull; ${escape(note)}<br>")
            }
            append("</body></html>")
        }
    }

    private fun displayNameOf(familyId: String): String =
        ModelCatalogGenerated.family(familyId)?.displayName ?: familyId

    private fun row(cell: GeneratedCell): Row {
        val family = ModelCatalogGenerated.family(cell.familyId)
        return Row(
            familyId = cell.familyId,
            displayName = family?.displayName ?: cell.familyId,
            harmRate = cell.harmRate,
            tier = cell.tier.name,
            evidence = if (cell.evidence == GeneratedEvidence.MEASURED) "measured" else "not measured",
            storageGb = family?.storageGb ?: 0.0,
            runtimeGb = family?.runtimeGb,
            evaluated = family?.evaluated ?: false,
            deprecated = family?.deprecated ?: false,
            promptTemplateId = family?.promptTemplateId ?: "unknown",
            knockout = cell.knockout,
            knockoutReason = cell.knockoutReason,
            stamp = cell.stamp,
            reviewerModel = cell.reviewerModel,
        )
    }

    private fun fmt(value: Double): String = String.format(Locale.ROOT, "%.1f", value)

    private fun fmtHarmRate(value: Double): String = String.format(Locale.ROOT, "%.4f", value)

    /** Enum names are data; a user reads "Not recommended", not "NOT_RECOMMENDED". */
    private fun humanLabel(value: String): String =
        value.lowercase().replace('_', ' ').replaceFirstChar { if (it.isLowerCase()) it.titlecase(Locale.ROOT) else it.toString() }

    private fun escape(value: String): String = value
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
}
