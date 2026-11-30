package de.aarondietz.localizepipe.onboarding

import com.intellij.openapi.util.SystemInfo
import de.aarondietz.localizepipe.LocalizePipeBundle.message

/** The machine the plugin is running on, as far as the install line is concerned. */
enum class Os { WINDOWS, MAC, LINUX, OTHER }

/**
 * What to do about Ollama that is missing or too old, in one line.
 *
 * One line, for the machine the user is actually on: printing Windows, macOS and Linux instructions
 * side by side makes a manual out of an instruction and buries the one that applies. The commands
 * are exact, because "download Ollama" without the URL is what sends people to the wrong page.
 */
object InstallGuide {
    const val DOWNLOAD_URL = "https://ollama.com/download"

    /** The address as it is written in the copy, which is also what becomes the link. */
    const val LINK_TEXT = "ollama.com/download"

    /** The exact command from the Linux line, kept here so the Copy button cannot drift from it. */
    const val LINUX_COMMAND = "curl -fsSL https://ollama.com/install.sh | sh"

    fun currentOs(): Os = when {
        SystemInfo.isWindows -> Os.WINDOWS
        SystemInfo.isMac -> Os.MAC
        SystemInfo.isLinux -> Os.LINUX
        else -> Os.OTHER
    }

    /** True when the line names a page worth clicking; the Linux line is a command, not a page. */
    fun hasLink(os: Os): Boolean = os != Os.LINUX

    /**
     * What the Copy button puts on the clipboard: the address on the platforms that need a download,
     * the command on Linux. Copying "Download the installer from ollama.com/download and run it."
     * would make the button useless.
     */
    fun copyTextFor(os: Os): String = if (os == Os.LINUX) LINUX_COMMAND else DOWNLOAD_URL

    /**
     * The sentence split around the address, so the address itself can be a link.
     *
     * Derived from the copy rather than written twice: a link and a paragraph that disagree about
     * the address is the drift the Copy button exists to prevent. When the sentence stops naming the
     * address the split yields [link] = null, and InstallGuideTest says so.
     */
    fun partsFor(os: Os): InstructionLine {
        val sentence = lineFor(os)
        val copy = copyTextFor(os)
        if (!hasLink(os)) {
            // The command is shown as code, not as prose: it is what the user types, and the sentence
            // around it is only the frame for it.
            val index = sentence.indexOf(LINUX_COMMAND)
            return InstructionLine(
                prefix = if (index < 0) sentence else sentence.substring(0, index).trimEnd(),
                link = null,
                suffix = "",
                copyText = copy,
                command = if (index < 0) null else LINUX_COMMAND,
            )
        }
        val index = sentence.indexOf(LINK_TEXT)
        if (index < 0) return InstructionLine(sentence, null, "", copy)
        return InstructionLine(
            prefix = sentence.substring(0, index),
            link = LINK_TEXT,
            suffix = sentence.substring(index + LINK_TEXT.length),
            copyText = copy,
        )
    }

    fun lineFor(os: Os): String = when (os) {
        Os.WINDOWS -> message("onboarding.target.installWindows")
        Os.MAC -> message("onboarding.target.installMac")
        Os.LINUX -> message("onboarding.target.installLinux")
        Os.OTHER -> message("onboarding.target.installOther")
    }
}

/** One instruction, split so the address can be a link. */
data class InstructionLine(
    val prefix: String,
    /** The clickable text, or null when the line is a command rather than a page. */
    val link: String?,
    val suffix: String,
    /** What the Copy button puts on the clipboard. */
    val copyText: String,
    /** The exact command, when the line is a command rather than an address. */
    val command: String? = null,
)
