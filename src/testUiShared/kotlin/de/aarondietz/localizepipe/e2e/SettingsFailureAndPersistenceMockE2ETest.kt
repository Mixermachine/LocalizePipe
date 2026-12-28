package de.aarondietz.localizepipe.e2e

import com.intellij.driver.client.Driver
import com.intellij.driver.sdk.getToolWindow
import com.intellij.driver.sdk.openToolWindow
import com.intellij.driver.sdk.ui.Finder
import com.intellij.driver.sdk.ui.components.elements.accessibleComboBox
import com.intellij.driver.sdk.ui.components.elements.checkBox
import com.intellij.driver.sdk.ui.ui
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.awt.event.KeyEvent
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import kotlin.time.Duration.Companion.seconds

/**
 * Mock-only Settings failures, persistence/apply/cancel semantics, shipped-feature effects
 * (keep-alive and source-order sync), and model Download/Remove interactions.
 */
class SettingsFailureAndPersistenceMockE2ETest : BaseUiTest() {
    @Test
    fun settingsFailureStatesPersistenceEffectsAndModelActions() {
        val projectDir = copyFixture()
        UiTestFixtures.seedConfiguredProject(projectDir)
        val valuesDe = UiTestFixtures.valuesDeFile(projectDir)

        withOllamaProfile { profile ->
            val server = profile.mockServer!!
            runWithIde("SettingsFailureAndPersistenceMockE2E", projectDir) { driver, frame ->
                val ui = driver.ui
                dismissAutoOnboarding(driver)
                waitForIdeReady(frame)
                driver.openToolWindow("LocalizePipe")
                waitForCondition("LocalizePipe tool window is visible", 30.seconds) {
                    driver.getToolWindow("LocalizePipe").isVisible()
                }
                waitForCondition("initial scan shows four missing rows", 90.seconds) {
                    runCatching {
                        ideTexts(driver).any { it.contains("Strings: 4 | Locale rows: 4") }
                    }.getOrDefault(false)
                }

                openSettings(driver)

                // Select target/source used by Test translation.
                activateWindow("Settings", force = true)
                val targetCombo = ui.accessibleComboBox {
                    byAccessibleName("LocalizePipe.Settings.TestTargetLocale")
                }
                targetCombo.selectItem("de (German)")
                val sourceField = ui.textFieldByAccessible("LocalizePipe.Settings.TestSourceText")
                sourceField.setFocus()
                sourceField.text = "Settings"

                // Failure 1: model/generation error.
                server.failingGenerateBaseTexts += "Settings"
                clickSettingsTest(driver)
                waitForCondition("failed generation reports Test failed and leaves result blank", 30.seconds) {
                    val status = testStatus(driver)
                    val result = testResult(driver)
                    status.startsWith("Test failed:") && result.isBlank() && testButtonEnabled(driver)
                }
                server.failingGenerateBaseTexts.clear()

                // Failure 2: empty output is rejected, not shown as success.
                server.emptyGenerateBaseTexts += "Settings"
                clickSettingsTest(driver)
                waitForCondition("empty output is reported as failure", 30.seconds) {
                    val status = testStatus(driver)
                    val result = testResult(driver)
                    (status.startsWith("Test failed:") || status.contains("no translation text")) &&
                        result.isBlank() && testButtonEnabled(driver)
                }
                server.emptyGenerateBaseTexts.clear()

                // Failure 3: missing models.
                server.tags.clear()
                clickSettingsTest(driver)
                waitForCondition("missing model reports Test failed/cannot run", 30.seconds) {
                    val status = testStatus(driver)
                    (status.startsWith("Test failed:") || status.contains("cannot run here")) &&
                        testResult(driver).isBlank() && testButtonEnabled(driver)
                }
                server.installTag("translategemma:12b")
                server.installTag("index-translate:9b")

                // Failure 4: unreachable daemon, then recovery.
                server.close()
                clickSettingsTest(driver)
                waitForCondition("unreachable Ollama reports failure", 30.seconds) {
                    val status = testStatus(driver)
                    (status.startsWith("Test failed:") || status.contains("cannot run here")) &&
                        testResult(driver).isBlank() && testButtonEnabled(driver)
                }
                runCatching { server.start() }.recoverCatching {
                    Thread.sleep(300)
                    server.start()
                }.getOrThrow()
                clickSettingsTest(driver)
                waitForCondition("recovered daemon test succeeds", 30.seconds) {
                    testStatus(driver) == "Test succeeded" && testResult(driver).contains("Einstellungen")
                }

                // Advanced persistence: keep-alive enabled for 7 minutes + source-order + preflight.
                expandAdvanced(ui)
                setCheckBox(driver, "LocalizePipe.Settings.KeepModelLoaded", true)
                setSpinner(driver, "LocalizePipe.Settings.KeepLoadedMinutes", "7")
                setCheckBox(driver, "LocalizePipe.Settings.SourceOrderSync", true)
                setCheckBox(driver, "LocalizePipe.Settings.CommitPreflight", true)
                screenshot(driver, "settings-saved")
                clickSettingsButton(driver, "OK", expectClose = true)
                waitForCondition("Settings closes after OK", 30.seconds) {
                    !ui.x { byAccessibleName("LocalizePipe.Settings.TestTranslation") }.present()
                }

                // Tool-window translation must carry numeric keep_alive and skip explicit unloads.
                waitForCondition("tool window scan ready", 60.seconds) {
                    driver.getToolWindow("LocalizePipe").isVisible()
                }
                // Earlier pre-feature Settings Test attempts already produced model traffic; scope
                // the keep-alive assertions to requests caused by the post-settings translation.
                val translationRequestsBefore = server.translationRequests().size
                val unloadRequestsBefore = server.unloadRequests().size
                ui.performActionButton("LocalizePipe.Toolbar.TranslateOrCancel", 60.seconds)
                waitForCondition("translated file written with source-order setting enabled", 120.seconds) {
                    val text = runCatching { Files.readString(valuesDe, StandardCharsets.UTF_8) }.getOrDefault("")
                    text.contains("Willkommen") && text.contains("Speichern") &&
                        text.contains("Abbrechen") && text.contains("Einstellungen")
                }
                waitForCondition("mock recorded keep_alive=420 on post-settings translation requests", 30.seconds) {
                    server.translationRequests().drop(translationRequestsBefore)
                        .any { it.body.contains("\"keep_alive\":420") }
                }
                val newUnloads = server.unloadRequests().drop(unloadRequestsBefore)
                assertTrue(
                    newUnloads.isEmpty(),
                    "Keep-alive mode must suppress explicit keep_alive:0 unload requests during translation: $newUnloads",
                )
                waitForCondition("post-translation rescan settled", 90.seconds) {
                    runCatching {
                        ideTexts(driver).any { it.contains("Strings: 0 | Locale rows: 0") }
                    }.getOrDefault(false)
                }

                // Rewrite values-de out of source order with non-string XML; then use the Settings
                // source-order sync button and assert string order + non-string preservation.
                val outOfOrder = """
                    <?xml version="1.0" encoding="utf-8"?>
                    <resources>
                        <!-- keep this comment -->
                        <plurals name="songs">
                            <item quantity="one">Lied</item>
                            <item quantity="other">Lieder</item>
                        </plurals>
                        <string name="dialog_title">Einstellungen</string>
                        <string name="welcome_message">Willkommen</string>
                        <string-array name="colors">
                            <item>Rot</item>
                        </string-array>
                        <string name="action_cancel">Abbrechen</string>
                        <string name="app_name">Lokalisierung</string>
                        <string name="action_save">Speichern</string>
                    </resources>
                """.trimIndent() + "\n"
                Files.writeString(valuesDe, outOfOrder, StandardCharsets.UTF_8)

                openSettings(driver)
                activateWindow("Settings", force = true)
                expandAdvanced(ui)
                ensureSettingsControlVisible(driver, "LocalizePipe.Settings.SyncTranslationOrder")
                waitForCondition("Sync all translation files now button is enabled", 30.seconds) {
                    runCatching {
                        val sync = ui.x { byAccessibleName("LocalizePipe.Settings.SyncTranslationOrder") }
                        sync.present() && sync.isEnabled()
                    }.getOrDefault(false)
                }
                ui.x { byAccessibleName("LocalizePipe.Settings.SyncTranslationOrder") }.click()
                waitForDialogText(driver, "LocalizePipe", "translation files", 60.seconds)
                val syncSummary = dialogTexts(driver, "LocalizePipe").joinToString(" ")
                assertTrue(
                    syncSummary.contains("Updated ") && syncSummary.contains("0 errors"),
                    "Sync summary must report an updated file without errors: $syncSummary",
                )
                clickDialogVisibleText(driver, "LocalizePipe", "OK")
                waitForCondition("Sync summary dialog closes", 30.seconds) {
                    !ui.isDialogOpen("LocalizePipe")
                }
                activateWindow("Settings", force = true)
                waitForCondition("Sync restores base source order and preserves non-string XML", 30.seconds) {
                    runCatching {
                        val text = Files.readString(valuesDe, StandardCharsets.UTF_8)
                        val order = listOf(
                            "app_name",
                            "welcome_message",
                            "action_save",
                            "action_cancel",
                            "dialog_title",
                        ).map { key -> text.indexOf("name=\"$key\"") }
                        order.all { it >= 0 } && order == order.sorted() &&
                            text.contains("<plurals name=\"songs\"") &&
                            text.contains("<string-array name=\"colors\"") &&
                            text.contains("<!-- keep this comment -->")
                    }.getOrDefault(false)
                }
                screenshot(driver, "source-order-synced")

                // Cancel discards edits: uncheck a persisted option, Cancel, reopen -> still checked.
                setCheckBox(driver, "LocalizePipe.Settings.SourceOrderSync", false)
                clickSettingsButton(driver, "Cancel", expectClose = false)
                waitForCondition("Settings closes after Cancel", 30.seconds) {
                    !ui.x { byAccessibleName("LocalizePipe.Settings.TestTranslation") }.present()
                }
                openSettings(driver)
                activateWindow("Settings", force = true)
                expandAdvanced(ui)
                ensureSettingsControlVisible(driver, "LocalizePipe.Settings.SourceOrderSync")
                waitForCondition("Cancel discarded SourceOrderSync edit", 30.seconds) {
                    runCatching {
                        ui.checkBox { byAccessibleName("LocalizePipe.Settings.SourceOrderSync") }.isSelected()
                    }.getOrDefault(false)
                }
                // Apply persists without closing; close then reopen to confirm.
                setCheckBox(driver, "LocalizePipe.Settings.CommitPreflight", false)
                clickSettingsButton(driver, "Apply", expectClose = false)
                clickSettingsButton(driver, "Cancel", expectClose = false)
                waitForCondition("Settings closes after Apply then Cancel", 30.seconds) {
                    !ui.x { byAccessibleName("LocalizePipe.Settings.TestTranslation") }.present()
                }
                openSettings(driver)
                activateWindow("Settings", force = true)
                expandAdvanced(ui)
                ensureSettingsControlVisible(driver, "LocalizePipe.Settings.CommitPreflight")
                waitForCondition("Apply persisted CommitPreflight off", 30.seconds) {
                    runCatching {
                        !ui.checkBox { byAccessibleName("LocalizePipe.Settings.CommitPreflight") }.isSelected()
                    }.getOrDefault(false)
                }
                setCheckBox(driver, "LocalizePipe.Settings.CommitPreflight", true)

                // Settings Models panel: Remove then Download using the stateful mock.
                ensureSettingsControlVisible(driver, "LocalizePipe.Models.Action.index-translate-9b")
                waitForCondition("transition model actions are available", 30.seconds) {
                    runCatching {
                        val remove = ui.x { byAccessibleName("LocalizePipe.Models.Action.index-translate-9b") }
                        remove.present() && remove.isEnabled()
                    }.getOrDefault(false)
                }
                ui.waitForEnabledAccessible("LocalizePipe.Models.Action.index-translate-9b").click()
                waitForCondition("Remove deletes index family tags via /api/delete", 30.seconds) {
                    server.deleteRequests().isNotEmpty() &&
                        server.tags.none { it.contains("index-translate", ignoreCase = true) || it.contains("Index-Translate", ignoreCase = true) } &&
                        runCatching {
                            val state = ui.x { byAccessibleName("LocalizePipe.Models.State.index-translate-9b") }
                                .getAllTexts().joinToString(" ") { it.text }
                            state.contains("not installed")
                        }.getOrDefault(false)
                }
                ui.waitForEnabledAccessible("LocalizePipe.Models.Action.index-translate-9b").click()
                waitForCondition("Download re-installs index family after progress", 30.seconds) {
                    val state = ui.x { byAccessibleName("LocalizePipe.Models.State.index-translate-9b") }
                        .getAllTexts().joinToString(" ") { it.text }
                    state.contains("installed") &&
                        ui.x { byAccessibleName("LocalizePipe.Models.Action.index-translate-9b") }.isEnabled()
                }
                assertTrue(
                    server.pullRequests().any { it.body.contains("hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M") },
                    "Settings Download must pull installReference",
                )
                clickSettingsButton(driver, "Cancel", expectClose = false)
                waitForCondition("Settings closes at end", 30.seconds) {
                    !ui.x { byAccessibleName("LocalizePipe.Settings.TestTranslation") }.present()
                }
            }
        }
    }

    private fun openSettings(driver: Driver) {
        activateWindow(activeProjectName, force = true)
        driver.ui.performActionButton("LocalizePipe.Toolbar.Settings", 60.seconds)
        waitForCondition("Settings controls appear", 60.seconds) {
            runCatching {
                driver.ui.x { byAccessibleName("LocalizePipe.Settings.TestTranslation") }.present()
            }.getOrDefault(false)
        }
    }

    private fun testStatus(driver: Driver): String =
        runCatching {
            driver.ui.x { byAccessibleName("LocalizePipe.Settings.TestStatus") }
                .getAllTexts().joinToString(" ") { it.text }.trim()
        }.getOrDefault("")

    private fun testResult(driver: Driver): String =
        runCatching {
            driver.ui.x { byAccessibleName("LocalizePipe.Settings.TestResult") }
                .getAllTexts().joinToString(" ") { it.text }.trim()
        }.getOrDefault("")

    private fun testButtonEnabled(driver: Driver): Boolean =
        runCatching {
            val button = driver.ui.x { byAccessibleName("LocalizePipe.Settings.TestTranslation") }
            button.present() && button.isEnabled()
        }.getOrDefault(false)

    private fun clickSettingsTest(driver: Driver) {
        waitForCondition("Settings Test button enabled", 30.seconds) { testButtonEnabled(driver) }
        driver.ui.x { byAccessibleName("LocalizePipe.Settings.TestTranslation") }.click()
    }

    /**
     * Expands the Advanced disclosure (a JCheckBox) and waits until its body is actually showing.
     * The Settings content lives in a scroll pane whose Swing scroll bar can be an overlay
     * (visible=false), so AssertJ scroll-bar operations are not used; wheel scrolling is used
     * instead once the body is expanded.
     */
    private fun expandAdvanced(ui: Finder) {
        waitForCondition("Advanced toggle is enabled", 30.seconds) {
            runCatching {
                ui.checkBox { byAccessibleName("LocalizePipe.Settings.Advanced") }.let {
                    it.present() && it.isEnabled()
                }
            }.getOrDefault(false)
        }
        repeat(8) { attempt ->
            val selected = runCatching {
                ui.checkBox { byAccessibleName("LocalizePipe.Settings.Advanced") }.isSelected()
            }.getOrDefault(false)
            if (selected) return@repeat
            val toggle = ui.checkBox { byAccessibleName("LocalizePipe.Settings.Advanced") }
            if (attempt < 3) {
                runCatching {
                    toggle.setFocus()
                    toggle.keyboard { space() }
                }
            } else {
                runCatching { toggle.click() }
            }
            Thread.sleep(250)
        }
        waitForCondition("Advanced disclosure is expanded", 30.seconds) {
            runCatching {
                ui.checkBox { byAccessibleName("LocalizePipe.Settings.Advanced") }.isSelected()
            }.getOrDefault(false)
        }
        waitForCondition("Advanced body controls are visible", 30.seconds) {
            runCatching {
                ui.checkBox { byAccessibleName("LocalizePipe.Settings.KeepModelLoaded") }
                    .withComponent { it.isShowing() }
            }.getOrDefault(false)
        }
    }

    private fun settingsWheelAnchor(driver: Driver): java.awt.Point {
        val screen = java.awt.GraphicsEnvironment.getLocalGraphicsEnvironment().maximumWindowBounds
        return java.awt.Point(screen.x + screen.width / 2, screen.y + screen.height / 2)
    }

    private fun wheelSettings(driver: Driver, amount: Int) {
        runCatching { driver.ui.robot.moveMouse(settingsWheelAnchor(driver)) }
        runCatching { driver.ui.robot.rotateMouseWheel(amount) }
        Thread.sleep(150)
    }

    /**
     * Scrolls the Settings scroll pane with the mouse wheel until the named control is inside
     * the visible dialog content band (above the footer button row).
     */
    private fun ensureSettingsControlVisible(driver: Driver, name: String) {
        val ui = driver.ui
        val screen = java.awt.GraphicsEnvironment.getLocalGraphicsEnvironment().maximumWindowBounds
        var wheelSign = 1
        var unchanged = 0
        repeat(25) {
            val target = ui.x { byAccessibleName(name) }
            if (target.present()) {
                val location = runCatching { target.getLocationOnScreen() }.getOrNull()
                val size = runCatching {
                    target.withComponent { c ->
                        val b = c.getBounds()
                        java.awt.Dimension(b.width, b.height)
                    }
                }.getOrNull()
                if (location != null && size != null) {
                    val top = screen.y + 50
                    val bottom = screen.y + screen.height - 150
                    if (location.y >= top && location.y + size.height <= bottom) return
                    val before = location.y.toDouble()
                    val scrollDown = (location.y + size.height) > bottom
                    wheelSettings(driver, (if (scrollDown) 1 else -1) * 4 * wheelSign)
                    val afterLoc = runCatching { target.getLocationOnScreen() }.getOrNull()
                    val after = afterLoc?.y?.toDouble()
                    if (after != null) {
                        if (after == before) {
                            unchanged += 1
                            if (unchanged >= 2) {
                                wheelSign = -wheelSign
                                unchanged = 0
                            }
                        } else {
                            unchanged = 0
                            val movedUp = after < before
                            // Scrolling down should move an off-screen control upward on screen.
                            if ((scrollDown && !movedUp) || (!scrollDown && movedUp)) {
                                wheelSign = -wheelSign
                            }
                        }
                    }
                } else {
                    wheelSettings(driver, 4 * wheelSign)
                }
            } else {
                wheelSettings(driver, 4 * wheelSign)
            }
            Thread.sleep(100)
        }
        assertTrue(false, "Settings control $name could not be scrolled into view")
    }

    private fun setCheckBox(driver: Driver, name: String, selected: Boolean) {
        repeat(4) {
            val box = driver.ui.checkBox { byAccessibleName(name) }
            val present = runCatching { box.present() }.getOrDefault(false)
            if (present && runCatching { box.isSelected() }.getOrDefault(false) == selected) return
            runCatching {
                box.setFocus()
                Thread.sleep(80)
                if (box.isFocusOwner()) box.keyboard { space() }
            }
            Thread.sleep(150)
            if (present && runCatching { box.isSelected() }.getOrDefault(false) == selected) return
        }
        ensureSettingsControlVisible(driver, name)
        val box = driver.ui.checkBox { byAccessibleName(name) }
        runCatching { box.click() }
        Thread.sleep(200)
        assertEquals(
            selected,
            runCatching { box.isSelected() }.getOrDefault(false),
            "Settings checkbox $name could not be set to $selected",
        )
    }

    private fun setSpinner(driver: Driver, name: String, value: String) {
        ensureSettingsControlVisible(driver, name)
        val spinner = driver.ui.x { byAccessibleName(name) }
        spinner.click()
        Thread.sleep(100)
        spinner.keyboard {
            hotKey(KeyEvent.VK_CONTROL, KeyEvent.VK_A)
            typeText(value, 25)
            tab()
        }
        Thread.sleep(200)
    }
}
