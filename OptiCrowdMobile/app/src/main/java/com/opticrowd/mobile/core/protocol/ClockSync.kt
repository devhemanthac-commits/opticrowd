package com.opticrowd.mobile.core.protocol

import android.os.SystemClock
import com.opticrowd.mobile.core.contracts.ClockSyncEstimate
import com.opticrowd.mobile.core.contracts.NtpSample
import com.opticrowd.mobile.core.spatial.SpatialMath
import kotlin.math.max

object ProtocolLimits {
    const val MIN_SYNC_SAMPLES = 3
    const val TARGET_SYNC_SAMPLES = 6
    const val MAX_ACCEPTABLE_RTT_MS = 120.0
    const val MAX_ALLOWED_UNCERTAINTY_MS = 60.0
    const val MAX_LEASE_DURATION_MS = 30_000L
    const val WS_PROACTIVE_RECONNECT_MS = 105L * 60L * 1000L // ahead of AWS API GW 2h hard close
    const val WS_IDLE_HEARTBEAT_MS = 4L * 60L * 1000L // ahead of AWS API GW 10m idle timeout
    const val DEFAULT_LEAD_TIME_SMALL_MS = 2_000L
    const val DEFAULT_LEAD_TIME_MASS_MS = 5_000L
    const val DEFAULT_FANOUT_BATCH_SIZE = 50
}

/**
 * Monotonic NTP-style clock sync (NEVER uses System.currentTimeMillis()).
 * Anchors to SystemClock.elapsedRealtimeNanos() / 1_000_000.0 on Android.
 */
object ClockSync {

    fun monotonicNowMs(): Double = SystemClock.elapsedRealtimeNanos() / 1_000_000.0

    fun buildNtpSample(
        t1MonotonicMs: Double,
        t2ServerRecvMs: Double,
        t3ServerSendMs: Double,
        t4MonotonicMs: Double,
    ): NtpSample {
        val rttMs = (t4MonotonicMs - t1MonotonicMs) - (t3ServerSendMs - t2ServerRecvMs)
        val clockOffsetMs = ((t2ServerRecvMs - t1MonotonicMs) + (t3ServerSendMs - t4MonotonicMs)) / 2.0
        return NtpSample(
            t1MonotonicMs = t1MonotonicMs,
            t2ServerRecvMs = t2ServerRecvMs,
            t3ServerSendMs = t3ServerSendMs,
            t4MonotonicMs = t4MonotonicMs,
            rttMs = rttMs,
            clockOffsetMs = clockOffsetMs,
            uncertaintyMs = max(0.0, rttMs / 2.0),
        )
    }

    /**
     * Filters negative RTTs, RTT > 120 ms, and asymmetric spikes > max(1.75 * medianRtt, medianRtt + 15 ms).
     * Exposes uncertaintyMs = bestRtt / 2 for inclusion in READY_ACK.
     */
    fun computeClockSyncEstimate(
        samples: List<NtpSample>,
        maxAcceptableRttMs: Double = ProtocolLimits.MAX_ACCEPTABLE_RTT_MS,
        minSamples: Int = ProtocolLimits.MIN_SYNC_SAMPLES,
    ): ClockSyncEstimate {
        if (samples.isEmpty()) {
            return ClockSyncEstimate(
                valid = false,
                clockOffsetMs = 0.0,
                bestRttMs = Double.POSITIVE_INFINITY,
                uncertaintyMs = Double.POSITIVE_INFINITY,
                acceptedSamples = 0,
                rejectedSamples = 0,
                syncedAtMonotonicMs = 0.0,
                reason = "NO_SAMPLES",
            )
        }

        val bounded = samples.filter {
            it.rttMs.isFinite() &&
                it.clockOffsetMs.isFinite() &&
                it.rttMs >= 0.0 &&
                it.rttMs <= maxAcceptableRttMs
        }

        if (bounded.size < minSamples) {
            return ClockSyncEstimate(
                valid = false,
                clockOffsetMs = 0.0,
                bestRttMs = bounded.minOfOrNull { it.rttMs } ?: Double.POSITIVE_INFINITY,
                uncertaintyMs = Double.POSITIVE_INFINITY,
                acceptedSamples = bounded.size,
                rejectedSamples = samples.size - bounded.size,
                syncedAtMonotonicMs = samples.maxOf { it.t4MonotonicMs },
                reason = "INSUFFICIENT_LOW_RTT_SAMPLES:${bounded.size}<$minSamples",
            )
        }

        val sorted = bounded.sortedBy { it.rttMs }
        val medRtt = SpatialMath.median(sorted.map { it.rttMs })
        val spikeCutoff = max(medRtt * 1.75, medRtt + 15.0)
        val clean = sorted.filter { it.rttMs <= spikeCutoff }
        val best = clean.first()
        val uncertaintyMs = best.rttMs / 2.0
        val valid = uncertaintyMs <= ProtocolLimits.MAX_ALLOWED_UNCERTAINTY_MS

        return ClockSyncEstimate(
            valid = valid,
            clockOffsetMs = best.clockOffsetMs,
            bestRttMs = best.rttMs,
            uncertaintyMs = uncertaintyMs,
            acceptedSamples = clean.size,
            rejectedSamples = samples.size - clean.size,
            syncedAtMonotonicMs = best.t4MonotonicMs,
            reason = if (!valid) "UNCERTAINTY_TOO_HIGH" else null,
        )
    }

    fun estimateServerTimeMs(sync: ClockSyncEstimate, currentMonotonicMs: Double): Long =
        (currentMonotonicMs + sync.clockOffsetMs).toLong()
}
