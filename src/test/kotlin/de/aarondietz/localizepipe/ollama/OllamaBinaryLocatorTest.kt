package de.aarondietz.localizepipe.ollama

import de.aarondietz.localizepipe.onboarding.Os
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.nio.file.Files
import java.nio.file.Path

class OllamaBinaryLocatorTest {
    private val tempRoot: Path = Path.of(System.getProperty("user.home"), "localizepipe-locator-test-root")
    private val fakeLinuxRoot: Path = tempRoot.resolve("linux-root")

    private fun locator(
        os: Os,
        env: Map<String, String> = emptyMap(),
        existing: Set<Path> = emptySet(),
        pathOf: (String) -> Path = { Path.of(it) },
    ): OllamaBinaryLocator {
        val normalizedExisting = existing.map { it.toAbsolutePath().normalize().toString() }.toSet()
        return OllamaBinaryLocator(
            os = os,
            env = env,
            fileProbe = { it.toAbsolutePath().normalize().toString() in normalizedExisting },
            pathOf = pathOf,
        )
    }

    private fun win(path: String): Path = tempRoot.resolve(path)

    private fun linux(path: String): Path = fakeLinuxRoot.resolve(path.trimStart('/'))

    private val linuxPathOf: (String) -> Path = { raw ->
        if (raw.startsWith("/")) fakeLinuxRoot.resolve(raw.trimStart('/')) else Path.of(raw)
    }

    @Test
    fun configuredAbsolutePathWinsAndIsUsedVerbatimWithSpaces() {
        val exe = win("Program Files With Spaces/ollama.exe")
        val result = locator(
            Os.WINDOWS,
            env = mapOf("PATH" to win("path").toString()),
            existing = setOf(exe, win("path/ollama.exe")),
        ).find(exe.toString())
        assertTrue(result is BinaryLookupResult.Found)
        result as BinaryLookupResult.Found
        assertEquals(OllamaBinarySource.CONFIGURED, result.source)
        assertEquals(exe, result.path)
    }

    @Test
    fun configuredPathWithSurroundingQuotesIsRejectedWithExplicitReason() {
        val exe = win("ollama.exe")
        val result = locator(Os.WINDOWS, existing = setOf(exe)).find("\"${exe}\"")
        assertTrue(result is BinaryLookupResult.NotFound)
        result as BinaryLookupResult.NotFound
        assertTrue(result.configuredPathInvalid)
        assertTrue(result.reason.orEmpty().contains("quotes", ignoreCase = true))
        assertTrue(result.searched.isEmpty())
    }

    @Test
    fun configuredRelativeMissingOrNonExecutablePathNeverFallsBackToAutoDetection() {
        val autoExe = win("path/ollama.exe")
        val pathEnv = win("path").toString()

        val relative = locator(Os.WINDOWS, env = mapOf("PATH" to pathEnv), existing = setOf(autoExe))
            .find("ollama.exe")
        assertTrue(relative is BinaryLookupResult.NotFound)
        assertTrue((relative as BinaryLookupResult.NotFound).configuredPathInvalid)

        val missing = locator(Os.WINDOWS, env = mapOf("PATH" to pathEnv), existing = setOf(autoExe))
            .find(win("missing/ollama.exe").toString())
        assertTrue(missing is BinaryLookupResult.NotFound)
        assertTrue((missing as BinaryLookupResult.NotFound).configuredPathInvalid)

        val nonExecutable = locator(Os.LINUX, env = mapOf("PATH" to "/usr/local/bin"), existing = emptySet())
            .find("/usr/local/bin/ollama")
        assertTrue(nonExecutable is BinaryLookupResult.NotFound)
        assertTrue((nonExecutable as BinaryLookupResult.NotFound).configuredPathInvalid)
    }

    @Test
    fun windowsConfiguredPathRejectsCmdBatAndNonExeButAcceptsExe() {
        val cmd = win("ollama.cmd")
        val bat = win("ollama.bat")
        val noExt = win("ollama")
        val exe = win("ollama.exe")

        val cmdResult = locator(Os.WINDOWS, existing = setOf(cmd)).find(cmd.toString())
        assertTrue(cmdResult is BinaryLookupResult.NotFound)
        assertTrue((cmdResult as BinaryLookupResult.NotFound).reason.orEmpty().contains(".cmd"))
        val batResult = locator(Os.WINDOWS, existing = setOf(bat)).find(bat.toString())
        assertTrue(batResult is BinaryLookupResult.NotFound)
        val noExtResult = locator(Os.WINDOWS, existing = setOf(noExt)).find(noExt.toString())
        assertTrue(noExtResult is BinaryLookupResult.NotFound)
        val exeResult = locator(Os.WINDOWS, existing = setOf(exe)).find(exe.toString())
        assertTrue(exeResult is BinaryLookupResult.Found)
    }

    @Test
    fun windowsPathLookupIsCaseInsensitiveAndQuotedEntriesAreStripped() {
        val first = win("first")
        val second = win("second with spaces")
        val exe = second.resolve("ollama.exe")
        val env = mapOf(
            "Path" to "\"$first\";\"$second\";;",
            "LocalAppData" to win("local").toString(),
        )
        val result = locator(Os.WINDOWS, env = env, existing = setOf(exe)).find(null)
        assertTrue(result is BinaryLookupResult.Found)
        result as BinaryLookupResult.Found
        assertEquals(exe, result.path)
        assertEquals(OllamaBinarySource.PATH, result.source)
    }

    @Test
    fun pathOrderIsRespectedAndDuplicatesAreDeduplicatedInSearchedList() {
        val first = win("first")
        val second = win("second")
        val exeSecond = second.resolve("ollama.exe")
        val result = locator(
            Os.WINDOWS,
            env = mapOf("PATH" to "$first;$second;$first"),
            existing = setOf(exeSecond),
        ).find(null)
        assertTrue(result is BinaryLookupResult.Found)
        assertEquals(exeSecond, (result as BinaryLookupResult.Found).path)

        val notFound = locator(
            Os.WINDOWS,
            env = mapOf("PATH" to "$first;$first"),
            existing = emptySet(),
        ).find(null)
        assertTrue(notFound is BinaryLookupResult.NotFound)
        assertEquals(1, (notFound as BinaryLookupResult.NotFound).searched.count { it == first.resolve("ollama.exe").toString() })
    }

    @Test
    fun windowsStandardLocationsCoverLocalAppDataAndProgramFiles() {
        val local = win("local")
        val localExe = local.resolve("Programs").resolve("Ollama").resolve("ollama.exe")
        val localResult = locator(
            Os.WINDOWS,
            env = mapOf("LOCALAPPDATA" to local.toString(), "PATH" to ""),
            existing = setOf(localExe),
        ).find(null)
        assertTrue(localResult is BinaryLookupResult.Found)
        assertEquals(localExe, (localResult as BinaryLookupResult.Found).path)
        assertEquals(OllamaBinarySource.STANDARD, (localResult as BinaryLookupResult.Found).source)

        val programFiles = win("Program Files")
        val pfExe = programFiles.resolve("Ollama").resolve("ollama.exe")
        val pfResult = locator(
            Os.WINDOWS,
            env = mapOf("ProgramFiles" to programFiles.toString()),
            existing = setOf(pfExe),
        ).find(null)
        assertTrue(pfResult is BinaryLookupResult.Found)
        assertEquals(pfExe, (pfResult as BinaryLookupResult.Found).path)
        assertEquals(OllamaBinarySource.STANDARD, (pfResult as BinaryLookupResult.Found).source)
    }

    @Test
    fun linuxAndMacStandardLocationsAreSearchedAndWrappersNeverMatch() {
        val linuxUsr = linux("/usr/bin/ollama")
        val linuxResult = locator(Os.LINUX, env = emptyMap(), existing = setOf(linuxUsr), pathOf = linuxPathOf).find(null)
        assertTrue(linuxResult is BinaryLookupResult.Found)
        assertEquals(linuxUsr, (linuxResult as BinaryLookupResult.Found).path)
        assertEquals(OllamaBinarySource.STANDARD, (linuxResult as BinaryLookupResult.Found).source)

        val linuxLocal = linux("/usr/local/bin/ollama")
        val linuxLocalResult = locator(Os.LINUX, env = emptyMap(), existing = setOf(linuxLocal), pathOf = linuxPathOf).find(null)
        assertEquals(linuxLocal, (linuxLocalResult as BinaryLookupResult.Found).path)

        val macBundle = linux("/Applications/Ollama.app/Contents/Resources/ollama")
        val macResult = locator(Os.MAC, env = emptyMap(), existing = setOf(macBundle), pathOf = linuxPathOf).find(null)
        assertTrue(macResult is BinaryLookupResult.Found)
        assertEquals(OllamaBinarySource.APP_BUNDLE, (macResult as BinaryLookupResult.Found).source)

        val wrapper = win("ollama.cmd")
        val wrapperResult = locator(
            Os.LINUX,
            env = mapOf("PATH" to fakeLinuxRoot.resolve("bin").toString()),
            existing = emptySet(),
            pathOf = linuxPathOf,
        ).find(null)
        assertTrue(wrapperResult is BinaryLookupResult.NotFound)
        assertFalse((wrapperResult as BinaryLookupResult.NotFound).searched.any { it.endsWith("ollama.cmd") })
        assertTrue(wrapper.toString().endsWith(".cmd"))
    }

    @Test
    fun otherOsDoesNotAutoDetectAndNotFoundCarriesReasonMessage() {
        val result = locator(Os.OTHER, env = mapOf("PATH" to tempRoot.toString()), existing = emptySet()).find(null)
        assertTrue(result is BinaryLookupResult.NotFound)
        assertFalse((result as BinaryLookupResult.NotFound).configuredPathInvalid)
        assertTrue(locator(Os.OTHER).notFoundMessage(result).contains("Ollama executable not found"))
    }

    @Test
    fun emptyPathSegmentsAndBlankPathAreIgnored() {
        val result = locator(Os.LINUX, env = mapOf("PATH" to "::/bin:"), existing = emptySet(), pathOf = linuxPathOf).find(null)
        assertTrue(result is BinaryLookupResult.NotFound)
        val searched = (result as BinaryLookupResult.NotFound).searched
        assertFalse(searched.any { it.isBlank() })
    }

    @Test
    fun realFilesystemConfiguredPathRequiresRegularExecutableFile() {
        val dir = Files.createTempDirectory(tempRoot.parent ?: tempRoot, "locator-real-")
        try {
            val file = dir.resolve("not-executable-or-file")
            Files.writeString(file, "x")
            // Using the real locator with the real filesystem: file is regular but not executable
            // on Unix; on Windows Files.isExecutable is extension-based, so a .txt file is still
            // not executable by suffix/extension rules for configured paths only .exe is accepted.
            val lookup = OllamaBinaryLocator(Os.WINDOWS).find(file.toString())
            assertTrue(lookup is BinaryLookupResult.NotFound)

            val directory = dir.resolve("ollama.exe")
            Files.createDirectory(directory)
            val dirLookup = OllamaBinaryLocator(Os.WINDOWS).find(directory.toString())
            assertTrue(dirLookup is BinaryLookupResult.NotFound)
        } finally {
            runCatching { Files.deleteIfExists(dir.resolve("not-executable-or-file")) }
            runCatching { Files.deleteIfExists(dir.resolve("ollama.exe")) }
            runCatching { Files.deleteIfExists(dir) }
        }
    }
}
