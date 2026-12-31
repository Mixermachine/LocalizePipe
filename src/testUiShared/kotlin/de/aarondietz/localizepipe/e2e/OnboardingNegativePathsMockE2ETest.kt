package de.aarondietz.localizepipe.e2e

import com.intellij.driver.sdk.ui.components.elements.checkBox
import com.intellij.driver.sdk.ui.components.elements.radioButton
import com.intellij.driver.sdk.ui.ui
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.time.Duration.Companion.seconds

/**
 * Mock-only failure/negative/navigation E2E coverage for the onboarding wizard.
 *
 * Real mode stays the four-scenario happy-path smoke; this class is excluded from real runs in
 * build.gradle.kts. All failure injection is deterministic through MockOllamaServer mutable state.
 */
class OnboardingNegativePathsMockE2ETest : BaseUiTest() {
    @Test
    fun prerequisiteFailureRecoveryModelsFailuresVerifyFailureAndLanguageNavigation() {
        val projectDir = copyFixture()
        withOllamaProfile(configureMock = { server ->
            server.version = "0.34.0"
            server.tags.clear()
        }) { profile ->
            val server = profile.mockServer!!
            runWithIde("OnboardingNegativePathsMockE2E", projectDir) { driver, frame ->
                val ui = driver.ui
                val dialogTitle = "LocalizePipe setup"
                ui.waitForDialog(dialogTitle, 90.seconds)
                waitForDialogText(driver, dialogTitle, "Welcome to LocalizePipe.")
                // Prerequisites unreachable -> timeout -> old version -> recovery. Stop the mock
                // daemon before entering the page to prove connection refusal guidance and Next
                // gating, then start it with a probe-exceeding delay (HardwareProbe 5 s) to prove
                // timeout fails closed, then recover through Check again.
                server.close()
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Next")
                waitForDialogText(driver, dialogTitle, "Prerequisites")
                waitForCondition("wrapped not-answering copy mentions Start Ollama and Check again", 30.seconds) {
                    normalizedDialogText(driver, dialogTitle).contains(
                        "Nothing answers at ${MockOllamaServer.BASE_URL}. Press Start Ollama, or start it yourself, then press Check again.",
                    )
                }
                assertFalse(
                    ui.x { byAccessibleName("LocalizePipe.Onboarding.Next") }.isEnabled(),
                    "Next must stay disabled while Ollama is unreachable",
                )
                server.versionDelayMs = 6_000L
                server.start()
                ui.x { byVisibleText("Check again") }.click()
                waitForCondition("probe timeout shows not-answering error", 20.seconds) {
                    normalizedDialogText(driver, dialogTitle).contains("Nothing answers at ${MockOllamaServer.BASE_URL}") &&
                        !ui.x { byAccessibleName("LocalizePipe.Onboarding.Next") }.isEnabled()
                }
                server.versionDelayMs = 0L
                ui.x { byVisibleText("Check again") }.click()

                // Prerequisites: old version disables Next, shows update guidance, Copy works, and
                // the remote radio option is disabled.
                waitForCondition("old version guidance is visible", 30.seconds) {
                    val texts = dialogTexts(driver, dialogTitle)
                    texts.any { it.contains("0.34.0 is too old") && it.contains("0.35.0 or newer") } &&
                        texts.any { it.contains("LocalizePipe needs Ollama 0.35.0 or newer") } &&
                        texts.any { it.contains("Update it:") }
                }
                assertFalse(
                    ui.x { byAccessibleName("LocalizePipe.Onboarding.Next") }.isEnabled(),
                    "Next must stay disabled while Ollama is too old",
                )
                waitForCondition("remote option is visibly disabled", 30.seconds) {
                    runCatching {
                        val remote = ui.waitForDialog(dialogTitle)
                            .radioButton { byVisibleText("Remote — available in a later version") }
                        remote.present() && !remote.isEnabled()
                    }.getOrDefault(false)
                }
                waitForCondition("Copy button is enabled", 30.seconds) {
                    val copy = ui.x { byVisibleText("Copy") }
                    copy.present() && copy.isEnabled()
                }
                ui.x { byVisibleText("Copy") }.click()
                waitForCondition("Copy button changes to Copied", 5.seconds) {
                    dialogTexts(driver, dialogTitle).any { it == "Copied" } ||
                        ui.x { byVisibleText("Copied") }.present()
                }

                // Recovery: daemon now answers with a supported version after Check again.
                server.version = MockOllamaServer.MINIMUM_VERSION
                waitForCondition("Check again button is enabled", 10.seconds) {
                    val again = ui.x { byVisibleText("Check again") }
                    again.present() && again.isEnabled()
                }
                ui.x { byVisibleText("Check again") }.click()
                waitForDialogText(driver, dialogTitle, "Ollama 0.35.0 answering", 30.seconds)
                waitForCondition("Next unlocks after recovery", 30.seconds) {
                    ui.x { byAccessibleName("LocalizePipe.Onboarding.Next") }.isEnabled()
                }
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Next")

                // Mode -> Models.
                waitForDialogText(driver, dialogTitle, "How should LocalizePipe choose models")
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Next")
                waitForDialogText(driver, dialogTitle, "Models")
                waitForCondition("both required models are listed as missing", 30.seconds) {
                    modelState(driver, "translategemma-12b") == "not installed" &&
                        modelState(driver, "index-translate-9b") == "not installed" &&
                        ui.x { byAccessibleName("LocalizePipe.Models.Action.translategemma-12b") }.isEnabled()
                }
                val machineSummary = ui.x { byAccessibleName("LocalizePipe.Models.MachineSummary") }
                    .getAllTexts().joinToString(" ") { it.text }
                assertTrue(machineSummary.contains("GB memory"), "Machine summary must remain visible: $machineSummary")
                assertTrue(machineSummary.contains("GB free"), "Disk summary must remain visible: $machineSummary")

                // Corrupt/partial /api/tags must fail closed: no false 'installed' state.
                server.tagsRawResponse = """{"models":[{"name":"translategemma:12b"}]"""
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Back")
                waitForDialogText(driver, dialogTitle, "How should LocalizePipe choose models")
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Next")
                waitForCondition("corrupt tags fail closed without claiming installed models", 30.seconds) {
                    modelState(driver, "translategemma-12b") == "checking…" &&
                        modelState(driver, "index-translate-9b") == "checking…" &&
                        !ui.x { byAccessibleName("LocalizePipe.Models.Action.translategemma-12b") }.isEnabled()
                }

                // Partial valid tags: only the named installed model is recognized.
                server.tagsRawResponse = """{"models":[{"name":"translategemma:12b"},{"name":"   "}]}"""
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Back")
                waitForDialogText(driver, dialogTitle, "How should LocalizePipe choose models")
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Next")
                waitForCondition("partial tags recognize only the one installed model", 30.seconds) {
                    modelState(driver, "translategemma-12b") == "installed" &&
                        modelState(driver, "index-translate-9b") == "not installed"
                }
                server.tagsRawResponse = null
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Back")
                waitForDialogText(driver, dialogTitle, "How should LocalizePipe choose models")
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Next")
                waitForCondition("clean tags return both models to missing", 30.seconds) {
                    modelState(driver, "translategemma-12b") == "not installed" &&
                        modelState(driver, "index-translate-9b") == "not installed"
                }

                // Pull failure leaves the model missing and reportable; retry succeeds with progress.
                server.failPull = true
                clickModelAction(driver, "index-translate-9b")
                waitForCondition("pull failure is shown on the Index row", 30.seconds) {
                    val state = modelState(driver, "index-translate-9b")
                    state.contains("failed") && state.contains("simulated pull failure") &&
                        ui.x { byAccessibleName("LocalizePipe.Models.Action.index-translate-9b") }.isEnabled()
                }
                assertTrue(server.tags.none { it.contains("Index-Translate-9B") }, "Failed pull must not install a tag")
                server.failPull = false
                clickModelAction(driver, "index-translate-9b")
                waitForCondition("pull progress/disabled action while retry is in flight", 10.seconds) {
                    val state = modelState(driver, "index-translate-9b")
                    val action = ui.x { byAccessibleName("LocalizePipe.Models.Action.index-translate-9b") }
                    (state.contains("pulling") || state.contains("%")) && action.present() && !action.isEnabled()
                }
                waitForCondition("retried pull completes and shows HF installed spelling", 30.seconds) {
                    modelState(driver, "index-translate-9b").contains("installed · from Hugging Face")
                }
                assertTrue(
                    server.pullRequests().any { it.body.contains("hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M") },
                    "Retry must pull the family installReference: ${server.pullRequests().map { it.body }}",
                )
                clickModelAction(driver, "translategemma-12b")
                waitForCondition("second model downloads and installs", 30.seconds) {
                    modelState(driver, "translategemma-12b") == "installed"
                }
                waitForCondition("installed rows switch actions to Remove", 10.seconds) {
                    modelActionText(driver, "translategemma-12b") == "Remove" &&
                        modelActionText(driver, "index-translate-9b") == "Remove"
                }
                // Fail the Verify auto-run deterministically before entering the page.
                server.failingGenerateBaseTexts += "Settings"
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Next")

                // Verify: generation failure, malformed output, sanity-rejected output, then manual
                // Run success.
                waitForDialogText(driver, dialogTitle, "Verify")
                waitForCondition("Verify shows failed state after generation error", 30.seconds) {
                    val texts = dialogTexts(driver, dialogTitle)
                    texts.any { it.startsWith("Not working yet:") } &&
                        ui.x { byAccessibleName("LocalizePipe.Onboarding.Verify.Run") }.isEnabled()
                }
                server.failingGenerateBaseTexts.clear()
                server.malformedGenerateBaseTexts += "Settings"
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Verify.Run")
                waitForCondition("Verify rejects malformed NDJSON output", 30.seconds) {
                    val texts = dialogTexts(driver, dialogTitle)
                    texts.any { it.startsWith("Not working yet:") } &&
                        texts.none { it.contains("simulated generation failure") } &&
                        ui.x { byAccessibleName("LocalizePipe.Onboarding.Verify.Run") }.isEnabled()
                }
                server.malformedGenerateBaseTexts.clear()
                server.generateOverrideTextByBaseText = mapOf("Settings" to "Settings")
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Verify.Run")
                waitForDialogText(driver, dialogTitle, "the model answered with something other than a translation", 30.seconds)
                server.generateOverrideTextByBaseText = emptyMap()
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Verify.Run")
                waitForCondition("manual Run verifies successfully", 90.seconds) {
                    dialogTexts(driver, dialogTitle).any {
                        Regex("""Into German, answered in \d+ s: Einstellungen""").containsMatchIn(it)
                    }
                }
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Next")

                // Languages: invalid source note, zero-match search, multi-select incl. special
                // locale forms, and Back/forward retained committed selections.
                waitForDialogText(driver, dialogTitle, "Choose the language of your source text")
                val sourceField = ui.textFieldByAccessible("LocalizePipe.Onboarding.SourceLocale")
                sourceField.text = "xx-invalid"
                waitForDialogText(driver, dialogTitle, "source is not English", 30.seconds)
                sourceField.text = "en"
                val search = ui.textFieldByAccessible("LocalizePipe.Onboarding.LanguageSearch")
                search.setFocus()
                search.text = "zzzzzz"
                waitForCondition("zero-match search leaves no targets and count zero", 30.seconds) {
                    !ui.x { byAccessibleName("LocalizePipe.Onboarding.Target.de") }.present() &&
                        dialogTexts(driver, dialogTitle).any { it.contains("(none selected yet)") }
                }
                search.text = "German"
                waitForCondition("German target appears", 30.seconds) {
                    ui.x { byAccessibleName("LocalizePipe.Onboarding.Target.de") }.present()
                }
                ui.clickAccessible("LocalizePipe.Onboarding.Target.de")
                search.text = "sr-latn"
                waitForCondition("special Latn target appears", 30.seconds) {
                    ui.x { byAccessibleName("LocalizePipe.Onboarding.Target.sr-Latn") }.present()
                }
                ui.clickAccessible("LocalizePipe.Onboarding.Target.sr-Latn")
                search.text = "zh-CN"
                waitForCondition("region-qualified Chinese target appears", 30.seconds) {
                    ui.x { byAccessibleName("LocalizePipe.Onboarding.Target.zh-CN") }.present()
                }
                ui.clickAccessible("LocalizePipe.Onboarding.Target.zh-CN")
                waitForCondition("three targets selected", 30.seconds) {
                    dialogTexts(driver, dialogTitle).any { it.contains("(3 selected)") }
                }
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Next")
                waitForDialogText(driver, dialogTitle, "Files LocalizePipe keeps")
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Back")
                waitForDialogText(driver, dialogTitle, "Choose the language of your source text")
                val searchAgain = ui.textFieldByAccessible("LocalizePipe.Onboarding.LanguageSearch")
                searchAgain.text = ""
                waitForCondition("Back retains all committed language selections", 30.seconds) {
                    runCatching {
                        listOf("de", "sr-Latn", "zh-CN").all { tag ->
                            val box = ui.checkBox { byAccessibleName("LocalizePipe.Onboarding.Target.$tag") }
                            box.isSelected()
                        } && dialogTexts(driver, dialogTitle).any { it.contains("(3 selected)") }
                    }.getOrDefault(false)
                }
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.Next")
                waitForDialogText(driver, dialogTitle, "Files LocalizePipe keeps")

                // Escape uses the same durable Not now confirmation; Continue setup returns to
                // the wizard without closing it. Focus a dialog control first because Linux
                // project-open can leave Java focus on the main frame under Xvfb. On the Windows
                // dev desktop OS foreground focus can swallow synthetic Escape even after
                // activation confirms, so Windows exercises the same Not now confirmation via
                // its button; hosted Linux CI keeps requiring the Escape shortcut itself.
                if (System.getProperty("os.name").orEmpty().startsWith("Windows", ignoreCase = true)) {
                    ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.NotNow")
                } else {
                    focusDialogControl(driver, dialogTitle, "LocalizePipe.Onboarding.NotNow")
                    ui.waitForDialog(dialogTitle).keyboard { escape() }
                }
                ui.waitForDialog("Skip setup?", 30.seconds)
                clickDialogVisibleText(driver, "Skip setup?", "Continue setup")
                waitForCondition("Not now + Continue setup keeps wizard open", 30.seconds) {
                    ui.isDialogOpen(dialogTitle) && !ui.isDialogOpen("Skip setup?")
                }

                // Mid-wizard Not now confirmation: Continue setup stays, Skip setup closes durably.
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.NotNow")
                ui.waitForDialog("Skip setup?", 30.seconds)
                clickDialogVisibleText(driver, "Skip setup?", "Continue setup")
                waitForCondition("Continue setup keeps the wizard open", 30.seconds) {
                    ui.isDialogOpen(dialogTitle) && !ui.isDialogOpen("Skip setup?")
                }
                ui.waitForDialog(dialogTitle).clickEnabledAccessible("LocalizePipe.Onboarding.NotNow")
                ui.waitForDialog("Skip setup?", 30.seconds)
                clickDialogVisibleText(driver, "Skip setup?", "Skip setup")
                waitForCondition("mid-wizard Skip setup closes the wizard", 30.seconds) {
                    !ui.isDialogOpen(dialogTitle) && !ui.isDialogOpen("Skip setup?")
                }
            }
            assertTrue(server.completedPulls.isNotEmpty(), "Successful mock pulls must be recorded")
            assertTrue(
                server.pullRequests().any { it.body.contains("index-translate-9b") || it.body.contains("Index-Translate-9B") },
                "Requests must show the index family pull attempts",
            )
        }
    }

    private fun modelState(driver: com.intellij.driver.client.Driver, familyId: String): String =
        runCatching {
            driver.ui.x { byAccessibleName("LocalizePipe.Models.State.$familyId") }
                .getAllTexts().joinToString(" ") { it.text }.trim()
        }.getOrDefault("")

    private fun modelActionText(driver: com.intellij.driver.client.Driver, familyId: String): String =
        runCatching {
            driver.ui.x { byAccessibleName("LocalizePipe.Models.Action.$familyId") }
                .getAllTexts().joinToString(" ") { it.text }.trim()
        }.getOrDefault("")

    private fun clickModelAction(driver: com.intellij.driver.client.Driver, familyId: String) {
        val name = "LocalizePipe.Models.Action.$familyId"
        waitForCondition("enabled model action $name", 30.seconds) {
            runCatching {
                val action = driver.ui.x { byAccessibleName(name) }
                action.present() && action.isEnabled()
            }.getOrDefault(false)
        }
        driver.ui.x { byAccessibleName(name) }.click()
    }
}
