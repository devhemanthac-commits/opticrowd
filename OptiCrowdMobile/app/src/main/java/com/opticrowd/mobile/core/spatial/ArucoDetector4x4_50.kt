package com.opticrowd.mobile.core.spatial

import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt

data class MarkerPoint(val x: Float, val y: Float)

data class ArUcoFrameDetection(
    val markerId: Int,
    val u: Double,
    val v: Double,
    /** Normalized [0..1] CW corners starting at canonical TL: TL, TR, BR, BL. */
    val corners: List<Pair<Double, Double>>,
    val apparentAreaRatio: Double,
    val uncertainty: Double,
    val contrast: Int,
    val hammingDistance: Int,
    val dwellFrames: Int = 1,
    val trackingState: String = "normal",
    val qualityFlags: List<String> = emptyList(),
)

data class DetectionFrameResult(
    val detections: List<ArUcoFrameDetection>,
    val candidateQuadCount: Int,
    val rejectedCount: Int,
    val processingMs: Long,
)

data class AnchorProjectionResult(
    val attendeeDetections: List<ArUcoFrameDetection>,
    val anchorsLocked: Boolean,
    val anchorCount: Int,
)

private data class DictEntry(val id: Int, val rot: Int, val mask: Int)

/**
 * Pure-Kotlin OpenCV-compatible ArUco DICT_4X4_50 detector (zero native OpenCV .so bloat).
 * Exact port of Core/src/spatial/arucoDetector.ts, verified against OpenCV 5.1 synthetic scenes.
 */
class ArucoDetector4x4_50 {
    private var integral = LongArray(0)
    private var binary = ByteArray(0)
    private var labels = IntArray(0)
    private var queue = IntArray(0)

    companion object {
        private val DICT_ENTRIES: List<DictEntry> = buildList {
            for (id in ArucoDict4x4_50.BITS.indices) {
                var mask = ArucoDict4x4_50.BITS[id]
                for (rot in 0 until 4) {
                    add(DictEntry(id, rot, mask))
                    mask = rotate4x4MaskCW(mask)
                }
            }
        }

        private fun rotate4x4MaskCW(mask: Int): Int {
            var out = 0
            for (r in 0 until 4) {
                for (c in 0 until 4) {
                    val bit = (mask shr (15 - (r * 4 + c))) and 1
                    if (bit == 1) {
                        val nr = c
                        val nc = 3 - r
                        out = out or (1 shl (15 - (nr * 4 + nc)))
                    }
                }
            }
            return out
        }
    }

    private fun ensureBuffers(w: Int, h: Int) {
        val n = w * h
        if (binary.size < n) binary = ByteArray(n)
        if (labels.size < n) labels = IntArray(n)
        if (queue.size < n) queue = IntArray(n)
        val intLen = (w + 1) * (h + 1)
        if (integral.size < intLen) integral = LongArray(intLen)
    }

    /**
     * Detects all genuine DICT_4X4_50 markers inside an 8-bit grayscale Y-plane buffer.
     * Supports arbitrary rowStride (directly compatible with CameraX ImageProxy.planes[0]).
     */
    fun detectGrayscale(
        gray: ByteArray,
        width: Int,
        height: Int,
        rowStride: Int = width,
        minAreaRatio: Double = 0.0005,
        maxAreaRatio: Double = 0.65,
        adaptiveBlockRatio: Double = 0.06,
        adaptiveThresholdPct: Double = 10.0,
        maxHammingDistance: Int = 1,
    ): DetectionFrameResult {
        val t0 = System.nanoTime()
        if (width < 32 || height < 32 || gray.size < (height - 1) * rowStride + width) {
            return DetectionFrameResult(emptyList(), 0, 0, 0L)
        }
        ensureBuffers(width, height)
        val n = width * height
        val iw = width + 1
        val minBboxArea = max(144.0, n * minAreaRatio * 0.5)
        val maxBboxArea = n * maxAreaRatio
        val maxBlobPixels = (n * maxAreaRatio * 0.85).toInt()

        // 1. Integral image computed once and reused across adaptive fallback passes
        for (x in 0..width) integral[x] = 0L
        for (y in 0 until height) {
            var rowSum = 0L
            val gOff = y * rowStride
            val iPrev = y * iw
            val iCur = (y + 1) * iw
            integral[iCur] = 0L
            for (x in 0 until width) {
                rowSum += (gray[gOff + x].toInt() and 0xFF)
                integral[iCur + x + 1] = integral[iPrev + x + 1] + rowSum
            }
        }

        val halfWin1 = max(8, (min(width, height) * adaptiveBlockRatio).roundToInt())
        val factorNum1 = ((100.0 - adaptiveThresholdPct) * 100.0).roundToInt().toLong()
        var best = scanPass(
            gray, width, height, rowStride, n, iw, minBboxArea, maxBboxArea, maxBlobPixels,
            minAreaRatio, halfWin1, factorNum1, offsetC = 0L, maxHammingDistance = maxHammingDistance,
            minContrast = 24.0, maxBadBorder = 1,
        )

        // Fallback Pass 2: OpenCV-style constant offset subtraction handles OLED screen bloom/glare in dark rooms
        if (best.detections.isEmpty()) {
            val halfWin2 = max(7, (min(width, height) * 0.04).roundToInt())
            val pass2 = scanPass(
                gray, width, height, rowStride, n, iw, minBboxArea, maxBboxArea, maxBlobPixels,
                minAreaRatio, halfWin2, factorNum = 0L, offsetC = 7L, maxHammingDistance = maxHammingDistance,
                minContrast = 20.0, maxBadBorder = 2,
            )
            if (pass2.detections.isNotEmpty() || pass2.candidateQuadCount > best.candidateQuadCount) {
                best = pass2
            }
        }

        // Fallback Pass 3: Wide local window handles large/close-up phones with thick dark borders
        if (best.detections.isEmpty()) {
            val halfWin3 = max(12, (min(width, height) * 0.11).roundToInt())
            val pass3 = scanPass(
                gray, width, height, rowStride, n, iw, minBboxArea, maxBboxArea, maxBlobPixels,
                minAreaRatio, halfWin3, factorNum = 0L, offsetC = 11L, maxHammingDistance = maxHammingDistance,
                minContrast = 18.0, maxBadBorder = 2,
            )
            if (pass3.detections.isNotEmpty()) {
                best = pass3
            }
        }

        val elapsedMs = (System.nanoTime() - t0) / 1_000_000L
        return best.copy(processingMs = elapsedMs)
    }

    private fun scanPass(
        gray: ByteArray,
        width: Int,
        height: Int,
        rowStride: Int,
        n: Int,
        iw: Int,
        minBboxArea: Double,
        maxBboxArea: Double,
        maxBlobPixels: Int,
        minAreaRatio: Double,
        halfWin: Int,
        factorNum: Long,
        offsetC: Long,
        maxHammingDistance: Int,
        minContrast: Double,
        maxBadBorder: Int,
    ): DetectionFrameResult {
        // 2. Adaptive threshold (dark pixels = 1)
        for (y in 0 until height) {
            val y0 = max(0, y - halfWin)
            val y1 = min(height, y + halfWin + 1)
            val r0 = y0 * iw
            val r1 = y1 * iw
            val bOff = y * width
            val gOff = y * rowStride
            for (x in 0 until width) {
                val x0 = max(0, x - halfWin)
                val x1 = min(width, x + halfWin + 1)
                val sum = integral[r1 + x1] - integral[r0 + x1] - integral[r1 + x0] + integral[r0 + x0]
                val count = ((x1 - x0) * (y1 - y0)).toLong()
                val px = (gray[gOff + x].toInt() and 0xFF).toLong()
                val isDark = if (offsetC > 0L) {
                    px * count < sum - offsetC * count
                } else {
                    px * count * 10_000L < sum * factorNum
                }
                binary[bOff + x] = if (isDark) 1 else 0
            }
        }

        // 3. Connected-component scan (4-connected BFS with fast giant-blob abort)
        java.util.Arrays.fill(labels, 0, n, 0)
        var nextLabel = 1
        var candidateQuads = 0
        var rejected = 0
        val detections = mutableListOf<ArUcoFrameDetection>()
        val seenCenters = mutableListOf<Triple<Double, Double, Int>>()

        for (sy in 1 until height - 1) {
            val rowOff = sy * width
            for (sx in 1 until width - 1) {
                val startIdx = rowOff + sx
                if (binary[startIdx].toInt() != 1 || labels[startIdx] != 0) continue

                val label = nextLabel++
                var head = 0
                var tail = 0
                queue[tail++] = startIdx
                labels[startIdx] = label

                var minX = sx
                var maxX = sx
                var minY = sy
                var maxY = sy
                var pixelCount = 0
                var abortedHuge = false
                val borderPts = ArrayList<MarkerPoint>(128)

                while (head < tail) {
                    val idx = queue[head++]
                    val cy = idx / width
                    val cx = idx - cy * width
                    pixelCount++
                    if (pixelCount > maxBlobPixels) {
                        abortedHuge = true
                        while (head < tail) {
                            val di = queue[head++]
                            val dy = di / width
                            val dx = di - dy * width
                            if (dx > 0 && binary[di - 1].toInt() == 1 && labels[di - 1] == 0) {
                                labels[di - 1] = label; queue[tail++] = di - 1
                            }
                            if (dx < width - 1 && binary[di + 1].toInt() == 1 && labels[di + 1] == 0) {
                                labels[di + 1] = label; queue[tail++] = di + 1
                            }
                            if (dy > 0 && binary[di - width].toInt() == 1 && labels[di - width] == 0) {
                                labels[di - width] = label; queue[tail++] = di - width
                            }
                            if (dy < height - 1 && binary[di + width].toInt() == 1 && labels[di + width] == 0) {
                                labels[di + width] = label; queue[tail++] = di + width
                            }
                        }
                        break
                    }
                    if (cx < minX) minX = cx
                    if (cx > maxX) maxX = cx
                    if (cy < minY) minY = cy
                    if (cy > maxY) maxY = cy

                    var isEdge = false
                    if (cx > 0) {
                        val ni = idx - 1
                        if (binary[ni].toInt() == 1) { if (labels[ni] == 0) { labels[ni] = label; queue[tail++] = ni } }
                        else isEdge = true
                    } else isEdge = true
                    if (cx < width - 1) {
                        val ni = idx + 1
                        if (binary[ni].toInt() == 1) { if (labels[ni] == 0) { labels[ni] = label; queue[tail++] = ni } }
                        else isEdge = true
                    } else isEdge = true
                    if (cy > 0) {
                        val ni = idx - width
                        if (binary[ni].toInt() == 1) { if (labels[ni] == 0) { labels[ni] = label; queue[tail++] = ni } }
                        else isEdge = true
                    } else isEdge = true
                    if (cy < height - 1) {
                        val ni = idx + width
                        if (binary[ni].toInt() == 1) { if (labels[ni] == 0) { labels[ni] = label; queue[tail++] = ni } }
                        else isEdge = true
                    } else isEdge = true

                    if (isEdge) borderPts.add(MarkerPoint(cx.toFloat(), cy.toFloat()))
                }

                if (abortedHuge) continue
                val bw = maxX - minX + 1
                val bh = maxY - minY + 1
                val bboxArea = (bw * bh).toDouble()
                if (bboxArea < minBboxArea || bboxArea > maxBboxArea || pixelCount < 60 || borderPts.size < 16) continue
                val aspect = bw.toDouble() / bh.toDouble()
                if (aspect < 0.25 || aspect > 4.0) continue

                val hull = convexHull(borderPts)
                if (hull.size < 4) continue
                val quadPx = fitQuad4(hull) ?: continue
                candidateQuads++

                val ordered = orderCornersCW(quadPx)
                val normQuad = ordered.map { (it.x.toDouble() / width) to (it.y.toDouble() / height) }
                val areaRatio = polygonAreaNorm(normQuad)
                if (areaRatio < minAreaRatio || !isValidConvexQuad(normQuad)) {
                    rejected++
                    continue
                }

                val hMatrix = computeHomography4pt(
                    listOf(0.0 to 0.0, 6.0 to 0.0, 6.0 to 6.0, 0.0 to 6.0),
                    ordered.map { it.x.toDouble() to it.y.toDouble() },
                ) ?: run { rejected++; continue }

                val cellMeans = FloatArray(36)
                var borderSum = 0.0
                var borderCnt = 0
                var minVal = 255.0
                var maxVal = 0.0
                val offsets = floatArrayOf(0.3f, 0.5f, 0.7f)
                for (r in 0 until 6) {
                    for (c in 0 until 6) {
                        var s = 0.0
                        var k = 0
                        for (oy in offsets) {
                            for (ox in offsets) {
                                val pt = applyHomography(hMatrix, c + ox.toDouble(), r + oy.toDouble()) ?: continue
                                s += sampleBilinear(gray, width, height, rowStride, pt.first, pt.second)
                                k++
                            }
                        }
                        val m = if (k > 0) s / k else 128.0
                        cellMeans[r * 6 + c] = m.toFloat()
                        if (m < minVal) minVal = m
                        if (m > maxVal) maxVal = m
                        if (r == 0 || r == 5 || c == 0 || c == 5) {
                            borderSum += m
                            borderCnt++
                        }
                    }
                }

                var quietSum = 0.0
                var quietCnt = 0
                var t = 0.5
                while (t < 6.0) {
                    val qPts = listOf(t to -0.5, t to 6.5, -0.5 to t, 6.5 to t)
                    for ((qx, qy) in qPts) {
                        val pt = applyHomography(hMatrix, qx, qy) ?: continue
                        if (pt.first < 0 || pt.first >= width || pt.second < 0 || pt.second >= height) continue
                        quietSum += sampleBilinear(gray, width, height, rowStride, pt.first, pt.second)
                        quietCnt++
                    }
                    t += 1.0
                }

                val borderMean = if (borderCnt > 0) borderSum / borderCnt else 0.0
                val quietMean = if (quietCnt > 0) quietSum / quietCnt else maxVal
                val contrast = max(maxVal - borderMean, quietMean - borderMean)
                if (contrast < minContrast) { rejected++; continue }

                val midThresh = (borderMean + max(maxVal, quietMean)) * 0.48
                var badBorder = 0
                for (r in 0 until 6) {
                    for (c in 0 until 6) {
                        if ((r == 0 || r == 5 || c == 0 || c == 5) && cellMeans[r * 6 + c] > midThresh) {
                            badBorder++
                        }
                    }
                }
                if (badBorder > maxBadBorder) { rejected++; continue }
                if (quietCnt >= 8 && quietMean <= midThresh) { rejected++; continue }

                var observedMask = 0
                for (r in 0 until 4) {
                    for (c in 0 until 4) {
                        if (cellMeans[(r + 1) * 6 + (c + 1)] < midThresh) {
                            observedMask = observedMask or (1 shl (15 - (r * 4 + c)))
                        }
                    }
                }

                var bestDist = 99
                var secondDist = 99
                var bestEntry: DictEntry? = null
                for (entry in DICT_ENTRIES) {
                    val dist = Integer.bitCount((observedMask xor entry.mask) and 0xFFFF)
                    if (dist < bestDist) {
                        secondDist = bestDist
                        bestDist = dist
                        bestEntry = entry
                    } else if (dist < secondDist) {
                        secondDist = dist
                    }
                }

                if (bestEntry == null || bestDist > maxHammingDistance || secondDist - bestDist < 2) {
                    rejected++
                    continue
                }
                if (bestDist > 0 && badBorder > 0) {
                    rejected++
                    continue
                }

                val rot = bestEntry.rot
                val canonicalNorm = (0 until 4).map { i -> normQuad[(rot + i) % 4] }
                val (cu, cv) = diagonalIntersectionCenter(canonicalNorm)
                if (seenCenters.any { it.third == bestEntry.id && hypot(it.first - cu, it.second - cv) < 0.02 }) {
                    continue
                }
                seenCenters.add(Triple(cu, cv, bestEntry.id))

                val clipped = minX <= 1 || minY <= 1 || maxX >= width - 2 || maxY >= height - 2
                val flags = mutableListOf<String>()
                if (clipped) flags.add("EDGE_CLIPPED")
                if (contrast < 55.0) flags.add("LOW_CONTRAST")
                if (quietMean > 245.0 && borderMean > 95.0) flags.add("GLARE_BLOOM")

                val uncertainty = min(
                    0.08,
                    max(0.001, (1.0 / sqrt(max(100.0, pixelCount.toDouble()))) * 0.6 + bestDist * 0.008 + if (contrast < 60.0) 0.012 else 0.0),
                )

                detections.add(
                    ArUcoFrameDetection(
                        markerId = bestEntry.id,
                        u = cu,
                        v = cv,
                        corners = canonicalNorm,
                        apparentAreaRatio = areaRatio,
                        uncertainty = uncertainty,
                        contrast = contrast.roundToInt(),
                        hammingDistance = bestDist,
                        trackingState = if (clipped || flags.contains("GLARE_BLOOM")) "limited" else "normal",
                        qualityFlags = flags,
                    )
                )
            }
        }

        return DetectionFrameResult(detections, candidateQuads, rejected, 0L)
    }

    private fun sampleBilinear(gray: ByteArray, w: Int, h: Int, stride: Int, x: Double, y: Double): Double {
        val cx = max(0.0, min(w - 1.001, x))
        val cy = max(0.0, min(h - 1.001, y))
        val x0 = cx.toInt()
        val y0 = cy.toInt()
        val fx = cx - x0
        val fy = cy - y0
        val off0 = y0 * stride + x0
        val off1 = off0 + stride
        val v00 = gray[off0].toInt() and 0xFF
        val v10 = gray[off0 + 1].toInt() and 0xFF
        val v01 = gray[off1].toInt() and 0xFF
        val v11 = gray[off1 + 1].toInt() and 0xFF
        val top = v00 + (v10 - v00) * fx
        val bot = v01 + (v11 - v01) * fx
        return top + (bot - top) * fy
    }

    private fun convexHull(pts: List<MarkerPoint>): List<MarkerPoint> {
        val sorted = pts.sortedWith(compareBy<MarkerPoint> { it.x }.thenBy { it.y })
        fun cross(o: MarkerPoint, a: MarkerPoint, b: MarkerPoint): Float =
            (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
        val lower = ArrayList<MarkerPoint>()
        for (p in sorted) {
            while (lower.size >= 2 && cross(lower[lower.size - 2], lower[lower.size - 1], p) <= 0f) {
                lower.removeAt(lower.size - 1)
            }
            lower.add(p)
        }
        val upper = ArrayList<MarkerPoint>()
        for (i in sorted.indices.reversed()) {
            val p = sorted[i]
            while (upper.size >= 2 && cross(upper[upper.size - 2], upper[upper.size - 1], p) <= 0f) {
                upper.removeAt(upper.size - 1)
            }
            upper.add(p)
        }
        if (lower.isNotEmpty()) lower.removeAt(lower.size - 1)
        if (upper.isNotEmpty()) upper.removeAt(upper.size - 1)
        lower.addAll(upper)
        return lower
    }

    private fun fitQuad4(hull: List<MarkerPoint>): List<MarkerPoint>? {
        val n = hull.size
        if (n < 4) return null
        if (n == 4) return hull
        val pts = ArrayList<MarkerPoint>()
        val step = if (n > 64) n / 64.0 else 1.0
        var idx = 0.0
        while (idx < n) {
            pts.add(hull[floor(idx).toInt()])
            idx += step
        }
        val m = pts.size
        if (m < 4) return null
        var i0 = 0
        var i2 = 1
        var maxD = -1f
        for (i in 0 until m) {
            for (j in i + 1 until m) {
                val dx = pts[i].x - pts[j].x
                val dy = pts[i].y - pts[j].y
                val d = dx * dx + dy * dy
                if (d > maxD) { maxD = d; i0 = i; i2 = j }
            }
        }
        val p0 = pts[i0]
        val p2 = pts[i2]
        val dx = p2.x - p0.x
        val dy = p2.y - p0.y
        var bestPos = -1f
        var bestNeg = -1f
        var i1 = -1
        var i3 = -1
        for (i in 0 until m) {
            if (i == i0 || i == i2) continue
            val p = pts[i]
            val side = dx * (p.y - p0.y) - dy * (p.x - p0.x)
            if (side > bestPos) { bestPos = side; i1 = i }
            if (side < bestNeg) { bestNeg = side; i3 = i }
        }
        if (i1 < 0 || i3 < 0) return null
        return listOf(i0, i1, i2, i3).sorted().map { pts[it] }
    }

    private fun orderCornersCW(quad: List<MarkerPoint>): List<MarkerPoint> {
        val cx = quad.sumOf { it.x.toDouble() } / 4.0
        val cy = quad.sumOf { it.y.toDouble() } / 4.0
        val sorted = quad.sortedBy { atan2(it.y - cy, it.x - cx) }
        var tlIdx = 0
        var minSum = Double.POSITIVE_INFINITY
        for (i in 0 until 4) {
            val s = sorted[i].x.toDouble() + sorted[i].y.toDouble()
            if (s < minSum) { minSum = s; tlIdx = i }
        }
        return (0 until 4).map { sorted[(tlIdx + it) % 4] }
    }

    private fun polygonAreaNorm(q: List<Pair<Double, Double>>): Double {
        var area = 0.0
        for (i in 0 until 4) {
            val (x1, y1) = q[i]
            val (x2, y2) = q[(i + 1) % 4]
            area += x1 * y2 - x2 * y1
        }
        return abs(area) * 0.5
    }

    private fun isValidConvexQuad(q: List<Pair<Double, Double>>): Boolean {
        var sign = 0
        for (i in 0 until 4) {
            val a = q[i]
            val b = q[(i + 1) % 4]
            val c = q[(i + 2) % 4]
            val cross = (b.first - a.first) * (c.second - b.second) - (b.second - a.second) * (c.first - b.first)
            if (abs(cross) < 1e-7) return false
            val s = if (cross > 0) 1 else -1
            if (sign == 0) sign = s else if (sign != s) return false
        }
        return true
    }

    private fun diagonalIntersectionCenter(q: List<Pair<Double, Double>>): Pair<Double, Double> {
        val (x1, y1) = q[0]
        val (x2, y2) = q[2]
        val (x3, y3) = q[1]
        val (x4, y4) = q[3]
        val denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4)
        if (abs(denom) < 1e-9) {
            return (q.sumOf { it.first } / 4.0) to (q.sumOf { it.second } / 4.0)
        }
        val t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom
        return (x1 + t * (x2 - x1)).coerceIn(0.0, 1.0) to (y1 + t * (y2 - y1)).coerceIn(0.0, 1.0)
    }

    /**
     * When all 4 reserved fixed reference anchors (0=TL, 1=TR, 2=BR, 3=BL) are visible,
     * computes a 4-point perspective homography onto canonical [0..1] stage coordinates
     * and projects attendee phones (IDs 4..49) into that anchor-locked plane.
     * Falls back honestly to camera view-normalized detections if anchors are missing or degenerate.
     */
    fun projectDetectionsToAnchorPlane(stabilized: List<ArUcoFrameDetection>): AnchorProjectionResult {
        val anchors = stabilized.filter { it.markerId in 0..3 }.associateBy { it.markerId }
        val guests = stabilized.filter { it.markerId in 4..49 }
        if (anchors.size < 4 || guests.isEmpty()) {
            return AnchorProjectionResult(
                attendeeDetections = guests,
                anchorsLocked = false,
                anchorCount = anchors.size,
            )
        }
        val a0 = anchors[0]!!
        val a1 = anchors[1]!!
        val a2 = anchors[2]!!
        val a3 = anchors[3]!!
        val src = listOf(a0.u to a0.v, a1.u to a1.v, a2.u to a2.v, a3.u to a3.v)
        if (!isValidConvexQuad(src)) {
            return AnchorProjectionResult(guests, anchorsLocked = false, anchorCount = anchors.size)
        }
        val dst = listOf(0.05 to 0.05, 0.95 to 0.05, 0.95 to 0.95, 0.05 to 0.95)
        val h = computeHomography4pt(src, dst)
            ?: return AnchorProjectionResult(guests, anchorsLocked = false, anchorCount = anchors.size)
        val projected = mutableListOf<ArUcoFrameDetection>()
        for (g in guests) {
            val mapped = applyHomography(h, g.u, g.v)
                ?: return AnchorProjectionResult(guests, anchorsLocked = false, anchorCount = anchors.size)
            if (mapped.first !in -0.15..1.15 || mapped.second !in -0.15..1.15) {
                return AnchorProjectionResult(guests, anchorsLocked = false, anchorCount = anchors.size)
            }
            projected.add(
                g.copy(
                    u = mapped.first.coerceIn(0.0, 1.0),
                    v = mapped.second.coerceIn(0.0, 1.0),
                )
            )
        }
        return AnchorProjectionResult(
            attendeeDetections = projected,
            anchorsLocked = true,
            anchorCount = 4,
        )
    }

    private fun computeHomography4pt(
        src: List<Pair<Double, Double>>,
        dst: List<Pair<Double, Double>>,
    ): DoubleArray? {
        val a = Array(8) { DoubleArray(9) }
        for (i in 0 until 4) {
            val (sx, sy) = src[i]
            val (dx, dy) = dst[i]
            val r0 = i * 2
            a[r0][0] = sx; a[r0][1] = sy; a[r0][2] = 1.0
            a[r0][6] = -dx * sx; a[r0][7] = -dx * sy; a[r0][8] = dx
            val r1 = r0 + 1
            a[r1][3] = sx; a[r1][4] = sy; a[r1][5] = 1.0
            a[r1][6] = -dy * sx; a[r1][7] = -dy * sy; a[r1][8] = dy
        }
        for (col in 0 until 8) {
            var pivot = col
            for (r in col + 1 until 8) {
                if (abs(a[r][col]) > abs(a[pivot][col])) pivot = r
            }
            if (abs(a[pivot][col]) < 1e-10) return null
            val tmp = a[col]; a[col] = a[pivot]; a[pivot] = tmp
            val div = a[col][col]
            for (c in col..8) a[col][c] /= div
            for (r in 0 until 8) {
                if (r == col) continue
                val f = a[r][col]
                for (c in col..8) a[r][c] -= f * a[col][c]
            }
        }
        return doubleArrayOf(a[0][8], a[1][8], a[2][8], a[3][8], a[4][8], a[5][8], a[6][8], a[7][8], 1.0)
    }

    private fun applyHomography(h: DoubleArray, x: Double, y: Double): Pair<Double, Double>? {
        val w = h[6] * x + h[7] * y + h[8]
        if (abs(w) < 1e-9) return null
        return ((h[0] * x + h[1] * y + h[2]) / w) to ((h[3] * x + h[4] * y + h[5]) / w)
    }
}

/**
 * Multi-frame temporal consensus stabilizer (requires 3..5 consistent frames before reporting stable).
 */
class OpticalStabilizer(
    private val minFrames: Int = 3,
    private val windowSize: Int = 5,
    private val deadbandNorm: Double = 0.015,
    private val staleAfterMs: Long = 1_200L,
) {
    private val history = HashMap<Int, ArrayDeque<Pair<Long, ArUcoFrameDetection>>>()
    private val lastStable = HashMap<Int, Pair<Double, Double>>()

    fun reset() {
        history.clear()
        lastStable.clear()
    }

    fun ingestFrame(detections: List<ArUcoFrameDetection>, nowMs: Long): List<ArUcoFrameDetection> {
        val seenIds = HashSet<Int>()
        val dupIds = HashSet<Int>()
        for (d in detections) {
            if (!seenIds.add(d.markerId)) dupIds.add(d.markerId)
        }
        for (d in detections) {
            if (dupIds.contains(d.markerId)) continue
            val q = history.getOrPut(d.markerId) { ArrayDeque() }
            q.addLast(nowMs to d)
            while (q.size > windowSize) q.removeFirst()
        }

        // Drop stale entries
        val iter = history.entries.iterator()
        while (iter.hasNext()) {
            val e = iter.next()
            while (e.value.isNotEmpty() && nowMs - e.value.first().first > staleAfterMs) {
                e.value.removeFirst()
            }
            if (e.value.isEmpty()) {
                lastStable.remove(e.key)
                iter.remove()
            }
        }

        val stabilized = mutableListOf<ArUcoFrameDetection>()
        for ((id, q) in history) {
            if (q.size < minFrames || dupIds.contains(id)) continue
            val us = q.map { it.second.u }.sorted()
            val vs = q.map { it.second.v }.sorted()
            val mid = us.size / 2
            var medU = us[mid]
            var medV = vs[mid]
            val prev = lastStable[id]
            if (prev != null && hypot(medU - prev.first, medV - prev.second) < deadbandNorm) {
                medU = prev.first
                medV = prev.second
            } else {
                lastStable[id] = medU to medV
            }
            val latest = q.last().second
            stabilized.add(
                latest.copy(
                    u = medU,
                    v = medV,
                    dwellFrames = q.size,
                )
            )
        }
        return stabilized.sortedBy { it.markerId }
    }

    fun getDwellCount(markerId: Int): Int = history[markerId]?.size ?: 0
}
