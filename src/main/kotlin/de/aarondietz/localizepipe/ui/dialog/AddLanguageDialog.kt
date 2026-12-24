package de.aarondietz.localizepipe.ui.dialog

import com.intellij.openapi.project.Project
import com.intellij.openapi.ui.ComboBox
import com.intellij.openapi.ui.DialogWrapper
import com.intellij.ui.ColoredListCellRenderer
import com.intellij.ui.SearchTextField
import com.intellij.ui.SimpleTextAttributes
import com.intellij.ui.components.JBCheckBox
import com.intellij.ui.components.JBLabel
import com.intellij.ui.components.JBRadioButton
import com.intellij.ui.components.JBScrollPane
import com.intellij.util.ui.JBUI
import de.aarondietz.localizepipe.generated.SteeringGenerated
import de.aarondietz.localizepipe.model.LanguageAddTarget
import de.aarondietz.localizepipe.model.LanguageRecommendationRegistry
import de.aarondietz.localizepipe.model.LocaleDisplayUtil
import de.aarondietz.localizepipe.model.PlatformLocaleCatalogEntry
import de.aarondietz.localizepipe.model.PlatformLocaleRegistry
import de.aarondietz.localizepipe.model.ProjectLocaleProfiles
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.scan.LocalizePipeSettingsStore
import de.aarondietz.localizepipe.model.localeDisplayName
import de.aarondietz.localizepipe.scan.InstructionMode
import de.aarondietz.localizepipe.scan.LanguageSettings
import de.aarondietz.localizepipe.translation.TranslateGemmaLanguageMapper
import java.awt.BorderLayout
import java.awt.Dimension
import java.util.*
import javax.swing.*
import javax.swing.event.DocumentEvent
import javax.swing.event.DocumentListener

internal data class AddLanguageRequest(
    val localeTag: String,
    val targetIds: Set<String>,
    val initialSettings: LanguageSettings? = null,
)

/**
 * Initial settings written when the add-language dialog has the recommendation checkbox ticked.
 * Recommended text is a complete steering replacement, so it carries OVERWRITE and the stored
 * recommendation provenance with it; an override-only recommendation leaves instructions null.
 */
internal fun initialSettingsForRecommendation(localeTag: String): LanguageSettings? {
    val rec = LanguageRecommendationRegistry.findRecommendation(localeTag)
        ?: LanguageRecommendationRegistry.directiveRecommendation(localeTag)
        ?: return null
    val instructions = rec.recommendedInstructions?.trim()?.takeIf { it.isNotEmpty() }
    if (rec.recommendedOverrideTag == null && instructions == null) return null
    return LanguageSettings(
        translationLocaleTag = rec.recommendedOverrideTag,
        instructions = instructions,
        instructionsProvenance = if (instructions != null) {
            rec.instructionProvenance ?: "SUPPLIED@${SteeringGenerated.DATASET_VERSION}"
        } else {
            null
        },
        instructionMode = InstructionMode.OVERWRITE,
    )
}

internal fun chooseAddLanguageRequest(
    project: Project,
    targets: List<LanguageAddTarget>,
    preselectedLocaleTag: String?,
    preselectedTargetIds: Set<String>,
): AddLanguageRequest? {
    if (targets.isEmpty()) {
        return null
    }
    val dialog = AddLanguageDialog(project, targets, preselectedLocaleTag, preselectedTargetIds)
    return if (dialog.showAndGet()) dialog.selectedRequest else null
}

internal class AddLanguageDialog(
    private val project: Project,
    private val targets: List<LanguageAddTarget>,
    preselectedLocaleTag: String?,
    preselectedTargetIds: Set<String>,
    private val profileProvider: ((ResourceKind) -> String?)? = null,
) : DialogWrapper(project, true) {
    private fun profileFor(kind: ResourceKind): String? =
        profileProvider?.invoke(kind) ?: ProjectLocaleProfiles.forProject(project, kind)

    private val localeComboBox = ComboBox<LocaleOption>()
    private val localeFilterField = SearchTextField(false)
    private val recommendationPanel = LanguageRecommendationPanel(preferredContentWidth = null, showActionLink = false)
    private val applyRecommendationCheckBox = JBCheckBox("", true).apply {
        isVisible = false
    }
    private val targetRows = linkedMapOf<String, TargetRow>()
    private val detailsLabel = JBLabel()
    private val kindButtons = linkedMapOf<ResourceKind, JBRadioButton>()
    private val kindButtonGroup = ButtonGroup()
    private val targetsPanel = JPanel()
    private var allLocaleOptions: List<LocaleOption> = emptyList()
    private var pendingPreselectedLocaleTag: String? = normalizeLocaleTag(preselectedLocaleTag)
    private var isUpdatingLocaleOptions = false
    private var lastSelectedLocaleTag: String? = null
    private val allKinds = targets.map { it.originKind }.distinct()
    private val activeKindsByExistingLocales = targets
        .filter { it.existingLocaleTags.isNotEmpty() }
        .map { it.originKind }
        .distinct()
    private val autoDetectedKind = activeKindsByExistingLocales.singleOrNull()

    var selectedRequest: AddLanguageRequest? = null
        private set
    internal var lastErrorForTest: String? = null
        private set

    private fun fail(message: String) {
        lastErrorForTest = message
        setErrorText(message)
    }

    init {
        title = "Add Language"
        setOKButtonText("Add")
        isResizable = true
        init()

        localeComboBox.renderer = LocaleOptionRenderer()
        localeComboBox.isEditable = false
        localeComboBox.maximumRowCount = 14
        localeComboBox.addItemListener { e ->
            if (!isUpdatingLocaleOptions && e.stateChange == java.awt.event.ItemEvent.SELECTED) {
                onLocaleSelectionChanged()
            }
        }
        installLocaleFiltering()

        val targetIdsByKind = targets.associate { target -> target.id to target.originKind }
        val preselectedKind = preselectedTargetIds
            .asSequence()
            .mapNotNull { id -> targetIdsByKind[id] }
            .firstOrNull()
            ?: autoDetectedKind
            ?: allKinds.firstOrNull()

        if (preselectedKind != null) {
            kindButtons[preselectedKind]?.isSelected = true
        }

        for ((id, row) in targetRows) {
            if (preselectedTargetIds.isNotEmpty()) {
                row.checkbox.isSelected = id in preselectedTargetIds
            }
        }
        refreshVisibleTargets()
        refreshLocaleOptions()
        updateSelectionState()
    }

    override fun createCenterPanel(): JComponent {
        val panel = JPanel(BorderLayout(0, 10))
        panel.preferredSize = Dimension(1000, 700)

        val topPanel = JPanel(BorderLayout(0, 6))
        topPanel.add(
            JBLabel("Select a new language and the resource roots where locale files should be created."),
            BorderLayout.NORTH,
        )
        val localePanel = JPanel(BorderLayout(0, 6))
        localePanel.add(languageTypePanel(), BorderLayout.NORTH)
        localeFilterField.textEditor.emptyText.text = "Filter languages by name or locale code"
        localePanel.add(localeFilterField, BorderLayout.CENTER)

        val localeSelectionContainer = JPanel().apply {
            layout = BoxLayout(this, BoxLayout.Y_AXIS)
            add(localeComboBox)
            val recContainer = JPanel(BorderLayout()).apply {
                border = JBUI.Borders.emptyTop(6)
                add(recommendationPanel, BorderLayout.CENTER)
            }
            add(recContainer)
            val checkContainer = JPanel(BorderLayout()).apply {
                border = JBUI.Borders.emptyTop(4)
                add(applyRecommendationCheckBox, BorderLayout.WEST)
            }
            add(checkContainer)
        }
        localePanel.add(localeSelectionContainer, BorderLayout.SOUTH)
        topPanel.add(localePanel, BorderLayout.CENTER)
        panel.add(topPanel, BorderLayout.NORTH)

        targetsPanel.layout = BoxLayout(targetsPanel, BoxLayout.Y_AXIS)
        targetsPanel.border = JBUI.Borders.empty(4, 0)
        targets.forEach { target ->
            val checkbox = JBCheckBox(targetLabel(target), true)
            checkbox.toolTipText = target.resourceRootPath
            checkbox.addActionListener { updateSelectionState() }
            val details = JBLabel("    Existing locales: ${existingLocalesText(target)}").apply {
                foreground = JBUI.CurrentTheme.ContextHelp.FOREGROUND
            }
            val spacer = JPanel().apply { preferredSize = Dimension(0, 6) }
            targetRows[target.id] = TargetRow(
                target = target,
                checkbox = checkbox,
                detailsLabel = details,
                spacer = spacer,
            )
            targetsPanel.add(checkbox)
            targetsPanel.add(details)
            targetsPanel.add(spacer)
        }
        panel.add(JBScrollPane(targetsPanel), BorderLayout.CENTER)
        panel.add(detailsLabel, BorderLayout.SOUTH)

        return panel
    }

    override fun doOKAction() {
        val selectedLocale = localeComboBox.selectedItem as? LocaleOption
        if (selectedLocale == null) {
            fail("Select a language from the supported language list.")
            return
        }
        val localeTag = selectedLocale.tag

        val selectedIds = visibleTargetRows()
            .asSequence()
            .filter { row -> row.checkbox.isSelected }
            .map { row -> row.target.id }
            .toSet()

        if (selectedIds.isEmpty()) {
            fail("Select at least one resource root.")
            return
        }

        val selectedTargets = targets.filter { target -> target.id in selectedIds }
        var conflictMessage: String? = null
        var everyRootAlreadyHas = true
        for (target in selectedTargets) {
            val profile = profileFor(target.originKind)
            val settings = LocalizePipeSettingsStore.readScopeLenient(target.resourceRootPath, target.originKind)
            val refusal = PlatformLocaleRegistry.addLanguageConflict(
                rawTag = localeTag,
                kind = target.originKind,
                profileId = profile,
                existingLocaleTags = target.existingLocaleTags,
                existingSettings = settings,
            )
            if (refusal != null) {
                // If one root has a platform-equivalent folder/settings conflict, refuse ALL targets
                // before any VFS/settings write; no partial add is attempted.
                conflictMessage = if (refusal.code == de.aarondietz.localizepipe.model.LocaleIssueCode.CONFLICT && target.existingLocaleTags.any { it.equals(localeTag, ignoreCase = true) }) {
                    "Locale '$localeTag' already exists in ${target.resourceRootPath}: ${refusal.message}"
                } else refusal.message
                break
            }
            everyRootAlreadyHas = false
        }
        if (conflictMessage != null) {
            fail(conflictMessage)
            return
        }
        if (selectedTargets.isNotEmpty() && everyRootAlreadyHas) {
            fail("Locale '$localeTag' already exists in all selected resource roots.")
            return
        }

        val initialSettings = if (applyRecommendationCheckBox.isVisible && applyRecommendationCheckBox.isSelected) {
            initialSettingsForRecommendation(localeTag)
        } else null

        selectedRequest = AddLanguageRequest(
            localeTag = localeTag,
            targetIds = selectedIds,
            initialSettings = initialSettings,
        )
        super.doOKAction()
    }

    private fun updateSelectionState() {
        val visibleRows = visibleTargetRows()
        val selectedCount = visibleRows.count { row -> row.checkbox.isSelected }
        val kindLabel = when (selectedKind()) {
            ResourceKind.ANDROID_RES -> "Android"
            ResourceKind.COMPOSE_RESOURCES -> "Compose"
            null -> "-"
        }
        val selectedLocale = localeComboBox.selectedItem as? LocaleOption
        val localeTag = selectedLocale?.tag
        val localeAlreadyPresent = if (localeTag == null) {
            false
        } else {
            visibleRows.any { row -> row.target.existingLocaleTags.any { existing -> existing.equals(localeTag, ignoreCase = true) } }
        }
        val localeSuffix = when {
            selectedLocale == null -> " | Select a supported language"
            localeAlreadyPresent -> " | Selected locale already detected in this type"
            else -> ""
        }
        detailsLabel.text = "Type: $kindLabel | Selected resource roots: $selectedCount / ${visibleRows.size}$localeSuffix"
        isOKActionEnabled = selectedCount > 0 && selectedLocale != null
    }

    private fun languageTypePanel(): JPanel {
        val panel = JPanel(BorderLayout(8, 0))
        panel.add(JBLabel("Resource type (can be changed)"), BorderLayout.WEST)
        val options = JPanel()
        options.layout = BoxLayout(options, BoxLayout.X_AXIS)

        allKinds.forEachIndexed { index, kind ->
            val baseLabel = when (kind) {
                ResourceKind.ANDROID_RES -> "Android"
                ResourceKind.COMPOSE_RESOURCES -> "Compose"
            }
            val text = if (kind == autoDetectedKind) "$baseLabel (Auto detected)" else baseLabel
            val radio = JBRadioButton(
                text,
                index == 0,
            )
            radio.addActionListener {
                refreshVisibleTargets()
                refreshLocaleOptions()
                updateSelectionState()
            }
            kindButtons[kind] = radio
            kindButtonGroup.add(radio)
            options.add(radio)
        }
        panel.add(options, BorderLayout.CENTER)
        return panel
    }

    private fun refreshVisibleTargets() {
        val kind = selectedKind()
        targetRows.values.forEach { row ->
            val visible = kind == null || row.target.originKind == kind
            row.checkbox.isVisible = visible
            row.detailsLabel.isVisible = visible
            row.spacer.isVisible = visible
            if (!visible) {
                row.checkbox.isSelected = false
            }
        }

        val visibleRows = visibleTargetRows()
        if (visibleRows.isNotEmpty() && visibleRows.none { row -> row.checkbox.isSelected }) {
            visibleRows.forEach { row -> row.checkbox.isSelected = true }
        }
        targetsPanel.revalidate()
        targetsPanel.repaint()
    }

    private fun refreshLocaleOptions() {
        val kind = selectedKind()
        val existingForKind = visibleTargetRows()
            .flatMap { row -> row.target.existingLocaleTags }
            .map { normalizeLocaleTag(it) ?: it.replace('_', '-') }
            .map { it.lowercase() }
            .toSet()
        val previousSelectedTag = (localeComboBox.selectedItem as? LocaleOption)?.tag
        val profile = kind?.let { profileFor(it) }
        val entries = if (kind != null && profile != null) PlatformLocaleRegistry.catalogEntries(kind, profile) else emptyList()
        allLocaleOptions = entries.map { entry -> optionForEntry(entry, existingForKind) }
        val preferredTag = previousSelectedTag ?: pendingPreselectedLocaleTag
        applyLocaleFilter(localeFilterField.text, preferredTag)
        if (preferredTag != null) pendingPreselectedLocaleTag = null
    }

    private fun optionForEntry(entry: PlatformLocaleCatalogEntry, existingForKind: Set<String>): LocaleOption {
        val aliases = entry.aliases.map { it.lowercase() }
        val alreadyDetected = aliases.any { it in existingForKind } ||
            entry.defaultInternalTag.lowercase() in existingForKind ||
            entry.platformTag.lowercase() in existingForKind ||
            entry.canonicalQualifier.removePrefix("values-").lowercase() in existingForKind
        return LocaleOption(
            tag = entry.defaultInternalTag,
            displayLabel = "${LocaleDisplayUtil.localeDisplayName(entry.defaultInternalTag)} (${entry.defaultInternalTag}) — ${entry.canonicalQualifier} · ${entry.platformTag}",
            alreadyDetected = alreadyDetected,
            entry = entry,
        )
    }

    private fun applyLocaleFilter(queryInput: String?, preferredTag: String? = null) {
        val query = queryInput?.trim().orEmpty()
        val kind = selectedKind()
        val profile = kind?.let { profileFor(it) }
        val filteredOptions = if (query.isBlank()) {
            allLocaleOptions
        } else if (kind != null && profile != null) {
            val byTag = allLocaleOptions.associateBy { it.tag }
            PlatformLocaleRegistry.searchCatalogRanked(query, kind, profile).mapNotNull { result ->
                byTag[result.entry.defaultInternalTag]
            }
        } else {
            allLocaleOptions.filter { option ->
                option.displayLabel.contains(query, ignoreCase = true) || option.tag.contains(query, ignoreCase = true)
            }
        }

        isUpdatingLocaleOptions = true
        try {
            localeComboBox.removeAllItems()
            filteredOptions.forEach { option -> localeComboBox.addItem(option) }
            val normalizedPreferred = preferredTag?.let { PlatformLocaleRegistry.normalizeTag(it) }
            val preferredOption = if (preferredTag == null) null else filteredOptions.firstOrNull { option ->
                option.tag.equals(preferredTag, ignoreCase = true) ||
                    option.entry?.aliases?.any { it.equals(preferredTag, ignoreCase = true) || it.equals(normalizedPreferred, ignoreCase = true) } == true ||
                    option.entry?.platformTag?.equals(preferredTag, ignoreCase = true) == true
            } ?: allLocaleOptions.firstOrNull { option ->
                option.tag.equals(preferredTag, ignoreCase = true) ||
                    option.entry?.aliases?.any { it.equals(preferredTag, ignoreCase = true) || it.equals(normalizedPreferred, ignoreCase = true) } == true
            }
            val selected = preferredOption ?: if (query.isBlank()) {
                filteredOptions.firstOrNull { !it.alreadyDetected } ?: filteredOptions.firstOrNull()
            } else {
                filteredOptions.firstOrNull()
            }
            if (selected != null) {
                val idx = (0 until localeComboBox.itemCount).firstOrNull { localeComboBox.getItemAt(it).tag == selected.tag }
                if (idx != null) localeComboBox.selectedIndex = idx
            }
        } finally {
            isUpdatingLocaleOptions = false
        }
        onLocaleSelectionChanged()
    }

    private fun onLocaleSelectionChanged() {
        val selectedOption = localeComboBox.selectedItem as? LocaleOption
        val localeTag = selectedOption?.tag
        val rec = LanguageRecommendationRegistry.findRecommendation(localeTag)
            ?: LanguageRecommendationRegistry.directiveRecommendation(localeTag)
        recommendationPanel.setRecommendation(rec)

        val hasActionableSetting = rec?.recommendedOverrideTag != null || rec?.recommendedInstructions != null
        if (hasActionableSetting) {
            val labelText = when {
                rec.recommendedOverrideTag != null -> "Apply recommended translation override: ${rec.recommendedOverrideTag}"
                else -> "Apply recommended instructions"
            }
            applyRecommendationCheckBox.text = labelText
            applyRecommendationCheckBox.isVisible = true
            if (localeTag != lastSelectedLocaleTag) {
                applyRecommendationCheckBox.isSelected = true
            }
        } else {
            applyRecommendationCheckBox.isVisible = false
            applyRecommendationCheckBox.isSelected = false
        }
        lastSelectedLocaleTag = localeTag
        updateSelectionState()
    }

    private fun selectedKind(): ResourceKind? {
        val selectedFromButtons = kindButtons.entries.firstOrNull { (_, button) -> button.isSelected }?.key
        return selectedFromButtons ?: autoDetectedKind ?: allKinds.firstOrNull()
    }

    private fun visibleTargetRows(): List<TargetRow> {
        return targetRows.values.filter { row -> row.checkbox.isVisible }
    }

    internal fun buildCenterPanelForTest(): JComponent {
        val panel = createCenterPanel()
        refreshVisibleTargets()
        refreshLocaleOptions()
        updateSelectionState()
        return panel
    }

    internal fun catalogOptionsForTest(): List<Pair<String, String>> = allLocaleOptions.map { it.tag to it.displayLabel }

    internal fun selectTagForTest(tag: String) {
        val normalized = PlatformLocaleRegistry.normalizeTag(tag)
        val idx = (0 until localeComboBox.itemCount).firstOrNull { i ->
            val option = localeComboBox.getItemAt(i)
            option.tag.equals(tag, ignoreCase = true) ||
                option.tag.equals(normalized, ignoreCase = true) ||
                option.entry?.aliases?.any { it.equals(tag, ignoreCase = true) } == true
        }
        if (idx != null) localeComboBox.selectedIndex = idx
    }

    internal fun searchForTest(query: String): List<String> {
        localeFilterField.text = query
        return (0 until localeComboBox.itemCount).map { localeComboBox.getItemAt(it).tag }
    }

    internal fun applyForTest(): AddLanguageRequest? {
        doOKAction()
        return selectedRequest
    }

    internal fun errorTextForTest(): String? = lastErrorForTest

    private fun targetLabel(target: LanguageAddTarget): String {
        val module = target.moduleName ?: "-"
        return "module: $module | ${target.resourceRootPath}"
    }

    private fun normalizeLocaleTag(input: String?): String? {
        val normalized = PlatformLocaleRegistry.normalizeTag(input) ?: return null
        if (normalized.isBlank() || normalized.equals("und", ignoreCase = true)) return null
        return normalized
    }

    private fun installLocaleFiltering() {
        localeFilterField.textEditor.document.addDocumentListener(object : DocumentListener {
            override fun insertUpdate(e: DocumentEvent?) = onLocaleEditorChanged()
            override fun removeUpdate(e: DocumentEvent?) = onLocaleEditorChanged()
            override fun changedUpdate(e: DocumentEvent?) = onLocaleEditorChanged()
        })
    }

    private fun onLocaleEditorChanged() {
        applyLocaleFilter(localeFilterField.text)
        updateSelectionState()
    }
}

private data class LocaleOption(
    val tag: String,
    val displayLabel: String,
    val alreadyDetected: Boolean,
    val entry: PlatformLocaleCatalogEntry? = null,
)

private data class TargetRow(
    val target: LanguageAddTarget,
    val checkbox: JBCheckBox,
    val detailsLabel: JBLabel,
    val spacer: JPanel,
)

private class LocaleOptionRenderer : ColoredListCellRenderer<LocaleOption>() {
    override fun customizeCellRenderer(
        list: JList<out LocaleOption>,
        value: LocaleOption?,
        index: Int,
        selected: Boolean,
        hasFocus: Boolean,
    ) {
        if (value == null) {
            return
        }
        append(value.displayLabel)
        if (value.alreadyDetected) {
            append("  already detected", SimpleTextAttributes.GRAYED_ATTRIBUTES)
        }
    }
}

private fun localeSuggestions(targets: List<LanguageAddTarget>): List<String> {
    val common = listOf(
        "de", "fr", "es", "it", "pt", "pt-BR", "nl", "pl", "tr",
        "ru", "ja", "ko", "zh-CN", "zh-TW", "ar",
    )
    val existing = targets.flatMap { it.existingLocaleTags }
    val isoLanguages = Locale.getISOLanguages().toList()
    val gemmaSupported = TranslateGemmaLanguageMapper.supportedLocaleTagsForUi()
    val knownRecommendationTags = LanguageRecommendationRegistry.knownTags()

    return (common + existing + isoLanguages + gemmaSupported + knownRecommendationTags)
        .map { it.replace('_', '-') }
        .distinct()
        .sortedBy { localeDisplayName(it) }
}

private fun existingLocalesText(target: LanguageAddTarget): String {
    if (target.existingLocaleTags.isEmpty()) {
        return "none"
    }
    return target.existingLocaleTags
        .sortedBy { localeDisplayName(it) }
        .joinToString(", ") { localeTag -> "${localeDisplayName(localeTag)} ($localeTag)" }
}
