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
    fun currentOs(): Os = when {
        SystemInfo.isWindows -> Os.WINDOWS
        SystemInfo.isMac -> Os.MAC
        SystemInfo.isLinux -> Os.LINUX
        else -> Os.OTHER
    }

    fun lineFor(os: Os): String = when (os) {
        Os.WINDOWS -> message("onboarding.target.installWindows")
        Os.MAC -> message("onboarding.target.installMac")
        Os.LINUX -> message("onboarding.target.installLinux")
        Os.OTHER -> message("onboarding.target.installOther")
    }
}
