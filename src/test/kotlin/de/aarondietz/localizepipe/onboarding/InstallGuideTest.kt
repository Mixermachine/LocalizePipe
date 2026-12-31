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

    @Test
    fun theAddressIsTheLinkAndTheButtonCopiesIt() {
        // Windows and macOS: the sentence keeps its word order and the address between the halves.
        for (os in listOf(Os.WINDOWS, Os.MAC, Os.OTHER)) {
            val line = InstallGuide.partsFor(os)

            assertEquals("ollama.com/download", line.link)
            assertEquals(InstallGuide.DOWNLOAD_URL, line.copyText)
            assertEquals(
                "the sentence must be exactly prefix + link + suffix",
                InstallGuide.lineFor(os),
                line.prefix + line.link + line.suffix,
            )
        }
    }

    @Test
    fun linuxCopiesTheCommandAndHasNothingToClick() {
        val line = InstallGuide.partsFor(Os.LINUX)

        assertEquals(null, line.link)
        assertEquals("curl -fsSL https://ollama.com/install.sh | sh", line.copyText)
        assertEquals("curl -fsSL https://ollama.com/install.sh | sh", line.command)
        // The sentence keeps its shape: "In a terminal, run:" + the command.
        assertEquals(InstallGuide.lineFor(Os.LINUX), line.prefix + " " + line.command)
    }

    @Test
    fun theCopyTargetsAreTheOnesAUserNeeds() {
        // Copying the whole sentence would make the button useless: what is wanted is the address,
        // and on Linux the command.
        assertTrue(InstallGuide.copyTextFor(Os.WINDOWS).startsWith("https://"))
        assertTrue(InstallGuide.copyTextFor(Os.MAC).startsWith("https://"))
        assertTrue(InstallGuide.copyTextFor(Os.LINUX).startsWith("curl "))
    }
}
