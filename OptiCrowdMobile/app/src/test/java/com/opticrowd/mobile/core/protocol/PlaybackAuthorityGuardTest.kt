package com.opticrowd.mobile.core.protocol

import com.opticrowd.mobile.core.contracts.CompactControlMessage
import com.opticrowd.mobile.core.contracts.ControlAction
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PlaybackAuthorityGuardTest {

    @Test
    fun testStaleCommitRejectedAfterStop() {
        val guard = PlaybackAuthorityGuard()
        val t0 = 1000L

        // Prepare
        val prep = CompactControlMessage.Prepare(e = 5, s = 1, m = 1, u = "x", h = "y", l = t0 + 10000)
        guard.applyCommand(prep, t0)

        // Commit
        val commit = CompactControlMessage.Commit(e = 5, s = 1, ts = t0 + 1000, l = t0 + 10000)
        guard.applyCommand(commit, t0)
        assertTrue(guard.isLeaseActive(t0))

        // Stop with higher epoch
        val stop = CompactControlMessage.Stop(e = 6)
        guard.applyCommand(stop, t0 + 500)
        assertFalse(guard.isLeaseActive(t0 + 500))

        // Delayed/Stale Commit from epoch 5 should be ignored
        val staleCommit = CompactControlMessage.Commit(e = 5, s = 1, ts = t0 + 2000, l = t0 + 10000)
        val result = guard.applyCommand(staleCommit, t0 + 600)
        assertEquals(ControlAction.IGNORED, result.action)
    }

    @Test
    fun testLateCommitFastForward() {
        val guard = PlaybackAuthorityGuard()
        val t0 = 1000L

        // Prepare
        val prep = CompactControlMessage.Prepare(e = 1, s = 1, m = 1, u = "x", h = "y", l = t0 + 10000)
        guard.applyCommand(prep, t0)

        // Late commit: server time is 3000, but ts was 2000
        val commit = CompactControlMessage.Commit(e = 1, s = 1, ts = 2000L, l = 10000L)
        val result = guard.applyCommand(commit, 3000L)

        assertEquals(ControlAction.COMMITTED, result.action)
        assertTrue(result.reason.contains("LATE_JOIN_FAST_FORWARD:1000ms"))
        assertTrue(guard.isLeaseActive(3000L))
    }

    @Test
    fun testLocalExitOverrides() {
        val guard = PlaybackAuthorityGuard()
        val t0 = 1000L

        val prep = CompactControlMessage.Prepare(e = 1, s = 1, m = 1, u = "x", h = "y", l = t0 + 10000)
        guard.applyCommand(prep, t0)
        val commit = CompactControlMessage.Commit(e = 1, s = 1, ts = t0, l = t0 + 10000)
        guard.applyCommand(commit, t0)
        assertTrue(guard.isLeaseActive(t0))

        // Local exit
        guard.triggerLocalExit()
        assertFalse(guard.isLeaseActive(t0))

        // Subsequent network command ignored
        val renew = CompactControlMessage.Renew(e = 1, s = 1, l = t0 + 20000)
        val res = guard.applyCommand(renew, t0)
        assertEquals(ControlAction.IGNORED, res.action)
        assertEquals("LOCAL_EXIT_ACTIVE", res.reason)
    }
}
