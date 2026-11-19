package de.aarondietz.localizepipe.translation.service

import com.intellij.openapi.diagnostic.Logger
import com.intellij.openapi.progress.ProcessCanceledException
import de.aarondietz.localizepipe.generated.SteeringGenerated
import de.aarondietz.localizepipe.model.LanguageTagResolver
import de.aarondietz.localizepipe.model.LocaleDisplayUtil
import de.aarondietz.localizepipe.model.SeverityEvaluator
import de.aarondietz.localizepipe.model.RowStatus
import de.aarondietz.localizepipe.model.StringEntryRow
import de.aarondietz.localizepipe.scan.LanguageSettings
import de.aarondietz.localizepipe.settings.OllamaModelAvailabilityChecker
import de.aarondietz.localizepipe.settings.OllamaRuntimeMode
import de.aarondietz.localizepipe.settings.RoutingMode
import de.aarondietz.localizepipe.settings.TranslateGemmaSizingGuide
import de.aarondietz.localizepipe.settings.TranslationProviderType
import de.aarondietz.localizepipe.settings.TranslationSettingsService
import de.aarondietz.localizepipe.translation.InstalledModels
import de.aarondietz.localizepipe.translation.BatchPhase
import de.aarondietz.localizepipe.translation.BatchState
import de.aarondietz.localizepipe.translation.ModelRouting
import de.aarondietz.localizepipe.translation.TranslateGemmaLanguageMapper
import de.aarondietz.localizepipe.translation.TranslationOutputValidator
import de.aarondietz.localizepipe.translation.ValidationError
import kotlinx.serialization.json.*
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.net.http.HttpTimeoutException
import java.time.Duration
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

class LocalAiTranslationService(
    private val settings: TranslationSettingsService,
    /**
     * E-2: installed models. Unknown by default so an unreachable Ollama never blocks a mode.
     * Declared before [sourceLocaleTagProvider] so existing `LocalAiTranslationService(settings) { tag }`
     * trailing-lambda call sites keep binding to the source-tag provider.
     */
    private val installedModelsProvider: () -> InstalledModels = { InstalledModels.Unknown },
    private val sourceLocaleTagProvider: () -> String = { settings.sourceLocaleTag() },
    /**
     * E-5: unload a model the batch no longer needs. Injected so tests can record the calls, and
     * so nothing here silently depends on Ollama evicting a model on its own.
     */
    private val modelUnloader: ((String) -> Unit)? = null,
) {
    private val json = Json { ignoreUnknownKeys = true }

    fun translateRows(
        rows: List<StringEntryRow>,
        onProgress: (translatedRows: List<StringEntryRow>, processedCount: Int, tokenSpeed: Float?) -> Unit = { _, _, _ -> },
        onRowTranslated: (translatedRow: StringEntryRow) -> Unit = {},
        shouldCancel: () -> Boolean = { false },
        languageSettings: Map<String, LanguageSettings> = emptyMap(),
        /** Model-by-model lifecycle for the UI: queued, loading, generating, done. */
        onBatchState: (List<BatchState>) -> Unit = {},
    ): List<StringEntryRow> {
        checkCanceled(shouldCancel)
        val sourceLangCode = TranslateGemmaLanguageMapper.toGemmaCode(sourceLocaleTagProvider()) ?: "eng_Latn"
        val mutableRows = rows.toMutableList()

        // D10: infeasible/absent model blocks translation instead of silently substituting one.
        // Progress is still reported per row: returning without a single callback made the tool
        // window report "0 written, N errors" with the actionable text visible nowhere but the
        // per-row message (gate review 6, recorded gap closed here).
        //
        // A hybrid resolves per language and never uses the configured model, so requiring one
        // here refused translation on exactly the sub-16 GB machines the hybrids exist for
        // (gate review 7, finding 1).
        val routingMode = if (settings.providerType == TranslationProviderType.OLLAMA) {
            settings.routingMode
        } else {
            RoutingMode.SPECIFIC
        }
        val needsConfiguredModel = routingMode == RoutingMode.SPECIFIC
        val activeModel = settings.activeModel()
        if (needsConfiguredModel && activeModel.isNullOrBlank()) {
            val message = "No model selected. Open Settings › LocalizePipe and pick a model; " +
                "${TranslateGemmaSizingGuide.MINIMUM_RECOMMENDED_RAM_GB} GB+ RAM gets an automatic recommendation."
            LOG.warn("Translate request blocked: no active model configured")
            for ((index, row) in rows.withIndex()) {
                mutableRows[index] = row.copy(status = RowStatus.ERROR, message = message)
                onProgress(mutableRows.toList(), index + 1, null)
            }
            return mutableRows.toList()
        }

        LOG.info(
            "Translate request started (rows=${rows.size}, provider=${settings.providerType}, model=$activeModel, source=$sourceLangCode)",
        )

        // E-5 residency policy: route every row first, then run them grouped by the concrete model
        // they call, unloading at each boundary. The installed set is resolved ONCE: doing it inside
        // a comparator meant a /api/tags request per comparison.
        val installedForPlan = installedModelsProvider()
        val plan = ModelRouting.planExecution(
            localeTags = rows.map { row -> languageSettings[row.localeTag]?.translationLocaleTag ?: row.localeTag },
            mode = routingMode,
            selectedFamilyId = settings.selectedFamilyId(),
            installed = installedForPlan,
        )
        var processedCount = 0
        val completedUnloads = HashSet<Int>()
        val unload: (String) -> Unit = modelUnloader ?: { tag -> unloadModel(tag) }

        // One entry per batch up front, all queued: the UI shows the whole plan immediately rather
        // than growing a list as models happen to start.
        val displayTags = rows.map { row -> languageSettings[row.localeTag]?.translationLocaleTag ?: row.localeTag }
        val batchStates = plan.batches.mapIndexed { position, batch ->
            BatchState(
                callTag = batch.callTag,
                position = position + 1,
                count = plan.batches.size,
                phase = BatchPhase.WAITING,
                totalRows = batch.rowIndices.size,
                localeTags = batch.rowIndices.map { displayTags[it] },
            )
        }.toMutableList()
        fun publishBatchStates() {
            if (batchStates.isNotEmpty()) onBatchState(batchStates.toList())
        }
        publishBatchStates()

        try {
        for (index in plan.order) {
            val row = rows[index]
            checkCanceled(shouldCancel)

            val batchPosition = plan.batchPositionByRow[index] ?: -1
            if (batchPosition >= 0 && batchStates[batchPosition].phase == BatchPhase.WAITING) {
                // Reaching the first row of a batch is the moment its load begins.
                batchStates[batchPosition] = batchStates[batchPosition].copy(phase = BatchPhase.LOADING)
                publishBatchStates()
            }

            val langSettings = languageSettings[row.localeTag]
            if (langSettings?.disabled == true) {
                onProgress(mutableRows.toList(), ++processedCount, null)
                continue
            }

            val effectiveLocaleTag = langSettings?.translationLocaleTag ?: row.localeTag
            val targetLangCode = TranslateGemmaLanguageMapper.toGemmaCode(effectiveLocaleTag)
            if (targetLangCode == null) {
                LOG.warn("Unsupported locale mapping for target locale '${row.localeTag}' (effective tag: '$effectiveLocaleTag')")
                mutableRows[index] = row.copy(
                    status = RowStatus.ERROR,
                    message = "Unsupported locale mapping for ${row.localeTag}",
                )
                onProgress(mutableRows.toList(), ++processedCount, null)
                continue
            }

            // E-3/E-4: the decision was made when planning; a refusal stays visible rather than
            // falling back to some other model.
            val decision = plan.decisions.getValue(index)
            // D18: below-bar languages are refused by default; unmeasured ones are best-effort.
            // The previous policy was the reverse, which made an untested language harder to
            // translate than one the dataset had already judged as failing.
            val severity = if (routingMode == settings.routingMode) {
                SeverityEvaluator.evaluateForMode(
                    mode = routingMode,
                    localeTag = effectiveLocaleTag,
                    selectedFamilyId = settings.selectedFamilyId(),
                    installed = installedForPlan,
                    sourceLocaleTag = sourceLocaleTagProvider(),
                )
            } else {
                null
            }
            if (severity?.isRed == true && !settings.allowBelowBarTranslations()) {
                val reason = severity.reason ?: "measured below the accepted quality bar"
                LOG.info("Refusing '$effectiveLocaleTag': $reason")
                mutableRows[index] = row.copy(
                    status = RowStatus.ERROR,
                    message = "$reason. Enable 'Allow translating below-bar languages' in Settings to override.",
                )
                onProgress(mutableRows.toList(), ++processedCount, null)
                continue
            }

            var unmeasuredNote: String? = null
            val modelForRow = when (decision) {
                is ModelRouting.Decision.Resolved -> decision.callTag
                is ModelRouting.Decision.NotMeasured -> {
                    val fallback = ModelRouting.fallbackTag(routingMode, settings.selectedFamilyId(), installedForPlan)
                    if (fallback == null) {
                        mutableRows[index] = row.copy(status = RowStatus.ERROR, message = decision.reason)
                        onProgress(mutableRows.toList(), ++processedCount, null)
                        continue
                    }
                    LOG.info("No measurement for '$effectiveLocaleTag'; best-effort with '$fallback'")
                    unmeasuredNote = "${decision.reason}; translated best-effort with $fallback"
                    fallback
                }
                is ModelRouting.Decision.Blocked -> {
                    LOG.warn("Routing blocked for '$effectiveLocaleTag': ${decision.reason}")
                    mutableRows[index] = row.copy(status = RowStatus.ERROR, message = decision.reason)
                    onProgress(mutableRows.toList(), ++processedCount, null)
                    continue
                }
            }

            // The measured scores were produced with a display name and a suppressed think block
            // for the chatml families, and with Gemma codes for the start_of_turn families. Sending
            // the same label the measurement used is what keeps the routing decision meaningful.
            val rowTemplateId = ModelRouting.familyForTag(modelForRow)?.promptTemplateId
            val translatedRow = translateAndValidateRow(
                row = row,
                sourceLangCode = sourceLangCode,
                targetLangCode = targetLangCode,
                promptTarget = targetLabelFor(rowTemplateId, targetLangCode, effectiveLocaleTag),
                suppressThinking = rowTemplateId?.contains("think") == true,
                languageInstructions = resolveInstructions(langSettings, effectiveLocaleTag, row.localeTag),
                modelOverride = modelForRow,
                onChunk = { partialText, speed ->
                    if (batchPosition >= 0 && batchStates[batchPosition].phase == BatchPhase.LOADING) {
                        // The load is over: the first token is the first evidence of generation.
                        batchStates[batchPosition] = batchStates[batchPosition].copy(phase = BatchPhase.GENERATING)
                        publishBatchStates()
                    }
                    mutableRows[index] = row.copy(proposedText = partialText)
                    onProgress(mutableRows.toList(), processedCount, speed)
                },
            )
            mutableRows[index] = if (unmeasuredNote != null && translatedRow.status == RowStatus.READY) {
                translatedRow.copy(message = unmeasuredNote)
            } else {
                translatedRow
            }

            if (translatedRow.status == RowStatus.READY && !translatedRow.proposedText.isNullOrBlank()) {
                try {
                    onRowTranslated(translatedRow)
                } catch (e: ProcessCanceledException) {
                    throw e
                } catch (e: Throwable) {
                    LOG.warn("Error in onRowTranslated callback for key='${translatedRow.key}'", e)
                }
            }

            if (translatedRow.status == RowStatus.ERROR && shouldAbortRemainingRows(translatedRow.message)) {
                LOG.warn("Aborting remaining rows due to fatal provider error: ${translatedRow.message}")
                for (remaining in index + 1 until rows.size) {
                    mutableRows[remaining] = rows[remaining].copy(
                        status = RowStatus.ERROR,
                        message = translatedRow.message,
                    )
                }
                onProgress(mutableRows.toList(), rows.size, null)
                break
            } else {
                onProgress(mutableRows.toList(), ++processedCount, null)
            }

            // Nothing more in this batch needs this model, so evict it now instead of hoping the
            // server does it when the next one loads.
            plan.unloadAfter[index]?.let { tag ->
                if (settings.providerType == TranslationProviderType.OLLAMA) {
                    runCatching { unload(tag) }
                        .onFailure { LOG.warn("Could not unload '$tag': ${it.message}") }
                    completedUnloads.add(index)
                }
                if (batchPosition >= 0) {
                    batchStates[batchPosition] = batchStates[batchPosition].copy(phase = BatchPhase.DONE)
                    publishBatchStates()
                }
            }
        }
        } finally {
            // Cancellation must not leave a model resident: unload whatever is still loaded.
            val unfinished = plan.unloadAfter.entries.firstOrNull { it.key !in completedUnloads }
            if (unfinished != null && settings.providerType == TranslationProviderType.OLLAMA) {
                runCatching { unload(unfinished.value) }
                    .onFailure { LOG.warn("Could not unload '${unfinished.value}' on exit: ${it.message}") }
            }
        }

        return mutableRows
    }

    /**
     * E-5: evict a model that is no longer needed. Ollama keeps a model resident for its default
     * keep-alive, which is VRAM the next family cannot use, so this is explicit rather than left
     * to the server's eviction behaviour.
     */
    private fun unloadModel(tag: String) {
        if (settings.providerType != TranslationProviderType.OLLAMA) return
        val baseUrl = settings.ollamaBaseUrl() ?: "http://127.0.0.1:11434"
        val ok = OllamaModelAvailabilityChecker.unload(baseUrl, tag, timeoutSeconds = 10)
        if (ok) {
            LOG.info("Unloaded '$tag' after its batch")
        } else {
            LOG.warn("Ollama did not confirm unloading '$tag'")
        }
    }

    /**
     * D18: the instruction sent to the model.
     *
     * Precedence is explicit-over-measured. A project's own instruction wins, because it is the
     * only place a user can express intent the dataset cannot know. Otherwise the measured
     * directive is used, which is what the routing scores were produced under — before this,
     * production translated with no instruction at all while the tables justified their choices
     * with steered scores, so the data and the execution path disagreed.
     *
     * The fallback is deliberately transient: it is not written into the project settings, so a
     * dataset refresh silently improves prompts without editing the user's file.
     */
    internal fun resolveInstructions(
        langSettings: LanguageSettings?,
        effectiveLocaleTag: String,
        rowLocaleTag: String,
    ): String? {
        val explicit = langSettings?.instructions?.takeIf { it.isNotBlank() }
        if (explicit != null) return explicit
        val generated = SteeringGenerated.directive(effectiveLocaleTag)
            ?: SteeringGenerated.directive(rowLocaleTag)
            ?: LanguageTagResolver.displayTag(effectiveLocaleTag)?.let { SteeringGenerated.directive(it) }
        if (generated != null) {
            LOG.debug("Using measured steering directive for '$effectiveLocaleTag' from ${SteeringGenerated.DATASET_VERSION}")
        }
        return generated
    }

    private fun checkCanceled(shouldCancel: () -> Boolean) {
        if (shouldCancel()) {
            throw ProcessCanceledException()
        }
    }

    private fun translateAndValidateRow(
        row: StringEntryRow,
        sourceLangCode: String,
        targetLangCode: String,
        promptTarget: String = targetLangCode,
        suppressThinking: Boolean = false,
        languageInstructions: String? = null,
        modelOverride: String? = null,
        onChunk: (String, Float?) -> Unit = { _, _ -> },
    ): StringEntryRow {
        var latestText: String? = null
        var latestValidationErrors: Set<ValidationError> = emptySet()
        var latestValidationDetail: String? = null

        repeat(2) { validationAttempt ->
            val translated = translateWithRetry(
                baseText = row.baseText,
                translationContext = row.translationContext,
                sourceLangCode = sourceLangCode,
                targetLangCode = targetLangCode,
                promptTarget = promptTarget,
                suppressThinking = suppressThinking,
                languageInstructions = languageInstructions,
                modelOverride = modelOverride,
                onChunk = onChunk,
            )

            if (translated.errorMessage != null) {
                return row.copy(
                    status = RowStatus.ERROR,
                    message = translated.errorMessage,
                )
            }

            val translatedText = translated.text
            if (translatedText == null) {
                return row.copy(
                    status = RowStatus.ERROR,
                    message = "Unknown translation error",
                )
            }
            val normalizedTranslatedText = normalizeTranslationToSource(
                baseText = row.baseText,
                translatedText = translatedText,
                removeAddedTrailingPeriod = settings.removeAddedTrailingPeriod(),
            )

            latestText = normalizedTranslatedText
            val validation = TranslationOutputValidator.validate(
                baseText = row.baseText,
                translatedText = normalizedTranslatedText,
            )
            if (validation.isValid) {
                return row.copy(
                    proposedText = normalizedTranslatedText,
                    status = RowStatus.READY,
                    message = null,
                )
            }

            latestValidationErrors = validation.errors
            latestValidationDetail = validation.detailMessage
            if (validationAttempt == 0) {
                // Retry once when validation fails before giving up.
                return@repeat
            }
        }

        val detailSuffix = latestValidationDetail?.let { " ($it)" } ?: ""
        return row.copy(
            proposedText = latestText,
            status = RowStatus.ERROR,
            message = "Validation failed: ${latestValidationErrors.joinToString(", ")}$detailSuffix",
        )
    }

    private fun translateWithRetry(
        baseText: String,
        translationContext: String?,
        sourceLangCode: String,
        targetLangCode: String,
        promptTarget: String = targetLangCode,
        suppressThinking: Boolean = false,
        languageInstructions: String? = null,
        modelOverride: String? = null,
        onChunk: (String, Float?) -> Unit = { _, _ -> },
    ): TranslationOutcome {
        val attempts = (settings.retryCount() + 1).coerceAtLeast(1)
        var lastError: String? = null

        repeat(attempts) {
            val providerResult = when (settings.providerType) {
                TranslationProviderType.OLLAMA -> requestOllama(
                    baseText,
                    translationContext,
                    sourceLangCode,
                    targetLangCode,
                    promptTarget = promptTarget,
                    suppressThinking = suppressThinking,
                    languageInstructions = languageInstructions,
                    modelOverride = modelOverride,
                    onChunk = onChunk,
                )
                TranslationProviderType.HUGGING_FACE -> requestHuggingFace(
                    baseText,
                    translationContext,
                    sourceLangCode,
                    targetLangCode,
                    languageInstructions = languageInstructions,
                )
            }

            when (providerResult) {
                is ProviderResult.Success -> return TranslationOutcome(text = providerResult.text, errorMessage = null)
                is ProviderResult.Failure -> lastError = providerResult.message
            }
        }

        return TranslationOutcome(text = null, errorMessage = lastError ?: "Translation failed")
    }

    private fun requestOllama(
        baseText: String,
        translationContext: String?,
        sourceLangCode: String,
        targetLangCode: String,
        promptTarget: String = targetLangCode,
        suppressThinking: Boolean = false,
        languageInstructions: String? = null,
        modelOverride: String? = null,
        onChunk: (String, Float?) -> Unit = { _, _ -> },
    ): ProviderResult {
        // The entry point already blocks a null model; this is the second guard so a future
        // caller cannot get here and send a request to an unnamed model (no !!/fallback string).
        // A per-row routed model wins over the global selection: that is what makes the hybrids
        // per-language. Falls back to the configured model for SPECIFIC mode.
        val model = modelOverride ?: settings.ollamaModel()
            ?: return ProviderResult.Failure("No local model selected. Pick one in Settings › LocalizePipe.")
        val baseUrl = settings.ollamaBaseUrl().trimEnd('/')
        val baseTimeout = settings.requestTimeoutSeconds()
        val effectiveTimeoutSeconds = maxOf(baseTimeout, baseTimeout + (baseText.length / 10).toLong())

        val promptForRequest = buildPrompt(baseText, sourceLangCode, promptTarget, translationContext, languageInstructions)
        val payload = buildOllamaPayload(
            model = model,
            prompt = promptForRequest,
            temperature = settings.temperature(),
            runtimeMode = settings.ollamaRuntimeMode(),
            suppressThinking = suppressThinking,
        )

        // A model larger than the device's usable memory can still run from unified RAM, but
        // Ollama's auto-fit puts too many layers on the device and dies allocating its last buffer.
        // Retrying once with every layer on the CPU turns that hard failure into the spill-over the
        // hardware is capable of. Only startup allocation failures are retried, and only before any
        // text has streamed, so a retry can never duplicate output.
        var streamed = false
        val trackingChunk: (String, Float?) -> Unit = { text, speed ->
            if (text.isNotEmpty()) streamed = true
            onChunk(text, speed)
        }

        fun send(requestPayload: JsonObject): ProviderResult = executeOllamaStreamPost(
            url = "$baseUrl/api/generate",
            body = requestPayload.toString(),
            timeoutSeconds = effectiveTimeoutSeconds,
            baseTextLength = baseText.length,
            model = model,
            baseUrl = baseUrl,
            onChunk = trackingChunk,
        )

        val first = send(payload)
        if (first is ProviderResult.Failure &&
            !streamed &&
            settings.ollamaRuntimeMode() != OllamaRuntimeMode.CPU_ONLY &&
            isGpuAllocationFailure(first.message)
        ) {
            LOG.info("'$model' could not be placed on the GPU (${first.message.take(180)}); retrying on the CPU")
            val cpuPayload = buildOllamaPayload(
                model = model,
                prompt = promptForRequest,
                temperature = settings.temperature(),
                runtimeMode = OllamaRuntimeMode.CPU_ONLY,
                suppressThinking = suppressThinking,
            )
            return send(cpuPayload)
        }
        return first
    }

    private fun executeOllamaStreamPost(
        url: String,
        body: String,
        timeoutSeconds: Long,
        baseTextLength: Int,
        model: String,
        baseUrl: String,
        onChunk: (String, Float?) -> Unit = { _, _ -> },
    ): ProviderResult {
        return try {
            val client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(minOf(30L, timeoutSeconds)))
                .build()

            val request = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .header("Content-Type", "application/json")
                .timeout(Duration.ofSeconds(timeoutSeconds))
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build()

            val response = client.send(request, HttpResponse.BodyHandlers.ofInputStream())

            if (response.statusCode() !in 200..299) {
                val errorBody = response.body().bufferedReader().use { it.readLine() ?: "" }
                val message = formatOllamaFailureMessage(model, response.statusCode(), errorBody)
                LOG.warn("Ollama request failed: $message")
                return ProviderResult.Failure(message)
            }

            val accumulatedText = StringBuilder()
            var tokenCount = 0
            var firstTokenReceived = false
            var firstTokenTimeMs = 0L
            val tokenIdleTimeoutSeconds = 30L

            val startTime = System.currentTimeMillis()
            val timerExecutor = Executors.newSingleThreadScheduledExecutor()
            val timerTask = timerExecutor.scheduleAtFixedRate({
                if (!firstTokenReceived) {
                    val elapsedSec = (System.currentTimeMillis() - startTime) / 1000
                    onChunk("Startup ${elapsedSec}s/${timeoutSeconds}s", null)
                }
            }, 0, 1, TimeUnit.SECONDS)

            val executor = Executors.newSingleThreadExecutor()
            try {
                BufferedReader(InputStreamReader(response.body(), Charsets.UTF_8)).use { reader ->
                    while (true) {
                        val future = executor.submit(Callable { reader.readLine() })
                        val currentTimeout = if (firstTokenReceived) tokenIdleTimeoutSeconds else timeoutSeconds
                        val line = try {
                            future.get(currentTimeout, TimeUnit.SECONDS)
                        } catch (_: TimeoutException) {
                            future.cancel(true)
                            val msg = if (firstTokenReceived) {
                                "Ollama generation stalled: no token received for ${tokenIdleTimeoutSeconds}s (received $tokenCount tokens)."
                            } else {
                                "Ollama request timed out after ${timeoutSeconds}s (text length: $baseTextLength chars). Increase request timeout in Settings -> LocalizePipe."
                            }
                            LOG.warn(msg)
                            return ProviderResult.Failure(msg)
                        }
                        if (line == null) break

                        if (line.isNotBlank()) {
                            try {
                                val element = json.parseToJsonElement(line).jsonObject
                                val chunk = element["response"]?.jsonPrimitive?.content
                                val done = element["done"]?.jsonPrimitive?.booleanOrNull ?: false
                                val evalCount = element["eval_count"]?.jsonPrimitive?.longOrNull
                                val evalDuration = element["eval_duration"]?.jsonPrimitive?.longOrNull

                                if (!chunk.isNullOrEmpty()) {
                                    accumulatedText.append(chunk)
                                    tokenCount++
                                    val now = System.currentTimeMillis()
                                    if (!firstTokenReceived) {
                                        firstTokenReceived = true
                                        firstTokenTimeMs = now
                                        timerTask.cancel(true)
                                    }
                                    val elapsedMs = now - firstTokenTimeMs
                                    val speed = if (elapsedMs > 50) {
                                        (tokenCount.toDouble() / (elapsedMs / 1000.0)).toFloat()
                                    } else null

                                    onChunk(accumulatedText.toString(), speed)
                                } else if (done && evalCount != null && evalDuration != null && evalDuration > 0) {
                                    val speed = (evalCount.toDouble() / (evalDuration.toDouble() / 1e9)).toFloat()
                                    onChunk(accumulatedText.toString(), speed)
                                }
                            } catch (_: Throwable) {
                                // ignore malformed line
                            }
                        }
                    }
                }
            } finally {
                timerTask.cancel(true)
                timerExecutor.shutdownNow()
                executor.shutdownNow()
            }

            val resultText = accumulatedText.toString().trimEnd('\n', '\r')
            if (resultText.isBlank()) {
                ProviderResult.Failure("Ollama returned an empty response")
            } else {
                ProviderResult.Success(resultText)
            }
        } catch (error: HttpTimeoutException) {
            val msg = "Ollama request timed out after ${timeoutSeconds}s (text length: $baseTextLength chars). Increase request timeout in Settings -> LocalizePipe."
            LOG.warn(msg, error)
            ProviderResult.Failure(msg)
        } catch (error: Throwable) {
            val detail = error.message?.takeIf { it.isNotBlank() }?.let { ": $it" } ?: ""
            LOG.warn("Ollama request failed at $baseUrl$detail", error)
            ProviderResult.Failure("Could not reach Ollama at $baseUrl$detail")
        }
    }

    private fun requestHuggingFace(
        baseText: String,
        translationContext: String?,
        sourceLangCode: String,
        targetLangCode: String,
        languageInstructions: String? = null,
        onChunk: (String) -> Unit = {},
    ): ProviderResult {
        val baseTimeout = settings.requestTimeoutSeconds()
        val effectiveTimeoutSeconds = maxOf(baseTimeout, baseTimeout + (baseText.length / 10).toLong())
        val startTime = System.currentTimeMillis()
        val timerExecutor = Executors.newSingleThreadScheduledExecutor()
        val timerTask = timerExecutor.scheduleAtFixedRate({
            val elapsedSec = (System.currentTimeMillis() - startTime) / 1000
            onChunk("Processing ${elapsedSec}s/${effectiveTimeoutSeconds}s")
        }, 0, 1, TimeUnit.SECONDS)

        val payload = buildJsonObject {
            put("inputs", buildPrompt(baseText, sourceLangCode, targetLangCode, translationContext, languageInstructions))
            put("parameters", buildJsonObject {
                put("return_full_text", JsonPrimitive(false))
            })
        }

        try {
            val response = executePostJson(
                url = "${settings.huggingFaceBaseUrl().trimEnd('/')}/models/${settings.huggingFaceModel()}",
                body = payload.toString(),
                bearerToken = settings.huggingFaceToken().ifBlank { null },
                timeoutSeconds = effectiveTimeoutSeconds,
            )

            if (response.statusCode == null) {
                val detail = response.errorMessage?.takeIf { it.isNotBlank() }?.let { ": $it" } ?: ""
                LOG.warn("Hugging Face is unreachable$detail")
                return ProviderResult.Failure("Could not reach Hugging Face: $detail".removeSuffix(": "))
            }
            val responseBody =
                response.body ?: return ProviderResult.Failure("Hugging Face returned an empty response body")
            if (response.statusCode !in 200..299) {
                LOG.warn("Hugging Face request failed with status ${response.statusCode}")
                return parseHuggingFaceResponse(responseBody)
            }

            return parseHuggingFaceResponse(responseBody)
        } finally {
            timerTask.cancel(true)
            timerExecutor.shutdownNow()
        }
    }

    private fun parseHuggingFaceResponse(rawResponse: String): ProviderResult {
        return try {
            val element = json.parseToJsonElement(rawResponse)
            when {
                element is JsonArray && element.isNotEmpty() -> {
                    val first = element.firstOrNull()?.jsonObject
                    val text = first?.get("generated_text")?.jsonPrimitive?.content
                    if (text.isNullOrBlank()) {
                        ProviderResult.Failure("Unexpected Hugging Face array response")
                    } else {
                        ProviderResult.Success(text)
                    }
                }

                element is JsonObject -> {
                    val error = element["error"]?.jsonPrimitive?.content
                    if (!error.isNullOrBlank()) {
                        ProviderResult.Failure(error)
                    } else {
                        val generated = element["generated_text"]?.jsonPrimitive?.content
                            ?: element["translation_text"]?.jsonPrimitive?.content
                        if (generated.isNullOrBlank()) {
                            ProviderResult.Failure("Unexpected Hugging Face response format")
                        } else {
                            ProviderResult.Success(generated)
                        }
                    }
                }

                else -> ProviderResult.Failure("Unexpected Hugging Face response type")
            }
        } catch (error: Throwable) {
            LOG.warn("Failed to parse Hugging Face response", error)
            ProviderResult.Failure("Failed to parse Hugging Face response: ${error.message}")
        }
    }

    private fun executePostJson(
        url: String,
        body: String,
        bearerToken: String?,
        timeoutSeconds: Long = settings.requestTimeoutSeconds(),
    ): HttpCallResult {
        return try {
            val client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(timeoutSeconds))
                .build()

            val requestBuilder = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .header("Content-Type", "application/json")
                .timeout(Duration.ofSeconds(timeoutSeconds))
                .POST(HttpRequest.BodyPublishers.ofString(body))

            if (!bearerToken.isNullOrBlank()) {
                requestBuilder.header("Authorization", "Bearer $bearerToken")
            }

            val response = client.send(requestBuilder.build(), HttpResponse.BodyHandlers.ofString())
            HttpCallResult(
                statusCode = response.statusCode(),
                body = response.body(),
                errorMessage = null,
            )
        } catch (error: Throwable) {
            HttpCallResult(
                statusCode = null,
                body = null,
                errorMessage = error.message,
            )
        }
    }

    private fun shouldAbortRemainingRows(message: String?): Boolean {
        if (message.isNullOrBlank()) {
            return false
        }
        return message.contains("Run `ollama pull", ignoreCase = true)
    }

    private sealed interface ProviderResult {
        data class Success(val text: String) : ProviderResult
        data class Failure(val message: String) : ProviderResult
    }

    private data class HttpCallResult(
        val statusCode: Int?,
        val body: String?,
        val errorMessage: String?,
    )

    private data class TranslationOutcome(
        val text: String?,
        val errorMessage: String?,
    )

    internal companion object {
        internal fun buildPrompt(
            baseText: String,
            sourceLangCode: String,
            targetLangCode: String,
            translationContext: String? = null,
            languageInstructions: String? = null,
        ): String {
            val normalizedContext = translationContext?.trim()?.takeIf { it.isNotEmpty() }
            val normalizedLanguageInstructions = languageInstructions?.trim()?.takeIf { it.isNotEmpty() }
            return buildString {
                appendLine("Translate from $sourceLangCode to $targetLangCode.")
                appendLine("Return only translated text.")
                appendLine("Preserve placeholders exactly (e.g. %1\$s, %d, {name}).")
                appendLine("Preserve XML tags exactly.")
                if (normalizedLanguageInstructions != null) {
                    appendLine("Language-specific instructions: $normalizedLanguageInstructions")
                }
                if (normalizedContext != null) {
                    appendLine("Use additional context only to disambiguate the translation. Do not mention it in the output.")
                    appendLine("Additional context: $normalizedContext")
                }
                append("Text: $baseText")
            }
        }

        /**
         * The label the prompt names the target language with. ChatML families were measured with an
         * English display name; the start_of_turn families were measured with a Gemma code. Passing
         * the wrong one is not cosmetic: `cnr_Latn` makes index-translate answer in Chinese, while
         * "Montenegrin (Latin)" produces Montenegrin.
         */
        internal fun targetLabelFor(promptTemplateId: String?, gemmaCode: String, localeTag: String): String {
            return if (promptTemplateId != null && promptTemplateId.contains("think")) {
                LocaleDisplayUtil.localeDisplayName(localeTag)
            } else {
                gemmaCode
            }
        }

        /**
         * `think: false` is the only switch that suppresses the reasoning channel through
         * `/api/generate`; `chat_template_kwargs.enable_thinking=false` is silently ignored there
         * and the monologue streams into `response` verbatim.
         */
        internal fun buildOllamaPayload(
            model: String,
            prompt: String,
            temperature: Float,
            runtimeMode: OllamaRuntimeMode,
            suppressThinking: Boolean,
        ): JsonObject {
            return buildJsonObject {
                put("model", model)
                put("stream", JsonPrimitive(true))
                put("prompt", prompt)
                if (suppressThinking) put("think", false)
                put("options", buildOllamaOptions(temperature = temperature, runtimeMode = runtimeMode))
            }
        }

        /**
         * True for the startup allocation failures a device too small for the model produces. Kept
         * narrow on purpose: a generic provider error must not trigger a silent second attempt.
         */
        internal fun isGpuAllocationFailure(message: String?): Boolean {
            if (message.isNullOrBlank()) return false
            val lower = message.lowercase()
            return lower.contains("out-of-memory during startup") ||
                lower.contains("failed to allocate pinned memory") ||
                lower.contains("unable to allocate vulkan0 buffer") ||
                lower.contains("failed to allocate vulkan0 buffer")
        }

        internal fun buildOllamaOptions(temperature: Float, runtimeMode: OllamaRuntimeMode): JsonObject {
            return buildJsonObject {
                put("temperature", temperature.toDouble())
                when (runtimeMode) {
                    OllamaRuntimeMode.AUTO -> Unit
                    OllamaRuntimeMode.CPU_ONLY -> put("num_gpu", 0)
                    OllamaRuntimeMode.GPU_PREFERRED -> put("num_gpu", 999)
                }
            }
        }

        internal fun formatOllamaFailureMessage(model: String, statusCode: Int, body: String?): String {
            val remoteError = extractJsonErrorMessage(body)
            val normalized = remoteError?.lowercase().orEmpty()
            val looksLikeMissingModel = statusCode == 404 ||
                    (normalized.contains("model") && normalized.contains("not found")) ||
                    normalized.contains("try pulling it first")

            if (looksLikeMissingModel) {
                val suffix = remoteError?.takeIf { it.isNotBlank() }?.let { " ($it)" } ?: ""
                return "Ollama model '$model' is not available locally. Run `ollama pull $model` and retry$suffix"
            }

            if (!remoteError.isNullOrBlank()) {
                return "Ollama request failed (HTTP $statusCode): $remoteError"
            }
            return "Ollama request failed (HTTP $statusCode)"
        }

        internal fun alignTrailingPeriodToSource(
            baseText: String,
            translatedText: String,
            removeAddedTrailingPeriod: Boolean,
        ): String {
            if (!removeAddedTrailingPeriod) {
                return translatedText
            }
            val baseTrimmed = baseText.trimEnd()
            if (baseTrimmed.endsWith(".")) {
                return translatedText
            }

            val translatedTrimmed = translatedText.trimEnd()
            if (!translatedTrimmed.endsWith(".") || translatedTrimmed.endsWith("...")) {
                return translatedText
            }

            val trailingWhitespace = translatedText.substring(translatedTrimmed.length)
            return translatedTrimmed.dropLast(1) + trailingWhitespace
        }

        internal fun normalizeEdgeEllipsisToSource(baseText: String, translatedText: String): String {
            var normalizedText = translatedText
            val baseTrimmed = baseText.trim()
            if (baseTrimmed.startsWith("...") || baseTrimmed.endsWith("...")) {
                return translatedText
            }

            if (baseTrimmed.startsWith("…")) {
                val leadingWhitespaceLength = normalizedText.indexOfFirst { !it.isWhitespace() }
                    .let { if (it == -1) normalizedText.length else it }
                val content = normalizedText.substring(leadingWhitespaceLength)
                if (content.startsWith("...")) {
                    normalizedText = normalizedText.substring(0, leadingWhitespaceLength) + "…" + content.drop(3)
                }
            }

            if (baseTrimmed.endsWith("…")) {
                val translatedTrimmedEnd = normalizedText.trimEnd()
                if (translatedTrimmedEnd.endsWith("...")) {
                    val trailingWhitespace = normalizedText.substring(translatedTrimmedEnd.length)
                    normalizedText = translatedTrimmedEnd.dropLast(3) + "…" + trailingWhitespace
                }
            }

            return normalizedText
        }

        internal fun normalizeTranslationToSource(
            baseText: String,
            translatedText: String,
            removeAddedTrailingPeriod: Boolean,
        ): String {
            val periodAligned = alignTrailingPeriodToSource(
                baseText = baseText,
                translatedText = translatedText,
                removeAddedTrailingPeriod = removeAddedTrailingPeriod,
            )
            return normalizeEdgeEllipsisToSource(
                baseText = baseText,
                translatedText = periodAligned,
            )
        }

        private fun extractJsonErrorMessage(body: String?): String? {
            if (body.isNullOrBlank()) {
                return null
            }
            return runCatching {
                val parsed = Json.parseToJsonElement(body)
                parsed.jsonObject["error"]?.jsonPrimitive?.content?.trim()
            }.getOrNull()
        }
    }
}

private val LOG = Logger.getInstance(LocalAiTranslationService::class.java)
