package de.aarondietz.localizepipe.e2e

import com.intellij.driver.sdk.ManualWaitForIndicators
import com.intellij.driver.sdk.ui.components.common.IdeaFrameUI
import com.intellij.ide.starter.ci.CIServer
import com.intellij.ide.starter.ci.NoCIServer
import com.intellij.ide.starter.di.di
import com.intellij.ide.starter.ide.IDETestContext
import com.intellij.ide.starter.models.IdeInfo
import com.intellij.ide.starter.models.TestCase
import com.intellij.ide.starter.project.LocalProjectInfo
import com.intellij.platform.testFramework.teamCity.TeamCityReporter.SyntheticTestKind
import com.intellij.platform.testFramework.teamCity.TeamCityReporter.TestMetadata
import com.intellij.tools.ide.starter.product.idea.ultimate.IdeaUltimate
import org.junit.jupiter.api.fail
import org.kodein.di.DI
import org.kodein.di.bindSingleton
import org.kodein.di.direct
import org.kodein.di.instance
import java.nio.file.Path
import kotlin.time.Duration.Companion.minutes

/**
 * 2026.3.2 (Starter 263 + idea-ultimate product artifact) line: compiled only in the
 * `testUiCurrent` source set.
 */
object TargetIdeAdapter {
    const val TARGET_TOKEN = "2026.3.2"
    const val EXPECTED_IDE_VERSION = "2026.3.2"

    fun validateVersion(version: String) {
        if (version != EXPECTED_IDE_VERSION && !version.startsWith("$EXPECTED_IDE_VERSION.")) {
            fail("TargetIdeAdapter for $TARGET_TOKEN received ide.test.version=$version")
        }
    }

    fun testCase(projectDir: Path, version: String): TestCase<LocalProjectInfo> {
        validateVersion(version)
        return TestCase(IdeInfo.IdeaUltimate, LocalProjectInfo(projectDir)).withVersion(version)
    }

    @OptIn(ManualWaitForIndicators::class)
    fun waitForIndicators(frame: IdeaFrameUI) {
        frame.waitForIndicators(5.minutes)
    }

    @Suppress("UNUSED_PARAMETER")
    fun prepareContext(context: IDETestContext) = Unit

    private fun failOnIdeFailureServer(): CIServer = object : CIServer by NoCIServer {
        override fun reportTestFailure(
            testName: String,
            message: String,
            details: String,
            linkToLogs: String?,
            kind: SyntheticTestKind,
            generifyTestName: Boolean,
            additionalMetadata: List<TestMetadata>,
        ) {
            fail(
                "IDE reported a failure during $testName ($kind, generify=$generifyTestName): $message\n" +
                    "details: $details\n" +
                    "logs: ${linkToLogs.orEmpty()}\n" +
                    "metadata: $additionalMetadata",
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
        server.reportTestFailure(
            "synthetic.probe",
            message,
            "synthetic details",
            null,
            SyntheticTestKind.IDE_EXCEPTION,
            false,
            emptyList(),
        )
    }
}
