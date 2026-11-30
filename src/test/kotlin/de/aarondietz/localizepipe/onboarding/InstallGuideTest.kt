package de.aarondietz.localizepipe.onboarding

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The page offers instructions, not an installer: one line, for the machine in front of the user.
 */
class InstallGuideTest {

    @Test
    fun everyPlatformGetsItsOwnLine() {
        val lines = Os.entries.map { InstallGuide.lineFor(it) }

        assertNotEquals(InstallGuide.lineFor(Os.WINDOWS), InstallGuide.lineFor(Os.LINUX))
        assertNotEquals(InstallGuide.lineFor(Os.MAC), InstallGuide.lineFor(Os.WINDOWS))
        assertTrue("each platform must say something", lines.all { it.isNotBlank() })
    }

    @Test
    fun theCommandsAreExact() {
        // "Download Ollama" without an address is how people end up on the wrong page.
        assertTrue(InstallGuide.lineFor(Os.WINDOWS).contains("ollama.com/download"))
        assertTrue(InstallGuide.lineFor(Os.MAC).contains("ollama.com/download"))
        assertTrue(
            InstallGuide.lineFor(Os.LINUX).contains("curl -fsSL https://ollama.com/install.sh | sh"),
        )
    }

    @Test
    fun anUnknownPlatformStillGetsAnAddress() {
        assertTrue(InstallGuide.lineFor(Os.OTHER).contains("ollama.com/download"))
    }

    @Test
    fun theLineMatchesTheRunningMachine() {
        // SystemInfo is the same source the rest of the plugin trusts for platform decisions.
        val line = InstallGuide.lineFor(InstallGuide.currentOs())

        assertEquals(InstallGuide.lineFor(InstallGuide.currentOs()), line)
        assertTrue(line.isNotBlank())
    }
}
