package de.aarondietz.localizepipe.e2e

import de.aarondietz.localizepipe.generated.ModelCatalogGenerated
import de.aarondietz.localizepipe.onboarding.TranslationSanity
import de.aarondietz.localizepipe.translation.InstalledModels
import de.aarondietz.localizepipe.translation.OllamaModelProfile
import de.aarondietz.localizepipe.translation.TranslationOutputValidator
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.net.ServerSocket
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.net.http.HttpTimeoutException
import java.time.Duration

class MockOllamaServerTest {
    @Test
    fun mockContractCoversRequestClassificationPromptExtractionTranslationsAndEndpoints() {
        val unloadNoPrompt = MockOllamaServer.classifyGenerateRequest("""{"model":"translategemma:12b","keep_alive":0}""")
        assertTrue(unloadNoPrompt.unload)
        val unloadKeepAlive = MockOllamaServer.classifyGenerateRequest(
            """{"model":"translategemma:12b","prompt":"Text: Settings","keep_alive":0}""",
        )
        assertTrue(unloadKeepAlive.unload)

        val prompt = "System context\nText: Wrong earlier line\nUser text\nText: Settings"
        val translation = MockOllamaServer.classifyGenerateRequest(
            """{"model":"translategemma:12b","prompt":${kotlinx.serialization.json.JsonPrimitive(prompt)},"keep_alive":300}""",
        )
        assertFalse(translation.unload)
        assertEquals("Settings", translation.prompt?.let { MockOllamaServer.extractBaseText(it) })
        assertEquals("Settings", translation.baseText)

    run {
        assertEquals("Settings", MockOllamaServer.extractBaseText("Text: Settings"))
        assertEquals("Save", MockOllamaServer.extractBaseText("Text: Settings\nMore context\nText: Save"))
        assertEquals(null, MockOllamaServer.extractBaseText("Settings without marker"))
        assertTrue(MockOllamaServer.promptContainsBaseText("Text: Weird\nText: Cancel", "Cancel"))
    }

    run {
        val expected = mapOf(
            "Settings" to "Einstellungen",
            "Welcome" to "Willkommen",
            "Save" to "Speichern",
            "Cancel" to "Abbrechen",
            "LocalizePipe Sample" to "Meine App",
        )
        for ((source, translated) in expected) {
            assertEquals(translated, MockOllamaServer.translationFor(source))
            assertTrue(TranslationSanity.verifies(source, translated), "sanity failed for $source")
            assertTrue(TranslationOutputValidator.validate(source, translated).isValid, "validator failed for $source")
        }
        val fallback = MockOllamaServer.translationFor("Hello")
        assertTrue(TranslationSanity.verifies("Hello", fallback))
        assertTrue(TranslationOutputValidator.validate("Hello", fallback).isValid)
        assertFalse(MockOllamaServer.fallbackTranslation(fallback) == fallback)
    }

    run {
        MockOllamaServer(generateDelayMs = 0, pullDelayMs = 0).use { server ->
            server.start()
            val client = HttpClient.newHttpClient()
            try {
                val version = client.send(
                    HttpRequest.newBuilder(URI("http://127.0.0.1:11434/api/version")).GET().build(),
                    HttpResponse.BodyHandlers.ofString(),
                )
                assertEquals(200, version.statusCode())
                assertTrue(version.body().contains("0.35.0"))

                val tags = client.send(
                    HttpRequest.newBuilder(URI("http://127.0.0.1:11434/api/tags")).GET().build(),
                    HttpResponse.BodyHandlers.ofString(),
                )
                assertEquals(200, tags.statusCode())
                assertTrue(tags.body().contains("translategemma:12b"))
                assertTrue(tags.body().contains("index-translate:9b"))

                val generate = client.send(
                    HttpRequest.newBuilder(URI("http://127.0.0.1:11434/api/generate"))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString("""{"model":"translategemma:12b","prompt":"Text: Settings","keep_alive":300}"""))
                        .build(),
                    HttpResponse.BodyHandlers.ofString(),
                )
                assertEquals(200, generate.statusCode())
                assertTrue(generate.body().contains("Einstellungen"))
                assertEquals("Settings", server.translationRequests().single().baseText)

                val unload = client.send(
                    HttpRequest.newBuilder(URI("http://127.0.0.1:11434/api/generate"))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString("""{"model":"translategemma:12b","keep_alive":0}"""))
                        .build(),
                    HttpResponse.BodyHandlers.ofString(),
                )
                assertEquals(200, unload.statusCode())
                assertEquals(1, server.translationRequests().size)
                assertEquals(1, server.unloadRequests().size)
                assertTrue(server.paths().containsAll(listOf("/api/version", "/api/tags", "/api/generate")))
                val generateLines = generate.body().trim().lines()
                assertEquals(4, generateLines.size, "generate should stream four NDJSON frames: ${generate.body()}")
                assertTrue(generateLines.all { it.startsWith("{") && it.endsWith("}") }, "each frame must be JSON")

                // /api/show and request-body model resolution.
                val show = client.send(
                    HttpRequest.newBuilder(URI("http://127.0.0.1:11434/api/show"))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString("""{"model":"translategemma:12b"}"""))
                        .build(),
                    HttpResponse.BodyHandlers.ofString(),
                )
                assertEquals(200, show.statusCode())
                assertTrue(show.body().contains("parameters"))

                // Stateful pull: NDJSON progress frames then tag installed and visible via tags.
                val hfRef = "hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M"
                val pull = client.send(
                    HttpRequest.newBuilder(URI("http://127.0.0.1:11434/api/pull"))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString("""{"name":"$hfRef","stream":true}"""))
                        .build(),
                    HttpResponse.BodyHandlers.ofString(),
                )
                assertEquals(200, pull.statusCode())
                assertTrue(pull.body().contains("pulling manifest") && pull.body().contains("success"))
                assertTrue(server.tags.contains(hfRef), "successful pull must add tag: ${server.tags}")
                assertEquals(listOf(hfRef), server.completedPulls)
                val tagsAfterPull = client.send(
                    HttpRequest.newBuilder(URI("http://127.0.0.1:11434/api/tags")).GET().build(),
                    HttpResponse.BodyHandlers.ofString(),
                )
                assertTrue(tagsAfterPull.body().contains(hfRef))

                // Pull failure and HTTP failure must not install the tag.
                server.failPull = true
                val pullFail = client.send(
                    HttpRequest.newBuilder(URI("http://127.0.0.1:11434/api/pull"))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString("""{"name":"failure-model:latest"}"""))
                        .build(),
                    HttpResponse.BodyHandlers.ofString(),
                )
                assertTrue(pullFail.body().contains("simulated pull failure"))
                assertFalse(server.tags.contains("failure-model:latest"))
                server.failPull = false
                server.pullHttpStatus = 500
                val pullHttpFail = client.send(
                    HttpRequest.newBuilder(URI("http://127.0.0.1:11434/api/pull"))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString("""{"name":"failure-http:latest"}"""))
                        .build(),
                    HttpResponse.BodyHandlers.ofString(),
                )
                assertEquals(500, pullHttpFail.statusCode())
                server.pullHttpStatus = null

                // Stateful delete removes installed tag.
                val delete = client.send(
                    HttpRequest.newBuilder(URI("http://127.0.0.1:11434/api/delete"))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString("""{"model":"$hfRef"}"""))
                        .build(),
                    HttpResponse.BodyHandlers.ofString(),
                )
                assertEquals(200, delete.statusCode())
                assertFalse(server.tags.contains(hfRef), "delete must remove tag: ${server.tags}")
                assertTrue(server.deletedModels.contains(hfRef))
                val deletedModelGen = client.send(
                    HttpRequest.newBuilder(URI("http://127.0.0.1:11434/api/generate"))
                        .header("Content-Type", "application/json")
                        .POST(
                            HttpRequest.BodyPublishers.ofString(
                                """{"model":"$hfRef","prompt":"Text: Settings"}""",
                            ),
                        )
                        .build(),
                    HttpResponse.BodyHandlers.ofString(),
                )
                assertEquals(404, deletedModelGen.statusCode(), "removed model must 404 like Ollama")
                assertTrue(deletedModelGen.body().contains("not found"))

                // Malformed tags override and error injections.
                server.tagsRawResponse = "{\"models\":[{\"name\":"
                val rawTags = client.send(
                    HttpRequest.newBuilder(URI("http://127.0.0.1:11434/api/tags")).GET().build(),
                    HttpResponse.BodyHandlers.ofString(),
                )
                assertEquals(200, rawTags.statusCode())
                assertTrue(rawTags.body().contains("models"))
                server.tagsRawResponse = null
                server.versionHttpStatus = 503
                val failedVersion = client.send(
                    HttpRequest.newBuilder(URI("http://127.0.0.1:11434/api/version")).GET().build(),
                    HttpResponse.BodyHandlers.ofString(),
                )
                assertEquals(503, failedVersion.statusCode())
                server.versionHttpStatus = null

                // Malformed/empty/failing generation and HTTP method/path validation.
                server.malformedGenerateBaseTexts += "Settings"
                val malformedGen = client.send(
                    HttpRequest.newBuilder(URI("http://127.0.0.1:11434/api/generate"))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString("""{"model":"translategemma:12b","prompt":"Text: Settings"}"""))
                        .build(),
                    HttpResponse.BodyHandlers.ofString(),
                )
                assertEquals(200, malformedGen.statusCode())
                assertFalse(malformedGen.body().startsWith("{"))
                server.malformedGenerateBaseTexts.clear()
                server.failingGenerateBaseTexts += "Settings"
                val failedGen = client.send(
                    HttpRequest.newBuilder(URI("http://127.0.0.1:11434/api/generate"))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString("""{"model":"translategemma:12b","prompt":"Text: Settings"}"""))
                        .build(),
                    HttpResponse.BodyHandlers.ofString(),
                )
                assertEquals(500, failedGen.statusCode())
                server.failingGenerateBaseTexts.clear()
                val methodNotAllowed = client.send(
                    HttpRequest.newBuilder(URI("http://127.0.0.1:11434/api/version"))
                        .POST(HttpRequest.BodyPublishers.noBody())
                        .build(),
                    HttpResponse.BodyHandlers.ofString(),
                )
                assertEquals(405, methodNotAllowed.statusCode())
                val notFound = client.send(
                    HttpRequest.newBuilder(URI("http://127.0.0.1:11434/api/unknown-endpoint")).GET().build(),
                    HttpResponse.BodyHandlers.ofString(),
                )
                assertEquals(404, notFound.statusCode())

                // Client timeout before response headers; server must observe client cancellation
                // of an in-flight NDJSON stream when the body reader is closed.
                server.generatePreResponseDelayMs = 700
                val timeoutClient = HttpClient.newHttpClient()
                val slowRequest = HttpRequest.newBuilder(URI("http://127.0.0.1:11434/api/generate"))
                    .timeout(Duration.ofMillis(150))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString("""{"model":"translategemma:12b","prompt":"Text: Settings"}"""))
                    .build()
                val timedOut = assertThrows(HttpTimeoutException::class.java) {
                    timeoutClient.send(slowRequest, HttpResponse.BodyHandlers.ofString())
                }
                assertTrue(timedOut.message.orEmpty().isNotEmpty())
                server.generatePreResponseDelayMs = 0
                server.generateDelayMs = 700
                val cancelBefore = server.cancelledGenerateStreams.get()
                val streamResponse = timeoutClient.send(
                    HttpRequest.newBuilder(URI("http://127.0.0.1:11434/api/generate"))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString("""{"model":"translategemma:12b","prompt":"Text: Settings"}"""))
                        .build(),
                    HttpResponse.BodyHandlers.ofInputStream(),
                )
                val reader = streamResponse.body().bufferedReader()
                assertTrue(reader.readLine().orEmpty().contains("done"))
                reader.close()
                var cancelledSeen = false
                val deadline = System.nanoTime() + Duration.ofSeconds(3).toNanos()
                while (System.nanoTime() < deadline && !cancelledSeen) {
                    cancelledSeen = server.cancelledGenerateStreams.get() > cancelBefore
                    if (!cancelledSeen) Thread.sleep(25)
                }
                assertTrue(cancelledSeen, "Server must record client-disconnected/cancelled stream")
                timeoutClient.close()
                server.generateDelayMs = 0
                assertTrue(server.recordedRequests().any { it.path == "/api/generate" && it.baseText == "Settings" })
            } finally {
                client.close()
            }
        }
    }

    run {
        assertEquals(E2eOllamaMode.MOCK, E2eOllamaMode.parse(null))
        assertEquals(E2eOllamaMode.MOCK, E2eOllamaMode.parse("mock"))
        assertEquals(E2eOllamaMode.REAL, E2eOllamaMode.parse(" REAL "))
        val invalidMode = assertThrows(IllegalArgumentException::class.java) {
            E2eOllamaMode.parse("auto")
        }
        assertTrue(invalidMode.message.orEmpty().contains("mock") && invalidMode.message.orEmpty().contains("real"))
    }

    run {
        assertEquals("0.40.7", RealOllamaPreflight.parseVersion(200, """{"version":"0.40.7"}"""))
        val old = assertThrows(PreflightFailure::class.java) {
            RealOllamaPreflight.parseVersion(200, """{"version":"0.34.0"}""")
        }
        assertTrue(old.message.orEmpty().contains("too old"), "old version message: ${old.message}")
        val empty = assertThrows(PreflightFailure::class.java) {
            RealOllamaPreflight.parseVersion(200, """{}""")
        }
        assertTrue(empty.message.orEmpty().contains("no version"), "missing version message: ${empty.message}")
        val httpError = assertThrows(PreflightFailure::class.java) {
            RealOllamaPreflight.parseVersion(503, "unavailable", "/api/version")
        }
        assertTrue(httpError.message.orEmpty().contains("HTTP 503"), "status message: ${httpError.message}")
        val malformed = assertThrows(PreflightFailure::class.java) {
            RealOllamaPreflight.parseVersion(200, "not json")
        }
        assertTrue(malformed.message.orEmpty().contains("malformed JSON"), "malformed message: ${malformed.message}")

        assertEquals(
            listOf("translategemma:12b", "index-translate:9b"),
            RealOllamaPreflight.parseModelNames(
                200,
                """{"models":[{"name":"translategemma:12b"},{"name":"index-translate:9b"}]}""",
                "/api/tags",
            ),
        )
        assertEquals(
            emptyList<String>(),
            RealOllamaPreflight.parseModelNames(200, """{"models":[]}""", "/api/ps"),
        )
        val noModels = assertThrows(PreflightFailure::class.java) {
            RealOllamaPreflight.parseModelNames(200, """{"tags":[]}""", "/api/tags")
        }
        assertTrue(noModels.message.orEmpty().contains("no JSON array 'models'"))
        val nonArray = assertThrows(PreflightFailure::class.java) {
            RealOllamaPreflight.parseModelNames(200, """{"models":{}}""", "/api/tags")
        }
        assertTrue(nonArray.message.orEmpty().contains("no JSON array 'models'"))
        val blankName = assertThrows(PreflightFailure::class.java) {
            RealOllamaPreflight.parseModelNames(200, """{"models":[{"name":"  "}]}""", "/api/ps")
        }
        assertTrue(blankName.message.orEmpty().contains("blank name/model"))
        val psHttpError = assertThrows(PreflightFailure::class.java) {
            RealOllamaPreflight.parseModelNames(500, "boom", "/api/ps")
        }
        assertTrue(psHttpError.message.orEmpty().contains("HTTP 500"))
    }

    run {
        val ok = RealOllamaPreflight.checkHardware(64L, 100L)
        assertTrue(ok.requiredRamGb > 0.0 && ok.requiredDiskGb > 0.0)
        val nullRam = assertThrows(PreflightFailure::class.java) {
            RealOllamaPreflight.checkHardware(null, 100L)
        }
        assertTrue(nullRam.message.orEmpty().contains("RAM"), "null RAM message: ${nullRam.message}")
        val nullDisk = assertThrows(PreflightFailure::class.java) {
            RealOllamaPreflight.checkHardware(64L, null)
        }
        assertTrue(nullDisk.message.orEmpty().contains("disk"), "null disk message: ${nullDisk.message}")
        val shortRam = assertThrows(PreflightFailure::class.java) {
            RealOllamaPreflight.checkHardware(1L, 100L)
        }
        assertTrue(shortRam.message.orEmpty().contains("Hardware preflight failed"))
        val shortDisk = assertThrows(PreflightFailure::class.java) {
            RealOllamaPreflight.checkHardware(64L, 1L)
        }
        assertTrue(shortDisk.message.orEmpty().contains("explicit preflight disk gate"))
    }

    run {
        val indexFamily = ModelCatalogGenerated.family("index-translate-9b")!!
        val hf = "hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M"
        val hfOnly = InstalledModels.Known(setOf(hf), mapOf(hf to OllamaModelProfile.from(hf, null, null)))
        assertEquals(hf, hfOnly.resolveReference(indexFamily), "HF pull must satisfy the family without a base tag")

        val base = "index-translate:9b"
        val tuned = "index-translate:9b-opt"
        val tunedInstalled = InstalledModels.Known(
            setOf(base, tuned),
            mapOf(
                base to OllamaModelProfile.from(base, null, null),
                tuned to OllamaModelProfile.from(tuned, "num_gpu 0", null),
            ),
        )
        assertEquals(tuned, tunedInstalled.resolveReference(indexFamily), "tuned variant must win")

        val allFamiliesTags = linkedSetOf(
            "translategemma:12b",
            "translategemma:12b-opt",
            "index-translate:9b",
            "index-translate:9b-opt",
        )
        val allFamiliesProfiles = allFamiliesTags.associateWith { tag ->
            val params = if (tag.endsWith("-opt")) "num_gpu 0" else null
            OllamaModelProfile.from(tag, params, null)
        }
        val allInstalled = InstalledModels.Known(allFamiliesTags, allFamiliesProfiles)
        val resolved = RealOllamaPreflight.resolveSettingsTestTag(allInstalled, allFamiliesTags)
        assertTrue(resolved.endsWith("-opt"), "Settings Test resolution should use the tuned installed variant: $resolved")

        val profile = RealOllamaPreflight.parseShowProfile("""{"parameters":"num_gpu 0\nnum_ctx 2048"}""", tuned)
        assertTrue(profile?.isTuned == true && profile.pinsCpuOnly, "show profile parsing: $profile")
        assertNull(RealOllamaPreflight.parseShowProfile("not json", tuned))
    }

    run {
        val owned = setOf("translategemma:12b-opt", "hf.co/IndexTeam/Index-Translate-9B-GGUF:Q4_K_M")
        val loaded = listOf("translategemma:12b-opt", "other-model:latest")
        assertEquals(setOf("translategemma:12b-opt"), RealOllamaPreflight.selectTestOwnedLoadedTags(loaded, owned))
        assertEquals(listOf("other-model:latest"), RealOllamaPreflight.unexpectedLoadedTags(loaded, owned))
    }

    run {
        val closedPort = ServerSocket(0).use { it.localPort }
        val unreachable = assertThrows(PreflightFailure::class.java) {
            RealOllamaPreflight.run(
                baseUrl = "http://127.0.0.1:$closedPort",
                totalRamGb = 64L,
                freeDiskGb = 100L,
                retryCount = 0,
            )
        }
        assertTrue(
            unreachable.message.orEmpty().contains("/api/version"),
            "unreachable preflight must fail closed on /api/version: ${unreachable.message}",
        )
    }
}
}
