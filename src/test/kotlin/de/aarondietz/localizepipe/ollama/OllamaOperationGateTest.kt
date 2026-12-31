package de.aarondietz.localizepipe.ollama

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OllamaOperationGateTest {
    private class RecordingStarter : OllamaProcessStarter {
        data class EnsureCall(val baseUrl: String, val path: String?, val cancelCalls: Int)
        data class ManualCall(val baseUrl: String, val path: String?)

        val ensureCalls = mutableListOf<EnsureCall>()
        val manualCalls = mutableListOf<ManualCall>()
        var ensureResult: OllamaEnsureResult = OllamaEnsureResult.Available("0.40.7", startedByUs = true, external = false)
        var manualResult: OllamaEnsureResult = OllamaEnsureResult.Available("0.40.7", startedByUs = true, external = false)

        override fun ensureRunning(
            baseUrl: String,
            executablePathOverride: String?,
            shouldCancel: () -> Boolean,
        ): OllamaEnsureResult {
            shouldCancel()
            ensureCalls += EnsureCall(baseUrl, executablePathOverride, 1)
            return ensureResult
        }

        override fun startManually(baseUrlOverride: String, executablePathOverride: String?): OllamaEnsureResult {
            manualCalls += ManualCall(baseUrlOverride, executablePathOverride)
            return manualResult
        }
    }

    @Test
    fun autoStartOffSkipsWithoutResolvingStarter() {
        var providerCalls = 0
        val result = OllamaOperationGate.ensureAvailable(
            baseUrl = "http://127.0.0.1:11434",
            executablePathOverride = null,
            autoStartEnabled = false,
            trigger = OllamaAutoStartTrigger.TOOL_WINDOW_TRANSLATE,
            starterProvider = {
                providerCalls++
                RecordingStarter()
            },
        )
        assertEquals(OllamaGateResult.Skipped, result)
        assertEquals(0, providerCalls)
    }

    @Test
    fun remoteOrInvalidEndpointIsNotManagedEvenWithAutoStartOn() {
        for (url in listOf("http://192.168.178.41:11434", "http://localhost:11434", "https://127.0.0.1:11434", "bad")) {
            var providerCalls = 0
            val result = OllamaOperationGate.ensureAvailable(
                baseUrl = url,
                executablePathOverride = null,
                autoStartEnabled = true,
                trigger = OllamaAutoStartTrigger.SETTINGS_TEST,
                starterProvider = {
                    providerCalls++
                    RecordingStarter()
                },
            )
            assertEquals("url=$url", OllamaGateResult.NotManaged, result)
            assertEquals("url=$url provider should not resolve", 0, providerCalls)
        }
    }

    @Test
    fun autoStartOnCallsEnsureRunningWithNormalizedEndpointAndSnapshotPath() {
        val starter = RecordingStarter()
        val result = OllamaOperationGate.ensureAvailable(
            baseUrl = "http://127.0.0.1:11455/",
            executablePathOverride = "/opt/ollama",
            autoStartEnabled = true,
            trigger = OllamaAutoStartTrigger.MODELS_DOWNLOAD,
            starterProvider = { starter },
        )
        assertEquals(OllamaGateResult.Available("0.40.7", true, false), result)
        assertEquals(1, starter.ensureCalls.size)
        assertEquals("http://127.0.0.1:11455", starter.ensureCalls.single().baseUrl)
        assertEquals("/opt/ollama", starter.ensureCalls.single().path)
        assertEquals(0, starter.manualCalls.size)
    }

    @Test
    fun modelsRemoveTriggerUsesAutoStartGateLikeOtherUserActions() {
        val starter = RecordingStarter()
        val skipped = OllamaOperationGate.ensureAvailable(
            baseUrl = "http://127.0.0.1:11434",
            executablePathOverride = "C:/fake/ollama.exe",
            autoStartEnabled = false,
            trigger = OllamaAutoStartTrigger.MODELS_REMOVE,
            starterProvider = { starter },
        )
        assertEquals(OllamaGateResult.Skipped, skipped)
        assertEquals(0, starter.ensureCalls.size)

        val started = OllamaOperationGate.ensureAvailable(
            baseUrl = "http://127.0.0.1:11434",
            executablePathOverride = "C:/fake/ollama.exe",
            autoStartEnabled = true,
            trigger = OllamaAutoStartTrigger.MODELS_REMOVE,
            starterProvider = { starter },
        )
        assertTrue(started is OllamaGateResult.Available)
        assertEquals(1, starter.ensureCalls.size)
        assertEquals("C:/fake/ollama.exe", starter.ensureCalls.single().path)
    }

    @Test
    fun manualStartBypassesAutoStartSettingAndCallsStartManually() {
        val starter = RecordingStarter()
        val result = OllamaOperationGate.ensureAvailable(
            baseUrl = "http://127.0.0.1:11434",
            executablePathOverride = "",
            autoStartEnabled = false,
            trigger = OllamaAutoStartTrigger.SETTINGS_TEST,
            manual = true,
            starterProvider = { starter },
        )
        assertEquals(OllamaGateResult.Available("0.40.7", true, false), result)
        assertEquals(1, starter.manualCalls.size)
        assertEquals("http://127.0.0.1:11434", starter.manualCalls.single().baseUrl)
        assertEquals("", starter.manualCalls.single().path)
        assertEquals(0, starter.ensureCalls.size)
    }

    @Test
    fun failureCancellationAvailableAndNotManagedMapCorrectly() {
        val starter = RecordingStarter()
        starter.ensureResult = OllamaEnsureResult.Failed("secret-free failure")
        val failed = OllamaOperationGate.ensureAvailable(
            "http://127.0.0.1:11434", null, true, OllamaAutoStartTrigger.ONBOARDING_TARGET,
            starterProvider = { starter },
        )
        assertEquals(OllamaGateResult.Failed("secret-free failure"), failed)

        starter.ensureResult = OllamaEnsureResult.Cancelled
        assertEquals(
            OllamaGateResult.Cancelled,
            OllamaOperationGate.ensureAvailable(
                "http://127.0.0.1:11434", null, true, OllamaAutoStartTrigger.ONBOARDING_TARGET,
                starterProvider = { starter },
            ),
        )

        starter.ensureResult = OllamaEnsureResult.Available(null, false, true)
        assertEquals(
            OllamaGateResult.Available(null, false, true),
            OllamaOperationGate.ensureAvailable(
                "http://127.0.0.1:11434", null, true, OllamaAutoStartTrigger.ONBOARDING_VERIFY,
                starterProvider = { starter },
            ),
        )

        starter.ensureResult = OllamaEnsureResult.NotManaged
        assertEquals(
            OllamaGateResult.NotManaged,
            OllamaOperationGate.ensureAvailable(
                "http://127.0.0.1:11434", null, true, OllamaAutoStartTrigger.MCP_TRANSLATE,
                starterProvider = { starter },
            ),
        )
    }

    @Test
    fun missingStarterReturnsFailedOnlyWhenGateNeedsToRun() {
        val skipped = OllamaOperationGate.ensureAvailable(
            baseUrl = "http://127.0.0.1:11434",
            executablePathOverride = null,
            autoStartEnabled = false,
            trigger = OllamaAutoStartTrigger.SETTINGS_TEST,
            starterProvider = { null },
        )
        assertEquals(OllamaGateResult.Skipped, skipped)

        val failed = OllamaOperationGate.ensureAvailable(
            baseUrl = "http://127.0.0.1:11434",
            executablePathOverride = null,
            autoStartEnabled = true,
            trigger = OllamaAutoStartTrigger.SETTINGS_TEST,
            starterProvider = { null },
        )
        assertTrue(failed is OllamaGateResult.Failed)
        assertTrue((failed as OllamaGateResult.Failed).reason.contains("unavailable"))
    }

    @Test
    fun preCancelledGateReturnsCancelledWithoutResolvingStarter() {
        var providerCalls = 0
        val result = OllamaOperationGate.ensureAvailable(
            baseUrl = "http://127.0.0.1:11434",
            executablePathOverride = null,
            autoStartEnabled = true,
            trigger = OllamaAutoStartTrigger.TOOL_WINDOW_TRANSLATE,
            shouldCancel = { true },
            starterProvider = {
                providerCalls++
                null
            },
        )
        assertEquals(OllamaGateResult.Cancelled, result)
        assertEquals(0, providerCalls)
        assertTrue(result.isCancellationLike())
        assertFalse(OllamaGateResult.Available("0.40.7", true, false).isCancellationLike())
    }
}
