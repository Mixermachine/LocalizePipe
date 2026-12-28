package de.aarondietz.localizepipe.ollama

import de.aarondietz.localizepipe.ui.toolwindow.ensureOllamaBeforeTranslation
import de.aarondietz.localizepipe.ui.toolwindow.translationAutoStartFailureMessage
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ToolWindowPreflightGateTest {
    private class RecordingStarter(
        private val result: OllamaEnsureResult,
        private val throwOnEnsure: Boolean = false,
    ) : OllamaProcessStarter {
        val ensureCalls = mutableListOf<Triple<String, String?, Int>>()

        override fun ensureRunning(
            baseUrl: String,
            executablePathOverride: String?,
            shouldCancel: () -> Boolean,
        ): OllamaEnsureResult {
            val cancelled = shouldCancel()
            ensureCalls += Triple(baseUrl, executablePathOverride, if (cancelled) 1 else 0)
            if (throwOnEnsure) throw IllegalStateException("preflight exploded")
            return result
        }

        override fun startManually(baseUrlOverride: String, executablePathOverride: String?) =
            OllamaEnsureResult.NotManaged
    }

    @Test
    fun disabledAutoStartSkipsBeforeResolvingStarterOrCancellation() {
        var providerCalls = 0
        var cancelCalls = 0
        val result = ensureOllamaBeforeTranslation(
            baseUrl = "http://127.0.0.1:11434",
            executablePathOverride = "/configured/ollama",
            autoStartEnabled = false,
            shouldCancel = {
                cancelCalls++
                false
            },
            starterProvider = {
                providerCalls++
                RecordingStarter(OllamaEnsureResult.Available("0.40.7", true, false))
            },
        )
        assertEquals(OllamaGateResult.Skipped, result)
        assertEquals(0, providerCalls)
        assertEquals(0, cancelCalls)
    }

    @Test
    fun enabledGateRunsBeforeCheckerWithNormalizedEndpointAndRedactsFailure() {
        val starter = RecordingStarter(
            OllamaEnsureResult.Failed("connection refused at http://user:secret@127.0.0.1:11434?token=abc"),
        )
        val result = ensureOllamaBeforeTranslation(
            baseUrl = "http://127.0.0.1:11455/",
            executablePathOverride = "/configured/ollama",
            autoStartEnabled = true,
            shouldCancel = { false },
            starterProvider = { starter },
        )
        assertEquals(1, starter.ensureCalls.size)
        assertEquals("http://127.0.0.1:11455", starter.ensureCalls.single().first)
        assertEquals("/configured/ollama", starter.ensureCalls.single().second)
        assertTrue(result is OllamaGateResult.Failed)
        val message = translationAutoStartFailureMessage((result as OllamaGateResult.Failed).reason)
        assertTrue(message.startsWith("Could not start Ollama: "))
        assertFalse("credentials must be redacted", message.contains("secret"))
        assertFalse("query must be redacted", message.contains("token"))
        assertTrue("redaction marker expected: $message", message.contains("[redacted]"))
        assertTrue(message.length <= 400)
    }

    @Test
    fun gateExceptionMapsToPreflightFailureAndCancellationIsReported() {
        val throwing = ensureOllamaBeforeTranslation(
            baseUrl = "http://127.0.0.1:11434",
            executablePathOverride = null,
            autoStartEnabled = true,
            shouldCancel = { false },
            starterProvider = { RecordingStarter(OllamaEnsureResult.Cancelled, throwOnEnsure = true) },
        )
        assertEquals(OllamaGateResult.Failed("preflight exploded"), throwing)

        val cancelled = ensureOllamaBeforeTranslation(
            baseUrl = "http://127.0.0.1:11434",
            executablePathOverride = null,
            autoStartEnabled = true,
            shouldCancel = { true },
            starterProvider = { RecordingStarter(OllamaEnsureResult.Cancelled) },
        )
        assertEquals(OllamaGateResult.Cancelled, cancelled)
        assertTrue(cancelled.isCancellationLike())
    }

    @Test
    fun startFailurePrefixIsAddedOnceAndEmptyBecomeUnknown() {
        assertEquals("Could not start Ollama: boom", startFailureMessage("boom"))
        assertEquals("Could not start Ollama: boom", startFailureMessage("Could not start Ollama: boom"))
        assertEquals("Could not start Ollama: unknown error.", startFailureMessage("   "))
    }
}
