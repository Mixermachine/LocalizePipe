package de.aarondietz.localizepipe.settings

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.progress.ProgressIndicator
import com.intellij.openapi.progress.ProgressManager
import com.intellij.openapi.progress.Task
import com.intellij.openapi.project.Project
import com.intellij.ui.JBColor
import com.intellij.util.ui.FormBuilder
import de.aarondietz.localizepipe.generated.GeneratedModelFamily
import de.aarondietz.localizepipe.generated.ModelCatalogGenerated
import de.aarondietz.localizepipe.onboarding.AxisResult
import de.aarondietz.localizepipe.onboarding.DownloadProgress
import de.aarondietz.localizepipe.onboarding.DownloadResult
import de.aarondietz.localizepipe.onboarding.HardwareReport
import de.aarondietz.localizepipe.onboarding.HardwareRequirements
import de.aarondietz.localizepipe.onboarding.OllamaModelDownloader
import de.aarondietz.localizepipe.onboarding.RunGate
import de.aarondietz.localizepipe.onboarding.diskShortNote
import de.aarondietz.localizepipe.onboarding.throughputLabel
import de.aarondietz.localizepipe.ollama.OllamaAutoStartTrigger
import de.aarondietz.localizepipe.ollama.OllamaGateResult
import de.aarondietz.localizepipe.ollama.OllamaOperationGate
import de.aarondietz.localizepipe.ollama.OllamaProcessControl
import de.aarondietz.localizepipe.ollama.startFailureMessage
import de.aarondietz.localizepipe.translation.InstalledModels
import de.aarondietz.localizepipe.translation.ModelRouting
import de.aarondietz.localizepipe.ui.swing.WrappingText
import java.awt.BorderLayout
import java.awt.Component
import java.awt.Dimension
import java.awt.FlowLayout
import java.awt.Font
import javax.swing.BorderFactory
import javax.swing.BoxLayout
import javax.swing.JButton
import javax.swing.JCheckBox
import javax.swing.JLabel
import javax.swing.JPanel
import javax.swing.JComponent
import javax.swing.SwingConstants
import javax.swing.SwingUtilities

/**
 * The Models section of the plugin settings page (Part 3).
 *
 * Owns everything the page needs to answer "what does the selected mode need, and what is here":
 * the mode selector, the required and optional groups, per-row state and actions, and the machine
 * line with its single advisory sentence.
 *
 * Rules it implements, from Part 3: the selector offers the two hybrids only (single model lives in
 * Advanced ▸ Routing); a row's WORD carries state and there are no ✅/❌ marks here; `Download`
 * pulls `installReference`, not the friendly tag; `Remove` deletes every installed spelling of the
 * family; a mode change downloads nothing and interrupts nothing; and row actions are out of band —
 * they never touch `isModified`, so pressing Cancel cannot revert a 17 GB download.
 */
internal class SettingsModelsPanel(
    private val project: Project,
    private val settings: TranslationSettingsService,
    /**
     * The wizard shows the models for the mode it is about to commit, which is not the stored mode
     * yet. Null means "the stored mode", which is what the settings page wants.
     */
    private val modeOverride: RoutingMode? = null,
    /**
     * False in the wizard, where the mode was chosen on the previous page: radios there could be
     * switched without the session learning about it, so the list would contradict the mode the run
     * goes on to commit.
     */
    private val showModeSelector: Boolean = true,
    /**
     * The wizard's own measurements, so the machine line and the page's advice cannot disagree.
     *
     * The wizard measures the PROJECT volume; the fallback here measures the home volume. Two
     * numbers on one page - "3 GB is free" above "143 GB free" - is worse than no number.
     */
    private val machineOverride: Pair<Double?, Double?>? = null,
    /**
     * Trigger used for the auto-start gate on model downloads. The settings page uses the default
     * ([OllamaAutoStartTrigger.MODELS_DOWNLOAD]); the wizard passes ONBOARDING_DOWNLOAD.
     */
    private val autoStartTrigger: OllamaAutoStartTrigger = OllamaAutoStartTrigger.MODELS_DOWNLOAD,
    /** Null-safe production resolution; supplied by the owning Settings page or wizard session. */
    private val processControlProvider: () -> OllamaProcessControl? = { null },
) {
    private val machineSummary = JLabel().apply {
        accessibleContext.accessibleName = "LocalizePipe.Models.MachineSummary"
    }
    private val machineWarning = JLabel().apply {
        accessibleContext.accessibleName = "LocalizePipe.Models.MachineWarning"
    }
    private val modeLabel = JLabel("Small hybrid — better of 9B and 12B per language")
    private val heavyNote = WrappingText(
        "Heavy models (27B, 35B) are not routed until measured.",
        wrapWidth = 540,
        maximumWidth = 620,
    ).apply {
        foreground = JBColor.GRAY
        font = font.deriveFont(font.size2D - 1f)
    }
    private val requiredHeader = JLabel("Required")
    private val requiredRows = JPanel()
    private val groupTotals = JLabel().apply {
        accessibleContext.accessibleName = "LocalizePipe.Models.Totals"
    }
    private val otherModelsToggle = JCheckBox("Other models in Ollama")
    private val otherModelsPanel = JPanel()

    private val rows = mutableListOf<Row>()

    /** Installed tag names, or null while unknown / when the daemon could not be asked. */
    @Volatile
    private var installedTags: Set<String>? = null

    /**
     * Test/preview seam: a render has no Ollama, so the installed states Part 3 draws would otherwise
     * never appear in an image. Production leaves this null and the daemon is asked.
     */
    internal var installedTagsOverride: Set<String>? = null

    /** Test seam: overrides process resolution without touching application services. */
    internal var ollamaProcessOverride: OllamaProcessControl? = null

    /** Test seams recording version-check/delete invocation threads and ordering without network. */
    internal var versionCheckerForTest: ((baseUrl: String, timeoutSeconds: Long) -> String?)? = null
    internal var modelDeleterForTest: ((baseUrl: String, spelling: String, timeoutSeconds: Long) -> Boolean)? = null

    private fun processControl(): OllamaProcessControl? = ollamaProcessOverride ?: processControlProvider()

    @Volatile
    private var isOperationRunning = false

    /** Last outcome per family, painted instead of "not installed" until the next attempt. */
    private val failures = java.util.concurrent.ConcurrentHashMap<String, String>()

    @Volatile
    private var disposed = false

    private var generation = 0

    private data class Row(
        val family: GeneratedModelFamily,
        val state: JLabel,
        val action: JButton,
    )

    val component: JPanel = build()

    private fun build(): JPanel {
        // Extended hybrid is hidden until the heavy families are measured: the only hybrid offered
        // is Small, and no heavy model is required or suggested.
        val selector = JPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            isOpaque = false
            add(modeLabel)
            add(heavyNote)
            components.filterIsInstance<JComponent>().forEach { it.alignmentX = Component.LEFT_ALIGNMENT }
            maximumSize = Dimension(Int.MAX_VALUE, preferredSize.height)
        }

        requiredRows.layout = BoxLayout(requiredRows, BoxLayout.Y_AXIS)
        otherModelsPanel.layout = BoxLayout(otherModelsPanel, BoxLayout.Y_AXIS)
        otherModelsPanel.isVisible = false
        otherModelsToggle.addActionListener { otherModelsPanel.isVisible = otherModelsToggle.isSelected; component.revalidate(); component.repaint() }

        val models = ClampedPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            isOpaque = false
            border = BorderFactory.createTitledBorder("Models")
            add(FormBuilder.createFormBuilder().addComponent(JLabel("How models are chosen")).panel)
            add(JLabel("Each language uses the best measured installed model."))
            if (showModeSelector) add(selector)
            add(javax.swing.JSeparator())
            add(requiredHeader)
            add(requiredRows)
            add(groupTotals)
            add(javax.swing.JSeparator())
            add(otherModelsToggle)
            add(otherModelsPanel)
            add(javax.swing.Box.createVerticalGlue())
            components.filterIsInstance<JComponent>().forEach { it.alignmentX = Component.LEFT_ALIGNMENT }
            otherModelsToggle.alignmentX = Component.LEFT_ALIGNMENT
        }

        val machine = ClampedPanel(BorderLayout(0, 2)).apply {
            isOpaque = false
            border = BorderFactory.createTitledBorder("This machine")
            add(machineSummary, BorderLayout.NORTH)
            add(machineWarning, BorderLayout.CENTER)
        }
        machineWarning.isVisible = false

        return JPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            isOpaque = false
            border = javax.swing.BorderFactory.createEmptyBorder(6, 0, 0, 0)
            add(machine)
            add(models)
            // A vertical BoxLayout hands the leftover height to its children, which is what the two
            // empty 90 px bands were. Glue takes it instead - clamping maximumSize to a preferred
            // height measured before layout was worse: the groups collapsed onto their contents.
            add(javax.swing.Box.createVerticalGlue())
            components.filterIsInstance<JComponent>().forEach {
                it.alignmentX = Component.LEFT_ALIGNMENT
            }
        }
    }

    // ---------------------------------------------------------------- state in, state out

    /** The mode this section represents: the wizard's override, or the stored product mode. */
    fun selectedMode(): RoutingMode = modeOverride ?: settings.routingMode

    /** The mode or model choice here is never a pending edit: Advanced ▸ Routing owns the mode. */
    fun isModified(): Boolean = false

    fun reload() {
        val mode = selectedMode()
        if (!mode.isHybrid) {
            modeLabel.text = "Single model — chosen in Advanced ▸ Routing"
        } else {
            modeLabel.text = "Small hybrid — better of 9B and 12B per language"
        }
        heavyNote.isVisible = mode.isHybrid
        rebuildRows()
        refreshMachineLine()
        refreshInstalledModels()
    }

    fun dispose() {
        disposed = true
        generation++
    }

    // ---------------------------------------------------------------- rows

    private fun familiesFor(mode: RoutingMode): Pair<List<GeneratedModelFamily>, List<GeneratedModelFamily>> {
        if (!mode.isHybrid) {
            // A stored single-model choice needs ONE family, and that family need not be one of the
            // hybrids' - drawing Small's pair here said "Required by Small hybrid" about the wrong
            // models.
            val chosen = settings.selectedFamilyId()?.let { ModelCatalogGenerated.family(it) }
            return listOfNotNull(chosen) to emptyList()
        }
        // Heavy families are unmeasured and never routed at this delivery, so no hybrid requires or
        // offers them.
        val required = ModelCatalogGenerated.smallHybridFamilies.mapNotNull { ModelCatalogGenerated.family(it) }
        return required to emptyList()
    }

    private fun rebuildRows() {
        val mode = selectedMode()
        val (required, _) = familiesFor(mode)
        rows.clear()
        requiredRows.removeAll()

        requiredHeader.text = if (!mode.isHybrid) {
            "Required by Single model"
        } else {
            "Required by Small hybrid"
        }
        requiredHeader.font = requiredHeader.font.deriveFont(Font.BOLD)
        for (family in required) requiredRows.add(buildRow(family))

        component.revalidate()
        component.repaint()
        refreshRowStates()
    }

    private fun buildRow(family: GeneratedModelFamily): JPanel {
        val state = JLabel("checking…").apply {
            foreground = JBColor.GRAY
            accessibleContext.accessibleName = "LocalizePipe.Models.State.${family.familyId}"
        }
        val action = JButton("Download").apply {
            isEnabled = false
            accessibleContext.accessibleName = "LocalizePipe.Models.Action.${family.familyId}"
        }
        rows.add(Row(family, state, action))
        action.addActionListener {
            if (action.text == "Remove") removeFamily(family) else downloadFamily(family)
        }

        val name = JLabel(family.displayName)
        val size = JLabel("${trimGb(family.storageGb)} GB").apply { foreground = JBColor.GRAY }
        // Name above, state under it. A single HTML label would have solved nothing: the layout
        // gives this row 36 px and the two lines need 32, measured. HTML would also have frozen the
        // colours, and a fixed grey name on a light theme is unreadable.
        val detail = JPanel(FlowLayout(FlowLayout.LEFT, 0, 0)).apply {
            isOpaque = false
            add(state)
        }
        val left = JPanel(BorderLayout()).apply {
            isOpaque = false
            add(name, BorderLayout.NORTH)
            add(detail, BorderLayout.SOUTH)
        }
        val right = JPanel(FlowLayout(FlowLayout.RIGHT, 8, 0)).apply {
            isOpaque = false
            add(size)
            add(action)
        }
        return object : JPanel(BorderLayout()) {
            // Asked at layout time: an unclamped row is stretched by the vertical BoxLayout, and one
            // clamped to a height measured a line too early had its second line cut.
            override fun getMaximumSize(): Dimension = Dimension(Int.MAX_VALUE, preferredSize.height)

            override fun getMinimumSize(): Dimension = Dimension(0, preferredSize.height)
        }.apply {
            isOpaque = false
            add(left, BorderLayout.CENTER)
            add(right, BorderLayout.EAST)
            alignmentX = Component.LEFT_ALIGNMENT
            border = BorderFactory.createEmptyBorder(2, 0, 2, 0)
        }
    }

    private fun refreshRowStates() {
        val tags = installedTags
        if (tags == null) {
            for (row in rows) {
                val failure = failures[row.family.familyId]
                row.state.text = failure ?: "checking…"
                row.state.foreground = if (failure != null) JBColor.RED else JBColor.GRAY
                row.action.isEnabled = false
            }
            groupTotals.text = "Checking installed models…"
            groupTotals.foreground = JBColor.GRAY
            otherModelsToggle.text = "Other models in Ollama"
            otherModelsToggle.isEnabled = false
            return
        }
        val installed = InstalledModels.Known(tags)
        for (row in rows) {
            val present = installed.hasAnyOf(row.family)
            val hfSpelling = tags.firstOrNull {
                it.startsWith("hf.co/") && ModelRouting.familyForTag(it)?.familyId == row.family.familyId
            }
            val failure = failures[row.family.familyId]
            row.state.text = when {
                failure != null -> failure
                !present -> "not installed"
                hfSpelling != null -> "installed · from Hugging Face"
                else -> "installed"
            }
            row.state.toolTipText = hfSpelling?.let { "Installed as $it" } ?: row.state.toolTipText
            row.state.foreground = if (present) JBColor(0x1F7A1F, 0x7ACF7A) else JBColor.GRAY
            row.action.text = if (present) "Remove" else "Download"
            row.action.isEnabled = !isOperationRunning
        }
        val mode = selectedMode()
        val required = familiesFor(mode).first
        val requiredGb = required.sumOf { it.storageGb }
        groupTotals.text = if (required.isEmpty()) {
            "No model selected in Advanced ▸ Routing"
        } else {
            "${trimGb(requiredGb)} GB required"
        }
        groupTotals.foreground = JBColor.GRAY
        refreshOtherModels(tags)
        // Visibility toggles change the preferred width of the detail line; without this the label
        // kept the bounds it had while hidden and the text was cut mid-token.
        component.revalidate()
        component.repaint()
    }

    private fun refreshOtherModels(tags: Set<String>) {
        // Anything not in the rows this page shows is "other" — including installed heavy models,
        // which are not routed at this delivery and must stay visible rather than vanish.
        val managed = familiesFor(selectedMode()).first.map { it.familyId }.toSet()
        val other = tags.filter { tag ->
            val family = ModelRouting.familyForTag(tag)
            family == null || family.familyId !in managed || family.deprecated
        }
        otherModelsToggle.text = "Other models in Ollama (${other.size})"
        if (other.isEmpty()) otherModelsToggle.isSelected = false
        otherModelsToggle.isEnabled = other.isNotEmpty()
        otherModelsPanel.removeAll()
        for (tag in other.sorted()) {
            otherModelsPanel.add(JLabel(tag).apply { foreground = JBColor.GRAY })
        }
        if (!otherModelsToggle.isSelected) otherModelsPanel.isVisible = false
    }

    // ---------------------------------------------------------------- machine line

    private fun refreshMachineLine() {
        val (memory, disk) = machineOverride
            ?: (TranslateGemmaSizingGuide.detectTotalSystemRamGb()?.toDouble() to
                TranslateGemmaSizingGuide.detectAvailableStorageGb()?.toDouble())
        // No sizing-guide tooltip here: it still recommended translategemma:27b on 32 GB machines,
        // which contradicts the measured hybrid and the heavy-families contract.
        machineSummary.toolTipText = null
        machineSummary.text = buildString {
            append(memory?.let { "${trimGb(it)} GB memory" } ?: "memory unknown")
            append(" · ")
            append(disk?.let { "${trimGb(it)} GB free" } ?: "free disk unknown")
        }
        // One advisory sentence, only for the axes that fail. No marks, no remedy, no caveat: those
        // belong to the wizard, where a user can act on them.
        val mode = selectedMode()
        val requirement = HardwareRequirements.forMode(mode, settings.selectedFamilyId())
        val report: HardwareReport = requirement.evaluate(memory, disk)
        if (report.isMet) {
            machineWarning.isVisible = false
            machineWarning.text = ""
            return
        }
        // One sentence per short axis, and the disk half keeps the escape hatch: the wizard used to
        // repeat this fact in its own line above, so the page said "3 GB is free" twice.
        machineWarning.text = buildString {
            if (report.memory is AxisResult.Short) {
                append(RunGate.describeShortfall(selectedMode(), report.copy(disk = AxisResult.Met)))
                append(". ")
            }
            diskShortNote(report)?.let { append(it) }
        }.trim()
        machineWarning.foreground = JBColor(0xAD6800, 0xE6B450)
        machineWarning.isVisible = true
    }

    // ---------------------------------------------------------------- installed state

    private fun refreshInstalledModels() {
        if (disposed) return
        installedTagsOverride?.let { preview ->
            installedTags = preview
            refreshRowStates()
            return
        }
        val current = ++generation
        val baseUrl = settings.ollamaBaseUrl()
        val timeout = settings.requestTimeoutSeconds()
        ApplicationManager.getApplication().executeOnPooledThread {
            val tags = OllamaModelAvailabilityChecker.installedModelNames(baseUrl, timeout)
            SwingUtilities.invokeLater {
                if (current != generation) return@invokeLater
                installedTags = tags
                refreshRowStates()
            }
        }
    }

    private fun downloadFamily(family: GeneratedModelFamily) {
        if (isOperationRunning) return
        failures.remove(family.familyId)
        setRunning(true)
        setRowState(family, "starting…")
        val baseUrl = settings.ollamaBaseUrl()
        val executablePath = settings.ollamaExecutablePath()
        val autoStart = settings.autoStartLocalOllamaEnabled()
        val timeoutSeconds = settings.requestTimeoutSeconds()
        val downloader = OllamaModelDownloader(
            baseUrl = { settings.ollamaBaseUrl() },
            timeoutSeconds = { settings.requestTimeoutSeconds() },
        )
        ProgressManager.getInstance().run(object : Task.Backgroundable(
            project,
            "LocalizePipe: Download ${family.displayName}",
            true,
        ) {
            private var lastLabel = "starting…"
            private var lastFailure: String? = null

            override fun run(indicator: ProgressIndicator) {
                indicator.isIndeterminate = true
                indicator.text = "Downloading ${family.displayName}"
                val gate = runCatching {
                    OllamaOperationGate.ensureAvailable(
                        baseUrl = baseUrl,
                        executablePathOverride = executablePath,
                        autoStartEnabled = autoStart,
                        trigger = autoStartTrigger,
                        shouldCancel = { indicator.isCanceled },
                        starterProvider = { processControl() },
                    )
                }.getOrElse { OllamaGateResult.Failed(it.message ?: "Ollama start could not be prepared.") }
                when (gate) {
                    is OllamaGateResult.Failed -> {
                        lastFailure = "failed — ${startFailureMessage(gate.reason)}"
                        return
                    }
                    OllamaGateResult.Cancelled -> {
                        lastFailure = "cancelled"
                        return
                    }
                    else -> Unit
                }
                if (indicator.isCanceled) {
                    lastFailure = "cancelled"
                    return
                }
                // G3: a pull from Hugging Face is broken before the floor, and the daemon carries a
                // critical download vulnerability. The wizard enforces it; a download started here
                // must too. The version check runs in this background task (never on EDT).
                val version = runCatching {
                    val checker = versionCheckerForTest
                    if (checker != null) {
                        checker.invoke(baseUrl, timeoutSeconds)
                    } else {
                        OllamaModelAvailabilityChecker.daemonVersion(baseUrl, timeoutSeconds)
                    }
                }.getOrNull()
                if (!OllamaVersionRequirement.isSupported(version)) {
                    lastFailure = "failed — Ollama ${version ?: "is not answering"}; " +
                        "${OllamaVersionRequirement.MINIMUM} or newer is needed"
                    return
                }
                val result = downloader.download(family.familyId) { progress: DownloadProgress ->
                    if (indicator.isCanceled) return@download false
                    val fraction = progress.fraction
                    if (fraction != null) {
                        indicator.isIndeterminate = false
                        indicator.fraction = fraction
                    }
                    val percent = fraction?.let { "${(it * 100).toInt()}%" }
                    // "stalled" instead of a silently dropped rate: a frozen percentage with no
                    // explanation is indistinguishable from a hang.
                    val rate = throughputLabel(progress.bytesPerSecond, progress.fraction)
                    lastLabel = listOfNotNull(progress.status.takeIf { percent == null }, percent, rate)
                        .joinToString(" · ")
                        .trim()
                    indicator.text2 = lastLabel
                    SwingUtilities.invokeLater { setRowState(family, lastLabel) }
                    true
                }
                // Recorded, not written to the indicator: the indicator is gone by the time the
                // row is read, and refreshInstalledModels would overwrite the row from /api/tags.
                lastFailure = when (result) {
                    DownloadResult.Downloaded -> null
                    is DownloadResult.Failed -> "failed — ${result.message}"
                    DownloadResult.Cancelled -> "cancelled"
                }
            }

            override fun onFinished() {
                lastFailure?.let { failures[family.familyId] = it }
                setRunning(false)
                refreshInstalledModels()
            }
        })
    }

    private fun removeFamily(family: GeneratedModelFamily) {
        if (isOperationRunning) return
        val spellings = installedTags?.filter { tag ->
            ModelRouting.familyForTag(tag)?.familyId == family.familyId
        }.orEmpty()
        if (spellings.isEmpty()) return
        setRunning(true)
        ProgressManager.getInstance().run(object : Task.Backgroundable(
            project,
            "LocalizePipe: Remove ${family.displayName}",
            true,
        ) {
            private var failed: String? = null

            override fun run(indicator: ProgressIndicator) {
                indicator.isIndeterminate = true
                indicator.text = "Removing ${family.displayName}"
                val gate = runCatching {
                    OllamaOperationGate.ensureAvailable(
                        baseUrl = settings.ollamaBaseUrl(),
                        executablePathOverride = settings.ollamaExecutablePath(),
                        autoStartEnabled = settings.autoStartLocalOllamaEnabled(),
                        trigger = OllamaAutoStartTrigger.MODELS_REMOVE,
                        shouldCancel = { indicator.isCanceled },
                        starterProvider = { processControl() },
                    )
                }.getOrElse { OllamaGateResult.Failed(it.message ?: "Ollama start could not be prepared.") }
                when (gate) {
                    is OllamaGateResult.Failed -> {
                        failed = "failed — ${startFailureMessage(gate.reason)}"
                        return
                    }
                    OllamaGateResult.Cancelled -> {
                        failed = "cancelled"
                        return
                    }
                    else -> Unit
                }
                if (indicator.isCanceled) {
                    failed = "cancelled"
                    return
                }
                for (spelling in spellings) {
                    if (indicator.isCanceled) {
                        failed = "cancelled"
                        return
                    }
                    indicator.text2 = "Removing $spelling"
                    val deleter = modelDeleterForTest
                    val ok = if (deleter != null) {
                        deleter.invoke(
                            settings.ollamaBaseUrl(),
                            spelling,
                            settings.requestTimeoutSeconds(),
                        )
                    } else {
                        OllamaModelAvailabilityChecker.deleteModel(
                            baseUrl = settings.ollamaBaseUrl(),
                            requestedModel = spelling,
                            timeoutSeconds = settings.requestTimeoutSeconds(),
                        )
                    }
                    if (!ok) failed = "could not be removed — $spelling"
                }
            }

            override fun onFinished() {
                failed?.let { failures[family.familyId] = it }
                setRunning(false)
                refreshInstalledModels()
            }
        })
    }

    private fun setRowState(family: GeneratedModelFamily, text: String) {
        rows.firstOrNull { it.family.familyId == family.familyId }?.let { row ->
            row.state.text = text
            row.state.foreground = JBColor.GRAY
        }
    }

    private fun setRunning(running: Boolean) {
        isOperationRunning = running
        for (row in rows) {
            row.action.isEnabled = !running
        }
        // Back/Cancel guards elsewhere read this through the rows: a mode change stays allowed, a
        // second transfer does not start.
        component.repaint()
    }

    // ---------------------------------------------------------------- assertions seam

    /** Family id to the text the row shows. Text is what a user reads, so it is what a test reads. */
    internal fun stateByFamily(): Map<String, String> = rows.associate { it.family.familyId to it.state.text }

    internal fun actionByFamily(): Map<String, String> = rows.associate { it.family.familyId to it.action.text }

    internal fun totalsText(): String = groupTotals.text

    /** Test seam: the one shortfall sentence, empty when the machine meets the mode's requirement. */
    internal fun machineWarningText(): String = if (machineWarning.isVisible) machineWarning.text else ""

    internal fun requiredFamilyIds(): List<String> = familiesFor(selectedMode()).first.map { it.familyId }

    internal fun optionalFamilyIds(): List<String> = familiesFor(selectedMode()).second.map { it.familyId }

    private fun trimGb(value: Double): String =
        if (value % 1.0 == 0.0) "${value.toInt()}" else String.format(java.util.Locale.ROOT, "%.1f", value)

}

/**
 * A panel that keeps its preferred height inside a vertical BoxLayout.
 *
 * `getMaximumSize()` is asked when the layout runs, not when the panel is built: clamping a captured
 * preferred size at construction collapsed these groups onto their contents.
 */
private class ClampedPanel(layout: java.awt.LayoutManager = java.awt.BorderLayout()) : JPanel(layout) {
    override fun getMaximumSize(): Dimension = Dimension(Int.MAX_VALUE, preferredSize.height)

    override fun getMinimumSize(): Dimension = Dimension(0, preferredSize.height)
}
