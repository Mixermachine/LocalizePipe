package de.aarondietz.localizepipe.settings

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.components.service
import com.intellij.openapi.options.Configurable
import com.intellij.openapi.progress.ProcessCanceledException
import com.intellij.openapi.progress.ProgressIndicator
import com.intellij.openapi.progress.ProgressManager
import com.intellij.openapi.progress.Task
import com.intellij.openapi.project.Project
import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.openapi.ui.ComboBox
import com.intellij.openapi.ui.Messages
import com.intellij.ui.JBColor
import com.intellij.ui.components.JBScrollPane
import com.intellij.ui.components.JBTextField
import com.intellij.util.ui.FormBuilder
import de.aarondietz.localizepipe.apply.SourceChangeMarkerManager
import de.aarondietz.localizepipe.apply.SourceOrderSyncManager
import de.aarondietz.localizepipe.apply.SourceOrderSyncResult
import de.aarondietz.localizepipe.ollama.ManagedEndpointResult
import de.aarondietz.localizepipe.ollama.OllamaAutoStartTrigger
import de.aarondietz.localizepipe.ollama.OllamaEndpoint
import de.aarondietz.localizepipe.ollama.OllamaEnsureResult
import de.aarondietz.localizepipe.ollama.OllamaGateResult
import de.aarondietz.localizepipe.ollama.OllamaOperationGate
import de.aarondietz.localizepipe.ollama.OllamaProcessControl
import de.aarondietz.localizepipe.ollama.OllamaProcessSnapshot
import de.aarondietz.localizepipe.ollama.OllamaProcessState
import de.aarondietz.localizepipe.ollama.productionOllamaProcessControl
import de.aarondietz.localizepipe.ollama.startFailureMessage
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.model.RowStatus
import de.aarondietz.localizepipe.model.StringEntryRow
import de.aarondietz.localizepipe.model.localeDisplayName
import de.aarondietz.localizepipe.translation.TranslateGemmaLanguageMapper
import de.aarondietz.localizepipe.generated.ModelCatalogGenerated
import de.aarondietz.localizepipe.translation.InstalledModels
import de.aarondietz.localizepipe.translation.ModelRouting
import de.aarondietz.localizepipe.translation.service.LocalAiTranslationService
import java.awt.*
import java.util.*
import javax.swing.*
import javax.swing.event.DocumentEvent
import javax.swing.event.DocumentListener
import javax.swing.text.JTextComponent

class LocalizePipeSettingsConfigurable(private val project: Project) : Configurable {
    companion object {
        private const val DEFAULT_SOURCE_LOCALE_TAG = "en"
    }

    private var panel: JPanel? = null
    private var rootComponent: JComponent? = null

    /**
     * Test/preview seam: the platform does not discover `@Service` classes in a light test, so the
     * render tests supply instances. Production never sets these and the normal lookups run.
     */
    internal var settingsOverride: TranslationSettingsService? = null
    internal var scanSettingsOverride: ProjectScanSettingsService? = null

    /** Render seam: installed model tags to draw, so the "installed" states appear in a preview. */
    internal var installedModelsPreview: Set<String>? = null

    /**
     * Test/preview seam for local Ollama process management. Production resolves the application
     * service lazily; light tests with a settings override and no process override are null-safe
     * and never touch application services or the host executable.
     */
    internal var ollamaProcessOverride: OllamaProcessControl? = null

    /** Headless test seams for the one-shot translation order sync button. */
    internal var sourceOrderSyncRunnerOverride: ((
        onProgress: (processed: Int, total: Int, updated: Int) -> Unit,
        shouldCancel: () -> Boolean,
    ) -> SourceOrderSyncResult)? = null
    internal var sourceOrderSummaryPresenter: ((SourceOrderSyncResult) -> Unit)? = null

    private fun appSettings(): TranslationSettingsService =
        settingsOverride ?: service<TranslationSettingsService>()

    private fun resolveOllamaProcess(): OllamaProcessControl? =
        ollamaProcessOverride ?: if (settingsOverride == null) productionOllamaProcessControl() else null

    private fun ollamaProcessForActions(): OllamaProcessControl? =
        ollamaProcessOverride ?: ollamaProcessControl ?: resolveOllamaProcess()

    private fun scanSettings(): ProjectScanSettingsService =
        scanSettingsOverride ?: project.service<ProjectScanSettingsService>()

    private lateinit var includeAndroidCheckBox: JCheckBox
    private lateinit var includeComposeCheckBox: JCheckBox
    private lateinit var includeIdenticalToBaseCheckBox: JCheckBox
    private lateinit var trackSourceChangesCheckBox: JCheckBox
    private lateinit var populateSourceChangeMarkersButton: JButton
    private lateinit var removeSourceChangeMarkersButton: JButton

    private lateinit var sourceLocaleCombo: ComboBox<String>
    private lateinit var ollamaBaseUrlField: JBTextField
    private lateinit var ollamaAutoStartCheckBox: JCheckBox
    private lateinit var ollamaExecutablePathField: JBTextField
    private lateinit var ollamaStopOwnedOnExitCheckBox: JCheckBox
    private lateinit var ollamaProcessStatusLabel: JLabel
    private lateinit var ollamaProcessHintLabel: JLabel
    private lateinit var startOllamaButton: JButton
    private lateinit var stopOllamaButton: JButton
    private lateinit var specificModelCombo: ComboBox<String>
    private lateinit var hybridRoutingRadio: JRadioButton
    private lateinit var specificRoutingRadio: JRadioButton
    private lateinit var specificModelRow: JPanel
    private lateinit var ollamaRuntimeModeCombo: ComboBox<OllamaRuntimeMode>
    private lateinit var ollamaKeepAliveCheckBox: JCheckBox
    private lateinit var ollamaKeepAliveMinutesSpinner: JSpinner
    private lateinit var sourceOrderSyncCheckBox: JCheckBox
    private lateinit var syncTranslationOrderButton: JButton
    private lateinit var commitPreflightCheckBox: JCheckBox
    private lateinit var timeoutSecondsSpinner: JSpinner
    private lateinit var retryCountSpinner: JSpinner
    private lateinit var temperatureSpinner: JSpinner
    private lateinit var removeAddedTrailingPeriodCheckBox: JCheckBox
    private lateinit var allowBelowBarCheckBox: JCheckBox
    private lateinit var testSourceTextLabel: JLabel
    private lateinit var testSourceTextField: JBTextField
    private lateinit var testTargetLocaleCombo: ComboBox<String>
    private lateinit var testTranslateButton: JButton
    private lateinit var testStatusLabel: JLabel
    private lateinit var testResultArea: JTextArea
    private val sourceLocaleOptionByTag = linkedMapOf<String, String>()
    private val testTargetLocaleOptionByTag = linkedMapOf<String, String>()
    private var isTestTranslationRunning: Boolean = false
    private val disposables = mutableListOf<javax.swing.Timer>()
    private var modelsPanel: SettingsModelsPanel? = null
    private var ollamaProcessControl: OllamaProcessControl? = null
    private var ollamaProcessListenerControl: OllamaProcessControl? = null
    private var ollamaProcessListenerRemoval: (() -> Unit)? = null
    private var processUiDisposed: Boolean = true
    private var startRequestInFlight: Boolean = false
    private var localProcessNotice: String? = null

    override fun getDisplayName(): String = "LocalizePipe"

    override fun createComponent(): JComponent {
        if (rootComponent != null) {
            return rootComponent!!
        }

        includeAndroidCheckBox = JCheckBox("Scan Android resources (res/values*)")
        includeComposeCheckBox = JCheckBox("Scan Compose resources (composeResources/values*)")
        includeIdenticalToBaseCheckBox = JCheckBox("Include values identical to source text")
        trackSourceChangesCheckBox = JCheckBox("Track source text changes")
        populateSourceChangeMarkersButton = JButton("Populate source change hashes")
        removeSourceChangeMarkersButton = JButton("Remove source change hashes")

        sourceLocaleCombo = ComboBox<String>().apply {
            accessibleContext.accessibleName = "LocalizePipe.Settings.SourceLocale"
            maximumRowCount = 18
        }
        refreshSourceLocaleOptions()
        ollamaBaseUrlField = JBTextField().apply {
            accessibleContext.accessibleName = "LocalizePipe.Settings.OllamaBaseUrl"
        }
        ollamaAutoStartCheckBox = JCheckBox("Start installed Ollama automatically when needed").apply {
            name = "ollamaAutoStartCheckBox"
            accessibleContext.accessibleName = "LocalizePipe.Settings.AutoStartOllama"
            toolTipText = "Applies only to a supported local loopback URL (127.0.0.1 or [::1]); never starts a remote endpoint. " +
                "When enabled, LocalizePipe starts an installed Ollama only when a user-initiated translation, test, " +
                "download or model removal needs it. External Ollama is never stopped."
        }
        ollamaExecutablePathField = JBTextField().apply {
            name = "ollamaExecutablePathField"
            accessibleContext.accessibleName = "LocalizePipe.Settings.OllamaExecutablePath"
            putClientProperty("JTextField.placeholderText", "Auto-detect (leave blank)")
            toolTipText = "Optional absolute path to the Ollama executable. Leave blank to search PATH and standard " +
                "install locations. Surrounding quotes are not accepted; remove them manually. No shell command is run."
        }
        ollamaStopOwnedOnExitCheckBox = JCheckBox("Stop LocalizePipe-started Ollama when the IDE exits").apply {
            name = "ollamaStopOwnedOnExitCheckBox"
            accessibleContext.accessibleName = "LocalizePipe.Settings.StopOwnedOllamaOnExit"
            toolTipText = "On by default. Stops only an Ollama process started by LocalizePipe; an externally started " +
                "Ollama is never stopped."
        }
        ollamaProcessStatusLabel = JLabel("Local Ollama process management is unavailable.").apply {
            name = "ollamaProcessStatusLabel"
            accessibleContext.accessibleName = "LocalizePipe.Settings.OllamaProcessStatus"
        }
        ollamaProcessHintLabel = JLabel(" ").apply {
            name = "ollamaProcessHintLabel"
            foreground = JBColor.GRAY
            isVisible = false
        }
        startOllamaButton = JButton("Start Ollama").apply {
            name = "startOllamaButton"
            accessibleContext.accessibleName = "LocalizePipe.Settings.StartOllama"
            toolTipText = "Starts an installed local Ollama using the URL and executable path shown above (no Apply needed)."
            isEnabled = false
        }
        stopOllamaButton = JButton("Stop Ollama").apply {
            name = "stopOllamaButton"
            accessibleContext.accessibleName = "LocalizePipe.Settings.StopOllama"
            toolTipText = "Stops only an Ollama process started by LocalizePipe; external Ollama is never stopped."
            isEnabled = false
        }
        timeoutSecondsSpinner = JSpinner(SpinnerNumberModel(45L, 5L, 600L, 1L))
        retryCountSpinner = JSpinner(SpinnerNumberModel(1, 0, 10, 1))
        temperatureSpinner = JSpinner(SpinnerNumberModel(0.1, 0.0, 2.0, 0.1))
        removeAddedTrailingPeriodCheckBox =
            JCheckBox("Remove trailing '.' when source text has no trailing '.'").apply {
                toolTipText = "Prevents model-added final dots when the original text does not end with a dot."
            }
        allowBelowBarCheckBox = JCheckBox("Allow translating below-bar or unmeasured languages").apply {
            toolTipText = "Off by default: a language measured below the quality bar, or without a " +
                "measurement, is refused with a per-language reason. Turn this on to translate it anyway."
        }
        specificModelCombo = editableModelCombo(
            *ModelCatalogGenerated.families.filter { it.evaluated && !it.deprecated }.map { it.ollamaTag }.toTypedArray(),
        )
        hybridRoutingRadio = JRadioButton("Use Small hybrid (recommended)", true)
        specificRoutingRadio = JRadioButton("Single model")
        ButtonGroup().apply {
            add(hybridRoutingRadio)
            add(specificRoutingRadio)
        }
        specificModelRow = JPanel(FlowLayout(FlowLayout.LEFT, 8, 0)).apply {
            isOpaque = false
            add(specificModelCombo)
        }
        ollamaRuntimeModeCombo = ComboBox(OllamaRuntimeMode.entries.toTypedArray())
        ollamaKeepAliveCheckBox = JCheckBox("Keep model loaded after translation").apply {
            name = "ollamaKeepAliveCheckBox"
            accessibleContext.accessibleName = "LocalizePipe.Settings.KeepModelLoaded"
            toolTipText = "Off (default): LocalizePipe asks Ollama to unload the model after each batch. " +
                "On: requests keep the model loaded for the selected time and LocalizePipe skips its immediate unload. " +
                "Hybrid runs may keep more than one model resident in VRAM; Ollama unloads after the time expires. " +
                "Applies to the configured Ollama endpoint."
        }
        ollamaKeepAliveMinutesSpinner = JSpinner(
            SpinnerNumberModel(
                TranslationSettingsService.OLLAMA_KEEP_ALIVE_MINUTES_DEFAULT,
                TranslationSettingsService.OLLAMA_KEEP_ALIVE_MINUTES_MIN,
                TranslationSettingsService.OLLAMA_KEEP_ALIVE_MINUTES_MAX,
                1,
            ),
        ).apply {
            name = "ollamaKeepAliveMinutesSpinner"
            accessibleContext.accessibleName = "LocalizePipe.Settings.KeepLoadedMinutes"
            toolTipText = ollamaKeepAliveCheckBox.toolTipText
        }
        ollamaKeepAliveCheckBox.addActionListener { updateOllamaKeepAliveControls() }
        sourceOrderSyncCheckBox = JCheckBox("Keep translated XML in source order").apply {
            name = "sourceOrderSyncCheckBox"
            accessibleContext.accessibleName = "LocalizePipe.Settings.SourceOrderSync"
            toolTipText = "Uses each resource root's base values/strings.xml entry order for translations. " +
                "Extra translations stay after source-ordered keys and non-string resources are untouched. " +
                "Enabling affects future LocalizePipe writes only; use the button to sync existing translations once."
        }
        syncTranslationOrderButton = JButton("Sync all translation files now").apply {
            name = "syncTranslationOrderButton"
            accessibleContext.accessibleName = "LocalizePipe.Settings.SyncTranslationOrder"
            toolTipText = "Runs the source-order sync once for all translations. Works whether the checkbox is off or on and does not change the setting."
        }
        commitPreflightCheckBox = JCheckBox("Enable commit translation pre-flight").apply {
            name = "commitPreflightCheckBox"
            accessibleContext.accessibleName = "LocalizePipe.Settings.CommitPreflight"
            toolTipText = "Off by default. When enabled, the Commit dialog shows an unchecked " +
                "'Run LocalizePipe translation pre-flight' checkbox for each commit. If ticked, LocalizePipe " +
                "checks the whole project for missing, source-changed, identical-to-base or blocking locale errors " +
                "before committing, and lets you Commit Anyway or Cancel."
        }
        testSourceTextLabel = JLabel()
        testSourceTextField = JBTextField("Settings").apply {
            accessibleContext.accessibleName = "LocalizePipe.Settings.TestSourceText"
        }
        testTargetLocaleCombo = ComboBox<String>().apply {
            accessibleContext.accessibleName = "LocalizePipe.Settings.TestTargetLocale"
            maximumRowCount = 18
        }
        refreshTestTargetLocaleOptions()
        testTranslateButton = JButton("Test translation").apply {
            accessibleContext.accessibleName = "LocalizePipe.Settings.TestTranslation"
        }
        testStatusLabel = JLabel().apply {
            accessibleContext.accessibleName = "LocalizePipe.Settings.TestStatus"
        }
        testResultArea = JTextArea(1, 20).apply {
            accessibleContext.accessibleName = "LocalizePipe.Settings.TestResult"
            isEditable = false
            lineWrap = true
            wrapStyleWord = true
        }

        val sourceChangeActionsPanel = JPanel(FlowLayout(FlowLayout.LEFT, 8, 0)).apply {
            add(trackSourceChangesCheckBox)
            add(populateSourceChangeMarkersButton)
            add(removeSourceChangeMarkersButton)
        }

        val projectPanel = FormBuilder.createFormBuilder()
            .addLabeledComponent("Source locale tag", sourceLocaleCombo)
            .addComponent(includeAndroidCheckBox)
            .addComponent(includeComposeCheckBox)
            .addComponent(includeIdenticalToBaseCheckBox)
            .addComponent(sourceChangeActionsPanel)
            .addComponent(
                JLabel(
                    "<html><i>" +
                            "When enabled, locale strings that are identical to the source language are listed as translation candidates. <br>" +
                            "Default is OFF to only focus on truly missing entries." +
                            "</i></html>",
                ),
            )
            .panel.apply {
                border = BorderFactory.createTitledBorder("Project-specific (saved per project)")
            }

        val testResultScroll = JBScrollPane(testResultArea).apply {
            preferredSize = Dimension(560, 52)
        }
        val testActionRow = JPanel(FlowLayout(FlowLayout.LEFT, 8, 0)).apply {
            add(testTranslateButton)
            add(testStatusLabel)
        }
        val testSourceTextPanel = JPanel(BorderLayout(8, 0)).apply {
            add(testSourceTextLabel, BorderLayout.WEST)
            add(testSourceTextField, BorderLayout.CENTER)
        }
        val translationTestPanel = FormBuilder.createFormBuilder()
            .addSeparator()
            .addComponent(testSourceTextPanel)
            .addLabeledComponent("Test target locale", testTargetLocaleCombo)
            .addComponent(testActionRow)
            .addLabeledComponent("Test result", testResultScroll)
            .panel

        // Part 3: Models is the page. The old single model combo, its availability label and its
        // pull button are gone — the section owns one row per family a mode needs.
        val models = SettingsModelsPanel(
            project,
            appSettings(),
            processControlProvider = { resolveOllamaProcess() },
        )
        models.installedTagsOverride = installedModelsPreview
        modelsPanel = models

        val testPanel = JPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            border = BorderFactory.createTitledBorder("Test")
            add(testSourceTextPanel)
            add(FormBuilder.createFormBuilder().addLabeledComponent("Test target locale", testTargetLocaleCombo).panel)
            add(testActionRow)
            add(FormBuilder.createFormBuilder().addLabeledComponent("Test result", testResultScroll).panel)
        }

        // Advanced: correctly an override area, not a decision. Collapsed by default.
        val ollamaProcessButtons = JPanel(FlowLayout(FlowLayout.LEFT, 8, 0)).apply {
            isOpaque = false
            add(startOllamaButton)
            add(stopOllamaButton)
        }
        val ollamaProcessPanel = JPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            isOpaque = false
            add(ollamaProcessStatusLabel.apply { alignmentX = Component.LEFT_ALIGNMENT })
            add(ollamaProcessHintLabel.apply { alignmentX = Component.LEFT_ALIGNMENT })
            add(ollamaProcessButtons.apply { alignmentX = Component.LEFT_ALIGNMENT })
        }
        val connectionPanel = FormBuilder.createFormBuilder()
            .addLabeledComponent("Ollama base URL", ollamaBaseUrlField)
            .addLabeledComponent("Ollama runtime", ollamaRuntimeModeCombo)
            .addComponent(ollamaKeepAliveCheckBox)
            .addLabeledComponent("Keep loaded for (minutes)", ollamaKeepAliveMinutesSpinner)
            .addSeparator()
            .addComponent(ollamaAutoStartCheckBox)
            .addLabeledComponent("Ollama executable (optional)", ollamaExecutablePathField)
            .addComponent(ollamaStopOwnedOnExitCheckBox)
            .addLabeledComponent("Local Ollama process", ollamaProcessPanel)
            .panel
        val generationPanel = FormBuilder.createFormBuilder()
            .addLabeledComponent("Temperature (0 is the reference)", temperatureSpinner)
            .addLabeledComponent("Request timeout (seconds)", timeoutSecondsSpinner)
            .addLabeledComponent("Retry count", retryCountSpinner)
            .addComponent(removeAddedTrailingPeriodCheckBox)
            .panel
        val qualityPanel = FormBuilder.createFormBuilder()
            .addComponent(allowBelowBarCheckBox)
            .panel
        val sourceOrderRow = JPanel(FlowLayout(FlowLayout.LEFT, 8, 0)).apply {
            isOpaque = false
            add(sourceOrderSyncCheckBox)
            add(syncTranslationOrderButton)
        }
        val commitPreflightRow = JPanel(FlowLayout(FlowLayout.LEFT, 8, 0)).apply {
            isOpaque = false
            add(commitPreflightCheckBox)
        }
        val translationFilesPanel = JPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            isOpaque = false
            add(sourceOrderRow)
            add(commitPreflightRow)
        }
        val routingPanel = FormBuilder.createFormBuilder()
            .addComponent(hybridRoutingRadio)
            .addComponent(specificRoutingRadio)
            .addComponent(specificModelRow)
            .panel

        val advancedBody = JPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            isOpaque = false
            add(titled("Routing", routingPanel))
            add(titled("Connection", connectionPanel))
            add(titled("Generation", generationPanel))
            add(titled("Quality", qualityPanel))
            add(titled("Translation files", translationFilesPanel))
        }
        val advancedToggle = JCheckBox("Advanced").apply {
            accessibleContext.accessibleName = "LocalizePipe.Settings.Advanced"
        }
        advancedBody.isVisible = false
        advancedToggle.addActionListener {
            advancedBody.isVisible = advancedToggle.isSelected
            panel?.revalidate()
            panel?.repaint()
        }
        val advancedPanel = JPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            add(advancedToggle)
            add(advancedBody)
        }

        val pluginPanel = JPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            border = BorderFactory.createTitledBorder("Plugin-wide (shared across all projects)")
            add(models.component)
            add(testPanel)
            add(advancedPanel)
            components.filterIsInstance<JComponent>().forEach { it.alignmentX = Component.LEFT_ALIGNMENT }
        }

        panel = JPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            add(projectPanel)
            add(pluginPanel)
        }
        panel?.let { content ->
            content.components.forEach { component ->
                if (component is JComponent) {
                    component.setAlignmentX(Component.LEFT_ALIGNMENT)
                }
            }
        }

        populateSourceChangeMarkersButton.addActionListener { runSourceChangeMarkerMaintenance(populate = true) }
        removeSourceChangeMarkersButton.addActionListener { runSourceChangeMarkerMaintenance(populate = false) }
        syncTranslationOrderButton.addActionListener { runSourceOrderSync() }
        testTranslateButton.addActionListener { runTestTranslation() }
        startOllamaButton.addActionListener { startOllamaFromUi() }
        stopOllamaButton.addActionListener { stopOllamaFromUi() }
        // Debounced: reload() probes /api/tags, and reloading per keystroke parked one pool thread
        // per character for up to the request timeout.
        val baseUrlDebounce = javax.swing.Timer(600) { modelsPanel?.reload() }.apply { isRepeats = false }
        addTextChangeListener(ollamaBaseUrlField) { baseUrlDebounce.restart() }
        disposables += baseUrlDebounce
        val processStatusDebounce = javax.swing.Timer(500) {
            refreshOllamaProcessStatusFromUi(clearNotice = true)
        }.apply { isRepeats = false }
        addTextChangeListener(ollamaBaseUrlField) { processStatusDebounce.restart() }
        addTextChangeListener(ollamaExecutablePathField) { processStatusDebounce.restart() }
        disposables += processStatusDebounce
        sourceLocaleCombo.addActionListener { updateTestSourceLabel() }
        hybridRoutingRadio.addActionListener { updateSpecificModelVisibility() }
        specificRoutingRadio.addActionListener { updateSpecificModelVisibility() }

        processUiDisposed = false
        ollamaProcessControl = resolveOllamaProcess()
        attachOllamaProcessListener()
        reset()
        rootComponent = JBScrollPane(panel).apply {
            border = BorderFactory.createEmptyBorder()
            horizontalScrollBarPolicy = ScrollPaneConstants.HORIZONTAL_SCROLLBAR_NEVER
            verticalScrollBarPolicy = ScrollPaneConstants.VERTICAL_SCROLLBAR_AS_NEEDED
            verticalScrollBar.unitIncrement = 16
            verticalScrollBar.accessibleContext.accessibleName = "LocalizePipe.Settings.ScrollBar"
        }
        return rootComponent!!
    }

    override fun isModified(): Boolean {
        val appSettings = appSettings()
        val projectSettings = scanSettings()
        return includeAndroidCheckBox.isSelected != projectSettings.includeAndroidResources ||
                includeComposeCheckBox.isSelected != projectSettings.includeComposeResources ||
                includeIdenticalToBaseCheckBox.isSelected != projectSettings.includeIdenticalToBase ||
                trackSourceChangesCheckBox.isSelected != projectSettings.trackSourceChanges ||
                selectedSourceLocaleTag() != projectSettings.sourceLocaleTag() ||
                modelsPanel?.isModified() == true ||
                hybridRoutingRadio.isSelected != appSettings.routingMode.isHybrid ||
                (specificRoutingRadio.isSelected &&
                    selectedModel(specificModelCombo).ifBlank { null } != appSettings.ollamaModel()) ||
                ollamaBaseUrlField.text.trim() != appSettings.ollamaBaseUrl() ||

                ollamaRuntimeModeCombo.selectedItem != appSettings.ollamaRuntimeMode() ||
                ollamaKeepAliveCheckBox.isSelected != appSettings.ollamaKeepAliveEnabled() ||
                (ollamaKeepAliveMinutesSpinner.value as Number).toInt() != appSettings.ollamaKeepAliveMinutes() ||
                ollamaAutoStartCheckBox.isSelected != appSettings.autoStartLocalOllamaEnabled() ||
                ollamaExecutablePathField.text.trim() != appSettings.ollamaExecutablePath() ||
                ollamaStopOwnedOnExitCheckBox.isSelected != appSettings.stopOwnedOllamaOnExit() ||
                removeAddedTrailingPeriodCheckBox.isSelected != appSettings.removeAddedTrailingPeriod() ||
                allowBelowBarCheckBox.isSelected != appSettings.allowBelowBarTranslations() ||
                sourceOrderSyncCheckBox.isSelected != appSettings.sourceOrderSyncEnabled() ||
                commitPreflightCheckBox.isSelected != appSettings.commitPreflightEnabled() ||
                (timeoutSecondsSpinner.value as Number).toLong() != appSettings.requestTimeoutSeconds() ||
                (retryCountSpinner.value as Number).toInt() != appSettings.retryCount() ||
                (temperatureSpinner.value as Number).toFloat() != appSettings.temperature()
    }

    override fun apply() {
        val appSettings = appSettings()
        val projectSettings = scanSettings()

        projectSettings.includeAndroidResources = includeAndroidCheckBox.isSelected
        projectSettings.includeComposeResources = includeComposeCheckBox.isSelected
        projectSettings.includeIdenticalToBase = includeIdenticalToBaseCheckBox.isSelected
        projectSettings.trackSourceChanges = trackSourceChangesCheckBox.isSelected
        projectSettings.sourceLocaleTag = selectedSourceLocaleTag()

        appSettings.ollamaBaseUrl = ollamaBaseUrlField.text.trim()
        // Advanced ▸ Routing is the one place the mode is chosen (the Models section no longer
        // offers a second selector). Both directions are written: the "hybrid" radio also returns
        // a stored SPECIFIC to Small hybrid, which previously did nothing on Apply.
        if (specificRoutingRadio.isSelected) {
            if (appSettings.routingMode != RoutingMode.SPECIFIC) appSettings.routingMode = RoutingMode.SPECIFIC
            appSettings.setOllamaModelFromUi(selectedModel(specificModelCombo))
        } else {
            if (appSettings.routingMode != RoutingMode.SMALL_HYBRID) appSettings.routingMode = RoutingMode.SMALL_HYBRID
        }
        appSettings.ollamaRuntimeMode =
            ollamaRuntimeModeCombo.selectedItem as? OllamaRuntimeMode ?: OllamaRuntimeMode.AUTO
        appSettings.setOllamaKeepAliveEnabledFromUi(ollamaKeepAliveCheckBox.isSelected)
        appSettings.setOllamaKeepAliveMinutesFromUi((ollamaKeepAliveMinutesSpinner.value as Number).toInt())
        appSettings.setAutoStartLocalOllamaEnabledFromUi(ollamaAutoStartCheckBox.isSelected)
        appSettings.setOllamaExecutablePathFromUi(ollamaExecutablePathField.text)
        appSettings.setStopOwnedOllamaOnExitFromUi(ollamaStopOwnedOnExitCheckBox.isSelected)
        appSettings.removeAddedTrailingPeriodConfig = removeAddedTrailingPeriodCheckBox.isSelected
        appSettings.setAllowBelowBarTranslationsFromUi(allowBelowBarCheckBox.isSelected)
        appSettings.setSourceOrderSyncEnabledFromUi(sourceOrderSyncCheckBox.isSelected)
        appSettings.setCommitPreflightEnabledFromUi(commitPreflightCheckBox.isSelected)
        appSettings.timeoutSecondsConfig = (timeoutSecondsSpinner.value as Number).toLong()
        appSettings.retryCountConfig = (retryCountSpinner.value as Number).toInt()
        appSettings.temperatureConfig = (temperatureSpinner.value as Number).toFloat()
        localProcessNotice = null
        refreshOllamaProcessStatusFromUi(clearNotice = true)
    }

    override fun reset() {
        val appSettings = appSettings()
        val projectSettings = scanSettings()

        includeAndroidCheckBox.isSelected = projectSettings.includeAndroidResources
        includeComposeCheckBox.isSelected = projectSettings.includeComposeResources
        includeIdenticalToBaseCheckBox.isSelected = projectSettings.includeIdenticalToBase
        trackSourceChangesCheckBox.isSelected = projectSettings.trackSourceChanges
        selectSourceLocale(projectSettings.sourceLocaleTag())

        ollamaBaseUrlField.text = appSettings.ollamaBaseUrl()
        // A null model is a real state; the combo shows nothing rather than inventing a default.
        modelsPanel?.reload()
        val storedMode = appSettings.routingMode
        hybridRoutingRadio.isSelected = storedMode.isHybrid
        specificRoutingRadio.isSelected = !storedMode.isHybrid
        specificModelCombo.selectedItem = appSettings.ollamaModel() ?: ""
        updateSpecificModelVisibility()
        ollamaRuntimeModeCombo.selectedItem = appSettings.ollamaRuntimeMode()
        ollamaKeepAliveCheckBox.isSelected = appSettings.ollamaKeepAliveEnabled()
        ollamaKeepAliveMinutesSpinner.value = appSettings.ollamaKeepAliveMinutes()
        updateOllamaKeepAliveControls()
        removeAddedTrailingPeriodCheckBox.isSelected = appSettings.removeAddedTrailingPeriod()
        allowBelowBarCheckBox.isSelected = appSettings.allowBelowBarTranslations()
        sourceOrderSyncCheckBox.isSelected = appSettings.sourceOrderSyncEnabled()
        commitPreflightCheckBox.isSelected = appSettings.commitPreflightEnabled()
        ollamaAutoStartCheckBox.isSelected = appSettings.autoStartLocalOllamaEnabled()
        ollamaExecutablePathField.text = appSettings.ollamaExecutablePath()
        ollamaStopOwnedOnExitCheckBox.isSelected = appSettings.stopOwnedOllamaOnExit()
        localProcessNotice = null
        updateOllamaProcessUi()
        refreshOllamaProcessStatusFromUi(clearNotice = false)
        timeoutSecondsSpinner.value = appSettings.requestTimeoutSeconds()
        retryCountSpinner.value = appSettings.retryCount()
        temperatureSpinner.value = appSettings.temperature().toDouble()
        updateTestSourceLabel()
        testSourceTextField.text = "Settings"
        selectTestTargetLocale(defaultTestTargetLocaleTag())
        testResultArea.text = ""
        testStatusLabel.foreground = JBColor.foreground()
        testStatusLabel.text = "Run a test translation with the current settings."
        setTestUiBusy(false)
    }

    override fun disposeUIResources() {
        processUiDisposed = true
        startRequestInFlight = false
        ollamaProcessListenerRemoval?.invoke()
        ollamaProcessListenerRemoval = null
        ollamaProcessListenerControl = null
        ollamaProcessControl = null
        disposables.forEach { it.stop() }
        disposables.clear()
        modelsPanel?.dispose()
        modelsPanel = null
        panel = null
        rootComponent = null
    }

    private fun runSourceChangeMarkerMaintenance(populate: Boolean) {
        setSourceChangeMaintenanceButtonsEnabled(false)
        val manager = SourceChangeMarkerManager(project)
        val taskTitle = if (populate) {
            "LocalizePipe: Populate Source Change Hashes"
        } else {
            "LocalizePipe: Remove Source Change Hashes"
        }

        ProgressManager.getInstance().run(object : Task.Backgroundable(project, taskTitle, true) {
            override fun run(indicator: ProgressIndicator) {
                indicator.isIndeterminate = false
                indicator.fraction = 0.0
                indicator.text = taskTitle
                indicator.text2 = "Preparing..."

                val result = if (populate) {
                    manager.populateMarkers(
                        onProgress = { processedCount, totalCount, changedEntries ->
                            indicator.text = taskTitle
                            indicator.text2 = "Scanning $processedCount / $totalCount (hashes added $changedEntries)"
                            indicator.isIndeterminate = totalCount == 0
                            if (totalCount > 0) {
                                indicator.fraction = processedCount.toDouble() / totalCount.toDouble()
                            }
                        },
                        shouldCancel = { indicator.isCanceled },
                    )
                } else {
                    manager.removeMarkers(
                        onProgress = { processedCount, totalCount, changedEntries ->
                            indicator.text = taskTitle
                            indicator.text2 = "Scanning $processedCount / $totalCount (hashes removed $changedEntries)"
                            indicator.isIndeterminate = totalCount == 0
                            if (totalCount > 0) {
                                indicator.fraction = processedCount.toDouble() / totalCount.toDouble()
                            }
                        },
                        shouldCancel = { indicator.isCanceled },
                    )
                }

                SwingUtilities.invokeLater {
                    setSourceChangeMaintenanceButtonsEnabled(true)
                    val summary = if (result.errors.isEmpty()) {
                        "Updated ${result.updatedEntries} hashes in ${result.updatedFiles} files."
                    } else {
                        "Updated ${result.updatedEntries} hashes in ${result.updatedFiles} files with ${result.errors.size} errors."
                    }
                    Messages.showInfoMessage(project, summary, "LocalizePipe")
                }
            }

            override fun onCancel() {
                setSourceChangeMaintenanceButtonsEnabled(true)
            }

            override fun onThrowable(error: Throwable) {
                setSourceChangeMaintenanceButtonsEnabled(true)
                Messages.showErrorDialog(
                    project,
                    error.message ?: "Source change hash maintenance failed.",
                    "LocalizePipe",
                )
            }
        })
    }

    private fun setSourceChangeMaintenanceButtonsEnabled(isEnabled: Boolean) {
        if (!::populateSourceChangeMarkersButton.isInitialized || !::removeSourceChangeMarkersButton.isInitialized) {
            return
        }
        populateSourceChangeMarkersButton.isEnabled = isEnabled
        removeSourceChangeMarkersButton.isEnabled = isEnabled
    }

    /**
     * Advanced ▸ Routing: the single-model family is only reachable, and only editable, while the
     * single-model radio is chosen. Choosing it with an empty combo creates a mode that cannot
     * translate, so the combo shows the stored family rather than inventing one.
     */
    private fun updateSpecificModelVisibility() {
        specificModelRow.isVisible = specificRoutingRadio.isSelected
        specificModelCombo.isEnabled = specificRoutingRadio.isSelected
        panel?.revalidate()
        panel?.repaint()
    }

    private fun titled(title: String, body: JPanel): JPanel = JPanel(BorderLayout()).apply {
        isOpaque = false
        border = BorderFactory.createTitledBorder(title)
        add(body, BorderLayout.CENTER)
        alignmentX = Component.LEFT_ALIGNMENT
    }

    private fun editableModelCombo(vararg options: String): ComboBox<String> {
        return ComboBox(options).apply {
            isEditable = true
        }
    }

    private fun selectedModel(comboBox: ComboBox<String>): String {
        val value = comboBox.editor.item?.toString()?.trim().orEmpty()
        return if (value.isBlank()) comboBox.selectedItem?.toString()?.trim().orEmpty() else value
    }

    private fun runTestTranslation() {
        if (isTestTranslationRunning) {
            return
        }
        val sourceText = testSourceTextField.text.trim()
        if (sourceText.isBlank()) {
            testStatusLabel.foreground = JBColor.RED
            testStatusLabel.text = "Enter a test source text first."
            return
        }
        val targetLocale = selectedTestTargetLocaleTag()
        val snapshot = settingsSnapshotFromUi()

        isTestTranslationRunning = true
        setTestUiBusy(true)
        testStatusLabel.foreground = JBColor.foreground()
        testStatusLabel.text = "Testing translation in background..."
        testResultArea.text = ""

        ApplicationManager.getApplication().executeOnPooledThread {
            val result = runCatching {
                executeTestTranslation(snapshot, sourceText, targetLocale)
            }.getOrElse { error ->
                TestTranslationResult(
                    statusText = "Test failed: ${error.message ?: "unknown error"}",
                    outputText = "",
                    isError = true,
                )
            }

            SwingUtilities.invokeLater {
                testStatusLabel.foreground = if (result.isError) JBColor.RED else JBColor.foreground()
                testStatusLabel.text = result.statusText
                testResultArea.text = result.outputText
                isTestTranslationRunning = false
                setTestUiBusy(false)
            }
        }
    }

    internal fun settingsSnapshotFromUi(): SettingsSnapshot {
        return SettingsSnapshot(
            routingMode = if (specificRoutingRadio.isSelected) RoutingMode.SPECIFIC else RoutingMode.SMALL_HYBRID,
            allowBelowBar = allowBelowBarCheckBox.isSelected,
            sourceLocaleTag = selectedSourceLocaleTag(),
            ollamaBaseUrl = ollamaBaseUrlField.text.trim().ifBlank { "http://127.0.0.1:11434" },
            ollamaModel = selectedModel(specificModelCombo).ifBlank { null },
            ollamaRuntimeMode = ollamaRuntimeModeCombo.selectedItem as? OllamaRuntimeMode ?: OllamaRuntimeMode.AUTO,
            removeAddedTrailingPeriod = removeAddedTrailingPeriodCheckBox.isSelected,
            timeoutSeconds = (timeoutSecondsSpinner.value as Number).toLong(),
            retryCount = (retryCountSpinner.value as Number).toInt(),
            temperature = (temperatureSpinner.value as Number).toFloat(),
            ollamaKeepAliveEnabled = ollamaKeepAliveCheckBox.isSelected,
            ollamaKeepAliveMinutes = (ollamaKeepAliveMinutesSpinner.value as Number).toInt(),
            ollamaAutoStart = ollamaAutoStartCheckBox.isSelected,
            ollamaExecutablePath = ollamaExecutablePathField.text.trim(),
        )
    }

    internal fun buildTestTranslationSettings(snapshot: SettingsSnapshot): TranslationSettingsService {
        return TranslationSettingsService().apply {
            routingMode = snapshot.routingMode
            ollamaBaseUrl = snapshot.ollamaBaseUrl
            snapshot.ollamaModel?.let { ollamaModel = it }
            ollamaRuntimeMode = snapshot.ollamaRuntimeMode
            applyGenerationSettings(
                GenerationSettingsSnapshot(
                    timeoutSeconds = snapshot.timeoutSeconds,
                    retryCount = snapshot.retryCount,
                    temperature = snapshot.temperature,
                    removeAddedTrailingPeriod = snapshot.removeAddedTrailingPeriod,
                    allowBelowBarTranslations = snapshot.allowBelowBar,
                    ollamaKeepAliveEnabled = snapshot.ollamaKeepAliveEnabled,
                    ollamaKeepAliveMinutes = snapshot.ollamaKeepAliveMinutes,
                ),
            )
        }
    }

    private fun runSourceOrderSync() {
        if (!::syncTranslationOrderButton.isInitialized || !syncTranslationOrderButton.isEnabled) return
        syncTranslationOrderButton.isEnabled = false
        val taskTitle = "LocalizePipe: Sync Translation XML Order"
        val runnerOverride = sourceOrderSyncRunnerOverride
        if (runnerOverride != null) {
            try {
                val result = runnerOverride.invoke({ _, _, _ -> }, { false })
                deliverSourceOrderSyncCompletion(result, null, canceled = false)
            } catch (canceled: ProcessCanceledException) {
                deliverSourceOrderSyncCompletion(null, null, canceled = true)
            } catch (error: Throwable) {
                deliverSourceOrderSyncCompletion(null, error, canceled = false)
            }
            return
        }
        val manager = SourceOrderSyncManager(project)
        ProgressManager.getInstance().run(object : Task.Backgroundable(project, taskTitle, true) {
            override fun run(indicator: ProgressIndicator) {
                indicator.isIndeterminate = false
                indicator.fraction = 0.0
                indicator.text = taskTitle
                indicator.text2 = "Preparing..."
                try {
                    // Explicit Settings action: refresh the VFS from disk first so files edited by
                    // external tools (or while the dialog stayed open) are reordered from their
                    // real current content instead of a stale cached snapshot.
                    runCatching {
                        val basePath = project.basePath
                        if (basePath != null) {
                            LocalFileSystem.getInstance()
                                .refreshAndFindFileByPath(basePath)
                                ?.refresh(false, true)
                        }
                    }
                    val result = manager.syncAllTranslations(
                        onProgress = { processedCount, totalCount, updatedCount ->
                            indicator.text = taskTitle
                            indicator.text2 = "Scanning $processedCount / $totalCount (updated $updatedCount)"
                            indicator.isIndeterminate = totalCount == 0
                            if (totalCount > 0) {
                                indicator.fraction = processedCount.toDouble() / totalCount.toDouble()
                            }
                        },
                        shouldCancel = { indicator.isCanceled },
                    )
                    deliverSourceOrderSyncCompletion(result, null, canceled = false)
                } catch (error: ProcessCanceledException) {
                    throw error
                } catch (error: Throwable) {
                    deliverSourceOrderSyncCompletion(null, error, canceled = false)
                }
            }

            override fun onCancel() {
                completeSourceOrderSync(null, null, canceled = true)
            }

            override fun onThrowable(error: Throwable) {
                completeSourceOrderSync(null, error, canceled = false)
            }
        })
    }

    private fun deliverSourceOrderSyncCompletion(result: SourceOrderSyncResult?, failure: Throwable?, canceled: Boolean) {
        if (ApplicationManager.getApplication().isDispatchThread) {
            completeSourceOrderSync(result, failure, canceled)
        } else {
            SwingUtilities.invokeLater { completeSourceOrderSync(result, failure, canceled) }
        }
    }

    private fun completeSourceOrderSync(result: SourceOrderSyncResult?, failure: Throwable?, canceled: Boolean) {
        if (::syncTranslationOrderButton.isInitialized) {
            syncTranslationOrderButton.isEnabled = true
        }
        if (canceled) return
        val presenter = sourceOrderSummaryPresenter
        if (failure != null) {
            val message = failure.message ?: failure.javaClass.simpleName
            if (presenter != null) {
                presenter(SourceOrderSyncResult(0, 0, 0, 0, listOf(message)))
            } else {
                Messages.showErrorDialog(project, message, "LocalizePipe")
            }
            return
        }
        val normalized = result ?: return
        if (presenter != null) {
            presenter(normalized)
            return
        }
        val summary = "Updated ${normalized.updatedFiles} of ${normalized.processedFiles} translation files " +
            "(${normalized.unchangedFiles} unchanged, ${normalized.skippedFiles} skipped, ${normalized.errors.size} errors)."
        val details = if (normalized.errors.isEmpty()) {
            summary
        } else {
            summary + "\n\n" + normalized.errors.take(10).joinToString("\n") +
                if (normalized.errors.size > 10) "\n… and ${normalized.errors.size - 10} more." else ""
        }
        Messages.showInfoMessage(project, details, "LocalizePipe")
    }

    private fun currentDisplayedBaseUrl(): String {
        if (!::ollamaBaseUrlField.isInitialized) return OllamaEndpoint.defaultBaseUrl()
        return ollamaBaseUrlField.text.trim().ifBlank { OllamaEndpoint.defaultBaseUrl() }
    }

    private fun attachOllamaProcessListener() {
        val control = ollamaProcessControl ?: return
        if (ollamaProcessListenerControl === control) return
        ollamaProcessListenerRemoval?.invoke()
        ollamaProcessListenerControl = control
        ollamaProcessListenerRemoval = control.addListener {
            SwingUtilities.invokeLater {
                if (!processUiDisposed && ollamaProcessControl === control) updateOllamaProcessUi()
            }
        }
    }

    private fun updateOllamaProcessUi() {
        if (!::ollamaProcessStatusLabel.isInitialized) return
        val control = ollamaProcessControl
        val snapshot: OllamaProcessSnapshot? = runCatching { control?.snapshot() }.getOrNull()
        if (control == null || snapshot == null) {
            ollamaProcessStatusLabel.text = "Local Ollama process management is unavailable."
            ollamaProcessStatusLabel.toolTipText = null
            ollamaProcessHintLabel.isVisible = false
            startOllamaButton.isEnabled = false
            stopOllamaButton.isEnabled = false
            return
        }
        val ownedAlive = snapshot.ownedPid != null && !snapshot.disposed
        val failText = localProcessNotice ?: snapshot.lastError
        val fullStatus = when {
            snapshot.disposed -> "Local Ollama process management is unavailable."
            snapshot.state == OllamaProcessState.PROBING -> "Checking Ollama…"
            snapshot.state == OllamaProcessState.STARTING -> "Starting Ollama…"
            snapshot.state == OllamaProcessState.STOPPING -> "Stopping Ollama…"
            ownedAlive -> "Ollama running (started by LocalizePipe) at " +
                (snapshot.ownedEndpointBaseUrl ?: snapshot.configuredEndpointBaseUrl)
            snapshot.state == OllamaProcessState.UNMANAGED -> "Remote endpoint — local Ollama process is not managed"
            snapshot.state == OllamaProcessState.RUNNING_EXTERNAL -> "Ollama is already running (external)"
            snapshot.state == OllamaProcessState.FAILED -> failText?.takeIf { it.isNotBlank() }
                ?: "Could not start Ollama."
            snapshot.state == OllamaProcessState.STOPPED ->
                failText?.takeIf { it.isNotBlank() }
                    ?: if (!snapshot.binaryFound) "Ollama executable not found" else "Ollama is not running"
            else -> failText?.takeIf { it.isNotBlank() } ?: "Ollama is not running"
        }
        val bounded = if (fullStatus.length > 240) fullStatus.take(237) + "…" else fullStatus
        ollamaProcessStatusLabel.text = bounded
        ollamaProcessStatusLabel.toolTipText = fullStatus

        val localEndpoint = (OllamaEndpoint.parseManaged(currentDisplayedBaseUrl()) as? ManagedEndpointResult.Managed)?.endpoint
        val localManaged = localEndpoint != null
        val ownedServingDisplayed = ownedAlive && localEndpoint != null && snapshot.ownedEndpointBaseUrl == localEndpoint.baseUrl
        startOllamaButton.isEnabled = !processUiDisposed && !startRequestInFlight && !snapshot.disposed &&
            !snapshot.busy && localManaged && !ownedServingDisplayed
        stopOllamaButton.isEnabled = !processUiDisposed && !snapshot.disposed && ownedAlive

        val showHint = localManaged && !ownedAlive && !snapshot.binaryFound &&
            (snapshot.state == OllamaProcessState.STOPPED || snapshot.state == OllamaProcessState.FAILED)
        ollamaProcessHintLabel.isVisible = showHint
        if (showHint) {
            ollamaProcessHintLabel.text = snapshot.binaryError?.takeIf { it.isNotBlank() }
                ?: "Install Ollama from ollama.com/download or set an absolute executable path above."
            ollamaProcessHintLabel.toolTipText = snapshot.binaryError
        }
        ollamaProcessHintLabel.parent?.revalidate()
        ollamaProcessHintLabel.parent?.repaint()
    }

    private fun refreshOllamaProcessStatusFromUi(clearNotice: Boolean) {
        if (!::ollamaProcessStatusLabel.isInitialized) return
        if (clearNotice) localProcessNotice = null
        val control = ollamaProcessControl
        if (processUiDisposed) return
        if (control == null) {
            updateOllamaProcessUi()
            return
        }
        val baseUrl = ollamaBaseUrlField.text.trim()
        val executablePath = ollamaExecutablePathField.text.trim()
        ApplicationManager.getApplication().executeOnPooledThread {
            runCatching { control.refreshStatus(baseUrl, executablePath) }
            SwingUtilities.invokeLater {
                if (!processUiDisposed && ollamaProcessControl === control) updateOllamaProcessUi()
            }
        }
    }

    private fun startOllamaFromUi() {
        if (processUiDisposed || startRequestInFlight) return
        val control = ollamaProcessForActions() ?: return
        val displayedBase = ollamaBaseUrlField.text.trim().ifBlank { OllamaEndpoint.defaultBaseUrl() }
        if (OllamaEndpoint.parseManaged(displayedBase) !is ManagedEndpointResult.Managed) {
            localProcessNotice = "Remote endpoint — local Ollama process is not managed"
            updateOllamaProcessUi()
            return
        }
        val displayedPath = ollamaExecutablePathField.text.trim()
        startRequestInFlight = true
        localProcessNotice = null
        updateOllamaProcessUi()
        ApplicationManager.getApplication().executeOnPooledThread {
            val result = runCatching {
                control.startManually(displayedBase, displayedPath)
            }.getOrElse { OllamaEnsureResult.Failed(it.message ?: "unknown error") }
            SwingUtilities.invokeLater {
                if (processUiDisposed) return@invokeLater
                if (ollamaProcessControl !== control && ollamaProcessOverride !== control) return@invokeLater
                startRequestInFlight = false
                when (result) {
                    is OllamaEnsureResult.Failed -> {
                        localProcessNotice = startFailureMessage(result.reason)
                    }
                    OllamaEnsureResult.NotManaged -> {
                        localProcessNotice = "Remote endpoint — local Ollama process is not managed"
                    }
                    OllamaEnsureResult.Cancelled -> {
                        localProcessNotice = "Ollama start was cancelled."
                    }
                    is OllamaEnsureResult.Available -> {
                        localProcessNotice = null
                        modelsPanel?.reload()
                    }
                }
                updateOllamaProcessUi()
            }
        }
    }

    private fun stopOllamaFromUi() {
        if (processUiDisposed) return
        val control = ollamaProcessForActions() ?: return
        localProcessNotice = null
        updateOllamaProcessUi()
        ApplicationManager.getApplication().executeOnPooledThread {
            val stopped = runCatching { control.stopOwned() }.getOrDefault(false)
            SwingUtilities.invokeLater {
                if (processUiDisposed) return@invokeLater
                if (ollamaProcessControl !== control && ollamaProcessOverride !== control) return@invokeLater
                updateOllamaProcessUi()
                if (stopped) modelsPanel?.reload()
            }
        }
    }

    private fun updateOllamaKeepAliveControls() {
        if (::ollamaKeepAliveMinutesSpinner.isInitialized) {
            ollamaKeepAliveMinutesSpinner.isEnabled = ollamaKeepAliveCheckBox.isSelected
        }
    }

    internal fun resolveInstalledModelsForTestTranslation(baseUrl: String): InstalledModels {
        val names = OllamaModelAvailabilityChecker.installedModelNames(baseUrl, timeoutSeconds = 5)
            ?: return InstalledModels.Unknown
        val profiles = OllamaModelAvailabilityChecker.installedModelProfiles(baseUrl, names, timeoutSeconds = 5)
        return InstalledModels.Known(names, profiles)
    }

    internal fun executeTestTranslation(
        snapshot: SettingsSnapshot,
        sourceText: String,
        targetLocale: String,
        freeDiskGbOverride: Long? = null,
        totalRamGbOverride: Long? = null,
    ): TestTranslationResult {
        val gate = OllamaOperationGate.ensureAvailable(
            baseUrl = snapshot.ollamaBaseUrl,
            executablePathOverride = snapshot.ollamaExecutablePath,
            autoStartEnabled = snapshot.ollamaAutoStart,
            trigger = OllamaAutoStartTrigger.SETTINGS_TEST,
            starterProvider = { ollamaProcessForActions() },
        )
        when (gate) {
            is OllamaGateResult.Failed -> return TestTranslationResult(
                statusText = "Test failed: ${startFailureMessage(gate.reason)}",
                outputText = "",
                isError = true,
            )
            OllamaGateResult.Cancelled -> return TestTranslationResult(
                statusText = "Test failed: Ollama start was cancelled.",
                outputText = "",
                isError = true,
            )
            else -> Unit
        }

        val tempSettings = buildTestTranslationSettings(snapshot)

        val probeRow = StringEntryRow(
            id = "__test_translation__",
            key = "__test_translation__",
            baseText = sourceText,
            localizedText = null,
            proposedText = null,
            localeTag = targetLocale,
            localeQualifierRaw = targetLocale,
            localeFilePath = null,
            resourceRootPath = "",
            moduleName = null,
            originKind = ResourceKind.ANDROID_RES,
            status = RowStatus.MISSING,
        )
        // E-7: the test button is an entry point too, so it refuses an infeasible mode instead of
        // sending a request that the batch path would block.
        // Same profile-aware installed set the batch path uses, for both feasibility and the
        // translation call: Unknown here skipped the disk check and made Settings Test request
        // the catalog base tag even when only an HF pull or tuned variant was installed.
        val installedForTest = resolveInstalledModelsForTestTranslation(snapshot.ollamaBaseUrl)
        val feasibility = ModelRouting.feasibility(
            mode = snapshot.routingMode,
            installed = installedForTest,
            freeDiskGb = freeDiskGbOverride ?: TranslateGemmaSizingGuide.detectAvailableStorageGb(),
            totalRamGb = totalRamGbOverride ?: TranslateGemmaSizingGuide.detectTotalSystemRamGb(),
            selectedFamilyId = ModelCatalogGenerated.byProviderReference(snapshot.ollamaModel ?: "")
                ?.familyId,
        )
        if (!feasibility.feasible) {
            return TestTranslationResult(
                statusText = "${snapshot.routingMode.label} cannot run here: ${feasibility.detail}",
                outputText = "",
                isError = true,
            )
        }
        val translatedRow = LocalAiTranslationService(
            tempSettings,
            installedModelsProvider = { installedForTest },
            sourceLocaleTagProvider = { snapshot.sourceLocaleTag },
        )
            .translateRows(
                rows = listOf(probeRow),
                onProgress = { _, _, _ -> },
            )
            .first()

        if (translatedRow.status == RowStatus.ERROR) {
            return TestTranslationResult(
                statusText = "Test failed: ${translatedRow.message ?: "translation error"}",
                outputText = "",
                isError = true,
            )
        }

        val output = translatedRow.proposedText?.trimEnd('\n', '\r').orEmpty()
        if (output.isBlank()) {
            return TestTranslationResult(
                statusText = "Test completed, but no translation text was returned.",
                outputText = "",
                isError = true,
            )
        }

        return TestTranslationResult(
            statusText = "Test succeeded",
            outputText = output,
            isError = false,
        )
    }

    private fun setTestUiBusy(isBusy: Boolean) {
        testTranslateButton.isEnabled = !isBusy
    }

    private fun addTextChangeListener(textComponent: JTextComponent, onChange: () -> Unit) {
        textComponent.document.addDocumentListener(object : DocumentListener {
            override fun insertUpdate(e: DocumentEvent?) = onChange()
            override fun removeUpdate(e: DocumentEvent?) = onChange()
            override fun changedUpdate(e: DocumentEvent?) = onChange()
        })
    }

    private fun updateTestSourceLabel() {
        if (!::testSourceTextLabel.isInitialized || !::sourceLocaleCombo.isInitialized) {
            return
        }
        val sourceTag = selectedSourceLocaleTag()
        val sourceLanguage = localeDisplayName(sourceTag).ifBlank { "Source" }
        testSourceTextLabel.text = "$sourceLanguage test source text:"
    }

    private fun refreshSourceLocaleOptions() {
        if (!::sourceLocaleCombo.isInitialized) {
            return
        }
        val previousTag = selectedSourceLocaleTagOrNull()
        sourceLocaleOptionByTag.clear()
        val supportedTags = TranslateGemmaLanguageMapper.supportedLocaleTagsForUi()
        val orderedTags = if (supportedTags.contains(DEFAULT_SOURCE_LOCALE_TAG)) {
            listOf(DEFAULT_SOURCE_LOCALE_TAG) + supportedTags.filterNot { it == DEFAULT_SOURCE_LOCALE_TAG }
        } else {
            supportedTags
        }
        orderedTags.forEach { localeTag ->
            sourceLocaleOptionByTag[localeTag] = localeDisplayLabel(localeTag)
        }

        sourceLocaleCombo.removeAllItems()
        sourceLocaleOptionByTag.values.forEach { label ->
            sourceLocaleCombo.addItem(label)
        }

        selectSourceLocale(previousTag ?: DEFAULT_SOURCE_LOCALE_TAG)
    }

    private fun selectSourceLocale(localeTag: String) {
        val label = sourceLocaleOptionByTag[localeTag]
            ?: sourceLocaleOptionByTag[DEFAULT_SOURCE_LOCALE_TAG]
            ?: return
        sourceLocaleCombo.selectedItem = label
    }

    private fun selectedSourceLocaleTag(): String {
        return selectedSourceLocaleTagOrNull() ?: DEFAULT_SOURCE_LOCALE_TAG
    }

    private fun selectedSourceLocaleTagOrNull(): String? {
        val selectedLabel = sourceLocaleCombo.selectedItem?.toString()?.trim().orEmpty()
        return sourceLocaleOptionByTag.entries.firstOrNull { it.value == selectedLabel }?.key
    }

    private fun refreshTestTargetLocaleOptions() {
        if (!::testTargetLocaleCombo.isInitialized) {
            return
        }
        val previousTag = selectedTestTargetLocaleTagOrNull()
        testTargetLocaleOptionByTag.clear()
        TranslateGemmaLanguageMapper.supportedLocaleTagsForUi().forEach { localeTag ->
            testTargetLocaleOptionByTag[localeTag] = localeDisplayLabel(localeTag)
        }

        testTargetLocaleCombo.removeAllItems()
        testTargetLocaleOptionByTag.values.forEach { label ->
            testTargetLocaleCombo.addItem(label)
        }

        val targetToSelect = previousTag?.takeIf { testTargetLocaleOptionByTag.containsKey(it) }
            ?: defaultTestTargetLocaleTag()
        selectTestTargetLocale(targetToSelect)
    }

    private fun selectTestTargetLocale(localeTag: String) {
        val label = testTargetLocaleOptionByTag[localeTag]
            ?: testTargetLocaleOptionByTag[defaultTestTargetLocaleTag()]
            ?: return
        testTargetLocaleCombo.selectedItem = label
    }

    private fun selectedTestTargetLocaleTag(): String {
        return selectedTestTargetLocaleTagOrNull() ?: defaultTestTargetLocaleTag()
    }

    private fun selectedTestTargetLocaleTagOrNull(): String? {
        val selectedLabel = testTargetLocaleCombo.selectedItem?.toString()?.trim().orEmpty()
        return testTargetLocaleOptionByTag.entries.firstOrNull { it.value == selectedLabel }?.key
    }

    private fun defaultTestTargetLocaleTag(): String {
        val systemLanguage = Locale.getDefault().language.lowercase().ifBlank { "en" }
        val preferred = if (systemLanguage == "en") "de" else systemLanguage
        return if (TranslateGemmaLanguageMapper.toGemmaCode(preferred) != null) preferred else "de"
    }

    private fun localeDisplayLabel(localeTag: String): String =
        de.aarondietz.localizepipe.model.LocaleDisplayUtil.localeDisplayLabel(localeTag)

    internal data class SettingsSnapshot(
        val routingMode: RoutingMode,
        val allowBelowBar: Boolean,
        val sourceLocaleTag: String,
        val ollamaBaseUrl: String,
        /** Null means "no model selected" (D10): a snapshot must be able to say that. */
        val ollamaModel: String?,
        val ollamaRuntimeMode: OllamaRuntimeMode,
        val removeAddedTrailingPeriod: Boolean,
        val timeoutSeconds: Long,
        val retryCount: Int,
        val temperature: Float,
        val ollamaKeepAliveEnabled: Boolean,
        val ollamaKeepAliveMinutes: Int,
        val ollamaAutoStart: Boolean = false,
        val ollamaExecutablePath: String = "",
    )

    internal data class TestTranslationResult(
        val statusText: String,
        val outputText: String,
        val isError: Boolean,
    )
}
