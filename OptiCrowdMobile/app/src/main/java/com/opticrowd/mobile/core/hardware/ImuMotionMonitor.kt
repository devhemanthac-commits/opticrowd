package com.opticrowd.mobile.core.hardware

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import com.opticrowd.mobile.core.contracts.ImuMotionGuardPacket
import com.opticrowd.mobile.core.contracts.MotionState
import com.opticrowd.mobile.core.spatial.TrackingGuard
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.round
import kotlin.math.sin
import kotlin.math.sqrt

data class StepEvent(
    val stepNumber: Int,
    val du: Double,
    val dv: Double,
    val relYawDeg: Int,
    val timestampMs: Long,
)

/**
 * Pure gait peak-valley detector using linear acceleration impulses.
 * Avoids double-integration drift (stationary bias emits zero movement) while reacting within ~300ms per footfall.
 */
class GaitStepFilter(
    private val minPeakMps2: Double = 1.15,
    private val maxPeakMps2: Double = 11.5,
    private val valleyMps2: Double = 0.85,
    private val minIntervalMs: Long = 360L,
) {
    private var armedPeak = false
    private var lastStepAtMs = 0L

    fun reset() {
        armedPeak = false
    }

    fun tryExternalStep(nowMs: Long): Boolean {
        if (nowMs - lastStepAtMs < minIntervalMs) return false
        lastStepAtMs = nowMs
        armedPeak = false
        return true
    }

    fun feedLinearAccel(magMps2: Double, nowMs: Long): Boolean {
        if (magMps2 >= maxPeakMps2) {
            armedPeak = false
            return false
        }
        if (magMps2 >= minPeakMps2) {
            armedPeak = true
            return false
        }
        if (armedPeak && magMps2 <= valleyMps2) {
            armedPeak = false
            if (nowMs - lastStepAtMs >= minIntervalMs) {
                lastStepAtMs = nowMs
                return true
            }
        }
        return false
    }
}

fun classifyStepDelta(relYawRad: Double, stepNorm: Double = 0.16): Pair<Double, Double> {
    var wrapped = relYawRad
    while (wrapped > PI) wrapped -= 2.0 * PI
    while (wrapped < -PI) wrapped += 2.0 * PI
    val du = round((stepNorm * sin(wrapped)) * 10_000.0) / 10_000.0
    val dv = round((stepNorm * cos(wrapped)) * 10_000.0) / 10_000.0
    return du to dv
}

/**
 * Resolves the starting normalized stage coordinate for relative step tracking.
 * If the phone is still unmapped (`ORIGIN_0_0` near `(0, 0)` right after QR join),
 * initializes tracking from the assigned slot quadrant instead of discarding movement.
 */
fun resolveStepAnchorUv(
    slot: String?,
    mappingSource: String?,
    currentU: Double,
    currentV: Double,
): Pair<Double, Double> {
    val hasMappedPos = (!mappingSource.isNullOrBlank() && mappingSource != "ORIGIN_0_0") ||
        currentU > 0.03 ||
        currentV > 0.03
    if (hasMappedPos) {
        return currentU.coerceIn(0.02, 0.98) to currentV.coerceIn(0.02, 0.98)
    }
    return when (slot?.uppercase()) {
        "TL" -> 0.25 to 0.25
        "TR" -> 0.75 to 0.25
        "BL" -> 0.25 to 0.75
        "BR" -> 0.75 to 0.75
        else -> 0.50 to 0.50
    }
}

/**
 * Qualitative IMU Motion Guard & Step Tracker using OS-fused TYPE_LINEAR_ACCELERATION,
 * TYPE_GYROSCOPE, optional TYPE_STEP_DETECTOR, and TYPE_ROTATION_VECTOR.
 *
 * Strictly emits discrete MotionState and bounded cadence step deltas from an optically
 * locked origin — NEVER double-integrates raw accelerometer into unbounded XYZ coordinates.
 */
class ImuMotionMonitor(
    context: Context,
    private val participantId: String,
) : SensorEventListener {

    private val sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
    private val linearAccelSensor = sensorManager?.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION)
    private val rawAccelFallbackSensor = if (linearAccelSensor == null) {
        sensorManager?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
    } else {
        null
    }
    private val gyroSensor = sensorManager?.getDefaultSensor(Sensor.TYPE_GYROSCOPE)
    private val stepDetectorSensor = sensorManager?.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR)
    private val rotationSensor = sensorManager?.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)
        ?: sensorManager?.getDefaultSensor(Sensor.TYPE_GAME_ROTATION_VECTOR)
        ?: sensorManager?.getDefaultSensor(Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR)

    private val _motionState = MutableStateFlow(MotionState.STATIONARY)
    val motionState: StateFlow<MotionState> = _motionState.asStateFlow()

    private val _stepEvent = MutableStateFlow<StepEvent?>(null)
    val stepEvent: StateFlow<StepEvent?> = _stepEvent.asStateFlow()

    val isAvailable: Boolean
        get() = linearAccelSensor != null || rawAccelFallbackSensor != null || gyroSensor != null || stepDetectorSensor != null

    private val gaitFilter = GaitStepFilter()
    private val rotMatrix = FloatArray(9)
    private val orientationAngles = FloatArray(3)
    private val gravityEstimate = FloatArray(3)
    private var gravityInitialized = false

    @Volatile
    private var lastAccelMag = 0.0

    @Volatile
    private var lastGyroMag = 0.0

    @Volatile
    private var currentSamplingHz = 25.0

    @Volatile
    private var currentYawRad: Double? = null

    @Volatile
    private var baselineYawRad: Double? = null

    @Volatile
    private var stepCounter = 0

    private var registered = false

    fun resetStepBaseline() {
        baselineYawRad = currentYawRad
        gaitFilter.reset()
    }

    fun start(highRate: Boolean = false) {
        if (registered || sensorManager == null) return
        // ~25 Hz step-capable low-overhead cadence while joined & foregrounded
        val periodUs = if (highRate) 33_000 else 40_000
        currentSamplingHz = 1_000_000.0 / periodUs
        linearAccelSensor?.let { sensorManager.registerListener(this, it, periodUs) }
        rawAccelFallbackSensor?.let { sensorManager.registerListener(this, it, periodUs) }
        gyroSensor?.let { sensorManager.registerListener(this, it, periodUs) }
        stepDetectorSensor?.let { sensorManager.registerListener(this, it, periodUs) }
        rotationSensor?.let { sensorManager.registerListener(this, it, 60_000) }
        registered = true
    }

    fun refreshSensors(highRate: Boolean = false) {
        stop()
        start(highRate = highRate)
    }

    fun stop() {
        if (!registered) return
        sensorManager?.unregisterListener(this)
        gravityInitialized = false
        registered = false
    }

    private fun emitStepLocked(nowMs: Long) {
        val base = baselineYawRad
        val cur = currentYawRad
        val relYaw = if (base != null && cur != null) cur - base else 0.0
        val (du, dv) = classifyStepDelta(relYaw)
        stepCounter += 1
        var deg = (relYaw * 180.0 / PI).toInt() % 360
        if (deg > 180) deg -= 360
        if (deg < -180) deg += 360
        _stepEvent.value = StepEvent(
            stepNumber = stepCounter,
            du = du,
            dv = dv,
            relYawDeg = deg,
            timestampMs = nowMs,
        )
    }

    override fun onSensorChanged(event: SensorEvent?) {
        event ?: return
        val nowMs = System.currentTimeMillis()
        when (event.sensor.type) {
            Sensor.TYPE_LINEAR_ACCELERATION -> {
                val x = event.values[0].toDouble()
                val y = event.values[1].toDouble()
                val z = event.values[2].toDouble()
                lastAccelMag = sqrt(x * x + y * y + z * z)
                if (gaitFilter.feedLinearAccel(lastAccelMag, nowMs)) {
                    emitStepLocked(nowMs)
                }
            }
            Sensor.TYPE_ACCELEROMETER -> {
                if (linearAccelSensor == null) {
                    val alpha = 0.8f
                    if (!gravityInitialized) {
                        gravityEstimate[0] = event.values[0]
                        gravityEstimate[1] = event.values[1]
                        gravityEstimate[2] = event.values[2]
                        gravityInitialized = true
                    } else {
                        gravityEstimate[0] = alpha * gravityEstimate[0] + (1f - alpha) * event.values[0]
                        gravityEstimate[1] = alpha * gravityEstimate[1] + (1f - alpha) * event.values[1]
                        gravityEstimate[2] = alpha * gravityEstimate[2] + (1f - alpha) * event.values[2]
                    }
                    val lx = (event.values[0] - gravityEstimate[0]).toDouble()
                    val ly = (event.values[1] - gravityEstimate[1]).toDouble()
                    val lz = (event.values[2] - gravityEstimate[2]).toDouble()
                    lastAccelMag = sqrt(lx * lx + ly * ly + lz * lz)
                    if (gaitFilter.feedLinearAccel(lastAccelMag, nowMs)) {
                        emitStepLocked(nowMs)
                    }
                }
            }
            Sensor.TYPE_GYROSCOPE -> {
                val x = event.values[0].toDouble()
                val y = event.values[1].toDouble()
                val z = event.values[2].toDouble()
                lastGyroMag = sqrt(x * x + y * y + z * z)
            }
            Sensor.TYPE_STEP_DETECTOR -> {
                if (event.values.isNotEmpty() && event.values[0] >= 0.5f && gaitFilter.tryExternalStep(nowMs)) {
                    emitStepLocked(nowMs)
                }
            }
            Sensor.TYPE_ROTATION_VECTOR,
            Sensor.TYPE_GAME_ROTATION_VECTOR,
            Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR -> {
                SensorManager.getRotationMatrixFromVector(rotMatrix, event.values)
                SensorManager.getOrientation(rotMatrix, orientationAngles)
                val yaw = orientationAngles[0].toDouble()
                currentYawRad = yaw
                if (baselineYawRad == null) {
                    baselineYawRad = yaw
                }
            }
        }
        val packet = ImuMotionGuardPacket(
            participantId = participantId,
            isFusedSensor = true,
            samplingHz = currentSamplingHz,
            linearAccelMagMps2 = lastAccelMag,
            angularVelMagRadps = lastGyroMag,
        )
        _motionState.value = TrackingGuard.classifyImuMotion(packet)
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
}
