package de.aarondietz.localizepipe.ui.swing

import de.aarondietz.localizepipe.translation.BatchState

/**
 * The model-plan rows, as text.
 *
 * Kept out of the panel so the layout can be measured and previewed without a running IDE: the panel
 * needs the IntelliJ platform, this does not. The panel and the preview test both render through
 * here, so what is measured is what ships.
 */
object ModelPlanView {

    /** One batch, as the HTML the panel puts in a `JBLabel`. */
    fun html(batch: BatchState): String {
        return "<html><b>${batch.position}/${batch.count} &middot; ${escape(batch.callTag)}</b>" +
            " &mdash; ${batch.phase.label} &middot; ${batch.totalRows} row(s)<br>" +
            "<span style='color:gray'>${escape(batch.localeSummary())}</span></html>"
    }

    /** The same content as plain text, for previews, logs and tests. */
    fun text(batch: BatchState): String {
        return "${batch.position}/${batch.count} · ${batch.callTag} — ${batch.phase.label} · " +
            "${batch.totalRows} row(s)\n    ${batch.localeSummary()}"
    }

    private fun escape(value: String): String = value
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
}
