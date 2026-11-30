package de.aarondietz.localizepipe.onboarding

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * Phase 0: the throughput the bars print, computed without sleeping.
 *
 * Ollama reports `completed` per layer, so it restarts when the next file starts. A rate that
 * treated that as "negative speed" would print a nonsense number mid-download.
 */
class ThroughputMeterTest {

    @Test
    fun noRateFromASingleSample() {
        val meter = ThroughputMeter()

        assertNull(meter.sample(completedBytes = 1_000, atMillis = 0))
    }

    @Test
    fun noRateBeforeTheMinimumSpan() {
        val meter = ThroughputMeter(minimumSpanMillis = 400)

        meter.sample(completedBytes = 1_000, atMillis = 0)
        assertNull(meter.sample(completedBytes = 2_000, atMillis = 200))
    }

    @Test
    fun rateIsBytesOverTheWindow() {
        val meter = ThroughputMeter(minimumSpanMillis = 400)

        meter.sample(completedBytes = 0, atMillis = 0)
        // 2 MB in 1 s.
        assertEquals(2_000_000.0, meter.sample(completedBytes = 2_000_000, atMillis = 1_000)!!, 0.5)
    }

    @Test
    fun theWindowDropsOldSamples() {
        val meter = ThroughputMeter(windowMillis = 2_000, minimumSpanMillis = 400)

        meter.sample(completedBytes = 0, atMillis = 0)
        meter.sample(completedBytes = 1_000_000, atMillis = 1_000)
        // 3 s later the 0-byte and 1 MB samples are outside the window, so the rate covers the
        // recent transfer only instead of averaging over the whole download.
        val rate = meter.sample(completedBytes = 4_000_000, atMillis = 4_000)!!

        assertEquals(1_000_000.0, rate, 0.5)
    }

    @Test
    fun aNewLayerResetsInsteadOfGoingNegative() {
        val meter = ThroughputMeter(minimumSpanMillis = 400)

        meter.sample(completedBytes = 5_000_000, atMillis = 0)
        assertNull(meter.sample(completedBytes = 1_000, atMillis = 1_000))

        // After the reset the rate is measured from the new layer's first sample (1 000 bytes at
        // 1 000 ms), not from before the reset.
        assertEquals(1_999_000.0, meter.sample(completedBytes = 2_000_000, atMillis = 2_000)!!, 0.5)
    }

    @Test
    fun statusesWithoutBytesClearTheWindow() {
        val meter = ThroughputMeter(minimumSpanMillis = 400)

        meter.sample(completedBytes = 0, atMillis = 0)
        meter.sample(completedBytes = 1_000_000, atMillis = 1_000)
        // "verifying sha256 digest" carries no bytes; the next layer must not be measured against
        // the previous one's counter.
        assertNull(meter.sample(completedBytes = null, atMillis = 1_100))
        assertNull(meter.sample(completedBytes = 1_500, atMillis = 1_200))
    }

    @Test
    fun aStallIsLabelledInsteadOfPrintedAsZero() {
        // The meter reports 0.0 for a stalled window; the row must not print "0.0 MB/s" - and must
        // not go silent either, which reads as a hang while the percentage sits still.
        assertEquals("stalled", throughputLabel(bytesPerSecond = 0.0, fraction = 0.42))
        assertEquals("stalled", throughputLabel(bytesPerSecond = 0.0, fraction = null))
        // A zero at the end is finished, not stalled.
        assertNull(throughputLabel(bytesPerSecond = 0.0, fraction = 1.0))
    }

    @Test
    fun noMeasurementYetSaysNothing() {
        assertNull(throughputLabel(bytesPerSecond = null, fraction = null))
        assertNull(throughputLabel(bytesPerSecond = null, fraction = 0.1))
    }

    @Test
    fun aRealRateIsFormattedForHumans() {
        assertEquals("1.5 MB/s", throughputLabel(bytesPerSecond = 1.5 * 1024 * 1024, fraction = 0.5))
        assertEquals("512 KB/s", throughputLabel(bytesPerSecond = 512.0 * 1024, fraction = 0.5))
        assertEquals("900 B/s", throughputLabel(bytesPerSecond = 900.0, fraction = 0.5))
    }

    @Test
    fun aStalledTransferReportsZeroRatherThanNull() {
        val meter = ThroughputMeter(minimumSpanMillis = 400)

        meter.sample(completedBytes = 1_000_000, atMillis = 0)
        assertEquals(0.0, meter.sample(completedBytes = 1_000_000, atMillis = 1_000)!!, 0.0)
    }
}
