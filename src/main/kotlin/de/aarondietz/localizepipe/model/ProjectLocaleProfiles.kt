package de.aarondietz.localizepipe.model

import com.intellij.openapi.project.Project
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path

/**
 * Resolves the frozen platform profile used by the registry. Never guesses an unsupported
 * or absent version: absent/ambiguous/unparseable/out-of-range metadata returns null
 * (UNKNOWN_PROFILE), while existing syntax-valid folders remain readable/translatable.
 */
object ProjectLocaleProfiles {
    fun forProject(project: Project?, kind: ResourceKind, explicitProfileId: String? = null): String? {
        if (explicitProfileId != null) return validProfileOrNull(kind, explicitProfileId)
        return forBasePath(project?.basePath, kind)
    }

    fun forBasePath(basePath: String?, kind: ResourceKind): String? {
        val path = basePath?.let { runCatching { Path.of(it) }.getOrNull() } ?: return null
        if (!Files.isDirectory(path)) return null
        val sources = collectGradleSources(path)
        if (sources.scripts.isBlank() && sources.catalog.isBlank()) return null
        return if (kind == ResourceKind.ANDROID_RES) {
            resolveAndroidScripts(sources.scripts)
        } else {
            resolveComposeSources(sources.scripts, sources.catalog)
        }
    }

    fun validProfileOrNull(kind: ResourceKind, profileId: String): String? {
        val p = PlatformLocaleRegistry.profile(profileId) ?: return null
        return if (p.kind == kind.name) profileId else null
    }

    fun resolveAndroid(text: String): String? = resolveAndroidScripts(splitCombinedGradleText(text).scripts)

    private fun resolveAndroidScripts(scriptText: String): String? {
        val clean = stripComments(scriptText)
        val matches = Regex(
            """\bminSdk(?:Version)?\s*(?:=\s*|\s+)["']?(\d+)["']?(?=\s*(?:$|[;,)}]))""",
            RegexOption.MULTILINE,
        ).findAll(clean).filter { !isInsideStringLiteral(clean, it.range.first) }
        val values = matches.mapNotNull { it.groupValues[1].toIntOrNull() }.toSet()
        if (values.isEmpty() || values.size != 1) return null
        val minSdk = values.single()
        return when (minSdk) {
            in 21..35 -> PlatformLocaleRegistry.ANDROID_DEFAULT_PROFILE
            36 -> "ANDROID_API_36"
            else -> null
        }
    }

    private fun isInsideStringLiteral(text: String, offset: Int): Boolean {
        var i = 0
        var quote: Char? = null
        var triple = false
        while (i < offset && i < text.length) {
            val c = text[i]
            if (quote == null) {
                if (c == '"' || c == '\'') {
                    if (c == '"' && text.startsWith("\"\"\"", i)) {
                        quote = '"'
                        triple = true
                        i += 3
                        continue
                    }
                    quote = c
                    triple = false
                }
                i++
                continue
            }
            if (triple) {
                if (text.startsWith("\"\"\"", i)) {
                    quote = null
                    triple = false
                    i += 3
                    continue
                }
                i++
                continue
            }
            if (c == '\\') {
                i += 2
                continue
            }
            if (c == quote) {
                quote = null
            }
            i++
        }
        return quote != null
    }

    fun resolveCompose(text: String): String? {
        val sources = splitCombinedGradleText(text)
        return resolveComposeSources(sources.scripts, sources.catalog)
    }

    private fun resolveComposeSources(scriptText: String, catalogText: String): String? {
        val clean = stripComments(scriptText)
        val cleanCatalog = stripComments(catalogText)
        val candidates = mutableListOf<String>()
        val versionToken = """["']?([0-9]+(?:\.[0-9]+)*[A-Za-z0-9._+-]*)["']?(?=[ \t]*(?:$|[;,)}])|[ \t]+apply(?:\s*\(\s*(?:false|true)\s*\)|\s+(?:false|true))[ \t]*(?:$|[;,)}]))"""
        val versionPrefix = """(?:\s*=\s*|\s*\(\s*|\s+)"""
        val directPatterns = listOf(
            // Exact Compose Multiplatform plugin coordinate/version property; never match
            // Kotlin's kotlin.plugin.compose plugin or arbitrary dependency coordinates.
            Regex("""(?<![\w.-])org\.jetbrains\.compose(?![\w.:-])[^\n\r]*?\bversion""" + versionPrefix + versionToken, RegexOption.MULTILINE),
            Regex("""(?<![\w.-])org\.jetbrains\.compose(?![\w.:-])\s*=\s*""" + versionToken, RegexOption.MULTILINE),
        )
        for (pattern in directPatterns) {
            for (m in pattern.findAll(clean)) parseMajorMinor(m.groupValues[1])?.let { candidates += it }
        }
        val versions = parseCatalogVersions(cleanCatalog)
        val catalogPlugins = parseCatalogComposePlugins(cleanCatalog)

        // Direct Compose plugin declaration whose version comes from a version catalog alias.
        val directRefPattern = Regex(
            """(?<![\w.-])org\.jetbrains\.compose(?![\w.:-])[^\n\r]*?\bversion""" + versionPrefix +
                """libs\.versions\.([A-Za-z0-9_.-]+?)(?:\.get\(\))?(?![A-Za-z0-9_.-])""",
            RegexOption.MULTILINE,
        )
        for (m in directRefPattern.findAll(clean)) {
            val raw = lookupCatalogVersion(versions, m.groupValues[1]) ?: return null
            val parsed = parseMajorMinor(raw) ?: return null
            candidates += parsed
        }

        // Version catalog [plugins] entries apply only when a build script references the
        // Compose plugin alias (also handle dotted accessors for hyphenated aliases).
        val pluginRefs = Regex("""(?<![A-Za-z0-9_.])libs\.plugins\.([A-Za-z0-9_.-]+)""")
        for (m in pluginRefs.findAll(clean)) {
            val accessor = normalizeCatalogAccessor(m.groupValues[1].removeSuffix(".get"))
            val plugin = catalogPlugins[accessor] ?: continue
            val raw = when {
                plugin.versionRef != null -> lookupCatalogVersion(versions, plugin.versionRef) ?: return null
                plugin.versionLiteral != null -> plugin.versionLiteral
                else -> return null
            }
            val parsed = parseMajorMinor(raw) ?: return null
            candidates += parsed
        }

        val distinct = candidates.distinct()
        if (distinct.size != 1) return null
        return when (distinct.single()) {
            "1.9" -> "COMPOSE_1_9"
            "1.10" -> "COMPOSE_1_10"
            else -> null
        }
    }

    private data class ComposeCatalogPlugin(val versionRef: String?, val versionLiteral: String?)

    private fun normalizeCatalogAccessor(value: String): String =
        value.trim().trim('"', '\'', '.', '_', '-').lowercase().replace('_', '.').replace('-', '.')

    private data class CatalogVersions(val values: Map<String, String>, val ambiguous: Set<String>)

    private fun lookupCatalogVersion(versions: CatalogVersions, alias: String): String? {
        val normalized = normalizeCatalogAccessor(alias)
        if (normalized in versions.ambiguous.map(::normalizeCatalogAccessor).toSet()) return null
        versions.values[alias]?.let { return it }
        val matches = versions.values.entries.filter { normalizeCatalogAccessor(it.key) == normalized }.map { it.value }.distinct()
        return matches.singleOrNull()
    }

    private fun parseMajorMinor(raw: String?): String? {
        val value = raw?.trim()?.trim('"', '\'') ?: return null
        val m = Regex("""^(\d+)\.(\d+)(?:\.\d+)?$""").matchEntire(value) ?: return null
        return "${m.groupValues[1]}.${m.groupValues[2]}"
    }

    private fun parseCatalogVersions(clean: String): CatalogVersions {
        val section = Regex("""(?ms)^\s*\[versions]\s*$(.*?)(?=^\s*\[|\z)""").find(clean)?.groupValues?.get(1) ?: return CatalogVersions(emptyMap(), emptySet())
        val out = linkedMapOf<String, String>()
        val ambiguous = mutableSetOf<String>()
        for (line in section.lineSequence()) {
            val m = Regex("""^\s*["']?([A-Za-z0-9_.-]+)["']?\s*=\s*["']([^"']+)["']\s*$""").matchEntire(line) ?: continue
            val key = m.groupValues[1]
            val value = m.groupValues[2]
            val existing = out[key]
            if (existing != null && existing != value) {
                ambiguous += key
            } else {
                out[key] = value
            }
        }
        return CatalogVersions(out, ambiguous)
    }

    private fun parseCatalogComposePlugins(clean: String): Map<String, ComposeCatalogPlugin> {
        val section = Regex("""(?ms)^\s*\[plugins]\s*$(.*?)(?=^\s*\[|\z)""").find(clean)?.groupValues?.get(1) ?: return emptyMap()
        val out = linkedMapOf<String, ComposeCatalogPlugin>()
        val composePluginId = Regex("""\bid\s*=\s*["']org\.jetbrains\.compose["']""")
        val entry = Regex("""(?ms)^\s*["']?([A-Za-z0-9_.-]+)["']?\s*=\s*\{([^}]*)\}""")
        for (m in entry.findAll(section)) {
            val alias = m.groupValues[1]
            val body = m.groupValues[2]
            if (!composePluginId.containsMatchIn(body)) continue
            val ref = Regex("""version\.ref\s*=\s*["']([^"']+)["']""").find(body)?.groupValues?.get(1)
            val literal = if (ref == null) {
                Regex("""(?:^|[,{])\s*version\s*=\s*["']([^"']+)["']""").find(body)?.groupValues?.get(1)
            } else null
            out[normalizeCatalogAccessor(alias)] = ComposeCatalogPlugin(ref, literal)
        }
        return out
    }

    private fun stripComments(text: String): String {
        val withoutBlock = text.replace(Regex("/\\*[\\s\\S]*?\\*/"), "")
        return withoutBlock.lines().joinToString("\n") { line ->
            val withoutToml = line.replace(Regex("#.*$"), "")
            withoutToml.replace(Regex("//.*$"), "")
        }
    }

    private data class GradleTextSources(val scripts: String, val catalog: String)

    private fun splitCombinedGradleText(text: String): GradleTextSources {
        val scriptLines = mutableListOf<String>()
        val catalogLines = mutableListOf<String>()
        var inCatalogSection = false
        val sectionHeader = Regex("""^\s*\[[^]]+]\s*$""")
        val tomlEntry = Regex("""^\s*["']?[A-Za-z0-9_.-]+["']?\s*=""")
        for (line in text.lines()) {
            val trimmed = line.trim()
            if (sectionHeader.matches(line)) {
                inCatalogSection = true
                catalogLines.add(line)
                continue
            }
            if (inCatalogSection) {
                val looksLikeCatalog = trimmed.isEmpty() || trimmed.startsWith("#") ||
                    tomlEntry.containsMatchIn(line) || trimmed.startsWith("}") || trimmed.startsWith("{")
                if (looksLikeCatalog) {
                    catalogLines.add(line)
                    continue
                }
                inCatalogSection = false
            }
            scriptLines.add(line)
        }
        return GradleTextSources(scriptLines.joinToString("\n"), catalogLines.joinToString("\n"))
    }

    private fun collectGradleSources(base: Path): GradleTextSources {
        if (!Files.isDirectory(base)) return GradleTextSources("", "")
        val files = mutableListOf<Path>()
        base.resolve("build.gradle.kts").takeIf { Files.isRegularFile(it) }?.let { files.add(it) }
        base.resolve("build.gradle").takeIf { Files.isRegularFile(it) }?.let { files.add(it) }
        // A small, bounded scan of module build files (depth <= 3; no buildSrc/build-logic).
        runCatching {
            Files.walk(base, 3).use { stream ->
                stream.filter { p ->
                    val normalized = p.toString().replace('\\', '/')
                    val relative = runCatching { base.relativize(p).toString().replace('\\', '/') }.getOrDefault("")
                    Files.isRegularFile(p) &&
                        (p.fileName.toString() == "build.gradle.kts" || p.fileName.toString() == "build.gradle") &&
                        !normalized.contains("/build/") &&
                        !relative.startsWith("buildSrc/") &&
                        !relative.startsWith("build-logic/") &&
                        !relative.contains("/buildSrc/") &&
                        !relative.contains("/build-logic/")
                }.limit(80).forEach { files.add(it) }
            }
        }
        val scriptText = files.distinct().joinToString("\n") { p ->
            runCatching { String(Files.readAllBytes(p), StandardCharsets.UTF_8) }.getOrDefault("")
        }
        val catalogText = base.resolve("gradle/libs.versions.toml").takeIf { Files.isRegularFile(it) }?.let { p ->
            runCatching { String(Files.readAllBytes(p), StandardCharsets.UTF_8) }.getOrDefault("")
        }.orEmpty()
        return GradleTextSources(scriptText, catalogText)
    }
}
