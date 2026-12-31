package de.aarondietz.localizepipe.e2e

import com.intellij.driver.sdk.ui.components.elements.radioButton
import com.intellij.driver.sdk.ui.components.elements.waitForNoOpenedDialogs
import com.intellij.driver.sdk.ui.ui
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import kotlin.time.Duration.Companion.seconds

class OnboardingWizardE2ETest : BaseUiTest() {
    @Test
    fun completesFirstRunSetupAndPersistsCanonicalProjectSettings() {
        val projectDir = copyFixture()
        val initialValues = Files.readAllBytes(UiTestFixtures.valuesFile(projectDir))
        val initialValuesDe = Files.readAllBytes(UiTestFixtures.valuesDeFile(projectDir))

        withOllamaProfile(configureMock = { server ->
            // Missing required model: onboarding's Models page must show Download, stream pull
            // progress, then refresh to the installed Hugging Face spelling.
            server.tags.clear()
            server.tags.add("translategemma:12b")
        }) { profile ->
            runWithIde("OnboardingWizardE2E", projectDir) { driver, frame ->
                val ui = driver.ui
                val dialogTitle = "LocalizePipe setup"
                ui.waitForDialog(dialogTitle, 90.seconds)

                // Welcome
                waitForDialogText(driver, dialogTitle, "Welcome to LocalizePipe.")
                screenshot(driver, "welcome")
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Next")

                // Prerequisites: the live version probe must answer before Continue unlocks.
                waitForDialogText(driver, dialogTitle, "Prerequisites")
                profile.waitForPrerequisitesAnswering(driver, dialogTitle)
                waitForEnabledDialogAction(driver, dialogTitle, "LocalizePipe.Onboarding.Next")
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Next")

                // Mode: Small hybrid is selected on a fresh profile.
                waitForDialogText(driver, dialogTitle, "How should LocalizePipe choose models")
                waitForCondition("Small hybrid is selected", 30.seconds) {
                    runCatching {
                        ui.waitForDialog(dialogTitle).radioButton { byVisibleText("Small hybrid") }.isSelected
                    }
                        .getOrDefault(false)
                }
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Next")

                // Models: installed rows come from /api/tags, not raw tags. One required model is
                // missing on entry so the Download progress and completion path is exercised.
                waitForDialogText(driver, dialogTitle, "Models")
                profile.waitForModelsPage(driver, dialogTitle)
                if (profile.mode == E2eOllamaMode.MOCK) {
                    waitForCondition("missing Index-Translate 9B is offered for download", 30.seconds) {
                        val texts = dialogTexts(driver, dialogTitle)
                        texts.any { it == "not installed" } &&
                            ui.x { byVisibleText("Download") }.let { it.present() && it.isEnabled() }
                    }
                    clickDialogVisibleText(
                        driver,
                        dialogTitle,
                        "Download",
                        confirmExpectedClose = false,
                    )
                    waitForCondition("download progress state and disabled action are visible", 10.seconds) {
                        val texts = dialogTexts(driver, dialogTitle)
                        val download = ui.x { byVisibleText("Download") }
                        texts.any { it.contains("pulling", ignoreCase = true) || it.contains("%") } &&
                            download.present() && !download.isEnabled()
                    }
                    waitForCondition("pulled model becomes installed after progress frames", 30.seconds) {
                        val texts = dialogTexts(driver, dialogTitle)
                        texts.any { it == "installed · from Hugging Face" } &&
                            texts.any { it == "installed" } &&
                            texts.none { it == "not installed" }
                    }
                    val pullRequests = profile.mockServer!!.pullRequests()
                    assertTrue(
                        pullRequests.any { it.body.contains("hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M") },
                        "Missing model download must pull the family installReference: ${pullRequests.map { it.body }}",
                    )
                }
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Next")

                // Verify: one short translation against the configured backend. While the staged
                // NDJSON response is in flight the Run action is disabled and status is busy.
                waitForDialogText(driver, dialogTitle, "Verify")
                if (profile.mode == E2eOllamaMode.MOCK) {
                    // Mock mode stages the NDJSON response; real mode cold-load latency is not
                    // an assertion contract (the canonical result validator is).
                    waitForCondition("verification shows running state while staged response is in flight", 10.seconds) {
                        val texts = dialogTexts(driver, dialogTitle)
                        val run = ui.x { byAccessibleName("LocalizePipe.Onboarding.Verify.Run") }
                        texts.any { it.startsWith("Translating “Settings” into") } &&
                            run.present() && !run.isEnabled()
                    }
                }
                profile.waitForOnboardingVerifyPassed(driver, dialogTitle)
                screenshot(driver, "verify-passed")
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Next")

                // Languages: source defaults to en; search filters to de (German), then tick it.
                waitForDialogText(driver, dialogTitle, "Choose the language of your source text")
                val sourceField = ui.textFieldByAccessible("LocalizePipe.Onboarding.SourceLocale")
                assertEquals("en", sourceField.text.trim(), "Default source language in a fresh profile")
                val search = ui.waitForAccessible("LocalizePipe.Onboarding.LanguageSearch")
                focusDialogControl(driver, dialogTitle, "LocalizePipe.Onboarding.LanguageSearch")
                search.click()
                waitForCondition("language search field owns keyboard focus", 10.seconds) {
                    runCatching { search.isFocusOwner() }.getOrDefault(false)
                }
                search.keyboard {
                    typeText("German", 20)
                }
                waitForCondition("language search debounce filtered to German", 30.seconds) {
                    runCatching {
                        ui.x { byAccessibleName("LocalizePipe.Onboarding.Target.de") }.present() &&
                            !ui.x { byAccessibleName("LocalizePipe.Onboarding.Target.fr") }.present()
                    }.getOrDefault(false)
                }
                ui.clickAccessible("LocalizePipe.Onboarding.Target.de")
                waitForCondition("target de selected count label", 30.seconds) {
                    dialogTexts(driver, dialogTitle).any { it.contains("(1 selected)") }
                }
                screenshot(driver, "languages")
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Next")

                // Files and Context are informational pages; click through them.
                waitForDialogText(driver, dialogTitle, "Files LocalizePipe keeps")
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Next")
                waitForDialogText(driver, dialogTitle, "Adding context")
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Next")

                // Done: the summary must reflect the choices made on the earlier pages.
                waitForDialogText(driver, dialogTitle, "Done")
                waitForCondition("Done summary shows Small hybrid and de (German)", 30.seconds) {
                    dialogTexts(driver, dialogTitle).any {
                        it.contains("Small hybrid") && it.contains("de (German)")
                    }
                }
                screenshot(driver, "done")
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Finish")
                waitForCondition("onboarding dialog closed", 30.seconds) {
                    !ui.isDialogOpen(dialogTitle)
                }
                ui.waitForNoOpenedDialogs(10.seconds)
                waitForIdeReady(frame)
            }

            // Disk assertions after the wizard closes; writeTargets/commit runs on a pooled thread.
            val settingsPath = UiTestFixtures.settingsFile(projectDir)
            waitForFile(settingsPath, 30.seconds, "onboarding wrote localizepipe-settings.json")
            waitForCondition("settings JSON has canonical de binding", 30.seconds) {
                runCatching {
                    val root = Json { ignoreUnknownKeys = true }
                        .parseToJsonElement(Files.readString(settingsPath, StandardCharsets.UTF_8))
                        .jsonObject
                    root["schemaVersion"]?.jsonPrimitive?.int == 2 &&
                        root["rootScopes"]?.jsonObject?.get("ANDROID_RES:res") != null
                }.getOrDefault(false)
            }
            val root = Json { ignoreUnknownKeys = true }
                .parseToJsonElement(Files.readString(settingsPath, StandardCharsets.UTF_8))
                .jsonObject
            assertEquals(2, root["schemaVersion"]?.jsonPrimitive?.int)
            val scope = root["rootScopes"]?.jsonObject?.get("ANDROID_RES:res")?.jsonObject
            assertNotNull(scope, "ANDROID_RES:res scope must exist in settings")
            assertEquals("ANDROID_RES", scope!!["kind"]?.jsonPrimitive?.contentOrNull)
            assertEquals("res", scope["rootRelativePath"]?.jsonPrimitive?.contentOrNull)
            val languageDe = scope["languages"]?.jsonObject?.get("de")?.jsonObject
            assertNotNull(languageDe, "de language settings must exist")
            assertEquals("de", languageDe!!["translationLocaleTag"]?.jsonPrimitive?.contentOrNull)
            val expectedId = UiTestFixtures.bindingId("ANDROID_RES:res", "de", "values-de")
            val bindings = scope["folderBindings"]?.jsonArray.orEmpty()
            val binding = bindings.map { it.jsonObject }.singleOrNull {
                it["qualifier"]?.jsonPrimitive?.contentOrNull == "values-de"
            }
            assertNotNull(binding, "values-de binding must be present")
            assertEquals(1, binding!!["schemaVersion"]?.jsonPrimitive?.int)
            assertEquals(expectedId, binding["id"]?.jsonPrimitive?.contentOrNull)
            assertEquals("de", binding["platformTag"]?.jsonPrimitive?.contentOrNull)
            assertEquals("values-de", binding["qualifier"]?.jsonPrimitive?.contentOrNull)
            assertEquals("de", binding["localeTag"]?.jsonPrimitive?.contentOrNull)
            assertEquals("auto-bind-settings-save", binding["originOperationId"]?.jsonPrimitive?.contentOrNull)

            assertTrue(
                initialValues.contentEquals(Files.readAllBytes(UiTestFixtures.valuesFile(projectDir))),
                "Onboarding must not modify values/strings.xml",
            )
            assertTrue(
                initialValuesDe.contentEquals(Files.readAllBytes(UiTestFixtures.valuesDeFile(projectDir))),
                "Onboarding must not modify values-de/strings.xml",
            )
            assertFalse(
                Files.exists(UiTestFixtures.sourceHashesFile(projectDir)),
                "Onboarding alone must not write localizepipe-source-hashes.json",
            )

            profile.assertOnboardingTraffic()
        }
    }

    private fun waitForEnabledDialogAction(
        driver: com.intellij.driver.client.Driver,
        dialogTitle: String,
        accessibleName: String,
    ) {
        waitForCondition("dialog action '$accessibleName' enabled in '$dialogTitle'", 30.seconds) {
            runCatching {
                val dialog = driver.ui.waitForDialog(dialogTitle)
                val action = dialog.x { byAccessibleName(accessibleName) }
                action.present() && action.isEnabled()
            }.getOrDefault(false)
        }
    }
}
