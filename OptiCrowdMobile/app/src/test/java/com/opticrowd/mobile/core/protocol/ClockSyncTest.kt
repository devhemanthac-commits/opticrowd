package com.opticrowd.mobile.core.protocol

import com.opticrowd.mobile.core.contracts.NtpSample
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs

class ClockSyncTest {

    @Test
    fun testRejectsAsymmetricSpike() {
        val samples = listOf(
            NtpSample(0.0, 10.0, 10.0, 20.0, 20.0, 0.0, 10.0), // RTT 20
            NtpSample(0.0, 12.0, 12.0, 24.0, 24.0, 0.0, 12.0), // RTT 24
            NtpSample(0.0, 13.0, 13.0, 26.0, 26.0, 0.0, 13.0), // RTT 26
            NtpSample(0.0, 14.0, 14.0, 28.0, 28.0, 0.0, 14.0), // RTT 28
            NtpSample(0.0, 56.0, 56.0, 112.0, 112.0, 0.0, 56.0) // Spike RTT 112
        )
        // Median is 26
        // Cutoff is max(26 * 1.75 = 45.5, 26 + 15 = 41) = 45.5
        // So 112 should be rejected. Best is 20, offset is 0

        val estimate = ClockSync.computeClockSyncEstimate(samples, minSamples = 3)
        assertTrue(estimate.valid)
        assertEquals(20.0, estimate.bestRttMs, 0.01)
        assertEquals(1, estimate.rejectedSamples) // The spike is rejected
        assertEquals(4, estimate.acceptedSamples)
    }

    @Test
    fun testMatchesSimulatedOffset() {
        // True offset = +500ms
        // T1 = 100, T4 = 126
        // T2 = 610, T3 = 616
        // RTT = (126 - 100) - (616 - 610) = 26 - 6 = 20
        // Offset = ((610 - 100) + (616 - 126)) / 2 = (510 + 490) / 2 = 500
        val sample = ClockSync.buildNtpSample(100.0, 610.0, 616.0, 126.0)
        assertEquals(20.0, sample.rttMs, 0.01)
        assertEquals(500.0, sample.clockOffsetMs, 0.01)
        assertEquals(10.0, sample.uncertaintyMs, 0.01)

        val estimate = ClockSync.computeClockSyncEstimate(
            listOf(sample, sample, sample), minSamples = 3
        )
        assertTrue(estimate.valid)
        assertTrue(abs(estimate.clockOffsetMs - 500.0) <= 1.0)
    }
}
