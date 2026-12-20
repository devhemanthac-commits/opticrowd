package com.opticrowd.mobile.core.protocol

import com.opticrowd.mobile.core.contracts.CompactControlMessage
import com.opticrowd.mobile.core.contracts.ControlAction
import com.opticrowd.mobile.core.contracts.ControlDecision
import com.opticrowd.mobile.core.spatial.SpatialMath
import org.json.JSONObject
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.random.Random

data class ActivePlaybackState(
    val authorityEpoch: Int = 0,
    val preparedShowVersion: Int? = null,
    val preparedMapVersion: Int? = null,
    val committedShowVersion: Int? = null,
    val startAtMs: Long? = null,
    val leaseUntilMs: Long? = null,
    val stopped: Boolean = true,
    val localExited: Boolean = false,
)

/**
 * Monotonic authority epoch guard, STOP priority enforcement, bounded 30s lease,
 * compact JSON wire codec, and mass-crowd reconnect resilience helpers.
 */
class PlaybackAuthorityGuard {
    private var state = ActivePlaybackState()

    fun getState(): ActivePlaybackState = state

    /** Instant local "Exit Show" ALWAYS overrides every network command immediately. */
    fun triggerLocalExit() {
        state = state.copy(
            stopped = true,
            localExited = true,
            committedShowVersion = null,
            startAtMs = null,
            leaseUntilMs = null,
        )
    }

    fun clearLocalExitForRejoin() {
        state = state.copy(localExited = false)
    }

    fun applyCommand(msg: CompactControlMessage, estimatedServerNowMs: Long): ControlDecision {
        if (state.localExited) {
            return ControlDecision(false, ControlAction.IGNORED, "LOCAL_EXIT_ACTIVE")
        }

        // STOP with epoch >= current ALWAYS wins immediately
        if (msg is CompactControlMessage.Stop) {
            if (msg.e < state.authorityEpoch) {
                return ControlDecision(false, ControlAction.IGNORED, "STALE_STOP_EPOCH")
            }
            state = ActivePlaybackState(
                authorityEpoch = msg.e,
                stopped = true,
                localExited = false,
            )
            return ControlDecision(true, ControlAction.STOPPED, "AUTHORITATIVE_STOP")
        }

        // Reject any non-STOP command from a stale/superseded epoch
        if (msg.e < state.authorityEpoch) {
            return ControlDecision(false, ControlAction.IGNORED, "STALE_AUTHORITY_EPOCH")
        }

        return when (msg) {
            is CompactControlMessage.Prepare -> {
                when {
                    msg.l <= estimatedServerNowMs ->
                        ControlDecision(false, ControlAction.EXPIRED, "PREPARE_LEASE_ALREADY_EXPIRED")
                    msg.e == state.authorityEpoch && state.stopped && state.authorityEpoch > 0 ->
                        ControlDecision(false, ControlAction.IGNORED, "PREPARE_REJECTED_AFTER_STOP_SAME_EPOCH")
                    msg.e == state.authorityEpoch && !state.stopped && state.committedShowVersion != null ->
                        ControlDecision(false, ControlAction.IGNORED, "DUPLICATE_PREPARE_ACTIVE_COMMIT")
                    msg.e == state.authorityEpoch && !state.stopped && state.preparedShowVersion == msg.s && state.preparedMapVersion == msg.m ->
                        ControlDecision(false, ControlAction.IGNORED, "DUPLICATE_PREPARE_IGNORED")
                    else -> {
                        val boundedLease = min(msg.l, estimatedServerNowMs + ProtocolLimits.MAX_LEASE_DURATION_MS)
                        state = ActivePlaybackState(
                            authorityEpoch = msg.e,
                            preparedShowVersion = msg.s,
                            preparedMapVersion = msg.m,
                            committedShowVersion = null,
                            startAtMs = null,
                            leaseUntilMs = boundedLease,
                            stopped = false,
                            localExited = false,
                        )
                        ControlDecision(true, ControlAction.PREPARED, "MANIFEST_STAGED")
                    }
                }
            }

            is CompactControlMessage.Commit -> {
                val prepareExpiry = state.leaseUntilMs
                when {
                    state.stopped && msg.e == state.authorityEpoch ->
                        ControlDecision(false, ControlAction.IGNORED, "COMMIT_REJECTED_AFTER_STOP_SAME_EPOCH")
                    msg.e != state.authorityEpoch ->
                        ControlDecision(false, ControlAction.IGNORED, "COMMIT_EPOCH_NOT_PREPARED")
                    state.preparedShowVersion != msg.s || state.preparedMapVersion == null ->
                        ControlDecision(false, ControlAction.IGNORED, "SHOW_VERSION_NOT_PREPARED")
                    prepareExpiry == null || estimatedServerNowMs > prepareExpiry ->
                        ControlDecision(false, ControlAction.EXPIRED, "PREPARE_WINDOW_EXPIRED")
                    msg.l <= estimatedServerNowMs ->
                        ControlDecision(false, ControlAction.EXPIRED, "COMMIT_LEASE_ALREADY_EXPIRED")
                    !state.stopped && state.committedShowVersion == msg.s && state.startAtMs == msg.ts ->
                        ControlDecision(false, ControlAction.IGNORED, "DUPLICATE_COMMIT_IGNORED")
                    else -> {
                        val boundedLease = min(msg.l, estimatedServerNowMs + ProtocolLimits.MAX_LEASE_DURATION_MS)
                        state = state.copy(
                            authorityEpoch = msg.e,
                            committedShowVersion = msg.s,
                            startAtMs = msg.ts,
                            leaseUntilMs = boundedLease,
                            stopped = false,
                        )
                        val lateMs = max(0L, estimatedServerNowMs - msg.ts)
                        val reason = if (lateMs > 0L) "LATE_JOIN_FAST_FORWARD:${lateMs}ms" else "SCHEDULED_START"
                        ControlDecision(true, ControlAction.COMMITTED, reason)
                    }
                }
            }

            is CompactControlMessage.Renew -> {
                val currentExpiry = state.leaseUntilMs
                when {
                    state.stopped || state.committedShowVersion != msg.s || msg.e != state.authorityEpoch ->
                        ControlDecision(false, ControlAction.IGNORED, "RENEW_MISMATCH")
                    currentExpiry == null || estimatedServerNowMs > currentExpiry ->
                        ControlDecision(false, ControlAction.EXPIRED, "LEASE_ALREADY_EXPIRED")
                    msg.l <= estimatedServerNowMs ->
                        ControlDecision(false, ControlAction.EXPIRED, "RENEW_EXPIRED")
                    else -> {
                        val boundedLease = min(msg.l, estimatedServerNowMs + ProtocolLimits.MAX_LEASE_DURATION_MS)
                        state = state.copy(leaseUntilMs = boundedLease)
                        ControlDecision(true, ControlAction.RENEWED, "LEASE_EXTENDED")
                    }
                }
            }

            is CompactControlMessage.ReadyAck ->
                ControlDecision(false, ControlAction.IGNORED, "UNSUPPORTED_COMMAND")

            is CompactControlMessage.Stop ->
                ControlDecision(true, ControlAction.STOPPED, "AUTHORITATIVE_STOP")
        }
    }

    /** Returns true ONLY while committed, not stopped/exited, and inside bounded lease. */
    fun isLeaseActive(estimatedServerNowMs: Long): Boolean {
        if (state.stopped || state.localExited) return false
        val lease = state.leaseUntilMs ?: return false
        if (state.committedShowVersion == null) return false
        return estimatedServerNowMs <= lease
    }

    companion object {
        fun encodeCompactCommand(msg: CompactControlMessage): String {
            val obj = JSONObject()
                .put("t", msg.t)
                .put("v", msg.v)
                .put("e", msg.e)
            when (msg) {
                is CompactControlMessage.Prepare ->
                    obj.put("s", msg.s).put("m", msg.m).put("u", msg.u).put("h", msg.h).put("l", msg.l)
                is CompactControlMessage.ReadyAck -> {
                    obj.put("s", msg.s).put("m", msg.m).put("p", msg.p).put("um", msg.um).put("ok", msg.ok)
                    if (msg.r != null) obj.put("r", msg.r)
                }
                is CompactControlMessage.Commit ->
                    obj.put("s", msg.s).put("ts", msg.ts).put("l", msg.l)
                is CompactControlMessage.Stop ->
                    obj.put("x", msg.x)
                is CompactControlMessage.Renew ->
                    obj.put("s", msg.s).put("l", msg.l)
            }
            return obj.toString()
        }

        fun decodeCompactCommand(raw: String): CompactControlMessage? = try {
            val obj = JSONObject(raw)
            if (obj.optInt("v", -1) != 1 || !obj.has("e")) null
            else {
                val e = obj.getInt("e")
                when (obj.optString("t")) {
                    "PREPARE" -> CompactControlMessage.Prepare(
                        e = e,
                        s = obj.getInt("s"),
                        m = obj.getInt("m"),
                        u = obj.getString("u"),
                        h = obj.getString("h"),
                        l = obj.getLong("l"),
                    )
                    "READY_ACK" -> CompactControlMessage.ReadyAck(
                        e = e,
                        s = obj.getInt("s"),
                        m = obj.getInt("m"),
                        p = obj.getString("p"),
                        um = obj.getDouble("um"),
                        ok = obj.getInt("ok"),
                        r = if (obj.has("r") && !obj.isNull("r")) obj.getString("r") else null,
                    )
                    "COMMIT" -> CompactControlMessage.Commit(
                        e = e,
                        s = obj.getInt("s"),
                        ts = obj.getLong("ts"),
                        l = obj.getLong("l"),
                    )
                    "STOP" -> if (obj.optInt("x", 0) == 1) CompactControlMessage.Stop(e = e) else null
                    "RENEW" -> CompactControlMessage.Renew(
                        e = e,
                        s = obj.getInt("s"),
                        l = obj.getLong("l"),
                    )
                    else -> null
                }
            }
        } catch (_: Exception) {
            null
        }

        /** Full-jitter exponential backoff: random(0, min(15_000, 250 * 2^attempt)). */
        fun computeFullJitterBackoffMs(
            attempt: Int,
            baseMs: Long = 250L,
            maxCapMs: Long = 15_000L,
            rngSample: () -> Double = { Random.nextDouble() },
        ): Long {
            val safeAttempt = max(0, attempt)
            val ceiling = min(maxCapMs.toDouble(), baseMs.toDouble() * 2.0.pow(safeAttempt))
            return floor(SpatialMath.clamp(rngSample(), 0.0, 1.0) * ceiling).toLong()
        }

        /** Proactive WS rotation before AWS API Gateway's 2-hour hard disconnect (105 min). */
        fun shouldProactivelyRotateWebSocket(connectedAtMs: Long, nowMs: Long): Boolean =
            (nowMs - connectedAtMs) >= ProtocolLimits.WS_PROACTIVE_RECONNECT_MS

        /** Lightweight keepalive ping before AWS API Gateway's 10-min idle timeout (4 min). */
        fun shouldSendIdleHeartbeat(lastTrafficAtMs: Long, nowMs: Long): Boolean =
            (nowMs - lastTrafficAtMs) >= ProtocolLimits.WS_IDLE_HEARTBEAT_MS
    }
}
