package de.aarondietz.localizepipe.e2e

import com.intellij.driver.sdk.getToolWindow
import com.intellij.driver.sdk.openToolWindow
import com.intellij.driver.sdk.ui.components.elements.accessibleComboBox
import com.intellij.driver.sdk.ui.components.elements.JScrollBarUi
import com.intellij.driver.sdk.ui.ui
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.time.Duration.Companion.seconds

class SettingsTestTranslationAndReopenSetupE2ETest : BaseUiTest() {
    @Test
    fun settingsTestTranslationAndReopenSetupSkipFlow() {
        val projectDir = copyFixture()
        withOllamaProfile { profile ->
            runWithIde("SettingsTestTranslationAndReopenSetupE2E", projectDir) { driver, frame ->
                val ui = driver.ui
                dismissAutoOnboarding(driver)
                waitForIdeReady(frame)

                driver.openToolWindow("LocalizePipe")
                waitForCondition("LocalizePipe tool window is visible", 30.seconds) {
                    driver.getToolWindow("LocalizePipe").isVisible()
                }

                // Open Settings from the unique toolbar action.
                activateWindow(activeProjectName, force = true)
                ui.performActionButton("LocalizePipe.Toolbar.Settings", 60.seconds)
                waitForCondition("Settings configurable controls appear", 60.seconds) {
                    runCatching { ui.x { byAccessibleName("LocalizePipe.Settings.TestTranslation") }.present() }
                        .getOrDefault(false)
                }

                activateWindow("Settings", force = true)
                val targetCombo = ui.accessibleComboBox {
                    byAccessibleName("LocalizePipe.Settings.TestTargetLocale")
                }
                targetCombo.selectItem("de (German)")
                assertEquals("de (German)", targetCombo.getSelectedItem())

                val sourceField = ui.textFieldByAccessible("LocalizePipe.Settings.TestSourceText")
                sourceField.setFocus()
                sourceField.text = "Settings"

                val testButton = ui.waitForEnabledAccessible("LocalizePipe.Settings.TestTranslation")
                testButton.setFocus()
                testButton.click()
                if (profile.mode == E2eOllamaMode.MOCK) {
                    waitForCondition("Settings Test shows busy status and disables Test while in flight", 10.seconds) {
                        runCatching {
                            val status = ui.x { byAccessibleName("LocalizePipe.Settings.TestStatus") }
                            val button = ui.x { byAccessibleName("LocalizePipe.Settings.TestTranslation") }
                            status.getAllTexts().any { it.text.contains("Testing translation in background") } &&
                                button.present() && !button.isEnabled()
                        }.getOrDefault(false)
                    }
                }

                profile.waitForSettingsTestSucceeded(driver)
                screenshot(driver, "settings-test-success")

                // Expand Advanced, scroll the configurable's root scroll pane, and assert the
                // exact labels/values required by the scenario.
                val advanced = ui.waitForEnabledAccessible("LocalizePipe.Settings.Advanced")
                advanced.setFocus()
                advanced.click()
                val scrollBar = ui.x(JScrollBarUi::class.java) {
                    byAccessibleName("LocalizePipe.Settings.ScrollBar")
                }
                waitForCondition("Advanced scroll bar present", 30.seconds) {
                    runCatching { scrollBar.present() }.getOrDefault(false)
                }
                // Scroll the bar directly in the IDE instead of AssertJ's mouse simulator: the
                // simulator calls getLocationOnScreen, which throws IllegalComponentStateException
                // if the newly-shown Advanced panel has not finished laying out the bar yet.
                waitForCondition("Advanced scroll bar is showing", 30.seconds) {
                    runCatching {
                        scrollBar.withComponent { component -> component.isShowing() }
                    }.getOrDefault(false)
                }
                scrollBar.withComponent { component ->
                    if (component is javax.swing.JScrollBar) {
                        component.value = component.maximum
                    }
                }
                val advancedLabels = listOf(
                    "Ollama base URL",
                    "Keep model loaded after translation",
                    "Keep loaded for (minutes)",
                    "Keep translated XML in source order",
                    "Sync all translation files now",
                    "Enable commit translation pre-flight",
                )
                waitForCondition("Advanced controls become available", 30.seconds) {
                    runCatching {
                        advancedLabels.all { label ->
                            ui.x { byVisibleText(label) }.present()
                        }
                    }.getOrDefault(false)
                }
                val baseUrl = ui.textFieldByAccessible("LocalizePipe.Settings.OllamaBaseUrl")
                assertEquals("http://127.0.0.1:11434", baseUrl.text.trim())
                advancedLabels.forEach { label ->
                    assertTrue(
                        ui.x { byVisibleText(label) }.present(),
                        "Missing Advanced label '$label'",
                    )
                }

                // Close Settings via the dialog's Cancel button (no save assertion needed here).
                // Scope byVisibleText("Cancel") to the Settings dialog: the tool-window table
                // behind it also contains a base-text cell "Cancel".
                activateWindow("Settings", force = true)
                clickSettingsCancel(driver, timeout = 30.seconds)
                waitForCondition("Settings dialog closed", 30.seconds) {
                    !ui.x { byAccessibleName("LocalizePipe.Settings.TestTranslation") }.present()
                }

                // Reopen setup through the tool window's Finish setup action. The registered
                // LocalizePipe.FinishSetup action runs the same openOnboardingWizard(startPage)
                // entry, but Driver.invokeAction blocks its single RMI connection while the
                // modal wizard is open; a physical click on the unique accessible toolbar
                // button triggers the identical entry without blocking the test driver.
                ui.performActionButton("LocalizePipe.Toolbar.FinishSetup", 60.seconds)
                val uiNow = driver.ui
                uiNow.waitForDialog("LocalizePipe setup", 60.seconds)
                waitForDialogText(driver, "LocalizePipe setup", "Welcome to LocalizePipe.", 60.seconds)
                screenshot(driver, "reopened-wizard")

                // Not now -> confirmation: Continue setup keeps the wizard open.
                uiNow.clickEnabledAccessible("LocalizePipe.Onboarding.NotNow")
                uiNow.waitForDialog("Skip setup?", 30.seconds)
                clickDialogVisibleText(driver, "Skip setup?", "Continue setup")
                waitForCondition("Skip setup? closes after Continue setup", 30.seconds) {
                    !uiNow.isDialogOpen("Skip setup?") && uiNow.isDialogOpen("LocalizePipe setup")
                }

                // Not now -> Skip setup closes the wizard and leaves the tool window present.
                uiNow.clickEnabledAccessible("LocalizePipe.Onboarding.NotNow")
                uiNow.waitForDialog("Skip setup?", 30.seconds)
                clickDialogVisibleText(driver, "Skip setup?", "Skip setup")
                waitForCondition("wizard and confirmation closed after Skip setup", 30.seconds) {
                    !uiNow.isDialogOpen("LocalizePipe setup") && !uiNow.isDialogOpen("Skip setup?")
                }
                assertTrue(driver.getToolWindow("LocalizePipe").isVisible(), "Tool window must remain open after skipping setup")
            }

            profile.assertSettingsTraffic()
        }
    }
}
