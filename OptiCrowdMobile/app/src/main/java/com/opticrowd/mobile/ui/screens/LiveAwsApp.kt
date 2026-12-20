package com.opticrowd.mobile.ui.screens

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Logout
import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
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
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.opticrowd.mobile.BuildConfig
import com.opticrowd.mobile.core.config.AwsConfig
import com.opticrowd.mobile.core.contracts.EffectType
import com.opticrowd.mobile.core.contracts.MotionState
import com.opticrowd.mobile.core.contracts.SafetyProfile
import com.opticrowd.mobile.core.contracts.ShowManifest
import com.opticrowd.mobile.core.contracts.ShowStatus
import com.opticrowd.mobile.core.contracts.ShowTimelineStep
import com.opticrowd.mobile.core.hardware.ArCapabilityState
import com.opticrowd.mobile.core.hardware.ArCoreTracker
import com.opticrowd.mobile.core.hardware.ImuMotionMonitor
import com.opticrowd.mobile.core.hardware.resolveStepAnchorUv
import com.opticrowd.mobile.core.protocol.ClockSync
import com.opticrowd.mobile.core.renderer.PresetRenderer
import com.opticrowd.mobile.core.renderer.RenderOptions
import com.opticrowd.mobile.core.spatial.ArucoDict4x4_50
import com.opticrowd.mobile.core.sync.AwsLiveClient
import com.opticrowd.mobile.core.sync.CognitoOrganizerSession
import com.opticrowd.mobile.core.sync.LiveGuestSession
import com.opticrowd.mobile.core.sync.LiveSnapshot
import com.opticrowd.mobile.core.sync.UserAccountMe
import com.opticrowd.mobile.ui.components.BadgeTone
import com.opticrowd.mobile.ui.components.BentoCard
import com.opticrowd.mobile.ui.components.CognitoAuthCard
import com.opticrowd.mobile.ui.components.OptiButton
import com.opticrowd.mobile.ui.components.OptiButtonVariant
import com.opticrowd.mobile.ui.components.StatusBadge
import com.opticrowd.mobile.ui.components.clearCognitoSessionPrefs
import com.opticrowd.mobile.ui.components.loadCognitoSessionPrefs
import com.opticrowd.mobile.ui.components.saveCognitoSessionPrefs
import com.opticrowd.mobile.ui.theme.EyebrowStyle
import com.opticrowd.mobile.ui.theme.OptiCrowdRadius
import com.opticrowd.mobile.ui.theme.OptiCrowdThemeTokens
import com.opticrowd.mobile.ui.theme.SafeStandbyBlue
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject
import com.opticrowd.mobile.core.sync.VenueConnection

private enum class ReleaseTab { JOIN, SHOW, SCANNER, SETTINGS }

private const val PREFS_NAME = "opticrowd_live_session_v1"

/**
 * Clean release-facing OptiCrowd Android application shell.
 * Connects directly to AWS API Gateway (opticrowd-dev / ap-southeast-2) and Amazon Cognito.
 * Venue QRs establish an independent TLS connection to the local computer.
 */
@Composable
fun LiveAwsApp(
    reducedMotion: Boolean,
    lowPower: Boolean,
    onReducedMotionChange: (Boolean) -> Unit,
    onLowPowerChange: (Boolean) -> Unit,
    onToggleTheme: () -> Unit,
) {
    if (BuildConfig.ORGANIZER_APP) {
        OrganizerAwsApp(onToggleTheme = onToggleTheme)
        return
    }

    val c = OptiCrowdThemeTokens.colors
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val scope = rememberCoroutineScope()
    val client = remember { AwsLiveClient() }
    val prefs = remember { context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE) }
    val authPrefs = remember { context.getSharedPreferences("opticrowd_auth_session_v1", Context.MODE_PRIVATE) }

    var activeTab by remember { mutableStateOf(ReleaseTab.JOIN) }
    var joinCodeInput by remember { mutableStateOf("") }
    var showQrJoin by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var statusMsg by remember { mutableStateOf<String?>(null) }

    var userSession by remember { mutableStateOf(loadCognitoSessionPrefs(authPrefs, "user")) }
    var userMe by remember { mutableStateOf<UserAccountMe?>(null) }
    var editingDisplayName by remember { mutableStateOf(userSession?.displayName ?: "") }
    var userProfileBusy by remember { mutableStateOf(false) }

    suspend fun validUserToken(): String {
        val cur = userSession ?: throw IllegalStateException("Sign in to your OptiCrowd account first.")
        if (cur.expiresAtMs - System.currentTimeMillis() > 60_000L) return cur.idToken
        val refreshed = client.refreshCognitoSession(cur, AwsConfig.ATTENDEE_CLIENT_ID)
        userSession = refreshed
        saveCognitoSessionPrefs(authPrefs, "user", refreshed)
        return refreshed.idToken
    }

    LaunchedEffect(userSession?.sub, userSession?.idToken) {
        val s = userSession
        if (s == null) {
            userMe = null
            editingDisplayName = ""
            return@LaunchedEffect
        }
        runCatching {
            val tok = validUserToken()
            client.fetchMe(tok)
        }.onSuccess { me ->
            userMe = me
            if (editingDisplayName.isBlank()) editingDisplayName = me.displayName
        }.onFailure { err ->
            if (err is com.opticrowd.mobile.core.sync.AwsApiException && (err.statusCode == 401 || err.statusCode == 403)) {
                clearCognitoSessionPrefs(authPrefs, "user")
                userSession = null
                userMe = null
            }
        }
    }

    val restoredVenue = remember {
        prefs.getString("venueConnection", null)?.let { raw ->
            runCatching { requireNotNull(VenueConnection.parse(raw)).client() }
                .onFailure { clearGuestSession(prefs) }.getOrNull()
        }
    }
    var guestClient by remember { mutableStateOf(restoredVenue ?: client) }
    var guestSession by remember { mutableStateOf(loadGuestSession(prefs)) }
    var snapshot by remember { mutableStateOf<LiveSnapshot?>(null) }
    var clockOffsetMs by remember { mutableDoubleStateOf(0.0) }
    var clockUncertaintyMs by remember { mutableDoubleStateOf(250.0) }
    var clockSynced by remember { mutableStateOf(false) }
    var lastAckKey by remember { mutableStateOf("") }
    var appForeground by remember { mutableStateOf(true) }
    var localDisplayExited by remember { mutableStateOf(false) }
    var healthState by remember { mutableStateOf("Tap Check Status to verify AWS") }
    var localPositionStale by remember { mutableStateOf(false) }
    var poseSeq by remember { mutableIntStateOf(0) }
    var lastPoseSentAtMs by remember { mutableLongStateOf(0L) }
    var staleClearedAtMapVersion by remember { mutableIntStateOf(0) }
    var rescanRequestedAtMapVersion by remember { mutableStateOf<Int?>(null) }
    var lastHandledStepNum by remember { mutableIntStateOf(0) }
    var stepsTakenCount by remember { mutableIntStateOf(0) }
    var holdStepPollUntilMs by remember { mutableLongStateOf(0L) }

    // Layer 3 & 4 Positioning Stack: Qualitative IMU Motion Guard + Honest ARCore Capability Gate
    val activePidForSensors = guestSession?.participantId
    val imuMonitor = remember(activePidForSensors) {
        activePidForSensors?.let { ImuMotionMonitor(context, it) }
    }
    val arTracker = remember(activePidForSensors) {
        activePidForSensors?.let { ArCoreTracker(context) }
    }
    val liveMotionState by (imuMonitor?.motionState ?: remember { kotlinx.coroutines.flow.MutableStateFlow(MotionState.STATIONARY) }).collectAsState()
    val arStatusState by (arTracker?.status ?: remember { kotlinx.coroutines.flow.MutableStateFlow(com.opticrowd.mobile.core.hardware.HighLevelCalibrationStatus()) }).collectAsState()

    var motionPermGranted by remember {
        mutableStateOf(
            Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
                ContextCompat.checkSelfPermission(context, Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED
        )
    }
    var askedMotionPerm by remember(activePidForSensors) { mutableStateOf(false) }
    val motionPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        motionPermGranted = granted
        if (granted && appForeground) {
            imuMonitor?.refreshSensors(highRate = false)
        }
    }
    LaunchedEffect(activePidForSensors, motionPermGranted) {
        if (activePidForSensors != null &&
            !BuildConfig.SCANNER_ONLY &&
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
            !motionPermGranted &&
            !askedMotionPerm
        ) {
            askedMotionPerm = true
            motionPermissionLauncher.launch(Manifest.permission.ACTIVITY_RECOGNITION)
        }
    }

    // Start low-power IMU + step guard ONLY while joined & foregrounded; release immediately on pause/exit
    DisposableEffect(imuMonitor, arTracker, appForeground) {
        if (imuMonitor != null && appForeground) {
            val camGranted = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
            arTracker?.checkAvailability(camGranted)
            imuMonitor.start(highRate = false)
        }
        onDispose {
            imuMonitor?.stop()
        }
    }

    // Real walking live zone tracker: starts from current mapped position OR assigned slot quadrant if still ORIGIN_0_0,
    // updates local color immediately on every step, and streams monotonic (u, v) updates to /pose without cancelling on fast steps.
    val poseUploadChannel = remember(activePidForSensors) { Channel<PendingStepPose>(Channel.CONFLATED) }
    LaunchedEffect(imuMonitor, activePidForSensors, appForeground) {
        val monitor = imuMonitor ?: return@LaunchedEffect
        if (BuildConfig.SCANNER_ONLY || !appForeground) return@LaunchedEffect
        monitor.stepEvent.collect { step ->
            if (step == null || step.stepNumber <= lastHandledStepNum) return@collect
            lastHandledStepNum = step.stepNumber
            val curSession = guestSession ?: return@collect
            val curSnap = snapshot
            val curSlot = curSnap?.slots?.firstOrNull { it.participantId == curSession.participantId }
            val (anchorU, anchorV) = resolveStepAnchorUv(
                slot = curSlot?.slot ?: curSession.slot,
                mappingSource = curSlot?.mappingSource,
                currentU = curSlot?.u ?: curSession.u,
                currentV = curSlot?.v ?: curSession.v,
            )

            val nextU = kotlin.math.round((anchorU + step.du).coerceIn(0.02, 0.98) * 100.0) / 100.0
            val nextV = kotlin.math.round((anchorV + step.dv).coerceIn(0.02, 0.98) * 100.0) / 100.0
            stepsTakenCount += 1
            val stepCountSnapshot = stepsTakenCount
            holdStepPollUntilMs = System.currentTimeMillis() + 2_200L

            val updatedSess = curSession.copy(u = nextU, v = nextV)
            guestSession = updatedSess
            val curVenue = prefs.getString("venueConnection", null)?.let { VenueConnection.parse(it) }
            saveGuestSession(prefs, updatedSess, curVenue)
            if (curSnap != null && curSlot != null) {
                snapshot = curSnap.copy(
                    slots = curSnap.slots.map {
                        if (it.participantId == curSession.participantId) {
                            it.copy(
                                u = nextU,
                                v = nextV,
                                mappingSource = "STEP_IMU_TRACKED",
                                positionStale = false,
                                motionState = "TRANSLATING",
                            )
                        } else {
                            it
                        }
                    },
                )
            }
            localPositionStale = false
            val nextSeq = poseSeq + 1
            poseSeq = nextSeq
            lastPoseSentAtMs = System.currentTimeMillis()
            val arLabel = when (arStatusState.capability) {
                ArCapabilityState.SUPPORTED -> "ARCORE_SUPPORTED"
                ArCapabilityState.PERMISSION_DENIED_FALLBACK -> "STATIC_NO_CAMERA"
                else -> "OPTICAL_IMU_FALLBACK"
            }
            poseUploadChannel.trySend(
                PendingStepPose(
                    session = updatedSess,
                    u = nextU,
                    v = nextV,
                    seq = nextSeq,
                    arCapability = arLabel,
                    stepCountSnapshot = stepCountSnapshot,
                ),
            )
        }
    }

    LaunchedEffect(poseUploadChannel, activePidForSensors, appForeground) {
        if (activePidForSensors == null || BuildConfig.SCANNER_ONLY || !appForeground) return@LaunchedEffect
        for (pending in poseUploadChannel) {
            runCatching {
                guestClient.reportPose(
                    eventId = pending.session.eventId,
                    guestToken = pending.session.guestToken,
                    motionState = "TRANSLATING",
                    trackingState = "normal",
                    positionStale = false,
                    arCapability = pending.arCapability,
                    seq = pending.seq,
                    u = pending.u,
                    v = pending.v,
                    mappingSource = "STEP_IMU_TRACKED",
                )
            }.onSuccess { updatedSnap ->
                if (stepsTakenCount == pending.stepCountSnapshot) {
                    snapshot = updatedSnap
                    holdStepPollUntilMs = 0L
                }
            }
        }
    }

    // Re-anchor forward walking yaw cleanly whenever optical scan approves a new map
    LaunchedEffect(snapshot?.mapVersion) {
        imuMonitor?.resetStepBaseline()
    }

    // Sustained shake guard: alert Controller ONLY on heavy continuous shake (gentle walking steps stay tracked cleanly)
    LaunchedEffect(activePidForSensors, appForeground, liveMotionState) {
        val session = guestSession ?: return@LaunchedEffect
        if (!appForeground) return@LaunchedEffect
        val transport = guestClient
        if (liveMotionState == MotionState.SHAKE) {
            delay(1_400L)
            if (!appForeground || guestSession?.participantId != session.participantId) return@LaunchedEffect
            val nowSys = System.currentTimeMillis()
            if (!localPositionStale || nowSys - lastPoseSentAtMs >= 3_500L) {
                localPositionStale = true
                val nextSeq = poseSeq + 1
                poseSeq = nextSeq
                lastPoseSentAtMs = nowSys
                val arLabel = when (arStatusState.capability) {
                    ArCapabilityState.SUPPORTED -> "ARCORE_SUPPORTED"
                    ArCapabilityState.PERMISSION_DENIED_FALLBACK -> "STATIC_NO_CAMERA"
                    else -> "OPTICAL_IMU_FALLBACK"
                }
                val trackStr = when {
                    arStatusState.ready -> "normal"
                    arStatusState.needsReanchor -> "limited"
                    else -> "normal"
                }
                runCatching {
                    transport.reportPose(
                        eventId = session.eventId,
                        guestToken = session.guestToken,
                        motionState = liveMotionState.name,
                        trackingState = trackStr,
                        positionStale = true,
                        arCapability = arLabel,
                        seq = nextSeq,
                    )
                }.onSuccess { updatedSnap ->
                    snapshot = updatedSnap
                }
            }
        }
    }

    // Authorized Organizer Scanner state
    var orgSession by remember { mutableStateOf(loadCognitoSessionPrefs(authPrefs, "org")) }
    var scannerEventId by remember { mutableStateOf("evt_winter_hacks_2027") }
    var activeScannerArgs by remember { mutableStateOf<ScannerLaunchArgs?>(null) }

    suspend fun validOrgToken(): String {
        val cur = orgSession ?: throw IllegalStateException("Organizer sign-in required.")
        if (cur.expiresAtMs - System.currentTimeMillis() > 60_000L) return cur.idToken
        val refreshed = client.refreshCognitoSession(cur, AwsConfig.COGNITO_CLIENT_ID)
        orgSession = refreshed
        saveCognitoSessionPrefs(authPrefs, "org", refreshed)
        return refreshed.idToken
    }

    // Track foreground/background strictly so rendering & polling pause safely when locked/switched
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_RESUME -> {
                    appForeground = true
                }
                Lifecycle.Event.ON_PAUSE, Lifecycle.Event.ON_STOP -> appForeground = false
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    // Active attendee sync loop (stops immediately when offline/left/backgrounded)
    LaunchedEffect(guestSession?.participantId, appForeground) {
        val session = guestSession ?: return@LaunchedEffect
        if (!appForeground) return@LaunchedEffect
        val transport = guestClient
        val (off, unc) = transport.syncClockOffsetMs()
        clockOffsetMs = off
        clockUncertaintyMs = unc
        if (unc < 245.0) clockSynced = true
        while (appForeground && guestSession?.participantId == session.participantId) {
            try {
                if (!clockSynced) {
                    val retry = transport.syncClockOffsetMs()
                    clockOffsetMs = retry.first
                    clockUncertaintyMs = retry.second
                    if (retry.second < 245.0) clockSynced = true
                }
                val snap = transport.fetchGuestSnapshot(session.eventId, session.guestToken)
                if (guestSession?.participantId != session.participantId) break
                val prevMapVer = snapshot?.mapVersion ?: 0
                val nowPollMs = System.currentTimeMillis()
                val holdingOptimisticStep = nowPollMs < holdStepPollUntilMs && snap.mapVersion <= prevMapVer
                if (!holdingOptimisticStep) {
                    snapshot = snap
                }
                errorMsg = null
                val mySlot = snap.slots.firstOrNull { it.participantId == session.participantId }
                if (mySlot != null && !holdingOptimisticStep) {
                    val curSession = guestSession ?: session
                    if (kotlin.math.abs(mySlot.u - curSession.u) > 0.001 || kotlin.math.abs(mySlot.v - curSession.v) > 0.001) {
                        val updatedSession = curSession.copy(u = mySlot.u, v = mySlot.v)
                        guestSession = updatedSession
                        val curVenue = prefs.getString("venueConnection", null)?.let { VenueConnection.parse(it) }
                        saveGuestSession(prefs, updatedSession, curVenue)
                    }
                    if (!mySlot.positionStale && snap.mapVersion > staleClearedAtMapVersion) {
                        localPositionStale = false
                        staleClearedAtMapVersion = snap.mapVersion
                    }
                }
                if (rescanRequestedAtMapVersion != null && snap.mapVersion > (rescanRequestedAtMapVersion ?: 0)) {
                    rescanRequestedAtMapVersion = null
                }
                // Automatically send READY ACK for exact prepared version
                if (snap.showStatus == "PREPARED" && clockSynced) {
                    val key = "${snap.authorityEpoch}:${snap.showVersion}:${snap.mapVersion}"
                    if (key != lastAckKey) {
                        transport.sendReadyAck(
                            session.eventId,
                            session.guestToken,
                            snap.authorityEpoch,
                            snap.showVersion,
                            snap.mapVersion,
                            clockUncertaintyMs,
                        )
                        lastAckKey = key
                    }
                }
                if (snap.showStatus == "STOPPED" || snap.showStatus == "IDLE") {
                    localDisplayExited = false
                }
            } catch (e: com.opticrowd.mobile.core.sync.AwsApiException) {
                if (e.statusCode == 401 || e.statusCode == 403) {
                    clearGuestSession(prefs)
                    guestClient = client
                    guestSession = null
                    snapshot = null
                    errorMsg = "Session ended on server. Rejoin with the event code."
                    break
                }
                errorMsg = "Connection lost — retrying..."
            } catch (_: Exception) {
                errorMsg = "Weak network — keeping safe standby if lease expires"
            }
            delay(if (transport === client) 900L else 450L)
        }
    }

    // Join flow helper (supports event code, JSON QR, or URL ?code=)
    val performJoinByCode: (String) -> Unit = { rawCode ->
        val cleaned = extractJoinCode(rawCode)
        if (cleaned.length < 3) {
            errorMsg = "Enter a valid event code (e.g. 2027)."
        } else {
            busy = true
            errorMsg = null
            statusMsg = null
            scope.launch {
                try {
                    val venue = VenueConnection.parse(rawCode)
                    val target = venue?.client() ?: client
                    val resolved = target.resolveEvent(cleaned)
                    val joined = if (venue == null && userSession != null) {
                        val tok = validUserToken()
                        target.joinEventAsUser(
                            eventId = resolved.eventId,
                            joinCode = resolved.joinCode,
                            idToken = tok,
                            displayName = userMe?.displayName ?: userSession?.displayName,
                        )
                    } else {
                        target.joinEvent(resolved.eventId, resolved.joinCode)
                    }
                    saveGuestSession(prefs, joined, venue)
                    if (venue == null && userSession != null) {
                        runCatching { client.fetchMe(validUserToken()) }.onSuccess { userMe = it }
                    }
                    clockOffsetMs = 0.0
                    clockSynced = false
                    guestClient = target
                    guestSession = joined
                    localDisplayExited = false
                    localPositionStale = false
                    poseSeq = 0
                    stepsTakenCount = 0
                    staleClearedAtMapVersion = 0
                    lastAckKey = ""
                    showQrJoin = false
                    activeTab = ReleaseTab.SHOW
                } catch (e: com.opticrowd.mobile.core.sync.AwsApiException) {
                    errorMsg = if (e.statusCode == 404 && e.errorCode == "HTTP_404" && VenueConnection.parse(rawCode) == null) {
                        "AWS backend routes are not deployed on opticrowd-dev yet (404). Deploy backend-handoff first, or scan a Venue QR."
                    } else {
                        e.message
                    }
                } catch (e: Exception) {
                    errorMsg = e.message ?: "Could not join event"
                } finally {
                    busy = false
                }
            }
        }
    }

    val performPermanentExit: () -> Unit = {
        val s = guestSession
        val departingClient = guestClient
        guestClient = client
        clearGuestSession(prefs)
        guestSession = null
        snapshot = null
        clockSynced = false
        lastAckKey = ""
        localPositionStale = false
        poseSeq = 0
        stepsTakenCount = 0
        staleClearedAtMapVersion = 0
        localDisplayExited = true
        activeTab = ReleaseTab.JOIN
        statusMsg = "Left event safely. Rejoin anytime with the event code."
        if (s != null) {
            scope.launch {
                try { departingClient.leaveEvent(s.eventId, s.guestToken) } catch (_: Exception) {}
            }
        }
    }

    // Fullscreen CameraX ArUco Scanner overlay
    val scanArgs = activeScannerArgs
    if (scanArgs != null) {
        ScannerScreen(
            client = scanArgs.transport ?: client,
            eventId = scanArgs.eventId,
            cameraSessionId = scanArgs.sessionId,
            cameraToken = scanArgs.cameraToken,
            organizerIdToken = scanArgs.organizerIdToken,
            initialAutoSync = true,
            onDone = { msg ->
                activeScannerArgs = null
                statusMsg = msg
            },
            onExit = { activeScannerArgs = null },
        )
        return
    }

    // Fullscreen CameraX QR scanner (supports both Join QR and Single-Use Scanner Pairing QR — zero mock data!)
    if (showQrJoin) {
        LiveQrScannerScreen(
            onBack = { showQrJoin = false },
            onQrScanned = { payload ->
                // Check if scanned QR is a single-use scanner pairing QR from controller-web
                val paired = tryParseScannerPair(payload)
                if (paired != null) {
                    showQrJoin = false
                    busy = true
                    scope.launch {
                        try {
                            val scannerClient = VenueConnection.parse(payload)?.client() ?: client
                            val res = scannerClient.pairCameraSession(paired.first, paired.second, paired.third)
                            activeScannerArgs = ScannerLaunchArgs(
                                eventId = res.eventId,
                                sessionId = res.sessionId,
                                cameraToken = res.cameraToken,
                                organizerIdToken = null,
                                transport = scannerClient,
                            )
                        } catch (e: Exception) {
                            errorMsg = e.message ?: "Scanner pairing failed"
                        } finally {
                            busy = false
                        }
                    }
                } else {
                    showQrJoin = false
                    when {
                        payload.startsWith("http://") -> errorMsg = "Select Android app on the controller and scan its QR."
                        guestSession != null -> errorMsg = "Exit the current event before joining another."
                        else -> performJoinByCode(payload)
                    }
                }
            },
        )
        return
    }

    // Dedicated OptiCrowd Scanner APK Home Screen (no attendee tabs or join clutter)
    if (BuildConfig.SCANNER_ONLY) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(c.bg)
                .windowInsetsPadding(WindowInsets.statusBars)
                .windowInsetsPadding(WindowInsets.navigationBars),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 18.dp, vertical = 14.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier.size(36.dp).clip(RoundedCornerShape(10.dp)).background(c.brandBrush),
                    ) {
                        Icon(Icons.Rounded.CameraAlt, contentDescription = null, tint = Color.White, modifier = Modifier.size(20.dp))
                    }
                    Column {
                        Text("OptiCrowd Scanner", style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold), color = c.text)
                        Text("AWS · ${AwsConfig.AWS_REGION} · 720p ArUco", fontSize = 11.sp, color = c.textMuted)
                    }
                }
                StatusBadge("Camera Ready", BadgeTone.SUCCESS, showDot = true)
            }

            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 18.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                errorMsg?.let {
                    BentoCard(containerColor = c.errorSoft, modifier = Modifier.fillMaxWidth()) {
                        Text(it, color = c.errorInk, style = MaterialTheme.typography.bodySmall)
                    }
                }
                statusMsg?.let {
                    BentoCard(containerColor = c.successSoft, modifier = Modifier.fillMaxWidth()) {
                        Text(it, color = c.successInk, style = MaterialTheme.typography.bodySmall)
                    }
                }

                BentoCard(modifier = Modifier.fillMaxWidth()) {
                    Text("SPATIAL REGISTRATION CAMERA", style = EyebrowStyle, color = c.primaryInk)
                    Spacer(Modifier.height(6.dp))
                    Text("Optical Crowd Scanner", style = MaterialTheme.typography.headlineMedium, color = c.text)
                    Spacer(Modifier.height(6.dp))
                    Text(
                        "Open the Organizer Controller on your laptop, click Pair Camera Scanner, and scan its QR here. " +
                            "Markers are detected Left → Right on-device and synced automatically when phones move or swap.",
                        style = MaterialTheme.typography.bodySmall,
                        color = c.textSecondary,
                    )
                    Spacer(Modifier.height(16.dp))
                    OptiButton(
                        text = if (busy) "Connecting Scanner…" else "Scan Controller Pairing QR",
                        icon = Icons.Rounded.QrCodeScanner,
                        variant = OptiButtonVariant.GRADIENT,
                        enabled = !busy,
                        onClick = { showQrJoin = true },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                val curOrg = orgSession
                if (curOrg == null) {
                    CognitoAuthCard(
                        eyebrow = "DIRECT ORGANIZER ACCOUNT",
                        title = "Organizer Sign In or Sign Up",
                        subtitle = "Sign in, verify email, or reset password for your Cognito organizer account.",
                        client = client,
                        clientId = AwsConfig.COGNITO_CLIENT_ID,
                        requireOrganizerGroup = true,
                        onAuthenticated = { s ->
                            orgSession = s
                            saveCognitoSessionPrefs(authPrefs, "org", s)
                            errorMsg = null
                            statusMsg = "Organizer signed in as ${s.displayName}"
                        },
                    )
                } else {
                    BentoCard(modifier = Modifier.fillMaxWidth()) {
                        StatusBadge("Organizer Verified · ${curOrg.email}", BadgeTone.SUCCESS, showDot = true)
                        Spacer(Modifier.height(12.dp))
                        OutlinedTextField(
                            value = scannerEventId,
                            onValueChange = { scannerEventId = it.trim() },
                            label = { Text("AWS Event ID") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(12.dp))
                        OptiButton(
                            text = if (busy) "Opening Camera Session…" else "Launch CameraX ArUco Scanner",
                            icon = Icons.Rounded.CameraAlt,
                            variant = OptiButtonVariant.GRADIENT,
                            enabled = !busy && scannerEventId.isNotBlank(),
                            onClick = {
                                busy = true
                                errorMsg = null
                                scope.launch {
                                    try {
                                        val tok = validOrgToken()
                                        val cs = client.openCameraSession(scannerEventId, tok)
                                        val paired = client.pairCameraSession(cs.eventId, cs.sessionId, cs.pairingCode)
                                        activeScannerArgs = ScannerLaunchArgs(
                                            eventId = cs.eventId,
                                            sessionId = cs.sessionId,
                                            cameraToken = paired.cameraToken,
                                            organizerIdToken = tok,
                                        )
                                    } catch (e: Exception) {
                                        errorMsg = e.message ?: "Could not open camera session"
                                    } finally {
                                        busy = false
                                    }
                                }
                            },
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(8.dp))
                        OptiButton(
                            text = "Sign Out",
                            variant = OptiButtonVariant.OUTLINE,
                            onClick = {
                                clearCognitoSessionPrefs(authPrefs, "org")
                                orgSession = null
                            },
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }

                BentoCard(modifier = Modifier.fillMaxWidth()) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(Icons.Rounded.Shield, contentDescription = null, tint = c.successInk, modifier = Modifier.size(18.dp))
                        Text("Privacy & AWS Status", style = MaterialTheme.typography.titleSmall, color = c.text)
                    }
                    Spacer(Modifier.height(6.dp))
                    Text(
                        "Camera frames never leave this phone. Only normalized (u, v) coordinates of detected DICT_4X4_50 markers are synced.",
                        style = MaterialTheme.typography.bodySmall,
                        color = c.textSecondary,
                    )
                    Spacer(Modifier.height(10.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OptiButton(
                            text = "Check AWS Health",
                            icon = Icons.Rounded.Refresh,
                            variant = OptiButtonVariant.OUTLINE,
                            onClick = {
                                healthState = "Checking..."
                                scope.launch {
                                    healthState = if (client.checkHealth()) "AWS API healthy (${AwsConfig.AWS_REGION})" else "AWS API unreachable"
                                }
                            },
                            modifier = Modifier.weight(1f),
                        )
                        OptiButton(
                            text = "Theme",
                            variant = OptiButtonVariant.OUTLINE,
                            onClick = onToggleTheme,
                        )
                    }
                    Spacer(Modifier.height(6.dp))
                    Text(healthState, style = MaterialTheme.typography.bodySmall, color = c.textMuted)
                }
            }
        }
        return
    }

    // Fullscreen Synchronized Light Playback (active ONLY when server authoritative COMMITTED/PLAYING + valid lease)
    val liveSnap = snapshot
    val liveManifest = liveSnap?.manifest
    val activeGuest = guestSession
    val estServerNow = (ClockSync.monotonicNowMs() + clockOffsetMs).toLong()
    val showIsActive = activeGuest != null &&
        clockSynced &&
        !localDisplayExited &&
        appForeground &&
        liveSnap != null &&
        liveManifest != null &&
        (liveSnap.showStatus == "COMMITTED" || liveSnap.showStatus == "PLAYING") &&
        liveSnap.leaseUntilMs != null &&
        estServerNow <= liveSnap.leaseUntilMs + 1_000L &&
        estServerNow < liveManifest.startAtMs + liveManifest.durationMs

    if (showIsActive && activeGuest != null && liveManifest != null && liveSnap != null) {
        val mySlot = liveSnap.slots.firstOrNull { it.participantId == activeGuest.participantId }
        val u = mySlot?.u ?: activeGuest.u
        val v = mySlot?.v ?: activeGuest.v
        val showRescanMarker = rescanRequestedAtMapVersion != null && activeGuest.markerId != null
        LaunchedEffect(liveSnap.authorityEpoch, liveManifest.mapVersion) {
            imuMonitor?.resetStepBaseline()
        }
        LiveFullscreenLightShow(
            manifestData = liveManifest,
            u = u,
            v = v,
            markerId = activeGuest.markerId,
            stepsTaken = stepsTakenCount,
            positionStale = localPositionStale || mySlot?.positionStale == true,
            showRescanMarker = showRescanMarker,
            onToggleRescanMarker = {
                rescanRequestedAtMapVersion = if (showRescanMarker) null else liveSnap.mapVersion
            },
            clockOffsetMs = clockOffsetMs,
            reducedMotion = reducedMotion || liveManifest.reducedMotion,
            lowPower = lowPower,
            onExitShow = {
                rescanRequestedAtMapVersion = null
                localDisplayExited = true
                activeTab = ReleaseTab.SHOW
            },
        )
        return
    }

    // Main 4-Tab Release Shell (Join · Show · Scanner · Settings)
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.bg)
            .windowInsetsPadding(WindowInsets.statusBars)
            .windowInsetsPadding(WindowInsets.navigationBars),
    ) {
        // Minimal Release Header
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 18.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier.size(34.dp).clip(RoundedCornerShape(10.dp)).background(c.brandBrush),
                ) {
                    Icon(Icons.Rounded.AutoAwesome, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
                }
                Column {
                    Text("OptiCrowd", style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold), color = c.text)
                    Text(if (guestClient !== client) "Venue Wi-Fi" else "AWS · ${AwsConfig.AWS_REGION}", fontSize = 10.sp, color = c.textMuted)
                }
            }
            if (activeGuest != null) {
                StatusBadge(
                    label = if (errorMsg == null) "Connected" else "Reconnecting",
                    tone = if (errorMsg == null) BadgeTone.SUCCESS else BadgeTone.CAUTION,
                    showDot = true,
                )
            }
        }

        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 18.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            errorMsg?.let {
                BentoCard(containerColor = c.errorSoft, modifier = Modifier.fillMaxWidth()) {
                    Text(it, color = c.errorInk, style = MaterialTheme.typography.bodySmall)
                }
            }
            statusMsg?.let {
                BentoCard(containerColor = c.successSoft, modifier = Modifier.fillMaxWidth()) {
                    Text(it, color = c.successInk, style = MaterialTheme.typography.bodySmall)
                }
            }

            when (activeTab) {
                ReleaseTab.JOIN -> {
                    if (activeGuest == null) {
                        val curUser = userSession
                        if (curUser != null) {
                            BentoCard(modifier = Modifier.fillMaxWidth()) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    StatusBadge(
                                        label = "${userMe?.displayName ?: curUser.displayName} · Verified",
                                        tone = BadgeTone.SUCCESS,
                                        showDot = true,
                                    )
                                    Text(curUser.email, style = MaterialTheme.typography.bodySmall, color = c.textMuted)
                                }
                                val savedEvents = userMe?.joinedEvents ?: emptyList()
                                if (savedEvents.isNotEmpty()) {
                                    Spacer(Modifier.height(10.dp))
                                    Text("YOUR SAVED EVENTS", style = EyebrowStyle, color = c.textMuted)
                                    Spacer(Modifier.height(6.dp))
                                    savedEvents.take(4).forEach { ev ->
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(vertical = 4.dp)
                                                .clip(RoundedCornerShape(10.dp))
                                                .border(1.dp, c.border, RoundedCornerShape(10.dp))
                                                .clickable(enabled = !busy) { performJoinByCode(ev.joinCode) }
                                                .padding(horizontal = 12.dp, vertical = 10.dp),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Column(modifier = Modifier.weight(1f)) {
                                                Text(ev.eventName, style = MaterialTheme.typography.titleSmall, color = c.text)
                                                Text("Code ${ev.joinCode} · Slot ${ev.slot}", style = MaterialTheme.typography.bodySmall, color = c.textMuted)
                                            }
                                            StatusBadge("Rejoin", BadgeTone.PRIMARY)
                                        }
                                    }
                                }
                            }
                        }

                        BentoCard(modifier = Modifier.fillMaxWidth()) {
                            Text("JOIN LIVE EVENT", style = EyebrowStyle, color = c.primaryInk)
                            Spacer(Modifier.height(6.dp))
                            Text(
                                if (curUser != null) {
                                    "Scan an organizer QR or enter an AWS join code. Joins link directly to your account."
                                } else {
                                    "For Wi-Fi shows, scan the Android app QR on the organizer computer. Enter a code for AWS events."
                                },
                                style = MaterialTheme.typography.bodyMedium,
                                color = c.textSecondary,
                            )
                            Spacer(Modifier.height(14.dp))
                            OptiButton(
                                text = "Scan Event / Scanner QR",
                                icon = Icons.Rounded.QrCodeScanner,
                                variant = OptiButtonVariant.GRADIENT,
                                onClick = { showQrJoin = true },
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Spacer(Modifier.height(12.dp))
                            OutlinedTextField(
                                value = joinCodeInput,
                                onValueChange = { joinCodeInput = it.uppercase().take(24) },
                                label = { Text("Event Join Code") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Spacer(Modifier.height(10.dp))
                            OptiButton(
                                text = if (busy) "Joining Event…" else "Join Event",
                                enabled = !busy,
                                onClick = { performJoinByCode(joinCodeInput) },
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }

                        if (curUser == null) {
                            CognitoAuthCard(
                                eyebrow = "OPTICROWD ACCOUNT",
                                title = "Create Account or Sign In",
                                subtitle = "Sign up with your real email to sync your display name and saved events across devices, or join by code above.",
                                client = client,
                                clientId = AwsConfig.ATTENDEE_CLIENT_ID,
                                requireOrganizerGroup = false,
                                onAuthenticated = { s ->
                                    userSession = s
                                    saveCognitoSessionPrefs(authPrefs, "user", s)
                                    editingDisplayName = s.displayName
                                    errorMsg = null
                                    statusMsg = "Signed in as ${s.displayName}"
                                },
                            )
                        }
                    } else {
                        BentoCard(modifier = Modifier.fillMaxWidth()) {
                            StatusBadge("Joined Live Event", BadgeTone.SUCCESS, showDot = true)
                            Spacer(Modifier.height(8.dp))
                            Text(activeGuest.eventName, style = MaterialTheme.typography.headlineMedium, color = c.text)
                            Text("${activeGuest.venue} · Code ${activeGuest.joinCode}", style = MaterialTheme.typography.bodySmall, color = c.textSecondary)
                            Spacer(Modifier.height(12.dp))
                            Text(
                                "Slot ${activeGuest.slot} · Marker #${activeGuest.markerId ?: "Pending"} · Map v${liveSnap?.mapVersion ?: 1}",
                                style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                                color = c.text,
                            )
                            val mySlotJoin = liveSnap?.slots?.firstOrNull { it.participantId == activeGuest.participantId }
                            val effU = mySlotJoin?.u ?: activeGuest.u
                            val effV = mySlotJoin?.v ?: activeGuest.v
                            val srcLabel = when (mySlotJoin?.mappingSource) {
                                "OPTICAL_PHONE_CAMERA" -> "ArUco Scan"
                                "STEP_IMU_TRACKED" -> "Step Tracked"
                                "WEB_SENSOR_TRACKED" -> "Motion Tracked"
                                "GEO_RELATIVE" -> "Relative Tracked"
                                "ARCORE_VIO" -> "ARCore 6DoF"
                                "MANUAL_GRID", "MANUAL_LIVE" -> "Controller Map"
                                else -> "Origin (0, 0)"
                            }
                            val (joinAnchorU, joinAnchorV) = resolveStepAnchorUv(
                                slot = mySlotJoin?.slot ?: activeGuest.slot,
                                mappingSource = mySlotJoin?.mappingSource,
                                currentU = effU,
                                currentV = effV,
                            )
                            val joinPreviewColor = remember(liveSnap?.manifest, joinAnchorU, joinAnchorV) {
                                previewZoneColor(liveSnap?.manifest, joinAnchorU, joinAnchorV)
                            }
                            Text(
                                "Pos (${"%.2f".format(effU)}, ${"%.2f".format(effV)}) · $srcLabel · $stepsTakenCount steps · ±${clockUncertaintyMs.toInt()} ms",
                                style = MaterialTheme.typography.bodySmall,
                                color = c.textMuted,
                            )
                            Spacer(Modifier.height(6.dp))
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(16.dp)
                                        .clip(RoundedCornerShape(4.dp))
                                        .background(joinPreviewColor)
                                        .border(1.dp, c.border, RoundedCornerShape(4.dp)),
                                )
                                Text(
                                    "Live Zone Color · Walk to update mini-map & color",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = c.textSecondary,
                                )
                            }
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && !motionPermGranted) {
                                Spacer(Modifier.height(8.dp))
                                OptiButton(
                                    text = "Enable Hardware Step Sensor",
                                    variant = OptiButtonVariant.OUTLINE,
                                    onClick = { motionPermissionLauncher.launch(Manifest.permission.ACTIVITY_RECOGNITION) },
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                            Text(
                                "Motion: ${if (localPositionStale || mySlotJoin?.positionStale == true) "Moved — Rescan/Update Suggested" else liveMotionState.name.lowercase().replaceFirstChar { it.uppercase() }} · ${arStatusState.statusLabel}",
                                style = MaterialTheme.typography.bodySmall,
                                color = if (localPositionStale || mySlotJoin?.positionStale == true) c.cautionInk else c.textMuted,
                            )
                            Spacer(Modifier.height(14.dp))
                            OptiButton("Open Marker / Show Screen", onClick = { activeTab = ReleaseTab.SHOW }, modifier = Modifier.fillMaxWidth())
                            Spacer(Modifier.height(8.dp))
                            OptiButton(
                                text = "Leave Event Permanently",
                                icon = Icons.Rounded.Logout,
                                variant = OptiButtonVariant.OUTLINE,
                                onClick = performPermanentExit,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }
                }

                ReleaseTab.SHOW -> {
                    if (activeGuest == null) {
                        BentoCard(modifier = Modifier.fillMaxWidth()) {
                            Text("No Active Event", style = MaterialTheme.typography.titleLarge, color = c.text)
                            Spacer(Modifier.height(6.dp))
                            Text("Join an event first to display your unique ArUco marker and receive live lighting cues.", color = c.textSecondary)
                            Spacer(Modifier.height(12.dp))
                            OptiButton("Go to Join Event", onClick = { activeTab = ReleaseTab.JOIN }, modifier = Modifier.fillMaxWidth())
                        }
                    } else {
                        val markerId = activeGuest.markerId
                        if (markerId != null) {
                            // Keep screen awake while showing ArUco marker so scanner can read reliably
                            DisposableEffect(Unit) {
                                val w = (context as? ComponentActivity)?.window
                                w?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                                onDispose { w?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
                            }
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(OptiCrowdRadius.Lg))
                                    .background(Color.White)
                                    .padding(24.dp),
                            ) {
                                StatusBadge(
                                    label = when (liveSnap?.showStatus) {
                                        "PREPARED" -> "Ready — waiting for start cue"
                                        "STOPPED" -> "Show stopped"
                                        else -> "Hold phone facing organizer camera"
                                    },
                                    tone = if (liveSnap?.showStatus == "PREPARED") BadgeTone.SUCCESS else BadgeTone.PRIMARY,
                                    showDot = true,
                                )
                                Spacer(Modifier.height(16.dp))
                                val grid = remember(markerId) { ArucoDict4x4_50.getGrid(markerId) }
                                Box(modifier = Modifier.background(Color.White).padding(20.dp).size(236.dp)) {
                                    Canvas(modifier = Modifier.fillMaxSize()) {
                                        val cell = size.width / 6f
                                        for (r in 0 until 6) {
                                            for (col in 0 until 6) {
                                                val isBorder = r == 0 || r == 5 || col == 0 || col == 5
                                                val isBlack = isBorder || grid[r - 1][col - 1] == 1
                                                drawRect(
                                                    color = if (isBlack) Color.Black else Color.White,
                                                    topLeft = Offset(col * cell, r * cell),
                                                    size = Size(cell + 0.5f, cell + 0.5f),
                                                )
                                            }
                                        }
                                    }
                                }
                                Spacer(Modifier.height(12.dp))
                                Text(
                                    "MARKER #$markerId · DICT_4X4_50",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 13.sp,
                                    color = Color(0xFF1D1412),
                                )
                                val showMySlot = liveSnap?.slots?.firstOrNull { it.participantId == activeGuest.participantId }
                                val showEffU = showMySlot?.u ?: activeGuest.u
                                val showEffV = showMySlot?.v ?: activeGuest.v
                                val (showPreviewU, showPreviewV) = resolveStepAnchorUv(
                                    slot = showMySlot?.slot ?: activeGuest.slot,
                                    mappingSource = showMySlot?.mappingSource,
                                    currentU = showEffU,
                                    currentV = showEffV,
                                )
                                val showPreviewColor = remember(liveSnap?.manifest, showPreviewU, showPreviewV) {
                                    previewZoneColor(liveSnap?.manifest, showPreviewU, showPreviewV)
                                }
                                Text(
                                    "Slot ${activeGuest.slot} · Map v${liveSnap?.mapVersion ?: 1} · Pos (${"%.2f".format(showEffU)}, ${"%.2f".format(showEffV)}) · $stepsTakenCount steps",
                                    fontSize = 12.sp,
                                    color = Color(0xFF695751),
                                )
                                Spacer(Modifier.height(6.dp))
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(16.dp)
                                            .clip(RoundedCornerShape(4.dp))
                                            .background(showPreviewColor)
                                            .border(1.dp, Color(0x33000000), RoundedCornerShape(4.dp)),
                                    )
                                    Text(
                                        "Live Zone Color Preview",
                                        fontSize = 11.sp,
                                        color = Color(0xFF52525B),
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                }
                                if (localPositionStale || showMySlot?.positionStale == true) {
                                    Text(
                                        "Movement detected — hold marker toward scanner or adjust on controller",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = Color(0xFFB45309),
                                    )
                                }
                            }
                        } else {
                            BentoCard(modifier = Modifier.fillMaxWidth()) {
                                Text("Waiting for marker assignment…", color = c.textSecondary)
                            }
                        }
                        OptiButton(
                            text = "Exit Event",
                            icon = Icons.Rounded.Close,
                            variant = OptiButtonVariant.OUTLINE,
                            onClick = performPermanentExit,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }

                ReleaseTab.SCANNER -> {
                    OptiButton(
                        text = "Scan Controller Pairing QR",
                        icon = Icons.Rounded.QrCodeScanner,
                        enabled = !busy,
                        onClick = { showQrJoin = true },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(12.dp))
                    val curOrg = orgSession
                    if (curOrg != null && scannerEventId == "evt_winter_hacks_2027" && activeGuest != null) {
                        LaunchedEffect(activeGuest.eventId) {
                            scannerEventId = activeGuest.eventId
                        }
                    }
                    if (curOrg == null) {
                        CognitoAuthCard(
                            eyebrow = "AUTHORIZED ORGANIZER SCANNER",
                            title = "Organizer Sign In or Sign Up",
                            subtitle = "Authenticate with your Cognito organizer account to launch the CameraX ArUco scanner on AWS.",
                            client = client,
                            clientId = AwsConfig.COGNITO_CLIENT_ID,
                            requireOrganizerGroup = true,
                            onAuthenticated = { s ->
                                orgSession = s
                                saveCognitoSessionPrefs(authPrefs, "org", s)
                                errorMsg = null
                                statusMsg = "Organizer verified as ${s.displayName}"
                            },
                        )
                        Spacer(Modifier.height(10.dp))
                        OptiButton(
                            text = "Or Scan Controller Pairing QR",
                            icon = Icons.Rounded.QrCodeScanner,
                            variant = OptiButtonVariant.OUTLINE,
                            onClick = { showQrJoin = true },
                            modifier = Modifier.fillMaxWidth(),
                        )
                    } else {
                        BentoCard(modifier = Modifier.fillMaxWidth()) {
                            StatusBadge("Organizer Verified · ${curOrg.email}", BadgeTone.SUCCESS, showDot = true)
                            Spacer(Modifier.height(12.dp))
                            OutlinedTextField(
                                value = scannerEventId,
                                onValueChange = { scannerEventId = it.trim() },
                                label = { Text("AWS Event ID") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Spacer(Modifier.height(12.dp))
                            OptiButton(
                                text = if (busy) "Opening Camera Session…" else "Launch CameraX ArUco Scanner",
                                icon = Icons.Rounded.CameraAlt,
                                variant = OptiButtonVariant.GRADIENT,
                                enabled = !busy && scannerEventId.isNotBlank(),
                                onClick = {
                                    busy = true
                                    errorMsg = null
                                    scope.launch {
                                        try {
                                            val tok = validOrgToken()
                                            val cs = client.openCameraSession(scannerEventId, tok)
                                            val paired = client.pairCameraSession(cs.eventId, cs.sessionId, cs.pairingCode)
                                            activeScannerArgs = ScannerLaunchArgs(
                                                eventId = cs.eventId,
                                                sessionId = cs.sessionId,
                                                cameraToken = paired.cameraToken,
                                                organizerIdToken = tok,
                                            )
                                        } catch (e: Exception) {
                                            errorMsg = e.message ?: "Could not open camera session"
                                        } finally {
                                            busy = false
                                        }
                                    }
                                },
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Spacer(Modifier.height(8.dp))
                            OptiButton(
                                text = "Sign Out",
                                variant = OptiButtonVariant.OUTLINE,
                                onClick = {
                                    clearCognitoSessionPrefs(authPrefs, "org")
                                    orgSession = null
                                },
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }
                }

                ReleaseTab.SETTINGS -> {
                    val curUser = userSession
                    if (curUser != null) {
                        BentoCard(modifier = Modifier.fillMaxWidth()) {
                            Text("OPTICROWD ACCOUNT", style = EyebrowStyle, color = c.primaryInk)
                            Spacer(Modifier.height(8.dp))
                            StatusBadge(curUser.email, BadgeTone.SUCCESS, showDot = true)
                            Spacer(Modifier.height(10.dp))
                            OutlinedTextField(
                                value = editingDisplayName,
                                onValueChange = { editingDisplayName = it.take(32) },
                                label = { Text("Display Name") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Spacer(Modifier.height(10.dp))
                            OptiButton(
                                text = if (userProfileBusy) "Saving Profile…" else "Save Display Name",
                                enabled = !userProfileBusy && editingDisplayName.trim().length >= 2,
                                onClick = {
                                    userProfileBusy = true
                                    errorMsg = null
                                    scope.launch {
                                        try {
                                            val tok = validUserToken()
                                            val savedName = client.updateMyDisplayName(tok, editingDisplayName)
                                            val updatedSess = curUser.copy(displayName = savedName)
                                            userSession = updatedSess
                                            saveCognitoSessionPrefs(authPrefs, "user", updatedSess)
                                            userMe = userMe?.copy(displayName = savedName) ?: client.fetchMe(tok)
                                            statusMsg = "Saved display name: $savedName"
                                        } catch (e: Exception) {
                                            errorMsg = e.message ?: "Could not update profile"
                                        } finally {
                                            userProfileBusy = false
                                        }
                                    }
                                },
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Spacer(Modifier.height(8.dp))
                            OptiButton(
                                text = "Sign Out",
                                icon = Icons.Rounded.Logout,
                                variant = OptiButtonVariant.OUTLINE,
                                onClick = {
                                    clearCognitoSessionPrefs(authPrefs, "user")
                                    userSession = null
                                    userMe = null
                                    editingDisplayName = ""
                                    statusMsg = "Signed out."
                                },
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    } else {
                        CognitoAuthCard(
                            eyebrow = "OPTICROWD ACCOUNT",
                            title = "Create Account or Sign In",
                            subtitle = "Save your profile display name and linked events with Amazon Cognito.",
                            client = client,
                            clientId = AwsConfig.ATTENDEE_CLIENT_ID,
                            requireOrganizerGroup = false,
                            onAuthenticated = { s ->
                                userSession = s
                                saveCognitoSessionPrefs(authPrefs, "user", s)
                                editingDisplayName = s.displayName
                                errorMsg = null
                                statusMsg = "Signed in as ${s.displayName}"
                            },
                        )
                    }
                    BentoCard(modifier = Modifier.fillMaxWidth()) {
                        Text("DISPLAY & SAFETY", style = EyebrowStyle, color = c.textMuted)
                        Spacer(Modifier.height(10.dp))
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Text("Reduced Motion (calm transitions)", color = c.text, style = MaterialTheme.typography.bodyMedium)
                            Switch(checked = reducedMotion, onCheckedChange = onReducedMotionChange)
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Text("Low-Power OLED Night", color = c.text, style = MaterialTheme.typography.bodyMedium)
                            Switch(checked = lowPower, onCheckedChange = onLowPowerChange)
                        }
                        Spacer(Modifier.height(8.dp))
                        OptiButton("Toggle Day / Night Theme", variant = OptiButtonVariant.OUTLINE, onClick = onToggleTheme, modifier = Modifier.fillMaxWidth())
                    }
                    BentoCard(modifier = Modifier.fillMaxWidth()) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Icon(Icons.Rounded.Shield, contentDescription = null, tint = c.successInk, modifier = Modifier.size(18.dp))
                            Text("Privacy & Service Health", style = MaterialTheme.typography.titleSmall, color = c.text)
                        }
                        Spacer(Modifier.height(6.dp))
                        Text(
                            "OptiCrowd never collects GPS location, IMEI, MAC addresses, camera video, or audience photos.",
                            style = MaterialTheme.typography.bodySmall,
                            color = c.textSecondary,
                        )
                        Spacer(Modifier.height(10.dp))
                        OptiButton(
                            text = "Check AWS Health",
                            icon = Icons.Rounded.Refresh,
                            variant = OptiButtonVariant.OUTLINE,
                            onClick = {
                                healthState = "Checking..."
                                scope.launch {
                                    healthState = if (client.checkHealth()) "AWS API healthy (${AwsConfig.AWS_REGION})" else "AWS API unreachable"
                                }
                            },
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(6.dp))
                        Text(healthState, style = MaterialTheme.typography.bodySmall, color = c.textMuted)
                    }
                }
            }
        }

        // Clean 4-item Release Navigation Bar (Zero unfinished commerce tabs)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(c.surface)
                .border(1.dp, c.border)
                .padding(vertical = 8.dp),
            horizontalArrangement = Arrangement.SpaceEvenly,
        ) {
            listOf(
                ReleaseTab.JOIN to ("Join" to Icons.Rounded.QrCodeScanner),
                ReleaseTab.SHOW to ("Show" to Icons.Rounded.AutoAwesome),
                ReleaseTab.SCANNER to ("Scanner" to Icons.Rounded.CameraAlt),
                ReleaseTab.SETTINGS to ("Settings" to Icons.Rounded.Settings),
            ).forEach { (tab, pair) ->
                val selected = activeTab == tab
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier
                        .clip(RoundedCornerShape(12.dp))
                        .clickable { activeTab = tab }
                        .padding(horizontal = 16.dp, vertical = 6.dp),
                ) {
                    Icon(pair.second, contentDescription = pair.first, tint = if (selected) c.primary else c.textMuted, modifier = Modifier.size(22.dp))
                    Text(pair.first, fontSize = 11.sp, fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium, color = if (selected) c.primary else c.textMuted)
                }
            }
        }
    }
}

@Composable
private fun LiveFullscreenLightShow(
    manifestData: com.opticrowd.mobile.core.sync.LiveManifestData,
    u: Double,
    v: Double,
    markerId: Int?,
    stepsTaken: Int = 0,
    positionStale: Boolean,
    showRescanMarker: Boolean,
    onToggleRescanMarker: () -> Unit,
    clockOffsetMs: Double,
    reducedMotion: Boolean,
    lowPower: Boolean,
    onExitShow: () -> Unit,
) {
    val context = LocalContext.current
    var nowMs by remember { mutableLongStateOf((ClockSync.monotonicNowMs() + clockOffsetMs).toLong()) }

    DisposableEffect(Unit) {
        val window = (context as? ComponentActivity)?.window
        window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        onDispose { window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
    }

    LaunchedEffect(manifestData.authorityEpoch, lowPower) {
        val frameDelay = if (lowPower) 200L else 66L
        while (true) {
            nowMs = (ClockSync.monotonicNowMs() + clockOffsetMs).toLong()
            delay(frameDelay)
        }
    }

    val coreManifest = remember(manifestData) {
        val effect = try { EffectType.valueOf(manifestData.effect) } catch (_: Exception) { EffectType.WAVE }
        ShowManifest(
            schemaVersion = "1.1",
            eventId = manifestData.eventId,
            showVersion = manifestData.showVersion,
            mapVersion = manifestData.mapVersion,
            title = manifestData.title,
            status = ShowStatus.COMMITTED,
            authorityEpoch = manifestData.authorityEpoch,
            startAtMs = manifestData.startAtMs,
            durationMs = manifestData.durationMs,
            leaseUntilMs = manifestData.leaseUntilMs,
            timeline = listOf(
                ShowTimelineStep(
                    id = "live_step",
                    effect = effect,
                    offsetMs = 0L,
                    durationMs = manifestData.durationMs,
                    transitionInMs = 800L,
                    palette = manifestData.paletteHex,
                    parameters = com.opticrowd.mobile.core.contracts.EffectParameters(
                        speedHz = manifestData.speedHz,
                        directionDeg = manifestData.directionDeg,
                        originU = manifestData.originU,
                        originV = manifestData.originV,
                        seed = manifestData.seed,
                        countdownFrom = manifestData.countdownFrom,
                    ),
                )
            ),
            safetyProfile = SafetyProfile(
                maxBrightness = manifestData.maxBrightness,
                maxTransitionHz = 1.5,
                reducedMotion = reducedMotion,
            ),
            requiresHumanApproval = false,
        )
    }

    val countingDown = nowMs < manifestData.startAtMs
    val bgColor = if (countingDown) {
        SafeStandbyBlue
    } else {
        val eval = PresetRenderer.evaluateShowManifestAtTime(
            manifest = coreManifest,
            u = u,
            v = v,
            estimatedServerNowMs = nowMs,
            options = RenderOptions(
                reducedMotion = reducedMotion,
                safetyProfile = coreManifest.safetyProfile.copy(
                    maxBrightness = if (lowPower) minOf(0.55, manifestData.maxBrightness) else manifestData.maxBrightness,
                ),
            ),
        )
        Color(eval.color.r, eval.color.g, eval.color.b)
    }

    val animatedBg by animateColorAsState(
        targetValue = bgColor,
        animationSpec = tween(durationMillis = if (reducedMotion) 400 else 220),
        label = "liveShowBg",
    )

    if (showRescanMarker && markerId != null) {
        val grid = remember(markerId) { ArucoDict4x4_50.getGrid(markerId) }
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.White)
                .windowInsetsPadding(WindowInsets.statusBars)
                .windowInsetsPadding(WindowInsets.navigationBars)
                .padding(24.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            StatusBadge("Hold facing OptiCrowd Scanner", BadgeTone.PRIMARY, showDot = true)
            Spacer(Modifier.height(18.dp))
            Box(modifier = Modifier.background(Color.White).padding(22.dp).size(248.dp)) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val cell = size.width / 6f
                    for (r in 0 until 6) {
                        for (col in 0 until 6) {
                            val isBorder = r == 0 || r == 5 || col == 0 || col == 5
                            val isBlack = isBorder || grid[r - 1][col - 1] == 1
                            drawRect(
                                color = if (isBlack) Color.Black else Color.White,
                                topLeft = Offset(col * cell, r * cell),
                                size = Size(cell + 0.5f, cell + 0.5f),
                            )
                        }
                    }
                }
            }
            Spacer(Modifier.height(16.dp))
            Text("MARKER #$markerId · DICT_4X4_50", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = Color(0xFF1D1412))
            Spacer(Modifier.height(4.dp))
            Text(
                "Current Pos (${"%.2f".format(u)}, ${"%.2f".format(v)}) · Map v${manifestData.mapVersion}\nResumes light show automatically once scanned",
                fontSize = 12.sp,
                color = Color(0xFF52525B),
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(22.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(Color(0xFF111827))
                        .clickable(onClick = onToggleRescanMarker)
                        .padding(horizontal = 20.dp, vertical = 12.dp),
                ) {
                    Text("Resume Colors", color = Color.White, fontWeight = FontWeight.SemiBold)
                }
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .border(1.5.dp, Color(0xFF111827), RoundedCornerShape(999.dp))
                        .clickable(onClick = onExitShow)
                        .padding(horizontal = 18.dp, vertical = 12.dp),
                ) {
                    Text("Exit Show", color = Color(0xFF111827), fontWeight = FontWeight.SemiBold)
                }
            }
        }
        return
    }

    Box(modifier = Modifier.fillMaxSize().background(animatedBg)) {
        if (countingDown) {
            val secLeft = ((manifestData.startAtMs - nowMs) / 1000.0).coerceAtLeast(0.0)
            Column(
                modifier = Modifier.align(Alignment.Center),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text("STARTING IN", style = EyebrowStyle, color = Color.White.copy(alpha = 0.72f))
                Text("${"%.1f".format(secLeft)}s", fontSize = 48.sp, fontWeight = FontWeight.Bold, color = Color.White)
            }
        }
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .windowInsetsPadding(WindowInsets.navigationBars)
                .padding(bottom = 20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                "Pos (${"%.2f".format(u)}, ${"%.2f".format(v)}) · ${stepsTaken} steps · Map v${manifestData.mapVersion}",
                color = Color.White.copy(alpha = 0.9f),
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color(0x66000000))
                    .padding(horizontal = 12.dp, vertical = 4.dp),
            )
            // Always-accessible local Exit Show + live Optical Re-scan marker toggle
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                if (markerId != null) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(if (positionStale) Color(0xD9B45309) else Color(0x99000000))
                            .clickable(onClick = onToggleRescanMarker)
                            .padding(horizontal = 18.dp, vertical = 12.dp),
                    ) {
                        Text(
                            if (positionStale) "Moved · Re-scan" else "Re-scan Pos",
                            color = Color.White,
                            fontWeight = FontWeight.SemiBold,
                            textAlign = TextAlign.Center,
                        )
                    }
                }
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(Color(0x99000000))
                        .clickable(onClick = onExitShow)
                        .padding(horizontal = 24.dp, vertical = 12.dp),
                ) {
                    Text("Exit Show", color = Color.White, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
                }
            }
        }
    }
}

private data class PendingStepPose(
    val session: LiveGuestSession,
    val u: Double,
    val v: Double,
    val seq: Int,
    val arCapability: String,
    val stepCountSnapshot: Int,
)

private fun previewZoneColor(
    manifest: com.opticrowd.mobile.core.sync.LiveManifestData?,
    u: Double,
    v: Double,
): Color {
    val effect = manifest?.effect?.let {
        try { EffectType.valueOf(it) } catch (_: Exception) { EffectType.STAGE_ZONES }
    } ?: EffectType.STAGE_ZONES
    val palette = manifest?.paletteHex?.takeIf { it.isNotEmpty() } ?: listOf("#0E2447", "#3B82F6", "#FF6848")
    val step = ShowTimelineStep(
        id = "preview_step",
        effect = effect,
        offsetMs = 0L,
        durationMs = 60_000L,
        transitionInMs = 0L,
        palette = palette,
        parameters = com.opticrowd.mobile.core.contracts.EffectParameters(
            speedHz = manifest?.speedHz ?: 0.25,
            directionDeg = manifest?.directionDeg ?: 35.0,
            originU = manifest?.originU ?: 0.5,
            originV = manifest?.originV ?: 0.5,
            seed = manifest?.seed ?: 2027,
            countdownFrom = manifest?.countdownFrom ?: 5,
        ),
    )
    val eval = PresetRenderer.evaluateEffectColor(
        step = step,
        rawU = u,
        rawV = v,
        elapsedMs = 1_500L,
        options = RenderOptions(safetyProfile = SafetyProfile()),
    )
    return Color(eval.r, eval.g, eval.b)
}

private data class ScannerLaunchArgs(
    val eventId: String,
    val sessionId: String,
    val cameraToken: String,
    val organizerIdToken: String?,
    val transport: AwsLiveClient? = null,
)

private fun extractJoinCode(raw: String): String {
    val s = raw.trim()
    try {
        if (s.startsWith("{")) {
            val o = JSONObject(s)
            val code = o.optString("code", o.optString("joinCode", ""))
            if (code.isNotBlank()) return code.trim().uppercase()
        }
    } catch (_: Exception) {}
    val codeParam = Regex("[?&]code=([A-Za-z0-9_-]{3,24})").find(s)?.groupValues?.get(1)
    if (!codeParam.isNullOrBlank()) return codeParam.uppercase()
    return s.uppercase().replace(Regex("[^A-Z0-9_-]"), "")
}

private fun tryParseScannerPair(raw: String): Triple<String, String, String>? = try {
    if (!raw.trim().startsWith("{")) null
    else {
        val o = JSONObject(raw.trim())
        if (o.optString("type") == "opticrowd_scanner_pair") {
            Triple(o.getString("eventId"), o.getString("sessionId"), o.getString("pairingCode"))
        } else null
    }
} catch (_: Exception) {
    null
}

private fun saveGuestSession(prefs: android.content.SharedPreferences, s: LiveGuestSession, venue: VenueConnection?) {
    prefs.edit()
        .putString("venueConnection", venue?.asJson())
        .putString("eventId", s.eventId)
        .putString("joinCode", s.joinCode)
        .putString("eventName", s.eventName)
        .putString("venue", s.venue)
        .putString("participantId", s.participantId)
        .putString("guestToken", s.guestToken)
        .putInt("markerId", s.markerId ?: -1)
        .putString("slot", s.slot)
        .putString("label", s.label)
        .putFloat("u", s.u.toFloat())
        .putFloat("v", s.v.toFloat())
        .putString("zoneId", s.zoneId)
        .apply()
}

private fun loadGuestSession(prefs: android.content.SharedPreferences): LiveGuestSession? {
    val eid = prefs.getString("eventId", null) ?: return null
    val tok = prefs.getString("guestToken", null) ?: return null
    val pid = prefs.getString("participantId", null) ?: return null
    val marker = prefs.getInt("markerId", -1)
    return LiveGuestSession(
        eventId = eid,
        joinCode = prefs.getString("joinCode", "") ?: "",
        eventName = prefs.getString("eventName", "OptiCrowd Event") ?: "OptiCrowd Event",
        venue = prefs.getString("venue", "") ?: "",
        participantId = pid,
        guestToken = tok,
        markerId = if (marker >= 0) marker else null,
        slot = prefs.getString("slot", "TL") ?: "TL",
        label = prefs.getString("label", "") ?: "",
        u = prefs.getFloat("u", 0.0f).toDouble(),
        v = prefs.getFloat("v", 0.0f).toDouble(),
        zoneId = prefs.getString("zoneId", "ZONE_A") ?: "ZONE_A",
    )
}

private fun clearGuestSession(prefs: android.content.SharedPreferences) {
    prefs.edit()
        .remove("venueConnection")
        .remove("eventId")
        .remove("joinCode")
        .remove("eventName")
        .remove("venue")
        .remove("participantId")
        .remove("guestToken")
        .remove("markerId")
        .remove("slot")
        .remove("label")
        .remove("u")
        .remove("v")
        .remove("zoneId")
        .apply()
}

@androidx.annotation.OptIn(androidx.camera.core.ExperimentalGetImage::class)
@Composable
private fun LiveQrScannerScreen(
    onBack: () -> Unit,
    onQrScanned: (String) -> Unit,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var hasPerm by remember {
        mutableStateOf(
            androidx.core.content.ContextCompat.checkSelfPermission(
                context,
                android.Manifest.permission.CAMERA,
            ) == android.content.pm.PackageManager.PERMISSION_GRANTED
        )
    }
    val launcher = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.RequestPermission()
    ) { granted -> hasPerm = granted }
    var handled by remember { mutableStateOf(false) }
    val executor = remember { java.util.concurrent.Executors.newSingleThreadExecutor() }
    val scanner = remember {
        val opts = com.google.mlkit.vision.barcode.BarcodeScannerOptions.Builder()
            .setBarcodeFormats(com.google.mlkit.vision.barcode.common.Barcode.FORMAT_QR_CODE)
            .build()
        com.google.mlkit.vision.barcode.BarcodeScanning.getClient(opts)
    }

    LaunchedEffect(Unit) {
        if (!hasPerm) launcher.launch(android.Manifest.permission.CAMERA)
    }
    DisposableEffect(Unit) {
        onDispose {
            scanner.close()
            executor.shutdownNow()
        }
    }

    Box(modifier = Modifier.fillMaxSize().background(Color(0xFF09132B))) {
        if (hasPerm) {
            val previewView = remember { androidx.camera.view.PreviewView(context) }
            DisposableEffect(lifecycleOwner) {
                val future = androidx.camera.lifecycle.ProcessCameraProvider.getInstance(context)
                var analysis: androidx.camera.core.ImageAnalysis? = null
                future.addListener({
                    val provider = future.get()
                    val preview = androidx.camera.core.Preview.Builder().build().also {
                        it.setSurfaceProvider(previewView.surfaceProvider)
                    }
                    analysis = androidx.camera.core.ImageAnalysis.Builder()
                        .setTargetResolution(android.util.Size(1280, 720))
                        .setBackpressureStrategy(androidx.camera.core.ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                        .build()
                        .also { ia ->
                            ia.setAnalyzer(executor) { proxy ->
                                val mediaImage = proxy.image
                                if (mediaImage != null && !handled) {
                                    val img = com.google.mlkit.vision.common.InputImage.fromMediaImage(
                                        mediaImage,
                                        proxy.imageInfo.rotationDegrees,
                                    )
                                    scanner.process(img)
                                        .addOnSuccessListener { codes ->
                                            val v = codes.firstOrNull()?.rawValue
                                            if (!v.isNullOrBlank() && !handled) {
                                                handled = true
                                                onQrScanned(v)
                                            }
                                        }
                                        .addOnCompleteListener { proxy.close() }
                                } else {
                                    proxy.close()
                                }
                            }
                        }
                    try {
                        provider.unbindAll()
                        provider.bindToLifecycle(
                            lifecycleOwner,
                            androidx.camera.core.CameraSelector.DEFAULT_BACK_CAMERA,
                            preview,
                            analysis,
                        )
                    } catch (_: Exception) {}
                }, androidx.core.content.ContextCompat.getMainExecutor(context))
                onDispose {
                    analysis?.clearAnalyzer()
                    try { future.get().unbindAll() } catch (_: Exception) {}
                }
            }
            androidx.compose.ui.viewinterop.AndroidView(factory = { previewView }, modifier = Modifier.fillMaxSize())
        } else {
            Column(
                modifier = Modifier.align(Alignment.Center).padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text("Allow camera permission to scan QR code.", color = Color.White, textAlign = TextAlign.Center)
                Spacer(Modifier.height(12.dp))
                OptiButton("Grant Camera", onClick = { launcher.launch(android.Manifest.permission.CAMERA) })
            }
        }
        Row(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .windowInsetsPadding(WindowInsets.statusBars)
                .padding(16.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                "Scan Event or Scanner Pairing QR",
                color = Color.White,
                fontWeight = FontWeight.Bold,
                modifier = Modifier
                    .clip(RoundedCornerShape(10.dp))
                    .background(Color(0xAA09132B))
                    .padding(horizontal = 12.dp, vertical = 6.dp),
            )
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color(0xAA09132B))
                    .clickable(onClick = onBack)
                    .padding(10.dp),
            ) {
                Icon(Icons.Rounded.Close, contentDescription = "Close", tint = Color.White)
            }
        }
    }
}
