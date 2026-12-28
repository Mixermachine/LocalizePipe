package de.aarondietz.localizepipe.e2e

import com.intellij.driver.client.Driver
import com.intellij.driver.sdk.getToolWindow
import com.intellij.driver.sdk.openToolWindow
import com.intellij.driver.sdk.ui.components.elements.table
import com.intellij.driver.sdk.ui.ui
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import kotlin.time.Duration.Companion.seconds

/**
 * Mock-only tool-window action, cancellation, failure, and recovery coverage.
 */
class ToolWindowActionsFailureAndCancelMockE2ETest : BaseUiTest() {
    @Test
    fun toolWindowActionsCancellationFailureRecoveryAndOfflineModelGap() {
        val projectDir = copyFixture()
        UiTestFixtures.seedConfiguredProject(projectDir)
        val valuesFile = UiTestFixtures.valuesFile(projectDir)
        val valuesDe = UiTestFixtures.valuesDeFile(projectDir)

        withOllamaProfile { profile ->
            val server = profile.mockServer!!
            runWithIde("ToolWindowActionsFailureCancelMockE2E", projectDir) { driver, frame ->
                val ui = driver.ui
                dismissAutoOnboarding(driver)
                waitForIdeReady(frame)
                driver.openToolWindow("LocalizePipe")
                waitForCondition("LocalizePipe tool window is visible", 30.seconds) {
                    driver.getToolWindow("LocalizePipe").isVisible()
                }
                waitForCondition("initial scan shows four missing rows", 90.seconds) {
                    runCatching {
                        ideTexts(driver).any { it.contains("Strings: 4 | Locale rows: 4") } &&
                            ui.table().rowCount() == 4
                    }.getOrDefault(false)
                }

                // Toolbar actions: Rescan, Scope toggle, Locale readiness, Languages dialog.
                val baselinePaths = server.paths().size
                ui.performActionButton("LocalizePipe.Toolbar.Rescan", 60.seconds)
                waitForCondition("Rescan leaves four missing rows", 60.seconds) {
                    runCatching {
                        ideTexts(driver).any { it.contains("Strings: 4 | Locale rows: 4") } &&
                            ideTexts(driver).any { it.contains("Status: Idle") }
                    }.getOrDefault(false)
                }
                waitForCondition("Scope action starts as Project", 30.seconds) {
                    runCatching {
                        ui.x { byAccessibleName("LocalizePipe.Toolbar.Scope") }
                            .getAllTexts().any { it.text == "Project" }
                    }.getOrDefault(false)
                }
                val initialScopeTexts = ui.x { byAccessibleName("LocalizePipe.Toolbar.Scope") }
                    .getAllTexts().map { it.text }
                assertTrue(initialScopeTexts.any { it == "Project" }, "Scope must start as Project: $initialScopeTexts")
                fun waitForScope(label: String, description: String) {
                    var nudges = 0
                    waitForCondition(description, 60.seconds) {
                        runCatching {
                            if (nudges % 4 == 0) {
                                activateWindow(activeProjectName, force = true)
                            }
                            if (nudges < 20) {
                                ui.nudgeActionToolbar("LocalizePipe.Toolbar.Scope", nudges)
                            }
                            nudges += 1
                            val texts = ideTexts(driver)
                            ui.x { byAccessibleName("LocalizePipe.Toolbar.Scope") }
                                .getAllTexts().any { it.text == label } &&
                                texts.any { it.contains("Strings: 4 | Locale rows: 4") } &&
                                texts.any { it.contains("Status: Idle") }
                        }.getOrDefault(false)
                    }
                }
                ui.performActionButton("LocalizePipe.Toolbar.Scope", 60.seconds)
                waitForScope("Module", "Scope toggles to Module")
                ui.performActionButton("LocalizePipe.Toolbar.Scope", 60.seconds)
                waitForScope("Project", "Scope toggles back to Project and scan settles")
                assertTrue(server.paths().size >= baselinePaths, "Rescan action must not corrupt server traffic")
                ui.performActionButton("LocalizePipe.Toolbar.LocaleReadiness", 60.seconds)
                waitForCondition("Locale readiness action completes without busy state", 30.seconds) {
                    runCatching {
                        val texts = ideTexts(driver)
                        texts.any { it.contains("Status: Idle") } && !texts.any { it.contains("Status: Translating") }
                    }.getOrDefault(false)
                }

                ui.performActionButton("LocalizePipe.Toolbar.Languages", 60.seconds)
                ui.waitForDialog("Language Settings", 30.seconds)
                waitForCondition("Language Settings dialog content is visible", 30.seconds) {
                    val texts = dialogTexts(driver, "Language Settings")
                    texts.any { it.contains("Manage target languages") } &&
                        texts.any { it.contains("Add Language") }
                }
                clickDialogVisibleText(driver, "Language Settings", "Cancel")
                waitForCondition("Language Settings closes via Cancel", 30.seconds) {
                    !ui.isDialogOpen("Language Settings")
                }

                // Row selection: Translate Selected translates only the selected key and details
                // panel opens.
                val keyColumn = 1
                val welcomePosition = ui.table().findRowColumn { it == "welcome_message" }
                assertTrue(welcomePosition.first >= 0, "welcome_message row must exist")
                ui.table().clickCell(welcomePosition.first, keyColumn)
                waitForCondition("Translate Selected enables for the selected row", 30.seconds) {
                    runCatching {
                        val action = ui.x { byAccessibleName("LocalizePipe.Toolbar.TranslateSelected") }
                        action.present() && action.isEnabled()
                    }.getOrDefault(false)
                }
                waitForCondition("Selected key details panel reflects selection", 30.seconds) {
                    ideTexts(driver).any { it.contains("Selected Key Details") || it.contains("welcome_message") }
                }
                val whyButton = ui.x { byVisibleText("Why?") }
                waitForCondition("Language evidence Why? action is available for the selected key", 30.seconds) {
                    runCatching { whyButton.present() && whyButton.isEnabled() }.getOrDefault(false)
                }
                whyButton.click()
                val evidenceTitle = "Language Evidence \u2014 de"
                ui.waitForDialog(evidenceTitle, 30.seconds)
                assertTrue(ui.isDialogOpen(evidenceTitle), "Language Evidence dialog must stay open after Why?")
                clickDialogVisibleText(driver, evidenceTitle, "OK")
                waitForCondition("Language evidence dialog closes via OK", 30.seconds) {
                    !ui.isDialogOpen(evidenceTitle)
                }
                screenshot(driver, "toolwindow-selected")
                ui.performActionButton("LocalizePipe.Toolbar.TranslateSelected", 60.seconds)
                waitForCondition("Translate Selected writes only welcome_message", 90.seconds) {
                    val text = runCatching { Files.readString(valuesDe, StandardCharsets.UTF_8) }.getOrDefault("")
                    text.contains("Willkommen")
                }
                waitForCondition("remaining three rows are still missing", 60.seconds) {
                    runCatching {
                        ideTexts(driver).any { it.contains("Strings: 3 | Locale rows: 3") }
                    }.getOrDefault(false)
                }
                val afterSelected = Files.readString(valuesDe, StandardCharsets.UTF_8)
                assertFalse(afterSelected.contains("Speichern"), "Unselected Save row must not be translated")
                assertFalse(afterSelected.contains("Abbrechen"), "Unselected Cancel row must not be translated")
                assertFalse(afterSelected.contains("Einstellungen"), "Unselected Settings row must not be translated")

                // KeyTranslationsDialog via row double-click. Select the row first, let the
                // details panel and table geometry settle, and retry the physical double-click
                // if Linux event delivery reports a transient target mismatch.
                val savePosition = ui.table().findRowColumn { it == "action_save" }
                assertTrue(savePosition.first >= 0, "action_save row must exist")
                val keyDialogAnchor = "Base text: Save"
                var doubleClickOpened = false
                for (attempt in 0 until 3) {
                    ui.table().clickCell(savePosition.first, savePosition.second)
                    waitForCondition("action_save row selection settles before double-click", 30.seconds) {
                        runCatching {
                            ideTexts(driver).any { it.contains("Key: action_save") }
                        }.getOrDefault(false)
                    }
                    var previousBounds: java.awt.Rectangle? = null
                    var stableChecks = 0
                    waitForCondition("translation table layout settles before double-click", 10.seconds) {
                        val bounds = runCatching {
                            ui.table().withComponent { component -> component.getBounds() }
                        }.getOrNull()
                        if (bounds != null && bounds == previousBounds) {
                            stableChecks += 1
                        } else {
                            stableChecks = 0
                            previousBounds = bounds
                        }
                        stableChecks >= 2
                    }
                    ui.table().doubleClickCell(savePosition.first, savePosition.second)
                    val deadline = System.nanoTime() + 6_000_000_000L
                    while (System.nanoTime() < deadline) {
                        if (runCatching { ui.x { byVisibleText(keyDialogAnchor) }.present() }.getOrDefault(false)) {
                            doubleClickOpened = true
                            break
                        }
                        Thread.sleep(250)
                    }
                    if (doubleClickOpened) break
                    if (attempt < 2) {
                        System.err.println("[e2e] double-click on action_save row did not open dialog; retrying")
                    }
                }
                waitForCondition("KeyTranslationsDialog shows key contents", 30.seconds) {
                    doubleClickOpened || runCatching {
                        ui.x { byVisibleText(keyDialogAnchor) }.present()
                    }.getOrDefault(false)
                }
                clickButtonNearVisibleText(driver, keyDialogAnchor, "Close")
                waitForCondition("KeyTranslationsDialog closes", 30.seconds) {
                    !ui.x { byVisibleText(keyDialogAnchor) }.present()
                }

                // Delete translation dialog: Cancel leaves data, then confirm Delete removes it.
                ui.performActionButton("LocalizePipe.Toolbar.DeleteTranslation", 60.seconds)
                ui.waitForDialog("Delete Translation", 30.seconds)
                waitForCondition("Delete dialog shows target list and details", 30.seconds) {
                    val texts = dialogTexts(driver, "Delete Translation")
                    texts.any { it.contains("Select a key to delete") } &&
                        texts.any { it.contains("Path:") || it.contains("Locale") }
                }
                clickDialogVisibleText(driver, "Delete Translation", "Cancel")
                waitForCondition("Delete cancel keeps existing translation", 30.seconds) {
                    !ui.isDialogOpen("Delete Translation") &&
                        Files.readString(valuesDe, StandardCharsets.UTF_8).contains("Lokalisierung")
                }
                ui.performActionButton("LocalizePipe.Toolbar.DeleteTranslation", 60.seconds)
                ui.waitForDialog("Delete Translation", 30.seconds)
                clickDialogVisibleText(driver, "Delete Translation", "Delete")
                waitForCondition("Delete removes app_name translation", 30.seconds) {
                    !ui.isDialogOpen("Delete Translation") &&
                        !Files.readString(valuesDe, StandardCharsets.UTF_8).contains("Lokalisierung")
                }
                waitForCondition("rescan lists app_name among four missing rows", 90.seconds) {
                    runCatching {
                        ideTexts(driver).any { it.contains("Strings: 4 | Locale rows: 4") } &&
                            ui.table().content().values.any { it[1] == "app_name" && it[0] == "Missing" }
                    }.getOrDefault(false)
                }

                // Cancellation: start translation, click Cancel while busy; no new writes occur.
                // The mock stream is deliberately slow here so the Cancel click necessarily lands
                // while the first row is still streaming (the 1.5 s default could let row 1 apply
                // before a loaded CI runner delivers the click).
                val beforeCancel = Files.readString(valuesDe, StandardCharsets.UTF_8)
                val defaultGenerateDelayMs = server.generateDelayMs
                server.generateDelayMs = 6_000L
                try {
                    ui.performActionButton("LocalizePipe.Toolbar.TranslateOrCancel", 60.seconds)
                    waitForCondition("translation enters busy state before cancel", 15.seconds) {
                        runCatching {
                            val action = ui.x { byAccessibleName("LocalizePipe.Toolbar.TranslateOrCancel") }
                            val actionShowsCancel = action.getAllTexts().any { it.text.contains("Cancel") }
                            val texts = ideTexts(driver)
                            val busyStatus = texts.any { line ->
                                line.trimStart().startsWith("Status:") &&
                                    (line.contains("Translating") || line.contains("/"))
                            }
                            actionShowsCancel && busyStatus
                        }.getOrDefault(false)
                    }
                    ui.x { byAccessibleName("LocalizePipe.Toolbar.TranslateOrCancel") }.click()
                    waitForCondition("cancel returns window to idle with cancelled translation", 60.seconds) {
                        runCatching {
                            val texts = ideTexts(driver)
                            val stillBusy = texts.any { it.contains("Status: Translating") }
                            !stillBusy &&
                                texts.any { it.contains("Status: Idle") && it.contains("Errors: 0") } &&
                                Files.readString(valuesDe, StandardCharsets.UTF_8) == beforeCancel
                        }.getOrDefault(false)
                    }
                    assertTrue(
                        Files.readString(valuesDe, StandardCharsets.UTF_8) == beforeCancel,
                        "Cancelled translation must not write partial translations",
                    )
                } finally {
                    server.generateDelayMs = defaultGenerateDelayMs
                }
                // Cancellation and Rescan interact cleanly: an explicit rescan after cancel
                // returns to a non-busy four-row missing state with no stray writes.
                ui.performActionButton("LocalizePipe.Toolbar.Rescan", 60.seconds)
                waitForCondition("rescan after cancel settles to idle four missing rows", 60.seconds) {
                    runCatching {
                        val texts = ideTexts(driver)
                        texts.any { it.contains("Strings: 4 | Locale rows: 4") } &&
                            texts.any { it.contains("Status: Idle") && it.contains("Errors: 0") } &&
                            Files.readString(valuesDe, StandardCharsets.UTF_8) == beforeCancel
                    }.getOrDefault(false)
                }

                // Generation failure: one failing row leaves an Error row and writes the others.
                server.failingGenerateBaseTexts += "LocalizePipe Sample"
                ui.performActionButton("LocalizePipe.Toolbar.TranslateOrCancel", 60.seconds)
                waitForCondition("translation completes with one row error", 90.seconds) {
                    runCatching {
                        val texts = ideTexts(driver)
                        texts.any { it.contains("Errors: 1") } && !texts.any { it.contains("Status: Translating") }
                    }.getOrDefault(false)
                }
                screenshot(driver, "toolwindow-failure")
                val afterFailure = Files.readString(valuesDe, StandardCharsets.UTF_8)
                assertFalse(afterFailure.contains("Lokalisierung"), "Failed row must not be written")
                assertTrue(afterFailure.contains("Speichern") || afterFailure.contains("Abbrechen"))
                val failedRow = ui.table().content().values.firstOrNull { it[1] == "app_name" }
                assertTrue(failedRow != null && failedRow[0] == "Error", "app_name row must show Error: $failedRow")
                // The automatic post-translation scheduleRescan(100) must not erase the Error
                // presentation while the failed key is still Missing on disk.
                Thread.sleep(1_500)
                val failedRowAfterScheduledRescan =
                    ui.table().content().values.firstOrNull { it[1] == "app_name" }
                assertTrue(
                    failedRowAfterScheduledRescan != null && failedRowAfterScheduledRescan[0] == "Error",
                    "app_name Error row must survive the scheduled post-translation rescan: $failedRowAfterScheduledRescan",
                )

                // Recovery retry writes the failed row and settles to zero rows.
                server.failingGenerateBaseTexts.clear()
                ui.performActionButton("LocalizePipe.Toolbar.TranslateOrCancel", 60.seconds)
                waitForCondition("retry completes the failed app_name row", 90.seconds) {
                    val text = runCatching { Files.readString(valuesDe, StandardCharsets.UTF_8) }.getOrDefault("")
                    text.contains("name=\"app_name\"") && text.contains("Meine App")
                }
                waitForCondition("all rows settle after recoverable failure", 90.seconds) {
                    runCatching {
                        ideTexts(driver).any { it.contains("Strings: 0 | Locale rows: 0") } &&
                            ideTexts(driver).any { it.contains("Status: Idle") }
                    }.getOrDefault(false)
                }

                // Missing model/offline backend blocks a new row with an explanatory message, then
                // recovers when tags return.
                Files.writeString(
                    valuesFile,
                    Files.readString(valuesFile, StandardCharsets.UTF_8).replace(
                        "</resources>",
                        "    <string name=\"extra_key\">Extra</string>\n</resources>",
                    ),
                    StandardCharsets.UTF_8,
                )
                ui.performActionButton("LocalizePipe.Toolbar.Rescan", 60.seconds)
                waitForCondition("external edit is picked up by Rescan", 90.seconds) {
                    runCatching {
                        ideTexts(driver).any { it.contains("Strings: 1 | Locale rows: 1") } &&
                            ui.table().content().values.any { it[1] == "extra_key" }
                    }.getOrDefault(false)
                }
                // The fixture write queued the controller's 700 ms debounced VFS rescan. Let that
                // follow-up scan finish before checking the blocked-run message, otherwise it can
                // overwrite the transient message right after the blocked task reports it.
                Thread.sleep(1_200)
                waitForCondition("pending VFS rescan settles after external edit", 30.seconds) {
                    runCatching {
                        val texts = ideTexts(driver)
                        texts.any { it.contains("Strings: 1 | Locale rows: 1") } &&
                            texts.any { it.contains("Status: Idle") } &&
                            texts.none { it.contains("Status: Scanning") } &&
                            ui.table().content().values.any { it[1] == "extra_key" }
                    }.getOrDefault(false)
                }
                server.tags.clear()
                ui.performActionButton("LocalizePipe.Toolbar.TranslateOrCancel", 60.seconds)
                waitForCondition("missing models block translation with explanatory message", 60.seconds) {
                    runCatching {
                        val texts = ideTexts(driver)
                        val statusLine = texts.firstOrNull { it.trimStart().startsWith("Status:") }.orEmpty()
                        statusLine.contains("Idle") && !statusLine.contains("Translating") && texts.any {
                            it.contains("not installed", ignoreCase = true) ||
                                it.contains("No installed", ignoreCase = true) ||
                                it.contains("No model", ignoreCase = true)
                        }
                    }.getOrDefault(false)
                }
                assertFalse(
                    Files.readString(valuesDe, StandardCharsets.UTF_8).contains("extra_key"),
                    "Blocked run must not write a translation for extra_key",
                )
                server.installTag("translategemma:12b")
                server.installTag("index-translate:9b")
                ui.performActionButton("LocalizePipe.Toolbar.TranslateOrCancel", 60.seconds)
                waitForCondition("restored models translate extra_key", 90.seconds) {
                    val text = runCatching { Files.readString(valuesDe, StandardCharsets.UTF_8) }.getOrDefault("")
                    text.contains("name=\"extra_key\"") && text.contains("Übersetzung")
                }
                waitForCondition("final scan settles to zero rows", 90.seconds) {
                    runCatching {
                        ideTexts(driver).any { it.contains("Strings: 0 | Locale rows: 0") }
                    }.getOrDefault(false)
                }
            }
        }
    }
}
