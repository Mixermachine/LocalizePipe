package de.aarondietz.localizepipe.e2e

import com.intellij.ide.starter.ci.CIServer
import com.intellij.ide.starter.ci.NoCIServer
import com.intellij.ide.starter.di.di
import com.intellij.ide.starter.ide.IDETestContext
import com.intellij.ide.starter.ide.IdeProductProvider
import com.intellij.driver.sdk.ui.components.common.IdeaFrameUI
import com.intellij.ide.starter.models.TestCase
import com.intellij.ide.starter.project.LocalProjectInfo
import org.junit.jupiter.api.fail
import org.kodein.di.DI
import org.kodein.di.bindSingleton
import org.kodein.di.direct
import org.kodein.di.instance
import java.nio.file.Files
import java.nio.file.Path
import kotlin.time.Duration.Companion.minutes

/**
 * 2026.1 (Starter 261) line: compiled only in the `testUi` source set.
 */
object TargetIdeAdapter {
    const val TARGET_TOKEN = "2026.1"
    const val EXPECTED_IDE_VERSION = "2026.1"

    fun validateVersion(version: String) {
        if (version != EXPECTED_IDE_VERSION && !version.startsWith("$EXPECTED_IDE_VERSION.")) {
            fail("TargetIdeAdapter for $TARGET_TOKEN received ide.test.version=$version")
        }
    }

    fun testCase(projectDir: Path, version: String): TestCase<LocalProjectInfo> {
        validateVersion(version)
        return TestCase(IdeProductProvider.IU, LocalProjectInfo(projectDir)).withVersion(version)
    }

    /**
     * IDEA 2026.1 registers the macOS-only JVMDTrace profiler configuration type even when
     * Starter disables the Ultimate module. Its fresh default state instantiates that
     * unsupported type, so every application settings save logs a SEVERE
     * `Can't write state ... JVMDTraceProfilerConfiguration` platform error, which Starter's
     * error reporter turns into a test failure. Mark the type known without instantiating it;
     * all other IDE errors still fail through the CIServer below.
     */
    fun waitForIndicators(frame: IdeaFrameUI) {
        frame.waitForIndicators(5.minutes)
    }

    fun prepareContext(context: IDETestContext) {
        val options = context.paths.configDir.resolve("options")
        Files.createDirectories(options)
        val isWindows = System.getProperty("os.name", "").startsWith("Windows", ignoreCase = true)
        val winAsyncItem = if (isWindows) {
            """
                  <item configurationTypeId="WinAsyncProfilerConfigurationType">
                    <WinAsyncProfilerConfigurationState name="Windows Async Profiler" />
                  </item>
            """.trimIndent()
        } else {
            ""
        }
        // WinAsyncProfilerConfigurationType is Windows-only; including its item on Linux makes
        // every application-settings save log a platform SEVERE. JVMDTrace stays in the known-id
        // list on every host because IDEA 2026.1 otherwise instantiates that macOS-only type
        // from its default state.
        Files.writeString(
            options.resolve("profilerRunConfigurations.xml"),
            """
            <application>
              <component name="ProfilerRunConfigurations">
                <profilerRunConfigurations>
                  <item configurationTypeId="IntellijProfilerConfiguration">
                    <IntellijProfilerConfigurationState name="IntelliJ Profiler" />
                  </item>
                  <item configurationTypeId="AsyncProfilerCPUConfiguration">
                    <AsyncProfilerCPUConfigurationState name="CPU Profiler" />
                  </item>
                  <item configurationTypeId="AsyncProfilerMemoryConfiguration">
                    <AsyncProfilerMemoryConfigurationState name="Allocation Profiler" />
                  </item>
                  <item configurationTypeId="AsyncProfilerConfiguration">
                    <AsyncProfilerConfigurationState name="Async Profiler" />
                  </item>
                  $winAsyncItem
                  <item configurationTypeId="JFRSimpleConfiguration">
                    <JFRConfigurationState name="Java Flight Recorder" />
                  </item>
                </profilerRunConfigurations>
                <knownConfigurationTypes>
                  <id>IntellijProfilerConfiguration</id>
                  <id>AsyncProfilerCPUConfiguration</id>
                  <id>AsyncProfilerMemoryConfiguration</id>
                  <id>AsyncProfilerConfiguration</id>
                  <id>WinAsyncProfilerConfigurationType</id>
                  <id>JFRSimpleConfiguration</id>
                  <id>JVMDTraceProfilerConfiguration</id>
                </knownConfigurationTypes>
              </component>
            </application>
            """.trimIndent(),
        )
    }

    private fun failOnIdeFailureServer(): CIServer = object : CIServer by NoCIServer {
        override fun reportTestFailure(testName: String, message: String, details: String, linkToLogs: String?) {
            fail(
                "IDE reported a failure during $testName: $message\n" +
                    "details: $details\n" +
                    "logs: ${linkToLogs.orEmpty()}",
            )
        }
    }

    fun installFailOnIdeFailure() {
        val server = failOnIdeFailureServer()
        di = DI {
            extend(di)
            bindSingleton<CIServer>(overrides = true) { server }
        }
    }

    /** Synthetic negative proof used by IdeFailureReportingProofTest. */
    fun reportSyntheticIdeFailureForTest(message: String) {
        installFailOnIdeFailure()
        val server = di.direct.instance<CIServer>()
        server.reportTestFailure("synthetic.probe", message, "synthetic details", null)
    }
}
