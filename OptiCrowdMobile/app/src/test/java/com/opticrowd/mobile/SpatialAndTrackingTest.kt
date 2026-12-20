package com.opticrowd.mobile

import com.opticrowd.mobile.core.contracts.ArCoreFailureReason
import com.opticrowd.mobile.core.contracts.ArCoreTrackingStatus
import com.opticrowd.mobile.core.contracts.CoordinateFrame
import com.opticrowd.mobile.core.contracts.CoreTrackingState
import com.opticrowd.mobile.core.contracts.ImuMotionGuardPacket
import com.opticrowd.mobile.core.contracts.Mat4
import com.opticrowd.mobile.core.contracts.MotionState
import com.opticrowd.mobile.core.contracts.Native6DoFPoseUpdate
import com.opticrowd.mobile.core.contracts.Quat
import com.opticrowd.mobile.core.contracts.Vec3
import com.opticrowd.mobile.core.contracts.ZoneBoundsMeters
import com.opticrowd.mobile.core.contracts.ZoneDefinition
import com.opticrowd.mobile.core.contracts.ZoneHysteresisConfig
import com.opticrowd.mobile.core.contracts.EffectParameters
import com.opticrowd.mobile.core.contracts.EffectType
import com.opticrowd.mobile.core.contracts.SafetyProfile
import com.opticrowd.mobile.core.contracts.ShowTimelineStep
import com.opticrowd.mobile.core.hardware.GaitStepFilter
import com.opticrowd.mobile.core.hardware.classifyStepDelta
import com.opticrowd.mobile.core.hardware.resolveStepAnchorUv
import com.opticrowd.mobile.core.renderer.PresetRenderer
import com.opticrowd.mobile.core.renderer.RenderOptions
import com.opticrowd.mobile.core.spatial.PoseValidationContext
import com.opticrowd.mobile.core.spatial.SpatialMath
import com.opticrowd.mobile.core.spatial.TrackingGuard
import com.opticrowd.mobile.core.spatial.ZoneHysteresisTracker
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SpatialAndTrackingTest {

    @Test(expected = IllegalArgumentException::class)
    fun assertSameFrameRejectsMixingNormalizedAndMeters() {
        SpatialMath.assertSameFrame(
            CoordinateFrame.GLOBAL_METERS,
            CoordinateFrame.VIEW_NORMALIZED,
            "unitTest",
        )
    }

    @Test
    fun openCvToArCoreAxisFlipIsSelfInverse() {
        val cv = Vec3(1.5, 2.0, 4.0)
        val ar = SpatialMath.convertOpenCvPointToAR(cv)
        assertEquals(Vec3(1.5, -2.0, -4.0), ar)
        assertEquals(cv, SpatialMath.convertARPointToOpenCv(ar))
    }

    @Test
    fun trackingGuardRejectsBadHealthStaleSeqAndTeleports() {
        val zone = ZoneDefinition(
            eventId = "evt-1",
            zoneId = "ZONE_A",
            tGlobalZone = Mat4.of(
                1.0, 0.0, 0.0, 10.0,
                0.0, 1.0, 0.0, 0.0,
                0.0, 0.0, 1.0, 0.0,
                0.0, 0.0, 0.0, 1.0,
            ),
        )
        val unitQ = Quat(0.0, 0.0, 0.0, 1.0)

        // Valid pose transformed by +10m X offset
        val okUpdate = Native6DoFPoseUpdate(
            participantId = "p1",
            zoneId = "ZONE_A",
            mapVersion = 1,
            seq = 2L,
            observedAtMs = 1_000L,
            pLocal = Vec3(1.0, 0.0, 0.0),
            orientationQuat = unitQ,
            trackingState = CoreTrackingState.NORMAL,
            rawPlatformState = ArCoreTrackingStatus.TRACKING,
            rawPlatformReason = ArCoreFailureReason.NONE,
            lastAnchorId = "anchor_0",
            timeSinceAnchorSec = 5.0,
            distanceSinceAnchorM = 0.5,
        )
        val okResult = TrackingGuard.validateAndTransformPose(okUpdate, PoseValidationContext(zone, lastSeq = 1L))
        assertTrue(okResult.accepted)
        assertEquals(Vec3(11.0, 0.0, 0.0), okResult.globalPos)
        assertFalse(okResult.needsReanchor)

        // Insufficient light rejected
        val badLight = okUpdate.copy(seq = 3L, rawPlatformReason = ArCoreFailureReason.INSUFFICIENT_LIGHT)
        assertFalse(TrackingGuard.validateAndTransformPose(badLight, PoseValidationContext(zone, lastSeq = 2L)).accepted)

        // Teleport 10m in 100ms rejected
        val teleport = okUpdate.copy(seq = 4L, observedAtMs = 1_100L, pLocal = Vec3(11.0, 0.0, 0.0))
        val teleportRes = TrackingGuard.validateAndTransformPose(
            teleport,
            PoseValidationContext(zone, lastSeq = 2L, lastGlobalPos = Vec3(11.0, 0.0, 0.0), lastPoseAtMs = 1_000L),
        )
        assertFalse(teleportRes.accepted)
        assertTrue(teleportRes.reasons.contains("IMPLAUSIBLE_POSITION_JUMP"))

        // Drift budget >= 1.5m flags needsReanchor
        val drift = okUpdate.copy(seq = 5L, distanceSinceAnchorM = 1.8)
        assertTrue(TrackingGuard.validateAndTransformPose(drift, PoseValidationContext(zone, lastSeq = 2L)).needsReanchor)
    }

    @Test
    fun imuMotionGuardSeparatesRotationFromTranslation() {
        assertEquals(
            MotionState.STATIONARY,
            TrackingGuard.classifyImuMotion(ImuMotionGuardPacket("p1", true, 10.0, 0.08, 0.05)),
        )
        assertEquals(
            MotionState.ROTATING,
            TrackingGuard.classifyImuMotion(ImuMotionGuardPacket("p1", true, 10.0, 0.12, 0.7)),
        )
        assertEquals(
            MotionState.TRANSLATING,
            TrackingGuard.classifyImuMotion(ImuMotionGuardPacket("p1", true, 25.0, 1.1, 0.1)),
        )
        assertEquals(
            MotionState.SHAKE,
            TrackingGuard.classifyImuMotion(ImuMotionGuardPacket("p1", true, 30.0, 4.2, 0.2)),
        )
    }

    @Test
    fun zoneHysteresisRequiresDwellBeforeTransfer() {
        val zA = ZoneDefinition(
            eventId = "e", zoneId = "A", tGlobalZone = SpatialMath.MAT4_IDENTITY,
            boundsMeters = ZoneBoundsMeters(0.0, 5.0, -2.0, 2.0, -5.0, 5.0),
            hysteresis = ZoneHysteresisConfig(minDwellMs = 1000L, borderBufferMeters = 0.4),
        )
        val zB = ZoneDefinition(
            eventId = "e", zoneId = "B", tGlobalZone = SpatialMath.MAT4_IDENTITY,
            boundsMeters = ZoneBoundsMeters(5.0, 10.0, -2.0, 2.0, -5.0, 5.0),
            hysteresis = ZoneHysteresisConfig(minDwellMs = 1000L, borderBufferMeters = 0.4),
        )
        val tracker = ZoneHysteresisTracker(listOf(zA, zB))
        tracker.assignInitialZone("p1", "A")

        // Border oscillation inside buffer stays in A
        assertEquals("A", tracker.updatePosition("p1", Vec3(5.2, 0.0, 0.0), 1000L).zoneId)
        // Clearly inside B starts dwell timer
        val pending = tracker.updatePosition("p1", Vec3(7.0, 0.0, 0.0), 2000L)
        assertFalse(pending.switched)
        assertEquals("B", pending.pendingZoneId)
        // After dwell elapses -> switches atomically to B
        val switched = tracker.updatePosition("p1", Vec3(7.0, 0.0, 0.0), 3100L)
        assertTrue(switched.switched)
        assertEquals("B", switched.zoneId)
    }

    @Test
    fun twoStepsForwardMoveTopLeftBlueIntoBottomLeftOrangeZone() {
        val filter = GaitStepFilter()
        // Stationary noise triggers 0 steps
        assertFalse(filter.feedLinearAccel(0.4, 100L))
        assertFalse(filter.feedLinearAccel(0.8, 200L))

        // 2 real walking footfalls
        assertFalse(filter.feedLinearAccel(2.4, 500L))
        assertTrue(filter.feedLinearAccel(0.5, 650L))
        assertFalse(filter.feedLinearAccel(2.6, 1100L))
        assertTrue(filter.feedLinearAccel(0.4, 1250L))

        val (du, dv) = classifyStepDelta(0.0)
        var u = 0.25
        var v = 0.25
        val zoneStep = ShowTimelineStep(
            id = "zones",
            effect = EffectType.STAGE_ZONES,
            offsetMs = 0L,
            durationMs = 60_000L,
            transitionInMs = 500L,
            palette = listOf("#0E2447", "#3B82F6", "#FF6848"),
            parameters = EffectParameters(),
        )
        val beforeColor = PresetRenderer.evaluateEffectColor(zoneStep, u, v, 0L, RenderOptions(SafetyProfile()))
        // Top-Left zone has strong blue channel > red channel
        assertTrue("Expected Blue in Top-Left before steps, got $beforeColor", beforeColor.b > beforeColor.r)

        // Apply 2 forward steps
        u = (u + 2 * du).coerceIn(0.02, 0.98)
        v = (v + 2 * dv).coerceIn(0.02, 0.98)
        assertEquals(0.25, u, 0.001)
        assertEquals(0.57, v, 0.001)

        val afterColor = PresetRenderer.evaluateEffectColor(zoneStep, u, v, 0L, RenderOptions(SafetyProfile()))
        // Crossed v >= 0.50 -> Bottom-Left Orange (#FF6848) has strong red > blue
        assertTrue("Expected Orange in Bottom-Left after 2 steps, got $afterColor", afterColor.r > afterColor.b)
    }

    @Test
    fun unmappedOriginPhoneResolvesSlotAnchorAndTracksStepsRightAfterQrJoin() {
        val (anchorU, anchorV) = resolveStepAnchorUv(
            slot = "TL",
            mappingSource = "ORIGIN_0_0",
            currentU = 0.0,
            currentV = 0.0,
        )
        assertEquals(0.25, anchorU, 0.001)
        assertEquals(0.25, anchorV, 0.001)

        val (du, dv) = classifyStepDelta(Math.PI / 2.0) // moving right (+90 deg)
        val nextU = (anchorU + 2 * du).coerceIn(0.02, 0.98)
        val nextV = (anchorV + 2 * dv).coerceIn(0.02, 0.98)
        assertEquals(0.57, nextU, 0.001)
        assertEquals(0.25, nextV, 0.001)

        // Already tracked position keeps its exact coordinates instead of resetting to slot center
        val (mappedU, mappedV) = resolveStepAnchorUv(
            slot = "TL",
            mappingSource = "STEP_IMU_TRACKED",
            currentU = nextU,
            currentV = nextV,
        )
        assertEquals(nextU, mappedU, 0.001)
        assertEquals(nextV, mappedV, 0.001)
    }
}
