package de.aarondietz.localizepipe.e2e

import java.awt.Rectangle
import java.util.Base64
import java.util.concurrent.TimeUnit

/**
 * Raises a titled window of this test's IDE to the OS foreground.
 *
 * Driver's component clicks are real desktop mouse events. On a developer desktop another
 * application can sit above the IDE even after the driver calls Window.toFront(); Windows then
 * delivers the click to the covering window. Windows uses a native window-activation helper;
 * Linux CI uses xdotool under Xvfb/openbox because project-open can steal focus from a modal
 * dialog after it is shown (keyboard events then go to the main editor instead of the dialog).
 * Other platforms remain a no-op.
 */
internal object WindowActivation {
    private val isWindows: Boolean =
        System.getProperty("os.name", "").startsWith("Windows", ignoreCase = true)
    private val isLinux: Boolean =
        System.getProperty("os.name", "").startsWith("Linux", ignoreCase = true)

    /**
     * Bounds of the current foreground window, but only when it belongs to the IDEA process.
     * Used on Windows to crop full-screen captures to the active IDE window/dialog so an
     * unrelated always-on-top desktop window in the margins never pollutes screenshot evidence.
     * Returns null outside Windows or when the foreground window is not IDEA.
     */
    fun foregroundWindowBounds(): Rectangle? {
        if (!isWindows) return null
        val encoded = Base64.getEncoder()
            .encodeToString("$BOUNDS_SCRIPT\n".toByteArray(Charsets.UTF_16LE))
        val process = ProcessBuilder(
            "powershell.exe",
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-EncodedCommand",
            encoded,
        ).apply {
            redirectErrorStream(true)
        }.start()
        if (!process.waitFor(10, TimeUnit.SECONDS)) {
            process.destroyForcibly()
            return null
        }
        if (process.exitValue() != 0) return null
        val line = process.inputStream.bufferedReader().use { it.readText() }
            .lines()
            .firstOrNull { it.trim().matches(Regex("-?\\d+,-?\\d+,\\d+,\\d+")) }
            ?.trim()
            ?: return null
        val parts = line.split(",").mapNotNull { it.toIntOrNull() }
        if (parts.size != 4 || parts[2] <= 0 || parts[3] <= 0) return null
        return Rectangle(parts[0], parts[1], parts[2], parts[3])
    }

    fun activate(title: String): Boolean {
        if (isWindows) return activateWindows(title)
        if (isLinux) return activateLinux(title)
        return true
    }

    private fun activateWindows(title: String): Boolean {
        val encoded = Base64.getEncoder()
            .encodeToString("$ACTIVATE_SCRIPT\n".toByteArray(Charsets.UTF_16LE))
        val process = ProcessBuilder(
            "powershell.exe",
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-EncodedCommand",
            encoded,
        ).apply {
            environment()["LOCALIZEPIPE_ACTIVATE_TITLE"] = title
            redirectErrorStream(true)
        }.start()
        if (!process.waitFor(15, TimeUnit.SECONDS)) {
            process.destroyForcibly()
            return false
        }
        val output = process.inputStream.bufferedReader().use { it.readText() }
        val confirmed = process.exitValue() == 0 && output.lines().any { it.trim() == "True" }
        if (!confirmed) {
            System.err.println(
                "[e2e] activate '$title' failed (exit=${process.exitValue()}): ${output.take(500)}",
            )
        }
        return confirmed
    }

    private fun activateLinux(title: String): Boolean {
        if (!commandAvailable("xdotool", "--version") || !commandAvailable("wmctrl", "-l")) {
            System.err.println("[e2e] xdotool and wmctrl are required for Linux window activation")
            return false
        }
        // wmctrl lists WM-managed client windows only, avoiding the Openbox frame window that can
        // share the same X11 title and would steal activation without focusing the Java dialog.
        val clientWindows = wmctrlWindows()
        val exact = clientWindows.filter { it.second == title }
        val matches = exact.ifEmpty { clientWindows.filter { it.second.contains(title) } }
        if (matches.isEmpty()) {
            System.err.println(
                "[e2e] activate '$title' failed on Linux: matching wmctrl clients=" +
                    clientWindows.joinToString(", ") { "${it.first}:${it.second}" },
            )
            return false
        }
        val targetHex = matches.last().first
        val targetDecimal = targetHex.removePrefix("0x").toLongOrNull(16)?.toString()
        if (targetDecimal == null) {
            System.err.println("[e2e] activate '$title' failed on Linux: invalid window id $targetHex")
            return false
        }
        // EWMH activation through wmctrl focuses the client window at both X and Java levels;
        // raw xdotool windowfocus on the target destroys Java's focusedWindow on Linux, so never
        // use it. When X focus already sits on the target but Java activeWindow is still the main
        // IDE frame, wmctrl -a is a no-op; briefly focusing another client forces a fresh FocusIn
        // on the target when wmctrl re-activates it. Verified locally under Xvfb + openbox.
        val otherClient = clientWindows
            .mapNotNull { (hex, _) -> hex.removePrefix("0x").toLongOrNull(16)?.toString() }
            .firstOrNull { it != targetDecimal }
        if (otherClient != null) {
            runXdotool("windowfocus", otherClient)
        }
        repeat(10) {
            runCommand("wmctrl", "-i", "-a", targetHex)
            val focusId = runXdotool("getwindowfocus")?.trim()
            if (focusId == targetDecimal) return true
            Thread.sleep(120)
        }
        val focusId = runXdotool("getwindowfocus")?.trim()
        System.err.println(
            "[e2e] activate '$title' failed on Linux: target=$targetDecimal inputFocus=$focusId " +
                "clients=" + clientWindows.joinToString(", ") { "${it.first}:${it.second}" },
        )
        return false
    }

    /** Returns (hex window id, title) for WM-managed client windows from `wmctrl -lp`. */
    private fun wmctrlWindows(): List<Pair<String, String>> =
        runCommand("wmctrl", "-lp")
            ?.lines()
            ?.mapNotNull { line ->
                WMCTRL_LINE.matchEntire(line)?.let { match ->
                    match.groupValues[1] to match.groupValues[2].trim()
                }
            }
            .orEmpty()

    private fun commandAvailable(vararg command: String): Boolean =
        runCatching {
            val process = ProcessBuilder(*command).redirectErrorStream(true).start()
            val finished = process.waitFor(5, TimeUnit.SECONDS)
            if (!finished) process.destroyForcibly()
            finished && process.exitValue() == 0
        }.getOrDefault(false)

    private fun runXdotool(vararg args: String): String? = runCommand("xdotool", *args)

    private fun runCommand(vararg command: String): String? = runCatching {
        val process = ProcessBuilder(*command).redirectErrorStream(true).start()
        val finished = process.waitFor(5, TimeUnit.SECONDS)
        if (!finished) {
            process.destroyForcibly()
            return@runCatching null
        }
        val output = process.inputStream.bufferedReader().use { it.readText() }
        if (process.exitValue() == 0) output else null
    }.getOrNull()

    private val WMCTRL_LINE = Regex("^\\s*(0x[0-9a-fA-F]+)\\s+\\S+\\s+\\d+\\s+\\S+\\s+(.*)$")

    private const val DOLLAR = "$"
    private val ACTIVATE_SCRIPT = """
        ${DOLLAR}ProgressPreference = "SilentlyContinue"
        Add-Type -TypeDefinition @'
        using System;
        using System.Text;
        using System.Runtime.InteropServices;
        public static class LocalizePipeWindowActivation {
            private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
            [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);
            [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowTextLength(IntPtr hWnd);
            [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
            [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hWnd);
            [DllImport("user32.dll")] private static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);
            [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr hWnd);
            [DllImport("user32.dll")] private static extern bool BringWindowToTop(IntPtr hWnd);
            [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
            [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
            [DllImport("user32.dll")] private static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
            [DllImport("kernel32.dll")] private static extern uint GetCurrentThreadId();
            [DllImport("user32.dll")] private static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
            [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
            private static string ReadTitle(IntPtr hWnd) {
                int length = GetWindowTextLength(hWnd);
                if (length <= 0) return "";
                StringBuilder sb = new StringBuilder(length + 1);
                GetWindowText(hWnd, sb, sb.Capacity);
                return sb.ToString();
            }
            private static bool IsIdeaProcess(uint pid) {
                try {
                    return System.Diagnostics.Process.GetProcessById((int)pid).ProcessName.StartsWith("idea", StringComparison.OrdinalIgnoreCase);
                } catch {
                    return false;
                }
            }
            public static bool Activate(string title) {
                IntPtr target = IntPtr.Zero;
                EnumWindows(delegate(IntPtr hWnd, IntPtr lParam) {
                    if (!IsWindowVisible(hWnd)) return true;
                    string t = ReadTitle(hWnd);
                    if (t.Length == 0) return true;
                    if (t == title || t.Contains(title)) {
                        uint windowPid;
                        GetWindowThreadProcessId(hWnd, out windowPid);
                        if (!IsIdeaProcess(windowPid)) return true;
                        target = hWnd;
                        return false;
                    }
                    return true;
                }, IntPtr.Zero);
                if (target == IntPtr.Zero) return false;
                ShowWindowAsync(target, 9);
                keybd_event(0x12, 0, 0, UIntPtr.Zero);
                keybd_event(0x12, 0, 2, UIntPtr.Zero);
                IntPtr foreground = GetForegroundWindow();
                uint ignored;
                uint foregroundThread = GetWindowThreadProcessId(foreground, out ignored);
                uint targetPid;
                uint targetThread = GetWindowThreadProcessId(target, out targetPid);
                uint currentThread = GetCurrentThreadId();
                AttachThreadInput(currentThread, foregroundThread, true);
                AttachThreadInput(currentThread, targetThread, true);
                // Keep the target above the developer's foreground terminal for the rest of
                // this short-lived test; removing TOPMOST lets that terminal cover the click
                // target again before Robot dispatches the mouse event.
                SetWindowPos(target, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040);
                BringWindowToTop(target);
                SetForegroundWindow(target);
                AttachThreadInput(currentThread, targetThread, false);
                AttachThreadInput(currentThread, foregroundThread, false);
                return true;
            }
        }
        '@
        [LocalizePipeWindowActivation]::Activate(${DOLLAR}Env:LOCALIZEPIPE_ACTIVATE_TITLE)
    """.trimIndent()

    private val BOUNDS_SCRIPT = """
        ${DOLLAR}ProgressPreference = "SilentlyContinue"
        Add-Type -TypeDefinition @'
        using System;
        using System.Runtime.InteropServices;
        public static class LocalizePipeForegroundBounds {
            [StructLayout(LayoutKind.Sequential)]
            public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
            [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
            [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
            [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
            private static bool IsIdeaProcess(uint pid) {
                try {
                    return System.Diagnostics.Process.GetProcessById((int)pid).ProcessName.StartsWith("idea", StringComparison.OrdinalIgnoreCase);
                } catch {
                    return false;
                }
            }
            public static string Bounds() {
                IntPtr h = GetForegroundWindow();
                uint pid;
                GetWindowThreadProcessId(h, out pid);
                if (!IsIdeaProcess(pid)) return "";
                RECT r;
                if (!GetWindowRect(h, out r)) return "";
                return r.Left + "," + r.Top + "," + (r.Right - r.Left) + "," + (r.Bottom - r.Top);
            }
        }
        '@
        [LocalizePipeForegroundBounds]::Bounds()
    """.trimIndent()
}
