package de.aarondietz.localizepipe.ollama

import java.net.URI
import java.net.URISyntaxException
import java.util.Locale

internal const val DEFAULT_OLLAMA_BASE_URL = "http://127.0.0.1:11434"

/**
 * A local Ollama endpoint that LocalizePipe is allowed to manage.
 *
 * [bindHost] is the concrete host passed to [java.net.InetSocketAddress] (no brackets); [host] is
 * the configured host in its normalized URI form (`127.0.0.1` or `[::1]`). [ollamaHostEnv] is the
 * single value set as `OLLAMA_HOST` when spawning (`bindHost:port`, with IPv6 bracketed).
 */
data class LocalOllamaEndpoint(
    val baseUrl: String,
    val scheme: String,
    val host: String,
    val port: Int,
    val bindHost: String,
    val ollamaHostEnv: String,
)

sealed interface ManagedEndpointResult {
    data class Managed(val endpoint: LocalOllamaEndpoint) : ManagedEndpointResult
    data class NotManaged(val reason: String) : ManagedEndpointResult
}

/**
 * Pure endpoint parsing for local Ollama process management.
 *
 * Phase 0 (2026-12-28) verified on Windows with Ollama 0.40.7:
 * - `OLLAMA_HOST=127.0.0.1:11434` binds IPv4 loopback and answers on `127.0.0.1`.
 * - `OLLAMA_HOST=localhost:11434` binds IPv6 `[::1]` only on this host, while a Java/OS client
 *   resolving `localhost` may try IPv4 first; it is therefore not managed (explicit literal hosts
 *   only, no DNS resolution).
 * - `OLLAMA_HOST=[::1]:11434` binds IPv6 loopback and answers `GET /api/version` when the Host
 *   header is bracketed.
 *
 * Only `127.0.0.1` and `[::1]` with an explicit port and plain `http` are managed. No DNS
 * resolution, no arbitrary `127.0.0.0/8`, no wildcard addresses, no credentials in the URL.
 */
object OllamaEndpoint {
    private const val SUPPORTED_HOSTS_REASON =
        "Local Ollama process management supports only http://127.0.0.1:<port> or http://[::1]:<port>."
    private const val INVALID_URL_REASON =
        "Invalid Ollama URL. Use http://127.0.0.1:<port> with an explicit port."

    fun defaultBaseUrl(): String = DEFAULT_OLLAMA_BASE_URL

    /**
     * A display-only normalization: trim, blank -> default, strip trailing slashes. It does not
     * remove credentials or query text; use [sanitizeForMessage] for user-visible messages. Callers
     * must not pass the result to the managed parser expecting it to succeed.
     */
    fun normalizedDisplayUrl(baseUrl: String?): String =
        baseUrl?.trim().orEmpty().ifBlank { DEFAULT_OLLAMA_BASE_URL }.trimEnd('/')

    /**
     * Removes userinfo and control characters from a URL so failure/status text never echoes
     * configured credentials. Non-URL text is returned trimmed and bounded.
     */
    fun sanitizeForMessage(value: String?): String {
        val raw = value?.trim().orEmpty()
        if (raw.isEmpty()) return ""
        val sanitized = runCatching {
            val uri = URI(raw)
            if (uri.scheme != null && uri.host != null) {
                val portPart = if (uri.port >= 0) ":${uri.port}" else ""
                buildString {
                    append(uri.scheme)
                    append("://")
                    append(uri.host)
                    append(portPart)
                    if (!uri.rawPath.isNullOrEmpty() && uri.rawPath != "/") append(uri.rawPath)
                    if (uri.rawQuery != null) {
                        append('?')
                        append("[redacted]")
                    }
                    if (uri.rawFragment != null) {
                        append('#')
                        append("[redacted]")
                    }
                }
            } else {
                // Strip userinfo/query-looking values even when the text is not a parseable URI.
                raw.replace(Regex("://[^/@\\s]+@"), "://[redacted]@")
                    .replace(Regex("\\?[^\\s]*"), "?[redacted]")
            }
        }.getOrElse {
            raw.replace(Regex("://[^/@\\s]+@"), "://[redacted]@")
                .replace(Regex("\\?[^\\s]*"), "?[redacted]")
        }
        return sanitized.filter { it == '\n' || it == '\t' || it.code >= 32 }.take(400)
    }

    fun parseManaged(baseUrl: String?): ManagedEndpointResult {
        val raw = baseUrl?.trim().orEmpty().ifBlank { DEFAULT_OLLAMA_BASE_URL }
        val trimmed = raw.trimEnd('/')
        val uri: URI = try {
            URI(trimmed)
        } catch (_: URISyntaxException) {
            return ManagedEndpointResult.NotManaged(INVALID_URL_REASON)
        }
        if (!uri.scheme.equals("http", ignoreCase = true)) {
            return ManagedEndpointResult.NotManaged(
                "Only plain http:// loopback URLs are managed; https and other schemes are not started.",
            )
        }
        if (uri.rawUserInfo != null || uri.rawAuthority?.contains('@') == true) {
            return ManagedEndpointResult.NotManaged(
                "Ollama URLs with credentials are not managed; remove the user info from the URL.",
            )
        }
        if (!uri.rawQuery.isNullOrEmpty() || !uri.rawFragment.isNullOrEmpty()) {
            return ManagedEndpointResult.NotManaged(
                "Ollama URLs with a query or fragment are not managed.",
            )
        }
        val path = uri.rawPath.orEmpty()
        if (path.isNotEmpty() && path != "/") {
            return ManagedEndpointResult.NotManaged(
                "Ollama base URLs with a path are not managed; use the scheme, host and port only.",
            )
        }
        if (uri.port == -1) {
            return ManagedEndpointResult.NotManaged(
                "Ollama URL needs an explicit port (for example http://127.0.0.1:11434).",
            )
        }
        if (uri.port !in 1..65535) {
            return ManagedEndpointResult.NotManaged(INVALID_URL_REASON)
        }
        val rawHost = uri.host?.lowercase(Locale.ROOT).orEmpty()
        if (rawHost.isEmpty()) {
            return ManagedEndpointResult.NotManaged(INVALID_URL_REASON)
        }
        return when (rawHost) {
            "127.0.0.1" -> ManagedEndpointResult.Managed(
                LocalOllamaEndpoint(
                    baseUrl = "http://127.0.0.1:${uri.port}",
                    scheme = "http",
                    host = "127.0.0.1",
                    port = uri.port,
                    bindHost = "127.0.0.1",
                    ollamaHostEnv = "127.0.0.1:${uri.port}",
                ),
            )
            // java.net.URI keeps IPv6 hosts bracketed in `.host` on some JDKs and unbracketed on
            // others; accept both representations of the loopback literal and normalize.
            "::1", "[::1]" -> ManagedEndpointResult.Managed(
                LocalOllamaEndpoint(
                    baseUrl = "http://[::1]:${uri.port}",
                    scheme = "http",
                    host = "[::1]",
                    port = uri.port,
                    bindHost = "::1",
                    ollamaHostEnv = "[::1]:${uri.port}",
                ),
            )
            else -> ManagedEndpointResult.NotManaged(SUPPORTED_HOSTS_REASON)
        }
    }
}
