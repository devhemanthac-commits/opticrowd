package com.opticrowd.mobile.core.renderer

import com.opticrowd.mobile.core.contracts.EffectParameters
import com.opticrowd.mobile.core.contracts.EffectType
import com.opticrowd.mobile.core.contracts.InlineSampleGrid
import com.opticrowd.mobile.core.contracts.SafetyProfile
import com.opticrowd.mobile.core.contracts.ShowTimelineStep
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test

class GoldenRenderTest {

    @Test
    fun testAll208GoldenVectorsMatch() {
        val stream = javaClass.classLoader?.getResourceAsStream("golden-render-vectors.json")
            ?: throw IllegalStateException("golden-render-vectors.json not found")
        val root = JSONObject(stream.bufferedReader().use { it.readText() })

        val safetyObj = root.getJSONObject("safetyProfile")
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

        val vectors = root.getJSONArray("vectors")
        assertEquals("Should have 208 test vectors", 208, vectors.length())

        for (i in 0 until vectors.length()) {
            val obj = vectors.getJSONObject(i)
            val effect = EffectType.valueOf(obj.getString("effect"))
            val u = obj.getDouble("u")
            val v = obj.getDouble("v")
            val elapsedMs = obj.getLong("elapsedMs")
            val seed = obj.getInt("seed")
            val expectedRgb = obj.getJSONObject("expectedRgb")
            val expectedHex = obj.getString("expectedHex")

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
                rawV = v,
                elapsedMs = elapsedMs,
                options = RenderOptions(safetyProfile = safetyProfile),
            )

            assertEquals("Red mismatch at index $i ($effect)", expectedRgb.getInt("r"), actual.r)
            assertEquals("Green mismatch at index $i ($effect)", expectedRgb.getInt("g"), actual.g)
            assertEquals("Blue mismatch at index $i ($effect)", expectedRgb.getInt("b"), actual.b)
            assertEquals("Hex mismatch at index $i ($effect)", expectedHex, PresetRenderer.rgbToHex(actual))
        }
    }
}
