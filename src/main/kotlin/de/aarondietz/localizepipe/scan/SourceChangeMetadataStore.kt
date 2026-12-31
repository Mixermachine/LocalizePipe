package de.aarondietz.localizepipe.scan

import de.aarondietz.localizepipe.model.ResourceKind
import kotlinx.serialization.json.*
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest

data class SourceChangeDocument(
    val schemaVersion: Int = 2,
    val rootScopes: Map<String, SourceChangeMetadata> = emptyMap(),
)

sealed class SourceMetadataReadResult {
    data class Ok(val document: SourceChangeDocument, val metadata: SourceChangeMetadata, val rawFingerprint: String?) : SourceMetadataReadResult()
    data class Failure(val code: SettingsFailureCode, val message: String) : SourceMetadataReadResult()
}

sealed class SourceMetadataWriteResult {
    data class Ok(val document: SourceChangeDocument, val metadata: SourceChangeMetadata, val rawFingerprint: String?) : SourceMetadataWriteResult()
    data class Failure(val code: SettingsFailureCode, val message: String) : SourceMetadataWriteResult()
}

object SourceChangeMetadataStore {
    private val json = Json { prettyPrint = true }
    private const val DESCRIPTION_FIELD = "description_of_file"
    private const val DESCRIPTION_TEXT =
        "LocalizePipe source hashes for detecting outdated translations. Hashes are constructed from string source + localizePipeContext field (if provided)."

    fun metadataFilePath(resourceRootPath: String): String {
        val parentPath = resourceRootParentPath(resourceRootPath)
        return "$parentPath/${SourceChangeMarkerSupport.METADATA_FILE_NAME}"
    }

    /** Legacy flat parser retained for existing tests/tools. Production paths use root-scoped APIs. */
    fun parse(rawJson: String): SourceChangeMetadata {
        if (rawJson.isBlank()) return SourceChangeMetadata()
        val root = runCatching { json.parseToJsonElement(rawJson).jsonObject }.getOrElse { return SourceChangeMetadata() }
        val scopes = root["rootScopes"] as? JsonObject
        if (scopes != null) {
            val first = parseDocumentLenient(root).rootScopes.values.firstOrNull()
            return first ?: SourceChangeMetadata()
        }
        return parseFlatLanguages(root)
    }

    fun serialize(metadata: SourceChangeMetadata): String {
        val jsonObject = buildJsonObject {
            put(DESCRIPTION_FIELD, JsonPrimitive(DESCRIPTION_TEXT))
            metadata.localeHashes.toSortedMap().forEach { (localeTag, keyHashes) ->
                put(localeTag, buildJsonObject {
                    keyHashes.toSortedMap().forEach { (key, hash) -> put(key, JsonPrimitive(hash)) }
                })
            }
        }
        return json.encodeToString(JsonObject.serializer(), jsonObject) + "\n"
    }

    fun serializeDocument(document: SourceChangeDocument): String {
        val root = buildJsonObject {
            put(DESCRIPTION_FIELD, JsonPrimitive(DESCRIPTION_TEXT))
            put("schemaVersion", JsonPrimitive(2))
            put("rootScopes", buildJsonObject {
                document.rootScopes.toSortedMap().forEach { (key, metadata) ->
                    put(key, buildJsonObject {
                        put("localeHashes", buildJsonObject {
                            metadata.localeHashes.toSortedMap().forEach { (localeTag, keyHashes) ->
                                put(localeTag, buildJsonObject {
                                    keyHashes.toSortedMap().forEach { (hashKey, hash) -> put(hashKey, JsonPrimitive(hash)) }
                                })
                            }
                        })
                    })
                }
            })
        }
        return json.encodeToString(JsonObject.serializer(), root) + "\n"
    }

    fun serializeForRoot(metadata: SourceChangeMetadata, resourceRootPath: String, kind: ResourceKind): String {
        val key = LocalizePipeSettingsStore.scopeKey(resourceRootPath, kind)
        return serializeDocument(SourceChangeDocument(2, mapOf(key to metadata)))
    }

    fun parseForRoot(rawJson: String, resourceRootPath: String, kind: ResourceKind): SourceMetadataReadResult {
        if (rawJson.isBlank()) return SourceMetadataReadResult.Ok(SourceChangeDocument(), SourceChangeMetadata(), null)
        val root = runCatching { json.parseToJsonElement(rawJson).jsonObject }.getOrElse {
            return SourceMetadataReadResult.Failure(SettingsFailureCode.MALFORMED_JSON, "Source hash file is not valid JSON; refusing to overwrite it.")
        }
        val hasV2 = root.containsKey("schemaVersion") || root.containsKey("rootScopes")
        if (hasV2) {
            val doc = parseDocumentStrict(rawJson_context = root) ?: return SourceMetadataReadResult.Failure(
                SettingsFailureCode.INVALID_STRUCTURE, "Source hash file schema is invalid; refusing to overwrite it.",
            )
            val key = LocalizePipeSettingsStore.scopeKey(resourceRootPath, kind)
            return SourceMetadataReadResult.Ok(doc, doc.rootScopes[key] ?: SourceChangeMetadata(), sha256(rawJson))
        }
        // Legacy flat source hash file.
        if (LocalizePipeSettingsStore.hasAmbiguousLegacyScope(resourceRootPath)) {
            return SourceMetadataReadResult.Failure(
                SettingsFailureCode.AMBIGUOUS_LEGACY_SCOPE,
                "Legacy flat source-hash file under '${resourceRootParentPath(resourceRootPath)}' could belong to more than one resource root; preserve it and associate explicitly.",
            )
        }
        val flat = parseFlatLanguagesStrict(root) ?: return SourceMetadataReadResult.Failure(
            SettingsFailureCode.INVALID_STRUCTURE,
            "Legacy source hash file is malformed (invalid locale entry or non-string/blank hash); refusing to overwrite it.",
        )
        val key = LocalizePipeSettingsStore.scopeKey(resourceRootPath, kind)
        return SourceMetadataReadResult.Ok(SourceChangeDocument(2, mapOf(key to flat)), flat, sha256(rawJson))
    }

    private fun parseDocumentStrict(rawJson_context: JsonObject): SourceChangeDocument? {
        val allowedTop = setOf(DESCRIPTION_FIELD, "schemaVersion", "rootScopes")
        if (rawJson_context.keys.any { it !in allowedTop }) return null
        if (rawJson_context.containsKey(DESCRIPTION_FIELD)) {
            val description = rawJson_context.getValue(DESCRIPTION_FIELD) as? JsonPrimitive ?: return null
            if (!description.isString) return null
        }
        val versionElement = rawJson_context["schemaVersion"] ?: return null
        val versionPrimitive = versionElement as? JsonPrimitive ?: return null
        if (versionPrimitive.isString) return null
        val version = versionPrimitive.intOrNull ?: return null
        if (version != 2) return null
        val scopes = rawJson_context["rootScopes"] as? JsonObject ?: return null
        val result = linkedMapOf<String, SourceChangeMetadata>()
        for ((scopeKey, value) in scopes) {
            val scope = value as? JsonObject ?: return null
            if (scope.keys.any { it != "localeHashes" }) return null
            val hashesObj = scope["localeHashes"] as? JsonObject ?: return null
            val localeHashes = linkedMapOf<String, Map<String, String>>()
            for ((localeTag, localeVal) in hashesObj) {
                if (localeTag.isBlank()) return null
                val localeObj = localeVal as? JsonObject ?: return null
                val keyHashes = linkedMapOf<String, String>()
                for ((hashKey, hashVal) in localeObj) {
                    if (hashKey.isBlank()) return null
                    val primitive = hashVal as? JsonPrimitive ?: return null
                    if (!primitive.isString) return null
                    val hash = primitive.content.trim()
                    if (hash.isBlank()) return null
                    keyHashes[hashKey] = hash
                }
                localeHashes[localeTag] = keyHashes
            }
            result[scopeKey] = SourceChangeMetadata(localeHashes)
        }
        return SourceChangeDocument(2, result)
    }

    private fun parseDocumentLenient(root: JsonObject): SourceChangeDocument {
        val scopes = root["rootScopes"] as? JsonObject ?: return SourceChangeDocument()
        val result = linkedMapOf<String, SourceChangeMetadata>()
        for ((key, value) in scopes) {
            val hashObj = (value as? JsonObject)?.get("localeHashes") as? JsonObject ?: continue
            result[key] = parseLocaleHashes(hashObj)
        }
        return SourceChangeDocument(2, result)
    }

    private fun parseFlatLanguagesStrict(root: JsonObject): SourceChangeMetadata? {
        val out = linkedMapOf<String, Map<String, String>>()
        for ((localeTag, value) in root) {
            if (localeTag == DESCRIPTION_FIELD) {
                val primitive = value as? JsonPrimitive ?: return null
                if (!primitive.isString) return null
                continue
            }
            if (localeTag.isBlank()) return null
            val localeObject = value as? JsonObject ?: return null
            val keyHashes = linkedMapOf<String, String>()
            for ((key, hashValue) in localeObject) {
                if (key.isBlank()) return null
                val primitive = hashValue as? JsonPrimitive ?: return null
                if (!primitive.isString) return null
                val hash = primitive.content.trim()
                if (hash.isBlank()) return null
                keyHashes[key] = hash
            }
            out[localeTag] = keyHashes
        }
        return SourceChangeMetadata(out)
    }

    private fun parseFlatLanguages(root: JsonObject): SourceChangeMetadata {
        val out = linkedMapOf<String, Map<String, String>>()
        for ((localeTag, value) in root) {
            if (localeTag == DESCRIPTION_FIELD || localeTag == "schemaVersion" || localeTag == "rootScopes") continue
            val localeObject = value as? JsonObject ?: continue
            val keyHashes = linkedMapOf<String, String>()
            for ((key, hashValue) in localeObject) {
                val hash = runCatching { hashValue.jsonPrimitive.content.trim() }.getOrNull().orEmpty()
                if (key.isNotBlank() && hash.isNotBlank()) keyHashes[key] = hash
            }
            if (keyHashes.isNotEmpty()) out[localeTag] = keyHashes
        }
        return SourceChangeMetadata(out)
    }

    private fun parseLocaleHashes(localeHashesObj: JsonObject): SourceChangeMetadata {
        val localeHashes = linkedMapOf<String, Map<String, String>>()
        for ((localeTag, localeValue) in localeHashesObj) {
            val localeObject = localeValue as? JsonObject ?: continue
            val keyHashes = linkedMapOf<String, String>()
            for ((key, hashValue) in localeObject) {
                val hash = runCatching { hashValue.jsonPrimitive.content.trim() }.getOrNull().orEmpty()
                if (key.isNotBlank() && hash.isNotBlank()) keyHashes[key] = hash
            }
            if (keyHashes.isNotEmpty()) localeHashes[localeTag] = keyHashes
        }
        return SourceChangeMetadata(localeHashes)
    }

    fun loadForRoot(resourceRootPath: String, kind: ResourceKind): SourceMetadataReadResult {
        val path = metadataFilePath(resourceRootPath)
        val file = Path.of(path)
        if (!Files.exists(file)) return SourceMetadataReadResult.Ok(SourceChangeDocument(), SourceChangeMetadata(), null)
        val raw = try { Files.readString(file, StandardCharsets.UTF_8) } catch (e: Throwable) {
            return SourceMetadataReadResult.Failure(SettingsFailureCode.READ_ERROR, "Cannot read $path: ${e.message}")
        }
        return parseForRoot(raw, resourceRootPath, kind)
    }

    fun readForRootLenient(resourceRootPath: String, kind: ResourceKind): SourceChangeMetadata =
        when (val read = loadForRoot(resourceRootPath, kind)) {
            is SourceMetadataReadResult.Ok -> read.metadata
            is SourceMetadataReadResult.Failure -> SourceChangeMetadata()
        }

    fun updateForRoot(
        resourceRootPath: String,
        kind: ResourceKind,
        expectedFingerprint: String? = null,
        transform: (SourceChangeMetadata) -> SourceChangeMetadata,
    ): SourceMetadataWriteResult {
        val path = metadataFilePath(resourceRootPath)
        val parentPath = resourceRootParentPath(resourceRootPath)
        return LocaleStorageAtomic.withParentLock(parentPath) {
            val read = loadForRoot(resourceRootPath, kind)
            if (read is SourceMetadataReadResult.Failure) return@withParentLock SourceMetadataWriteResult.Failure(read.code, read.message)
            val ok = read as SourceMetadataReadResult.Ok
            if (expectedFingerprint != null && ok.rawFingerprint != expectedFingerprint) {
                return@withParentLock SourceMetadataWriteResult.Failure(SettingsFailureCode.FINGERPRINT_MISMATCH, "Source hash file changed while preparing the update; no changes written.")
            }
            val updated = try { transform(ok.metadata) } catch (e: Throwable) {
                return@withParentLock SourceMetadataWriteResult.Failure(SettingsFailureCode.INVALID_STRUCTURE, "Source hash update rejected: ${e.message}")
            }
            val key = LocalizePipeSettingsStore.scopeKey(resourceRootPath, kind)
            val scopes = ok.document.rootScopes.toMutableMap()
            scopes[key] = updated
            val document = SourceChangeDocument(2, scopes)
            val serialized = serializeDocument(document)
            try {
                LocaleStorageAtomic.writeTextAtomic(path, serialized)
            } catch (e: Throwable) {
                return@withParentLock SourceMetadataWriteResult.Failure(SettingsFailureCode.WRITE_ERROR, "Cannot write $path: ${e.message}")
            }
            SourceMetadataWriteResult.Ok(document, updated, sha256(serialized))
        }
    }

    fun upsertHash(metadata: SourceChangeMetadata, localeTag: String, key: String, hash: String): SourceChangeMetadata {
        val mutable = metadata.localeHashes.mapValuesTo(linkedMapOf()) { (_, keyHashes) -> keyHashes.toMutableMap() }
        val localeHashes = mutable.getOrPut(localeTag) { linkedMapOf() }
        localeHashes[key] = hash
        return SourceChangeMetadata(mutable)
    }

    fun removeHash(metadata: SourceChangeMetadata, localeTag: String, key: String): SourceChangeMetadata {
        val mutable = metadata.localeHashes.mapValuesTo(linkedMapOf()) { (_, keyHashes) -> keyHashes.toMutableMap() }
        val localeHashes = mutable[localeTag] ?: return metadata
        localeHashes.remove(key)
        if (localeHashes.isEmpty()) mutable.remove(localeTag)
        return SourceChangeMetadata(mutable)
    }

    fun hashFor(metadata: SourceChangeMetadata, localeTag: String, key: String): String? = metadata.localeHashes[localeTag]?.get(key)

    private fun sha256(text: String): String = MessageDigest.getInstance("SHA-256")
        .digest(text.toByteArray(StandardCharsets.UTF_8))
        .joinToString("") { "%02x".format(it) }

    private fun resourceRootParentPath(resourceRootPath: String): String {
        val normalizedRoot = normalizeResourceRootPath(resourceRootPath)
        return normalizedRoot.substringBeforeLast('/', missingDelimiterValue = normalizedRoot)
    }

    private fun normalizeResourceRootPath(resourceRootPath: String): String =
        resourceRootPath.replace('\\', '/').trimEnd('/')
}

data class SourceChangeMetadata(
    val localeHashes: Map<String, Map<String, String>> = emptyMap(),
) {
    fun isEmpty(): Boolean = localeHashes.isEmpty()
}
