package de.aarondietz.localizepipe.scan

import de.aarondietz.localizepipe.model.PlatformLocaleRegistry
import de.aarondietz.localizepipe.model.ResourceKind
import java.util.Locale

/**
 * Pure qualifier text helpers. Platform canonical mapping lives in [PlatformLocaleRegistry];
 * these helpers never consult JDK/ICU locale data to invent platform qualifiers.
 */
object LocaleQualifierUtil {
    fun qualifierToLocaleTag(qualifierRaw: String): String? {
        val raw = qualifierRaw.trim().removePrefix("values-").takeIf { it.isNotEmpty() } ?: return null
        return parseQualifierTag(raw)
    }

    /**
     * Parse a folder qualifier to a normalized BCP47-shaped tag without mapping language aliases.
     * This is display/raw parsing only; runtime platform resolution is root/profile/binding-aware.
     */
    fun parseQualifierTag(raw: String): String? {
        if (raw.isBlank()) return null
        if (raw.startsWith("b+")) {
            val parts = raw.split('+').drop(1).filter { it.isNotBlank() }
            if (parts.isEmpty()) return null
            val lang = parts.first().lowercase(Locale.ROOT)
            if (!lang.matches(Regex("[a-z]{2,3}"))) return null
            val out = mutableListOf(lang)
            for ((index, part) in parts.drop(1).withIndex()) {
                when {
                    part.matches(Regex("[A-Za-z]{4}")) -> out.add(part[0].uppercase(Locale.ROOT) + part.substring(1).lowercase(Locale.ROOT))
                    part.matches(Regex("[A-Za-z]{2}")) -> out.add(part.uppercase(Locale.ROOT))
                    part.matches(Regex("\\d{3}")) -> out.add(part)
                    part.matches(Regex("[A-Za-z0-9]{5,8}")) -> out.add(part.lowercase(Locale.ROOT))
                    else -> return null
                }
            }
            return out.joinToString("-")
        }
        val chunks = raw.split('-').filter { it.isNotBlank() }
        if (chunks.isEmpty()) return null
        val language = chunks[0].lowercase(Locale.ROOT)
        if (!language.matches(Regex("[a-z]{2,3}"))) return null
        val out = mutableListOf(language)
        var i = 1
        while (i < chunks.size) {
            val chunk = chunks[i]
            when {
                chunk.matches(Regex("r[A-Za-z]{2}")) -> out.add(chunk.drop(1).uppercase(Locale.ROOT))
                chunk.matches(Regex("[A-Za-z]{4}")) -> out.add(chunk[0].uppercase(Locale.ROOT) + chunk.substring(1).lowercase(Locale.ROOT))
                chunk.matches(Regex("[A-Za-z]{2}")) -> out.add(chunk.uppercase(Locale.ROOT))
                chunk.matches(Regex("\\d{3}")) -> out.add(chunk)
                chunk.matches(Regex("[A-Za-z0-9]{5,8}")) -> out.add(chunk.lowercase(Locale.ROOT))
                else -> return null
            }
            i++
        }
        return out.joinToString("-")
    }

    /**
     * Compatibility helper used by display/path callers. New folder creation uses
     * [PlatformLocaleRegistry.canonicalCandidate] per kind/profile.
     */
    fun localeTagToQualifier(localeTag: String): String {
        val normalized = localeTag.trim().replace('_', '-')
        if (normalized.isBlank()) return ""
        val known = PlatformLocaleRegistry.canonicalCandidate(
            normalized,
            ResourceKind.ANDROID_RES,
            PlatformLocaleRegistry.ANDROID_DEFAULT_PROFILE,
        )
        if (known != null) return known.qualifier.removePrefix("values-")
        val arbitrary = PlatformLocaleRegistry.classifyArbitraryTag(
            normalized,
            ResourceKind.ANDROID_RES,
            PlatformLocaleRegistry.ANDROID_DEFAULT_PROFILE,
        )
        if (arbitrary != null) return arbitrary.qualifier.removePrefix("values-")
        // Syntax-only fallback for malformed/unregistered input (never produces a platform qualifier for UI use).
        val base = normalized.lowercase(Locale.ROOT).split('-')
        return when {
            base.isEmpty() -> ""
            base[0].length == 2 && base.size == 1 -> base[0]
            base[0].length == 2 && base.getOrNull(1)?.matches(Regex("[A-Za-z]{2}")) == true -> "${base[0]}-r${base[1].uppercase(Locale.ROOT)}"
            else -> "b+" + base.joinToString("+") { part ->
                when {
                    part.length == 4 && part.all { it.isLetter() } -> part[0].uppercase(Locale.ROOT) + part.substring(1).lowercase(Locale.ROOT)
                    part.length == 2 && part.all { it.isLetter() } -> part.uppercase(Locale.ROOT)
                    else -> part.lowercase(Locale.ROOT)
                }
            }
        }
    }
}
