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
import de.aarondietz.localizepipe.ollama.ManagedEndpointResult
import de.aarondietz.localizepipe.ollama.OllamaAutoStartTrigger
import de.aarondietz.localizepipe.ollama.OllamaEndpoint
import de.aarondietz.localizepipe.ollama.OllamaEnsureResult
import de.aarondietz.localizepipe.ollama.OllamaGateResult
import de.aarondietz.localizepipe.ollama.OllamaOperationGate
import de.aarondietz.localizepipe.ollama.OllamaProcessControl
import de.aarondietz.localizepipe.ollama.productionOllamaProcessControl
import de.aarondietz.localizepipe.ollama.startFailureMessage
import de.aarondietz.localizepipe.onboarding.Advice
import de.aarondietz.localizepipe.onboarding.CancelBehavior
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
import de.aarondietz.localizepipe.onboarding.InstallGuide
import de.aarondietz.localizepipe.onboarding.Os
import de.aarondietz.localizepipe.onboarding.SystemHardwareProbe
import de.aarondietz.localizepipe.ui.swing.WrappingText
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
    /** Explicitly injected by the production wizard entry; null in direct/light-test construction. */
    val processControl: OllamaProcessControl? = null,
) {
    var target: SetupTarget = SetupTarget.LOCAL
    var baseUrl: String = OllamaEndpoint.normalizedDisplayUrl(
        runCatching { settings.ollamaBaseUrl() }.getOrNull(),
    )
    /** Startup auto-open suppresses auto-start for its initial page entry only. */
    var autoStartAllowedOnNextEnter: Boolean = true
    /**
     * Seeded from the stored mode: a resumed run (VERIFY / LANGUAGES / FILES) may never enter page 3,
     * and would otherwise verify - and rebuild the Models page - against Small Hybrid on an Extended
     * installation.
     */
    var mode: RoutingMode = settings.routingMode.takeIf { it.isHybrid } ?: RoutingMode.SMALL_HYBRID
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

/** The one string the verification translates; the echo check compares against it. */
private const val VERIFY_SOURCE_TEXT = "Settings"

/** One page of the wizard. Gates live in [canLeave]; everything visual is [component]. */
internal interface WizardPage {
    val page: Page
    fun title(): String
    fun component(): JComponent

    /** Called every time the page becomes visible, so a probe or a refresh can run then. */
    fun onEnter() {}

    /** Called when the user leaves this page (Back/Continue/close) so pending UI callbacks stop. */
    fun onLeave() {}

    /** Every block is a disabled primary button plus the sentence beside it. */
    fun canLeave(): Boolean = true

    /** Commits what leaving this page is responsible for. */
    fun commit() {}

    fun primaryLabel(): String = message("onboarding.next")

    /** The sentence beside a disabled primary button, or null when the page is not blocking. */
    fun blockReason(): String? = null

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
/**
 * Page prose. The width is the dialog's content width, because the wizard's pages are laid out at a
 * fixed size; [WrappingText] turns that into the wrapped height the page needs.
 */
private fun paragraph(text: String): JComponent =
    WrappingText(text, wrapWidth = 540, maximumWidth = 620)

private fun bold(text: String): String = "<b>$text</b>"

/** "fr" -> "French". The wizard has to name a language the user picked, not a fixed one. */
internal fun languageName(tag: String): String =
    runCatching { java.util.Locale.forLanguageTag(tag).getDisplayLanguage(java.util.Locale.ENGLISH) }
        .getOrNull()
        ?.takeIf { it.isNotBlank() && !it.equals(tag, ignoreCase = true) }
        ?: tag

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
    private val status = WrappingText(message("onboarding.target.checking"), wrapWidth = 540).apply {
        foreground = JBColor.GRAY
    }
    private val checkAgain = JButton(message("onboarding.target.checkAgain"))
    private val startOllama = JButton(message("onboarding.target.startOllama")).apply {
        accessibleContext.accessibleName = "LocalizePipe.Onboarding.StartOllama"
        isVisible = false
        isEnabled = false
    }
    private val autoStartCheckBox = JCheckBox(message("onboarding.target.autoStart")).apply {
        accessibleContext.accessibleName = "LocalizePipe.Onboarding.AutoStartOllama"
        toolTipText = "Applies only to a local loopback endpoint. LocalizePipe starts an installed Ollama only " +
            "when a user-initiated action needs it; external Ollama is never stopped. Changeable later in " +
            "Settings \u25b8 Advanced \u25b8 Connection."
        isOpaque = false
    }
    private val autoStartNote = WrappingText(message("onboarding.target.autoStartRemoteNote"), wrapWidth = 540).apply {
        foreground = JBColor.GRAY
        isVisible = false
    }
    private var versionOk = false
    /** Install instructions are advice for a failure state, not furniture: hidden while it answers. */
    private var install: JPanel? = null
    private val installIntro = JLabel()
    private var pageActive = false
    private var probeGeneration = 0L
    private var pageStarting = false

    override fun title(): String = message("onboarding.target.title")

    override fun component(): JComponent {
        ButtonGroup().apply {
            add(local)
            add(remote)
        }
        refreshAutoStartControl()
        checkAgain.addActionListener { probe(allowAutoStart = true) }
        startOllama.addActionListener { startOllamaExplicit() }
        val autoStartBlock = JPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            isOpaque = false
            add(autoStartCheckBox)
            add(autoStartNote)
        }
        val radios = JPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            isOpaque = false
            add(local)
            add(JLabel("    " + message("onboarding.target.localDetail")).apply { foreground = JBColor.GRAY })
            add(remote)
            add(autoStartBlock)
        }
        install = JPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            isOpaque = false
            border = JBUI.Borders.emptyTop(8)
            add(installIntro)
            // One line for this machine, with the address clickable where there is an address and a
            // Copy button to its right: the button copies the URL, or the command on Linux.
            add(JPanel(BorderLayout(8, 0)).apply {
                isOpaque = false
                add(installLine(), BorderLayout.CENTER)
                add(copyButton(), BorderLayout.EAST)
                maximumSize = Dimension(Int.MAX_VALUE, preferredSize.height)
                alignmentX = Component.LEFT_ALIGNMENT
            })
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
                // The answer sits under the instructions: pinned to the bottom of the dialog it
                // read as a footer, 400 px away from the thing it answers. The sentence wraps
                // instead of clipping (the not-answering copy names both buttons), and the buttons
                // sit on their own row so Start Ollama never gets pushed past the dialog edge.
                add(object : JPanel() {
                    override fun getMaximumSize(): Dimension = Dimension(Int.MAX_VALUE, preferredSize.height)
                }.apply {
                    layout = BoxLayout(this, BoxLayout.Y_AXIS)
                    isOpaque = false
                    border = JBUI.Borders.emptyTop(8)
                    add(status)
                    add(JPanel(FlowLayout(FlowLayout.LEFT, 8, 0)).apply {
                        isOpaque = false
                        add(checkAgain)
                        add(startOllama)
                        alignmentX = Component.LEFT_ALIGNMENT
                        maximumSize = Dimension(Int.MAX_VALUE, preferredSize.height)
                    })
                    alignmentX = Component.LEFT_ALIGNMENT
                })
                leftAligned()
            }, BorderLayout.NORTH)
        }
    }

    override fun onEnter() {
        pageActive = true
        probeGeneration++
        refreshAutoStartControl()
        probe(allowAutoStart = session.autoStartAllowedOnNextEnter)
    }

    /** Re-seeds from stored settings on entry so Back/Continue discards an uncommitted toggle. */
    private fun refreshAutoStartControl() {
        val localManaged = OllamaEndpoint.parseManaged(session.baseUrl) is ManagedEndpointResult.Managed
        autoStartCheckBox.isSelected = session.settings.autoStartLocalOllamaEnabled()
        autoStartCheckBox.isEnabled = localManaged
        autoStartNote.isVisible = !localManaged
    }

    override fun onLeave() {
        pageActive = false
        probeGeneration++
        pageStarting = false
    }

    override fun dispose() = onLeave()

    /**
     * The wizard re-evaluates the primary button after an asynchronous answer. Without this,
     * "Check again" could turn the status green while Continue stayed disabled.
     */
    private var onGateChanged: () -> Unit = {}

    fun gateCallback(callback: () -> Unit) {
        onGateChanged = callback
    }

    /** Render seam: this machine is one platform, and every line has to be seen before shipping. */
    internal var previewOs: Os? = null

    private fun currentOs(): Os = previewOs ?: InstallGuide.currentOs()

    private fun installLine(): JComponent {
        val line = InstallGuide.partsFor(currentOs())
        if (line.link == null) {
            return JPanel().apply {
                layout = BoxLayout(this, BoxLayout.X_AXIS)
                isOpaque = false
                add(JLabel("${line.prefix} ").apply { foreground = JBColor.GRAY })
                // The command itself in the normal ink: it is code, and it is selectable so it can
                // be copied by hand as well as by the button.
                add(WrappingText(line.command ?: line.prefix, wrapWidth = 420))
            }
        }
        // Prefix, clickable address, suffix: the address acts the way an address should, and the
        // sentence around it still reads as a sentence.
        return JPanel().apply {
            layout = BoxLayout(this, BoxLayout.X_AXIS)
            isOpaque = false
            add(JLabel(line.prefix).apply { foreground = JBColor.GRAY })
            add(com.intellij.ui.components.labels.LinkLabel<Any?>(line.link, null, { _, _ ->
                com.intellij.ide.BrowserUtil.browse(InstallGuide.DOWNLOAD_URL)
            }).apply {
                // Laid out at exactly its text width, the last glyph was painted against the edge.
                border = JBUI.Borders.emptyRight(2)
                // The link underlines on hover by default; the tooltip says where it goes, for the
                // readers who do not hover.
                toolTipText = InstallGuide.DOWNLOAD_URL
            })
            add(JLabel(line.suffix).apply { foreground = JBColor.GRAY })
        }
    }

    private fun copyButton(): JButton {
        val os = currentOs()
        return JButton(message("onboarding.target.copy")).apply {
            toolTipText = InstallGuide.copyTextFor(os)
            addActionListener {
                val clipboard = java.awt.Toolkit.getDefaultToolkit().systemClipboard
                clipboard.setContents(java.awt.datatransfer.StringSelection(InstallGuide.copyTextFor(os)), null)
                text = message("onboarding.target.copied")
                // Back to "Copy" so the button stays usable; a permanent "Copied" is a dead button.
                javax.swing.Timer(1200) { text = message("onboarding.target.copy") }.apply {
                    isRepeats = false
                    start()
                }
            }
        }
    }

    /** Test seam: whether the page is telling the user to install or update Ollama. */
    internal fun instructionsVisible(): Boolean = install?.isVisible == true

    override fun canLeave(): Boolean = versionOk

    // No blockReason override: the page already prints the status sentence beside "Check again",
    // and repeating it in the bottom hint bar showed the same sentence twice.

    override fun commit() {
        session.target = SetupTarget.LOCAL
        if (autoStartCheckBox.isEnabled) {
            session.settings.setAutoStartLocalOllamaEnabledFromUi(autoStartCheckBox.isSelected)
        }
    }

    private fun pageInactive(generation: Long): Boolean =
        !pageActive || generation != probeGeneration

    private fun probe(allowAutoStart: Boolean = true) {
        val generation = ++probeGeneration
        pageStarting = false
        status.text = message("onboarding.target.checking")
        status.foreground = JBColor.GRAY
        versionOk = false
        install?.isVisible = false
        install?.parent?.revalidate()
        startOllama.isVisible = false
        startOllama.isEnabled = false
        val baseUrl = session.baseUrl
        val localManaged = OllamaEndpoint.parseManaged(baseUrl) is ManagedEndpointResult.Managed
        val control = session.processControl
        val autoStart = allowAutoStart && session.settings.autoStartLocalOllamaEnabled() &&
            localManaged && control != null
        if (autoStart) {
            pageStarting = true
            status.text = message("onboarding.target.startingOllama")
            status.foreground = JBColor.GRAY
            ApplicationManager.getApplication().executeOnPooledThread {
                val gate = runCatching {
                    OllamaOperationGate.ensureAvailable(
                        baseUrl = baseUrl,
                        executablePathOverride = null,
                        autoStartEnabled = true,
                        trigger = OllamaAutoStartTrigger.ONBOARDING_TARGET,
                        shouldCancel = { pageInactive(generation) },
                        starterProvider = { control },
                    )
                }.getOrElse { OllamaGateResult.Failed(it.message ?: "Could not start Ollama.") }
                if (pageInactive(generation)) return@executeOnPooledThread
                when (gate) {
                    is OllamaGateResult.Failed -> SwingUtilities.invokeLater {
                        if (!pageInactive(generation)) applyStartFailure(gate.reason)
                    }
                    OllamaGateResult.Cancelled -> SwingUtilities.invokeLater {
                        if (!pageInactive(generation)) applyVersion(null)
                    }
                    else -> {
                        if (pageInactive(generation)) return@executeOnPooledThread
                        val version = session.probe.daemonVersion(baseUrl)
                        SwingUtilities.invokeLater {
                            if (!pageInactive(generation)) applyVersion(version)
                        }
                    }
                }
            }
            return
        }
        ApplicationManager.getApplication().executeOnPooledThread {
            val version = session.probe.daemonVersion(baseUrl)
            SwingUtilities.invokeLater {
                if (!pageInactive(generation)) applyVersion(version)
            }
        }
    }

    private fun startOllamaExplicit() {
        val control = session.processControl ?: return
        if (pageStarting) return
        val baseUrl = session.baseUrl
        if (OllamaEndpoint.parseManaged(baseUrl) !is ManagedEndpointResult.Managed) return
        val generation = ++probeGeneration
        pageStarting = true
        status.text = message("onboarding.target.startingOllama")
        status.foreground = JBColor.GRAY
        install?.isVisible = false
        startOllama.isVisible = true
        startOllama.isEnabled = false
        startOllama.parent?.revalidate()
        install?.parent?.revalidate()
        ApplicationManager.getApplication().executeOnPooledThread {
            val result = runCatching {
                control.startManually(baseUrl, null)
            }.getOrElse { OllamaEnsureResult.Failed(it.message ?: "Could not start Ollama.") }
            if (pageInactive(generation)) return@executeOnPooledThread
            SwingUtilities.invokeLater {
                if (pageInactive(generation)) return@invokeLater
                when (result) {
                    is OllamaEnsureResult.Available -> {
                        pageStarting = false
                        probe(allowAutoStart = false)
                    }
                    is OllamaEnsureResult.Failed -> applyStartFailure(result.reason)
                    OllamaEnsureResult.NotManaged -> applyStartFailure(
                        "Local Ollama process management supports only http://127.0.0.1 or http://[::1].",
                    )
                    OllamaEnsureResult.Cancelled -> {
                        pageStarting = false
                        applyVersion(null)
                    }
                }
            }
        }
    }

    private fun applyStartFailure(reason: String) {
        val generation = probeGeneration
        pageStarting = false
        versionOk = false
        val full = startFailureMessage(reason)
        val detail = full.removePrefix("Could not start Ollama:").trim().ifEmpty { full }
        status.text = message("onboarding.target.startFailed", detail.take(300))
        status.foreground = JBColor.RED
        installIntro.text = message("onboarding.target.installIntro")
        install?.isVisible = true
        install?.parent?.revalidate()
        install?.parent?.repaint()
        updateStartButton(null)
        onGateChanged()
        if (generation != probeGeneration) return
    }

    private fun updateStartButton(version: String?) {
        val localManaged = OllamaEndpoint.parseManaged(session.baseUrl) is ManagedEndpointResult.Managed
        val reachableAndAvailable = localManaged && session.processControl != null && version == null && !pageStarting
        startOllama.isVisible = reachableAndAvailable
        startOllama.isEnabled = reachableAndAvailable
        startOllama.parent?.revalidate()
        startOllama.parent?.repaint()
    }

    /**
     * Everything the answer changes, in one place.
     *
     * Also a render seam: the answer is posted to the EDT, which a render test is holding, so the
     * page would otherwise only ever be photographed in its "Checking…" state.
     */
    internal fun applyVersion(version: String?) {
        when {
            version == null -> {
                status.text = message(
                    "onboarding.target.notAnswering",
                    OllamaEndpoint.sanitizeForMessage(session.baseUrl),
                )
                status.foreground = JBColor(0xAD6800, 0xE6B450)
                versionOk = false
                installIntro.text = message("onboarding.target.installIntro")
            }
            !OllamaVersionRequirement.isSupported(version) -> {
                status.text = message("onboarding.target.tooOld", version, OllamaVersionRequirement.MINIMUM)
                status.foreground = JBColor(0xAD6800, 0xE6B450)
                versionOk = false
                // "Install it" would be wrong advice for a version that is merely old.
                installIntro.text = message("onboarding.target.updateIntro", OllamaVersionRequirement.MINIMUM)
            }
            else -> {
                status.text = message("onboarding.target.answering", version)
                status.foreground = JBColor(0x2E7D32, 0x4CAF50)
                versionOk = true
            }
        }
        pageStarting = false
        install?.isVisible = !versionOk
        updateStartButton(version)
        status.revalidate()
        install?.parent?.revalidate()
        install?.parent?.repaint()
        onGateChanged()
    }

}

internal class ModePage(private val session: WizardSession) : WizardPage {
    override val page = Page.MODE
    private val small = JRadioButton(message("onboarding.mode.small"), true)
    private val smallChips = JLabel()
    private val adviceBox = AdviceBox()
    private val storedNote = JLabel().apply { isVisible = false; foreground = JBColor.GRAY }

    override fun title(): String = message("onboarding.mode.title")

    override fun component(): JComponent {
        small.addActionListener {
            if (small.isSelected) {
                modeTouched = true
                select(RoutingMode.SMALL_HYBRID)
            }
        }

        val options = JPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            isOpaque = false
            add(optionRow(small, message("onboarding.mode.smallDetail"), smallChips))
            maximumSize = Dimension(Int.MAX_VALUE, preferredSize.height)
            alignmentX = Component.LEFT_ALIGNMENT
        }

        return JPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            isOpaque = false
            add(paragraph(session.copy(Page.MODE, "intro")))
            add(options)
            add(adviceBox)
            add(storedNote)
            leftAligned()
        }
    }

    /**
     * One option: radio + hardware chips on a row that keeps its own height, the description directly
     * under it. A plain JPanel has an unbounded maximum height, so the wizard's box layout used to
     * stretch it and leave the description 150 px below its radio.
     */
    private fun optionRow(radio: JRadioButton, detail: String, chips: JLabel): JPanel = object : JPanel() {
        init {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            isOpaque = false
            alignmentX = Component.LEFT_ALIGNMENT
            radio.isOpaque = false
            val radioRow = JPanel(FlowLayout(FlowLayout.LEFT, 6, 0)).apply {
                isOpaque = false
                alignmentX = Component.LEFT_ALIGNMENT
                add(radio)
                add(chips)
            }
            radioRow.maximumSize = Dimension(Int.MAX_VALUE, radioRow.preferredSize.height)
            add(radioRow)
            add(JLabel("    $detail").apply {
                foreground = JBColor.GRAY
                alignmentX = Component.LEFT_ALIGNMENT
            })
            border = JBUI.Borders.emptyBottom(6)
        }

        override fun getMaximumSize(): Dimension = Dimension(Int.MAX_VALUE, preferredSize.height)
        override fun getMinimumSize(): Dimension = Dimension(0, preferredSize.height)
    }

    override fun onEnter() {
        // Extended hybrid is hidden until the heavy families are measured: the only hybrid offered is
        // Small. A stored SPECIFIC is the product's mode and stays untouched unless the user picks
        // Small explicitly (Part 3 rule 14: the wizard never writes SPECIFIC).
        val stored = session.settings.routingMode
        modeTouched = false
        session.mode = RoutingMode.SMALL_HYBRID
        storedNote.isVisible = !stored.isHybrid
        storedNote.text = if (stored.isHybrid) "" else message("onboarding.mode.singleStored")
        // Leave the radio unselected for a stored single-model choice: an already-selected radio
        // would say Small is active while the product is still SPECIFIC, and Continue would keep SPECIFIC.
        small.isSelected = stored.isHybrid
        refresh()
    }

    private var modeTouched = false

    private fun select(mode: RoutingMode) {
        session.mode = mode
        small.isSelected = true
        refresh()
    }

    private fun refresh() {
        val smallReport = session.report(RoutingMode.SMALL_HYBRID)
        smallChips.text = chips(session.requirements(RoutingMode.SMALL_HYBRID), smallReport)
        renderAdvice(AdvicePolicy.decide(RoutingMode.SMALL_HYBRID, smallReport, smallReport))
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
        when (advice) {
            is Advice.None -> adviceBox.hideAdvice()
            is Advice.Operator -> {
                val report = session.report(RoutingMode.SMALL_HYBRID)
                // RunGate speaks with the full label ("Small hybrid (recommended) needs …"); the page
                // has already named the mode, so only the shortfall stays.
                val shortfall = RunGate.describeShortfall(RoutingMode.SMALL_HYBRID, report)
                    .removePrefix("${RoutingMode.SMALL_HYBRID.label} needs ")
                adviceBox.showAdvice(message("onboarding.mode.adviceOperator", small.text, shortfall))
            }
            is Advice.ModeNamed -> {
                // Unreachable while only Small is offered; kept so the copy cannot go stale if a
                // second mode returns.
                adviceBox.showAdvice(message("onboarding.mode.adviceMode", message("onboarding.mode.small"), message("onboarding.mode.small")))
            }
        }
    }

    private fun trim(value: Double): String =
        if (value % 1.0 == 0.0) "${value.toInt()}" else String.format(java.util.Locale.ROOT, "%.1f", value)

    override fun commit() {
        // The radio is Small or nothing: only an explicit choice replaces a stored SPECIFIC.
        if (modeTouched) {
            session.settings.routingMode = RoutingMode.SMALL_HYBRID
        }
    }
}

/**
 * The advisory box under the mode options: wrapped text instead of an HTML label.
 *
 * A JLabel with `<body style='width:520px'>` clipped the operator sentence at the right edge and
 * broke a word in half ("…15GB free d / are free)"); [WrappingText] wraps to the page width and
 * reports its real height, and the box refuses to stretch like the option rows do.
 */
private class AdviceBox : JPanel() {
    private val main = WrappingText("", wrapWidth = 540, maximumWidth = 620).apply {
        foreground = JBColor(0xAD6800, 0xE6B450)
    }
    private val hint = WrappingText(message("onboarding.mode.adviceUnknown"), wrapWidth = 540, maximumWidth = 620).apply {
        foreground = JBColor(0xAD6800, 0xE6B450)
    }

    init {
        layout = BoxLayout(this, BoxLayout.Y_AXIS)
        isOpaque = false
        isVisible = false
        border = JBUI.Borders.emptyTop(10)
        main.alignmentX = Component.LEFT_ALIGNMENT
        hint.alignmentX = Component.LEFT_ALIGNMENT
        add(main)
        add(hint)
    }

    override fun getMaximumSize(): Dimension = Dimension(Int.MAX_VALUE, preferredSize.height)
    override fun getMinimumSize(): Dimension = Dimension(0, preferredSize.height)

    fun showAdvice(mainText: String) {
        main.text = mainText
        isVisible = true
        revalidate()
        repaint()
    }

    fun hideAdvice() {
        isVisible = false
    }
}

/** Page 4: only the models the chosen mode needs, with real downloads. */
internal class ModelsPage(private val session: WizardSession) : WizardPage {
    override val page = Page.MODELS
    private var panel: SettingsModelsPanel? = null
    private val host = JPanel(BorderLayout())

    /** Render seam, mirroring the settings page: rows without a live daemon. */
    internal var installedTagsOverride: Set<String>? = null

    override fun title(): String = message("onboarding.models.title")

    override fun component(): JComponent = JPanel(BorderLayout()).apply {
        add(JPanel(BorderLayout()).apply {
            isOpaque = false
            add(paragraph(session.copy(Page.MODELS, "intro")), BorderLayout.NORTH)
        }, BorderLayout.NORTH)
        add(host, BorderLayout.CENTER)
    }

    override fun onEnter() {
        // Rebuilt per entry: the required set is a function of the mode chosen on the previous page.
        panel?.dispose()
        // Same probe, same volume: the machine line must not contradict the advice next to it.
        val models = SettingsModelsPanel(
            session.project,
            session.settings,
            session.mode,
            showModeSelector = false,
            machineOverride = session.probe.totalMemoryGb() to session.probe.freeDiskGb(session.project.basePath),
            autoStartTrigger = OllamaAutoStartTrigger.ONBOARDING_DOWNLOAD,
            processControlProvider = { session.processControl },
        )
        models.installedTagsOverride = installedTagsOverride
        // Without this the page was two empty boxes: the panel builds its rows on reload(), and no
        // caller in the wizard had one.
        models.reload()
        panel = models
        host.removeAll()
        host.add(models.component, BorderLayout.CENTER)
        host.revalidate()
        host.repaint()
    }

    /** Test seam: what the machine group says, so a render can assert content instead of bytes. */
    internal fun machineWarningText(): String = panel?.machineWarningText().orEmpty()

    /** Test seam: the rows the page built. Empty was the bug: nothing called the panel's reload(). */
    internal fun requiredFamilyIds(): List<String> = panel?.requiredFamilyIds().orEmpty()

    override fun dispose() {
        panel?.dispose()
    }
}

/** Page 5: one short translation. It proves the pipeline, not the heavy models. */
internal class VerifyPage(private val session: WizardSession) : WizardPage {
    override val page = Page.VERIFY
    private val status = JLabel("")
    private val run = JButton(message("onboarding.verify.run")).apply {
        accessibleContext.accessibleName = "LocalizePipe.Onboarding.Verify.Run"
    }
    private var passed = false
    private var passedStatusText: String? = null

    private class RunCancellation {
        @Volatile
        var cancelled: Boolean = false
    }

    @Volatile
    private var activeRun: RunCancellation? = null
    @Volatile
    private var pageActive = true
    @Volatile
    private var generation = 0L

    /** Test seam: replaces the real translation call so cancellation can be asserted deterministically. */
    internal var translateForTest: ((shouldCancel: () -> Boolean) -> String)? = null

    override fun title(): String = message("onboarding.verify.title")

    override fun component(): JComponent {
        run.addActionListener { runVerification(explicit = true) }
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
        pageActive = true
        if (!passed) {
            runVerification(explicit = false)
        } else {
            // Back/re-entry after a cancelled second run must not leave the page stuck disabled.
            run.isEnabled = true
            passedStatusText?.let { text ->
                status.text = text
                status.foreground = JBColor(0x1F7A1F, 0x7ACF7A)
            }
        }
    }

    override fun onLeave() {
        pageActive = false
        activeRun?.cancelled = true
        generation++
    }

    override fun dispose() {
        // A silent daemon must not leave the dialog stuck on "Translating …" with no way out.
        activeRun?.cancelled = true
        pageActive = false
        generation++
    }

    override fun canLeave(): Boolean = passed || session.settings.routingMode != RoutingMode.SPECIFIC

    // The status sentence ("Translating …", "Into … answered", "Not working yet: …") sits next to
    // the Run button; repeating it in the bottom hint bar was noise.

    override fun commit() {
        session.verifyPassed = passed
    }

    /**
     * The language this page proves: the first chosen target, never the source itself (en -> en
     * proves nothing). Named, because the old copy said "into German" no matter what was chosen.
     */
    private val verifyTarget: String
        get() = session.targets.firstOrNull { it != session.sourceLocale }
            // A fresh run reaches Verify before Languages is chosen: pick a measured language that
            // is not the source, never the source itself (de -> de proved nothing).
            ?: if (session.sourceLocale == "de") "fr" else "de"

    private fun runVerification(explicit: Boolean) {
        val generationAtStart = ++generation
        val runCancellation = RunCancellation()
        activeRun = runCancellation
        run.isEnabled = false
        val baseUrl = session.baseUrl
        val localManaged = OllamaEndpoint.parseManaged(baseUrl) is ManagedEndpointResult.Managed
        val autoStart = session.settings.autoStartLocalOllamaEnabled() && localManaged &&
            session.processControl != null && (explicit || session.autoStartAllowedOnNextEnter)
        if (autoStart) {
            status.text = message("onboarding.target.startingOllama")
        } else {
            status.text = message("onboarding.verify.running", languageName(verifyTarget))
        }
        status.foreground = JBColor.GRAY
        val started = System.currentTimeMillis()
        ApplicationManager.getApplication().executeOnPooledThread {
            val gateFailure: String? = if (autoStart) {
                val gate = runCatching {
                    OllamaOperationGate.ensureAvailable(
                        baseUrl = baseUrl,
                        executablePathOverride = null,
                        autoStartEnabled = true,
                        trigger = OllamaAutoStartTrigger.ONBOARDING_VERIFY,
                        shouldCancel = {
                            runCancellation.cancelled || !pageActive || generationAtStart != generation
                        },
                        starterProvider = { session.processControl },
                    )
                }.getOrElse { OllamaGateResult.Failed(it.message ?: "Could not start Ollama.") }
                when (gate) {
                    is OllamaGateResult.Failed -> startFailureMessage(gate.reason)
                    OllamaGateResult.Cancelled -> "Ollama start was cancelled."
                    else -> null
                }
            } else {
                null
            }
            if (runCancellation.cancelled || !pageActive || generationAtStart != generation) {
                return@executeOnPooledThread
            }
            val result: Result<String>? = if (gateFailure != null) null else runCatching { verify(runCancellation) }
            if (runCancellation.cancelled || !pageActive || generationAtStart != generation) {
                return@executeOnPooledThread
            }
            SwingUtilities.invokeLater {
                if (runCancellation.cancelled || !pageActive || generationAtStart != generation) return@invokeLater
                run.isEnabled = true
                val outcome = result?.getOrNull()
                if (outcome != null) {
                    passed = true
                    status.text = message(
                        "onboarding.verify.passed",
                        languageName(verifyTarget),
                        ((System.currentTimeMillis() - started) / 1000).toString(),
                        outcome,
                    )
                    passedStatusText = status.text
                    status.foreground = JBColor(0x1F7A1F, 0x7ACF7A)
                } else {
                    passed = false
                    passedStatusText = null
                    val failureMessage = OllamaEndpoint.sanitizeForMessage(
                        gateFailure ?: result?.exceptionOrNull()?.message ?: "no answer",
                    ).ifBlank { "no answer" }
                    status.text = message("onboarding.verify.failed", failureMessage)
                    status.foreground = JBColor.RED
                }
            }
        }
    }

    private fun verify(runCancellation: RunCancellation): String {
        // null means "could not ask", which must not be reported as "nothing installed".
        val tags = session.probe.installedTags(session.baseUrl)
            ?: throw IllegalStateException(
                "Nothing answers at ${OllamaEndpoint.sanitizeForMessage(session.baseUrl)}. Is Ollama running?",
            )
        val installed = InstalledModels.Known(tags)
        // The SMALLEST installed family, because the page promises not to test the heavy models.
        val family = session.mode.familyIds
            .mapNotNull { ModelCatalogGenerated.family(it) }
            .filter { installed.hasAnyOf(it) }
            .minByOrNull { it.storageGb }
            ?: throw IllegalStateException("No model of ${session.mode.label} is installed yet.")
        val tag = installed.tagFor(family)

        // D1: a bare /api/generate call proved only that Ollama answers, not that LocalizePipe
        // works. The settings Test panel already runs translateRows; verification does the same, so
        // a broken template, steering string or routing decision fails here instead of in a batch.
        val tempSettings = TranslationSettingsService().apply {
            ollamaBaseUrl = session.baseUrl
            routingMode = session.mode
            // A user who raised the timeout for a 27B must not be told the pipeline is broken by a
            // 45 s default.
            timeoutSecondsConfig = session.settings.requestTimeoutSeconds()
            retryCountConfig = session.settings.retryCount()
            temperatureConfig = session.settings.temperature()
            removeAddedTrailingPeriodConfig = session.settings.removeAddedTrailingPeriod()
            setAllowBelowBarTranslationsFromUi(session.settings.allowBelowBarTranslations())
            if (session.mode == RoutingMode.SPECIFIC) {
                setOllamaModelFromUi(tag)
            } else {
                ollamaModel = tag
            }
        }
        val service = LocalAiTranslationService(
            tempSettings,
            installedModelsProvider = { installed },
            sourceLocaleTagProvider = { session.sourceLocale },
        )
        val row = de.aarondietz.localizepipe.model.StringEntryRow(
            id = "__verify__",
            key = "__verify__",
            baseText = VERIFY_SOURCE_TEXT,
            localizedText = null,
            proposedText = null,
            localeTag = verifyTarget,
            localeQualifierRaw = verifyTarget,
            localeFilePath = null,
            resourceRootPath = "",
            moduleName = null,
            originKind = de.aarondietz.localizepipe.model.ResourceKind.ANDROID_RES,
            status = de.aarondietz.localizepipe.model.RowStatus.MISSING,
        )
        val text: String = translateForTest?.invoke { runCancellation.cancelled } ?: run {
            val result = service.translateRows(
                rows = listOf(row),
                onProgress = { _, _, _ -> },
                shouldCancel = { runCancellation.cancelled },
            ).first()
            val resultText = result.proposedText?.trim().orEmpty()
            if (result.status == de.aarondietz.localizepipe.model.RowStatus.ERROR || resultText.isBlank()) {
                throw IllegalStateException(result.message ?: "the pipeline returned no text")
            }
            resultText
        }
        // A model that answers with its own reasoning is exactly the failure this exists to catch,
        // and the rule is shared with its test rather than inlined here.
        if (!TranslationSanity.verifies(VERIFY_SOURCE_TEXT, text)) {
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
    private val source = JTextField().apply {
        accessibleContext.accessibleName = "LocalizePipe.Onboarding.SourceLocale"
    }
    private val search = JTextField().apply {
        accessibleContext.accessibleName = "LocalizePipe.Onboarding.LanguageSearch"
    }
    private val targetsPanel = JPanel()
    private val chosen = linkedSetOf<String>()
    private val countLabel = JLabel()
    private val allTags: List<String> = LanguageRoutingGenerated.all
        .filter { it.aliasOf == null }
        .map { it.tag }
        .distinct()
        .sorted()

    override fun title(): String = message("onboarding.languages.title")

    override fun component(): JComponent {
        // A resumed run must show what the project already has: the previous version showed "en"
        // and no ticks, and Continue then wrote that over a project whose source is something else.
        session.sourceLocale = session.scanSettings.sourceLocaleTag.ifBlank { session.sourceLocale }
        source.text = session.sourceLocale
        if (session.targets.isEmpty()) session.targets.addAll(existingTargets())
        chosen.addAll(session.targets)
        targetsPanel.layout = BoxLayout(targetsPanel, BoxLayout.Y_AXIS)
        targetsPanel.isOpaque = false
        refill()
        // Filtering must not lose a choice that is currently hidden. A CaretListener fires on every
        // caret MOVE and rebuilt all 231 checkboxes per arrow key; this debounces actual typing.
        val filterDebounce = javax.swing.Timer(150) { refill() }.apply { isRepeats = false }
        search.document.addDocumentListener(object : javax.swing.event.DocumentListener {
            override fun insertUpdate(e: javax.swing.event.DocumentEvent?) = filterDebounce.restart()
            override fun removeUpdate(e: javax.swing.event.DocumentEvent?) = filterDebounce.restart()
            override fun changedUpdate(e: javax.swing.event.DocumentEvent?) = filterDebounce.restart()
        })

        // No nested scroll pane: the wizard body is already scrolled, and a nested viewport
        // rendered its content OUTSIDE itself in the gallery. The search box is what makes 231 rows
        // navigable.

        val sourceNote = JLabel(sourceNoteText(source.text)).apply { foreground = JBColor.GRAY }
        source.document.addDocumentListener(object : javax.swing.event.DocumentListener {
            override fun insertUpdate(e: javax.swing.event.DocumentEvent?) { sourceNote.text = sourceNoteText(source.text) }
            override fun removeUpdate(e: javax.swing.event.DocumentEvent?) { sourceNote.text = sourceNoteText(source.text) }
            override fun changedUpdate(e: javax.swing.event.DocumentEvent?) { sourceNote.text = sourceNoteText(source.text) }
        })
        countLabel.foreground = JBColor.GRAY
        updateCountLabel()

        return JPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            isOpaque = false
            border = JBUI.Borders.empty(8)
            add(paragraph(session.copy(Page.LANGUAGES, "intro")))
            add(JPanel(FlowLayout(FlowLayout.LEFT, 8, 0)).apply {
                isOpaque = false
                add(JLabel(message("onboarding.languages.source")))
                add(source.apply { preferredSize = Dimension(120, preferredSize.height) })
                add(sourceNote)
                alignmentX = Component.LEFT_ALIGNMENT
                maximumSize = Dimension(Int.MAX_VALUE, preferredSize.height)
            })
            add(paragraph(message("onboarding.languages.sourceHint")).apply {
                (this as WrappingText).foreground = JBColor.GRAY
                font = font.deriveFont(font.size2D - 1f)
            })
            add(JPanel(FlowLayout(FlowLayout.LEFT, 8, 0)).apply {
                isOpaque = false
                add(JLabel(message("onboarding.languages.targets")).apply {
                    font = font.deriveFont(Font.BOLD)
                })
                add(countLabel)
                border = JBUI.Borders.emptyTop(8)
                alignmentX = Component.LEFT_ALIGNMENT
                maximumSize = Dimension(Int.MAX_VALUE, preferredSize.height)
            })
            add(JPanel(FlowLayout(FlowLayout.LEFT, 8, 0)).apply {
                isOpaque = false
                add(JLabel("Search"))
                add(search.apply {
                    toolTipText = "Search ${allTags.size} languages"
                    preferredSize = Dimension(300, preferredSize.height)
                })
                alignmentX = Component.LEFT_ALIGNMENT
                maximumSize = Dimension(Int.MAX_VALUE, preferredSize.height)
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
                accessibleContext.accessibleName = "LocalizePipe.Onboarding.Target.$tag"
                isOpaque = false
                isSelected = chosen.contains(tag)
                alignmentX = Component.LEFT_ALIGNMENT
                addActionListener {
                    if (isSelected) chosen.add(tag) else chosen.remove(tag)
                    updateCountLabel()
                }
            }
            targetsPanel.add(check)
        }
        updateCountLabel()
        targetsPanel.revalidate()
        targetsPanel.repaint()
    }

    private fun updateCountLabel() {
        countLabel.text = when (chosen.size) {
            0 -> "(none selected yet)"
            1 -> "(1 selected)"
            else -> "(${chosen.size} selected)"
        }
    }

    private fun sourceNoteText(tag: String): String =
        if (tag.trim().equals("en", ignoreCase = true) || tag.isBlank()) "English (recommended)"
        else "source is not English — output quality may vary"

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
        val rootPath = projectResourceRoot()
        if (rootPath == null) {
            throw IllegalStateException("No resource folder was found in this project; languages were not saved.")
        }
        val kind = if (rootPath.replace('\\', '/').contains("composeResources")) {
            de.aarondietz.localizepipe.model.ResourceKind.COMPOSE_RESOURCES
        } else {
            de.aarondietz.localizepipe.model.ResourceKind.ANDROID_RES
        }
        val result = de.aarondietz.localizepipe.scan.LocalizePipeSettingsStore.updateRootScope(rootPath, kind) { scope ->
            val merged = LinkedHashMap(scope.languages)
            // Removing a tick removes the target: an add-only merge made the page unable to ever
            // drop a language, while still looking like it had. Steering/disabled rows and existing
            // bindings are preserved.
            merged.keys.retainAll { tag ->
                tag in session.targets || merged.getValue(tag).instructions != null || merged.getValue(tag).disabled
            }
            for (tag in session.targets) {
                merged[tag] = merged[tag] ?: LanguageSettings(translationLocaleTag = tag)
            }
            val profileId = de.aarondietz.localizepipe.model.ProjectLocaleProfiles.forProject(session.project, kind)
            val bindings = if (profileId == null) {
                // Unknown profile: keep existing rows and bindings untouched; never guess a binding.
                scope.folderBindings
            } else {
                de.aarondietz.localizepipe.model.PlatformLocaleRegistry.ensureCanonicalBindings(
                    resourceRootPath = rootPath,
                    kind = kind,
                    profileId = profileId,
                    languages = merged,
                    existingBindings = scope.folderBindings,
                )
            }
            scope.copy(languages = merged, folderBindings = bindings)
        }
        if (result is de.aarondietz.localizepipe.scan.SettingsWriteResult.Failure) {
            throw IllegalStateException("${result.code}: ${result.message}")
        }
        // Settings are persisted directly to disk (read by the scanner via LocalizePipeSettingsStore);
        // no VFS refresh is needed here, and syncRefresh from blockOnWrite's pooled thread would
        // violate the platform write-intent requirement.
    }

    private fun existingTargets(): Set<String> {
        val rootPath = projectResourceRoot() ?: return emptySet()
        val kind = if (rootPath.replace('\\', '/').contains("composeResources")) {
            de.aarondietz.localizepipe.model.ResourceKind.COMPOSE_RESOURCES
        } else {
            de.aarondietz.localizepipe.model.ResourceKind.ANDROID_RES
        }
        return when (val read = LocalizePipeSettingsStore.loadForRoot(rootPath, kind)) {
            is de.aarondietz.localizepipe.scan.SettingsReadResult.Ok -> read.scope.languages.keys
            is de.aarondietz.localizepipe.scan.SettingsReadResult.Failure -> emptySet()
        }
    }

    /** Off the EDT: this runs inside a dialog button handler, and it touches the file system. */
    private fun blockOnWrite(action: () -> Unit) {
        val report: (Throwable) -> Unit = { failure ->
            ApplicationManager.getApplication().invokeLater {
                Messages.showErrorDialog(
                    session.project,
                    failure.message ?: failure.javaClass.simpleName,
                    "LocalizePipe: languages not saved",
                )
            }
        }
        if (SwingUtilities.isEventDispatchThread()) {
            ApplicationManager.getApplication().executeOnPooledThread { runCatching(action).onFailure(report) }
        } else {
            runCatching(action).onFailure(report)
        }
    }

    /**
     * The folder the scanner would use. No fallback to the project root: `settingsFilePath()` takes
     * the parent of whatever it is given, so a fallback wrote `localizepipe-settings.json` NEXT TO the
     * repository - the exact opposite of what the Files page promises.
     */
    private fun projectResourceRoot(): String? = session.project.basePath?.let { base ->
        listOf(
            "$base/src/main/res",
            "$base/app/src/main/res",
            "$base/composeApp/src/commonMain/composeResources",
            "$base/src/commonMain/composeResources",
        ).firstOrNull { File(it).isDirectory }
    }
}

internal class FilesPage(private val session: WizardSession) : WizardPage {
    override val page = Page.FILES
    override fun title(): String = message("onboarding.files.title")
    override fun component(): JComponent = JPanel().apply {
        layout = BoxLayout(this, BoxLayout.Y_AXIS)
        isOpaque = false
        add(paragraph(session.copy(Page.FILES, "intro")))
        // Wrapped paragraphs, not labels: the second bullet was clipped at the page edge.
        add(paragraph("• " + message("onboarding.files.settings")))
        add(paragraph("• " + message("onboarding.files.hashes")))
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
        // Wrapped text, not HTML labels: the example sentence was clipped at the page edge.
        add(paragraph(message("onboarding.context.exampleDetail")))
        add((paragraph(message("onboarding.context.bad")) as WrappingText).apply {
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
    private val summary = WrappingText("", wrapWidth = 540, maximumWidth = 620).apply {
        border = JBUI.Borders.emptyTop(8)
    }

    override fun title(): String = message("onboarding.done.title")

    override fun component(): JComponent {
        refreshSummary()
        return JPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            isOpaque = false
            add(paragraph(message("onboarding.done.body")))
            add(summary)
            leftAligned()
        }
    }

    override fun onEnter() = refreshSummary()

    /**
     * The page component is built with the wizard, before Languages commits the chosen targets
     * and Mode commits a mode change. Refresh on entry so the summary reports the current state.
     */
    private fun refreshSummary() {
        // The mode the product actually has now: a stored single-model choice the wizard left
        // untouched is "Specific model only", not the Small hybrid the hidden page defaulted to.
        val actualMode = session.settings.routingMode.label
        val targets = session.targets.takeIf { it.isNotEmpty() }
            ?.joinToString(", ") { localeDisplayLabel(it) }
            ?: "—"
        summary.text = message("onboarding.done.summary", actualMode, targets)
        summary.revalidate()
        summary.repaint()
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
    private val processControl: OllamaProcessControl? = null,
    private val autoOpened: Boolean = false,
    probe: HardwareProbe = SystemHardwareProbe,
) : DialogWrapper(project, false) {
    private val session = WizardSession(project, settings, scanSettings, probe = probe, processControl = processControl)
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
    private var shownIndex: Int = -1
    private val cards = JPanel(CardLayout())
    private val back = JButton(message("onboarding.back"))
    private val next = JButton(message("onboarding.next"))
    private val pageCounter = JLabel().apply { foreground = JBColor.GRAY }
    private val gateHint = JLabel().apply { foreground = JBColor(0xAD6800, 0xE6B450) }

    init {
        title = message("onboarding.title")
        init()
        // The platform's "Cancel" reads like "nothing was decided"; the truth is that this wizard
        // will not offer itself again for this installation.
        setCancelButtonText(message("onboarding.notNow"))
    }

    override fun createCenterPanel(): JComponent {
        pages.forEachIndexed { i, page ->
            cards.add(wrap(page), "p$i")
        }
        back.accessibleContext.accessibleName = "LocalizePipe.Onboarding.Back"
        next.accessibleContext.accessibleName = "LocalizePipe.Onboarding.Next"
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
        pages.filterIsInstance<TargetPage>().firstOrNull()?.gateCallback { updateGate() }
        // Startup auto-open must not spawn Ollama on its initial page entry (even when resumed at
        // TARGET/VERIFY with auto-start already enabled). Explicit actions and later navigation
        // restore auto-start normally.
        session.autoStartAllowedOnNextEnter = !autoOpened
        showPage(index)
        session.autoStartAllowedOnNextEnter = true
        return body
    }

    private fun wrap(page: WizardPage): JComponent = JPanel(BorderLayout(0, 8)).apply {
        isOpaque = false
        add(JLabel(page.title()).apply { font = font.deriveFont(Font.BOLD, font.size2D + 3f) }, BorderLayout.NORTH)
        add(JBScrollPane(page.component()).apply {
            border = JBUI.Borders.empty()
            preferredSize = Dimension(560, 360)
        }, BorderLayout.CENTER)
    }

    private fun showPage(newIndex: Int) {
        val target = newIndex.coerceIn(0, pages.lastIndex)
        if (shownIndex in pages.indices && shownIndex != target) {
            pages[shownIndex].onLeave()
        }
        index = target
        shownIndex = target
        (cards.layout as CardLayout).show(cards, "p$index")
        pages[index].onEnter()
        back.isEnabled = index > 0
        // "Not now" completes on the last page rather than asking to abandon a finished run, so the
        // button is hidden there instead of lying about what it does.
        cancelAction.isEnabled = pages[index].page != Page.DONE
        next.text = pages[index].primaryLabel()
        next.accessibleContext.accessibleName = if (pages[index].page == Page.DONE) {
            "LocalizePipe.Onboarding.Finish"
        } else {
            "LocalizePipe.Onboarding.Next"
        }
        pageCounter.text = message("onboarding.pageOf", index + 1, pages.size)
        updateGate()
        cards.revalidate()
        cards.repaint()
    }

    private fun updateGate() {
        val canLeave = pages[index].canLeave()
        next.isEnabled = canLeave
        // A disabled Continue with no sentence is exactly what the page contract forbids.
        gateHint.text = if (canLeave) "" else pages[index].blockReason().orEmpty()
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
            mode = session.settings.routingMode,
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
        if (store.progress().cancelBehavior(pages[index].page) == CancelBehavior.FINISH) {
            // Nothing left to skip on the last page: verification passed, models are installed. A run
            // that got this far is finished even when the dialog is closed instead of confirmed.
            pages[index].commit()
            store.commit(
                Page.DONE,
                System.currentTimeMillis(),
                store.progress().copy(
                    target = session.target,
                    baseUrl = session.baseUrl,
                    mode = session.settings.routingMode,
                    verifyPassedAt = if (session.verifyPassed) System.currentTimeMillis() else store.progress().verifyPassedAt,
                ),
            )
            close(OK_EXIT_CODE)
            onFinished()
            return
        }
        // Leaving setup is allowed, but not silently: the plugin still works, yet nothing is
        // installed or configured, so a translation will refuse until the user returns.
        val choice = Messages.showYesNoDialog(
            project,
            message("onboarding.skip.body"),
            message("onboarding.skip.title"),
            message("onboarding.skip.confirm"),
            message("onboarding.skip.cancel"),
            Messages.getWarningIcon(),
        )
        if (choice != Messages.YES) return
        // `Not now` is a durable choice: it is recorded so the wizard is not offered again.
        store.markAutoOpened(System.currentTimeMillis())
        super.doCancelAction()
    }

    /**
     * Only the dialog's Cancel button ("Not now"): the custom Back / Continue row lives in the
     * centre panel and is the only way forward. Returning `okAction` here rendered a second "OK"
     * button whose default `doOKAction` closed the wizard without committing anything.
     */
    override fun createActions(): Array<javax.swing.Action> = arrayOf(cancelAction)

    override fun createJButtonForAction(action: javax.swing.Action): JButton =
        super.createJButtonForAction(action).apply {
            if (action === cancelAction) {
                accessibleContext.accessibleName = "LocalizePipe.Onboarding.NotNow"
            }
        }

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
    autoOpened: Boolean = false,
    processControl: OllamaProcessControl? = null,
) {
    val store = OnboardingStore.instance()
    val progress = store.progress()
    val wizard = OnboardingWizard(
        project = project,
        store = store,
        settings = com.intellij.openapi.components.service<TranslationSettingsService>(),
        scanSettings = project.getService(ProjectScanSettingsService::class.java),
        startAt = startAt ?: progress.nextIncomplete(),
        onFinished = onFinished,
        processControl = processControl ?: productionOllamaProcessControl(),
        autoOpened = autoOpened,
    )
    wizard.show()
}

/** Called once per project open: offers the wizard only while it has never been dismissed. */
internal fun maybeAutoOpenOnboarding(project: Project) {
    val store = OnboardingStore.instance()
    if (!store.progress().shouldAutoOpen) return
    // Marked only after the wizard actually opened: an exception while building it would otherwise
    // consume the one automatic offer for this installation.
    runCatching { openOnboardingWizard(project, autoOpened = true) }
        .onSuccess { store.markAutoOpened(System.currentTimeMillis()) }
}
