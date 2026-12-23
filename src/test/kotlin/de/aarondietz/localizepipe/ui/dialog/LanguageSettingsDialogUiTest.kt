package de.aarondietz.localizepipe.ui.dialog

import com.intellij.testFramework.fixtures.BasePlatformTestCase
import de.aarondietz.localizepipe.generated.SteeringGenerated
import de.aarondietz.localizepipe.model.LanguageAddTarget
import de.aarondietz.localizepipe.model.LanguageRecommendationRegistry
import de.aarondietz.localizepipe.model.ResourceKind
import de.aarondietz.localizepipe.model.localeDisplayLabel
import de.aarondietz.localizepipe.scan.InstructionMode
import de.aarondietz.localizepipe.scan.LanguageSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettings
import de.aarondietz.localizepipe.scan.LocalizePipeSettingsStore
import de.aarondietz.localizepipe.ui.toolwindow.ToolWindowUiState
import java.awt.BorderLayout
import java.awt.Component
import java.awt.Container
import java.awt.image.BufferedImage
import java.nio.file.Files
import java.nio.file.Path
import javax.imageio.ImageIO
import javax.swing.JButton
import javax.swing.JFrame
import javax.swing.JLabel
import javax.swing.JRadioButton
import javax.swing.JTable
import javax.swing.JTextArea
import javax.swing.JTextField
import javax.swing.SwingUtilities

/**
 * Drives the real Language Settings dialog component against injected state/settings so the
 * visible steering area, mode radios, warning, recommendation flow, table and save contract are
 * verified through actual Swing controls rather than helper-only assertions.
 */
class LanguageSettingsDialogUiTest : BasePlatformTestCase() {

    private val root = "C:/project/android/res"
    private val locales = listOf("ar", "aa", "de", "cnr", "be")

    private fun stateFor(localeTags: List<String> = locales): ToolWindowUiState {
        val target = LanguageAddTarget(
            id = "root1",
            resourceRootPath = root,
            moduleName = "app",
            originKind = ResourceKind.ANDROID_RES,
            existingLocaleTags = localeTags,
        )
        return ToolWindowUiState(languageTargets = listOf(target), detectedLocales = localeTags.toSet())
    }

    private fun newDialog(
        stateProvider: () -> ToolWindowUiState = { stateFor() },
        settingsProvider: () -> Map<String, LocalizePipeSettings> = { mapOf(root to LocalizePipeSettings()) },
        saveConsumer: (Map<String, LocalizePipeSettings>) -> Unit = {},
    ): LanguageSettingsDialog = LanguageSettingsDialog(
        project = project,
        stateProvider = stateProvider,
        settingsProvider = settingsProvider,
        saveConsumer = saveConsumer,
    )

    private fun <T : Component> find(
        container: Container,
        clazz: Class<T>,
        predicate: (T) -> Boolean = { true },
    ): T? {
        val queue = ArrayDeque<Container>()
        queue.add(container)
        while (queue.isNotEmpty()) {
            val current = queue.removeFirst()
            for (child in current.components) {
                if (clazz.isInstance(child) && predicate(clazz.cast(child))) return clazz.cast(child)
                if (child is Container) queue.add(child)
            }
        }
        return null
    }

    private fun named(container: Container, name: String): Component? =
        find(container, Component::class.java) { it.name == name }

    private fun selectLocale(dialog: LanguageSettingsDialog, panel: Container, tag: String) {
        val table = find(panel, JTable::class.java)!!
        val display = localeDisplayLabel(tag)
        val row = (0 until table.rowCount).first { table.getValueAt(it, 0) == display }
        table.setRowSelectionInterval(row, row)
    }

    private fun tableMode(panel: Container, tag: String): String {
        val table = find(panel, JTable::class.java)!!
        val display = localeDisplayLabel(tag)
        val row = (0 until table.rowCount).first { table.getValueAt(it, 0) == display }
        return table.getValueAt(row, 3).toString()
    }

    fun testShippedSteeringIsVisibleAndRefreshesWithSelectionAndOverride() {
        val settings = mapOf(
            root to LocalizePipeSettings(
                languages = mapOf("cnr" to LanguageSettings(translationLocaleTag = "cnr-Latn")),
            ),
        )
        val dialog = newDialog(settingsProvider = { settings })
        val panel = dialog.buildCenterPanelForTest()
        val steering = named(panel, "shippedLanguageSteering") as JTextArea
        val instructions = named(panel, "customInstructions") as JTextArea
        val append = named(panel, "appendLanguageSteeringMode") as JRadioButton
        val overwrite = named(panel, "overwriteLanguageSteeringMode") as JRadioButton

        assertFalse("shipped steering area must be read-only", steering.isEditable)
        selectLocale(dialog, panel, "aa")
        assertTrue(steering.text.contains("No measured language steering for this language."))
        assertTrue("fresh row defaults to append", append.isSelected)
        assertFalse(overwrite.isSelected)

        selectLocale(dialog, panel, "ar")
        val arDirective = LanguageRecommendationRegistry.measuredDirective("ar", "ar")!!.text
        assertEquals(arDirective, steering.text)
        assertTrue(append.isSelected)
        assertFalse(overwrite.isSelected)

        selectLocale(dialog, panel, "cnr")
        val cnrLatn = SteeringGenerated.directive("cnr-Latn")
        assertNotNull(cnrLatn)
        assertEquals(cnrLatn, steering.text)

        val overrideField = find(panel, JTextField::class.java) { it.isEnabled }!!
        selectLocale(dialog, panel, "de")
        val deDirective = SteeringGenerated.directive("de")
        assertNotNull(deDirective)
        assertEquals(deDirective, steering.text)
        overrideField.text = "ar"
        assertEquals("editing the override must refresh the visible steering", arDirective, steering.text)
        overrideField.text = ""
        assertEquals(deDirective, steering.text)
        assertFalse("steering area shouldn't be the editable custom field", instructions.text.contains(deDirective ?: "never"))
    }

    fun testModeRadiosAreMutuallyExclusiveAndOnlyOneModeIsSaved() {
        val saved = mutableMapOf<String, LocalizePipeSettings>()
        val settings = mapOf(
            root to LocalizePipeSettings(
                languages = mapOf(
                    "ar" to LanguageSettings(
                        instructions = "Use a formal register.",
                        instructionsProvenance = "CUSTOM",
                        instructionMode = InstructionMode.OVERWRITE,
                    ),
                ),
            ),
        )
        val dialog = newDialog(settingsProvider = { settings }, saveConsumer = { saved.putAll(it) })
        val panel = dialog.buildCenterPanelForTest()
        val append = named(panel, "appendLanguageSteeringMode") as JRadioButton
        val overwrite = named(panel, "overwriteLanguageSteeringMode") as JRadioButton
        val warning = named(panel, "steeringModeWarning") as JLabel
        val steering = named(panel, "shippedLanguageSteering") as JTextArea
        val instructions = named(panel, "customInstructions") as JTextArea
        selectLocale(dialog, panel, "ar")

        assertFalse(append.isSelected)
        assertTrue(overwrite.isSelected)
        assertTrue("custom text with overwrite must warn", warning.isVisible)
        assertTrue(warning.text.contains("Overwrite replaces"))
        assertEquals(SteeringGenerated.directive("ar"), steering.text)
        assertEquals("Overwrite", tableMode(panel, "ar"))

        append.doClick()
        assertTrue(append.isSelected)
        assertFalse(overwrite.isSelected)
        assertFalse("append has no overwrite warning here", warning.isVisible)
        assertEquals("Append", tableMode(panel, "ar"))

        overwrite.doClick()
        assertTrue(overwrite.isSelected)
        assertFalse(append.isSelected)
        assertTrue(warning.isVisible)
        assertEquals("Overwrite", tableMode(panel, "ar"))

        saved.putAll(dialog.settingsForSave())
        val savedAr = saved[root]?.languages?.get("ar")
        assertNotNull(savedAr)
        assertEquals("Use a formal register.", savedAr?.instructions)
        assertEquals("CUSTOM", savedAr?.instructionsProvenance)
        assertEquals(InstructionMode.OVERWRITE, savedAr?.instructionMode)
        val json = LocalizePipeSettingsStore.serialize(saved[root]!!)
        assertTrue(json, json.contains("\"instructionMode\": \"overwrite\""))
        assertFalse(json, json.contains("\"instructionMode\": \"append\""))

        // Editing down to blank hides the overwrite warning and canonicalizes the saved mode away.
        instructions.text = ""
        assertFalse("blank custom text means overwrite replaces nothing yet", warning.isVisible)
        saved.clear()
        saved.putAll(dialog.settingsForSave())
        val blank = saved[root]?.languages?.get("ar")
        assertNull(blank?.instructions)
        assertEquals(InstructionMode.OVERWRITE, blank?.instructionMode)
        assertFalse(LocalizePipeSettingsStore.serialize(saved[root]!!).contains("instructionMode"))
    }

    fun testAppendWithShippedTextWarnsAboutDuplication() {
        val dialog = newDialog()
        val panel = dialog.buildCenterPanelForTest()
        val append = named(panel, "appendLanguageSteeringMode") as JRadioButton
        val overwrite = named(panel, "overwriteLanguageSteeringMode") as JRadioButton
        val instructions = named(panel, "customInstructions") as JTextArea
        val warning = named(panel, "steeringModeWarning") as JLabel
        selectLocale(dialog, panel, "ar")
        assertTrue(append.isSelected)
        val arText = SteeringGenerated.directive("ar")!!
        instructions.text = arText
        assertTrue(warning.isVisible)
        assertTrue(warning.text.contains("duplicates"))
        assertEquals("CUSTOM", dialog.selectedRowForTest()?.instructionsProvenance)
        overwrite.doClick()
        assertTrue(warning.isVisible)
        assertTrue(warning.text.contains("Overwrite replaces"))
    }

    fun testRecommendationApplyIsAtomicAndExistingCustomTextIsNotChanged() {
        val saved = mutableMapOf<String, LocalizePipeSettings>()
        val dialog = newDialog(saveConsumer = { saved.putAll(it) })
        val panel = dialog.buildCenterPanelForTest()
        val append = named(panel, "appendLanguageSteeringMode") as JRadioButton
        val overwrite = named(panel, "overwriteLanguageSteeringMode") as JRadioButton
        val instructions = named(panel, "customInstructions") as JTextArea
        selectLocale(dialog, panel, "ar")

        val apply = find(panel, JButton::class.java) { it.text == "Apply recommendation" }
        assertNotNull("directive language must offer Apply recommendation", apply)
        assertTrue(apply!!.isVisible)
        apply.doClick()

        val arDirective = SteeringGenerated.directive("ar")!!
        assertEquals(arDirective, instructions.text)
        assertTrue("applying recommended text must select overwrite", overwrite.isSelected)
        assertFalse(append.isSelected)
        assertEquals(InstructionMode.OVERWRITE, dialog.selectedRowForTest()?.instructionMode)
        assertEquals(
            "SUPPLIED@${SteeringGenerated.DATASET_VERSION}",
            dialog.selectedRowForTest()?.instructionsProvenance,
        )
        assertNotNull(find(panel, JLabel::class.java) { it.text?.contains("Applied:") == true })
        assertFalse(apply.isVisible)

        saved.putAll(dialog.settingsForSave())
        val savedAr = saved[root]?.languages?.get("ar")
        assertEquals(arDirective, savedAr?.instructions)
        assertEquals("SUPPLIED@${SteeringGenerated.DATASET_VERSION}", savedAr?.instructionsProvenance)
        assertEquals(InstructionMode.OVERWRITE, savedAr?.instructionMode)

        // Existing custom text is not silently converted or replaced by an instruction link.
        val settings = mapOf(
            root to LocalizePipeSettings(
                languages = mapOf(
                    "be" to LanguageSettings(
                        instructions = "Keep our brand voice.",
                        instructionsProvenance = "CUSTOM",
                        instructionMode = InstructionMode.APPEND,
                    ),
                ),
            ),
        )
        val dialog2 = newDialog(settingsProvider = { settings })
        val panel2 = dialog2.buildCenterPanelForTest()
        val append2 = named(panel2, "appendLanguageSteeringMode") as JRadioButton
        val instructions2 = named(panel2, "customInstructions") as JTextArea
        selectLocale(dialog2, panel2, "be")
        val hiddenApply = find(panel2, JButton::class.java) { it.text == "Apply recommendation" }
        assertNotNull(hiddenApply)
        assertFalse("action must not be offered over custom text", hiddenApply!!.isVisible)
        assertTrue(append2.isSelected)
        hiddenApply.doClick()
        assertEquals("Keep our brand voice.", instructions2.text)
        assertEquals(InstructionMode.APPEND, dialog2.selectedRowForTest()?.instructionMode)
        assertEquals("CUSTOM", dialog2.selectedRowForTest()?.instructionsProvenance)

        // Override-only recommendation changes only the override, never instruction mode/text.
        val dialog3 = newDialog()
        val panel3 = dialog3.buildCenterPanelForTest()
        val append3 = named(panel3, "appendLanguageSteeringMode") as JRadioButton
        val instructions3 = named(panel3, "customInstructions") as JTextArea
        selectLocale(dialog3, panel3, "cnr")
        val overrideApply = find(panel3, JButton::class.java) { it.text?.startsWith("Use override ") == true }
        assertNotNull(overrideApply)
        overrideApply!!.doClick()
        assertEquals("cnr-Latn", dialog3.selectedRowForTest()?.translationLocaleTag)
        assertTrue(append3.isSelected)
        assertTrue(instructions3.text.isBlank())
        assertEquals(InstructionMode.APPEND, dialog3.selectedRowForTest()?.instructionMode)
    }

    fun testReloadPreservesEditsAndRefreshesSameSelectedRow() {
        val dialog = newDialog()
        val panel = dialog.buildCenterPanelForTest()
        val instructions = named(panel, "customInstructions") as JTextArea
        val overrideField = find(panel, JTextField::class.java) { it.isEnabled }!!
        selectLocale(dialog, panel, "de")
        instructions.text = "Reload survives"
        assertEquals("CUSTOM", dialog.selectedRowForTest()?.instructionsProvenance)

        // Simulate a controller-triggered reload on the same selected index while an override edit
        // is present: reload must refresh the visible steering even though the index is unchanged.
        dialog.selectedRowForTest()!!.translationLocaleTag = "ar"
        dialog.reloadForHostChange()
        instructions.text = "Reload survives"
        assertEquals("ar", overrideField.text)
        assertEquals(SteeringGenerated.directive("ar"), (named(panel, "shippedLanguageSteering") as JTextArea).text)
        assertEquals("Reload survives", instructions.text)
        assertEquals("CUSTOM", dialog.selectedRowForTest()?.instructionsProvenance)
    }

    fun testNullSelectionDisablesControlsWithoutStaleSteering() {
        val state = ToolWindowUiState(languageTargets = emptyList(), detectedLocales = emptySet())
        val dialog = newDialog(stateProvider = { state }, settingsProvider = { emptyMap() })
        val panel = dialog.buildCenterPanelForTest()
        val append = named(panel, "appendLanguageSteeringMode") as JRadioButton
        val overwrite = named(panel, "overwriteLanguageSteeringMode") as JRadioButton
        val steering = named(panel, "shippedLanguageSteering") as JTextArea
        val instructions = named(panel, "customInstructions") as JTextArea
        val warning = named(panel, "steeringModeWarning") as JLabel

        assertFalse(append.isEnabled)
        assertFalse(overwrite.isEnabled)
        assertFalse(append.isSelected)
        assertFalse(overwrite.isSelected)
        assertFalse(instructions.isEnabled)
        assertEquals("", steering.text)
        assertFalse(warning.isVisible)
    }

    private fun renderAndCheck(panel: javax.swing.JComponent, fileName: String) {
        val frame = JFrame("language-settings-preview")
        try {
            frame.contentPane.add(panel, BorderLayout.CENTER)
            frame.pack()
            if (!frame.isDisplayable) frame.addNotify()
            frame.isVisible = true
            frame.validate()
            frame.pack()
            frame.validate()
            panel.doLayout()
            frame.validate()
            frame.toFront()

            val steering = named(panel, "shippedLanguageSteering") as JTextArea
            val instructions = named(panel, "customInstructions") as JTextArea
            val append = named(panel, "appendLanguageSteeringMode") as JRadioButton
            val overwrite = named(panel, "overwriteLanguageSteeringMode") as JRadioButton
            val warning = named(panel, "steeringModeWarning") as JLabel
            val table = find(panel, JTable::class.java)!!
            val overrideHelp = find(panel, JLabel::class.java) {
                it.text?.contains("Overrides locale tag sent") == true
            }
            assertNotNull("override helper label must exist", overrideHelp)
            val controls = listOf(steering, instructions, append, overwrite, table, overrideHelp!!) +
                if (warning.isVisible) listOf(warning) else emptyList()
            for (control in controls) {
                assertTrue("control must have positive width: ${control.name}", control.width > 0)
                assertTrue("control must have positive height: ${control.name}", control.height > 0)
                assertTrue("control must be visible: ${control.name}", control.isVisible)
                val origin = SwingUtilities.convertPoint(control, 0, 0, panel)
                assertTrue(
                    "control clipped right: ${control.name} ${origin.x}+${control.width} > ${panel.width}",
                    origin.x + control.width <= panel.width,
                )
                assertTrue(
                    "control clipped bottom: ${control.name} ${origin.y}+${control.height} > ${panel.height}",
                    origin.y + control.height <= panel.height,
                )
            }

            val scale = panel.graphicsConfiguration?.defaultTransform?.scaleX?.takeIf { it > 0.0 } ?: 1.0
            val imageWidth = kotlin.math.ceil(panel.width * scale).toInt()
            val imageHeight = kotlin.math.ceil(panel.height * scale).toInt()
            val image = BufferedImage(imageWidth, imageHeight, BufferedImage.TYPE_INT_ARGB)
            val graphics = image.createGraphics()
            try {
                graphics.scale(scale, scale)
                panel.paint(graphics)
            } finally {
                graphics.dispose()
            }
            var painted = 0
            for (y in 0 until image.height step 2) {
                for (x in 0 until image.width step 2) {
                    if (image.getRGB(x, y) != 0) painted++
                }
            }
            assertTrue("panel painted too little: $painted", painted > 4000)
            val outDir = Path.of("build", "tmp", "language-settings-preview")
            Files.createDirectories(outDir)
            ImageIO.write(image, "png", outDir.resolve(fileName).toFile())
            assertTrue(Files.exists(outDir.resolve(fileName)))
        } finally {
            frame.dispose()
        }
    }

    fun testRealPanelPaintsAndControlsAreVisibleWithinBounds() {
        val dialog = newDialog()
        val panel = dialog.buildCenterPanelForTest()
        renderAndCheck(panel, "language-settings.png")
    }

    fun testOverwriteWarningAndDuplicateNoteRenderWithoutClipping() {
        val overwriteSettings = mapOf(
            root to LocalizePipeSettings(
                languages = mapOf(
                    "ar" to LanguageSettings(
                        instructions = "Use a warm, polite tone in dialogs and short action labels.",
                        instructionsProvenance = "CUSTOM",
                        instructionMode = InstructionMode.OVERWRITE,
                    ),
                ),
            ),
        )
        val overwriteDialog = newDialog(settingsProvider = { overwriteSettings })
        val overwritePanel = overwriteDialog.buildCenterPanelForTest()
        selectLocale(overwriteDialog, overwritePanel, "ar")
        val overwriteWarning = named(overwritePanel, "steeringModeWarning") as JLabel
        assertTrue(overwriteWarning.isVisible)
        assertTrue(overwriteWarning.text.contains("Overwrite replaces"))
        renderAndCheck(overwritePanel, "language-settings-overwrite-warning.png")

        val duplicateDialog = newDialog()
        val duplicatePanel = duplicateDialog.buildCenterPanelForTest()
        selectLocale(duplicateDialog, duplicatePanel, "ar")
        val instructions = named(duplicatePanel, "customInstructions") as JTextArea
        instructions.text = SteeringGenerated.directive("ar")!!
        val duplicateWarning = named(duplicatePanel, "steeringModeWarning") as JLabel
        assertTrue(duplicateWarning.isVisible)
        assertTrue(duplicateWarning.text.contains("duplicates"))
        assertNull(
            "append duplication is not shown as a successful recommendation apply",
            find(duplicatePanel, JLabel::class.java) { it.text?.contains("Applied:") == true },
        )
        renderAndCheck(duplicatePanel, "language-settings-append-duplicate.png")
    }
}
