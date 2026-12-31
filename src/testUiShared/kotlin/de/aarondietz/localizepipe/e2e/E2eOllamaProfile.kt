package de.aarondietz.localizepipe.e2e

import com.intellij.driver.client.Driver
import com.intellij.driver.sdk.ui.ui
import de.aarondietz.localizepipe.onboarding.TranslationSanity
import de.aarondietz.localizepipe.translation.TranslationOutputValidator
import org.junit.jupiter.api.Assertions.assertTrue
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.TimeUnit
import javax.xml.parsers.DocumentBuilderFactory
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

private fun failReal(message: String): Nothing = throw AssertionError(message)

interface E2eOllamaProfile : AutoCloseable {
    val mode: E2eOllamaMode
    val mockServer: MockOllamaServer? get() = null
    fun start()
    fun waitForPrerequisitesAnswering(driver: Driver, dialogTitle: String)
    fun waitForModelsPage(driver: Driver, dialogTitle: String)
    fun waitForOnboardingVerifyPassed(driver: Driver, dialogTitle: String)
    fun waitForToolWindowTranslated(projectDir: Path, driver: Driver)
    fun waitForSettingsTestSucceeded(driver: Driver)
    fun assertOnboardingTraffic()
    fun assertToolWindowTraffic()
    fun assertSettingsTraffic()
}

class MockOllamaProfile(
    private val test: BaseUiTest,
    configure: (MockOllamaServer) -> Unit = {},
) : E2eOllamaProfile {
    override val mode: E2eOllamaMode = E2eOllamaMode.MOCK
    private val server = MockOllamaServer().also(configure)
    override val mockServer: MockOllamaServer get() = server

    override fun start() {
        server.start()
        println("[e2e-mock-ollama] started on ${MockOllamaServer.DEFAULT_PORT}")
    }

    override fun close() {
        server.close()
    }

    override fun waitForPrerequisitesAnswering(driver: Driver, dialogTitle: String) {
        test.waitForDialogText(driver, dialogTitle, "Ollama 0.35.0 answering", 60.seconds)
    }

    override fun waitForModelsPage(driver: Driver, dialogTitle: String) {
        test.waitForCondition("model rows loaded from mock /api/tags", 60.seconds) {
            val texts = test.dialogTexts(driver, dialogTitle)
            texts.any { it == "TranslateGemma 12B" } &&
                texts.any { it == "Index-Translate 9B" } &&
                texts.count { it == "installed" || it == "not installed" } >= 2 &&
                texts.none { it == "checking…" }
        }
    }

    override fun waitForOnboardingVerifyPassed(driver: Driver, dialogTitle: String) {
        val passedPattern = Regex("""Into German, answered in \d+ s: Einstellungen""")
        test.waitForCondition("verification passed sentence", 90.seconds) {
            test.dialogTexts(driver, dialogTitle).any { passedPattern.containsMatchIn(it) }
        }
        val texts = test.dialogTexts(driver, dialogTitle)
        assertTrue(
            texts.none { it.startsWith("Not working yet:") },
            "Verification failure sentence must be absent after success: $texts",
        )
    }

    override fun waitForToolWindowTranslated(projectDir: Path, driver: Driver) {
        val valuesDe = UiTestFixtures.valuesDeFile(projectDir)
        test.waitForCondition("translated strings written to values-de/strings.xml", 120.seconds) {
            val text = runCatching { Files.readString(valuesDe, StandardCharsets.UTF_8) }.getOrDefault("")
            text.contains("Willkommen") &&
                text.contains("Speichern") &&
                text.contains("Abbrechen") &&
                text.contains("Einstellungen")
        }
    }

    override fun waitForSettingsTestSucceeded(driver: Driver) {
        test.waitForCondition("test translation succeeds with Einstellungen", 90.seconds) {
            runCatching {
                val statusLabel = driver.ui.x { byAccessibleName("LocalizePipe.Settings.TestStatus") }
                val resultArea = driver.ui.x { byAccessibleName("LocalizePipe.Settings.TestResult") }
                statusLabel.getAllTexts().any { it.text.contains("Test succeeded") } &&
                    resultArea.getAllTexts().any { it.text.contains("Einstellungen") }
            }.getOrDefault(false)
        }
        val status = driver.ui.x { byAccessibleName("LocalizePipe.Settings.TestStatus") }
        test.waitForText({ status }, "Test succeeded", 30.seconds)
        val result = driver.ui.x { byAccessibleName("LocalizePipe.Settings.TestResult") }
        test.waitForText({ result }, "Einstellungen", 30.seconds)
    }

    override fun assertOnboardingTraffic() {
        val paths = server.paths()
        assertTrue("/api/version" in paths, "Onboarding prerequisites must probe /api/version: $paths")
        assertTrue("/api/tags" in paths, "Onboarding models page must probe /api/tags: $paths")
        val translations = server.translationRequests()
        assertTrue(translations.isNotEmpty(), "Onboarding verification must issue a translation /api/generate request")
        assertTrue(
            translations.any { it.baseText == "Settings" },
            "Verification translation must carry the base text 'Settings': ${translations.map { it.baseText }}",
        )
    }

    override fun assertToolWindowTraffic() {
        val translations = server.translationRequests()
        assertTrue(translations.isNotEmpty(), "Tool-window translation must call /api/generate")
        val baseTexts = translations.mapNotNull { it.baseText }.toSet()
        assertTrue(
            baseTexts.containsAll(setOf("Welcome", "Save", "Cancel")),
            "Translation requests must cover the missing base texts: $baseTexts",
        )
        assertTrue("/api/tags" in server.paths(), "Translation must probe installed models via /api/tags")
    }

    override fun assertSettingsTraffic() {
        val translations = server.translationRequests()
        assertTrue(translations.isNotEmpty(), "Settings test translation must call /api/generate")
        assertTrue(
            translations.any { it.baseText == "Settings" },
            "Settings test translation must send base text Settings: ${translations.map { it.baseText }}",
        )
    }
}

class RealOllamaProfile(private val test: BaseUiTest) : E2eOllamaProfile {
    override val mode: E2eOllamaMode = E2eOllamaMode.REAL

    private var preflight: RealPreflightResult? = null
    private var preflightPassed: Boolean = false

    private val canonicalBySource = linkedMapOf(
        "Settings" to "Einstellungen",
        "Welcome" to "Willkommen",
        "Save" to "Speichern",
        "Cancel" to "Abbrechen",
    )

    private val singleRowTimeout: Duration =
        (RealOllamaPreflight.PRODUCT_TIMEOUT_SECONDS * (RealOllamaPreflight.RETRY_COUNT + 1) + 30L).seconds
    // Four rows can each consume timeout x (retries + one possible GPU->CPU fallback attempt).
    private val toolWindowRowTimeout: Duration =
        (RealOllamaPreflight.PRODUCT_TIMEOUT_SECONDS * (RealOllamaPreflight.RETRY_COUNT + 2) + 30L).seconds
    private val toolWindowTimeout: Duration = toolWindowRowTimeout * 4

    override fun start() {
        preflightPassed = false
        val result = RealOllamaPreflight.run()
        preflight = result
        preflightPassed = true
        println(
            "[e2e-real-ollama] preflight version=${result.version} tags=${result.tags.sorted()} " +
                "resolvedByFamily=${result.resolvedByFamily} settingsTestTag=${result.settingsTestTag} " +
                "psBefore=${result.loadedBefore} ramGb=${result.totalRamGb} freeDiskGb=${result.freeDiskGb} " +
                "requiredRamGb=${result.requiredRamGb} requiredDiskGb=${result.requiredDiskGb} " +
                "productTimeoutSeconds=${result.timeoutSeconds} retryCount=${result.retryCount}",
        )
    }

    override fun close() {
        if (!preflightPassed) return
        val result = preflight ?: return
        val failures = mutableListOf<String>()
        try {
            RealOllamaPreflight.Http(result.baseUrl).use { http ->
                val loaded = RealOllamaPreflight.fetchLoadedModelNames(http)
                val ownedLoaded = RealOllamaPreflight.selectTestOwnedLoadedTags(loaded, result.testOwnedTags)
                val unexpectedBefore = RealOllamaPreflight.unexpectedLoadedTags(loaded, result.testOwnedTags)
                if (unexpectedBefore.isNotEmpty()) {
                    failures += "Unexpected models were loaded and were NOT unloaded: $unexpectedBefore"
                }
                for (tag in ownedLoaded) {
                    runCatching { RealOllamaPreflight.unload(http, tag) }
                        .onFailure { failures += "Unload failed for test-owned '$tag': ${it.message}" }
                }
                var loadedAfter: List<String> = loaded
                if (ownedLoaded.isNotEmpty() && failures.isEmpty()) {
                    val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(60)
                    while (System.nanoTime() < deadline) {
                        loadedAfter = RealOllamaPreflight.fetchLoadedModelNames(http)
                        val unexpected = RealOllamaPreflight.unexpectedLoadedTags(loadedAfter, result.testOwnedTags)
                        if (unexpected.isNotEmpty()) {
                            failures += "Unexpected models remain loaded and were NOT unloaded: $unexpected"
                            break
                        }
                        if (RealOllamaPreflight.selectTestOwnedLoadedTags(loadedAfter, result.testOwnedTags).isEmpty()) {
                            break
                        }
                        TimeUnit.MILLISECONDS.sleep(500)
                    }
                    val remainingOwned =
                        RealOllamaPreflight.selectTestOwnedLoadedTags(loadedAfter, result.testOwnedTags)
                    if (remainingOwned.isNotEmpty()) {
                        failures += "Test-owned models still loaded after cleanup deadline: $remainingOwned"
                    }
                }
                println(
                    "[e2e-real-ollama] cleanup testOwnedTags=${result.testOwnedTags.sorted()} " +
                        "loadedBefore=${loaded} unloaded=${ownedLoaded.sorted()} loadedAfter=$loadedAfter " +
                        "failures=$failures",
                )
            }
        } catch (error: Throwable) {
            failures += "Cleanup HTTP/query failed: ${error.message ?: error.javaClass.simpleName}"
            println("[e2e-real-ollama] cleanup exception=$failures")
        }
        if (failures.isNotEmpty()) {
            throw AssertionError("Real Ollama cleanup failed: ${failures.joinToString(" | ")}")
        }
    }

    private fun requirePreflight(): RealPreflightResult =
        preflight ?: throw IllegalStateException("Real Ollama profile was not started")

    private fun normalizeForComparison(raw: String): String {
        var value = raw.replace("\r\n", "\n").replace('\r', '\n')
            .replace(Regex("""\s+"""), " ")
            .trim()
        val quotePairs = listOf(
            '"' to '"',
            '\'' to '\'',
            '“' to '”',
            '‘' to '’',
            '„' to '“',
            '«' to '»',
        )
        var changed = true
        while (changed) {
            changed = false
            for ((open, close) in quotePairs) {
                if (value.length >= 2 && value.startsWith(open) && value.endsWith(close)) {
                    value = value.substring(1, value.length - 1).trim()
                    changed = true
                }
            }
        }
        if (value.endsWith(".") || value.endsWith("!")) {
            value = value.dropLast(1).trim()
        }
        return value
    }

    private fun validateRealAnswer(source: String, raw: String, context: String): String {
        val trimmedForValidation = raw.trim()
        val normalized = normalizeForComparison(raw)
        val sanity = TranslationSanity.verifies(source, trimmedForValidation)
        val validation = TranslationOutputValidator.validate(source, trimmedForValidation)
        val expected = canonicalBySource[source]
        println(
            "[e2e-real-ollama] validation context=$context source='$source' " +
                "raw='${raw.replace("\n", "\\n")}' normalized='$normalized' expected='$expected' " +
                "sanity=$sanity validatorValid=${validation.isValid} errors=${validation.errors} " +
                "detail=${validation.detailMessage}",
        )
        if (!sanity || !validation.isValid) {
            failReal(
                "Real Ollama answer failed validity for $context: source='$source' raw='$raw' " +
                    "normalized='$normalized' sanity=$sanity validatorValid=${validation.isValid} " +
                    "errors=${validation.errors} detail=${validation.detailMessage}",
            )
        }
        if (expected == null || normalized != expected) {
            failReal(
                "Real Ollama answer mismatch for $context: source='$source' raw='$raw' " +
                    "normalized='$normalized' expected='$expected'",
            )
        }
        return normalized
    }

    override fun waitForPrerequisitesAnswering(driver: Driver, dialogTitle: String) {
        val expected = "Ollama ${requirePreflight().version} answering"
        try {
            test.waitForCondition("real Prerequisites version answer literal '$expected'", 60.seconds) {
                val texts = test.dialogTexts(driver, dialogTitle)
                val failure = texts.firstOrNull {
                    it.contains("too old") || it.startsWith("Nothing answers")
                }
                if (failure != null) {
                    failReal("Real Prerequisites page failed: $failure; expected '$expected'")
                }
                texts.any { it.contains(expected) }
            }
            val observed = test.dialogTexts(driver, dialogTitle).firstOrNull { it.contains(expected) }
            println("[e2e-real-ollama] prerequisitesObserved='$observed' expected='$expected'")
        } catch (error: AssertionError) {
            throw error
        } catch (error: Throwable) {
            throw AssertionError(
                "Prerequisites did not show '$expected'; last texts=${test.dialogTexts(driver, dialogTitle)}",
                error,
            )
        }
    }

    override fun waitForModelsPage(driver: Driver, dialogTitle: String) {
        try {
            test.waitForCondition("real model rows installed", 60.seconds) {
                val texts = test.dialogTexts(driver, dialogTitle)
                val hasNames = texts.any { it == "TranslateGemma 12B" } &&
                    texts.any { it == "Index-Translate 9B" }
                val installedCount = texts.count { it == "installed" || it.startsWith("installed · ") }
                hasNames && installedCount >= 2 && texts.none { it == "not installed" }
            }
            println("[e2e-real-ollama] modelsPage states=${test.dialogTexts(driver, dialogTitle).filter { it == "installed" || it.startsWith("installed ·") || it == "not installed" }}")
        } catch (error: AssertionError) {
            throw error
        } catch (error: Throwable) {
            throw AssertionError(
                "Models page did not show both required families installed; texts=${test.dialogTexts(driver, dialogTitle)}",
                error,
            )
        }
    }

    override fun waitForOnboardingVerifyPassed(driver: Driver, dialogTitle: String) {
        try {
            test.waitForCondition("real onboarding verification passed", singleRowTimeout) {
                val texts = test.dialogTexts(driver, dialogTitle)
                val failure = texts.firstOrNull { it.startsWith("Not working yet:") }
                if (failure != null) {
                    failReal("Real onboarding verification failed: $failure")
                }
                val answer = texts.firstNotNullOfOrNull { text ->
                    Regex("""Into German, answered in \d+ s: ([\s\S]*)""")
                        .find(text)?.groupValues?.get(1)
                }
                if (answer == null) {
                    false
                } else {
                    validateRealAnswer("Settings", answer, "onboarding-verify")
                    true
                }
            }
        } catch (error: AssertionError) {
            throw error
        } catch (error: Throwable) {
            throw AssertionError(
                "Real onboarding verification did not pass; last texts=${test.dialogTexts(driver, dialogTitle)}",
                error,
            )
        }
    }

    private fun parseStringsXml(raw: String): Map<String, String>? {
        return runCatching {
            val factory = DocumentBuilderFactory.newInstance()
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true)
            val document = factory.newDocumentBuilder()
                .parse(raw.byteInputStream(StandardCharsets.UTF_8))
            val result = linkedMapOf<String, String>()
            val nodes = document.getElementsByTagName("string")
            for (index in 0 until nodes.length) {
                val element = nodes.item(index) as? org.w3c.dom.Element ?: continue
                val name = element.getAttribute("name")
                if (name.isNotBlank()) result[name] = element.textContent.orEmpty()
            }
            result
        }.getOrNull()
    }

    override fun waitForToolWindowTranslated(projectDir: Path, driver: Driver) {
        val valuesDe = UiTestFixtures.valuesDeFile(projectDir)
        val sources = linkedMapOf(
            "welcome_message" to "Welcome",
            "action_save" to "Save",
            "action_cancel" to "Cancel",
            "dialog_title" to "Settings",
        )
        val lastTexts = mutableListOf<String>()
        try {
            test.waitForCondition("real tool-window translation values written and validated", toolWindowTimeout) {
                val texts = test.ideTexts(driver)
                lastTexts.clear()
                lastTexts += texts
                val rowError = texts.firstOrNull { it == "Error" }
                val statusError = texts.firstOrNull { it.startsWith("Status: Errors") }
                if (rowError != null || statusError != null) {
                    failReal(
                        "Real tool-window translation reported error state: rowError=$rowError " +
                            "statusError=$statusError recentTexts=${texts.takeLast(20)}\n" +
                            "IDE/plugin log tail:\n${test.ideLogTail()}",
                    )
                }
                val raw = runCatching { Files.readString(valuesDe, StandardCharsets.UTF_8) }.getOrNull()
                val map = raw?.let { parseStringsXml(it) } ?: return@waitForCondition false
                if (!sources.keys.all { map.containsKey(it) }) return@waitForCondition false
                for ((key, source) in sources) {
                    try {
                        validateRealAnswer(source, map.getValue(key), "toolwindow:$key")
                    } catch (error: AssertionError) {
                        throw AssertionError(
                            "${error.message}\nIDE/plugin log tail:\n${test.ideLogTail()}",
                            error,
                        )
                    }
                }
                true
            }
        } catch (error: AssertionError) {
            throw error
        } catch (error: Throwable) {
            throw AssertionError(
                "Real tool-window translation did not complete; lastTexts=${lastTexts.takeLast(25)}\n" +
                    "IDE/plugin log tail:\n${test.ideLogTail()}",
                error,
            )
        }
    }

    override fun waitForSettingsTestSucceeded(driver: Driver) {
        try {
            test.waitForCondition("real Settings Test translation succeeds", singleRowTimeout) {
                val statusTexts = runCatching {
                    driver.ui.x { byAccessibleName("LocalizePipe.Settings.TestStatus") }
                        .getAllTexts().map { it.text }.filter { it.isNotBlank() }
                }.getOrDefault(emptyList())
                val resultTexts = runCatching {
                    driver.ui.x { byAccessibleName("LocalizePipe.Settings.TestResult") }
                        .getAllTexts().map { it.text }.filter { it.isNotBlank() }
                }.getOrDefault(emptyList())
                val status = statusTexts.joinToString(" ")
                when {
                    status.isBlank() -> false
                    status.contains("Testing translation in background") -> false
                    status.contains("Test succeeded") -> {
                        val raw = resultTexts.joinToString("").trim()
                        if (raw.isBlank()) {
                            failReal("Real Settings Test reported Test succeeded but no result text was visible")
                        }
                        validateRealAnswer("Settings", raw, "settings-test")
                        true
                    }
                    else -> {
                        failReal(
                            "Real Settings Test failed: status='$status' result='${resultTexts.joinToString(" | ")}'",
                        )
                    }
                }
            }
        } catch (error: AssertionError) {
            throw error
        } catch (error: Throwable) {
            val status = runCatching {
                driver.ui.x { byAccessibleName("LocalizePipe.Settings.TestStatus") }
                    .getAllTexts().map { it.text }
            }.getOrDefault(emptyList())
            val result = runCatching {
                driver.ui.x { byAccessibleName("LocalizePipe.Settings.TestResult") }
                    .getAllTexts().map { it.text }
            }.getOrDefault(emptyList())
            throw AssertionError(
                "Real Settings Test did not succeed; status=$status result=$result",
                error,
            )
        }
    }

    override fun assertOnboardingTraffic() {
        println("[e2e-real-ollama] provider traffic assertions skipped (real mode has no request recording)")
    }

    override fun assertToolWindowTraffic() {
        println("[e2e-real-ollama] provider traffic assertions skipped (real mode has no request recording)")
    }

    override fun assertSettingsTraffic() {
        println("[e2e-real-ollama] provider traffic assertions skipped (real mode has no request recording)")
    }
}
