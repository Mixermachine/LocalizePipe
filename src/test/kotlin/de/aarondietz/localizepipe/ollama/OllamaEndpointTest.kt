package de.aarondietz.localizepipe.ollama

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OllamaEndpointTest {
    private fun managed(url: String?): LocalOllamaEndpoint {
        val result = OllamaEndpoint.parseManaged(url)
        assertTrue("expected managed for $url, got $result", result is ManagedEndpointResult.Managed)
        return (result as ManagedEndpointResult.Managed).endpoint
    }

    private fun notManaged(url: String?): String {
        val result = OllamaEndpoint.parseManaged(url)
        assertTrue("expected not managed for $url, got $result", result is ManagedEndpointResult.NotManaged)
        return (result as ManagedEndpointResult.NotManaged).reason
    }

    @Test
    fun defaultAndBlankAndTrailingSlashesNormalizeToLoopback() {
        val endpoint = managed(null)
        assertEquals("http://127.0.0.1:11434", endpoint.baseUrl)
        assertEquals("http", endpoint.scheme)
        assertEquals("127.0.0.1", endpoint.host)
        assertEquals(11434, endpoint.port)
        assertEquals("127.0.0.1", endpoint.bindHost)
        assertEquals("127.0.0.1:11434", endpoint.ollamaHostEnv)

        assertEquals(endpoint, managed(""))
        assertEquals(endpoint, managed("   "))
        assertEquals(endpoint, managed("http://127.0.0.1:11434/"))
        assertEquals(endpoint, managed(" http://127.0.0.1:11434/// "))
    }

    @Test
    fun explicitCustomPortIsSupported() {
        val endpoint = managed("http://127.0.0.1:11455")
        assertEquals("http://127.0.0.1:11455", endpoint.baseUrl)
        assertEquals(11455, endpoint.port)
        assertEquals("127.0.0.1:11455", endpoint.ollamaHostEnv)
    }

    @Test
    fun ipv6LoopbackLiteralUsesBracketedEnvAndConcreteBindHost() {
        val endpoint = managed("http://[::1]:11455")
        assertEquals("http://[::1]:11455", endpoint.baseUrl)
        assertEquals("[::1]", endpoint.host)
        assertEquals("::1", endpoint.bindHost)
        assertEquals(11455, endpoint.port)
        assertEquals("[::1]:11455", endpoint.ollamaHostEnv)
        assertFalse("env must not be built by appending the port twice", endpoint.ollamaHostEnv.endsWith(":11455:11455"))
    }

    @Test
    fun localhostIsNotManagedBecauseBindFamilyIsAmbiguous() {
        val reason = notManaged("http://localhost:11434")
        assertTrue(reason.contains("127.0.0.1"))
        assertTrue(reason.contains("[::1]"))
    }

    @Test
    fun onlyExplicitLoopbackLiteralsAreManaged() {
        notManaged("http://127.0.0.2:11434")
        notManaged("http://0.0.0.0:11434")
        notManaged("http://[::]:11434")
        notManaged("http://192.168.178.41:11434")
        notManaged("http://example.com:11434")
        notManaged("http://localhost.localdomain:11434")
    }

    @Test
    fun missingOrInvalidPortIsRejected() {
        assertTrue(notManaged("http://127.0.0.1").contains("port"))
        assertTrue(notManaged("http://127.0.0.1:0").contains("http://127.0.0.1"))
        notManaged("http://127.0.0.1:65536")
        notManaged("http://127.0.0.1:abc")
    }

    @Test
    fun schemePathQueryFragmentAndCredentialsAreRejectedWithoutEchoingSecrets() {
        val https = notManaged("https://127.0.0.1:11434")
        assertTrue(https.contains("http"))
        assertTrue(notManaged("http://127.0.0.1:11434/api").contains("path"))
        assertTrue(notManaged("http://127.0.0.1:11434?x=1").contains("query"))
        assertTrue(notManaged("http://127.0.0.1:11434#frag").contains("fragment"))
        val userInfo = notManaged("http://user:super-secret@127.0.0.1:11434")
        assertTrue(userInfo.contains("credential"))
        assertFalse("reason must not echo userinfo", userInfo.contains("super-secret"))
        assertFalse("reason must not echo username", userInfo.contains("user:"))
    }

    @Test
    fun malformedUrlsAreRejectedWithStableReason() {
        notManaged("not a url")
        notManaged("http://")
        notManaged("http://127.0.0.1:11434extra")
    }

    @Test
    fun sanitizeForMessageStripsUserInfoAndQueryValues() {
        val sanitized = OllamaEndpoint.sanitizeForMessage("http://user:password@127.0.0.1:11434/api?token=abc#frag")
        assertFalse(sanitized.contains("password"))
        assertFalse(sanitized.contains("user:"))
        assertFalse(sanitized.contains("token=abc"))
        assertTrue(sanitized.contains("127.0.0.1:11434"))
        assertEquals("http://127.0.0.1:11434", OllamaEndpoint.sanitizeForMessage(" http://127.0.0.1:11434/ "))
        assertEquals("", OllamaEndpoint.sanitizeForMessage(null))
    }

    @Test
    fun normalizedDisplayUrlUsesDefaultAndStripsTrailingSlash() {
        assertEquals("http://127.0.0.1:11434", OllamaEndpoint.normalizedDisplayUrl(null))
        assertEquals("http://127.0.0.1:11434", OllamaEndpoint.normalizedDisplayUrl(" "))
        assertEquals("http://127.0.0.1:11455", OllamaEndpoint.normalizedDisplayUrl(" http://127.0.0.1:11455/ "))
    }
}
