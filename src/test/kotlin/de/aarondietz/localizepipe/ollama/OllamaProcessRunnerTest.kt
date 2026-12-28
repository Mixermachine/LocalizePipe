package de.aarondietz.localizepipe.ollama

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.StringReader

class OllamaProcessRunnerTest {
    @Test
    fun boundedLineReaderSplitsLongLinesAndNormalizesCrlf() {
        val long = "x".repeat(10)
        val reader = BoundedLineReader(StringReader("$long\r\nshort\n\r\n"), maxChars = 4)
        assertEquals("xxxx", reader.readLine())
        assertEquals("xxxx", reader.readLine())
        assertEquals("xx", reader.readLine())
        assertEquals("shor", reader.readLine())
        assertEquals("t", reader.readLine())
        assertEquals("", reader.readLine())
        assertNull(reader.readLine())
    }

    @Test
    fun boundedLineReaderNeverReturnsChunkLargerThanLimit() {
        val reader = BoundedLineReader(StringReader("a".repeat(20_000)), maxChars = 128)
        var chunks = 0
        var total = 0
        while (true) {
            val line = reader.readLine() ?: break
            assertTrue("chunk length must be bounded", line.length <= 128)
            chunks++
            total += line.length
        }
        assertTrue("expected multiple chunks", chunks > 1)
        assertEquals(20_000, total)
    }
}
