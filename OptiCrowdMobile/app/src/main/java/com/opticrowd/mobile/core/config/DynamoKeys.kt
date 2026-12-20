package com.opticrowd.mobile.core.config

object DynamoKeys {
    fun event(eventId: String): Pair<String, String> =
        Pair("EVENT#$eventId", "META")

    fun approvedMap(eventId: String, v: Int): Pair<String, String> {
        require(v >= 0) { "Map version must be non-negative" }
        return Pair("EVENT#$eventId", "MAP#${v.toString().padStart(4, '0')}")
    }

    fun showManifest(eventId: String, v: Int): Pair<String, String> {
        require(v >= 0) { "Show version must be non-negative" }
        return Pair("EVENT#$eventId", "SHOW#${v.toString().padStart(4, '0')}")
    }

    fun zoneParticipant(eventId: String, zoneId: String, pid: String): Pair<String, String> =
        Pair("EVENT#$eventId#ZONE#$zoneId", "PARTICIPANT#$pid")

    fun cameraSession(eventId: String, zoneId: String, sid: String): Pair<String, String> =
        Pair("EVENT#$eventId#ZONE#$zoneId", "CAM_SESSION#$sid")

    fun markerLease(eventId: String, zoneId: String, markerId: Int): Pair<String, String> {
        require(markerId >= 0) { "Marker ID must be non-negative" }
        return Pair("EVENT#$eventId#ZONE#$zoneId", "MARKER#${markerId.toString().padStart(3, '0')}")
    }

    fun markerLease(eventId: String, zoneId: String, markerId: String): Pair<String, String> {
        val numeric = markerId.toIntOrNull()
        val suffix = if (numeric != null && numeric >= 0) {
            numeric.toString().padStart(3, '0')
        } else {
            markerId
        }
        return Pair("EVENT#$eventId#ZONE#$zoneId", "MARKER#$suffix")
    }

    fun toExpiresAtEpochSeconds(nowMs: Long, ttlSeconds: Long): Long {
        val safeTtl = maxOf(60L, ttlSeconds)
        return (nowMs / 1000L) + safeTtl
    }
}
