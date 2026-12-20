package com.opticrowd.mobile.core.hardware

import android.content.Context
import com.google.ar.core.ArCoreApk
import com.google.ar.core.TrackingFailureReason
import com.google.ar.core.TrackingState
import com.opticrowd.mobile.core.contracts.ArCoreFailureReason
import com.opticrowd.mobile.core.contracts.ArCoreTrackingStatus
import com.opticrowd.mobile.core.contracts.ArPlatform
import com.opticrowd.mobile.core.contracts.CoordinateFrame
import com.opticrowd.mobile.core.contracts.CoreTrackingState
import com.opticrowd.mobile.core.contracts.Native6DoFPoseUpdate
import com.opticrowd.mobile.core.contracts.Quat
import com.opticrowd.mobile.core.contracts.Vec3
import com.opticrowd.mobile.core.contracts.ZoneDefinition
import com.opticrowd.mobile.core.spatial.PoseValidationContext
import com.opticrowd.mobile.core.spatial.SpatialMath
import com.opticrowd.mobile.core.spatial.TrackingGuard
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

enum class ArCapabilityState {
    CHECKING,
    SUPPORTED,
    UNSUPPORTED_FALLBACK,
    PERMISSION_DENIED_FALLBACK,
}

data class HighLevelCalibrationStatus(
    val capability: ArCapabilityState = ArCapabilityState.CHECKING,
    val ready: Boolean = false,
    val recalibrating: Boolean = false,
    val needsReanchor: Boolean = false,
    val statusLabel: String = "Checking device readiness",
    val detailLabel: String = "No raw GPS, XYZ vectors, or hardware IDs are stored.",
)

/**
 * Safe native ARCore 6DoF tracker wrapper with strict health gating & graceful fallback.
 *
 * Notice: UI only ever observes HighLevelCalibrationStatus — never raw GPS, XYZ, IMEI, or MAC.
 * On pause/stop/backgrounding, immediately invalidates cached pose and requires fresh sync.
 */
class ArCoreTracker(
    private val context: Context,
    private val zone: ZoneDefinition = ZoneDefinition(
        eventId = "evt-solstice",
        zoneId = "ZONE_A",
        tGlobalZone = SpatialMath.MAT4_IDENTITY,
    ),
) {
    private val _status = MutableStateFlow(HighLevelCalibrationStatus())
    val status: StateFlow<HighLevelCalibrationStatus> = _status.asStateFlow()

    private var lastSeq: Long? = null
    private var lastGlobalPos: Vec3? = null
    private var lastPoseAtMs: Long? = null

    fun checkAvailability(cameraPermissionGranted: Boolean): ArCapabilityState {
        if (!cameraPermissionGranted) {
            _status.value = HighLevelCalibrationStatus(
                capability = ArCapabilityState.PERMISSION_DENIED_FALLBACK,
                ready = false,
                statusLabel = "Static Mode",
                detailLabel = "Camera denied. Organizer-assisted or manual block mapping is active.",
            )
            return ArCapabilityState.PERMISSION_DENIED_FALLBACK
        }

        val availability = try {
            ArCoreApk.getInstance().checkAvailability(context)
        } catch (_: Exception) {
            ArCoreApk.Availability.UNSUPPORTED_DEVICE_NOT_CAPABLE
        }

        val cap = when {
            availability.isSupported -> ArCapabilityState.SUPPORTED
            availability.isTransient -> ArCapabilityState.CHECKING
            else -> ArCapabilityState.UNSUPPORTED_FALLBACK
        }

        _status.value = when (cap) {
            ArCapabilityState.SUPPORTED -> HighLevelCalibrationStatus(
                capability = cap,
                ready = true,
                statusLabel = "Orientation Ready",
                detailLabel = "Aligned with your viewing zone. Ready for synchronized cues.",
            )
            ArCapabilityState.CHECKING -> HighLevelCalibrationStatus(
                capability = cap,
                ready = false,
                recalibrating = true,
                statusLabel = "Recalibrating…",
                detailLabel = "Hold phone steady facing the stage for 2 seconds.",
            )
            else -> HighLevelCalibrationStatus(
                capability = ArCapabilityState.UNSUPPORTED_FALLBACK,
                ready = false,
                statusLabel = "Static Mode",
                detailLabel = "Native ARCore unavailable on this device. Manual/optical fallback is active.",
            )
        }
        return cap
    }

    /**
     * Maps ARCore frame state through the strict TrackingGuard health gate.
     * Emits only when TRACKING + NONE + unit quaternion + valid anchor + plausible speed.
     */
    fun processArCoreFrameSample(
        participantId: String,
        seq: Long,
        observedAtMs: Long,
        arTrackingState: TrackingState,
        arFailureReason: TrackingFailureReason,
        pLocal: Vec3,
        orientationQuat: Quat,
        lastAnchorId: String?,
        timeSinceAnchorSec: Double?,
        distanceSinceAnchorM: Double?,
        mapVersion: Int = 1,
    ): Boolean {
        val mappedReason = when (arFailureReason) {
            TrackingFailureReason.NONE -> ArCoreFailureReason.NONE
            TrackingFailureReason.BAD_STATE -> ArCoreFailureReason.BAD_STATE
            TrackingFailureReason.INSUFFICIENT_LIGHT -> ArCoreFailureReason.INSUFFICIENT_LIGHT
            TrackingFailureReason.INSUFFICIENT_FEATURES -> ArCoreFailureReason.INSUFFICIENT_FEATURES
            TrackingFailureReason.EXCESSIVE_MOTION -> ArCoreFailureReason.EXCESSIVE_MOTION
            TrackingFailureReason.CAMERA_UNAVAILABLE -> ArCoreFailureReason.CAMERA_UNAVAILABLE
        }
        val mappedState = when (arTrackingState) {
            TrackingState.TRACKING -> ArCoreTrackingStatus.TRACKING
            TrackingState.PAUSED -> ArCoreTrackingStatus.PAUSED
            TrackingState.STOPPED -> ArCoreTrackingStatus.STOPPED
        }
        val coreState = when {
            mappedState == ArCoreTrackingStatus.TRACKING && mappedReason == ArCoreFailureReason.NONE ->
                CoreTrackingState.NORMAL
            mappedState == ArCoreTrackingStatus.STOPPED -> CoreTrackingState.LOST
            else -> CoreTrackingState.LIMITED
        }

        val update = Native6DoFPoseUpdate(
            participantId = participantId,
            zoneId = zone.zoneId,
            mapVersion = mapVersion,
            seq = seq,
            observedAtMs = observedAtMs,
            frame = CoordinateFrame.GLOBAL_METERS,
            platform = ArPlatform.ANDROID_ARCORE,
            pLocal = pLocal,
            orientationQuat = orientationQuat,
            trackingState = coreState,
            rawPlatformState = mappedState,
            rawPlatformReason = mappedReason,
            lastAnchorId = lastAnchorId,
            timeSinceAnchorSec = timeSinceAnchorSec,
            distanceSinceAnchorM = distanceSinceAnchorM,
        )

        val result = TrackingGuard.validateAndTransformPose(
            update,
            PoseValidationContext(
                zone = zone,
                lastSeq = lastSeq,
                lastGlobalPos = lastGlobalPos,
                lastPoseAtMs = lastPoseAtMs,
                expectedMapVersion = mapVersion,
            ),
        )

        if (result.accepted && result.globalPos != null) {
            lastSeq = seq
            lastGlobalPos = result.globalPos
            lastPoseAtMs = observedAtMs
            _status.value = HighLevelCalibrationStatus(
                capability = ArCapabilityState.SUPPORTED,
                ready = true,
                needsReanchor = result.needsReanchor,
                statusLabel = if (result.needsReanchor) "Recalibrating…" else "Orientation Ready",
                detailLabel = if (result.needsReanchor) {
                    "Drift budget reached — glance toward your stage anchor or use static fallback."
                } else {
                    "Aligned with your viewing zone. Ready for synchronized cues."
                },
            )
            return true
        }

        _status.value = HighLevelCalibrationStatus(
            capability = _status.value.capability,
            ready = false,
            recalibrating = mappedState == ArCoreTrackingStatus.PAUSED,
            needsReanchor = result.needsReanchor,
            statusLabel = when (mappedReason) {
                ArCoreFailureReason.INSUFFICIENT_LIGHT -> "Low light — Static Mode"
                ArCoreFailureReason.EXCESSIVE_MOTION -> "Hold steady — Recalibrating…"
                ArCoreFailureReason.INSUFFICIENT_FEATURES -> "Recalibrating…"
                ArCoreFailureReason.CAMERA_UNAVAILABLE -> "Camera unavailable — Static Mode"
                else -> "Recalibrating…"
            },
            detailLabel = "Using safe fallback until tracking stabilizes.",
        )
        return false
    }

    /** Clears pose state on pause/background so old AR poses are never assumed valid on resume. */
    fun invalidateOnPause() {
        lastSeq = null
        lastGlobalPos = null
        lastPoseAtMs = null
        _status.value = _status.value.copy(
            ready = false,
            recalibrating = true,
            statusLabel = "Resync Required",
            detailLabel = "Returned from background — please confirm readiness before resuming.",
        )
    }
}
