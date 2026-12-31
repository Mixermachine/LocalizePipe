package de.aarondietz.localizepipe.scan

import de.aarondietz.localizepipe.model.FolderBinding
import de.aarondietz.localizepipe.model.ResourceKind
import kotlinx.serialization.json.*
import java.nio.channels.FileChannel
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.nio.file.StandardOpenOption
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.locks.ReentrantLock

enum class SettingsFailureCode {
    MALFORMED_JSON,
    UNSUPPORTED_SCHEMA_VERSION,
    INVALID_STRUCTURE,
    AMBIGUOUS_LEGACY_SCOPE,
    READ_ERROR,
    FINGERPRINT_MISMATCH,
    WRITE_ERROR,
}

sealed class SettingsParseResult {
    data class Ok(val document: SettingsDocument) : SettingsParseResult()
    data class Failure(val code: SettingsFailureCode, val message: String) : SettingsParseResult()
}

sealed class SettingsReadResult {
    data class Ok(val document: SettingsDocument, val scope: RootScopeSettings, val rawFingerprint: String?) : SettingsReadResult()
    data class Failure(val code: SettingsFailureCode, val message: String) : SettingsReadResult()
}

sealed class SettingsWriteResult {
    data class Ok(val document: SettingsDocument, val scope: RootScopeSettings, val rawFingerprint: String?) : SettingsWriteResult()
    data class Failure(val code: SettingsFailureCode, val message: String) : SettingsWriteResult()
}

data class RootScopeSettings(
    val kind: ResourceKind = ResourceKind.ANDROID_RES,
    val rootRelativePath: String = "res",
    val languages: Map<String, LanguageSettings> = emptyMap(),
    val folderBindings: List<FolderBinding> = emptyList(),
) {
    fun isEmpty(): Boolean = languages.isEmpty() && folderBindings.isEmpty()
}

data class SettingsDocument(
    val schemaVersion: Int = 2,
    val rootScopes: Map<String, RootScopeSettings> = emptyMap(),
)

/** Shared per-parent lock and atomic temp-file write used by settings, metadata and journals. */
internal object LocaleStorageAtomic {
    private val locks = ConcurrentHashMap<String, ReentrantLock>()

    fun <T> withParentLock(parentPath: String, block: () -> T): T {
        val key = normalize(parentPath).lowercase()
        val lock = locks.getOrPut(key) { ReentrantLock() }
        lock.lock()
        try {
            return block()
        } finally {
            lock.unlock()
        }
    }

    fun writeTextAtomic(path: String, text: String) {
        val target = Path.of(path)
        val parent = target.parent ?: Path.of(".")
        Files.createDirectories(parent)
        val temp = parent.resolve(".${target.fileName}.${UUID.randomUUID()}.tmp")
        try {
            Files.write(temp, text.toByteArray(StandardCharsets.UTF_8), StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE)
            try {
                FileChannel.open(temp, StandardOpenOption.WRITE).use { channel -> channel.force(true) }
            } catch (_: Throwable) { }
            try {
                Files.move(temp, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
            } catch (_: Throwable) {
                Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING)
            }
        } finally {
            runCatching { Files.deleteIfExists(temp) }
        }
    }

    private fun normalize(path: String): String = path.replace('\\', '/').trimEnd('/')
}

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

    /** Legacy flat parse, retained for old files/tests. Production readers use [parseForRoot]/. */
    fun parse(rawJson: String): LocalizePipeSettings {
        if (rawJson.isBlank()) return LocalizePipeSettings()
        val root = runCatching { json.parseToJsonElement(rawJson).jsonObject }.getOrElse { return LocalizePipeSettings() }
        val rootScopes = root["rootScopes"] as? JsonObject
        if (rootScopes != null) {
            val scopes = parseScopesLenient(rootScopes)
            val first = scopes.values.firstOrNull()
            return LocalizePipeSettings(
                languages = first?.languages ?: emptyMap(),
                folderBindings = first?.folderBindings ?: emptyList(),
                rootKind = first?.kind,
                rootRelativePath = first?.rootRelativePath,
                rootScopes = scopes,
            )
        }
        val languages = (root["languages"] as? JsonObject)?.let(::parseLanguagesLenient) ?: emptyMap()
        val bindings = parseBindingsLenient(root["folderBindings"])
        return LocalizePipeSettings(languages = languages, folderBindings = bindings)
    }

    fun serialize(settings: LocalizePipeSettings): String {
        if (settings.rootScopes.isNotEmpty() || settings.folderBindings.isNotEmpty() || settings.rootKind != null) {
            val kind = settings.rootKind ?: ResourceKind.ANDROID_RES
            val relative = settings.rootRelativePath ?: "res"
            val key = scopeKey(kind, relative)
            val scopes = settings.rootScopes.toMutableMap()
            scopes[key] = RootScopeSettings(kind, relative, settings.languages, settings.folderBindings)
            return serializeDocument(SettingsDocument(2, scopes))
        }
        // Legacy v1 structure for existing callers/tests that do not provide root context.
        val jsonObject = buildJsonObject {
            put(DESCRIPTION_FIELD, JsonPrimitive(DESCRIPTION_TEXT))
            put("languages", buildJsonObject {
                settings.languages.toSortedMap().forEach { (localeTag, langSettings) ->
                    appendLanguage(jsonObject = this, localeTag = localeTag, langSettings = langSettings)
                }
            })
        }
        return json.encodeToString(JsonObject.serializer(), jsonObject) + "\n"
    }

    fun serializeForRoot(settings: LocalizePipeSettings, resourceRootPath: String, kind: ResourceKind): String {
        val relative = rootRelativePath(resourceRootPath)
        val key = scopeKey(kind, relative)
        val scopes = settings.rootScopes.toMutableMap()
        scopes[key] = RootScopeSettings(kind, relative, settings.languages, settings.folderBindings)
        return serializeDocument(SettingsDocument(2, scopes))
    }

    fun serializeDocument(document: SettingsDocument): String {
        val root = buildJsonObject {
            put(DESCRIPTION_FIELD, JsonPrimitive(DESCRIPTION_TEXT))
            put("schemaVersion", JsonPrimitive(2))
            put("rootScopes", buildJsonObject {
                document.rootScopes.toSortedMap().forEach { (key, scope) ->
                    put(key, buildJsonObject {
                        put("kind", JsonPrimitive(scope.kind.name))
                        put("rootRelativePath", JsonPrimitive(scope.rootRelativePath))
                        put("languages", buildJsonObject {
                            scope.languages.toSortedMap().forEach { (localeTag, langSettings) ->
                                appendLanguage(jsonObject = this, localeTag = localeTag, langSettings = langSettings)
                            }
                        })
                        put("folderBindings", buildJsonArray {
                            scope.folderBindings.sortedWith(compareBy<FolderBinding> { it.qualifier }.thenBy { it.id }).forEach { binding ->
                                addJsonObject {
                                    put("schemaVersion", JsonPrimitive(binding.schemaVersion))
                                    put("id", JsonPrimitive(binding.id))
                                    put("platformTag", JsonPrimitive(binding.platformTag))
                                    put("qualifier", JsonPrimitive(binding.qualifier))
                                    put("localeTag", JsonPrimitive(binding.localeTag))
                                    if (binding.originOperationId != null) put("originOperationId", JsonPrimitive(binding.originOperationId))
                                }
                            }
                        })
                    })
                }
            })
        }
        return json.encodeToString(JsonObject.serializer(), root) + "\n"
    }

    private fun appendLanguage(jsonObject: JsonObjectBuilder, localeTag: String, langSettings: LanguageSettings) {
        val instructions = langSettings.instructions?.trim()?.takeIf { it.isNotEmpty() }
        if (langSettings.translationLocaleTag != null || langSettings.disabled || instructions != null) {
            jsonObject.put(localeTag, buildJsonObject {
                if (langSettings.translationLocaleTag != null) put("translationLocaleTag", JsonPrimitive(langSettings.translationLocaleTag))
                if (langSettings.disabled) put("disabled", JsonPrimitive(true))
                if (instructions != null) {
                    put("instructions", JsonPrimitive(instructions))
                    if (langSettings.instructionsProvenance != null) put("instructionsProvenance", JsonPrimitive(langSettings.instructionsProvenance))
                    put("instructionMode", JsonPrimitive(langSettings.instructionMode.storageValue))
                }
            })
        }
    }

    fun languageSettingsFor(settings: LocalizePipeSettings, localeTag: String): LanguageSettings? = settings.languages[localeTag]

    fun scopeKey(kind: ResourceKind, rootRelativePath: String): String =
        "${kind.name}:${normalizeRelativeRoot(rootRelativePath)}"

    fun scopeKey(resourceRootPath: String, kind: ResourceKind): String =
        scopeKey(kind, rootRelativePath(resourceRootPath))

    fun rootRelativePath(resourceRootPath: String): String {
        val normalized = resourceRootPath.replace('\\', '/').trimEnd('/')
        return normalizeRelativeRoot(normalized.substringAfterLast('/', missingDelimiterValue = normalized))
    }

    private fun normalizeRelativeRoot(value: String): String = value.replace('\\', '/').trim('/')

    /** Strict document parse used by write paths. Blank/missing is an empty valid document. */
    fun parseDocumentStrict(rawJson: String): SettingsParseResult {
        if (rawJson.isBlank()) return SettingsParseResult.Ok(SettingsDocument())
        val root = runCatching { json.parseToJsonElement(rawJson).jsonObject }.getOrElse {
            return SettingsParseResult.Failure(SettingsFailureCode.MALFORMED_JSON, "Settings file is not valid JSON; refusing to overwrite it.")
        }
        if (root.containsKey("schemaVersion")) {
            val allowedTop = setOf(DESCRIPTION_FIELD, "schemaVersion", "rootScopes")
            val unknownTop = root.keys.filter { it !in allowedTop }
            if (unknownTop.isNotEmpty()) {
                return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "Settings v2 document contains unknown field(s): ${unknownTop.joinToString(", ")}.")
            }
            if (root.containsKey(DESCRIPTION_FIELD)) {
                val description = root.getValue(DESCRIPTION_FIELD) as? JsonPrimitive
                if (description == null || !description.isString) {
                    return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "Settings $DESCRIPTION_FIELD must be a string.")
                }
            }
            val versionElement = root["schemaVersion"]
                ?: return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "Settings schemaVersion is missing.")
            val versionPrimitive = versionElement as? JsonPrimitive
                ?: return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "Settings schemaVersion is not an integer.")
            if (versionPrimitive.isString) {
                return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "Settings schemaVersion is not an integer.")
            }
            val version = versionPrimitive.intOrNull
                ?: return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "Settings schemaVersion is not an integer.")
            if (version != 2) return SettingsParseResult.Failure(SettingsFailureCode.UNSUPPORTED_SCHEMA_VERSION, "Unsupported settings schemaVersion $version; this build only writes schemaVersion 2.")
            val scopesObj = root["rootScopes"] as? JsonObject
                ?: return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "schemaVersion 2 settings must contain rootScopes object.")
            val scopes = linkedMapOf<String, RootScopeSettings>()
            for ((key, value) in scopesObj) {
                val obj = value as? JsonObject ?: return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "rootScopes.$key must be an object.")
                val allowedScope = setOf("kind", "rootRelativePath", "languages", "folderBindings")
                val unknownScope = obj.keys.filter { it !in allowedScope }
                if (unknownScope.isNotEmpty()) {
                    return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "rootScopes.$key contains unknown field(s): ${unknownScope.joinToString(", ")}.")
                }
                val kindElement = obj["kind"]
                    ?: return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "rootScopes.$key.kind is missing/invalid.")
                val kindPrimitive = kindElement as? JsonPrimitive
                    ?: return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "rootScopes.$key.kind is missing/invalid.")
                if (!kindPrimitive.isString) {
                    return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "rootScopes.$key.kind is missing/invalid.")
                }
                val kind = runCatching { ResourceKind.valueOf(kindPrimitive.content) }.getOrNull()
                    ?: return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "rootScopes.$key.kind is missing/invalid.")
                val relativeElement = obj["rootRelativePath"]
                    ?: return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "rootScopes.$key.rootRelativePath is missing.")
                val relativePrimitive = relativeElement as? JsonPrimitive
                    ?: return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "rootScopes.$key.rootRelativePath is missing.")
                if (!relativePrimitive.isString) {
                    return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "rootScopes.$key.rootRelativePath is missing.")
                }
                val relative = normalizeRelativeRoot(relativePrimitive.content)
                if (relative.isBlank()) {
                    return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "rootScopes.$key.rootRelativePath is missing.")
                }
                if (key != scopeKey(kind, relative)) return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "rootScopes key '$key' does not match kind/rootRelativePath.")
                val languagesObj = obj["languages"] as? JsonObject ?: return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "rootScopes.$key.languages must be an object.")
                val languages = parseLanguagesStrict(languagesObj)
                    ?: return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "rootScopes.$key.languages contains an invalid entry.")
                val bindingsArr = if (obj.containsKey("folderBindings")) {
                    obj.getValue("folderBindings") as? JsonArray
                        ?: return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "rootScopes.$key.folderBindings must be an array.")
                } else JsonArray(emptyList())
                val bindings = parseBindingsStrict(bindingsArr)
                    ?: return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "rootScopes.$key.folderBindings contains an invalid entry.")
                scopes[key] = RootScopeSettings(kind, relative, languages, bindings)
            }
            return SettingsParseResult.Ok(SettingsDocument(2, scopes))
        }
        // Legacy flat languages file. Validate every present field strictly.
        val allowedLegacy = setOf(DESCRIPTION_FIELD, "languages", "folderBindings")
        val unknownLegacy = root.keys.filter { it !in allowedLegacy }
        if (unknownLegacy.isNotEmpty()) {
            return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "Legacy settings document contains unknown field(s): ${unknownLegacy.joinToString(", ")}.")
        }
        if (root.containsKey(DESCRIPTION_FIELD)) {
            val description = root.getValue(DESCRIPTION_FIELD) as? JsonPrimitive
            if (description == null || !description.isString) {
                return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "Legacy settings $DESCRIPTION_FIELD must be a string.")
            }
        }
        val languagesElement = root["languages"]
        if (languagesElement != null && languagesElement !is JsonObject) {
            return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "Legacy settings languages must be an object.")
        }
        val languagesObj = languagesElement as? JsonObject ?: JsonObject(emptyMap())
        val languages = parseLanguagesStrict(languagesObj)
            ?: return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "Legacy settings languages contain an invalid entry.")
        val bindingsArray = if (root.containsKey("folderBindings")) {
            root.getValue("folderBindings") as? JsonArray
                ?: return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "Legacy settings folderBindings must be an array.")
        } else JsonArray(emptyList())
        val bindings = parseBindingsStrict(bindingsArray)
            ?: return SettingsParseResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "Legacy settings folderBindings contain an invalid entry.")
        return SettingsParseResult.Ok(SettingsDocument(2, linkedMapOf(LEGACY_SCOPE_KEY to RootScopeSettings(ResourceKind.ANDROID_RES, "res", languages, bindings))))
    }

    /** Strict root-scoped parse. Legacy flat files are accepted only when the parent has one resource root. */
    fun parseForRoot(rawJson: String, resourceRootPath: String, kind: ResourceKind): SettingsReadResult {
        if (rawJson.isBlank()) return SettingsReadResult.Ok(SettingsDocument(), RootScopeSettings(kind, rootRelativePath(resourceRootPath)), null)
        val root = runCatching { json.parseToJsonElement(rawJson).jsonObject }.getOrElse {
            return SettingsReadResult.Failure(SettingsFailureCode.MALFORMED_JSON, "Settings file is not valid JSON; refusing to overwrite it.")
        }
        val hasRootScopes = root.containsKey("rootScopes") || root.containsKey("schemaVersion")
        if (hasRootScopes) {
            return when (val parsed = parseDocumentStrict(rawJson)) {
                is SettingsParseResult.Failure -> SettingsReadResult.Failure(parsed.code, parsed.message)
                is SettingsParseResult.Ok -> {
                    val relative = rootRelativePath(resourceRootPath)
                    val key = scopeKey(kind, relative)
                    SettingsReadResult.Ok(parsed.document, parsed.document.rootScopes[key] ?: RootScopeSettings(kind, relative), sha256(rawJson))
                }
            }
        }
        // Legacy flat file: reject if sibling roots could own it.
        if (hasAmbiguousLegacyScope(resourceRootPath)) {
            return SettingsReadResult.Failure(
                SettingsFailureCode.AMBIGUOUS_LEGACY_SCOPE,
                "Legacy flat settings file under '${resourceRootParentPath(resourceRootPath)}' could belong to more than one resource root; preserve it and associate explicitly.",
            )
        }
        return when (val parsed = parseDocumentStrict(rawJson)) {
            is SettingsParseResult.Failure -> SettingsReadResult.Failure(parsed.code, parsed.message)
            is SettingsParseResult.Ok -> {
                val legacy = parsed.document.rootScopes[LEGACY_SCOPE_KEY] ?: RootScopeSettings(kind, rootRelativePath(resourceRootPath))
                val relative = rootRelativePath(resourceRootPath)
                val scope = RootScopeSettings(kind, relative, legacy.languages, legacy.folderBindings)
                val doc = SettingsDocument(2, linkedMapOf(scopeKey(kind, relative) to scope))
                SettingsReadResult.Ok(doc, scope, sha256(rawJson))
            }
        }
    }

    fun loadForRoot(resourceRootPath: String, kind: ResourceKind): SettingsReadResult {
        val path = settingsFilePath(resourceRootPath)
        val file = Path.of(path)
        if (!Files.exists(file)) {
            return SettingsReadResult.Ok(SettingsDocument(), RootScopeSettings(kind, rootRelativePath(resourceRootPath)), null)
        }
        val raw = try { Files.readString(file, StandardCharsets.UTF_8) } catch (e: Throwable) {
            return SettingsReadResult.Failure(SettingsFailureCode.READ_ERROR, "Cannot read $path: ${e.message}")
        }
        return parseForRoot(raw, resourceRootPath, kind)
    }

    fun readScopeLenient(resourceRootPath: String, kind: ResourceKind): LocalizePipeSettings {
        return when (val read = loadForRoot(resourceRootPath, kind)) {
            is SettingsReadResult.Ok -> LocalizePipeSettings(
                languages = read.scope.languages,
                folderBindings = read.scope.folderBindings,
                rootKind = read.scope.kind,
                rootRelativePath = read.scope.rootRelativePath,
                rootScopes = read.document.rootScopes,
            )
            is SettingsReadResult.Failure -> LocalizePipeSettings()
        }
    }

    /**
     * Strict locked read-modify-write for one root scope. Preserves every other scope and all
     * bindings/languages in this scope; fails closed on corrupt/unsupported/ambiguous files.
     */
    fun updateRootScope(
        resourceRootPath: String,
        kind: ResourceKind,
        expectedFingerprint: String? = null,
        transform: (RootScopeSettings) -> RootScopeSettings,
    ): SettingsWriteResult {
        val path = settingsFilePath(resourceRootPath)
        val parentPath = resourceRootParentPath(resourceRootPath)
        return LocaleStorageAtomic.withParentLock(parentPath) {
            val read = loadForRoot(resourceRootPath, kind)
            if (read is SettingsReadResult.Failure) return@withParentLock SettingsWriteResult.Failure(read.code, read.message)
            val okRead = read as SettingsReadResult.Ok
            if (expectedFingerprint != null && okRead.rawFingerprint != expectedFingerprint) {
                return@withParentLock SettingsWriteResult.Failure(SettingsFailureCode.FINGERPRINT_MISMATCH, "Settings file changed while preparing the update; no changes were written.")
            }
            val updatedScope = try { transform(okRead.scope) } catch (e: Throwable) {
                return@withParentLock SettingsWriteResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "Settings update rejected: ${e.message}")
            }
            if (updatedScope.kind != kind || updatedScope.rootRelativePath != okRead.scope.rootRelativePath) {
                return@withParentLock SettingsWriteResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "Settings update attempted to change root scope identity.")
            }
            val scopes = okRead.document.rootScopes.toMutableMap()
            val key = scopeKey(kind, rootRelativePath(resourceRootPath))
            scopes[key] = updatedScope
            val document = SettingsDocument(2, scopes)
            val serialized = serializeDocument(document)
            try {
                LocaleStorageAtomic.writeTextAtomic(path, serialized)
            } catch (e: Throwable) {
                return@withParentLock SettingsWriteResult.Failure(SettingsFailureCode.WRITE_ERROR, "Cannot write $path: ${e.message}")
            }
            SettingsWriteResult.Ok(document, updatedScope, sha256(serialized))
        }
    }

    private fun parseLanguagesStrict(obj: JsonObject): Map<String, LanguageSettings>? {
        val allowedFields = setOf("translationLocaleTag", "disabled", "instructions", "instructionsProvenance", "instructionMode")
        val result = linkedMapOf<String, LanguageSettings>()
        for ((localeTag, value) in obj) {
            if (localeTag.isBlank()) return null
            val langObj = value as? JsonObject ?: return null
            if (langObj.keys.any { it !in allowedFields }) return null
            var translation: String? = null
            if (langObj.containsKey("translationLocaleTag")) {
                val element = langObj.getValue("translationLocaleTag")
                val primitive = element as? JsonPrimitive ?: return null
                if (!primitive.isString) return null
                val raw = primitive.content
                if (raw.isBlank()) return null
                translation = raw.trim()
            }
            var disabled = false
            if (langObj.containsKey("disabled")) {
                val element = langObj.getValue("disabled")
                val primitive = element as? JsonPrimitive ?: return null
                if (primitive.isString || primitive.booleanOrNull == null) return null
                disabled = primitive.booleanOrNull == true
            }
            var instructions: String? = null
            if (langObj.containsKey("instructions")) {
                val element = langObj.getValue("instructions")
                val primitive = element as? JsonPrimitive ?: return null
                if (!primitive.isString) return null
                val raw = primitive.content.trim()
                if (raw.isEmpty()) return null
                instructions = raw
            }
            var provenance: String? = null
            if (langObj.containsKey("instructionsProvenance")) {
                val element = langObj.getValue("instructionsProvenance")
                val primitive = element as? JsonPrimitive ?: return null
                if (!primitive.isString) return null
                val raw = primitive.content
                if (raw.isBlank()) return null
                provenance = raw
            }
            var mode = InstructionMode.OVERWRITE
            if (langObj.containsKey("instructionMode")) {
                val element = langObj.getValue("instructionMode")
                val primitive = element as? JsonPrimitive ?: return null
                if (!primitive.isString) return null
                val parsedMode = InstructionMode.fromStorage(primitive.content) ?: return null
                if (instructions == null) return null
                mode = parsedMode
            }
            if (instructions == null && provenance != null) return null
            result[localeTag] = LanguageSettings(translation, disabled, instructions, provenance, mode)
        }
        return result
    }

    /** Non-writing display parse: keeps legacy lenient normalization and ignores unknown future fields. */
    private fun parseLanguagesLenient(obj: JsonObject): Map<String, LanguageSettings> {
        val result = linkedMapOf<String, LanguageSettings>()
        for ((localeTag, value) in obj) {
            if (localeTag.isBlank()) continue
            val langObj = value as? JsonObject ?: return linkedMapOf()
            val translation = langObj["translationLocaleTag"]?.let { it as? JsonPrimitive }?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
            if (langObj.containsKey("translationLocaleTag") && translation == null && langObj["translationLocaleTag"] !is JsonNull) {
                val primitive = langObj["translationLocaleTag"] as? JsonPrimitive
                if (primitive?.isString != true) return linkedMapOf()
            }
            val disabledElement = langObj["disabled"]
            if (disabledElement != null && (disabledElement as? JsonPrimitive)?.booleanOrNull == null) return linkedMapOf()
            val disabled = (disabledElement as? JsonPrimitive)?.booleanOrNull ?: false
            val instructions = langObj["instructions"]?.let { it as? JsonPrimitive }?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
            val provenance = langObj["instructionsProvenance"]?.let { it as? JsonPrimitive }?.contentOrNull?.takeIf { it.isNotEmpty() }
            val rawMode = langObj["instructionMode"]?.let { it as? JsonPrimitive }?.contentOrNull
            val mode = if (instructions != null) InstructionMode.fromStorage(rawMode) ?: InstructionMode.OVERWRITE else InstructionMode.OVERWRITE
            result[localeTag] = LanguageSettings(translation, disabled, instructions, provenance, mode)
        }
        return result
    }

    private fun parseBindingsStrict(arr: JsonArray): List<FolderBinding>? {
        val allowedFields = setOf("schemaVersion", "id", "platformTag", "qualifier", "localeTag", "originOperationId")
        val result = mutableListOf<FolderBinding>()
        val seenQualifiers = mutableSetOf<String>()
        for (element in arr) {
            val obj = element as? JsonObject ?: return null
            if (obj.keys.any { it !in allowedFields }) return null
            val versionPrimitive = obj["schemaVersion"] as? JsonPrimitive ?: return null
            if (versionPrimitive.isString) return null
            val version = versionPrimitive.intOrNull ?: return null
            if (version != 1) return null
            fun requiredString(field: String): String? {
                val prim = obj[field] as? JsonPrimitive ?: return null
                if (!prim.isString) return null
                return prim.content.takeIf { it.isNotBlank() }
            }
            val id = requiredString("id") ?: return null
            val platformTag = requiredString("platformTag") ?: return null
            val qualifier = requiredString("qualifier") ?: return null
            if (!qualifier.startsWith("values-")) return null
            val localeTag = requiredString("localeTag") ?: return null
            val origin = if (obj.containsKey("originOperationId")) {
                requiredString("originOperationId") ?: return null
            } else null
            if (!seenQualifiers.add(qualifier.lowercase())) return null
            result += FolderBinding(version, id, platformTag, qualifier, localeTag, origin)
        }
        return result
    }

    private fun parseBindingsLenient(value: JsonElement?): List<FolderBinding> {
        val arr = value as? JsonArray ?: return emptyList()
        return parseBindingsStrict(arr) ?: emptyList()
    }

    private fun parseScopesLenient(obj: JsonObject): Map<String, RootScopeSettings> {
        val scopes = linkedMapOf<String, RootScopeSettings>()
        for ((key, value) in obj) {
            val scopeObj = value as? JsonObject ?: continue
            val kind = runCatching { ResourceKind.valueOf(scopeObj["kind"]?.jsonPrimitive?.contentOrNull ?: "") }.getOrNull() ?: continue
            val relative = scopeObj["rootRelativePath"]?.jsonPrimitive?.contentOrNull ?: continue
            val langs = (scopeObj["languages"] as? JsonObject)?.let(::parseLanguagesLenient) ?: emptyMap()
            val bindings = parseBindingsLenient(scopeObj["folderBindings"])
            scopes[key] = RootScopeSettings(kind, relative, langs, bindings)
        }
        return scopes
    }

    /**
     * True when a legacy flat file under this root's parent could belong to multiple eligible
     * resource roots. Current root is always eligible; direct sibling directories are eligible
     * when named res/composeResources or when they contain a values/strings.xml marker
     * (including values-XX/strings.xml). Unrelated siblings without markers are excluded.
     */
    fun hasAmbiguousLegacyScope(resourceRootPath: String): Boolean {
        val current = runCatching { Path.of(resourceRootPath.replace('\\', '/')).normalize().toAbsolutePath().normalize() }.getOrNull()
            ?: return false
        val parent = current.parent ?: return false
        if (!Files.isDirectory(parent)) return false
        val eligible = linkedSetOf<Path>()
        eligible.add(current)
        val children = runCatching {
            Files.list(parent).use { stream -> stream.filter { Files.isDirectory(it) }.toList() }
        }.getOrDefault(emptyList())
        for (dir in children) {
            val normalized = dir.toAbsolutePath().normalize()
            if (normalized == current) { eligible.add(normalized); continue }
            val name = dir.fileName?.toString().orEmpty()
            if (name == "res" || name == "composeResources" || hasLocaleRootMarker(dir)) {
                eligible.add(normalized)
            }
        }
        return eligible.size > 1
    }

    private fun hasLocaleRootMarker(root: Path): Boolean {
        if (Files.isRegularFile(root.resolve("values/strings.xml"))) return true
        return runCatching {
            Files.list(root).use { stream ->
                stream.anyMatch { child ->
                    Files.isDirectory(child) &&
                        child.fileName?.toString()?.startsWith("values-") == true &&
                        Files.isRegularFile(child.resolve("strings.xml"))
                }
            }
        }.getOrDefault(false)
    }

    private fun sha256(text: String): String = MessageDigest.getInstance("SHA-256")
        .digest(text.toByteArray(StandardCharsets.UTF_8))
        .joinToString("") { "%02x".format(it) }

    private const val LEGACY_SCOPE_KEY = "__legacy__"

    private fun resourceRootParentPath(resourceRootPath: String): String {
        val normalizedRoot = resourceRootPath.replace('\\', '/').trimEnd('/')
        return normalizedRoot.substringBeforeLast('/', missingDelimiterValue = normalizedRoot)
    }
}

data class LocalizePipeSettings(
    val languages: Map<String, LanguageSettings> = emptyMap(),
    /** Root-scoped canonical-folder bindings; preserved by every writer and allowed without a language row. */
    val folderBindings: List<FolderBinding> = emptyList(),
    /** Set by root-scoped reads/writes; legacy constructor callers leave these null. */
    val rootKind: ResourceKind? = null,
    val rootRelativePath: String? = null,
    /** Full v2 document view when read from disk, so writers can preserve sibling scopes. */
    val rootScopes: Map<String, RootScopeSettings> = emptyMap(),
)

enum class InstructionMode(val storageValue: String, val displayLabel: String) {
    APPEND("append", "Append"),
    OVERWRITE("overwrite", "Overwrite"),
    ;

    companion object {
        fun fromStorage(raw: String?): InstructionMode? = when (raw?.trim()?.lowercase()) {
            APPEND.storageValue -> APPEND
            OVERWRITE.storageValue -> OVERWRITE
            else -> null
        }
    }
}

data class LanguageSettings(
    val translationLocaleTag: String? = null,
    val disabled: Boolean = false,
    val instructions: String? = null,
    val instructionsProvenance: String? = null,
    val instructionMode: InstructionMode = InstructionMode.OVERWRITE,
)
