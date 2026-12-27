package de.aarondietz.localizepipe.e2e

import com.intellij.driver.sdk.getToolWindow
import com.intellij.driver.sdk.openToolWindow
import com.intellij.driver.sdk.ui.components.elements.table
import com.intellij.driver.sdk.ui.ui
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import kotlin.time.Duration.Companion.seconds

class ToolWindowTranslateE2ETest : BaseUiTest() {
    @Test
    fun scanTranslateAndWriteTranslationsFromToolWindow() {
        val projectDir = copyFixture()
        UiTestFixtures.seedConfiguredProject(projectDir)
        val initialSource = Files.readAllBytes(UiTestFixtures.valuesFile(projectDir))
        val initialDeSnapshot = Files.readString(UiTestFixtures.valuesDeFile(projectDir), StandardCharsets.UTF_8)
        assertTrue(initialDeSnapshot.contains("Lokalisierung"), "Fixture sentinel must be present before launch")

        withOllamaProfile { profile ->
            runWithIde("ToolWindowTranslateE2E", projectDir) { driver, frame ->
                val ui = driver.ui
                dismissAutoOnboarding(driver)
                waitForIdeReady(frame)

                driver.openToolWindow("LocalizePipe")
                waitForCondition("LocalizePipe tool window is visible", 30.seconds) {
                    driver.getToolWindow("LocalizePipe").isVisible()
                }

                // Initial real scan of the seeded project.
                waitForCondition("initial scan shows four missing de rows", 90.seconds) {
                    runCatching {
                        val texts = ideTexts(driver)
                        val summary = texts.any { it.contains("Strings: 4 | Locale rows: 4") }
                        val locales = texts.any { it.contains("Detected locales:") && it.contains("de (German)") }
                        summary && locales && ui.table().rowCount() == 4
                    }.getOrDefault(false)
                }
                val initialRows = ui.table().content().values.associateBy { row -> row[1].orEmpty() }
                val welcomeRow = initialRows["welcome_message"]
                assertTrue(welcomeRow != null, "welcome_message must be in the grouped table: ${initialRows.keys}")
                assertEquals("Missing", welcomeRow!![0], "welcome_message status")
                assertEquals("Welcome", welcomeRow[2], "welcome_message base text")
                assertEquals("de", welcomeRow[3], "Missing Locales must show the raw tag de")
                assertFalse(initialRows.containsKey("app_name"), "UP_TO_DATE sentinel row is not listed as missing work")
                screenshot(driver, "initial-scan")

                // Translate the missing strings; wait for writes on disk and profile assertions.
                ui.performActionButton("LocalizePipe.Toolbar.TranslateOrCancel")
                if (profile.mode == E2eOllamaMode.MOCK) {
                    waitForCondition("tool window shows translating progress, Cancel action, and disabled toolbar", 15.seconds) {
                        runCatching {
                            val texts = ideTexts(driver)
                            val translateOrCancel = ui.x { byAccessibleName("LocalizePipe.Toolbar.TranslateOrCancel") }
                            val rescan = ui.x { byAccessibleName("LocalizePipe.Toolbar.Rescan") }
                            val cancelLabel = translateOrCancel.getAllTexts().any { it.text.contains("Cancel") } ||
                                ui.x { byVisibleText("Cancel") }.present()
                            texts.any { it.startsWith("Status:") && it.contains("/4") } &&
                                cancelLabel && rescan.present() && !rescan.isEnabled()
                        }.getOrDefault(false)
                    }
                    waitForCondition("model-plan progress is shown during the staged run", 15.seconds) {
                        val texts = ideTexts(driver)
                        texts.any {
                            it.contains("Generating") || it.contains("Loading") ||
                                it.contains("Waiting for slot") || it.contains("Index-Translate")
                        }
                    }
                }
                profile.waitForToolWindowTranslated(projectDir, driver)
                val valuesDe = UiTestFixtures.valuesDeFile(projectDir)
                val translated = Files.readString(valuesDe, StandardCharsets.UTF_8)
                assertTrue(translated.contains("Lokalisierung"), "Existing sentinel translation must be preserved")
                assertFalse(
                    translated.contains("LocalizePipe Sample\">LocalizePipe Sample"),
                    "Base text must never overwrite the existing translation",
                )
                assertTrue(
                    initialSource.contentEquals(Files.readAllBytes(UiTestFixtures.valuesFile(projectDir))),
                    "Source values/strings.xml must remain unchanged",
                )
                screenshot(driver, "post-translation")

                // Post-translation scheduleRescan(100) must settle to a clean, non-busy state.
                // ActionToolbar presentations refresh lazily on foreground/pointer activity; if
                // another window briefly takes focus while the background rescan finishes, keep
                // raising the IDE and nudging the toolbar until the enabled rescan state appears.
                var rescanNudges = 0
                waitForCondition("post-translation rescan settled", 90.seconds) {
                    runCatching {
                        if (rescanNudges % 4 == 0) {
                            activateWindow(activeProjectName, force = true)
                        }
                        if (rescanNudges < 20) {
                            ui.nudgeActionToolbar("LocalizePipe.Toolbar.Rescan", rescanNudges)
                        }
                        rescanNudges += 1
                        val rescanEnabled = ui.x { byAccessibleName("LocalizePipe.Toolbar.Rescan") }.isEnabled()
                        val texts = ideTexts(driver)
                        rescanEnabled && texts.any { it.contains("Strings: 0 | Locale rows: 0") }
                    }.getOrDefault(false)
                }
                val settledTexts = ideTexts(driver)
                assertTrue(
                    settledTexts.any { it.contains("Strings: 0 | Locale rows: 0") },
                    "After rescan all fixture strings are up to date: $settledTexts",
                )
                val rescanButton = ui.x { byAccessibleName("LocalizePipe.Toolbar.Rescan") }
                assertTrue(rescanButton.isEnabled(), "Tool window must not be busy after translation and rescan")
                screenshot(driver, "post-rescan")

                val settingsPath = UiTestFixtures.settingsFile(projectDir)
                val settingsRoot = Json { ignoreUnknownKeys = true }
                    .parseToJsonElement(Files.readString(settingsPath, StandardCharsets.UTF_8))
                    .jsonObject
                assertEquals(2, settingsRoot["schemaVersion"]?.jsonPrimitive?.int)
                assertTrue(
                    settingsRoot["rootScopes"]?.jsonObject?.get("ANDROID_RES:res") != null,
                    "Settings scope must remain valid after translation",
                )
                assertTrue(
                    Files.isRegularFile(UiTestFixtures.sourceHashesFile(projectDir)),
                    "trackSourceChanges defaults true, so source hashes must be written with translations",
                )
            }

            profile.assertToolWindowTraffic()
        }
    }
}
