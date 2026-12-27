package de.aarondietz.localizepipe.e2e

import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/**
 * Negative proof for Starter's fail-on-IDE-exception wiring on each target. Calling the installed
 * CIServer's reportTestFailure (the same entry point Starter uses when an IDE SEVERE is reported
 * in the Starters log watcher) must invoke JUnit's failure path and throw AssertionError; a silent
 * override would let the probe return normally and fail this assertion.
 */
class IdeFailureReportingProofTest {
    @Test
    fun targetCisServerOverrideFailsTheTestWhenIdeErrorIsReported() {
        val failure = assertThrows(AssertionError::class.java) {
            TargetIdeAdapter.reportSyntheticIdeFailureForTest("synthetic IDE SEVERE proof")
        }
        val message = failure.message.orEmpty()
        assertTrue(
            message.contains("IDE reported a failure") && message.contains("synthetic IDE SEVERE proof"),
            "CIServer failure must route through JUnit fail with diagnostics: $message",
        )
    }
}
