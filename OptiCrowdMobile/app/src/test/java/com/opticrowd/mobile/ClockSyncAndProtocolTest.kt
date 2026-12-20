package com.opticrowd.mobile

import com.opticrowd.mobile.core.contracts.CompactControlMessage
import com.opticrowd.mobile.core.contracts.ControlAction
import com.opticrowd.mobile.core.protocol.ClockSync
import com.opticrowd.mobile.core.protocol.PlaybackAuthorityGuard
import com.opticrowd.mobile.core.protocol.ProtocolLimits
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ClockSyncAndProtocolTest {

    @Test
    fun clockSyncFiltersNegativeHighRttAndSpikes() {
        val offset = 50_000.0
        val samples = listOf(
            // Bad negative RTT
            ClockSync.buildNtpSample(100.0, 100.0 + offset, 120.0 + offset, 110.0),
            // Excessive RTT > 120 ms
            ClockSync.buildNtpSample(200.0, 270.0 + offset, 272.0 + offset, 350.0),
            // Clean low RTT samples (20, 22, 24 ms)
            ClockSync.buildNtpSample(400.0, 410.0 + offset, 412.0 + offset, 422.0),
            ClockSync.buildNtpSample(500.0, 511.0 + offset, 513.0 + offset, 524.0),
            ClockSync.buildNtpSample(600.0, 612.0 + offset, 614.0 + offset, 626.0),
            // Asymmetric spike > max(1.75*22, 22+15) = 38.5 ms
            ClockSync.buildNtpSample(700.0, 740.0 + offset, 742.0 + offset, 790.0),
        )

        val est = ClockSync.computeClockSyncEstimate(samples)
        assertTrue(est.valid)
        assertEquals(offset, est.clockOffsetMs, 0.5)
        assertEquals(20.0, est.bestRttMs, 0.01)
        assertEquals(10.0, est.uncertaintyMs, 0.01)
        assertEquals(3, est.acceptedSamples)
        assertEquals(3, est.rejectedSamples)
    }

    @Test
    fun stopWinsAndKillsDelayedCommitWithStaleEpoch() {
        val guard = PlaybackAuthorityGuard()
        val now = 100_000L

        // Prepare epoch 1
        val prep = CompactControlMessage.Prepare(e = 1, s = 1, m = 1, u = "m1", h = "abc", l = now + 20_000L)
        assertTrue(guard.applyCommand(prep, now).accepted)

        // STOP arrives at epoch 2
        val stop = CompactControlMessage.Stop(e = 2)
        val stopDecision = guard.applyCommand(stop, now + 500L)
        assertTrue(stopDecision.accepted)
        assertEquals(ControlAction.STOPPED, stopDecision.action)

        // Delayed 3G COMMIT from epoch 1 arrives later -> MUST be rejected!
        val staleCommit = CompactControlMessage.Commit(e = 1, s = 1, ts = now + 1_000L, l = now + 25_000L)
        val commitDecision = guard.applyCommand(staleCommit, now + 800L)
        assertFalse(commitDecision.accepted)
        assertEquals(ControlAction.IGNORED, commitDecision.action)
        assertFalse(guard.isLeaseActive(now + 1_500L))
    }

    @Test
    fun lateCommitFastForwardsAndLeaseCapsAt30Seconds() {
        val guard = PlaybackAuthorityGuard()
        val now = 100_000L

        guard.applyCommand(
            CompactControlMessage.Prepare(e = 3, s = 2, m = 1, u = "m2", h = "def", l = now + 90_000L),
            now,
        )
        // Server tried to grant 90s lease -> capped to 30s
        assertEquals(now + ProtocolLimits.MAX_LEASE_DURATION_MS, guard.getState().leaseUntilMs)

        // COMMIT arrives 4s after startAtMs -> fast-forward!
        val commitDecision = guard.applyCommand(
            CompactControlMessage.Commit(e = 3, s = 2, ts = now - 4_000L, l = now + 90_000L),
            now,
        )
        assertTrue(commitDecision.accepted)
        assertTrue(commitDecision.reason.startsWith("LATE_JOIN_FAST_FORWARD:4000ms"))
        assertTrue(guard.isLeaseActive(now + 29_999L))
        assertFalse(guard.isLeaseActive(now + 30_001L))
    }

    @Test
    fun localExitOverridesAllNetworkCommands() {
        val guard = PlaybackAuthorityGuard()
        val now = 100_000L
        guard.triggerLocalExit()
        val decision = guard.applyCommand(
            CompactControlMessage.Prepare(e = 99, s = 1, m = 1, u = "m", h = "h", l = now + 10_000L),
            now,
        )
        assertFalse(decision.accepted)
        assertEquals("LOCAL_EXIT_ACTIVE", decision.reason)
    }

    @Test
    fun compactCodecRoundTripsAndResilienceHelpersWork() {
        val commit = CompactControlMessage.Commit(e = 4, s = 7, ts = 123_456L, l = 150_000L)
        val wire = PlaybackAuthorityGuard.encodeCompactCommand(commit)
        val decoded = PlaybackAuthorityGuard.decodeCompactCommand(wire)
        assertNotNull(decoded)
        assertEquals(commit, decoded)

        assertEquals(0L, PlaybackAuthorityGuard.computeFullJitterBackoffMs(0) { 0.0 })
        assertEquals(15_000L, PlaybackAuthorityGuard.computeFullJitterBackoffMs(20) { 1.0 })
        assertTrue(PlaybackAuthorityGuard.shouldProactivelyRotateWebSocket(0L, 105L * 60L * 1000L))
        assertFalse(PlaybackAuthorityGuard.shouldProactivelyRotateWebSocket(0L, 104L * 60L * 1000L))
        assertTrue(PlaybackAuthorityGuard.shouldSendIdleHeartbeat(0L, 4L * 60L * 1000L))
    }
}
