package com.opticrowd.mobile.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.util.Size
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.opticrowd.mobile.core.spatial.ArUcoFrameDetection
import com.opticrowd.mobile.core.spatial.ArucoDetector4x4_50
import com.opticrowd.mobile.core.spatial.OpticalStabilizer
import com.opticrowd.mobile.core.sync.AllocatedMarkerInfo
import com.opticrowd.mobile.core.sync.AnchorObservation
import com.opticrowd.mobile.core.sync.AwsLiveClient
import com.opticrowd.mobile.core.sync.ObservationSubmitResult
import com.opticrowd.mobile.ui.components.OptiButton
import com.opticrowd.mobile.ui.components.OptiButtonVariant
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.hypot

/**
 * Native CameraX + pure-Kotlin OpenCV-compatible DICT_4X4_50 ArUco Scanner.
 * Processes all camera frames strictly locally on-device — NEVER uploads video or images.
 * Sends only compact normalized marker geometry to AWS.
 */
@Composable
fun ScannerScreen(
    client: AwsLiveClient,
    eventId: String,
    cameraSessionId: String,
    cameraToken: String,
    organizerIdToken: String?,
    initialAutoSync: Boolean = true,
    onDone: (String) -> Unit,
    onExit: () -> Unit,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val scope = rememberCoroutineScope()

    var hasCameraPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED
        )
    }
    val permLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted -> hasCameraPermission = granted }

    var expectedMarkers by remember { mutableStateOf<List<AllocatedMarkerInfo>>(emptyList()) }
    var liveDetections by remember { mutableStateOf<List<ArUcoFrameDetection>>(emptyList()) }
    var stableDetections by remember { mutableStateOf<List<ArUcoFrameDetection>>(emptyList()) }
    var frameWidth by remember { mutableIntStateOf(1280) }
    var frameHeight by remember { mutableIntStateOf(720) }
    var procMs by remember { mutableLongStateOf(0L) }
    var lastQuads by remember { mutableIntStateOf(0) }
    var lastRejected by remember { mutableIntStateOf(0) }
    var boundCamera by remember { mutableStateOf<Camera?>(null) }
    var lowGlareEv by remember { mutableStateOf(true) }
    var obsSeq by remember { mutableIntStateOf(0) }
    var submitting by remember { mutableStateOf(false) }
    var autoSyncEnabled by remember { mutableStateOf(initialAutoSync) }
    var lastAutoSentPositions by remember { mutableStateOf<Map<Int, Pair<Double, Double>>>(emptyMap()) }
    var lastAutoSentAtMs by remember { mutableLongStateOf(0L) }
    var autoSyncStatus by remember { mutableStateOf<String?>(null) }
    var statusText by remember { mutableStateOf("Point rear camera at attendee marker screens") }
    var errorText by remember { mutableStateOf<String?>(null) }
    var submittedDraft by remember { mutableStateOf<ObservationSubmitResult?>(null) }

    val detector = remember { ArucoDetector4x4_50() }
    val stabilizer = remember { OpticalStabilizer(minFrames = 3, windowSize = 5, deadbandNorm = 0.015) }
    val processing = remember { AtomicBoolean(false) }
    val analyzerExecutor = remember { Executors.newSingleThreadExecutor() }

    // Keep screen awake ONLY while scanner is visible; release immediately on exit
    DisposableEffect(Unit) {
        val window = (context as? ComponentActivity)?.window
        window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        onDispose {
            window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            analyzerExecutor.shutdownNow()
            kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.IO).launch {
                client.closeCameraSession(eventId, cameraSessionId, organizerIdToken ?: cameraToken)
            }
        }
    }

    LaunchedEffect(eventId, cameraToken) {
        if (!hasCameraPermission) permLauncher.launch(Manifest.permission.CAMERA)
        while (isActive) {
            try {
                expectedMarkers = client.fetchAllocatedMarkers(eventId, cameraToken)
            } catch (e: Exception) {
                if (expectedMarkers.isEmpty()) {
                    errorText = e.message ?: "Failed to load allocated markers"
                }
            }
            delay(5_000L)
        }
    }

    val expectedIdSet = remember(expectedMarkers) { expectedMarkers.map { it.markerId }.toSet() }
    val projection = remember(stableDetections, detector) {
        detector.projectDetectionsToAnchorPlane(stableDetections)
    }
    val stableGuests = projection.attendeeDetections
    val stableAnchors = remember(stableDetections) {
        stableDetections
            .filter { it.markerId in 0..3 }
            .map { AnchorObservation(anchorId = it.markerId, u = it.u, v = it.v) }
    }

    // Optional Continuous Auto-Sync: when phones physically move >= 2.5% screen width in front of camera, push updated map
    LaunchedEffect(autoSyncEnabled, stableGuests, submittedDraft) {
        if (!autoSyncEnabled || submittedDraft != null || submitting || stableGuests.isEmpty()) return@LaunchedEffect
        val changed = stableGuests.size != lastAutoSentPositions.size || stableGuests.any { g ->
            val prev = lastAutoSentPositions[g.markerId]
            prev == null || hypot(g.u - prev.first, g.v - prev.second) >= 0.025
        }
        if (!changed) return@LaunchedEffect
        val waitMs = (lastAutoSentAtMs + 2_000L) - System.currentTimeMillis()
        if (waitMs > 0L) delay(waitMs)
        if (!autoSyncEnabled || submittedDraft != null || submitting) return@LaunchedEffect
        submitting = true
        try {
            val nextSeq = obsSeq + 1
            val res = client.submitObservations(
                eventId = eventId,
                cameraToken = cameraToken,
                cameraSessionId = cameraSessionId,
                seq = nextSeq,
                frameWidth = frameWidth,
                frameHeight = frameHeight,
                detections = stableGuests,
                anchors = stableAnchors,
                captureMode = "CONTINUOUS_SCAN",
            )
            obsSeq = nextSeq
            lastAutoSentAtMs = System.currentTimeMillis()
            lastAutoSentPositions = stableGuests.associate { it.markerId to (it.u to it.v) }
            autoSyncStatus = if (!organizerIdToken.isNullOrBlank() && res.acceptedCount > 0) {
                val nextVer = client.approveMap(eventId, organizerIdToken, forceBoundary = true)
                "Auto-synced Map v$nextVer (${res.acceptedCount} phones)"
            } else {
                "Auto-synced draft (${res.acceptedCount}/${res.expectedCount})"
            }
            errorText = null
        } catch (e: Exception) {
            errorText = e.message ?: "Auto-sync skipped"
        } finally {
            submitting = false
        }
    }

    // Map Review & Direct AWS Approval screen after Capture
    val draft = submittedDraft
    if (draft != null) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(Color(0xFF09132B))
                .windowInsetsPadding(WindowInsets.statusBars)
                .windowInsetsPadding(WindowInsets.navigationBars)
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Review Scanned Map", style = MaterialTheme.typography.headlineMedium, color = Color.White)
                IconButton(onClick = onExit) {
                    Icon(Icons.Rounded.Close, contentDescription = "Close scanner", tint = Color.White)
                }
            }
            Text(
                "Verified ${draft.acceptedCount} / ${draft.expectedCount} phones (${draft.rejectedCount} rejected)",
                style = MaterialTheme.typography.bodyMedium,
                color = Color(0xFFCBD5E1),
            )
            // 2D normalized crowd preview plot
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(260.dp)
                    .clip(RoundedCornerShape(20.dp))
                    .background(Color(0xFF111C38))
                    .border(1.dp, Color(0x33FFFFFF), RoundedCornerShape(20.dp)),
            ) {
                Canvas(modifier = Modifier.fillMaxSize().padding(18.dp)) {
                    for ((_, u, v) in draft.mappedPositions) {
                        val px = (u.toFloat().coerceIn(0f, 1f)) * size.width
                        val py = (v.toFloat().coerceIn(0f, 1f)) * size.height
                        drawCircle(color = Color(0xFF22C55E), radius = 18f, center = Offset(px, py))
                        drawCircle(color = Color.White, radius = 18f, center = Offset(px, py), style = Stroke(3f))
                    }
                }
                Column(modifier = Modifier.align(Alignment.BottomStart).padding(12.dp)) {
                    Text(
                        draft.mappedPositions.joinToString(" · ") { "#${it.first} (${"%.2f".format(it.second)}, ${"%.2f".format(it.third)})" },
                        color = Color(0xFFE2E8F0),
                        fontSize = 11.sp,
                    )
                }
            }
            if (draft.warnings.isNotEmpty()) {
                Text(draft.warnings.joinToString("\n"), color = Color(0xFFF59E0B), fontSize = 12.sp)
            }
            errorText?.let {
                Text(it, color = Color(0xFFEF4444), fontSize = 13.sp)
            }
            Spacer(Modifier.weight(1f))
            if (!organizerIdToken.isNullOrBlank()) {
                OptiButton(
                    text = if (submitting) "Approving on AWS…" else "Approve Map on AWS",
                    icon = Icons.Rounded.CheckCircle,
                    variant = OptiButtonVariant.GRADIENT,
                    enabled = !submitting && draft.acceptedCount > 0,
                    onClick = {
                        submitting = true
                        errorText = null
                        scope.launch {
                            try {
                                val nextVer = client.approveMap(eventId, organizerIdToken, forceBoundary = true)
                                onDone("Approved Map v$nextVer (${draft.acceptedCount} phones)")
                            } catch (e: Exception) {
                                errorText = e.message ?: "Approve failed"
                            } finally {
                                submitting = false
                            }
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                )
            } else {
                OptiButton(
                    text = "Done — Return to Controller",
                    icon = Icons.Rounded.CheckCircle,
                    variant = OptiButtonVariant.GRADIENT,
                    onClick = { onDone("Uploaded draft (${draft.acceptedCount} phones). Approve in Organizer Console.") },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            OptiButton(
                text = "Rescan",
                icon = Icons.Rounded.Refresh,
                variant = OptiButtonVariant.OUTLINE,
                onClick = {
                    stabilizer.reset()
                    submittedDraft = null
                    errorText = null
                },
                modifier = Modifier.fillMaxWidth(),
            )
        }
        return
    }

    if (!hasCameraPermission) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(Color(0xFF09132B))
                .windowInsetsPadding(WindowInsets.statusBars)
                .padding(24.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Icon(Icons.Rounded.CameraAlt, contentDescription = null, tint = Color(0xFFFF6848), modifier = Modifier.size(48.dp))
            Spacer(Modifier.height(14.dp))
            Text("Camera permission required", style = MaterialTheme.typography.titleLarge, color = Color.White)
            Spacer(Modifier.height(8.dp))
            Text(
                "Frames are processed strictly on-device to locate ArUco markers. Only marker positions leave this phone.",
                style = MaterialTheme.typography.bodyMedium,
                color = Color(0xFFCBD5E1),
            )
            Spacer(Modifier.height(20.dp))
            OptiButton("Grant Camera Access", onClick = { permLauncher.launch(Manifest.permission.CAMERA) }, modifier = Modifier.fillMaxWidth())
            Spacer(Modifier.height(10.dp))
            OptiButton("Cancel", onClick = onExit, variant = OptiButtonVariant.OUTLINE, modifier = Modifier.fillMaxWidth())
        }
        return
    }

    // Fullscreen CameraX Rear-Camera Scanner + Live Polygon Overlay
    val configOrientation = LocalConfiguration.current.orientation
    val isLandscape = configOrientation == Configuration.ORIENTATION_LANDSCAPE || frameWidth > frameHeight

    LaunchedEffect(boundCamera, lowGlareEv) {
        val cam = boundCamera ?: return@LaunchedEffect
        val expState = cam.cameraInfo.exposureState
        if (expState.isExposureCompensationSupported) {
            val range = expState.exposureCompensationRange
            val targetIdx = if (lowGlareEv) (-3).coerceIn(range.lower, range.upper) else 0.coerceIn(range.lower, range.upper)
            cam.cameraControl.setExposureCompensationIndex(targetIdx)
        }
    }

    Box(modifier = Modifier.fillMaxSize().background(Color(0xFF09132B))) {
        val previewView = remember {
            PreviewView(context).apply {
                scaleType = PreviewView.ScaleType.FIT_CENTER
            }
        }

        DisposableEffect(lifecycleOwner) {
            val future = ProcessCameraProvider.getInstance(context)
            var analysis: ImageAnalysis? = null
            future.addListener({
                val provider = future.get()
                val stageResolution = ResolutionSelector.Builder()
                    .setResolutionStrategy(
                        ResolutionStrategy(
                            Size(1280, 720),
                            ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER,
                        ),
                    )
                    .build()
                val preview = Preview.Builder()
                    .setResolutionSelector(stageResolution)
                    .build()
                    .also {
                        it.setSurfaceProvider(previewView.surfaceProvider)
                    }
                analysis = ImageAnalysis.Builder()
                    .setResolutionSelector(stageResolution)
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_YUV_420_888)
                    .build()
                    .also { ia ->
                        ia.setAnalyzer(analyzerExecutor) { image ->
                            if (!processing.compareAndSet(false, true)) {
                                image.close()
                                return@setAnalyzer
                            }
                            try {
                                val plane = image.planes[0]
                                val buf = plane.buffer
                                buf.rewind()
                                val bytes = ByteArray(buf.remaining())
                                buf.get(bytes)
                                val w = image.width
                                val h = image.height
                                val rot = image.imageInfo.rotationDegrees
                                val upright: Triple<ByteArray, Int, Int> =
                                    rotateYPlane(bytes, w, h, plane.rowStride, plane.pixelStride, rot)
                                val res = detector.detectGrayscale(upright.first, upright.second, upright.third)
                                val stable = stabilizer.ingestFrame(res.detections, System.currentTimeMillis())
                                ContextCompat.getMainExecutor(context).execute {
                                    frameWidth = upright.second
                                    frameHeight = upright.third
                                    liveDetections = res.detections
                                    stableDetections = stable
                                    lastQuads = res.candidateQuadCount
                                    lastRejected = res.rejectedCount
                                    procMs = res.processingMs
                                }
                            } catch (_: Exception) {
                                // Drop malformed frame safely
                            } finally {
                                image.close()
                                processing.set(false)
                            }
                        }
                    }
                try {
                    provider.unbindAll()
                    boundCamera = provider.bindToLifecycle(
                        lifecycleOwner,
                        CameraSelector.DEFAULT_BACK_CAMERA,
                        preview,
                        analysis,
                    )
                } catch (_: Exception) {
                    errorText = "Rear camera could not start on this device."
                }
            }, ContextCompat.getMainExecutor(context))

            onDispose {
                boundCamera = null
                analysis?.clearAnalyzer()
                try {
                    future.get().unbindAll()
                } catch (_: Exception) {
                    // noop
                }
            }
        }

        AndroidView(factory = { previewView }, modifier = Modifier.fillMaxSize())

        // Live ArUco polygon overlay (Green = verified stable, Yellow = stabilizing, Red = unknown/anchor)
        Canvas(modifier = Modifier.fillMaxSize()) {
            val scaleX: Float
            val scaleY: Float
            val offsetX: Float
            val offsetY: Float
            val viewAspect = size.width / size.height.coerceAtLeast(1f)
            val imgAspect = frameWidth.toFloat() / frameHeight.toFloat().coerceAtLeast(1f)
            if (imgAspect > viewAspect) {
                scaleX = size.width
                scaleY = size.width / imgAspect
                offsetX = 0f
                offsetY = (size.height - scaleY) * 0.5f
            } else {
                scaleY = size.height
                scaleX = size.height * imgAspect
                offsetX = (size.width - scaleX) * 0.5f
                offsetY = 0f
            }
            // Subtle 2x2 Stage Zones crosshair aligned directly to camera frame coordinates
            drawLine(
                color = Color(0x55FFFFFF),
                start = Offset(offsetX + scaleX * 0.5f, offsetY),
                end = Offset(offsetX + scaleX * 0.5f, offsetY + scaleY),
                strokeWidth = 2f,
            )
            drawLine(
                color = Color(0x55FF6848),
                start = Offset(offsetX, offsetY + scaleY * 0.5f),
                end = Offset(offsetX + scaleX, offsetY + scaleY * 0.5f),
                strokeWidth = 2f,
            )

            val stableIds = stableDetections.map { it.markerId }.toSet()
            for (d in liveDetections) {
                val color = when {
                    d.markerId in 0..3 -> Color(0xFF3B82F6)
                    expectedIdSet.isNotEmpty() && !expectedIdSet.contains(d.markerId) -> Color(0xFFEF4444)
                    stableIds.contains(d.markerId) -> Color(0xFF22C55E)
                    else -> Color(0xFFF59E0B)
                }
                if (d.corners.size == 4) {
                    val path = Path().apply {
                        d.corners.forEachIndexed { idx, (u, v) ->
                            val px = offsetX + u.toFloat() * scaleX
                            val py = offsetY + v.toFloat() * scaleY
                            if (idx == 0) moveTo(px, py) else lineTo(px, py)
                        }
                        close()
                    }
                    drawPath(path, color = color, style = Stroke(width = 6f))
                }
                val cx = offsetX + d.u.toFloat() * scaleX
                val cy = offsetY + d.v.toFloat() * scaleY
                drawCircle(color = color, radius = 9f, center = Offset(cx, cy))
            }
        }

        // Top HUD
        Column(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .windowInsetsPadding(WindowInsets.statusBars)
                .padding(if (isLandscape) 8.dp else 14.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(Color(0xCC09132B))
                    .padding(horizontal = 12.dp, vertical = if (isLandscape) 6.dp else 10.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        "OPTICROWD SCANNER · ${stableGuests.size}/${expectedMarkers.size.coerceAtLeast(1)} STABLE" +
                            (if (isLandscape) " · LANDSCAPE" else " · ROTATE LANDSCAPE") +
                            if (projection.anchorsLocked) " · ANCHORS 4/4" else "",
                        color = if (isLandscape) Color(0xFF22C55E) else Color(0xFFFBBF49),
                        fontWeight = FontWeight.Bold,
                        fontSize = 11.sp,
                    )
                    val lrList = (stableGuests.ifEmpty { liveDetections.filter { it.markerId >= 4 } })
                        .sortedBy { it.u }
                    val lrSummary = if (lrList.isEmpty()) {
                        "none (q=$lastQuads r=$lastRejected)"
                    } else {
                        lrList.joinToString(" → ") { "#${it.markerId}(${"%.2f".format(it.u)},${"%.2f".format(it.v)})" }
                    }
                    Text(
                        "L→R: $lrSummary · ${frameWidth}x${frameHeight} · ${procMs}ms",
                        color = Color.White,
                        fontSize = 12.sp,
                    )
                    autoSyncStatus?.let {
                        Text(it, color = Color(0xFF7DD3FC), fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(if (lowGlareEv) Color(0xFF2563EB) else Color(0x44FFFFFF))
                            .clickable { lowGlareEv = !lowGlareEv }
                            .padding(horizontal = 9.dp, vertical = 6.dp),
                    ) {
                        Text(
                            if (lowGlareEv) "OLED -EV" else "Auto EV",
                            color = Color.White,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(if (autoSyncEnabled) Color(0xFF16A34A) else Color(0x44FFFFFF))
                            .clickable { autoSyncEnabled = !autoSyncEnabled }
                            .padding(horizontal = 10.dp, vertical = 6.dp),
                    ) {
                        Text(
                            if (autoSyncEnabled) "Auto ON" else "Auto OFF",
                            color = Color.White,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                    IconButton(onClick = onExit) {
                        Icon(Icons.Rounded.Close, contentDescription = "Exit scanner", tint = Color.White)
                    }
                }
            }
            errorText?.let {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(Color(0xDD991B1B))
                        .padding(10.dp),
                ) {
                    Text(it, color = Color.White, fontSize = 12.sp)
                }
            }
        }

        // Bottom Capture Controls (side-by-side compact bar in landscape)
        if (isLandscape) {
            Row(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .windowInsetsPadding(WindowInsets.navigationBars)
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    statusText,
                    color = Color.White,
                    fontSize = 11.sp,
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(Color(0xB809132B))
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                )
                OptiButton(
                    text = if (submitting) "Submitting…" else "Submit Map (${stableGuests.size})",
                    icon = Icons.Rounded.CameraAlt,
                    variant = OptiButtonVariant.GRADIENT,
                    enabled = !submitting && stableGuests.isNotEmpty(),
                    onClick = {
                        val snapshotToSend = stableGuests.toList()
                        val anchorsToSend = stableAnchors.toList()
                        val nextSeq = obsSeq + 1
                        submitting = true
                        errorText = null
                        scope.launch {
                            try {
                                val res = client.submitObservations(
                                    eventId = eventId,
                                    cameraToken = cameraToken,
                                    cameraSessionId = cameraSessionId,
                                    seq = nextSeq,
                                    frameWidth = frameWidth,
                                    frameHeight = frameHeight,
                                    detections = snapshotToSend,
                                    anchors = anchorsToSend,
                                    captureMode = "SNAPSHOT",
                                )
                                obsSeq = nextSeq
                                submittedDraft = res
                            } catch (e: Exception) {
                                errorText = e.message ?: "Failed to submit scan"
                                statusText = "Check connectivity and tap Submit again."
                            } finally {
                                submitting = false
                            }
                        }
                    },
                )
            }
        } else {
            Column(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .windowInsetsPadding(WindowInsets.navigationBars)
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    "Rotate to LANDSCAPE for full stage mapping · $statusText",
                    color = Color.White,
                    fontSize = 12.sp,
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .background(Color(0xB809132B))
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                )
                OptiButton(
                    text = if (submitting) "Submitting map…" else "Capture & Submit Map (${stableGuests.size} stable)",
                    icon = Icons.Rounded.CameraAlt,
                    variant = OptiButtonVariant.GRADIENT,
                    enabled = !submitting && stableGuests.isNotEmpty(),
                    onClick = {
                        val snapshotToSend = stableGuests.toList()
                        val anchorsToSend = stableAnchors.toList()
                        val nextSeq = obsSeq + 1
                        submitting = true
                        errorText = null
                        scope.launch {
                            try {
                                val res = client.submitObservations(
                                    eventId = eventId,
                                    cameraToken = cameraToken,
                                    cameraSessionId = cameraSessionId,
                                    seq = nextSeq,
                                    frameWidth = frameWidth,
                                    frameHeight = frameHeight,
                                    detections = snapshotToSend,
                                    anchors = anchorsToSend,
                                    captureMode = "SNAPSHOT",
                                )
                                obsSeq = nextSeq
                                submittedDraft = res
                            } catch (e: Exception) {
                                errorText = e.message ?: "Failed to submit scan"
                                statusText = "Check connectivity and tap Capture again."
                            } finally {
                                submitting = false
                            }
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

private fun rotateYPlane(
    src: ByteArray,
    width: Int,
    height: Int,
    rowStride: Int,
    pixelStride: Int,
    rotationDeg: Int,
): Triple<ByteArray, Int, Int> {
    // Keep 720p (1280x720) crisp for small/distant multi-phone ArUco grids; only halve >1400px inputs
    val step = if (maxOf(width, height) > 1400) 2 else 1
    val ps = pixelStride.coerceAtLeast(1)
    val sw = width / step
    val sh = height / step
    when ((rotationDeg + 360) % 360) {
        90 -> {
            val out = ByteArray(sw * sh)
            for (y in 0 until sh) {
                val srcRow = y * step * rowStride
                for (x in 0 until sw) {
                    val idx = srcRow + x * step * ps
                    if (idx < src.size) out[x * sh + (sh - 1 - y)] = src[idx]
                }
            }
            return Triple(out, sh, sw)
        }
        180 -> {
            val out = ByteArray(sw * sh)
            for (y in 0 until sh) {
                val srcRow = y * step * rowStride
                val dstRow = (sh - 1 - y) * sw
                for (x in 0 until sw) {
                    val idx = srcRow + x * step * ps
                    if (idx < src.size) out[dstRow + (sw - 1 - x)] = src[idx]
                }
            }
            return Triple(out, sw, sh)
        }
        270 -> {
            val out = ByteArray(sw * sh)
            for (y in 0 until sh) {
                val srcRow = y * step * rowStride
                for (x in 0 until sw) {
                    val idx = srcRow + x * step * ps
                    if (idx < src.size) out[(sw - 1 - x) * sh + y] = src[idx]
                }
            }
            return Triple(out, sh, sw)
        }
        else -> {
            val out = ByteArray(sw * sh)
            for (y in 0 until sh) {
                val srcRow = y * step * rowStride
                val dstRow = y * sw
                for (x in 0 until sw) {
                    val idx = srcRow + x * step * ps
                    if (idx < src.size) out[dstRow + x] = src[idx]
                }
            }
            return Triple(out, sw, sh)
        }
    }
}
