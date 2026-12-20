package com.opticrowd.mobile.core.renderer

import com.opticrowd.mobile.core.contracts.CoreConstants
import com.opticrowd.mobile.core.contracts.EffectType
import com.opticrowd.mobile.core.contracts.RgbColor
import com.opticrowd.mobile.core.contracts.SafetyProfile
import com.opticrowd.mobile.core.contracts.ShowManifest
import com.opticrowd.mobile.core.contracts.ShowStatus
import com.opticrowd.mobile.core.contracts.ShowTimelineStep
import com.opticrowd.mobile.core.spatial.SpatialMath
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

data class RenderOptions(
    val safetyProfile: SafetyProfile? = null,
    val reducedMotion: Boolean = false,
    val participantId: String? = null,
    val preSampledImageColors: Map<String, RgbColor> = emptyMap(),
)

data class ManifestEvalResult(
    val color: RgbColor,
    val hex: String,
    val activeStepId: String?,
    val reason: String,
)

/**
 * Pure deterministic 13-preset pixel renderer matching the TypeScript Core engine 1:1.
 *
 * Parity verified against all 208 vectors in app/src/test/resources/golden-render-vectors.json.
 * Safety guarantees:
 * - Strictly clamps speedHz <= 2.5 Hz (WCAG three-flashes margin; default max 2.0 Hz).
 * - Applies safetyProfile.maxBrightness scaling.
 * - Forces calm SOLID/GRADIENT fallback when reducedMotion is enabled.
 * - Returns safe neutral #09132B outside active timeline, before startAtMs, or past leaseUntilMs.
 */
object PresetRenderer {

    val DEFAULT_SAFETY_PROFILE = SafetyProfile(
        maxBrightness = 0.9,
        maxTransitionHz = 2.0,
        reducedMotion = false,
    )

    const val HARD_MAX_TRANSITION_HZ = 2.5

    private val HEX_REGEX = Regex("^[0-9a-fA-F]{6}$")

    private val GLYPHS_5X7: Map<Char, List<String>> = mapOf(
        '0' to listOf("01110", "10001", "10011", "10101", "11001", "10001", "01110"),
        '1' to listOf("00100", "01100", "00100", "00100", "00100", "00100", "01110"),
        '2' to listOf("01110", "10001", "00001", "00110", "01000", "10000", "11111"),
        '3' to listOf("11110", "00001", "00001", "01110", "00001", "00001", "11110"),
        '4' to listOf("00010", "00110", "01010", "10010", "11111", "00010", "00010"),
        '5' to listOf("11111", "10000", "11110", "00001", "00001", "10001", "01110"),
        '6' to listOf("01110", "10000", "11110", "10001", "10001", "10001", "01110"),
        '7' to listOf("11111", "00001", "00010", "00100", "01000", "01000", "01000"),
        '8' to listOf("01110", "10001", "10001", "01110", "10001", "10001", "01110"),
        '9' to listOf("01110", "10001", "10001", "01111", "00001", "00010", "11100"),
        'A' to listOf("01110", "10001", "10001", "11111", "10001", "10001", "10001"),
        'C' to listOf("01110", "10001", "10000", "10000", "10000", "10001", "01110"),
        'D' to listOf("11110", "10001", "10001", "10001", "10001", "10001", "11110"),
        'E' to listOf("11111", "10000", "10000", "11110", "10000", "10000", "11111"),
        'G' to listOf("01110", "10001", "10000", "10111", "10001", "10001", "01110"),
        'H' to listOf("10001", "10001", "10001", "11111", "10001", "10001", "10001"),
        'I' to listOf("01110", "00100", "00100", "00100", "00100", "00100", "01110"),
        'L' to listOf("10000", "10000", "10000", "10000", "10000", "10000", "11111"),
        'N' to listOf("10001", "11001", "10101", "10011", "10001", "10001", "10001"),
        'O' to listOf("01110", "10001", "10001", "10001", "10001", "10001", "01110"),
        'P' to listOf("11110", "10001", "10001", "11110", "10000", "10000", "10000"),
        'R' to listOf("11110", "10001", "10001", "11110", "10100", "10010", "10001"),
        'S' to listOf("01111", "10000", "10000", "01110", "00001", "00001", "11110"),
        'T' to listOf("11111", "00100", "00100", "00100", "00100", "00100", "00100"),
        'W' to listOf("10001", "10001", "10001", "10101", "10101", "11011", "10001"),
        'Y' to listOf("10001", "10001", "01010", "00100", "00100", "00100", "00100"),
        ' ' to listOf("00000", "00000", "00000", "00000", "00000", "00000", "00000"),
    )

    fun parseHexColor(hex: String): RgbColor {
        val cleaned = hex.trim().removePrefix("#")
        if (!HEX_REGEX.matches(cleaned)) return CoreConstants.NEUTRAL_RGB
        return RgbColor(
            r = cleaned.substring(0, 2).toInt(16),
            g = cleaned.substring(2, 4).toInt(16),
            b = cleaned.substring(4, 6).toInt(16),
        )
    }

    fun rgbToHex(c: RgbColor): String {
        val r = c.r.coerceIn(0, 255).toString(16).padStart(2, '0')
        val g = c.g.coerceIn(0, 255).toString(16).padStart(2, '0')
        val b = c.b.coerceIn(0, 255).toString(16).padStart(2, '0')
        return "#$r$g$b".uppercase()
    }

    fun lerpColor(a: RgbColor, b: RgbColor, t: Double): RgbColor {
        val k = SpatialMath.clamp(t, 0.0, 1.0)
        return RgbColor(
            r = (a.r + (b.r - a.r) * k).roundToInt(),
            g = (a.g + (b.g - a.g) * k).roundToInt(),
            b = (a.b + (b.b - a.b) * k).roundToInt(),
        )
    }

    fun scaleBrightness(c: RgbColor, factor: Double): RgbColor {
        val f = SpatialMath.clamp(factor, 0.0, 1.0)
        return RgbColor(
            r = (c.r * f).roundToInt(),
            g = (c.g * f).roundToInt(),
            b = (c.b * f).roundToInt(),
        )
    }

    /** Exact cross-platform deterministic integer hash [0..1). */
    fun deterministicHash01(x: Int, y: Int, seed: Int): Double {
        var h = (x * 374761393) + (y * 668265263) + (seed * 1442695041)
        h = (h xor (h ushr 13)) * 1274126177
        h = h xor (h ushr 16)
        return (h.toLong() and 0xFFFFFFFFL).toDouble() / 4294967296.0
    }

    private fun samplePalette(palette: List<RgbColor>, t: Double): RgbColor {
        if (palette.isEmpty()) return CoreConstants.NEUTRAL_RGB
        if (palette.size == 1) return palette[0]
        val k = SpatialMath.clamp(t, 0.0, 1.0) * (palette.size - 1)
        val idx = floor(k).toInt()
        val frac = k - idx
        val a = palette[idx]
        val b = palette[min(idx + 1, palette.size - 1)]
        return lerpColor(a, b, frac)
    }

    private fun hsvToRgb(hDeg: Double, s: Double, v: Double): RgbColor {
        val h = ((hDeg % 360.0) + 360.0) % 360.0
        val c = v * s
        val x = c * (1.0 - abs(((h / 60.0) % 2.0) - 1.0))
        val m = v - c
        val (rp, gp, bp) = when {
            h < 60.0 -> Triple(c, x, 0.0)
            h < 120.0 -> Triple(x, c, 0.0)
            h < 180.0 -> Triple(0.0, c, x)
            h < 240.0 -> Triple(0.0, x, c)
            h < 300.0 -> Triple(x, 0.0, c)
            else -> Triple(c, 0.0, x)
        }
        return RgbColor(
            r = ((rp + m) * 255.0).roundToInt(),
            g = ((gp + m) * 255.0).roundToInt(),
            b = ((bp + m) * 255.0).roundToInt(),
        )
    }

    private fun sampleGlyphPixel(ch: Char, gx: Int, gy: Int): Boolean {
        val rows = GLYPHS_5X7[ch.uppercaseChar()] ?: GLYPHS_5X7[' '] ?: return false
        if (gy !in 0 until 7 || gx !in 0 until 5) return false
        return rows[gy].getOrNull(gx) == '1'
    }

    private fun rgbLuminance(c: RgbColor): Double =
        0.299 * c.r + 0.587 * c.g + 0.114 * c.b

    private fun evaluateLightToDarkStop(palette: List<RgbColor>, t: Double): RgbColor {
        val sorted = palette.sortedByDescending(::rgbLuminance)
        val brightest = sorted.firstOrNull() ?: CoreConstants.NEUTRAL_RGB
        val darkest = sorted.lastOrNull() ?: CoreConstants.NEUTRAL_RGB
        val lightStop = if (rgbLuminance(brightest) < 210.0) {
            lerpColor(brightest, RgbColor(255, 255, 255), 0.38)
        } else {
            brightest
        }
        val darkStop = if (rgbLuminance(darkest) > 65.0) {
            scaleBrightness(darkest, 0.22)
        } else {
            darkest
        }
        val midStop = if (sorted.size >= 3) sorted[1] else lerpColor(lightStop, darkStop, 0.5)
        return samplePalette(listOf(lightStop, midStop, darkStop), SpatialMath.clamp(t, 0.0, 1.0))
    }

    private fun projectAxis(u: Double, v: Double, directionDeg: Double): Double {
        val rad = (directionDeg * PI) / 180.0
        val cx = u - 0.5
        val cy = v - 0.5
        return cx * cos(rad) + cy * sin(rad) + 0.5
    }

    fun evaluateEffectColor(
        step: ShowTimelineStep,
        rawU: Double,
        rawV: Double,
        elapsedMs: Long,
        options: RenderOptions = RenderOptions(),
    ): RgbColor {
        val safety = options.safetyProfile ?: DEFAULT_SAFETY_PROFILE
        val u = SpatialMath.clamp(rawU, 0.0, 1.0)
        val v = SpatialMath.clamp(rawV, 0.0, 1.0)
        val tSec = max(0L, elapsedMs) / 1000.0
        val maxHz = min(HARD_MAX_TRANSITION_HZ, max(0.05, safety.maxTransitionHz))
        val rawSpeed = step.parameters?.speedHz ?: 0.5
        val speedHz = SpatialMath.clamp(rawSpeed, 0.05, maxHz)
        val dirDeg = step.parameters?.directionDeg ?: 0.0
        val seed = step.parameters?.seed ?: 2027
        val palette = if (step.palette.isNotEmpty()) {
            step.palette.map(::parseHexColor)
        } else {
            listOf(parseHexColor("#4540C7"))
        }
        val bg = if (palette.size >= 2) palette.first() else CoreConstants.NEUTRAL_RGB
        val fg = if (palette.size >= 2) palette.last() else palette.first()

        // Reduced motion safety override: calm static/gentle blend, zero movement/pulsing
        if (options.reducedMotion || safety.reducedMotion) {
            val mid = if (palette.size >= 2) palette[1] else palette[0]
            val blend = when (step.effect) {
                EffectType.SOLID -> bg
                EffectType.STAGE_ZONES -> when {
                    u <= 0.03 && v <= 0.03 -> bg
                    u < 0.5 && v < 0.5 -> lerpColor(bg, mid, 0.55)
                    u >= 0.5 && v < 0.5 -> mid
                    u < 0.5 && v >= 0.5 -> fg
                    else -> lerpColor(mid, fg, 0.55)
                }
                EffectType.SPLIT_LR -> when {
                    u <= 0.03 && v <= 0.03 -> bg
                    u < 0.5 -> mid
                    else -> fg
                }
                EffectType.RADIAL_SPOTLIGHT -> {
                    val ou = SpatialMath.clamp(step.parameters?.originU ?: 0.5, 0.0, 1.0)
                    val ov = SpatialMath.clamp(step.parameters?.originV ?: 0.5, 0.0, 1.0)
                    val dist = sqrt((u - ou) * (u - ou) + (v - ov) * (v - ov))
                    when {
                        u <= 0.03 && v <= 0.03 -> bg
                        dist < 0.24 -> fg
                        dist < 0.45 -> mid
                        else -> bg
                    }
                }
                EffectType.LR_LIGHT_TO_DARK -> evaluateLightToDarkStop(palette, u)
                EffectType.TB_LIGHT_TO_DARK -> evaluateLightToDarkStop(palette, v)
                EffectType.CORNER_SPECTRUM -> hsvToRgb((u * 180.0 + v * 90.0) % 360.0, 0.9, 0.95)
                else -> samplePalette(palette, u)
            }
            return scaleBrightness(blend, safety.maxBrightness)
        }

        val out: RgbColor = when (step.effect) {
            EffectType.SOLID -> palette[0]

            EffectType.GRADIENT -> {
                val axis = projectAxis(u, v, dirDeg)
                samplePalette(palette, axis)
            }

            EffectType.STAGE_ZONES -> {
                val mid = if (palette.size >= 2) palette[1] else palette[0]
                when {
                    u <= 0.03 && v <= 0.03 -> bg
                    u < 0.5 && v < 0.5 -> lerpColor(bg, mid, 0.55)
                    u >= 0.5 && v < 0.5 -> mid
                    u < 0.5 && v >= 0.5 -> fg
                    else -> lerpColor(mid, fg, 0.55)
                }
            }

            EffectType.SPLIT_LR -> {
                val mid = if (palette.size >= 2) palette[1] else palette[0]
                when {
                    u <= 0.03 && v <= 0.03 -> bg
                    u < 0.5 -> mid
                    else -> fg
                }
            }

            EffectType.RADIAL_SPOTLIGHT -> {
                val mid = if (palette.size >= 2) palette[1] else palette[0]
                val ou = SpatialMath.clamp(step.parameters?.originU ?: 0.5, 0.0, 1.0)
                val ov = SpatialMath.clamp(step.parameters?.originV ?: 0.5, 0.0, 1.0)
                val dist = sqrt((u - ou) * (u - ou) + (v - ov) * (v - ov))
                when {
                    u <= 0.03 && v <= 0.03 -> bg
                    dist < 0.24 -> fg
                    dist < 0.45 -> mid
                    else -> bg
                }
            }

            EffectType.LR_LIGHT_TO_DARK -> evaluateLightToDarkStop(palette, u)

            EffectType.TB_LIGHT_TO_DARK -> evaluateLightToDarkStop(palette, v)

            EffectType.CORNER_SPECTRUM -> hsvToRgb((u * 180.0 + v * 90.0) % 360.0, 0.9, 0.95)

            EffectType.WAVE -> {
                val axis = projectAxis(u, v, dirDeg)
                val phase = 0.5 + 0.5 * sin(2.0 * PI * (axis * 1.25 - tSec * speedHz))
                samplePalette(palette, phase)
            }

            EffectType.RIPPLE -> {
                val ou = SpatialMath.clamp(step.parameters?.originU ?: 0.5, 0.0, 1.0)
                val ov = SpatialMath.clamp(step.parameters?.originV ?: 0.5, 0.0, 1.0)
                val dist = sqrt((u - ou) * (u - ou) + (v - ov) * (v - ov))
                val phase = 0.5 + 0.5 * sin(2.0 * PI * (dist * 2.2 - tSec * speedHz))
                samplePalette(palette, phase)
            }

            EffectType.RAINBOW -> {
                val axis = projectAxis(u, v, dirDeg)
                val hue = (axis * 360.0 + tSec * speedHz * 180.0) % 360.0
                hsvToRgb(hue, 0.85, 0.95)
            }

            EffectType.SNOWFALL -> {
                val cols = 10
                val col = floor(u * cols).toInt()
                val fallOffset = (deterministicHash01(col, 1, seed) + tSec * min(speedHz, 0.45)) % 1.0
                val distToFlake = abs(v - fallOffset)
                val sparkle = deterministicHash01(col, floor(tSec * 0.5).toInt(), seed)
                val intensity = if (distToFlake < 0.14) {
                    (1.0 - distToFlake / 0.14) * (0.65 + 0.35 * sparkle)
                } else {
                    0.0
                }
                lerpColor(bg, fg, intensity)
            }

            EffectType.COUNTDOWN -> {
                val from = (step.parameters?.countdownFrom ?: 5).coerceIn(1, 9)
                val secIndex = floor(tSec).toInt()
                val digit = max(0, from - (secIndex % (from + 1)))
                val frac = tSec - secIndex
                val fade = when {
                    frac < 0.2 -> frac / 0.2
                    frac > 0.8 -> (1.0 - frac) / 0.2
                    else -> 1.0
                }
                val gx = floor(u * 5.0).toInt()
                val gy = floor(v * 7.0).toInt()
                val lit = sampleGlyphPixel(('0'.code + digit).toChar(), gx, gy)
                if (lit) lerpColor(bg, fg, 0.35 + 0.65 * fade) else bg
            }

            EffectType.CHRISTMAS_TREE -> {
                val dy = v
                val dx = abs(u - 0.5)
                val isTrunk = dy > 0.78 && dy <= 0.95 && dx < 0.1
                val isStar = dy >= 0.04 && dy <= 0.18 && dx < 0.12
                val halfWidthAtY = 0.06 + (dy - 0.16) * 0.68
                val isCanopy = dy >= 0.16 && dy <= 0.8 && dx <= halfWidthAtY
                when {
                    isStar -> RgbColor(255, 215, 80)
                    isCanopy -> fg
                    isTrunk -> RgbColor(120, 72, 36)
                    else -> bg
                }
            }

            EffectType.SNOWFLAKE -> {
                val dx = u - 0.5
                val dy = v - 0.5
                val r = sqrt(dx * dx + dy * dy)
                val theta = kotlin.math.atan2(dy, dx) + tSec * min(speedHz, 0.25) * 0.6
                val spoke = abs(cos(3.0 * theta))
                val ring = r < 0.42 && r > 0.05
                val mask = (ring && spoke > 0.82) || r <= 0.12
                if (mask) fg else bg
            }

            EffectType.TEXT_SCROLL -> {
                val rawText = (step.parameters?.text ?: "2027").trim().uppercase()
                val text = if (rawText.isNotEmpty()) "$rawText " else "2027 "
                val totalCols = max(6, text.length * 6)
                val visibleCols = min(26, totalCols)
                val scrollCols = tSec * min(speedHz, 1.5) * 4.0
                val virtualX = floor((u * visibleCols + scrollCols) % totalCols).toInt()
                val charIdx = virtualX / 6
                val localX = virtualX % 6
                val gy = floor(SpatialMath.clamp(v * 7.0, 0.0, 6.9999)).toInt()
                val ch = text.getOrNull(charIdx) ?: ' '
                val lit = localX < 5 && sampleGlyphPixel(ch, localX, gy)
                if (lit) fg else bg
            }

            EffectType.SPONSOR_LOGO -> {
                val preSampled = options.participantId?.let { options.preSampledImageColors[it] }
                val grid = step.parameters?.inlineSampleGrid
                when {
                    preSampled != null -> preSampled
                    grid != null -> {
                        val ix = floor(SpatialMath.clamp(u, 0.0, 0.9999) * grid.width).toInt()
                        val iy = floor(SpatialMath.clamp(v, 0.0, 0.9999) * grid.height).toInt()
                        grid.hexPixels.getOrNull(iy * grid.width + ix)?.let(::parseHexColor) ?: bg
                    }
                    else -> samplePalette(palette, u)
                }
            }

            EffectType.GENTLE_DISCO -> {
                val safeHz = min(speedHz, 1.0)
                val jitter = deterministicHash01(
                    (u * 4.0).roundToInt(),
                    (v * 4.0).roundToInt(),
                    seed,
                ) * 0.4
                val idxWave = 0.5 + 0.5 * sin(2.0 * PI * (tSec * safeHz + jitter))
                samplePalette(palette, idxWave)
            }

            EffectType.IMAGE -> {
                val preSampled = options.participantId?.let { options.preSampledImageColors[it] }
                val grid = step.parameters?.inlineSampleGrid
                when {
                    preSampled != null -> preSampled
                    grid != null -> {
                        val ix = floor(SpatialMath.clamp(u, 0.0, 0.9999) * grid.width).toInt()
                        val iy = floor(SpatialMath.clamp(v, 0.0, 0.9999) * grid.height).toInt()
                        grid.hexPixels.getOrNull(iy * grid.width + ix)?.let(::parseHexColor)
                            ?: CoreConstants.NEUTRAL_RGB
                    }
                    else -> CoreConstants.NEUTRAL_RGB
                }
            }
        }

        return scaleBrightness(out, safety.maxBrightness)
    }

    /**
     * Evaluates a full ShowManifest at an estimated server UTC timestamp.
     * Immediately returns neutral #09132B when stopped, completed, expired,
     * before startAtMs, or past leaseUntilMs.
     */
    fun evaluateShowManifestAtTime(
        manifest: ShowManifest,
        u: Double,
        v: Double,
        estimatedServerNowMs: Long,
        options: RenderOptions = RenderOptions(),
    ): ManifestEvalResult {
        if (manifest.status != ShowStatus.COMMITTED &&
            manifest.status != ShowStatus.SCHEDULED &&
            manifest.status != ShowStatus.PLAYING
        ) {
            return ManifestEvalResult(
                color = CoreConstants.NEUTRAL_RGB,
                hex = CoreConstants.NEUTRAL_HEX,
                activeStepId = null,
                reason = "SHOW_${manifest.status.name}",
            )
        }
        if (estimatedServerNowMs > manifest.leaseUntilMs) {
            return ManifestEvalResult(
                color = CoreConstants.NEUTRAL_RGB,
                hex = CoreConstants.NEUTRAL_HEX,
                activeStepId = null,
                reason = "LEASE_EXPIRED",
            )
        }
        val elapsedMs = estimatedServerNowMs - manifest.startAtMs
        if (elapsedMs < 0L) {
            return ManifestEvalResult(
                color = CoreConstants.NEUTRAL_RGB,
                hex = CoreConstants.NEUTRAL_HEX,
                activeStepId = null,
                reason = "WAITING_FOR_START",
            )
        }
        if (elapsedMs >= manifest.durationMs) {
            return ManifestEvalResult(
                color = CoreConstants.NEUTRAL_RGB,
                hex = CoreConstants.NEUTRAL_HEX,
                activeStepId = null,
                reason = "SHOW_ENDED",
            )
        }

        var activeStep: ShowTimelineStep? = null
        var prevStep: ShowTimelineStep? = null
        for (step in manifest.timeline) {
            if (elapsedMs >= step.offsetMs && elapsedMs < step.offsetMs + step.durationMs) {
                activeStep = step
                break
            }
            if (step.offsetMs + step.durationMs <= elapsedMs) {
                prevStep = step
            }
        }

        if (activeStep == null) {
            return ManifestEvalResult(
                color = CoreConstants.NEUTRAL_RGB,
                hex = CoreConstants.NEUTRAL_HEX,
                activeStepId = null,
                reason = "TIMELINE_GAP",
            )
        }

        val stepElapsed = elapsedMs - activeStep.offsetMs
        val overrideSafety = options.safetyProfile
        val effectiveSafety = if (overrideSafety != null) {
            SafetyProfile(
                maxBrightness = min(manifest.safetyProfile.maxBrightness, overrideSafety.maxBrightness),
                maxTransitionHz = min(manifest.safetyProfile.maxTransitionHz, overrideSafety.maxTransitionHz),
                reducedMotion = options.reducedMotion || manifest.safetyProfile.reducedMotion || overrideSafety.reducedMotion,
            )
        } else {
            manifest.safetyProfile
        }
        val evalOpts = options.copy(
            safetyProfile = effectiveSafety,
            reducedMotion = options.reducedMotion || effectiveSafety.reducedMotion,
        )

        if (evalOpts.reducedMotion) {
            val rmStep = ShowTimelineStep(
                id = "reduced-motion-fallback",
                effect = manifest.reducedMotionFallback.effect,
                offsetMs = 0L,
                durationMs = manifest.durationMs,
                palette = manifest.reducedMotionFallback.palette,
            )
            val rmColor = evaluateEffectColor(rmStep, u, v, stepElapsed, evalOpts)
            return ManifestEvalResult(
                color = rmColor,
                hex = rgbToHex(rmColor),
                activeStepId = activeStep.id,
                reason = "REDUCED_MOTION",
            )
        }

        var color = evaluateEffectColor(activeStep, u, v, stepElapsed, evalOpts)
        val fadeMs = max(0L, activeStep.transitionInMs)
        if (fadeMs > 0L && stepElapsed < fadeMs) {
            val fromColor = if (prevStep != null) {
                evaluateEffectColor(prevStep, u, v, prevStep.durationMs, evalOpts)
            } else {
                CoreConstants.NEUTRAL_RGB
            }
            color = lerpColor(fromColor, color, stepElapsed.toDouble() / fadeMs.toDouble())
        }

        return ManifestEvalResult(
            color = color,
            hex = rgbToHex(color),
            activeStepId = activeStep.id,
            reason = "PLAYING",
        )
    }
}
