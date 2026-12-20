package com.opticrowd.mobile.core.spatial

import com.opticrowd.mobile.core.contracts.ArCoreFailureReason
import com.opticrowd.mobile.core.contracts.ArCoreTrackingStatus
import com.opticrowd.mobile.core.contracts.ArPlatform
import com.opticrowd.mobile.core.contracts.CoordinateFrame
import com.opticrowd.mobile.core.contracts.CoreTrackingState
import com.opticrowd.mobile.core.contracts.ImuMotionGuardPacket
import com.opticrowd.mobile.core.contracts.MotionState
import com.opticrowd.mobile.core.contracts.Native6DoFPoseUpdate
import com.opticrowd.mobile.core.contracts.Vec3
import com.opticrowd.mobile.core.contracts.ZoneDefinition
import kotlin.math.max

object TrackingThresholds {
    const val MAX_WALKING_SPEED_MPS = 2.5
    const val JUMP_GRACE_METERS = 0.25
    const val REANCHOR_DISTANCE_WARN_METERS = 1.5
    const val REANCHOR_TIME_WARN_SEC = 40.0
    const val IMU_STATIONARY_ACCEL_MPS2 = 0.2
    const val IMU_TRANSLATING_ACCEL_MPS2 = 0.65
    const val IMU_SHAKE_ACCEL_MPS2 = 3.5
    const val IMU_ROTATING_RADPS = 0.35
}

data class PoseValidationContext(
    val zone: ZoneDefinition,
    val lastSeq: Long? = null,
    val lastGlobalPos: Vec3? = null,
    val lastPoseAtMs: Long? = null,
    val expectedMapVersion: Int? = null,
)

data class PoseValidationResult(
    val accepted: Boolean,
    val globalPos: Vec3?,
    val needsReanchor: Boolean,
    val reasons: List<String>,
)

data class ZoneUpdateResult(
    val zoneId: String,
    val switched: Boolean,
    val pendingZoneId: String?,
)

/**
 * Native ARCore 6DoF pose gatekeeper & qualitative IMU motion guard.
 *
 * Strictly enforces:
 * - Frame must be GLOBAL_METERS
 * - ARCore trackingState == TRACKING && failureReason == NONE && unit quaternion && lastAnchorId != null
 * - Rejects stale seq and implausible teleport jumps (> 2.5 m/s + 0.25 m grace)
 * - NEVER integrates accelerometer readings into XYZ position
 */
object TrackingGuard {

    fun validateAndTransformPose(
        update: Native6DoFPoseUpdate,
        ctx: PoseValidationContext,
    ): PoseValidationResult {
        SpatialMath.assertSameFrame(CoordinateFrame.GLOBAL_METERS, update.frame, "validateAndTransformPose")
        val reasons = mutableListOf<String>()

        if (ctx.expectedMapVersion != null && update.mapVersion != ctx.expectedMapVersion) {
            reasons.add("STALE_MAP_VERSION:${update.mapVersion}!=${ctx.expectedMapVersion}")
        }
        if (ctx.lastSeq != null && update.seq <= ctx.lastSeq) {
            reasons.add("STALE_SEQ:${update.seq}<=${ctx.lastSeq}")
        }
        if (!SpatialMath.isFiniteVec3(update.pLocal)) {
            reasons.add("INVALID_P_LOCAL")
        }
        if (!SpatialMath.isUnitQuaternion(update.orientationQuat)) {
            reasons.add("INVALID_QUATERNION")
        }

        if (update.trackingState != CoreTrackingState.NORMAL) {
            reasons.add("TRACKING_STATE_${update.trackingState.name}")
        }
        if (update.platform == ArPlatform.ANDROID_ARCORE) {
            if (update.rawPlatformState != null && update.rawPlatformState != ArCoreTrackingStatus.TRACKING) {
                reasons.add("ARCORE_STATE_${update.rawPlatformState.name}")
            }
            if (update.rawPlatformReason != ArCoreFailureReason.NONE) {
                reasons.add("ARCORE_REASON_${update.rawPlatformReason.name}")
            }
        }
        if (update.lastAnchorId.isNullOrBlank()) {
            reasons.add("NO_ANCHOR_ALIGNMENT")
        }

        if (reasons.isNotEmpty()) {
            val needsReanchor =
                update.trackingState != CoreTrackingState.NORMAL ||
                    update.lastAnchorId.isNullOrBlank() ||
                    (update.distanceSinceAnchorM ?: 0.0) >= TrackingThresholds.REANCHOR_DISTANCE_WARN_METERS ||
                    (update.timeSinceAnchorSec ?: 0.0) >= TrackingThresholds.REANCHOR_TIME_WARN_SEC
            return PoseValidationResult(
                accepted = false,
                globalPos = null,
                needsReanchor = needsReanchor,
                reasons = reasons,
            )
        }

        val computedGlobal = SpatialMath.transformPointMat4(ctx.zone.tGlobalZone, update.pLocal)

        if (update.position != null && SpatialMath.distanceVec3(update.position, computedGlobal) > 0.05) {
            return PoseValidationResult(
                accepted = false,
                globalPos = null,
                needsReanchor = true,
                reasons = listOf("GLOBAL_TRANSFORM_MISMATCH"),
            )
        }

        if (ctx.lastGlobalPos != null && ctx.lastPoseAtMs != null) {
            val dtMs = update.observedAtMs - ctx.lastPoseAtMs
            if (!SpatialMath.isJumpPlausible(
                    ctx.lastGlobalPos,
                    computedGlobal,
                    dtMs,
                    TrackingThresholds.MAX_WALKING_SPEED_MPS,
                    TrackingThresholds.JUMP_GRACE_METERS,
                )
            ) {
                return PoseValidationResult(
                    accepted = false,
                    globalPos = null,
                    needsReanchor = true,
                    reasons = listOf("IMPLAUSIBLE_POSITION_JUMP"),
                )
            }
        }

        val needsReanchor =
            (update.distanceSinceAnchorM ?: 0.0) >= TrackingThresholds.REANCHOR_DISTANCE_WARN_METERS ||
                (update.timeSinceAnchorSec ?: 0.0) >= TrackingThresholds.REANCHOR_TIME_WARN_SEC

        return PoseValidationResult(
            accepted = true,
            globalPos = computedGlobal,
            needsReanchor = needsReanchor,
            reasons = if (needsReanchor) listOf("DRIFT_BUDGET_REANCHOR_RECOMMENDED") else emptyList(),
        )
    }

    /**
     * Qualitative IMU motion classifier.
     * NEVER integrates acceleration into XYZ (a tiny 0.05 m/s^2 bias becomes 90m error in 60s).
     */
    fun classifyImuMotion(packet: ImuMotionGuardPacket): MotionState {
        val a = max(0.0, packet.linearAccelMagMps2)
        val w = max(0.0, packet.angularVelMagRadps)
        return when {
            a >= TrackingThresholds.IMU_SHAKE_ACCEL_MPS2 -> MotionState.SHAKE
            a >= TrackingThresholds.IMU_TRANSLATING_ACCEL_MPS2 -> MotionState.TRANSLATING
            w >= TrackingThresholds.IMU_ROTATING_RADPS -> MotionState.ROTATING
            a <= TrackingThresholds.IMU_STATIONARY_ACCEL_MPS2 -> MotionState.STATIONARY
            else -> MotionState.STATIONARY
        }
    }
}

class ZoneHysteresisTracker(zones: List<ZoneDefinition>) {
    private data class PendingSwitch(val candidateZoneId: String, val firstSeenAtMs: Long)

    private val zoneMap = zones.associateBy { it.zoneId }
    private val ownerByParticipant = mutableMapOf<String, String>()
    private val pendingByParticipant = mutableMapOf<String, PendingSwitch>()

    fun getOwnerZone(participantId: String): String? = ownerByParticipant[participantId]

    fun assignInitialZone(participantId: String, zoneId: String) {
        require(zoneMap.containsKey(zoneId)) { "Unknown zoneId: $zoneId" }
        ownerByParticipant[participantId] = zoneId
        pendingByParticipant.remove(participantId)
    }

    fun updatePosition(participantId: String, globalPosMeters: Vec3, observedAtMs: Long): ZoneUpdateResult {
        val currentZoneId = ownerByParticipant[participantId]
        val matchingZone = findStrictInsideZone(globalPosMeters)

        if (currentZoneId == null) {
            val assigned = matchingZone?.zoneId ?: zoneMap.keys.firstOrNull().orEmpty()
            if (assigned.isNotEmpty()) ownerByParticipant[participantId] = assigned
            return ZoneUpdateResult(assigned, switched = assigned.isNotEmpty(), pendingZoneId = null)
        }

        val currentZone = zoneMap[currentZoneId]
            ?: return ZoneUpdateResult(currentZoneId, switched = false, pendingZoneId = null)

        if (isInsideWithBuffer(currentZone, globalPosMeters, currentZone.hysteresis.borderBufferMeters)) {
            pendingByParticipant.remove(participantId)
            return ZoneUpdateResult(currentZoneId, switched = false, pendingZoneId = null)
        }

        if (matchingZone == null || matchingZone.zoneId == currentZoneId) {
            pendingByParticipant.remove(participantId)
            return ZoneUpdateResult(currentZoneId, switched = false, pendingZoneId = null)
        }

        val requiredDwellMs = max(currentZone.hysteresis.minDwellMs, matchingZone.hysteresis.minDwellMs)
        val pending = pendingByParticipant[participantId]
        if (pending == null || pending.candidateZoneId != matchingZone.zoneId) {
            pendingByParticipant[participantId] = PendingSwitch(matchingZone.zoneId, observedAtMs)
            return ZoneUpdateResult(currentZoneId, switched = false, pendingZoneId = matchingZone.zoneId)
        }

        if (observedAtMs - pending.firstSeenAtMs >= requiredDwellMs) {
            ownerByParticipant[participantId] = matchingZone.zoneId
            pendingByParticipant.remove(participantId)
            return ZoneUpdateResult(matchingZone.zoneId, switched = true, pendingZoneId = null)
        }

        return ZoneUpdateResult(currentZoneId, switched = false, pendingZoneId = matchingZone.zoneId)
    }

    private fun findStrictInsideZone(p: Vec3): ZoneDefinition? =
        zoneMap.values.firstOrNull { isInsideWithBuffer(it, p, -it.hysteresis.borderBufferMeters * 0.5) }

    private fun isInsideWithBuffer(zone: ZoneDefinition, p: Vec3, bufferMeters: Double): Boolean {
        val b = zone.boundsMeters ?: return false
        return p.x >= b.minX - bufferMeters &&
            p.x <= b.maxX + bufferMeters &&
            p.y >= b.minY - bufferMeters &&
            p.y <= b.maxY + bufferMeters &&
            p.z >= b.minZ - bufferMeters &&
            p.z <= b.maxZ + bufferMeters
    }
}
