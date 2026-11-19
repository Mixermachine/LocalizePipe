package de.aarondietz.localizepipe.ui.swing

import de.aarondietz.localizepipe.model.RowStatus
import de.aarondietz.localizepipe.model.StringEntryRow
import de.aarondietz.localizepipe.translation.BatchState
import com.intellij.ui.JBColor
import java.awt.Component
import javax.swing.JTree
import javax.swing.tree.DefaultMutableTreeNode
import javax.swing.tree.DefaultTreeCellRenderer

/**
 * The run, as a tree: model -> language -> the translations still needing work.
 *
 * Models are the things the user waits for, so they are the top level and are expanded by default.
 * Languages are the things they dip into, so they start collapsed: 231 expanded languages with their
 * rows would be a wall of text, and the model row already summarises them.
 */
object ModelPlanTree {

    /** Node payloads. Plain data so a rebuilt tree compares cheaply and tests can assert structure. */
    data class BatchNode(val callTag: String, val position: Int, val count: Int, val phaseLabel: String, val rowCount: Int)
    data class LanguageNode(val localeTag: String, val pendingCount: Int)
    data class TranslationNode(val rowId: String, val key: String, val status: String)

    /** Statuses the user still has to act on. READY and UP_TO_DATE are not work. */
    private val NEEDS_WORK = setOf(RowStatus.MISSING, RowStatus.SOURCE_CHANGED, RowStatus.ERROR)

    fun needsWork(row: StringEntryRow): Boolean = row.status in NEEDS_WORK

    fun build(batches: List<BatchState>, rows: List<StringEntryRow>): DefaultMutableTreeNode {
        val root = DefaultMutableTreeNode("root")
        if (batches.isEmpty()) return root

        val rowsByLocale = rows.filter { needsWork(it) }.groupBy { it.localeTag }

        for (batch in batches) {
            val batchNode = DefaultMutableTreeNode(
                BatchNode(
                    callTag = batch.callTag,
                    position = batch.position,
                    count = batch.count,
                    phaseLabel = batch.phase.label,
                    rowCount = batch.totalRows,
                ),
            )
            for (localeTag in batch.localeTags.distinct().sorted()) {
                val pending = rowsByLocale[localeTag].orEmpty()
                // Only languages with work are listed. On a 231-language run the expanded model was
                // burying the next model under ~120 rows of "nothing to do", which is noise: the
                // model row already carries the count.
                if (pending.isEmpty()) continue
                val languageNode = DefaultMutableTreeNode(LanguageNode(localeTag, pending.size))
                for (row in pending) {
                    languageNode.add(DefaultMutableTreeNode(TranslationNode(row.id, row.key, row.status.name)))
                }
                batchNode.add(languageNode)
            }
            root.add(batchNode)
        }
        return root
    }

    /**
     * Cheap change detector. The tool window repaints on every streamed token, so rebuilding the tree
     * per token would be wasteful; this collapses the state to the things the tree actually shows.
     */
    fun signature(batches: List<BatchState>, rows: List<StringEntryRow>): String {
        val plan = batches.joinToString(";") { "${it.callTag}:${it.position}:${it.phase}:${it.totalRows}" }
        val counts = rows.filter { needsWork(it) }
            .groupingBy { "${it.localeTag}:${it.status}" }
            .eachCount()
            .entries
            .sortedBy { it.key }
            .joinToString(",") { "${it.key}=${it.value}" }
        return "$plan|$counts"
    }

    fun batchLabel(node: BatchNode): String =
        "${node.position}/${node.count} · ${node.callTag} — ${node.phaseLabel} · ${node.rowCount} row(s)"

    fun languageLabel(node: LanguageNode): String =
        if (node.pendingCount == 0) "${node.localeTag} — nothing to do" else "${node.localeTag} — ${node.pendingCount} to do"

    fun translationLabel(node: TranslationNode): String =
        "${node.key} — ${node.status.lowercase().replace('_', ' ')}"

    /**
     * Which nodes the user has opened or closed, so a rebuild does not fight them.
     *
     * Models default to expanded, languages to collapsed; the two are therefore tracked opposite
     * ways round. Tracking expanded models instead would treat "all collapsed" (an empty set) as
     * "expand everything" and spring them back open on the next rebuild.
     */
    class ExpansionState {
        private val collapsedModels = mutableSetOf<String>()
        private val expandedLanguages = mutableSetOf<String>()

        fun record(payload: Any?, expanded: Boolean) {
            when (payload) {
                is BatchNode -> if (expanded) collapsedModels.remove(payload.callTag) else collapsedModels.add(payload.callTag)
                is LanguageNode -> if (expanded) expandedLanguages.add(payload.localeTag) else expandedLanguages.remove(payload.localeTag)
                else -> Unit
            }
        }

        fun shouldExpand(payload: Any?): Boolean = when (payload) {
            is BatchNode -> payload.callTag !in collapsedModels
            is LanguageNode -> payload.localeTag in expandedLanguages
            else -> false
        }

        fun collapsedModels(): Set<String> = collapsedModels.toSet()

        fun expandedLanguages(): Set<String> = expandedLanguages.toSet()
    }

    /** Renders the payloads as sentences instead of Kotlin data-class `toString`. */
    class Renderer : DefaultTreeCellRenderer() {
        override fun getTreeCellRendererComponent(
            tree: JTree?,
            value: Any?,
            selected: Boolean,
            expanded: Boolean,
            leaf: Boolean,
            row: Int,
            hasFocus: Boolean,
        ): Component {
            super.getTreeCellRendererComponent(tree, value, selected, expanded, leaf, row, hasFocus)
            val payload = (value as? DefaultMutableTreeNode)?.userObject
            text = when (payload) {
                is BatchNode -> batchLabel(payload)
                is LanguageNode -> languageLabel(payload)
                is TranslationNode -> translationLabel(payload)
                else -> ""
            }
            if (!selected) {
                foreground = when (payload) {
                    // Finished work is grey; failing work is red; changed source is amber. Without
                    // this every leaf looked identical and the status was only readable in the text.
                    is BatchNode -> if (payload.phaseLabel == "Done") JBColor.GRAY else tree?.foreground ?: foreground
                    is LanguageNode -> if (payload.pendingCount == 0) JBColor.GRAY else tree?.foreground ?: foreground
                    is TranslationNode -> when (payload.status) {
                        "ERROR" -> JBColor.RED
                        "SOURCE_CHANGED" -> JBColor(0xB26B00, 0xE0A94A)
                        else -> tree?.foreground ?: foreground
                    }
                    else -> tree?.foreground ?: foreground
                }
            }
            return this
        }
    }
}
