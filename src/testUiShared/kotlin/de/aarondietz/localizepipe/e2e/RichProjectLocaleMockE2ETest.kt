package de.aarondietz.localizepipe.e2e

import com.intellij.driver.sdk.getToolWindow
import com.intellij.driver.sdk.openToolWindow
import com.intellij.driver.sdk.ui.components.elements.table
import com.intellij.driver.sdk.ui.ui
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import kotlin.time.Duration.Companion.seconds

/**
 * Mock-only rich project/data/locale coverage: Compose + Android multi-root/multi-module,
 * plurals/arrays/entities/CDATA/comments/escaped text/duplicate keys, malformed XML + legacy locale
 * folders that must not be auto-migrated, and translation across roots without corrupting
 * non-string XML or base files.
 */
class RichProjectLocaleMockE2ETest : BaseUiTest() {
    @Test
    fun composeMultiRootLocaleFoldersPluralsAndMalformedXmlStayIsolated() {
        val projectDir = copyFixture()
        UiTestFixtures.seedConfiguredProject(projectDir)
        // Recognized Compose Multiplatform profile marker without resolving any external plugin.
        val buildScript = projectDir.resolve("build.gradle.kts")
        Files.writeString(
            buildScript,
            Files.readString(buildScript, StandardCharsets.UTF_8) +
                "\nval composeLocaleProfileMarker = \"org.jetbrains.compose version 1.10.0\"\n",
            StandardCharsets.UTF_8,
        )

        val mainRes = projectDir.resolve("src/main/res")
        val mainValues = mainRes.resolve("values/strings.xml")
        val mainDe = mainRes.resolve("values-de/strings.xml")
        Files.writeString(
            mainValues,
            """
            <?xml version="1.0" encoding="utf-8"?>
            <resources>
                <!-- keep base comment -->
                <string name="app_name">LocalizePipe Sample</string>
                <string name="welcome_message">Welcome</string>
                <string name="action_save">Save</string>
                <string name="action_cancel">Cancel</string>
                <string name="dialog_title">Settings</string>
                <string name="entities_test">A &amp; B &lt; C</string>
                <string name="cdata_test"><![CDATA[Hello <World> & Co]]></string>
                <string name="quotes_test">It\'s \"quoted\" and \\ escaped</string>
                <string name="duplicate_test">First</string>
                <string name="duplicate_test">Second</string>
                <plurals name="songs">
                    <item quantity="one">%d song</item>
                    <item quantity="other">%d songs</item>
                </plurals>
                <string-array name="colors">
                    <item>Red</item>
                    <item>Blue</item>
                </string-array>
            </resources>
            """.trimIndent() + "\n",
            StandardCharsets.UTF_8,
        )
        Files.writeString(
            mainDe,
            """
            <?xml version="1.0" encoding="utf-8"?>
            <resources>
                <!-- keep de comment -->
                <string name="app_name">Lokalisierung</string>
                <string name="welcome_message">Willkommen</string>
                <string name="action_save">Speichern</string>
                <string name="action_cancel">Abbrechen</string>
                <string name="entities_test">A &amp; B &lt; C</string>
                <string name="cdata_test"><![CDATA[Hello <World> & Co]]></string>
                <string name="quotes_test">It\'s \"quoted\" and \\ escaped</string>
                <string name="duplicate_test">Second</string>
                <plurals name="songs">
                    <item quantity="one">%d Lied</item>
                    <item quantity="other">%d Lieder</item>
                </plurals>
                <string-array name="colors">
                    <item>Rot</item>
                    <item>Blau</item>
                </string-array>
            </resources>
            """.trimIndent() + "\n",
            StandardCharsets.UTF_8,
        )
        // Legacy quality folders and malformed XML: must scan safely and never auto-migrate/rewrite.
        listOf("values-iw", "values-in", "values-ji").forEach { folder ->
            val dir = mainRes.resolve(folder)
            Files.createDirectories(dir)
            Files.writeString(
                dir.resolve("strings.xml"),
                """<?xml version="1.0" encoding="utf-8"?><resources><string name="app_name">App $folder</string></resources>""",
                StandardCharsets.UTF_8,
            )
        }
        val malformedDir = mainRes.resolve("values-fr")
        Files.createDirectories(malformedDir)
        val malformedFile = malformedDir.resolve("strings.xml")
        Files.writeString(
            malformedFile,
            "<resources><string name=\"oops\">unclosed</resources>",
            StandardCharsets.UTF_8,
        )
        val mainBaseBytes = Files.readAllBytes(mainValues)
        val mainDeBytesBefore = Files.readAllBytes(mainDe)

        // Compose Multiplatform root.
        val composeRoot = projectDir.resolve("composeApp/src/commonMain/composeResources")
        val composeValues = composeRoot.resolve("values/strings.xml")
        val composeDe = composeRoot.resolve("values-de/strings.xml")
        Files.createDirectories(composeValues.parent)
        Files.createDirectories(composeDe.parent)
        Files.writeString(
            composeValues,
            """
            <?xml version="1.0" encoding="utf-8"?>
            <resources>
                <string name="compose_title">Compose App</string>
                <string name="compose_body">Compose Body</string>
            </resources>
            """.trimIndent() + "\n",
            StandardCharsets.UTF_8,
        )
        Files.writeString(
            composeDe,
            """
            <?xml version="1.0" encoding="utf-8"?>
            <resources>
                <string name="compose_title">Compose Anwendung</string>
            </resources>
            """.trimIndent() + "\n",
            StandardCharsets.UTF_8,
        )
        seedRootSettings(
            projectDir.resolve("composeApp/src/commonMain/localizepipe-settings.json"),
            "COMPOSE_RESOURCES:composeResources",
            "COMPOSE_RESOURCES",
            "composeResources",
        )

        // Second Android module/root.
        val featureRoot = projectDir.resolve("feature/src/main/res")
        val featureValues = featureRoot.resolve("values/strings.xml")
        val featureDe = featureRoot.resolve("values-de/strings.xml")
        Files.createDirectories(featureValues.parent)
        Files.createDirectories(featureDe.parent)
        Files.writeString(
            featureValues,
            """<?xml version="1.0" encoding="utf-8"?><resources><string name="feature_title">Feature title</string><string name="feature_subtitle">Feature subtitle</string></resources>""",
            StandardCharsets.UTF_8,
        )
        Files.writeString(
            featureDe,
            """<?xml version="1.0" encoding="utf-8"?><resources><string name="feature_subtitle">Feature Untertitel</string></resources>""",
            StandardCharsets.UTF_8,
        )
        seedRootSettings(
            projectDir.resolve("feature/src/main/localizepipe-settings.json"),
            "ANDROID_RES:res",
            "ANDROID_RES",
            "res",
        )

        val legacyDirs = listOf("values-iw", "values-in", "values-ji").map { mainRes.resolve(it) }

        withOllamaProfile { profile ->
            val server = profile.mockServer!!
            runWithIde("RichProjectLocaleMockE2E", projectDir) { driver, frame ->
                val ui = driver.ui
                dismissAutoOnboarding(driver)
                waitForIdeReady(frame)
                driver.openToolWindow("LocalizePipe")
                waitForCondition("LocalizePipe tool window is visible", 30.seconds) {
                    driver.getToolWindow("LocalizePipe").isVisible()
                }
                waitForCondition("multi-root scan lists missing rows from Android, Compose, and feature roots", 120.seconds) {
                    runCatching {
                        val rows = ui.table().content().values
                        rows.any { it[1] == "dialog_title" } &&
                            rows.any { it[1] == "compose_body" } &&
                            rows.any { it[1] == "feature_title" } &&
                            ideTexts(driver).any { it.contains("Detected locales:") && it.contains("de") }
                    }.getOrDefault(false)
                }
                val rowsBefore = ui.table().content().values
                assertFalse(rowsBefore.any { it[1] == "songs" || it[1] == "colors" }, "Non-string XML must not be translation rows")
                assertFalse(rowsBefore.any { it[1] == "compose_title" }, "Existing Compose translation must not be listed as missing")
                assertEquals("Missing", rowsBefore.first { it[1] == "compose_body" }[0])
                screenshot(driver, "rich-project-scan")

                // Locale readiness action must handle legacy/malformed folders without crashing or
                // changing them.
                ui.performActionButton("LocalizePipe.Toolbar.LocaleReadiness", 60.seconds)
                // postClick queues the gesture on the IDE event queue; drain it so the dialog
                // absence check observes the action result rather than an empty queue.
                runCatching { driver.ui.robot.waitForIdle() }
                waitForCondition("Locale readiness action does not open Language Settings", 10.seconds) {
                    !ui.isDialogOpen("Language Settings")
                }
                waitForCondition("Locale readiness completes on rich project", 60.seconds) {
                    runCatching {
                        val texts = ideTexts(driver)
                        texts.any { it.contains("Status: Idle") } && !texts.any { it.contains("Status: Translating") }
                    }.getOrDefault(false)
                }
                ui.performActionButton("LocalizePipe.Toolbar.TranslateOrCancel", 60.seconds)
                waitForCondition("translation completes across all three resource roots", 120.seconds) {
                    runCatching {
                        val main = Files.readString(mainDe, StandardCharsets.UTF_8)
                        val compose = Files.readString(composeDe, StandardCharsets.UTF_8)
                        val feature = Files.readString(featureDe, StandardCharsets.UTF_8)
                        main.contains("name=\"dialog_title\"") && main.contains("Einstellungen") &&
                            compose.contains("name=\"compose_body\"") && compose.contains("Übersetzung") &&
                            feature.contains("name=\"feature_title\"") && feature.contains("Übersetzung")
                    }.getOrDefault(false)
                }
                waitForCondition("translation settles while unsupported/legacy locales stay visible as errors", 120.seconds) {
                    runCatching {
                        val texts = ideTexts(driver)
                        val statusLine = texts.firstOrNull { it.trimStart().startsWith("Status:") }.orEmpty()
                        val rows = ui.table().content().values
                        statusLine.contains("Idle") &&
                            statusLine.contains("Errors:") &&
                            !statusLine.contains("Errors: 0") &&
                            rows.any { it[0] == "Error" }
                    }.getOrDefault(false)
                }

                val mainDeText = Files.readString(mainDe, StandardCharsets.UTF_8)
                assertTrue(mainDeText.contains("<!-- keep de comment -->"), "Comments must be preserved")
                assertTrue(mainDeText.contains("<plurals name=\"songs\""), "Plurals must be preserved")
                assertTrue(mainDeText.contains("<string-array name=\"colors\""), "String-array must be preserved")
                assertTrue(mainDeText.contains("A &amp; B &lt; C"), "XML entities must be preserved")
                assertTrue(mainDeText.contains("<![CDATA[Hello <World> & Co]]>"), "CDATA must be preserved")
                assertTrue(mainDeText.contains("quoted") && mainDeText.contains("escaped"), "Escaped text must be preserved")
                assertTrue(mainDeText.contains("Lokalisierung") && mainDeText.contains("Willkommen"), "Existing translations preserved")
                assertTrue(
                    mainDeText.contains("<string name=\"duplicate_test\">Second</string>"),
                    "Existing duplicate-key target value must remain untouched after translation",
                )
                assertEquals(
                    2,
                    Regex("name=\"duplicate_test\"").findAll(Files.readString(mainValues, StandardCharsets.UTF_8)).count(),
                    "Base duplicate keys must remain present unchanged",
                )
                assertTrue(
                    mainBaseBytes.contentEquals(Files.readAllBytes(mainValues)),
                    "Base Android values/strings.xml must remain unchanged",
                )
                val malformedAfter = Files.readString(malformedFile, StandardCharsets.UTF_8)
                assertTrue(
                    malformedAfter.contains("<string name=\"oops\">unclosed"),
                    "Malformed XML must keep its original content in place instead of being deleted, renamed, or source-reordered: $malformedAfter",
                )
                assertTrue(
                    Files.readString(mainDe, StandardCharsets.UTF_8).isNotEmpty() &&
                        Files.readAllBytes(mainDe).isNotEmpty(),
                    "Main translation file must stay readable after translation",
                )
                assertTrue(
                    ui.table().content().values.any { it[0] == "Error" },
                    "Unsupported/legacy locale rows must remain visible as Error instead of being silently dropped",
                )
                assertTrue(
                    Files.readString(composeValues, StandardCharsets.UTF_8).contains("<string name=\"compose_body\">Compose Body</string>"),
                    "Compose base values must remain unchanged",
                )
                // No automatic migration/rename of legacy or malformed folders.
                assertTrue(legacyDirs.all { Files.isDirectory(it) }, "Legacy locale folders must not be auto-migrated")
                assertTrue(
                    legacyDirs.all { dir ->
                        val text = Files.readString(dir.resolve("strings.xml"), StandardCharsets.UTF_8)
                        text.contains("App ${dir.fileName}")
                    },
                    "Legacy locale folder files must keep their original translation in place without being renamed",
                )
                val migratedLegacySiblings = listOf("values-he", "values-id", "values-yi")
                    .filter { Files.exists(mainRes.resolve(it)) }
                assertTrue(
                    migratedLegacySiblings.isEmpty(),
                    "Legacy folders must not be auto-migrated to canonical siblings: $migratedLegacySiblings",
                )
                assertTrue(Files.isDirectory(malformedDir), "Malformed locale folder must not be auto-deleted/renamed")
                assertTrue(
                    Files.readString(featureDe, StandardCharsets.UTF_8).contains("Feature Untertitel"),
                    "Existing feature translation must be preserved",
                )
                screenshot(driver, "rich-project-translated")
                assertTrue(server.translationRequests().isNotEmpty(), "Rich project translation must call mock generate")
                assertTrue(
                    server.translationRequests().any { it.baseText == "Compose Body" } &&
                        server.translationRequests().any { it.baseText == "Settings" },
                    "Requests must cover multiple roots: ${server.translationRequests().map { it.baseText }}",
                )
            }
        }
    }

    private fun seedRootSettings(file: Path, scopeKey: String, kind: String, rootRelative: String) {
        Files.createDirectories(file.parent)
        val bindingId = UiTestFixtures.bindingId(scopeKey, "de", "values-de")
        val json = """
            {
              "schemaVersion": 2,
              "rootScopes": {
                "$scopeKey": {
                  "kind": "$kind",
                  "rootRelativePath": "$rootRelative",
                  "languages": {
                    "de": {
                      "translationLocaleTag": "de"
                    }
                  },
                  "folderBindings": [
                    {
                      "schemaVersion": 1,
                      "id": "$bindingId",
                      "platformTag": "de",
                      "qualifier": "values-de",
                      "localeTag": "de",
                      "originOperationId": "seed"
                    }
                  ]
                }
              }
            }
        """.trimIndent() + "\n"
        Files.writeString(file, json, StandardCharsets.UTF_8)
    }
}
