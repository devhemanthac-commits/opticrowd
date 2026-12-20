package com.opticrowd.mobile.ui.screens

import android.content.Context
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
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
import androidx.compose.material.icons.rounded.Event
import androidx.compose.material.icons.rounded.Logout
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.Palette
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.QrCode2
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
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
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.opticrowd.mobile.core.config.AwsConfig
import com.opticrowd.mobile.core.contracts.EffectParameters
import com.opticrowd.mobile.core.contracts.EffectType
import com.opticrowd.mobile.core.contracts.SafetyProfile
import com.opticrowd.mobile.core.contracts.ShowManifest
import com.opticrowd.mobile.core.contracts.ShowStatus
import com.opticrowd.mobile.core.contracts.ShowTimelineStep
import com.opticrowd.mobile.core.renderer.PresetRenderer
import com.opticrowd.mobile.core.renderer.RenderOptions
import com.opticrowd.mobile.core.sync.AwsLiveClient
import com.opticrowd.mobile.core.sync.CognitoOrganizerSession
import com.opticrowd.mobile.core.sync.LiveSnapshot
import com.opticrowd.mobile.core.sync.OrganizerEventSummary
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
import com.opticrowd.mobile.util.QrCodeGenerator
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject
import kotlin.math.roundToInt
import kotlin.random.Random

private enum class OrganizerTab { EVENTS, STAGE, SHOW }

private const val ORG_PREFS_NAME = "opticrowd_organizer_session_v1"

private data class OrgScannerLaunch(
    val eventId: String,
    val sessionId: String,
    val cameraToken: String,
    val idToken: String,
)

private val ORG_PRESETS = listOf(
    "STAGE_ZONES" to "Color Zones",
    "CORNER_SPECTRUM" to "4-Corner Hue",
    "WAVE" to "Wave",
    "RAINBOW" to "Rainbow",
    "GRADIENT" to "Gradient",
    "SPLIT_LR" to "Split L/R",
    "RADIAL_SPOTLIGHT" to "Spotlight",
    "SOLID" to "Solid",
)

private val ORG_PALETTES = listOf(
    "Blue / Coral" to listOf("#0E2447", "#3B82F6", "#FF6848"),
    "Arctic" to listOf("#0E2447", "#3B82F6", "#7DD3FC"),
    "Sunset" to listOf("#1A1014", "#D93B25", "#FBBF49"),
    "Emerald" to listOf("#062018", "#3CDCA8", "#D1FAE5"),
)

@Composable
fun OrganizerAwsApp(
    onToggleTheme: () -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val scope = rememberCoroutineScope()
    val client = remember { AwsLiveClient() }
    val prefs = remember { context.getSharedPreferences(ORG_PREFS_NAME, Context.MODE_PRIVATE) }

    var session by remember { mutableStateOf(loadCognitoSessionPrefs(prefs, "org")) }
    var activeTab by remember { mutableStateOf(OrganizerTab.EVENTS) }
    var appForeground by remember { mutableStateOf(true) }

    var myEvents by remember { mutableStateOf<List<OrganizerEventSummary>>(emptyList()) }
    var selectedEventId by remember { mutableStateOf("") }
    var snapshot by remember { mutableStateOf<LiveSnapshot?>(null) }
    var newEventName by remember { mutableStateOf("") }
    var newEventVenue by remember { mutableStateOf("Main Stage") }
    var newEventCode by remember { mutableStateOf(Random.nextInt(100000, 999999).toString()) }
    var qrForBrowser by remember { mutableStateOf(false) }

    var selectedEffect by remember { mutableStateOf("STAGE_ZONES") }
    var selectedPaletteIdx by remember { mutableStateOf(0) }
    var selectedPidForMove by remember { mutableStateOf<String?>(null) }
    var activeScanner by remember { mutableStateOf<OrgScannerLaunch?>(null) }
    var nowMs by remember { mutableLongStateOf(System.currentTimeMillis()) }

    var busy by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var statusMsg by remember { mutableStateOf<String?>(null) }

    suspend fun validToken(): String {
        val cur = session ?: throw IllegalStateException("Sign in as an organizer first.")
        if (cur.expiresAtMs - System.currentTimeMillis() > 60_000L) return cur.idToken
        val refreshed = client.refreshCognitoSession(cur, AwsConfig.COGNITO_CLIENT_ID)
        session = refreshed
        saveCognitoSessionPrefs(prefs, "org", refreshed)
        return refreshed.idToken
    }

    suspend fun refreshEventList() {
        val tok = validToken()
        myEvents = client.listOrganizerEvents(tok)
    }

    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, ev ->
            appForeground = when (ev) {
                Lifecycle.Event.ON_RESUME -> true
                Lifecycle.Event.ON_PAUSE, Lifecycle.Event.ON_STOP -> false
                else -> appForeground
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    // Load organizer's owned events on sign-in
    LaunchedEffect(session?.sub) {
        if (session != null) {
            runCatching { refreshEventList() }
        } else {
            myEvents = emptyList()
            snapshot = null
        }
    }

    // High-frequency live stage mini-map polling (450ms sequential)
    LaunchedEffect(session?.sub, selectedEventId, appForeground) {
        if (session == null || selectedEventId.isBlank() || !appForeground) return@LaunchedEffect
        while (appForeground && session != null && selectedEventId.isNotBlank()) {
            runCatching {
                val tok = validToken()
                snapshot = client.fetchOrganizerSnapshot(selectedEventId, tok)
            }.onFailure { err ->
                if (err is com.opticrowd.mobile.core.sync.AwsApiException && (err.statusCode == 401 || err.statusCode == 403)) {
                    errorMsg = err.message
                }
            }
            delay(450L)
        }
    }

    // Animate canvas preview smoothly when active
    LaunchedEffect(snapshot?.eventId, snapshot?.showStatus, appForeground) {
        if (snapshot == null || !appForeground) return@LaunchedEffect
        while (appForeground && snapshot != null) {
            nowMs = System.currentTimeMillis()
            delay(180L)
        }
    }

    // Automatic show lease renewal every 10s while live
    val curSnap = snapshot
    val showIsLive = curSnap?.showStatus == "COMMITTED" || curSnap?.showStatus == "PLAYING"
    LaunchedEffect(curSnap?.eventId, curSnap?.showStatus, curSnap?.authorityEpoch, curSnap?.showVersion) {
        val s = snapshot ?: return@LaunchedEffect
        if (s.showStatus != "COMMITTED" && s.showStatus != "PLAYING") return@LaunchedEffect
        while (true) {
            delay(10_000L)
            runCatching {
                val tok = validToken()
                client.renewLease(s.eventId, tok, s.authorityEpoch, s.showVersion, 30_000L)
            }.onFailure {
                errorMsg = "Lease renewal failed — check internet."
            }
        }
    }

    activeScanner?.let { sc ->
        ScannerScreen(
            client = client,
            eventId = sc.eventId,
            cameraSessionId = sc.sessionId,
            cameraToken = sc.cameraToken,
            organizerIdToken = sc.idToken,
            initialAutoSync = true,
            onDone = { msg ->
                activeScanner = null
                statusMsg = msg
            },
            onExit = { activeScanner = null },
        )
        return
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.bg)
            .windowInsetsPadding(WindowInsets.statusBars)
            .windowInsetsPadding(WindowInsets.navigationBars),
    ) {
        // Header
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
                    modifier = Modifier.size(36.dp).clip(RoundedCornerShape(10.dp)).background(c.brandBrush),
                ) {
                    Icon(Icons.Rounded.AutoAwesome, contentDescription = null, tint = Color.White, modifier = Modifier.size(20.dp))
                }
                Column {
                    Text("OptiCrowd Organizer", style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold), color = c.text)
                    Text(
                        session?.let { "${it.displayName} · ${AwsConfig.AWS_REGION}" } ?: "AWS Live · ${AwsConfig.AWS_REGION}",
                        fontSize = 11.sp,
                        color = c.textMuted,
                    )
                }
            }
            if (session != null) {
                StatusBadge(
                    label = curSnap?.joinCode?.let { "Code $it" } ?: "Signed In",
                    tone = if (showIsLive) BadgeTone.SUCCESS else BadgeTone.PRIMARY,
                    showDot = true,
                )
            }
        }

        val curSession = session
        if (curSession == null) {
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 18.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                CognitoAuthCard(
                    eyebrow = "REAL ORGANIZER ACCOUNT",
                    title = "Sign In or Create Organizer Account",
                    subtitle = "Create your own AWS Cognito organizer account with email verification, manage your own events, display QR codes, and watch live stage movements.",
                    client = client,
                    clientId = AwsConfig.COGNITO_CLIENT_ID,
                    requireOrganizerGroup = true,
                    onAuthenticated = { authSess ->
                        saveCognitoSessionPrefs(prefs, "org", authSess)
                        session = authSess
                        errorMsg = null
                    },
                )
            }
            return
        }

        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 18.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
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
                OrganizerTab.EVENTS -> {
                    BentoCard(modifier = Modifier.fillMaxWidth()) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("ORGANIZER ACCOUNT", style = EyebrowStyle, color = c.primaryInk)
                                Text(curSession.displayName, style = MaterialTheme.typography.titleMedium, color = c.text)
                                Text(curSession.email, style = MaterialTheme.typography.bodySmall, color = c.textMuted)
                            }
                            OptiButton(
                                text = "Sign Out",
                                icon = Icons.Rounded.Logout,
                                variant = OptiButtonVariant.OUTLINE,
                                onClick = {
                                    clearCognitoSessionPrefs(prefs, "org")
                                    session = null
                                    selectedEventId = ""
                                    snapshot = null
                                },
                            )
                        }
                    }

                    BentoCard(modifier = Modifier.fillMaxWidth()) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Text("YOUR AWS EVENTS", style = EyebrowStyle, color = c.textMuted)
                            OptiButton(
                                text = "Refresh",
                                icon = Icons.Rounded.Refresh,
                                variant = OptiButtonVariant.OUTLINE,
                                onClick = { scope.launch { runCatching { refreshEventList() }.onFailure { errorMsg = it.message } } },
                            )
                        }
                        Spacer(Modifier.height(8.dp))
                        if (myEvents.isEmpty()) {
                            Text("No events created under ${curSession.email} yet.", style = MaterialTheme.typography.bodySmall, color = c.textSecondary)
                        } else {
                            myEvents.forEach { ev ->
                                val isSel = ev.eventId == selectedEventId
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(vertical = 4.dp)
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(if (isSel) c.primarySoft else c.surfaceMuted)
                                        .border(1.dp, if (isSel) c.primary else c.border, RoundedCornerShape(12.dp))
                                        .clickable {
                                            selectedEventId = ev.eventId
                                            activeTab = OrganizerTab.STAGE
                                        }
                                        .padding(12.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(ev.name, fontWeight = FontWeight.Bold, color = c.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text("${ev.venue} · Code ${ev.joinCode} · ${ev.status}", fontSize = 12.sp, color = c.textSecondary)
                                    }
                                    Text(if (isSel) "Active" else "Open", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = c.primaryInk)
                                }
                            }
                        }
                    }

                    BentoCard(modifier = Modifier.fillMaxWidth()) {
                        Text("CREATE NEW LIVE EVENT", style = EyebrowStyle, color = c.primaryInk)
                        Spacer(Modifier.height(8.dp))
                        OutlinedTextField(
                            value = newEventName,
                            onValueChange = { newEventName = it },
                            label = { Text("Event Name") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(8.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(
                                value = newEventVenue,
                                onValueChange = { newEventVenue = it },
                                label = { Text("Venue") },
                                singleLine = true,
                                modifier = Modifier.weight(1f),
                            )
                            OutlinedTextField(
                                value = newEventCode,
                                onValueChange = { newEventCode = it.uppercase().take(12) },
                                label = { Text("Join Code") },
                                singleLine = true,
                                modifier = Modifier.weight(1f),
                            )
                        }
                        Spacer(Modifier.height(10.dp))
                        OptiButton(
                            text = if (busy) "Creating…" else "Create Event & Show QR",
                            enabled = !busy && newEventName.isNotBlank() && newEventCode.trim().length >= 3,
                            variant = OptiButtonVariant.GRADIENT,
                            onClick = {
                                busy = true
                                errorMsg = null
                                scope.launch {
                                    try {
                                        val tok = validToken()
                                        val eid = "evt_" + java.util.UUID.randomUUID().toString().replace("-", "").take(8)
                                        val snap = client.createEvent(eid, newEventCode, newEventName, newEventVenue, tok)
                                        snapshot = snap
                                        selectedEventId = snap.eventId
                                        newEventName = ""
                                        newEventCode = Random.nextInt(100000, 999999).toString()
                                        refreshEventList()
                                        activeTab = OrganizerTab.STAGE
                                    } catch (e: Exception) {
                                        errorMsg = e.message ?: "Could not create event"
                                    } finally {
                                        busy = false
                                    }
                                }
                            },
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    OptiButton("Toggle Day / Night Theme", variant = OptiButtonVariant.OUTLINE, onClick = onToggleTheme, modifier = Modifier.fillMaxWidth())
                }

                OrganizerTab.STAGE -> {
                    val snap = snapshot
                    if (snap == null) {
                        BentoCard(modifier = Modifier.fillMaxWidth()) {
                            Text("No Event Selected", style = MaterialTheme.typography.titleMedium, color = c.text)
                            Spacer(Modifier.height(6.dp))
                            Text("Select or create an event in Events tab to show its Join QR and live mini-map.", color = c.textSecondary)
                            Spacer(Modifier.height(10.dp))
                            OptiButton("Go to Events", onClick = { activeTab = OrganizerTab.EVENTS }, modifier = Modifier.fillMaxWidth())
                        }
                    } else {
                        // QR Card for attendees to join
                        BentoCard(modifier = Modifier.fillMaxWidth()) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("ATTENDEE JOIN QR", style = EyebrowStyle, color = c.primaryInk)
                                    Text("${snap.name} · Code ${snap.joinCode}", fontWeight = FontWeight.Bold, color = c.text)
                                }
                                OptiButton(
                                    text = if (qrForBrowser) "Browser QR" else "App QR",
                                    icon = Icons.Rounded.QrCode2,
                                    variant = OptiButtonVariant.OUTLINE,
                                    onClick = { qrForBrowser = !qrForBrowser },
                                )
                            }
                            Spacer(Modifier.height(10.dp))
                            val qrPayload = remember(snap.eventId, snap.joinCode, qrForBrowser) {
                                if (qrForBrowser) {
                                    "https://main.placeholder.amplifyapp.com/?mode=live&code=${snap.joinCode}&api=${AwsConfig.HTTP_API_BASE_URL}"
                                } else {
                                    JSONObject()
                                        .put("app", "opticrowd")
                                        .put("eventId", snap.eventId)
                                        .put("code", snap.joinCode)
                                        .toString()
                                }
                            }
                            val qrBitmap = remember(qrPayload) { QrCodeGenerator.generate(qrPayload, 420) }
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(180.dp)
                                        .clip(RoundedCornerShape(14.dp))
                                        .background(Color.White)
                                        .padding(10.dp),
                                ) {
                                    Image(bitmap = qrBitmap.asImageBitmap(), contentDescription = "Join QR Code", modifier = Modifier.fillMaxSize())
                                }
                            }
                        }

                        // Real-time Stage Mini-Map
                        val palette = ORG_PALETTES[selectedPaletteIdx].second
                        BentoCard(modifier = Modifier.fillMaxWidth()) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Column {
                                    Text("LIVE STAGE MINI-MAP", style = EyebrowStyle, color = c.primaryInk)
                                    Text("${snap.connectedCount} online · ${snap.readyCount} ready · Map v${snap.mapVersion}", fontSize = 12.sp, color = c.textSecondary)
                                }
                                StatusBadge(snap.showStatus, if (showIsLive) BadgeTone.SUCCESS else BadgeTone.NEUTRAL, showDot = true)
                            }
                            Spacer(Modifier.height(10.dp))
                            val activeConnected = snap.slots.filter { it.occupied && it.connected }
                            if (activeConnected.isNotEmpty()) {
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                                    activeConnected.forEach { slot ->
                                        val pid = slot.participantId ?: return@forEach
                                        val sel = selectedPidForMove == pid
                                        OptiButton(
                                            text = slot.displayName?.take(10) ?: "#${slot.markerId ?: slot.slot}",
                                            variant = if (sel) OptiButtonVariant.PRIMARY else OptiButtonVariant.OUTLINE,
                                            onClick = { selectedPidForMove = if (sel) null else pid },
                                            modifier = Modifier.weight(1f),
                                        )
                                    }
                                }
                                if (selectedPidForMove != null) {
                                    Spacer(Modifier.height(4.dp))
                                    Text("Tap anywhere on the stage map below to place selected user.", fontSize = 11.sp, color = c.primaryInk)
                                }
                                Spacer(Modifier.height(8.dp))
                            }

                            BoxWithConstraints(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .aspectRatio(16f / 10f)
                                    .clip(RoundedCornerShape(OptiCrowdRadius.Md))
                                    .background(Color(0xFF09132B))
                                    .border(1.dp, c.border, RoundedCornerShape(OptiCrowdRadius.Md))
                                    .pointerInput(selectedPidForMove, snap.eventId) {
                                        detectTapGestures { offset ->
                                            val pid = selectedPidForMove ?: return@detectTapGestures
                                            val tapU = ((offset.x / size.width).toDouble()).coerceIn(0.05, 0.95)
                                            val tapV = ((offset.y / size.height).toDouble()).coerceIn(0.05, 0.95)
                                            scope.launch {
                                                runCatching {
                                                    val tok = validToken()
                                                    snapshot = client.approveManualPositions(
                                                        snap.eventId,
                                                        tok,
                                                        mapOf(pid to (tapU to tapV)),
                                                        "MANUAL_GRID",
                                                    )
                                                    selectedPidForMove = null
                                                }.onFailure { errorMsg = it.message }
                                            }
                                        }
                                    },
                            ) {
                                val boxWidthPx = constraints.maxWidth.toFloat()
                                val boxHeightPx = constraints.maxHeight.toFloat()
                                val density = LocalDensity.current

                                // 10x6 stage color heatmap backdrop matching active show or preview preset
                                Canvas(modifier = Modifier.fillMaxSize()) {
                                    val cols = 12
                                    val rows = 8
                                    val cw = size.width / cols
                                    val ch = size.height / rows
                                    for (r in 0 until rows) {
                                        val vv = r / (rows - 1.0)
                                        for (col in 0 until cols) {
                                            val uu = col / (cols - 1.0)
                                            val cRgb = evaluateMiniMapColor(snap, selectedEffect, palette, uu, vv, nowMs)
                                            drawRect(
                                                color = cRgb.copy(alpha = 0.45f),
                                                topLeft = Offset(col * cw, r * ch),
                                                size = Size(cw + 1f, ch + 1f),
                                            )
                                        }
                                    }
                                }

                                if (activeConnected.isEmpty()) {
                                    Text(
                                        "0 phones joined yet — let users scan the QR above",
                                        color = Color.White.copy(alpha = 0.8f),
                                        fontSize = 12.sp,
                                        modifier = Modifier.align(Alignment.Center),
                                    )
                                }

                                var originIdx = 0
                                activeConnected.forEach { s ->
                                    val atOrigin = s.u <= 0.015 && s.v <= 0.015
                                    val stagger = if (atOrigin) originIdx++ else 0
                                    val effLeft = (s.u + if (atOrigin) stagger * 0.08 else 0.0).coerceIn(0.07, 0.93)
                                    val effTop = s.v.coerceIn(0.11, 0.89)
                                    val dotColor = evaluateMiniMapColor(snap, selectedEffect, palette, s.u, s.v, nowMs)
                                    val dotSizePx = with(density) { 46.dp.toPx() }
                                    val pxX = (effLeft * boxWidthPx - dotSizePx / 2f).roundToInt()
                                    val pxY = (effTop * boxHeightPx - dotSizePx / 2f).roundToInt()
                                    Column(
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        modifier = Modifier.offset { IntOffset(pxX, pxY) },
                                    ) {
                                        Box(
                                            contentAlignment = Alignment.Center,
                                            modifier = Modifier
                                                .size(46.dp)
                                                .clip(RoundedCornerShape(12.dp))
                                                .background(dotColor)
                                                .border(2.dp, Color.White, RoundedCornerShape(12.dp)),
                                        ) {
                                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                                Text("#${s.markerId ?: s.slot}", color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                                                Text(
                                                    s.displayName?.take(6) ?: if (atOrigin) "0,0" else s.slot,
                                                    color = Color.White.copy(alpha = 0.9f),
                                                    fontSize = 8.sp,
                                                    maxLines = 1,
                                                )
                                            }
                                        }
                                        Text(
                                            "%.2f,%.2f".format(s.u, s.v),
                                            fontSize = 9.sp,
                                            color = Color.White,
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(4.dp))
                                                .background(Color.Black.copy(alpha = 0.7f))
                                                .padding(horizontal = 4.dp, vertical = 1.dp),
                                        )
                                    }
                                }
                            }

                            if (activeConnected.isNotEmpty()) {
                                Spacer(Modifier.height(8.dp))
                                activeConnected.forEach { s ->
                                    val label = s.displayName ?: "Phone #${s.markerId ?: s.slot}"
                                    val src = when (s.mappingSource) {
                                        "STEP_IMU_TRACKED" -> "Step Tracked"
                                        "GEO_RELATIVE" -> "GPS Tracked"
                                        "WEB_SENSOR_TRACKED" -> "Motion Tracked"
                                        "OPTICAL_PHONE_CAMERA" -> "ArUco Scan"
                                        "MANUAL_GRID" -> "Controller Map"
                                        else -> "Origin (0,0)"
                                    }
                                    Text(
                                        "$label (${s.slot}) · (${"%.2f".format(s.u)}, ${"%.2f".format(s.v)}) · $src",
                                        fontSize = 11.sp,
                                        color = c.textSecondary,
                                    )
                                }
                            }
                        }
                    }
                }

                OrganizerTab.SHOW -> {
                    val snap = snapshot
                    if (snap == null) {
                        BentoCard(modifier = Modifier.fillMaxWidth()) {
                            Text("Select an Event First", style = MaterialTheme.typography.titleMedium, color = c.text)
                            Spacer(Modifier.height(8.dp))
                            OptiButton("Choose Event", onClick = { activeTab = OrganizerTab.EVENTS }, modifier = Modifier.fillMaxWidth())
                        }
                    } else {
                        BentoCard(modifier = Modifier.fillMaxWidth()) {
                            Text("COLOR EFFECT & PALETTE", style = EyebrowStyle, color = c.primaryInk)
                            Spacer(Modifier.height(8.dp))
                            ORG_PRESETS.chunked(2).forEach { pair ->
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
                                    pair.forEach { (id, label) ->
                                        OptiButton(
                                            text = label,
                                            icon = if (selectedEffect == id) Icons.Rounded.Palette else null,
                                            variant = if (selectedEffect == id) OptiButtonVariant.PRIMARY else OptiButtonVariant.OUTLINE,
                                            onClick = { selectedEffect = id },
                                            modifier = Modifier.weight(1f),
                                        )
                                    }
                                }
                            }
                            Spacer(Modifier.height(8.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                                ORG_PALETTES.forEachIndexed { idx, (name, _) ->
                                    OptiButton(
                                        text = name,
                                        variant = if (selectedPaletteIdx == idx) OptiButtonVariant.PRIMARY else OptiButtonVariant.SECONDARY,
                                        onClick = { selectedPaletteIdx = idx },
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                            }
                        }

                        BentoCard(modifier = Modifier.fillMaxWidth()) {
                            Text("SHOW PLAYBACK & OPTICAL SCANNER", style = EyebrowStyle, color = c.primaryInk)
                            Spacer(Modifier.height(6.dp))
                            Text("Status: ${snap.showStatus} · ${snap.readyCount}/${snap.connectedCount} ready", color = c.textSecondary, fontSize = 12.sp)
                            Spacer(Modifier.height(10.dp))
                            val pal = ORG_PALETTES[selectedPaletteIdx].second
                            val reqPal = if (selectedEffect == "SOLID") listOf(pal[1]) else pal
                            OptiButton(
                                text = "1. Prepare Show",
                                variant = OptiButtonVariant.OUTLINE,
                                enabled = !busy,
                                onClick = {
                                    busy = true
                                    errorMsg = null
                                    scope.launch {
                                        try {
                                            val tok = validToken()
                                            snapshot = client.prepareShow(snap.eventId, tok, selectedEffect, reqPal)
                                            statusMsg = "Show prepared — phones sync ready ACK now."
                                        } catch (e: Exception) {
                                            errorMsg = e.message ?: "Prepare failed"
                                        } finally {
                                            busy = false
                                        }
                                    }
                                },
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Spacer(Modifier.height(8.dp))
                            OptiButton(
                                text = "2. Go Live (Start Show)",
                                icon = Icons.Rounded.PlayArrow,
                                variant = OptiButtonVariant.GRADIENT,
                                enabled = !busy && snap.showStatus == "PREPARED",
                                onClick = {
                                    busy = true
                                    errorMsg = null
                                    scope.launch {
                                        try {
                                            val tok = validToken()
                                            snapshot = client.commitShow(snap.eventId, tok, snap.authorityEpoch, snap.showVersion, snap.mapVersion)
                                            statusMsg = "Show is LIVE!"
                                        } catch (e: Exception) {
                                            errorMsg = e.message ?: "Commit failed"
                                        } finally {
                                            busy = false
                                        }
                                    }
                                },
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Spacer(Modifier.height(8.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OptiButton(
                                    text = "Stop Show",
                                    icon = Icons.Rounded.Stop,
                                    variant = OptiButtonVariant.OUTLINE,
                                    onClick = {
                                        scope.launch {
                                            runCatching {
                                                val tok = validToken()
                                                snapshot = client.stopShow(snap.eventId, tok)
                                                statusMsg = "Show stopped."
                                            }.onFailure { errorMsg = it.message }
                                        }
                                    },
                                    modifier = Modifier.weight(1f),
                                )
                                OptiButton(
                                    text = "ArUco Scan",
                                    icon = Icons.Rounded.CameraAlt,
                                    variant = OptiButtonVariant.PRIMARY,
                                    onClick = {
                                        scope.launch {
                                            runCatching {
                                                val tok = validToken()
                                                val cs = client.openCameraSession(snap.eventId, tok)
                                                val paired = client.pairCameraSession(cs.eventId, cs.sessionId, cs.pairingCode)
                                                activeScanner = OrgScannerLaunch(cs.eventId, cs.sessionId, paired.cameraToken, tok)
                                            }.onFailure { errorMsg = it.message }
                                        }
                                    },
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                    }
                }
            }
        }

        // Bottom 3-tab Organizer Bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(c.surface)
                .border(1.dp, c.border)
                .padding(vertical = 8.dp),
            horizontalArrangement = Arrangement.SpaceEvenly,
        ) {
            listOf(
                OrganizerTab.EVENTS to ("Events" to Icons.Rounded.Event),
                OrganizerTab.STAGE to ("Map & QR" to Icons.Rounded.Map),
                OrganizerTab.SHOW to ("Show & Scan" to Icons.Rounded.AutoAwesome),
            ).forEach { (tab, pair) ->
                val selected = activeTab == tab
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier
                        .clip(RoundedCornerShape(12.dp))
                        .clickable { activeTab = tab }
                        .padding(horizontal = 18.dp, vertical = 6.dp),
                ) {
                    Icon(pair.second, contentDescription = pair.first, tint = if (selected) c.primary else c.textMuted, modifier = Modifier.size(22.dp))
                    Text(pair.first, fontSize = 11.sp, fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium, color = if (selected) c.primary else c.textMuted)
                }
            }
        }
    }
}

private fun evaluateMiniMapColor(
    snap: LiveSnapshot,
    fallbackEffect: String,
    fallbackPalette: List<String>,
    u: Double,
    v: Double,
    nowMs: Long,
): Color {
    val liveManifestData = snap.manifest
    if ((snap.showStatus == "COMMITTED" || snap.showStatus == "PLAYING") && liveManifestData != null) {
        val eff = try { EffectType.valueOf(liveManifestData.effect) } catch (_: Exception) { EffectType.WAVE }
        val manifest = ShowManifest(
            schemaVersion = "1.1",
            eventId = liveManifestData.eventId,
            showVersion = liveManifestData.showVersion,
            mapVersion = liveManifestData.mapVersion,
            title = liveManifestData.title,
            status = ShowStatus.COMMITTED,
            authorityEpoch = liveManifestData.authorityEpoch,
            startAtMs = liveManifestData.startAtMs,
            durationMs = liveManifestData.durationMs,
            leaseUntilMs = liveManifestData.leaseUntilMs,
            timeline = listOf(
                ShowTimelineStep(
                    id = "org_live",
                    effect = eff,
                    offsetMs = 0L,
                    durationMs = liveManifestData.durationMs,
                    transitionInMs = 350L,
                    palette = liveManifestData.paletteHex,
                    parameters = EffectParameters(
                        speedHz = liveManifestData.speedHz,
                        directionDeg = liveManifestData.directionDeg,
                        originU = liveManifestData.originU,
                        originV = liveManifestData.originV,
                        seed = liveManifestData.seed,
                        countdownFrom = liveManifestData.countdownFrom,
                    ),
                )
            ),
            safetyProfile = SafetyProfile(maxBrightness = liveManifestData.maxBrightness),
        )
        val res = PresetRenderer.evaluateShowManifestAtTime(manifest, u, v, nowMs)
        return Color(res.color.r, res.color.g, res.color.b)
    }
    val previewEff = try { EffectType.valueOf(fallbackEffect) } catch (_: Exception) { EffectType.STAGE_ZONES }
    val step = ShowTimelineStep(
        id = "org_preview",
        effect = previewEff,
        offsetMs = 0L,
        durationMs = 60_000L,
        transitionInMs = 0L,
        palette = if (previewEff == EffectType.SOLID) listOf(fallbackPalette.getOrElse(1) { "#3B82F6" }) else fallbackPalette,
        parameters = EffectParameters(speedHz = 0.25, directionDeg = 35.0, originU = 0.5, originV = 0.5, seed = 2027),
    )
    val rgb = PresetRenderer.evaluateEffectColor(step, u, v, nowMs % 60_000L, RenderOptions(safetyProfile = SafetyProfile()))
    return Color(rgb.r, rgb.g, rgb.b)
}
