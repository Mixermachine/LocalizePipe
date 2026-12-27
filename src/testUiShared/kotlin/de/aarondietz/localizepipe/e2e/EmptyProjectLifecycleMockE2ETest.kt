package de.aarondietz.localizepipe.e2e

import com.intellij.driver.sdk.getToolWindow
import com.intellij.driver.sdk.openToolWindow
import com.intellij.driver.sdk.ui.components.common.ideFrame
import com.intellij.driver.sdk.ui.ui
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import kotlin.time.Duration.Companion.seconds

/**
 * Mock-only empty-project lifecycle: durable Skip setup state, second-launch suppression of the
 * automatic wizard, empty-state Finish setup, setup hint, and no project settings/hash debris.
 */
class EmptyProjectLifecycleMockE2ETest : BaseUiTest() {
    @Test
    fun emptyProjectSetupHintDurableSkipAndSecondLaunchPersistence() {
        val projectDir = tempDir.resolve("empty-project")
        Files.createDirectories(projectDir)
        Files.writeString(
            projectDir.resolve("settings.gradle.kts"),
            "rootProject.name = \"empty-project\"\n",
            StandardCharsets.UTF_8,
        )
        Files.writeString(
            projectDir.resolve("build.gradle.kts"),
            "// Empty fixture: no Android/Compose resource roots.\n",
            StandardCharsets.UTF_8,
        )
        val capturedOptions = linkedMapOf<String, ByteArray>()

        withOllamaProfile { profile ->
            runWithIde(
                "EmptyProjectLifecycleMockE2E",
                projectDir,
                captureOptions = capturedOptions,
            ) { driver, frame ->
                val ui = driver.ui
                val dialogTitle = "LocalizePipe setup"
                ui.waitForDialog(dialogTitle, 90.seconds)
                waitForDialogText(driver, dialogTitle, "Welcome to LocalizePipe.")
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.NotNow")
                ui.waitForDialog("Skip setup?", 30.seconds)
                clickDialogVisibleText(driver, "Skip setup?", "Skip setup")
                waitForCondition("empty project wizard closes after Skip setup", 30.seconds) {
                    !ui.isDialogOpen(dialogTitle) && !ui.isDialogOpen("Skip setup?")
                }
                waitForIdeReady(frame)

                driver.openToolWindow("LocalizePipe")
                waitForCondition("empty project tool window is visible", 30.seconds) {
                    driver.getToolWindow("LocalizePipe").isVisible()
                }
                waitForCondition("empty state and setup hint are shown for a project with no roots", 60.seconds) {
                    runCatching {
                        val empty = ui.x { byAccessibleName("LocalizePipe.Panel.EmptyStateFinishSetup") }
                        val hint = ui.x { byAccessibleName("LocalizePipe.Panel.SetupHintButton") }
                        empty.present() && empty.isEnabled() &&
                            hint.present() && hint.isEnabled()
                    }.getOrDefault(false)
                }
                screenshot(driver, "empty-project-state")

                // Empty-state Finish setup opens the wizard; Continue setup keeps it open, then
                // a second Not now / Skip setup closes it.
                ui.clickAccessible("LocalizePipe.Panel.EmptyStateFinishSetup")
                ui.waitForDialog(dialogTitle, 30.seconds)
                waitForDialogText(driver, dialogTitle, "Welcome to LocalizePipe.")
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.NotNow")
                ui.waitForDialog("Skip setup?", 30.seconds)
                clickDialogVisibleText(driver, "Skip setup?", "Continue setup")
                waitForCondition("Continue setup keeps empty-project wizard open", 30.seconds) {
                    ui.isDialogOpen(dialogTitle) && !ui.isDialogOpen("Skip setup?")
                }
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.NotNow")
                ui.waitForDialog("Skip setup?", 30.seconds)
                clickDialogVisibleText(driver, "Skip setup?", "Skip setup")
                waitForCondition("empty-project wizard closes again", 30.seconds) {
                    !ui.isDialogOpen(dialogTitle) && !ui.isDialogOpen("Skip setup?")
                }
            }

            // Durable onboarding state exists and records the skipped first-run decision.
            val onboardingXml = capturedOptions["localizepipe-onboarding.xml"]
            assertTrue(onboardingXml != null && onboardingXml.isNotEmpty(), "Skip setup must persist onboarding state")
            val xmlText = String(onboardingXml!!, StandardCharsets.UTF_8)
            assertTrue(
                xmlText.contains("LocalizePipeOnboarding") && xmlText.contains("autoOpenedAt"),
                "Durable onboarding XML must record autoOpenedAt: $xmlText",
            )
            assertNoProjectSettingsDebris(projectDir)

            // Second launch with the persisted options snapshot: auto-wizard stays suppressed;
            // tool window keeps the empty state and setup hint; hint opens the wizard. Remove
            // the first launch's generated .idea cache so the project is reconstituted like a
            // fresh IDE launch (261 Linux otherwise scans a cached JDK while Ultimate loads).
            val generatedIdeaDir = projectDir.resolve(".idea")
            if (Files.exists(generatedIdeaDir)) generatedIdeaDir.toFile().deleteRecursively()
            runWithIde(
                "EmptyProjectLifecycleMockE2E",
                projectDir,
                freshConfig = false,
                restoreOptions = capturedOptions,
            ) { driver, frame ->
                val ui = driver.ui
                waitForCondition("second launch shows IDE without auto-opening onboarding", 90.seconds) {
                    runCatching {
                        ui.ideFrame().present() && !ui.isDialogOpen("LocalizePipe setup")
                    }.getOrDefault(false)
                }
                waitForIdeReady(frame)
                waitForCondition("auto wizard remains suppressed on second launch", 5.seconds) {
                    !ui.isDialogOpen("LocalizePipe setup")
                }
                driver.openToolWindow("LocalizePipe")
                waitForCondition("second launch shows empty state and setup hint", 60.seconds) {
                    runCatching {
                        ui.x { byAccessibleName("LocalizePipe.Panel.EmptyStateFinishSetup") }.present() &&
                            ui.x { byAccessibleName("LocalizePipe.Panel.SetupHintButton") }.present()
                    }.getOrDefault(false)
                }
                // Hint button is the second affordance to reopen the same wizard entry.
                ui.clickAccessible("LocalizePipe.Panel.SetupHintButton")
                ui.waitForDialog("LocalizePipe setup", 30.seconds)
                waitForDialogText(driver, "LocalizePipe setup", "Welcome to LocalizePipe.")
                ui.waitForDialog("LocalizePipe setup").clickEnabledAccessible("LocalizePipe.Onboarding.NotNow")
                ui.waitForDialog("Skip setup?", 30.seconds)
                clickDialogVisibleText(driver, "Skip setup?", "Skip setup")
                waitForCondition("reopened wizard closes from setup hint", 30.seconds) {
                    !ui.isDialogOpen("LocalizePipe setup")
                }
            }
            assertTrue(
                profile.mockServer!!.translationRequests().isEmpty(),
                "Empty project setup/skip must not issue translation requests",
            )
            assertNoProjectSettingsDebris(projectDir)
        }
    }

    private fun assertNoProjectSettingsDebris(projectDir: Path) {
        val debris = Files.walk(projectDir).use { stream ->
            stream.filter { path ->
                val name = path.fileName?.toString().orEmpty()
                name == "localizepipe-settings.json" || name == "localizepipe-source-hashes.json"
            }.toList()
        }
        assertTrue(debris.isEmpty(), "Empty project must not gain settings/hash files: $debris")
    }
}
