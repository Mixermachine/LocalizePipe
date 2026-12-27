package de.aarondietz.localizepipe.e2e

import com.intellij.driver.sdk.ui.ui
import org.junit.jupiter.api.Test
import kotlin.time.Duration.Companion.seconds

class PluginStartupSmokeTest : BaseUiTest() {
    @Test
    fun startupOpensFirstRunOnboardingAndSkipsCleanly() {
        val projectDir = copyFixture()
        withOllamaProfile {
            runWithIde("PluginStartupSmokeTest", projectDir) { driver, frame ->
                val ui = driver.ui
                waitForCondition("first-run 'LocalizePipe setup' dialog appears", 60.seconds) {
                    ui.isDialogOpen("LocalizePipe setup")
                }
                dismissAutoOnboarding(driver)
                waitForIdeReady(frame)
                waitForCondition("IDE frame remains after skipping onboarding", 30.seconds) {
                    frame.present() && ui.isDialogOpen("LocalizePipe setup").not()
                }
                screenshot(driver, "smoke-startup-ready")
            }
        }
    }
}
