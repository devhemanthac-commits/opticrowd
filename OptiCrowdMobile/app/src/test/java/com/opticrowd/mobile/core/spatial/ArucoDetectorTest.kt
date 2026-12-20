package com.opticrowd.mobile.core.spatial

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class ArucoDetectorTest {
    @Test
    fun detectsFourIrregularOpenCvMarkersAndStabilizes() {
        val sample = File("C:\\Users\\Asus\\.gemini\\antigravity\\brain\\d45a0465-a4d8-42db-9bee-d93bb9e7f268\\scratch\\aruco_eval\\four_phones_irregular.bin")
        if (!sample.exists()) return
        val gray = sample.readBytes()
        val detector = ArucoDetector4x4_50()
        val stabilizer = OpticalStabilizer(minFrames = 3, windowSize = 5, deadbandNorm = 0.015)
        val res = detector.detectGrayscale(gray, 1280, 720)
        assertEquals("Expected 4 OpenCV markers", 4, res.detections.size)
        assertEquals(listOf(4, 5, 6, 7), res.detections.map { it.markerId }.sorted())

        var stable: List<ArUcoFrameDetection> = emptyList()
        for (f in 0 until 3) {
            stable = stabilizer.ingestFrame(res.detections, 1000L + f * 100L)
        }
        assertEquals(4, stable.size)
        assertTrue(stable.all { it.u in 0.0..1.0 && it.v in 0.0..1.0 && it.dwellFrames == 3 })
    }

    @Test
    fun all50CanonicalBitmasksPresentAndUnique() {
        assertEquals(50, ArucoDict4x4_50.BITS.size)
        assertEquals(50, ArucoDict4x4_50.BITS.toSet().size)
    }

    @Test
    fun projectsAttendeeMarkerUsingFourStageAnchorsAndFallsBackWhenIncomplete() {
        val detector = ArucoDetector4x4_50()
        val box = listOf(0.0 to 0.0, 0.1 to 0.0, 0.1 to 0.1, 0.0 to 0.1)
        val anchors = listOf(
            ArUcoFrameDetection(0, 0.20, 0.20, box, 0.01, 0.002, 200, 0, dwellFrames = 4),
            ArUcoFrameDetection(1, 0.80, 0.20, box, 0.01, 0.002, 200, 0, dwellFrames = 4),
            ArUcoFrameDetection(2, 0.80, 0.80, box, 0.01, 0.002, 200, 0, dwellFrames = 4),
            ArUcoFrameDetection(3, 0.20, 0.80, box, 0.01, 0.002, 200, 0, dwellFrames = 4),
        )
        val guestCenter = ArUcoFrameDetection(4, 0.50, 0.50, box, 0.01, 0.002, 200, 0, dwellFrames = 4)
        val anchored = detector.projectDetectionsToAnchorPlane(anchors + guestCenter)
        assertTrue(anchored.anchorsLocked)
        assertEquals(4, anchored.anchorCount)
        assertEquals(0.50, anchored.attendeeDetections.single().u, 0.01)
        assertEquals(0.50, anchored.attendeeDetections.single().v, 0.01)

        val partial = detector.projectDetectionsToAnchorPlane(anchors.take(3) + guestCenter)
        assertTrue(!partial.anchorsLocked)
        assertEquals(3, partial.anchorCount)
        assertEquals(0.50, partial.attendeeDetections.single().u, 0.001)
    }

    @Test
    fun detectsMarker6FromRealCameraScreenshot() {
        val sample = File("C:\\Users\\Asus\\.gemini\\antigravity\\brain\\d45a0465-a4d8-42db-9bee-d93bb9e7f268\\scratch\\img1_480x640.bin")
        if (!sample.exists()) return
        val gray = sample.readBytes()
        val detector = ArucoDetector4x4_50()
        val res = detector.detectGrayscale(gray, 480, 640)
        assertTrue(
            "Expected Marker #6 from screenshot (quads=${res.candidateQuadCount}, rej=${res.rejectedCount}, seen=${res.detections.map { it.markerId }})",
            res.detections.any { it.markerId == 6 },
        )
    }
}
