package com.opticrowd.mobile.core.contracts

/**
 * OptiCrowd Core Processing Unit — Frozen Interim Contracts (v1.1) ported 1:1 from TypeScript.
 *
 * Enforced rules:
 * 1. Strict separation of CoordinateFrame.VIEW_NORMALIZED ([0..1]) vs GLOBAL_METERS (ARCore RH +Y up, -Z forward).
 * 2. Zero PII / hardware IDs (no IMEI, MAC, permanent fingerprint, or continuous GPS).
 * 3. Safe neutral standby #09132B whenever stopped, pre-start, or past leaseUntilMs.
 */
object CoreConstants {
    const val SCHEMA_VERSION = "1.1"
    const val NEUTRAL_HEX = "#09132B"
    val NEUTRAL_RGB = RgbColor(r = 9, g = 19, b = 43)
}

enum class CoordinateFrame(val wireName: String) {
    VIEW_NORMALIZED("view-normalized"),
    GLOBAL_METERS("global-meters"),
}

data class Vec2(val x: Double, val y: Double)
data class Vec3(val x: Double, val y: Double, val z: Double)
data class Quat(val x: Double, val y: Double, val z: Double, val w: Double)

/** Row-major 4x4 homogeneous transform matrix. */
data class Mat4(val rows: Array<DoubleArray>) {
    init {
        require(rows.size == 4 && rows.all { it.size == 4 }) { "Mat4 must be 4x4" }
    }

    operator fun get(r: Int): DoubleArray = rows[r]

    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (other !is Mat4) return false
        return (0..3).all { r -> rows[r].contentEquals(other.rows[r]) }
    }

    override fun hashCode(): Int = rows.fold(0) { acc, r -> 31 * acc + r.contentHashCode() }

    companion object {
        fun of(
            r0c0: Double, r0c1: Double, r0c2: Double, r0c3: Double,
            r1c0: Double, r1c1: Double, r1c2: Double, r1c3: Double,
            r2c0: Double, r2c1: Double, r2c2: Double, r2c3: Double,
            r3c0: Double, r3c1: Double, r3c2: Double, r3c3: Double,
        ): Mat4 = Mat4(
            arrayOf(
                doubleArrayOf(r0c0, r0c1, r0c2, r0c3),
                doubleArrayOf(r1c0, r1c1, r1c2, r1c3),
                doubleArrayOf(r2c0, r2c1, r2c2, r2c3),
                doubleArrayOf(r3c0, r3c1, r3c2, r3c3),
            )
        )
    }
}

data class RgbColor(val r: Int, val g: Int, val b: Int)

data class UVPoint(val u: Double, val v: Double)

/** TL, TR, BR, BL corners in normalized [0..1] space. */
data class MarkerQuad(
    val tl: UVPoint,
    val tr: UVPoint,
    val br: UVPoint,
    val bl: UVPoint,
) {
    fun asList(): List<UVPoint> = listOf(tl, tr, br, bl)
}

enum class EventStatus { DRAFT, OPEN, CLOSED }

enum class ParticipantStatus {
    JOINED, MAPPING, READY, PLAYING, RESYNC_REQUIRED, LEFT
}

enum class ShowStatus {
    DRAFT, VALIDATED, APPROVED, PREPARED, COMMITTED, SCHEDULED, PLAYING, STOPPED, COMPLETED, EXPIRED
}

enum class OrderStatus {
    RESERVED, ACCEPTED, PREPARING, READY, COLLECTED, CANCELED, EXPIRED
}

enum class MappingSource {
    OPTICAL_PHONE_CAMERA, NATIVE_ARCORE, NATIVE_ARKIT, MANUAL_GRID
}

enum class CoreTrackingState { NORMAL, LIMITED, LOST }

enum class MotionState { STATIONARY, ROTATING, TRANSLATING, SHAKE }

enum class ThermalState { NOMINAL, FAIR, SERIOUS, CRITICAL }

enum class VisibilityState { FOREGROUND, BACKGROUND, LOCKED }

enum class ArPlatform { ANDROID_ARCORE, IOS_ARKIT }

enum class ArCoreTrackingStatus { TRACKING, PAUSED, STOPPED }

enum class ArCoreFailureReason {
    NONE,
    BAD_STATE,
    INSUFFICIENT_LIGHT,
    INSUFFICIENT_FEATURES,
    EXCESSIVE_MOTION,
    CAMERA_UNAVAILABLE,
}

enum class MarkerDictionary(val capacity: Int) {
    DICT_4X4_50(50),
    DICT_4X4_100(100),
}

enum class MarkerLeaseStatus { ACTIVE, MAPPED_RELEASED, EXPIRED }

data class MarkerLease(
    val eventId: String,
    val zoneId: String,
    val registrationEpoch: Int,
    val markerId: Int,
    val participantId: String,
    val status: MarkerLeaseStatus,
    val leasedAtMs: Long,
    val expiresAtMs: Long,
)

data class CameraIntrinsics(
    val fx: Double,
    val fy: Double,
    val cx: Double,
    val cy: Double,
)

data class ZoneBoundsMeters(
    val minX: Double,
    val maxX: Double,
    val minY: Double,
    val maxY: Double,
    val minZ: Double,
    val maxZ: Double,
)

data class ZoneHysteresisConfig(
    val minDwellMs: Long,
    val borderBufferMeters: Double,
)

data class ZoneDefinition(
    val eventId: String,
    val zoneId: String,
    val markerDictionary: MarkerDictionary = MarkerDictionary.DICT_4X4_50,
    val tGlobalZone: Mat4,
    val boundsMeters: ZoneBoundsMeters? = null,
    val hysteresis: ZoneHysteresisConfig = ZoneHysteresisConfig(minDwellMs = 1500L, borderBufferMeters = 0.35),
)

data class Native6DoFPoseUpdate(
    val participantId: String,
    val zoneId: String,
    val mapVersion: Int,
    val seq: Long,
    val observedAtMs: Long,
    val frame: CoordinateFrame = CoordinateFrame.GLOBAL_METERS,
    val platform: ArPlatform = ArPlatform.ANDROID_ARCORE,
    val pLocal: Vec3,
    val position: Vec3? = null,
    val orientationQuat: Quat,
    val trackingState: CoreTrackingState,
    val rawPlatformState: ArCoreTrackingStatus? = null,
    val rawPlatformReason: ArCoreFailureReason = ArCoreFailureReason.NONE,
    val lastAnchorId: String? = null,
    val timeSinceAnchorSec: Double? = null,
    val distanceSinceAnchorM: Double? = null,
    val estimatedUncertaintyM: Double? = null,
)

data class ImuMotionGuardPacket(
    val participantId: String,
    val isFusedSensor: Boolean,
    val samplingHz: Double,
    val linearAccelMagMps2: Double,
    val angularVelMagRadps: Double,
    val motionState: MotionState? = null,
)

data class ParticipantRecord(
    val eventId: String,
    val participantId: String,
    val zoneId: String,
    val status: ParticipantStatus,
    val markerId: Int? = null,
    val mappingSource: MappingSource = MappingSource.MANUAL_GRID,
    val viewPos: UVPoint? = null,
    val globalPos: Vec3? = null,
    val orientationQuat: Quat? = null,
    val trackingState: CoreTrackingState = CoreTrackingState.NORMAL,
    val connected: Boolean = false,
    val connectionId: String? = null,
    val updatedAtMs: Long = 0L,
)

data class ApprovedMapParticipant(
    val u: Double,
    val v: Double,
    val mappingSource: MappingSource,
    val trackingState: CoreTrackingState,
    val uncertainty: Double,
    val globalPos: Vec3? = null,
)

data class ApprovedMapVersion(
    val eventId: String,
    val zoneId: String,
    val mapVersion: Int,
    val frame: CoordinateFrame = CoordinateFrame.VIEW_NORMALIZED,
    val status: String = "APPROVED",
    val participantCount: Int,
    val participants: Map<String, ApprovedMapParticipant>,
    val approvedBy: String,
    val approvedAtMs: Long,
    val mapHash: String,
)

enum class EffectType {
    SOLID,
    GRADIENT,
    STAGE_ZONES,
    SPLIT_LR,
    RADIAL_SPOTLIGHT,
    LR_LIGHT_TO_DARK,
    TB_LIGHT_TO_DARK,
    CORNER_SPECTRUM,
    WAVE,
    RIPPLE,
    RAINBOW,
    SNOWFALL,
    COUNTDOWN,
    CHRISTMAS_TREE,
    SNOWFLAKE,
    TEXT_SCROLL,
    SPONSOR_LOGO,
    GENTLE_DISCO,
    IMAGE,
}

data class SafetyProfile(
    val maxBrightness: Double = 0.9,
    val maxTransitionHz: Double = 2.0,
    val reducedMotion: Boolean = false,
)

data class InlineSampleGrid(
    val width: Int,
    val height: Int,
    val hexPixels: List<String>,
)

data class EffectParameters(
    val speedHz: Double? = null,
    val directionDeg: Double? = null,
    val originU: Double? = null,
    val originV: Double? = null,
    val seed: Int? = null,
    val text: String? = null,
    val countdownFrom: Int? = null,
    val assetRef: String? = null,
    val sponsoredLabel: String? = null,
    val inlineSampleGrid: InlineSampleGrid? = null,
)

data class ShowTimelineStep(
    val id: String,
    val effect: EffectType,
    val offsetMs: Long,
    val durationMs: Long,
    val transitionInMs: Long = 0L,
    val palette: List<String>,
    val parameters: EffectParameters? = null,
    val targetZones: List<String>? = null,
)

data class ReducedMotionFallback(
    val effect: EffectType = EffectType.SOLID,
    val palette: List<String> = listOf("#D93B25"),
)

data class ShowManifest(
    val schemaVersion: String = CoreConstants.SCHEMA_VERSION,
    val eventId: String,
    val showVersion: Int,
    val mapVersion: Int,
    val title: String,
    val status: ShowStatus,
    val authorityEpoch: Int,
    val startAtMs: Long,
    val durationMs: Long,
    val leaseUntilMs: Long,
    val assetHashes: Map<String, String> = emptyMap(),
    val timeline: List<ShowTimelineStep>,
    val safetyProfile: SafetyProfile = SafetyProfile(),
    val reducedMotionFallback: ReducedMotionFallback = ReducedMotionFallback(),
    val requiresHumanApproval: Boolean = false,
    val approvedBy: String? = null,
    val approvedAtMs: Long? = null,
    val manifestHash: String? = null,
)

data class NtpSample(
    val t1MonotonicMs: Double,
    val t2ServerRecvMs: Double,
    val t3ServerSendMs: Double,
    val t4MonotonicMs: Double,
    val rttMs: Double,
    val clockOffsetMs: Double,
    val uncertaintyMs: Double,
)

data class ClockSyncEstimate(
    val valid: Boolean,
    val clockOffsetMs: Double,
    val bestRttMs: Double,
    val uncertaintyMs: Double,
    val acceptedSamples: Int,
    val rejectedSamples: Int,
    val syncedAtMonotonicMs: Double,
    val reason: String? = null,
)

sealed interface CompactControlMessage {
    val t: String
    val v: Int
    val e: Int

    data class Prepare(
        override val e: Int,
        val s: Int,
        val m: Int,
        val u: String,
        val h: String,
        val l: Long,
        override val v: Int = 1,
    ) : CompactControlMessage {
        override val t: String = "PREPARE"
    }

    data class ReadyAck(
        override val e: Int,
        val s: Int,
        val m: Int,
        val p: String,
        val um: Double,
        val ok: Int,
        val r: String? = null,
        override val v: Int = 1,
    ) : CompactControlMessage {
        override val t: String = "READY_ACK"
    }

    data class Commit(
        override val e: Int,
        val s: Int,
        val ts: Long,
        val l: Long,
        override val v: Int = 1,
    ) : CompactControlMessage {
        override val t: String = "COMMIT"
    }

    data class Stop(
        override val e: Int,
        val x: Int = 1,
        override val v: Int = 1,
    ) : CompactControlMessage {
        override val t: String = "STOP"
    }

    data class Renew(
        override val e: Int,
        val s: Int,
        val l: Long,
        override val v: Int = 1,
    ) : CompactControlMessage {
        override val t: String = "RENEW"
    }
}

enum class ControlAction { PREPARED, COMMITTED, STOPPED, RENEWED, IGNORED, EXPIRED }

data class ControlDecision(
    val accepted: Boolean,
    val action: ControlAction,
    val reason: String,
)

data class EventRecord(
    val eventId: String,
    val name: String,
    val venue: String,
    val joinCode: String,
    val status: EventStatus,
    val authorityEpoch: Int,
    val activeMapVersion: Int,
    val activeShowVersion: Int,
    val registrationEpoch: Int,
    val createdAtMs: Long,
)
