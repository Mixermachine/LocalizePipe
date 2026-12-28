package de.aarondietz.localizepipe.ollama

import java.io.IOException
import java.io.InputStreamReader
import java.io.Reader
import java.nio.charset.StandardCharsets
import java.nio.file.Path
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

/**
 * Minimal handle over a spawned process. Descendants are exposed as handles too so stopping a
 * process can clean up runner children (Ollama spawns inference runners) without relying on
 * platform-specific shell commands.
 */
interface OllamaProcessHandle {
    val pid: Long
    val isAlive: Boolean
    val exitCodeOrNull: Int?

    fun waitFor(timeoutMillis: Long): Boolean
    fun requestTerminate()
    fun forceKill()
    fun descendants(): List<OllamaProcessHandle>
    fun closeStreams() {}
}

interface OllamaProcessRunner {
    fun start(
        command: List<String>,
        environment: Map<String, String>,
        workingDir: Path?,
        onLine: (String) -> Unit,
    ): OllamaProcessHandle
}

internal class SystemOllamaProcessRunner : OllamaProcessRunner {
    override fun start(
        command: List<String>,
        environment: Map<String, String>,
        workingDir: Path?,
        onLine: (String) -> Unit,
    ): OllamaProcessHandle {
        require(command.isNotEmpty()) { "command must not be empty" }
        val builder = ProcessBuilder(command)
        builder.redirectErrorStream(true)
        if (workingDir != null) {
            builder.directory(workingDir.toFile())
        }
        builder.environment().putAll(environment)
        val process = builder.start()
        val handle = ProcessHandleWrapper(process)
        val reader = Thread({
            try {
                InputStreamReader(process.inputStream, StandardCharsets.UTF_8).use { input ->
                    val lines = BoundedLineReader(input, MAX_LOG_LINE_CHARS)
                    while (true) {
                        val line = runCatching { lines.readLine() }.getOrNull() ?: break
                        if (line.isNotEmpty()) runCatching { onLine(line) }
                    }
                }
            } catch (_: IOException) {
                // The stream closes when the process exits or streams are closed on stop.
            }
        }, "LocalizePipe-Ollama-log-reader")
        reader.isDaemon = true
        reader.start()
        return handle
    }
}

internal const val MAX_LOG_LINE_CHARS = 8 * 1024

/** Reads lines without ever buffering more than [maxChars] per emitted chunk. */
internal class BoundedLineReader(
    private val reader: Reader,
    private val maxChars: Int = MAX_LOG_LINE_CHARS,
) {
    private var pending: Int = NONE

    fun readLine(): String? {
        val builder = StringBuilder(minOf(maxChars, 256))
        var code = nextCode()
        while (code != -1) {
            when {
                code == '\n'.code -> return builder.toString().trimEnd('\r')
                builder.length >= maxChars -> {
                    pending = code
                    return builder.toString()
                }
                else -> {
                    builder.append(code.toInt().toChar())
                    code = nextCode()
                }
            }
        }
        return if (builder.isEmpty()) null else builder.toString().trimEnd('\r')
    }

    private fun nextCode(): Int {
        val stored = pending
        if (stored != NONE) {
            pending = NONE
            return stored
        }
        return reader.read()
    }

    private companion object {
        const val NONE = -2
    }
}

internal class ProcessHandleWrapper(private val process: Process) : OllamaProcessHandle {
    override val pid: Long = runCatching { process.pid() }.getOrDefault(-1L)

    override val isAlive: Boolean
        get() = runCatching { process.isAlive }.getOrDefault(false)

    override val exitCodeOrNull: Int?
        get() = runCatching { process.exitValue() }.getOrNull()

    override fun waitFor(timeoutMillis: Long): Boolean =
        runCatching { process.waitFor(timeoutMillis.coerceAtLeast(0L), TimeUnit.MILLISECONDS) }.getOrDefault(false)

    override fun requestTerminate() {
        runCatching { process.destroy() }
    }

    override fun forceKill() {
        runCatching { process.destroyForcibly() }
    }

    override fun descendants(): List<OllamaProcessHandle> {
        return runCatching {
            process.toHandle().descendants().map { NativeProcessHandle(it) }.toList()
        }.getOrDefault(emptyList())
    }

    override fun closeStreams() {
        runCatching { process.inputStream.close() }
        runCatching { process.outputStream.close() }
        runCatching { process.errorStream.close() }
    }
}

internal class NativeProcessHandle(private val handle: ProcessHandle) : OllamaProcessHandle {
    override val pid: Long = handle.pid()

    override val isAlive: Boolean
        get() = runCatching { handle.isAlive }.getOrDefault(false)

    override val exitCodeOrNull: Int? = null

    override fun waitFor(timeoutMillis: Long): Boolean {
        return try {
            handle.onExit().get(timeoutMillis.coerceAtLeast(0L), TimeUnit.MILLISECONDS)
            true
        } catch (_: TimeoutException) {
            false
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
            false
        } catch (_: Exception) {
            !isAlive
        }
    }

    override fun requestTerminate() {
        runCatching { handle.destroy() }
    }

    override fun forceKill() {
        runCatching { handle.destroyForcibly() }
    }

    override fun descendants(): List<OllamaProcessHandle> =
        runCatching { handle.descendants().map { NativeProcessHandle(it) }.toList() }.getOrDefault(emptyList())

    override fun closeStreams() = Unit
}

/**
 * Terminate a process and every descendant captured before stopping it. Bounded: graceful phase
 * first, then force-kill for anything still alive. Never throws: cleanup must not mask the
 * original failure and must not prevent IDE shutdown.
 */
fun terminateProcessTree(
    root: OllamaProcessHandle,
    gracefulMs: Long = 1500L,
    forceWaitMs: Long = 1000L,
) {
    val descendants = runCatching { root.descendants() }.getOrDefault(emptyList())
    val all = (descendants + root).distinctBy { it.pid }

    // Stop descendants first so a parent disappearing cannot orphan/re-parent them before the
    // request reaches them. On Windows Process.destroy() terminates the process directly; on Unix
    // it is SIGTERM and may be handled gracefully.
    descendants.asReversed().forEach { runCatching { it.requestTerminate() } }
    runCatching { root.requestTerminate() }

    val gracefulDeadline = System.nanoTime() + gracefulMs.coerceAtLeast(0L) * 1_000_000L
    for (handle in all) {
        if (!runCatching { handle.isAlive }.getOrDefault(false)) continue
        val remaining = (gracefulDeadline - System.nanoTime()) / 1_000_000L
        if (remaining > 0L) {
            runCatching { handle.waitFor(remaining) }
        }
    }

    val stillAlive = runCatching { root.descendants() }.getOrDefault(emptyList()) + descendants + root
    val remainingHandles = stillAlive.distinctBy { it.pid }
        .filter { runCatching { it.isAlive }.getOrDefault(false) }
    // Descendants first, root last.
    remainingHandles.sortedBy { if (it.pid == root.pid) 1 else 0 }.forEach { handle ->
        runCatching { handle.forceKill() }
    }

    val forceDeadline = System.nanoTime() + forceWaitMs.coerceAtLeast(0L) * 1_000_000L
    for (handle in remainingHandles) {
        if (!runCatching { handle.isAlive }.getOrDefault(false)) continue
        val remaining = (forceDeadline - System.nanoTime()) / 1_000_000L
        if (remaining > 0L) {
            runCatching { handle.waitFor(remaining) }
        }
    }

    all.forEach { handle -> runCatching { handle.closeStreams() } }
}
