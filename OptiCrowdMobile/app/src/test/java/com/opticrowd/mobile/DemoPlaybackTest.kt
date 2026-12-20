package com.opticrowd.mobile

import com.opticrowd.mobile.core.bridge.CoreDemoBridge
import com.opticrowd.mobile.core.contracts.CompactControlMessage
import com.opticrowd.mobile.core.contracts.EffectType
import com.opticrowd.mobile.core.contracts.ShowStatus
import com.opticrowd.mobile.core.protocol.PlaybackAuthorityGuard
import com.opticrowd.mobile.core.renderer.PresetRenderer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test

class DemoPlaybackTest {
    private val manifest = CoreDemoBridge.buildDemoShowManifest("demo", EffectType.WAVE, 1, 1, 1000L)
    private val guard = PlaybackAuthorityGuard().apply {
        applyCommand(CompactControlMessage.Prepare(e = 1, s = 1, m = 1, u = "demo", h = "ok", l = 31000L), 1000L)
        applyCommand(CompactControlMessage.Commit(e = 1, s = 1, ts = 1000L, l = 31000L), 1000L)
    }

    @Test
    fun renewalReachesRendererAndShowEnds() {
        val original = requireNotNull(CoreDemoBridge.forDemoPlayback(manifest, guard.getState(), false))
        assertEquals("LEASE_EXPIRED", PresetRenderer.evaluateShowManifestAtTime(original, 0.28, 0.34, 32000L).reason)
        for (t in listOf(11000L, 21000L, 31000L, 41000L)) {
            guard.applyCommand(CompactControlMessage.Renew(e = 1, s = 1, l = t + 30000L), t)
        }
        val renewed = requireNotNull(CoreDemoBridge.forDemoPlayback(manifest, guard.getState(), false))
        assertEquals("PLAYING", PresetRenderer.evaluateShowManifestAtTime(renewed, 0.28, 0.34, 32000L).reason)
        assertEquals("PLAYING", PresetRenderer.evaluateShowManifestAtTime(renewed, 0.28, 0.34, 60999L).reason)
        assertEquals("SHOW_ENDED", PresetRenderer.evaluateShowManifestAtTime(renewed, 0.28, 0.34, 61000L).reason)
    }

    @Test
    fun lowPowerCanOnlyLowerBrightnessAndExitBlocksPlayback() {
        val dimmed = requireNotNull(CoreDemoBridge.forDemoPlayback(manifest, guard.getState(), true))
        assertEquals(0.55, dimmed.safetyProfile.maxBrightness, 0.0001)
        val darker = manifest.copy(safetyProfile = manifest.safetyProfile.copy(maxBrightness = 0.30))
        val result = requireNotNull(CoreDemoBridge.forDemoPlayback(darker, guard.getState(), true))
        assertEquals(0.30, result.safetyProfile.maxBrightness, 0.0001)
        guard.triggerLocalExit()
        assertNull(CoreDemoBridge.forDemoPlayback(manifest, guard.getState(), false))
    }

    @Test
    fun duplicatePrepareDoesNotCancelCommitAndDraftsAreBlocked() {
        val dup = guard.applyCommand(
            CompactControlMessage.Prepare(e = 1, s = 1, m = 1, u = "demo", h = "ok", l = 25000L),
            2000L,
        )
        assertFalse(dup.accepted)
        assertEquals("DUPLICATE_PREPARE_ACTIVE_COMMIT", dup.reason)
        assertEquals(
            "SHOW_DRAFT",
            PresetRenderer.evaluateShowManifestAtTime(manifest.copy(status = ShowStatus.DRAFT), 0.5, 0.5, 2000L).reason,
        )
        val delayedRenew = guard.applyCommand(
            CompactControlMessage.Renew(e = 1, s = 1, l = 60000L),
            35000L,
        )
        assertFalse(delayedRenew.accepted)
        assertEquals("LEASE_ALREADY_EXPIRED", delayedRenew.reason)
    }
}
