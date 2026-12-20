package com.opticrowd.mobile

import com.opticrowd.mobile.core.contracts.CoreConstants
import com.opticrowd.mobile.core.contracts.EffectParameters
import com.opticrowd.mobile.core.contracts.EffectType
import com.opticrowd.mobile.core.contracts.InlineSampleGrid
import com.opticrowd.mobile.core.contracts.ReducedMotionFallback
import com.opticrowd.mobile.core.contracts.SafetyProfile
import com.opticrowd.mobile.core.contracts.ShowManifest
import com.opticrowd.mobile.core.contracts.ShowStatus
import com.opticrowd.mobile.core.contracts.ShowTimelineStep
import com.opticrowd.mobile.core.renderer.PresetRenderer
import com.opticrowd.mobile.core.renderer.RenderOptions
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PresetRendererGoldenTest {

    @Test
    fun all208GoldenVectorsMatchIdentically() {
        val stream = javaClass.classLoader?.getResourceAsStream("golden-render-vectors.json")
        assertNotNull("golden-render-vectors.json must exist in test/resources", stream)
        val json = JSONObject(stream!!.bufferedReader().use { it.readText() })

        val safetyObj = json.getJSONObject("safetyProfile")
        val safetyProfile = SafetyProfile(
            maxBrightness = safetyObj.getDouble("maxBrightness"),
            maxTransitionHz = safetyObj.getDouble("maxTransitionHz"),
            reducedMotion = safetyObj.getBoolean("reducedMotion"),
        )

        val inline2x2 = InlineSampleGrid(
            width = 2,
            height = 2,
            hexPixels = listOf("#FF3B30", "#34C759", "#007AFF", "#FFD60A"),
        )

        val vectors = json.getJSONArray("vectors")
        assertEquals(208, vectors.length())

        for (i in 0 until vectors.length()) {
            val v = vectors.getJSONObject(i)
            val effect = EffectType.valueOf(v.getString("effect"))
            val u = v.getDouble("u")
            val vCoord = v.getDouble("v")
            val elapsedMs = v.getLong("elapsedMs")
            val seed = v.getInt("seed")
            val expectedObj = v.getJSONObject("expectedRgb")
            val expR = expectedObj.getInt("r")
            val expG = expectedObj.getInt("g")
            val expB = expectedObj.getInt("b")
            val expectedHex = v.getString("expectedHex")

            val step = ShowTimelineStep(
                id = "golden_${effect.name.lowercase()}",
                effect = effect,
                offsetMs = 0L,
                durationMs = 10_000L,
                palette = listOf("#09132B", "#4540C7", "#F4F6FB"),
                parameters = EffectParameters(
                    speedHz = 0.5,
                    directionDeg = 0.0,
                    originU = 0.5,
                    originV = 0.5,
                    seed = seed,
                    text = "2027",
                    countdownFrom = 5,
                    inlineSampleGrid = inline2x2,
                    sponsoredLabel = if (effect == EffectType.SPONSOR_LOGO) "Demo Sponsor" else null,
                ),
            )

            val actual = PresetRenderer.evaluateEffectColor(
                step = step,
                rawU = u,
                rawV = vCoord,
                elapsedMs = elapsedMs,
                options = RenderOptions(safetyProfile = safetyProfile),
            )

            assertEquals("Vector #$i ($effect t=$elapsedMs u=$u v=$vCoord) R mismatch", expR, actual.r)
            assertEquals("Vector #$i ($effect t=$elapsedMs u=$u v=$vCoord) G mismatch", expG, actual.g)
            assertEquals("Vector #$i ($effect t=$elapsedMs u=$u v=$vCoord) B mismatch", expB, actual.b)
            assertEquals("Vector #$i hex mismatch", expectedHex, PresetRenderer.rgbToHex(actual))
        }
    }

    @Test
    fun manifestSafetyCutoffsReturnNeutralStandby() {
        val manifest = ShowManifest(
            eventId = "evt-test",
            showVersion = 1,
            mapVersion = 1,
            title = "Safety Test",
            status = ShowStatus.COMMITTED,
            authorityEpoch = 1,
            startAtMs = 10_000L,
            durationMs = 20_000L,
            leaseUntilMs = 25_000L,
            timeline = listOf(
                ShowTimelineStep(
                    id = "s1",
                    effect = EffectType.SOLID,
                    offsetMs = 0L,
                    durationMs = 20_000L,
                    palette = listOf("#FF0000"),
                )
            ),
            reducedMotionFallback = ReducedMotionFallback(EffectType.SOLID, listOf("#D93B25")),
        )

        // Before startAtMs -> neutral
        assertEquals(
            CoreConstants.NEUTRAL_HEX,
            PresetRenderer.evaluateShowManifestAtTime(manifest, 0.5, 0.5, 9_999L).hex,
        )
        // Past leaseUntilMs -> neutral
        assertEquals(
            CoreConstants.NEUTRAL_HEX,
            PresetRenderer.evaluateShowManifestAtTime(manifest, 0.5, 0.5, 25_001L).hex,
        )
        // Stopped -> neutral
        assertEquals(
            CoreConstants.NEUTRAL_HEX,
            PresetRenderer.evaluateShowManifestAtTime(manifest.copy(status = ShowStatus.STOPPED), 0.5, 0.5, 12_000L).hex,
        )
        // Active within lease -> non-neutral
        val active = PresetRenderer.evaluateShowManifestAtTime(manifest, 0.5, 0.5, 12_000L)
        assertEquals("PLAYING", active.reason)
        assertTrue(active.color.r > 200)
    }

    @Test
    fun reducedMotionForcesCalmFallback() {
        val manifest = ShowManifest(
            eventId = "evt-test",
            showVersion = 1,
            mapVersion = 1,
            title = "RM Test",
            status = ShowStatus.COMMITTED,
            authorityEpoch = 1,
            startAtMs = 0L,
            durationMs = 10_000L,
            leaseUntilMs = 10_000L,
            timeline = listOf(
                ShowTimelineStep(
                    id = "s1",
                    effect = EffectType.RAINBOW,
                    offsetMs = 0L,
                    durationMs = 10_000L,
                    palette = listOf("#00FF00", "#0000FF"),
                    parameters = EffectParameters(speedHz = 10.0), // clamped by renderer
                )
            ),
            safetyProfile = SafetyProfile(maxBrightness = 1.0, maxTransitionHz = 2.0, reducedMotion = false),
            reducedMotionFallback = ReducedMotionFallback(EffectType.SOLID, listOf("#D93B25", "#D93B25")),
        )

        val t0 = PresetRenderer.evaluateShowManifestAtTime(manifest, 0.2, 0.3, 1_000L, RenderOptions(reducedMotion = true))
        val t1 = PresetRenderer.evaluateShowManifestAtTime(manifest, 0.8, 0.7, 5_000L, RenderOptions(reducedMotion = true))
        assertEquals("REDUCED_MOTION", t0.reason)
        assertEquals("#D93B25", t0.hex)
        assertEquals(t0.hex, t1.hex)
    }

    @Test
    fun positionMappedConstantStylesHoldColorWhenStillAndChangeWhenPositionMoves() {
        val safety = SafetyProfile(maxBrightness = 1.0, maxTransitionHz = 2.0, reducedMotion = false)
        val zones = ShowTimelineStep(
            id = "zones",
            effect = EffectType.STAGE_ZONES,
            offsetMs = 0L,
            durationMs = 60_000L,
            palette = listOf("#0E2447", "#3B82F6", "#FF6848"),
        )
        val originT0 = PresetRenderer.rgbToHex(PresetRenderer.evaluateEffectColor(zones, 0.0, 0.0, 1_000L, RenderOptions(safety)))
        val originT1 = PresetRenderer.rgbToHex(PresetRenderer.evaluateEffectColor(zones, 0.0, 0.0, 9_000L, RenderOptions(safety)))
        assertEquals("#0E2447", originT0)
        assertEquals(originT0, originT1)

        val trColor = PresetRenderer.rgbToHex(PresetRenderer.evaluateEffectColor(zones, 0.75, 0.25, 1_000L, RenderOptions(safety)))
        val blColor = PresetRenderer.rgbToHex(PresetRenderer.evaluateEffectColor(zones, 0.25, 0.75, 1_000L, RenderOptions(safety)))
        assertEquals("#3B82F6", trColor)
        assertEquals("#FF6848", blColor)

        val split = zones.copy(id = "split", effect = EffectType.SPLIT_LR)
        assertEquals("#3B82F6", PresetRenderer.rgbToHex(PresetRenderer.evaluateEffectColor(split, 0.25, 0.5, 2_000L, RenderOptions(safety))))
        assertEquals("#FF6848", PresetRenderer.rgbToHex(PresetRenderer.evaluateEffectColor(split, 0.75, 0.5, 2_000L, RenderOptions(safety))))

        val lrLightDark = zones.copy(id = "lr_ld", effect = EffectType.LR_LIGHT_TO_DARK)
        val left = PresetRenderer.evaluateEffectColor(lrLightDark, 0.05, 0.5, 1_000L, RenderOptions(safety))
        val right = PresetRenderer.evaluateEffectColor(lrLightDark, 0.95, 0.5, 1_000L, RenderOptions(safety))
        val lumLeft = 0.299 * left.r + 0.587 * left.g + 0.114 * left.b
        val lumRight = 0.299 * right.r + 0.587 * right.g + 0.114 * right.b
        assertTrue("Leftmost should be clearly brighter than rightmost ($lumLeft vs $lumRight)", lumLeft > lumRight + 80.0)

        val corner = zones.copy(id = "corner", effect = EffectType.CORNER_SPECTRUM)
        val cA = PresetRenderer.rgbToHex(PresetRenderer.evaluateEffectColor(corner, 0.1, 0.1, 1_000L, RenderOptions(safety)))
        val cB = PresetRenderer.rgbToHex(PresetRenderer.evaluateEffectColor(corner, 0.9, 0.9, 1_000L, RenderOptions(safety)))
        assertTrue(cA != cB)
    }
}
