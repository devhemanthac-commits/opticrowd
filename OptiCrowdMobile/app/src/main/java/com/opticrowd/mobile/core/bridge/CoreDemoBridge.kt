package com.opticrowd.mobile.core.bridge

import com.opticrowd.mobile.core.contracts.CoreConstants
import com.opticrowd.mobile.core.contracts.EffectParameters
import com.opticrowd.mobile.core.contracts.EffectType
import com.opticrowd.mobile.core.contracts.MarkerDictionary
import com.opticrowd.mobile.core.contracts.ReducedMotionFallback
import com.opticrowd.mobile.core.contracts.ShowManifest
import com.opticrowd.mobile.core.contracts.ShowStatus
import com.opticrowd.mobile.core.contracts.ShowTimelineStep
import com.opticrowd.mobile.core.protocol.ActivePlaybackState
import com.opticrowd.mobile.core.protocol.ProtocolLimits
import com.opticrowd.mobile.core.renderer.PresetRenderer
import com.opticrowd.mobile.core.spatial.MarkerPoolAllocator
import java.util.UUID

data class DemoPhoneSlot(
    val id: String,
    val label: String,
    val u: Double,
    val v: Double,
)

data class SelectableDemoEffect(
    val effect: EffectType,
    val label: String,
)

/**
 * Clean bridge between UI and headless OptiCrowd Core engine.
 * Zero duplicated math — every color, safety clamp, and marker lease flows through Core.
 */
object CoreDemoBridge {

    /** Random event-scoped UUID — NEVER IMEI, MAC, or permanent hardware fingerprint. */
    fun generateEventScopedParticipantId(): String = "p_${UUID.randomUUID()}"

    /** Realistic 4-phone 2x2 observer coordinates from Core fixtures. */
    val DEMO_PHONE_SLOTS: List<DemoPhoneSlot> = listOf(
        DemoPhoneSlot(id = "p_uuid_01a9f2", label = "P1 · TL", u = 0.285, v = 0.34),
        DemoPhoneSlot(id = "p_uuid_02b8e4", label = "P2 · TR", u = 0.71, v = 0.348),
        DemoPhoneSlot(id = "p_uuid_03c7d6", label = "P3 · BL", u = 0.292, v = 0.725),
        DemoPhoneSlot(id = "p_uuid_04d6c8", label = "P4 · BR", u = 0.704, v = 0.718),
    )

    val SELECTABLE_DEMO_EFFECTS: List<SelectableDemoEffect> = listOf(
        SelectableDemoEffect(EffectType.WAVE, "Sunset Wave"),
        SelectableDemoEffect(EffectType.RIPPLE, "Stage Ripple"),
        SelectableDemoEffect(EffectType.SNOWFALL, "Snowfall"),
        SelectableDemoEffect(EffectType.RAINBOW, "Rainbow"),
        SelectableDemoEffect(EffectType.GENTLE_DISCO, "Gentle Disco"),
        SelectableDemoEffect(EffectType.SNOWFLAKE, "Snowflake"),
        SelectableDemoEffect(EffectType.CHRISTMAS_TREE, "Tree Mask"),
        SelectableDemoEffect(EffectType.COUNTDOWN, "Countdown"),
        SelectableDemoEffect(EffectType.TEXT_SCROLL, "2027 Scroll"),
        SelectableDemoEffect(EffectType.GRADIENT, "Gradient"),
    )

    private val demoPool = MarkerPoolAllocator(
        dict = MarkerDictionary.DICT_4X4_50,
        reservedAnchorIds = setOf(0, 1, 2, 3),
    )

    fun leaseDemoMarkerId(eventId: String, participantId: String = "local-attendee"): Int {
        val lease = demoPool.allocate(eventId, "ZONE_A", participantId, 1, System.currentTimeMillis())
        return lease?.markerId ?: 10
    }

    /** One immutable, local demo snapshot for rendering. Never extends the guard's lease. */
    fun forDemoPlayback(
        manifest: ShowManifest,
        state: ActivePlaybackState,
        lowPower: Boolean,
    ): ShowManifest? {
        val expiry = state.leaseUntilMs ?: return null
        if (state.localExited || state.stopped || state.authorityEpoch != manifest.authorityEpoch ||
            state.committedShowVersion != manifest.showVersion || state.preparedMapVersion != manifest.mapVersion ||
            state.startAtMs != manifest.startAtMs || manifest.status != ShowStatus.COMMITTED
        ) return null
        val safety = manifest.safetyProfile
        return manifest.copy(
            leaseUntilMs = expiry,
            safetyProfile = if (lowPower) safety.copy(maxBrightness = minOf(0.55, safety.maxBrightness)) else safety,
        )
    }

    /** Builds a valid, safety-clamped Sunset Coral & Amber ShowManifest for demo playback. */
    fun buildDemoShowManifest(
        eventId: String,
        effect: EffectType,
        showVersion: Int,
        authorityEpoch: Int,
        startAtMs: Long,
    ): ShowManifest {
        val durationMs = 60_000L
        return ShowManifest(
            schemaVersion = CoreConstants.SCHEMA_VERSION,
            eventId = eventId,
            showVersion = showVersion,
            mapVersion = 1,
            title = "OptiCrowd Live · ${effect.name}",
            status = ShowStatus.COMMITTED,
            authorityEpoch = authorityEpoch,
            startAtMs = startAtMs,
            durationMs = durationMs,
            leaseUntilMs = startAtMs + ProtocolLimits.MAX_LEASE_DURATION_MS,
            timeline = listOf(
                ShowTimelineStep(
                    id = "demo_${effect.name.lowercase()}",
                    effect = effect,
                    offsetMs = 0L,
                    durationMs = durationMs,
                    transitionInMs = 600L,
                    palette = listOf("#1A1014", "#D93B25", "#FF6B52", "#FBBF49"),
                    parameters = EffectParameters(
                        speedHz = 0.45,
                        directionDeg = 0.0,
                        originU = 0.5,
                        originV = 0.5,
                        seed = 2027,
                        text = "2027",
                        countdownFrom = 5,
                    ),
                )
            ),
            safetyProfile = PresetRenderer.DEFAULT_SAFETY_PROFILE.copy(
                maxBrightness = 0.92,
                maxTransitionHz = 2.0,
            ),
            reducedMotionFallback = ReducedMotionFallback(
                effect = EffectType.SOLID,
                palette = listOf("#D93B25", "#D93B25"),
            ),
            requiresHumanApproval = false,
        )
    }
}
