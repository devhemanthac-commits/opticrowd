package com.opticrowd.mobile.core.spatial

import com.opticrowd.mobile.core.contracts.MarkerDictionary
import com.opticrowd.mobile.core.contracts.MarkerLease
import com.opticrowd.mobile.core.contracts.MarkerLeaseStatus
import com.opticrowd.mobile.core.renderer.PresetRenderer

/**
 * Collision-free ephemeral 4x4 ArUco marker pool allocator.
 * Reserves IDs 0..3 for fixed stage anchors; leases 4..49 for DICT_4X4_50 attendees.
 */
class MarkerPoolAllocator(
    private val dict: MarkerDictionary = MarkerDictionary.DICT_4X4_50,
    reservedAnchorIds: Set<Int> = setOf(0, 1, 2, 3),
    private val leaseDurationMs: Long = 10L * 60L * 1000L,
) {
    private val reserved = reservedAnchorIds.toSet()
    private val leases = mutableMapOf<String, MarkerLease>()
    private val byParticipant = mutableMapOf<String, MarkerLease>()

    private fun slotKey(eventId: String, zoneId: String, markerId: Int) = "$eventId#$zoneId#$markerId"
    private fun participantKey(eventId: String, participantId: String) = "$eventId#$participantId"

    @Synchronized
    fun allocate(
        eventId: String,
        zoneId: String,
        participantId: String,
        registrationEpoch: Int,
        nowMs: Long,
    ): MarkerLease? {
        expireStale(nowMs)
        val pKey = participantKey(eventId, participantId)
        val existing = byParticipant[pKey]
        if (existing != null && existing.status == MarkerLeaseStatus.ACTIVE && existing.expiresAtMs > nowMs) {
            return existing
        }

        for (id in 0 until dict.capacity) {
            if (id in reserved) continue
            val key = slotKey(eventId, zoneId, id)
            val current = leases[key]
            if (current == null || current.status != MarkerLeaseStatus.ACTIVE || current.expiresAtMs <= nowMs) {
                val lease = MarkerLease(
                    eventId = eventId,
                    zoneId = zoneId,
                    registrationEpoch = registrationEpoch,
                    markerId = id,
                    participantId = participantId,
                    status = MarkerLeaseStatus.ACTIVE,
                    leasedAtMs = nowMs,
                    expiresAtMs = nowMs + leaseDurationMs,
                )
                leases[key] = lease
                byParticipant[pKey] = lease
                return lease
            }
        }
        return null
    }

    @Synchronized
    fun releaseAfterMapped(eventId: String, participantId: String): MarkerLease? {
        val pKey = participantKey(eventId, participantId)
        val existing = byParticipant[pKey] ?: return null
        val released = existing.copy(status = MarkerLeaseStatus.MAPPED_RELEASED)
        leases[slotKey(eventId, existing.zoneId, existing.markerId)] = released
        byParticipant[pKey] = released
        return released
    }

    private fun expireStale(nowMs: Long) {
        for ((k, v) in leases.entries.toList()) {
            if (v.status == MarkerLeaseStatus.ACTIVE && v.expiresAtMs <= nowMs) {
                leases[k] = v.copy(status = MarkerLeaseStatus.EXPIRED)
            }
        }
    }

    companion object {
        /** Official OpenCV 5.1 DICT_4X4_50 canonical 4x4 inner bit matrix (1 = BLACK, 0 = WHITE). */
        fun buildMarker4x4Grid(markerId: Int): List<List<Int>> {
            val safeId = markerId.coerceIn(0, ArucoDict4x4_50.BITS.lastIndex)
            return ArucoDict4x4_50.getGrid(safeId)
        }
    }
}
