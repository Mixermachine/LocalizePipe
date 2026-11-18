package de.aarondietz.localizepipe.scan

import kotlinx.serialization.json.*

object LocalizePipeSettingsStore {
    const val SETTINGS_FILE_NAME = "localizepipe-settings.json"
    private val json = Json { prettyPrint = true }
    private const val DESCRIPTION_FIELD = "description_of_file"
    private const val DESCRIPTION_TEXT =
        "LocalizePipe per-language translation settings."

    fun settingsFilePath(resourceRootPath: String): String {
        val parentPath = resourceRootParentPath(resourceRootPath)
        return "$parentPath/$SETTINGS_FILE_NAME"
    }

    fun parse(rawJson: String): LocalizePipeSettings {
        if (rawJson.isBlank()) {
            return LocalizePipeSettings()
        }

        val root = runCatching { json.parseToJsonElement(rawJson).jsonObject }.getOrElse { return LocalizePipeSettings() }
        val languagesObj = root["languages"] as? JsonObject ?: return LocalizePipeSettings()

        val languagesMap = linkedMapOf<String, LanguageSettings>()
        for ((localeTag, langVal) in languagesObj) {
            val langObj = langVal as? JsonObject ?: continue
            val translationLocaleTag = runCatching { langObj["translationLocaleTag"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() } }.getOrNull()
            val disabled = runCatching { langObj["disabled"]?.jsonPrimitive?.booleanOrNull }.getOrNull() ?: false
            val instructions = runCatching { langObj["instructions"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() } }.getOrNull()
            val instructionsProvenance = runCatching { langObj["instructionsProvenance"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotEmpty() } }.getOrNull()

            languagesMap[localeTag] = LanguageSettings(
                translationLocaleTag = translationLocaleTag,
                disabled = disabled,
                instructions = instructions,
                instructionsProvenance = instructionsProvenance,
            )
        }

        return LocalizePipeSettings(languages = languagesMap)
    }

    fun serialize(settings: LocalizePipeSettings): String {
        val jsonObject = buildJsonObject {
            put(DESCRIPTION_FIELD, JsonPrimitive(DESCRIPTION_TEXT))
            put("languages", buildJsonObject {
                settings.languages.toSortedMap().forEach { (localeTag, langSettings) ->
                    if (langSettings.translationLocaleTag != null || langSettings.disabled || langSettings.instructions != null) {
                        put(localeTag, buildJsonObject {
                            if (langSettings.translationLocaleTag != null) {
                                put("translationLocaleTag", JsonPrimitive(langSettings.translationLocaleTag))
                            }
                            if (langSettings.disabled) {
                                put("disabled", JsonPrimitive(true))
                            }
                            if (langSettings.instructions != null) {
                                put("instructions", JsonPrimitive(langSettings.instructions))
                                if (langSettings.instructionsProvenance != null) {
                                    put("instructionsProvenance", JsonPrimitive(langSettings.instructionsProvenance))
                                }
                            }
                        })
                    }
                }
            })
        }
        return json.encodeToString(JsonObject.serializer(), jsonObject) + "\n"
    }

    fun languageSettingsFor(settings: LocalizePipeSettings, localeTag: String): LanguageSettings? {
        return settings.languages[localeTag]
    }

    private fun resourceRootParentPath(resourceRootPath: String): String {
        val normalizedRoot = resourceRootPath.replace('\\', '/').trimEnd('/')
        return normalizedRoot.substringBeforeLast('/', missingDelimiterValue = normalizedRoot)
    }
}

data class LocalizePipeSettings(
    val languages: Map<String, LanguageSettings> = emptyMap(),
)

data class LanguageSettings(
    val translationLocaleTag: String? = null,
    val disabled: Boolean = false,
    val instructions: String? = null,
    /**
     * Stored provenance of [instructions] (D17): `SUPPLIED@<datasetVersion>` when the text came
     * from the measured dataset, `CUSTOM` once it was edited. Stored rather than inferred —
     * the store drops empty strings and the dialog copies text, so equality proves nothing.
     */
    val instructionsProvenance: String? = null,
)
