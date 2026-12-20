package com.opticrowd.mobile.core.sync

import com.opticrowd.mobile.core.spatial.ArucoDetector4x4_50
import com.opticrowd.mobile.core.spatial.ArucoDict4x4_50
import com.opticrowd.mobile.core.spatial.OpticalStabilizer
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.net.HttpURLConnection
import java.net.URL

class VenueConnectionTest {
    @Test fun ordinaryCodesRemainCloudOnly() {
        assertNull(VenueConnection.parse("2027"))
        assertNull(VenueConnection.parse("""{"app":"opticrowd","code":"123456"}"""))
    }

    @Test fun invalidVenueIsRejected() {
        for (address in listOf("example.org", "127.0.0.1", "10.0.0.300", "10.0.1.1")) {
            val qr = JSONObject().put("venue", address).put("leaf", "x".repeat(256))
            assertTrue(runCatching { VenueConnection.parse(qr.toString())!!.client() }.isFailure)
        }
    }

    // Opt in only on the computer running the isolated OptiCrowd Soundcheck event.
    @Test fun twoPhonesOverVenueTls() {
        val code = System.getenv("OPTICROWD_SOUNDCHECK_CODE")
        org.junit.Assume.assumeTrue(!code.isNullOrBlank())
        val home = "http://127.0.0.1:5180"
        val html = URL(home).readText()
        fun meta(name: String) = Regex("name=\"opticrowd-$name\" content=\"([^\"]+)\"")
            .find(html)!!.groupValues[1]
        val qr = JSONObject().put("venue", URL(meta("venue")).host).put("leaf", meta("leaf"))
        val venue = VenueConnection.parse(qr.toString())!!
        val guest = venue.client()
        val scanner = venue.client()
        runBlocking {
            assertTrue(guest.checkHealth())
            val event = guest.resolveEvent(requireNotNull(code))
            require(event.name == "OptiCrowd Soundcheck")
            val id = event.eventId
            fun command(path: String): JSONObject {
                val conn = URL("$home/api/events/$id/$path").openConnection() as HttpURLConnection
                conn.setRequestProperty("x-opticrowd-console", "1")
                conn.doOutput = true
                conn.outputStream.use { it.write("{}".toByteArray()) }
                return JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
            }
            val joined = guest.joinEvent(id, code)
            try {
                val pair = command("camera-sessions")
                val cam = scanner.pairCameraSession(id, pair.getString("sessionId"), pair.getString("pairingCode"))
                val marker = scanner.fetchAllocatedMarkers(id, cam.cameraToken).single().markerId
                assertEquals(joined.markerId, marker)
                val grid = ArucoDict4x4_50.getGrid(marker)
                val detector = ArucoDetector4x4_50()
                val stabilizer = OpticalStabilizer(minFrames = 3, windowSize = 5, deadbandNorm = 0.015)
                val frames = (0..2).map { offset ->
                    val pixels = ByteArray(640 * 480) { i ->
                        val x = (i % 640 - offset) / 40 - 5
                        val y = i / 640 / 40 - 3
                        val black = x in 0..5 && y in 0..5 && (x == 0 || y == 0 || x == 5 || y == 5 || grid[y-1][x-1] == 1)
                        if (black) 0 else (-1).toByte()
                    }
                    stabilizer.ingestFrame(detector.detectGrayscale(pixels, 640, 480).detections, 1000L + offset * 100)
                }
                val draft = scanner.submitObservations(id, cam.cameraToken, cam.sessionId, 1, 640, 480, frames.last())
                assertEquals(1, draft.acceptedCount)
                scanner.closeCameraSession(id, cam.sessionId, cam.cameraToken)
                command("maps/approve")
                command("control/prepare")
                val snap = guest.fetchGuestSnapshot(id, joined.guestToken)
                assertEquals("PREPARED", snap.showStatus)
                assertEquals(0.5, snap.slots.first().u, 0.02)
                guest.sendReadyAck(id, joined.guestToken, snap.authorityEpoch, snap.showVersion, snap.mapVersion, 1.0)
                assertTrue(guest.fetchGuestSnapshot(id, joined.guestToken).slots.first().ready)
                command("control/commit")
                val committed = guest.fetchGuestSnapshot(id, joined.guestToken)
                assertEquals("COMMITTED", committed.showStatus)
                assertNotNull(committed.manifest)
            } finally {
                command("control/stop")
                guest.leaveEvent(id, joined.guestToken)
            }
        }
    }
}
