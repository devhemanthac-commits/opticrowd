package com.opticrowd.mobile.core.spatial

import com.opticrowd.mobile.core.contracts.CameraIntrinsics
import com.opticrowd.mobile.core.contracts.CoordinateFrame
import com.opticrowd.mobile.core.contracts.MarkerQuad
import com.opticrowd.mobile.core.contracts.Mat4
import com.opticrowd.mobile.core.contracts.Quat
import com.opticrowd.mobile.core.contracts.UVPoint
import com.opticrowd.mobile.core.contracts.Vec3
import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.atan2
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/**
 * Coordinate math, explicit OpenCV <-> ARCore/ARKit axis conversions,
 * unit quaternion helpers, 2D quad geometry, and frame-purity runtime guards.
 */
object SpatialMath {

    /**
     * Explicit axis conversion matrix between OpenCV (+X right, +Y down, +Z forward)
     * and ARCore/ARKit (+X right, +Y up, -Z forward). Self-inverse: diag(1, -1, -1).
     */
    val OPENCV_TO_AR_AXIS_FLIP: Mat4 = Mat4.of(
        1.0, 0.0, 0.0, 0.0,
        0.0, -1.0, 0.0, 0.0,
        0.0, 0.0, -1.0, 0.0,
        0.0, 0.0, 0.0, 1.0,
    )

    val MAT4_IDENTITY: Mat4 = Mat4.of(
        1.0, 0.0, 0.0, 0.0,
        0.0, 1.0, 0.0, 0.0,
        0.0, 0.0, 1.0, 0.0,
        0.0, 0.0, 0.0, 1.0,
    )

    /** Runtime guard preventing mixing GLOBAL_METERS with VIEW_NORMALIZED coordinates. */
    fun assertSameFrame(expected: CoordinateFrame, actual: CoordinateFrame, context: String) {
        if (expected != actual) {
            throw IllegalArgumentException(
                "Coordinate frame mismatch in $context: expected \"${expected.wireName}\", got \"${actual.wireName}\". Never mix units."
            )
        }
    }

    fun clamp(value: Double, minVal: Double, maxVal: Double): Double {
        if (!value.isFinite()) return minVal
        return max(minVal, min(maxVal, value))
    }

    fun isFiniteVec3(p: Vec3): Boolean = p.x.isFinite() && p.y.isFinite() && p.z.isFinite()

    /** Converts a 3D point from OpenCV (+Y down, +Z forward) to ARCore (+Y up, -Z forward). */
    fun convertOpenCvPointToAR(p: Vec3): Vec3 = Vec3(p.x, -p.y, -p.z)

    /** Converts a 3D point from ARCore (+Y up, -Z forward) to OpenCV (+Y down, +Z forward). */
    fun convertARPointToOpenCv(p: Vec3): Vec3 = Vec3(p.x, -p.y, -p.z)

    fun mat4Multiply(a: Mat4, b: Mat4): Mat4 {
        val out = Array(4) { DoubleArray(4) }
        for (r in 0..3) {
            for (c in 0..3) {
                out[r][c] =
                    a[r][0] * b[0][c] +
                    a[r][1] * b[1][c] +
                    a[r][2] * b[2][c] +
                    a[r][3] * b[3][c]
            }
        }
        return Mat4(out)
    }

    /** Applies rigid/homogeneous transform p_global = T_global_zone * p_local. */
    fun transformPointMat4(t: Mat4, p: Vec3): Vec3 {
        val w = t[3][0] * p.x + t[3][1] * p.y + t[3][2] * p.z + t[3][3]
        val invW = if (abs(w) > 1e-9) 1.0 / w else 1.0
        return Vec3(
            x = (t[0][0] * p.x + t[0][1] * p.y + t[0][2] * p.z + t[0][3]) * invW,
            y = (t[1][0] * p.x + t[1][1] * p.y + t[1][2] * p.z + t[1][3]) * invW,
            z = (t[2][0] * p.x + t[2][1] * p.y + t[2][2] * p.z + t[2][3]) * invW,
        )
    }

    /** Applies only the rotation submatrix: delta_global = R_global_local * delta_local. */
    fun rotateVectorMat4(t: Mat4, delta: Vec3): Vec3 = Vec3(
        x = t[0][0] * delta.x + t[0][1] * delta.y + t[0][2] * delta.z,
        y = t[1][0] * delta.x + t[1][1] * delta.y + t[1][2] * delta.z,
        z = t[2][0] * delta.x + t[2][1] * delta.y + t[2][2] * delta.z,
    )

    fun distanceVec3(a: Vec3, b: Vec3): Double {
        val dx = a.x - b.x
        val dy = a.y - b.y
        val dz = a.z - b.z
        return sqrt(dx * dx + dy * dy + dz * dz)
    }

    fun distanceUV(a: UVPoint, b: UVPoint): Double {
        val dx = a.u - b.u
        val dy = a.v - b.v
        return sqrt(dx * dx + dy * dy)
    }

    /**
     * Projects a global ARCore 3D point (+Y up, -Z forward, meters) into
     * view-normalized [0..1] coordinates using real pinhole intrinsics.
     */
    fun projectGlobalARToViewNormalized(
        globalPointAR: Vec3,
        intrinsics: CameraIntrinsics,
        widthPx: Int,
        heightPx: Int,
        cameraExtrinsicTCamGlobal: Mat4 = MAT4_IDENTITY,
    ): UVPoint? {
        if (widthPx <= 0 || heightPx <= 0 || !isFiniteVec3(globalPointAR)) return null
        val pCamAR = transformPointMat4(cameraExtrinsicTCamGlobal, globalPointAR)
        val pCv = convertARPointToOpenCv(pCamAR)
        if (pCv.z <= 1e-4) return null
        val px = intrinsics.fx * (pCv.x / pCv.z) + intrinsics.cx
        val py = intrinsics.fy * (pCv.y / pCv.z) + intrinsics.cy
        val u = px / widthPx
        val v = py / heightPx
        if (!u.isFinite() || !v.isFinite()) return null
        if (u < 0.0 || u > 1.0 || v < 0.0 || v > 1.0) return null
        return UVPoint(u, v)
    }

    fun quaternionNorm(q: Quat): Double = sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w)

    fun isUnitQuaternion(q: Quat, tolerance: Double = 1e-3): Boolean {
        if (!q.x.isFinite() || !q.y.isFinite() || !q.z.isFinite() || !q.w.isFinite()) return false
        return abs(quaternionNorm(q) - 1.0) <= tolerance
    }

    fun normalizeQuaternion(q: Quat): Quat? {
        val n = quaternionNorm(q)
        if (!n.isFinite() || n < 1e-8) return null
        return Quat(q.x / n, q.y / n, q.z / n, q.w / n)
    }

    fun quaternionAngleDeg(a: Quat, b: Quat): Double {
        val dot = clamp(abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w), 0.0, 1.0)
        return (2.0 * acos(dot) * 180.0) / Math.PI
    }

    fun computeCentroidNorm(corners: MarkerQuad): UVPoint {
        val list = corners.asList()
        return UVPoint(
            u = list.sumOf { it.u } / 4.0,
            v = list.sumOf { it.v } / 4.0,
        )
    }

    fun computePolygonAreaNorm(corners: MarkerQuad): Double {
        val list = corners.asList()
        var sum = 0.0
        for (i in 0 until 4) {
            val cur = list[i]
            val nxt = list[(i + 1) % 4]
            sum += cur.u * nxt.v - nxt.u * cur.v
        }
        return abs(sum) * 0.5
    }

    fun isValidConvexQuad(corners: MarkerQuad, minArea: Double = 1e-5): Boolean {
        val list = corners.asList()
        var sign = 0
        for (i in 0 until 4) {
            val p = list[i]
            if (!p.u.isFinite() || !p.v.isFinite()) return false
            if (p.u < 0.0 || p.u > 1.0 || p.v < 0.0 || p.v > 1.0) return false
            val pNext = list[(i + 1) % 4]
            val pNext2 = list[(i + 2) % 4]
            val dx1 = pNext.u - p.u
            val dy1 = pNext.v - p.v
            val dx2 = pNext2.u - pNext.u
            val dy2 = pNext2.v - pNext.v
            val cross = dx1 * dy2 - dy1 * dx2
            if (abs(cross) < 1e-9) return false
            val curSign = if (cross > 0.0) 1 else -1
            if (sign == 0) sign = curSign else if (sign != curSign) return false
        }
        return computePolygonAreaNorm(corners) >= minArea
    }

    fun computeRollDeg(corners: MarkerQuad, widthPx: Int, heightPx: Int): Double {
        val dx = (corners.tr.u - corners.tl.u) * widthPx
        val dy = (corners.tr.v - corners.tl.v) * heightPx
        return (atan2(dy, dx) * 180.0) / Math.PI
    }

    fun mirrorNormalizedU(u: Double): Double = clamp(1.0 - u, 0.0, 1.0)

    fun median(values: List<Double>): Double {
        if (values.isEmpty()) return 0.0
        val sorted = values.sorted()
        val mid = sorted.size / 2
        return if (sorted.size % 2 == 1) sorted[mid] else (sorted[mid - 1] + sorted[mid]) * 0.5
    }

    fun stdDev(values: List<Double>): Double {
        if (values.size <= 1) return 0.0
        val mean = values.average()
        val variance = values.sumOf { (it - mean) * (it - mean) } / values.size
        return sqrt(variance)
    }

    /** Rejects implausible teleport jumps between consecutive 3D poses. */
    fun isJumpPlausible(
        prevPos: Vec3,
        nextPos: Vec3,
        deltaTimeMs: Long,
        maxSpeedMps: Double = 2.5,
        graceMeters: Double = 0.25,
    ): Boolean {
        if (deltaTimeMs <= 0L) return distanceVec3(prevPos, nextPos) <= graceMeters
        val dtSec = deltaTimeMs / 1000.0
        val maxAllowed = maxSpeedMps * dtSec + graceMeters
        return distanceVec3(prevPos, nextPos) <= maxAllowed
    }
}
