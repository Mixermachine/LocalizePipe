package de.aarondietz.localizepipe.ui.onboarding

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.project.Project
import com.intellij.openapi.ui.DialogWrapper
import com.intellij.openapi.ui.Messages
import com.intellij.ui.JBColor
import com.intellij.ui.components.JBScrollPane
import com.intellij.util.ui.JBUI
import com.intellij.util.ui.UIUtil
import de.aarondietz.localizepipe.LocalizePipeBundle.message
import de.aarondietz.localizepipe.generated.GeneratedModelFamily
import de.aarondietz.localizepipe.generated.LanguageRoutingGenerated
import de.aarondietz.localizepipe.generated.ModelCatalogGenerated
import de.aarondietz.localizepipe.model.LanguageTagResolver
import de.aarondietz.localizepipe.model.localeDisplayLabel
import de.aarondietz.localizepipe.onboarding.Advice
import de.aarondietz.localizepipe.onboarding.AdvicePolicy
import de.aarondietz.localizepipe.onboarding.Axis
import de.aarondietz.localizepipe.onboarding.AxisResult
import de.aarondietz.localizepipe.onboarding.HardwareReport
import de.aarondietz.localizepipe.onboarding.HardwareProbe
import de.aarondietz.localizepipe.onboarding.HardwareRequirements
import de.aarondietz.localizepipe.onboarding.ModelDownloader
import de.aarondietz.localizepipe.onboarding.OnboardingStore
import de.aarondietz.localizepipe.onboarding.Page
import de.aarondietz.localizepipe.onboarding.Requirements
import de.aarondietz.localizepipe.onboarding.RunGate
import de.aarondietz.localizepipe.onboarding.SetupTarget
import de.aarondietz.localizepipe.onboarding.TranslationSanity
import de.aarondietz.localizepipe.onboarding.SystemHardwareProbe
import de.aarondietz.localizepipe.scan.LanguageSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettingsStore
import de.aarondietz.localizepipe.settings.ProjectScanSettingsService
import de.aarondietz.localizepipe.settings.RoutingMode
import de.aarondietz.localizepipe.settings.SettingsModelsPanel
import de.aarondietz.localizepipe.settings.TranslationSettingsService
import de.aarondietz.localizepipe.translation.InstalledModels
import de.aarondietz.localizepipe.translation.ModelRouting
import de.aarondietz.localizepipe.translation.service.LocalAiTranslationService
import de.aarondietz.localizepipe.settings.OllamaVersionRequirement
import de.aarondietz.localizepipe.settings.OllamaModelAvailabilityChecker
import com.intellij.openapi.vfs.VfsUtil
import com.intellij.openapi.vfs.VirtualFileManager
import java.awt.BorderLayout
import java.awt.CardLayout
import java.awt.Component
import java.awt.Dimension
import java.awt.FlowLayout
import java.awt.Font
import java.io.File
import javax.swing.BorderFactory
import javax.swing.BoxLayout
import javax.swing.ButtonGroup
import javax.swing.JButton
import javax.swing.JCheckBox
import javax.swing.JComponent
import javax.swing.JEditorPane
import javax.swing.JLabel
import javax.swing.JPanel
import javax.swing.JRadioButton
import javax.swing.JTextField
import javax.swing.SwingUtilities

/**
 * The wizard's mutable state: what the pages read and write while the run is open.
 *
 * Separate from [OnboardingStore] (which persists what was COMMITTED) so a page can show a choice
 * without committing it, and so the store never has to know what a half-finished page looks like.
 */
internal class WizardSession(
    val project: Project,
    val settings: TranslationSettingsService,
    val scanSettings: ProjectScanSettingsService,
    val probe: HardwareProbe = SystemHardwareProbe,
    val downloader: ModelDownloader? = null,
) {
    var target: SetupTarget = SetupTarget.LOCAL
    var baseUrl: String = OnboardingProgressDefaults.BASE_URL
    var mode: RoutingMode = RoutingMode.SMALL_HYBRID
    var verifyPassed: Boolean = false
    var sourceLocale: String = "en"
    val targets: MutableSet<String> = linkedSetOf()

    fun requirements(mode: RoutingMode = this.mode): Requirements =
        HardwareRequirements.forMode(mode, settings.selectedFamilyId())

    fun report(mode: RoutingMode = this.mode): HardwareReport =
        requirements(mode).evaluate(probe.totalMemoryGb(), probe.freeDiskGb(project.basePath))

    fun copy(page: Page, key: String, vararg params: Any?): String =
        message("onboarding.${page.name.lowercase()}.$key", *params)
}

private object OnboardingProgressDefaults {
    const val BASE_URL = "http://127.0.0.1:11434"
}

/** One page of the wizard. Gates live in [canLeave]; everything visual is [component]. */
internal interface WizardPage {
    val page: Page
    fun title(): String
    fun component(): JComponent

    /** Called every time the page becomes visible, so a probe or a refresh can run then. */
    fun onEnter() {}

    /** Every block is a disabled primary button plus the sentence beside it. */
    fun canLeave(): Boolean = true

    /** Commits what leaving this page is responsible for. */
    fun commit() {}

    fun primaryLabel(): String = message("onboarding.next")

    fun dispose() {}
}

// ------------------------------------------------------------------------------------ pages

private fun htmlPanel(html: String): JComponent = JEditorPane().apply {
    contentType = "text/html"
    isEditable = false
    isOpaque = false
    putClientProperty(JEditorPane.HONOR_DISPLAY_PROPERTIES, true)
    text = "<html><body style='width:540px;font-family:sans-serif'>$html</body></html>"
    border = JBUI.Borders.empty()
    alignmentX = Component.LEFT_ALIGNMENT
}

/**
 * A page is a column with a left edge. Swing's vertical BoxLayout centres children horizontally by
 * default, which is what put the first wizard render's radios in the middle of a 620px page and cut
 * the labels off at the right edge.
 */
private fun <T : JPanel> T.leftAligned(): T {
    components.forEach { child ->
        when (child) {
            is JRadioButton -> child.isOpaque = false
            is JCheckBox -> child.isOpaque = false
            else -> Unit
        }
        if (child is JComponent) child.alignmentX = Component.LEFT_ALIGNMENT
    }
    return this
}

/**
 * Plain wrapped text. A JEditorPane honoured neither its body width nor the dialog width - the first
 * renders cut every intro line at the page edge - while a non-editable JTextArea wraps to whatever
 * width it is given.
 */
private fun paragraph(text: String): JComponent = javax.swing.JTextArea(text).apply {
    isEditable = false
    isOpaque = false
    lineWrap = true
    wrapStyleWord = true
    border = JBUI.Borders.empty()
    font = UIUtil.getLabelFont()
    foreground = UIUtil.getLabelForeground()
    alignmentX = Component.LEFT_ALIGNMENT
    // The height has to count the WRAPPED lines: a one-line preferred height clipped the second
    // line of every intro in the render.
    val metrics = getFontMetrics(font)
    val charsPerLine = (540 / metrics.charWidth('m')).coerceAtLeast(20)
    val wrappedLines = text.lines().sumOf { line ->
        maxOf(1, kotlin.math.ceil(line.length.toDouble() / charsPerLine).toInt())
    }
    val height = wrappedLines * metrics.height
    preferredSize = Dimension(540, height)
    maximumSize = Dimension(620, height)
}

private fun bold(text: String): String = "<b>$text</b>"

internal class WelcomePage(private val session: WizardSession) : WizardPage {
    override val page = Page.WELCOME
    override fun title(): String = message("onboarding.welcome.title")
    override fun component(): JComponent =
        JPanel(BorderLayout()).apply {
            add(paragraph(session.copy(Page.WELCOME, "body")), BorderLayout.NORTH)
        }
}

/**
 * Page 2 evaluates NO requirements: it reports only whether a daemon answers, and whether its
 * version is new enough. A version is a fact about a program, unlike a machine measurement.
 */
internal class TargetPage(private val session: WizardSession) : WizardPage {
    override val page = Page.TARGET
    private val local = JRadioButton(message("onboarding.target.local"), true)
    private val remote = JRadioButton(message("onboarding.target.remoteDisabled")).apply { isEnabled = false }
    private val status = JLabel(message("onboarding.target.checking")).apply { foreground = JBColor.GRAY }
    private val checkAgain = JButton(message("onboarding.target.checkAgain"))
    private var versionOk = false

    override fun title(): String = message("onboarding.target.title")

    override fun component(): JComponent {
        ButtonGroup().apply {
            add(local)
            add(remote)
        }
        checkAgain.addActionListener { probe() }
        val radios = JPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            isOpaque = false
            add(local)
            add(JLabel("    " + message("onboarding.target.localDetail")).apply { foreground = JBColor.GRAY })
            add(remote)
        }
        val install = JPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            isOpaque = false
            border = JBUI.Borders.emptyTop(8)
            add(JLabel(message("onboarding.target.installIntro")))
            add(JLabel(message("onboarding.target.installWindows")).apply { foreground = JBColor.GRAY })
            add(JLabel(message("onboarding.target.installLinux")).apply { foreground = JBColor.GRAY })
        }
        local.isOpaque = false
        remote.isOpaque = false
        return JPanel(BorderLayout(0, 8)).apply {
            add(JPanel().apply {
                layout = BoxLayout(this, BoxLayout.Y_AXIS)
                isOpaque = false
                add(JLabel(message("onboarding.target.question")).apply { font = font.deriveFont(Font.BOLD) })
                add(radios)
                add(install)
                leftAligned()
            }, BorderLayout.NORTH)
            add(JPanel(FlowLayout(FlowLayout.LEFT, 8, 0)).apply {
                isOpaque = false
                add(status)
                add(checkAgain)
            }, BorderLayout.SOUTH)
        }
    }

    override fun onEnter() = probe()

    /** The wizard re-evaluates the primary button after an asynchronous answer. */
    fun gateCallback(callback: () -> Unit) {
        onGateChanged = callback
    }

    override fun canLeave(): Boolean = versionOk

    override fun commit() {
        session.target = SetupTarget.LOCAL
    }

    private fun probe() {
        status.text = message("onboarding.target.checking")
        status.foreground = JBColor.GRAY
        versionOk = false
        val baseUrl = session.baseUrl
        ApplicationManager.getApplication().executeOnPooledThread {
            val version = session.probe.daemonVersion(baseUrl)
            SwingUtilities.invokeLater {
                when {
                    version == null -> {
                        status.text = message("onboarding.target.notAnswering", baseUrl)
                        status.foreground = JBColor(0xAD6800, 0xE6B450)
                    }
                    !OllamaVersionRequirement.isSupported(version) -> {
                        status.text = message(
                            "onboarding.target.tooOld",
                            version,
                            OllamaVersionRequirement.MINIMUM,
                        )
                        status.foreground = JBColor(0xAD6800, 0xE6B450)
                    }
                    else -> {
                        status.text = message("onboarding.target.answering", version)
                        status.foreground = JBColor(0x1F7A1F, 0x7ACF7A)
                        versionOk = true
                    }
                }
                onGateChanged()
            }
        }
    }

    private var onGateChanged: () -> Unit = {}

    fun onGateChanged(callback: () -> Unit) {
        onGateChanged = callback
    }
}

/**
 * Page 3 is the first page that evaluates anything, and it is advisory: Continue is always enabled,
 * and which box shows is [AdvicePolicy]'s answer, never the page's own arithmetic.
 */
internal class ModePage(private val session: WizardSession) : WizardPage {
    override val page = Page.MODE
    private val small = JRadioButton(message("onboarding.mode.small"), true)
    private val extended = JRadioButton(message("onboarding.mode.extended"))
    private val smallChips = JLabel()
    private val extendedChips = JLabel()
    private val adviceBox = JLabel().apply { isVisible = false }

    override fun title(): String = message("onboarding.mode.title")

    override fun component(): JComponent {
        ButtonGroup().apply {
            add(small)
            add(extended)
        }
        small.addActionListener { select(RoutingMode.SMALL_HYBRID) }
        extended.addActionListener { select(RoutingMode.EXTENDED_HYBRID) }

        val options = JPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            isOpaque = false
            add(optionRow(small, message("onboarding.mode.smallDetail"), smallChips))
            add(optionRow(extended, message("onboarding.mode.extendedDetail"), extendedChips))
        }
        adviceBox.border = JBUI.Borders.emptyTop(10)

        return JPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            isOpaque = false
            add(paragraph(session.copy(Page.MODE, "intro")))
            add(options)
            add(adviceBox)
            leftAligned()
        }
    }

    private fun optionRow(radio: JRadioButton, detail: String, chips: JLabel): JPanel = JPanel().apply {
        layout = BoxLayout(this, BoxLayout.Y_AXIS)
        isOpaque = false
        alignmentX = Component.LEFT_ALIGNMENT
        radio.isOpaque = false
        add(JPanel(FlowLayout(FlowLayout.LEFT, 6, 0)).apply {
            isOpaque = false
            alignmentX = Component.LEFT_ALIGNMENT
            add(radio)
            add(chips)
        })
        add(JLabel("    $detail").apply {
            foreground = JBColor.GRAY
            alignmentX = Component.LEFT_ALIGNMENT
        })
        border = JBUI.Borders.emptyBottom(6)
    }

    override fun onEnter() {
        // A stored single-model choice is shown as a fact, not as a selectable option: the wizard
        // never writes SPECIFIC (Part 3 rule 14).
        val stored = session.settings.routingMode
        if (!stored.isHybrid) {
            adviceBox.text = message("onboarding.mode.singleStored")
            adviceBox.isVisible = true
        }
        // An explicit choice wins: entering the page with Small preselected over a stored Extended
        // meant Continue silently downgraded it.
        session.mode = stored.takeIf { it.isHybrid } ?: session.mode
        select(session.mode)
    }

    private fun select(mode: RoutingMode) {
        session.mode = mode
        small.isSelected = mode == RoutingMode.SMALL_HYBRID
        extended.isSelected = mode == RoutingMode.EXTENDED_HYBRID
        val smallReport = session.report(RoutingMode.SMALL_HYBRID)
        val selectedReport = session.report(mode)
        smallChips.text = chips(session.requirements(RoutingMode.SMALL_HYBRID), smallReport)
        extendedChips.text = chips(session.requirements(RoutingMode.EXTENDED_HYBRID), session.report(RoutingMode.EXTENDED_HYBRID))
        renderAdvice(AdvicePolicy.decide(mode, selectedReport, smallReport))
    }

    private fun chips(requirements: Requirements, report: HardwareReport): String {
        fun chip(axis: Axis): String {
            val result = report.axis(axis)
            val mark = if (result is AxisResult.Met) "✅" else "❌"
            val value = when (axis) {
                Axis.MEMORY -> "${trim(requirements.memoryGb)}GB RAM"
                Axis.DISK -> "${trim(requirements.diskGb)}GB disk"
            }
            return "$mark $value"
        }
        return "- ${chip(Axis.MEMORY)}  - ${chip(Axis.DISK)}"
    }

    private fun renderAdvice(advice: Advice) {
        val selectedLabel = (if (session.mode == RoutingMode.SMALL_HYBRID) small else extended).text
        when (advice) {
            is Advice.None -> {
                adviceBox.isVisible = false
            }
            is Advice.Operator -> {
                val report = session.report()
                adviceBox.text = "<html><body style='width:520px'>" +
                    bold(message("onboarding.mode.adviceOperator", selectedLabel, RunGate.describeShortfall(session.mode, report).removePrefix("$selectedLabel needs "))) +
                    "<br><i>${message("onboarding.mode.adviceUnknown")}</i></body></html>"
                adviceBox.foreground = JBColor(0xAD6800, 0xE6B450)
                adviceBox.isVisible = true
            }
            is Advice.ModeNamed -> {
                adviceBox.text = "<html><body style='width:520px'>" +
                    message("onboarding.mode.adviceMode", selectedLabel, message("onboarding.mode.small")) +
                    "<br><i>${message("onboarding.mode.adviceUnknown")}</i></body></html>"
                adviceBox.foreground = JBColor(0xAD6800, 0xE6B450)
                adviceBox.isVisible = true
            }
        }
    }

    private fun trim(value: Double): String =
        if (value % 1.0 == 0.0) "${value.toInt()}" else String.format(java.util.Locale.ROOT, "%.1f", value)

    override fun commit() {
        // The mode the wizard proposes is recorded; the product's routing mode is written by the
        // settings page, never by a wizard run over a stored SPECIFIC (Part 3 rule 14).
        if (session.settings.routingMode.isHybrid) {
            session.settings.routingMode = session.mode
        }
    }
}

/** Page 4: only the models the chosen mode needs, with real downloads. */
internal class ModelsPage(private val session: WizardSession) : WizardPage {
    override val page = Page.MODELS
    private var panel: SettingsModelsPanel? = null
    private val host = JPanel(BorderLayout())

    override fun title(): String = message("onboarding.models.title")

    override fun component(): JComponent = JPanel(BorderLayout()).apply {
        add(paragraph(session.copy(Page.MODELS, "intro")), BorderLayout.NORTH)
        add(host, BorderLayout.CENTER)
    }

    override fun onEnter() {
        // Rebuilt per entry: the required set is a function of the mode chosen on the previous page.
        panel?.dispose()
        val models = SettingsModelsPanel(session.project, session.settings, session.mode)
        panel = models
        host.removeAll()
        host.add(models.component, BorderLayout.CENTER)
        host.revalidate()
        host.repaint()
    }

    override fun dispose() {
        panel?.dispose()
    }
}

/** Page 5: one short translation. It proves the pipeline, not the heavy models. */
internal class VerifyPage(private val session: WizardSession) : WizardPage {
    override val page = Page.VERIFY
    private val status = JLabel("")
    private val run = JButton(message("onboarding.verify.run"))
    private var passed = false

    override fun title(): String = message("onboarding.verify.title")

    override fun component(): JComponent {
        run.addActionListener { runVerification() }
        return JPanel(BorderLayout(0, 8)).apply {
            add(paragraph(session.copy(Page.VERIFY, "intro")), BorderLayout.NORTH)
            add(JPanel(FlowLayout(FlowLayout.LEFT, 8, 0)).apply {
                isOpaque = false
                add(run)
                add(status)
            }, BorderLayout.CENTER)
        }
    }

    override fun onEnter() {
        if (!passed) runVerification()
    }

    override fun canLeave(): Boolean = passed || session.settings.routingMode != RoutingMode.SPECIFIC

    override fun commit() {
        session.verifyPassed = passed
    }

    private fun runVerification() {
        run.isEnabled = false
        status.text = message("onboarding.verify.running")
        status.foreground = JBColor.GRAY
        val started = System.currentTimeMillis()
        ApplicationManager.getApplication().executeOnPooledThread {
            val result = runCatching { verify() }
            SwingUtilities.invokeLater {
                run.isEnabled = true
                val outcome = result.getOrNull()
                if (outcome != null) {
                    passed = true
                    status.text = message("onboarding.verify.passed", ((System.currentTimeMillis() - started) / 1000).toString(), outcome)
                    status.foreground = JBColor(0x1F7A1F, 0x7ACF7A)
                } else {
                    passed = false
                    status.text = message(
                        "onboarding.verify.failed",
                        result.exceptionOrNull()?.message ?: "no answer",
                    )
                    status.foreground = JBColor.RED
                }
            }
        }
    }

    private fun verify(): String {
        val tags = session.probe.installedTags(session.baseUrl).orEmpty()
        val installed = InstalledModels.Known(tags)
        val family = session.mode.familyIds
            .mapNotNull { ModelCatalogGenerated.family(it) }
            .firstOrNull { installed.hasAnyOf(it) }
            ?: throw IllegalStateException("No model of ${session.mode.label} is installed yet.")
        val tag = installed.tagFor(family)

        // D1: a bare /api/generate call proved only that Ollama answers, not that LocalizePipe
        // works. The settings Test panel already runs translateRows; verification does the same, so
        // a broken template, steering string or routing decision fails here instead of in a batch.
        val tempSettings = TranslationSettingsService().apply {
            ollamaBaseUrl = session.baseUrl
            routingMode = session.mode
            if (session.mode == RoutingMode.SPECIFIC) {
                setOllamaModelFromUi(tag)
            } else {
                ollamaModel = tag
            }
        }
        val service = LocalAiTranslationService(
            tempSettings,
            installedModelsProvider = { installed },
        ) { session.sourceLocale }
        val row = de.aarondietz.localizepipe.model.StringEntryRow(
            id = "__verify__",
            key = "__verify__",
            baseText = "Settings",
            localizedText = null,
            proposedText = null,
            localeTag = "de",
            localeQualifierRaw = "de",
            localeFilePath = null,
            resourceRootPath = "",
            moduleName = null,
            originKind = de.aarondietz.localizepipe.model.ResourceKind.ANDROID_RES,
            status = de.aarondietz.localizepipe.model.RowStatus.MISSING,
        )
        val result = service.translateRows(
            rows = listOf(row),
            onProgress = { _, _, _ -> },
            shouldCancel = { false },
        ).first()
        val text = result.proposedText?.trim().orEmpty()
        if (result.status == de.aarondietz.localizepipe.model.RowStatus.ERROR || text.isBlank()) {
            throw IllegalStateException(result.message ?: "the pipeline returned no text")
        }
        // A model that answers with its own reasoning is exactly the failure this exists to catch,
        // and the rule is shared with its test rather than inlined here.
        if (!TranslationSanity.looksLikeTranslation(text)) {
            throw IllegalStateException("the model answered with something other than a translation")
        }
        return text
    }
}

/**
 * Page 6: the project's languages. Source first, then a searchable target list over the whole
 * catalogue — the page must not offer a curated subset of the languages the plugin can translate.
 */
internal class LanguagesPage(private val session: WizardSession) : WizardPage {
    override val page = Page.LANGUAGES
    private val source = JTextField()
    private val search = JTextField()
    private val targetsPanel = JPanel()
    private val chosen = linkedSetOf<String>()
    private val allTags: List<String> = LanguageRoutingGenerated.all
        .filter { it.aliasOf == null }
        .map { it.tag }
        .distinct()
        .sorted()

    override fun title(): String = message("onboarding.languages.title")

    override fun component(): JComponent {
        source.text = session.sourceLocale
        chosen.addAll(session.targets)
        targetsPanel.layout = BoxLayout(targetsPanel, BoxLayout.Y_AXIS)
        targetsPanel.isOpaque = false
        refill()
        // Filtering must not lose a choice that is currently hidden.
        search.addCaretListener { refill() }

        // No nested scroll pane: the wizard body is already scrolled, and a nested viewport
        // rendered its content OUTSIDE itself in the gallery. The search box is what makes 231 rows
        // navigable.

        return JPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            isOpaque = false
            border = JBUI.Borders.empty(8)
            add(paragraph(session.copy(Page.LANGUAGES, "intro")))
            add(JPanel(FlowLayout(FlowLayout.LEFT, 8, 0)).apply {
                isOpaque = false
                add(JLabel(message("onboarding.languages.source")))
                add(source.apply { preferredSize = Dimension(120, preferredSize.height) })
                add(JLabel("English (recommended)").apply { foreground = JBColor.GRAY })
            })
            add(JLabel(
                "<html><body style='width:540px'>${message("onboarding.languages.sourceHint")}</body></html>",
            ).apply {
                foreground = JBColor.GRAY
                font = font.deriveFont(font.size2D - 1f)
            })
            add(JLabel(message("onboarding.languages.targets")).apply {
                font = font.deriveFont(Font.BOLD)
                border = JBUI.Borders.emptyTop(8)
            })
            add(search.apply {
                toolTipText = "Search ${allTags.size} languages"
                preferredSize = Dimension(240, preferredSize.height)
                alignmentX = Component.LEFT_ALIGNMENT
            })
            add(targetsPanel)
            leftAligned()
        }
    }

    /** Rebuilds the visible checkboxes for the current filter, keeping hidden choices in [chosen]. */
    private fun refill() {
        val query = search.text.trim().lowercase()
        targetsPanel.removeAll()
        for (tag in allTags) {
            val label = localeDisplayLabel(tag)
            if (query.isNotEmpty() && !label.lowercase().contains(query) && !tag.lowercase().contains(query)) {
                continue
            }
            val check = JCheckBox(label).apply {
                isOpaque = false
                isSelected = chosen.contains(tag)
                alignmentX = Component.LEFT_ALIGNMENT
                addActionListener {
                    if (isSelected) chosen.add(tag) else chosen.remove(tag)
                }
            }
            targetsPanel.add(check)
        }
        targetsPanel.revalidate()
        targetsPanel.repaint()
    }

    override fun commit() {
        session.sourceLocale = source.text.trim().ifBlank { "en" }
        session.targets.clear()
        session.targets.addAll(chosen)
        session.scanSettings.sourceLocaleTag = session.sourceLocale
        writeTargets()
    }

    /**
     * Persists the chosen targets as identity mappings. `translationLocaleTag = tag` is what makes
     * the entry survive serialisation at all: the store drops languages whose every field is the
     * default, so writing `LanguageSettings()` produced `"languages": {}` and lost the whole page.
     */
    private fun writeTargets(): Unit = blockOnWrite {
        if (session.targets.isEmpty()) return@blockOnWrite
        val rootPath = projectResourceRoot() ?: return@blockOnWrite
        val path = LocalizePipeSettingsStore.settingsFilePath(rootPath)
        val file = File(path)
        val existingText = if (file.exists()) file.readText() else ""
        val existing = if (existingText.isBlank()) {
            LocalizePipeSettings()
        } else {
            // An unreadable file is NOT treated as empty: overwriting it would delete the user's
            // steering strings because of a BOM or a hand-edited comma.
            val parsed = LocalizePipeSettingsStore.parse(existingText)
            if (parsed.languages.isEmpty() && existingText.contains("languages")) {
                throw IllegalStateException("$path could not be read; nothing was written")
            }
            parsed
        }
        val merged = LinkedHashMap(existing.languages)
        for (tag in session.targets) {
            merged[tag] = merged[tag] ?: LanguageSettings(translationLocaleTag = tag)
        }
        val target = File(path)
        target.parentFile?.mkdirs()
        // Write-then-rename: a crash mid-write must not leave invalid JSON in the project.
        val temp = File(path + ".tmp")
        temp.writeText(LocalizePipeSettingsStore.serialize(LocalizePipeSettings(languages = merged)))
        if (!temp.renameTo(target)) {
            target.writeText(temp.readText())
            temp.delete()
        }
        VirtualFileManager.getInstance().syncRefresh()
    }

    /** Off the EDT: this runs inside a dialog button handler, and it touches the file system. */
    private fun blockOnWrite(action: () -> Unit) {
        if (SwingUtilities.isEventDispatchThread()) {
            ApplicationManager.getApplication().executeOnPooledThread { runCatching(action) }
        } else {
            runCatching(action)
        }
    }

    private fun projectResourceRoot(): String? = session.project.basePath?.let { base ->
        val candidates = listOf("$base/src/main/res", "$base/app/src/main/res", "$base/composeApp/src/commonMain/composeResources")
        candidates.firstOrNull { File(it).isDirectory }
    } ?: session.project.basePath
}

internal class FilesPage(private val session: WizardSession) : WizardPage {
    override val page = Page.FILES
    override fun title(): String = message("onboarding.files.title")
    override fun component(): JComponent = JPanel().apply {
        layout = BoxLayout(this, BoxLayout.Y_AXIS)
        isOpaque = false
        add(paragraph(session.copy(Page.FILES, "intro")))
        add(JLabel("• " + message("onboarding.files.settings")))
        add(JLabel("• " + message("onboarding.files.hashes")))
        leftAligned()
    }
}

internal class ContextPage(private val session: WizardSession) : WizardPage {
    override val page = Page.CONTEXT
    override fun title(): String = message("onboarding.context.title")
    override fun component(): JComponent = JPanel().apply {
        layout = BoxLayout(this, BoxLayout.Y_AXIS)
        isOpaque = false
        add(paragraph(session.copy(Page.CONTEXT, "intro")))
        add(monospace(message("onboarding.context.example")))
        add(JLabel("<html><body style='width:520px'>${message("onboarding.context.exampleDetail")}</body></html>"))
        add(JLabel("<html><body style='width:520px'>${message("onboarding.context.bad")}</body></html>").apply {
            foreground = JBColor.GRAY
        })
        leftAligned()
    }

    private fun monospace(text: String): JComponent = JLabel(text).apply {
        font = Font(Font.MONOSPACED, Font.PLAIN, font.size)
        border = JBUI.Borders.empty(4, 0)
    }
}

internal class DonePage(private val session: WizardSession) : WizardPage {
    override val page = Page.DONE
    override fun title(): String = message("onboarding.done.title")
    override fun component(): JComponent = JPanel().apply {
        layout = BoxLayout(this, BoxLayout.Y_AXIS)
        isOpaque = false
        add(paragraph(message("onboarding.done.body")))
        add(JLabel(
            message(
                "onboarding.done.summary",
                session.mode.label,
                session.targets.takeIf { it.isNotEmpty() }?.joinToString(", ") ?: "—",
            ),
        ).apply { border = JBUI.Borders.emptyTop(8) })
        leftAligned()
    }

    override fun primaryLabel(): String = message("onboarding.finish")
}

// ------------------------------------------------------------------------------------ dialog

/**
 * Nine pages, one card at a time. `Not now` closes the wizard permanently for this installation
 * (`onboardingAutoOpenedAt`), which is the only prompt an empty project gets (D4).
 */
internal class OnboardingWizard(
    private val project: Project,
    private val store: OnboardingStore,
    private val settings: TranslationSettingsService,
    private val scanSettings: ProjectScanSettingsService,
    startAt: Page,
    private val onFinished: () -> Unit = {},
) : DialogWrapper(project, false) {
    private val session = WizardSession(project, settings, scanSettings)
    private val pages: List<WizardPage> = listOf(
        WelcomePage(session),
        TargetPage(session),
        ModePage(session),
        ModelsPage(session),
        VerifyPage(session),
        LanguagesPage(session),
        FilesPage(session),
        ContextPage(session),
        DonePage(session),
    )
    private var index: Int = pages.indexOfFirst { it.page == startAt }.coerceAtLeast(0)
    private val cards = JPanel(CardLayout())
    private val back = JButton(message("onboarding.back"))
    private val next = JButton(message("onboarding.next"))
    private val pageCounter = JLabel().apply { foreground = JBColor.GRAY }
    private val gateHint = JLabel().apply { foreground = JBColor(0xAD6800, 0xE6B450) }

    init {
        title = message("onboarding.title")
        init()
    }

    override fun createCenterPanel(): JComponent {
        pages.forEachIndexed { i, page ->
            cards.add(wrap(page), "p$i")
        }
        back.addActionListener { goBack() }
        next.addActionListener { goNext() }
        val buttons = JPanel(FlowLayout(FlowLayout.RIGHT, 8, 0)).apply {
            isOpaque = false
            add(gateHint)
            add(back)
            add(next)
        }
        val body = JPanel(BorderLayout(0, 8)).apply {
            border = JBUI.Borders.empty(10)
            add(cards, BorderLayout.CENTER)
            add(JPanel(BorderLayout()).apply {
                isOpaque = false
                add(pageCounter, BorderLayout.WEST)
                add(buttons, BorderLayout.EAST)
            }, BorderLayout.SOUTH)
        }
        // Wire the asynchronous gate: without this, "Check again" could turn the status green while
        // Continue stayed disabled until the page was re-entered.
        (pages[1] as? TargetPage)?.gateCallback { updateGate() }
        showPage(index)
        return body
    }

    private fun wrap(page: WizardPage): JComponent = JPanel(BorderLayout(0, 8)).apply {
        isOpaque = false
        add(JLabel(page.title()).apply { font = font.deriveFont(Font.BOLD, font.size2D.toFloat() + 3f) }, BorderLayout.NORTH)
        add(JBScrollPane(page.component()).apply {
            border = JBUI.Borders.empty()
            preferredSize = Dimension(560, 360)
        }, BorderLayout.CENTER)
    }

    private fun showPage(newIndex: Int) {
        index = newIndex.coerceIn(0, pages.lastIndex)
        (cards.layout as CardLayout).show(cards, "p$index")
        pages[index].onEnter()
        back.isEnabled = index > 0
        next.text = pages[index].primaryLabel()
        pageCounter.text = message("onboarding.pageOf", index + 1, pages.size)
        updateGate()
        cards.revalidate()
        cards.repaint()
    }

    private fun updateGate() {
        val canLeave = pages[index].canLeave()
        next.isEnabled = canLeave
        gateHint.text = if (canLeave) "" else message("onboarding.target.checking").let { "" }
    }

    private fun goBack() {
        if (index > 0) showPage(index - 1)
    }

    private fun goNext() {
        val page = pages[index]
        if (!page.canLeave()) return
        page.commit()
        store.commit(page.page, System.currentTimeMillis(), store.progress().copy(
            target = session.target,
            baseUrl = session.baseUrl,
            mode = session.mode,
            verifyPassedAt = if (session.verifyPassed) System.currentTimeMillis() else store.progress().verifyPassedAt,
        ))
        if (index == pages.lastIndex) {
            close(OK_EXIT_CODE)
            onFinished()
            return
        }
        // Info pages are skipped once the explanation has been read.
        var nextIndex = index + 1
        // `pages.lastIndex` is DONE, which is never skipped: stopping at lastIndex - 1 made the loop
        // skip FILES but then re-show CONTEXT, which had already been read.
        while (nextIndex < pages.lastIndex && !store.progress().shouldShow(pages[nextIndex].page)) {
            nextIndex++
        }
        showPage(nextIndex)
    }

    override fun doCancelAction() {
        // `Not now` is a durable choice: it is recorded so the wizard is not offered again.
        store.markAutoOpened(System.currentTimeMillis())
        super.doCancelAction()
    }

    override fun createActions(): Array<javax.swing.Action> = arrayOf(okAction)

    override fun dispose() {
        pages.forEach { it.dispose() }
        super.dispose()
    }
}

/** Opens the wizard: `Finish setup` from the tool window, or the one automatic offer. */
internal fun openOnboardingWizard(
    project: Project,
    startAt: Page? = null,
    onFinished: () -> Unit = {},
) {
    val store = OnboardingStore.instance()
    val progress = store.progress()
    val wizard = OnboardingWizard(
        project = project,
        store = store,
        settings = project.getService(TranslationSettingsService::class.java)
            ?: com.intellij.openapi.application.ApplicationManager.getApplication()
                .getService(TranslationSettingsService::class.java),
        scanSettings = project.getService(ProjectScanSettingsService::class.java),
        startAt = startAt ?: progress.nextIncomplete(),
        onFinished = onFinished,
    )
    wizard.show()
}

/** Called once per project open: offers the wizard only while it has never been dismissed. */
internal fun maybeAutoOpenOnboarding(project: Project) {
    val store = OnboardingStore.instance()
    if (!store.progress().shouldAutoOpen) return
    // Marked only after the wizard actually opened: an exception while building it would otherwise
    // consume the one automatic offer for this installation.
    runCatching { openOnboardingWizard(project) }
        .onSuccess { store.markAutoOpened(System.currentTimeMillis()) }
}
