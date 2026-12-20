package com.opticrowd.mobile.ui.screens

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.view.WindowManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.BatteryChargingFull
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Coffee
import androidx.compose.material.icons.rounded.CompassCalibration
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.WifiOff
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.opticrowd.mobile.core.bridge.CoreDemoBridge
import com.opticrowd.mobile.core.contracts.CompactControlMessage
import com.opticrowd.mobile.core.contracts.EffectType
import com.opticrowd.mobile.core.hardware.ArCoreTracker
import com.opticrowd.mobile.core.hardware.ImuMotionMonitor
import com.opticrowd.mobile.core.protocol.ClockSync
import com.opticrowd.mobile.core.protocol.PlaybackAuthorityGuard
import com.opticrowd.mobile.core.protocol.ProtocolLimits
import com.opticrowd.mobile.core.renderer.PresetRenderer
import com.opticrowd.mobile.core.renderer.RenderOptions
import com.opticrowd.mobile.core.spatial.MarkerPoolAllocator
import com.opticrowd.mobile.data.ConnectionHealth
import com.opticrowd.mobile.data.EventSummary
import com.opticrowd.mobile.data.LightShowStage
import com.opticrowd.mobile.data.PowerMode
import com.opticrowd.mobile.ui.components.AlertBanner
import com.opticrowd.mobile.ui.components.BadgeTone
import com.opticrowd.mobile.ui.components.BentoCard
import com.opticrowd.mobile.ui.components.OptiButton
import com.opticrowd.mobile.ui.components.OptiButtonVariant
import com.opticrowd.mobile.ui.components.SimpleBackHeader
import com.opticrowd.mobile.ui.components.StatusBadge
import com.opticrowd.mobile.ui.theme.EyebrowStyle
import com.opticrowd.mobile.ui.theme.OptiCrowdRadius
import com.opticrowd.mobile.ui.theme.OptiCrowdThemeTokens
import com.opticrowd.mobile.ui.theme.SafeStandbyBlue
import kotlinx.coroutines.delay

private val BLOCK_OPTIONS = listOf(
    "Block A · Front Bowl",
    "Block B · North Bowl",
    "Block C · Heated Terrace",
    "Block D · East Accessible Deck",
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LightShowScreen(
    activeEvent: EventSummary,
    participantId: String,
    stage: LightShowStage,
    assignedBlock: String,
    connectionHealth: ConnectionHealth,
    powerMode: PowerMode,
    reducedMotion: Boolean,
    feedback: String?,
    onStageChange: (LightShowStage) -> Unit,
    onAssignedBlockChange: (String) -> Unit,
    onConnectionHealthChange: (ConnectionHealth) -> Unit,
    onPowerModeChange: (PowerMode) -> Unit,
    onPermissionsChange: (camera: String, motion: String) -> Unit,
    onFeedback: (String) -> Unit,
    onReturnHome: () -> Unit,
    onBrowseSnacks: () -> Unit,
    onToast: (String, String) -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    val context = LocalContext.current

    var showPermSheet by remember { mutableStateOf(false) }
    var regStatus by remember { mutableStateOf("waiting") } // waiting | matched | manual
    val leasedMarkerId = remember(activeEvent.id, participantId) {
        CoreDemoBridge.leaseDemoMarkerId(activeEvent.id, participantId)
    }

    val arTracker = remember(context) { ArCoreTracker(context) }
    val imuMonitor = remember(context, participantId) { ImuMotionMonitor(context, participantId) }
    val calStatus by arTracker.status.collectAsState()
    val motionState by imuMonitor.motionState.collectAsState()

    val cameraPermLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        onPermissionsChange(if (granted) "granted" else "denied", "granted")
        showPermSheet = false
        regStatus = if (granted) "waiting" else "manual"
        arTracker.checkAvailability(granted)
        onStageChange(LightShowStage.REGISTER)
    }

    LaunchedEffect(stage) {
        if (stage == LightShowStage.CALIBRATE) {
            val camGranted = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED
            arTracker.checkAvailability(camGranted)
            imuMonitor.start(highRate = false)
        } else {
            imuMonitor.stop()
        }
    }

    val screenLifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(screenLifecycleOwner, stage) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_PAUSE -> imuMonitor.stop()
                Lifecycle.Event.ON_RESUME -> if (stage == LightShowStage.CALIBRATE) {
                    imuMonitor.start(highRate = false)
                }
                else -> Unit
            }
        }
        screenLifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            screenLifecycleOwner.lifecycle.removeObserver(observer)
            imuMonitor.stop()
        }
    }

    val cycleConnection: () -> Unit = {
        val values = ConnectionHealth.entries
        val next = values[(values.indexOf(connectionHealth) + 1) % values.size]
        onConnectionHealthChange(next)
    }

    val toggleLowPower: () -> Unit = {
        onPowerModeChange(if (powerMode == PowerMode.LOW_POWER) PowerMode.NORMAL else PowerMode.LOW_POWER)
    }

    // STAGE 5: Active Fullscreen Display (NO bottom nav, NO ads, NO per-frame network streaming)
    if (stage == LightShowStage.ACTIVE) {
        FullscreenActiveDisplay(
            eventId = activeEvent.id,
            connectionHealth = connectionHealth,
            powerMode = powerMode,
            reducedMotion = reducedMotion,
            arTracker = arTracker,
            onExit = {
                onStageChange(LightShowStage.READY)
                onToast("Exited active display safely", "default")
            },
            onReconnect = {
                onConnectionHealthChange(ConnectionHealth.HEALTHY)
                onToast("Local demo restarted", "success")
            },
            onCycleConnection = cycleConnection,
            onTogglePower = toggleLowPower,
            onFinishShow = { onStageChange(LightShowStage.COMPLETE) },
        )
        return
    }

    Column(modifier = Modifier.fillMaxSize()) {
        if (stage != LightShowStage.LOBBY) {
            SimpleBackHeader(
                title = "Light Show",
                onBack = {
                    val prev = when (stage) {
                        LightShowStage.REGISTER -> LightShowStage.LOBBY
                        LightShowStage.CALIBRATE -> LightShowStage.REGISTER
                        LightShowStage.READY -> LightShowStage.CALIBRATE
                        LightShowStage.COMPLETE -> LightShowStage.LOBBY
                        else -> LightShowStage.LOBBY
                    }
                    onStageChange(prev)
                },
            )
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            // Progress bar across Lobby -> Register -> Calibrate -> Ready
            if (stage != LightShowStage.COMPLETE) {
                val order = listOf(LightShowStage.LOBBY, LightShowStage.REGISTER, LightShowStage.CALIBRATE, LightShowStage.READY)
                val curIdx = order.indexOf(stage)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                    order.forEachIndexed { idx, _ ->
                        Box(
                            Modifier
                                .weight(1f)
                                .height(6.dp)
                                .clip(RoundedCornerShape(999.dp))
                                .background(if (idx <= curIdx) c.primary else c.surfaceMuted)
                        )
                    }
                }
            }

            when (stage) {
                LightShowStage.LOBBY -> {
                    // Dark gradient hero card (#100B11 -> #4E1F2A -> #B54D1F)
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(OptiCrowdRadius.Lg))
                            .background(
                                Brush.linearGradient(
                                    colors = listOf(Color(0xFF100B11), Color(0xFF4E1F2A), Color(0xFFB54D1F))
                                )
                            )
                            .border(1.dp, Color(0x24FFECE0), RoundedCornerShape(OptiCrowdRadius.Lg))
                            .padding(22.dp),
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                StatusBadge("Guest friendly · No sign-up", BadgeTone.PRIMARY)
                                Text(activeEvent.nextShowTime, style = MaterialTheme.typography.labelMedium, color = Color.White.copy(alpha = 0.8f))
                            }
                            Text(activeEvent.nextShowTitle, style = MaterialTheme.typography.headlineLarge, color = Color.White)
                            Text(activeEvent.stage, style = MaterialTheme.typography.bodySmall, color = Color.White.copy(alpha = 0.82f))
                            Box(
                                Modifier
                                    .fillMaxWidth()
                                    .height(1.dp)
                                    .background(Color.White.copy(alpha = 0.18f))
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text("STARTS IN", style = EyebrowStyle, color = Color.White.copy(alpha = 0.78f))
                                Text(
                                    "02:22",
                                    style = MaterialTheme.typography.headlineMedium,
                                    color = Color(0xFFFFD480),
                                )
                            }
                        }
                    }

                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        BentoCard(modifier = Modifier.weight(1f), padding = PaddingValues(14.dp)) {
                            ConnectionStatusTile(connectionHealth)
                        }
                        BentoCard(containerColor = c.accentSoft, borderColor = Color.Transparent, modifier = Modifier.weight(1f), padding = PaddingValues(14.dp)) {
                            Text("DEVICE MODE", style = EyebrowStyle, color = c.accentInk)
                            Spacer(Modifier.height(6.dp))
                            Text(
                                if (powerMode == PowerMode.LOW_POWER) "Low-power static" else "Cached local sync",
                                style = MaterialTheme.typography.titleSmall,
                                color = c.text,
                            )
                            Text("No per-frame streaming", style = MaterialTheme.typography.bodySmall, color = c.textSecondary)
                        }
                    }

                    BentoCard(containerColor = c.surfaceMuted, modifier = Modifier.fillMaxWidth()) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Icon(Icons.Rounded.Shield, contentDescription = null, tint = c.successInk, modifier = Modifier.size(18.dp))
                            Text("Safety & comfort notes", style = MaterialTheme.typography.titleSmall, color = c.text)
                        }
                        Spacer(Modifier.height(8.dp))
                        listOf(
                            "Smooth, calm color transitions capped ≤ 2.5 Hz — no forced strobes.",
                            "An accessible Exit Show button stays visible at all times.",
                            "Zero ads or pop-ups appear during active playback.",
                            "For emergencies, follow venue staff or call local emergency services.",
                        ).forEach { note ->
                            Text("• $note", style = MaterialTheme.typography.bodySmall, color = c.textSecondary, modifier = Modifier.padding(vertical = 2.dp))
                        }
                    }

                    OptiButton(
                        text = "Join Show",
                        icon = Icons.Rounded.AutoAwesome,
                        variant = OptiButtonVariant.GRADIENT,
                        onClick = { showPermSheet = true },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OptiButton(
                        text = "Use manual block fallback",
                        variant = OptiButtonVariant.OUTLINE,
                        onClick = {
                            regStatus = "manual"
                            onStageChange(LightShowStage.REGISTER)
                        },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                LightShowStage.REGISTER -> {
                    Text("Spatial Registration", style = MaterialTheme.typography.headlineMedium, color = c.text)
                    Text(
                        "Select a block manually for this demo. The marker is a preview only.",
                        style = MaterialTheme.typography.bodySmall,
                        color = c.textSecondary,
                    )

                    // Pure WHITE card with solid white quiet zone — NEVER inverted in dark mode!
                    ArucoMarkerWhiteCard(
                        markerId = leasedMarkerId,
                        assignedBlock = assignedBlock,
                        status = regStatus,
                    )

                    if (regStatus == "manual") {
                        BentoCard(modifier = Modifier.fillMaxWidth()) {
                            Text("SELECT VIEWING BLOCK", style = EyebrowStyle, color = c.textMuted)
                            Spacer(Modifier.height(8.dp))
                            BLOCK_OPTIONS.forEach { block ->
                                val active = block == assignedBlock
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(if (active) c.primarySoft else Color.Transparent)
                                        .clickable { onAssignedBlockChange(block) }
                                        .padding(horizontal = 12.dp, vertical = 10.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text(block, style = MaterialTheme.typography.bodyMedium, color = if (active) c.primaryInk else c.text)
                                    if (active) StatusBadge("Selected", BadgeTone.PRIMARY)
                                }
                            }
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        OptiButton(
                            text = "Simulate Match",
                            variant = OptiButtonVariant.SECONDARY,
                            icon = Icons.Rounded.Refresh,
                            minHeight = 46.dp,
                            onClick = {
                                regStatus = "matched"
                                onToast("Ephemeral marker #$leasedMarkerId matched", "success")
                            },
                            modifier = Modifier.weight(1f),
                        )
                        OptiButton(
                            text = if (regStatus == "manual") "Show Marker" else "Manual Map",
                            variant = OptiButtonVariant.OUTLINE,
                            minHeight = 46.dp,
                            onClick = { regStatus = if (regStatus == "manual") "waiting" else "manual" },
                            modifier = Modifier.weight(1f),
                        )
                    }

                    OptiButton("Continue to Calibration", { onStageChange(LightShowStage.CALIBRATE) }, modifier = Modifier.fillMaxWidth())
                }

                LightShowStage.CALIBRATE -> {
                    Text("Quick Calibration", style = MaterialTheme.typography.headlineMedium, color = c.text)
                    Text(
                        "High-level readiness status only. Raw GPS, XYZ coordinates, IMEI, MAC, and device fingerprints are NEVER shown or collected.",
                        style = MaterialTheme.typography.bodySmall,
                        color = c.textSecondary,
                    )

                    BentoCard(modifier = Modifier.fillMaxWidth()) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                            modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp),
                        ) {
                            val badgeTone = when {
                                calStatus.ready -> BadgeTone.SUCCESS
                                calStatus.recalibrating -> BadgeTone.CAUTION
                                else -> BadgeTone.INFO
                            }
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .size(72.dp)
                                    .clip(CircleShape)
                                    .background(if (calStatus.ready) c.successSoft else c.accentSoft),
                            ) {
                                Icon(
                                    imageVector = if (calStatus.ready) Icons.Rounded.CheckCircle else Icons.Rounded.CompassCalibration,
                                    contentDescription = null,
                                    tint = if (calStatus.ready) c.successInk else c.accentInk,
                                    modifier = Modifier.size(34.dp),
                                )
                            }
                            StatusBadge(calStatus.statusLabel, badgeTone, showDot = true)
                            StatusBadge("Motion guard: ${motionState.name}", BadgeTone.NEUTRAL)
                            Text(
                                calStatus.detailLabel,
                                style = MaterialTheme.typography.bodySmall,
                                color = c.textSecondary,
                                textAlign = TextAlign.Center,
                            )
                        }
                    }

                    AlertBanner(
                        "ARCore is used strictly when supported & permitted. Otherwise static/manual fallback remains active safely.",
                        BadgeTone.INFO,
                    )
                    OptiButton("Enter Ready Room", { onStageChange(LightShowStage.READY) }, modifier = Modifier.fillMaxWidth())
                }

                LightShowStage.READY -> {
                    BentoCard(modifier = Modifier.fillMaxWidth()) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier.fillMaxWidth().padding(vertical = 10.dp),
                        ) {
                            StatusBadge(
                                label = when (connectionHealth) {
                                    ConnectionHealth.HEALTHY -> "Sequence cached & ready"
                                    ConnectionHealth.WEAK -> "Cached ready (weak signal)"
                                    else -> "Needs resync before cue"
                                },
                                tone = if (connectionHealth == ConnectionHealth.HEALTHY) BadgeTone.SUCCESS else BadgeTone.CAUTION,
                                showDot = true,
                            )
                            Text(
                                "02:22",
                                style = MaterialTheme.typography.displayLarge,
                                color = c.text,
                            )
                            Text("Mapped zone: $assignedBlock", style = MaterialTheme.typography.bodySmall, color = c.textSecondary)
                        }
                    }

                    BentoCard(modifier = Modifier.fillMaxWidth()) {
                        ConnectionStatusTile(connectionHealth)
                    }

                    BentoCard(modifier = Modifier.fillMaxWidth()) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Icon(Icons.Rounded.BatteryChargingFull, contentDescription = null, tint = c.primaryInk, modifier = Modifier.size(18.dp))
                                Text("Power & compatibility", style = MaterialTheme.typography.titleSmall, color = c.text)
                            }
                            StatusBadge(
                                if (powerMode == PowerMode.LOW_POWER) "Low-power static" else "Normal",
                                if (powerMode == PowerMode.LOW_POWER) BadgeTone.CAUTION else BadgeTone.SUCCESS,
                            )
                        }
                        Spacer(Modifier.height(10.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                            OptiButton(
                                text = if (powerMode == PowerMode.LOW_POWER) "Normal Mode" else "Low-Power Static",
                                variant = OptiButtonVariant.SECONDARY,
                                minHeight = 46.dp,
                                onClick = toggleLowPower,
                                modifier = Modifier.weight(1f),
                            )
                            OptiButton(
                                text = "Test Signal",
                                variant = OptiButtonVariant.OUTLINE,
                                icon = Icons.Rounded.WifiOff,
                                minHeight = 46.dp,
                                onClick = cycleConnection,
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }

                    OptiButton(
                        text = "Launch Active Display",
                        icon = Icons.Rounded.AutoAwesome,
                        variant = OptiButtonVariant.GRADIENT,
                        onClick = { onStageChange(LightShowStage.ACTIVE) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OptiButton(
                        text = "Leave Show",
                        variant = OptiButtonVariant.OUTLINE,
                        onClick = { onStageChange(LightShowStage.LOBBY) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                LightShowStage.COMPLETE -> {
                    BentoCard(modifier = Modifier.fillMaxWidth()) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                            modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp),
                        ) {
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier.size(60.dp).clip(CircleShape).background(c.successSoft),
                            ) {
                                Icon(Icons.Rounded.CheckCircle, contentDescription = null, tint = c.successInk, modifier = Modifier.size(30.dp))
                            }
                            Text("Thank you for lighting the sky", style = MaterialTheme.typography.headlineMedium, color = c.text, textAlign = TextAlign.Center)
                            Text(
                                "The Aurora Wave session has ended. Head out via East Terrace or grab a warm drink.",
                                style = MaterialTheme.typography.bodySmall,
                                color = c.textSecondary,
                                textAlign = TextAlign.Center,
                            )
                            Text("OPTIONAL FEEDBACK", style = EyebrowStyle, color = c.textMuted)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                listOf("Great", "Okay", "Sync issue").forEach { opt ->
                                    val selected = feedback == opt
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(OptiCrowdRadius.Pill))
                                            .background(if (selected) c.primary else c.surfaceMuted)
                                            .clickable { onFeedback(opt) }
                                            .padding(horizontal = 16.dp, vertical = 10.dp),
                                    ) {
                                        Text(
                                            opt,
                                            style = MaterialTheme.typography.labelMedium,
                                            color = if (selected) Color.White else c.text,
                                        )
                                    }
                                }
                            }
                        }
                    }
                    OptiButton("Return Home", onReturnHome, icon = Icons.Rounded.Home, modifier = Modifier.fillMaxWidth())
                    OptiButton("Browse Snacks", onBrowseSnacks, variant = OptiButtonVariant.SECONDARY, icon = Icons.Rounded.Coffee, modifier = Modifier.fillMaxWidth())
                }

                LightShowStage.ACTIVE -> Unit
            }

            Spacer(Modifier.height(84.dp))
        }
    }

    if (showPermSheet) {
        ModalBottomSheet(
            onDismissRequest = { showPermSheet = false },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = c.surfaceElevated,
        ) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Icon(Icons.Rounded.CameraAlt, contentDescription = null, tint = c.primaryInk)
                    Text("Allow camera & motion?", style = MaterialTheme.typography.titleLarge, color = c.text)
                }
                Text(
                    "Used briefly during setup for optional ARCore alignment. Camera stays OFF during active playback, and you can skip permissions using manual block mapping.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = c.textSecondary,
                )
                OptiButton(
                    text = "Allow & Continue",
                    variant = OptiButtonVariant.GRADIENT,
                    onClick = { cameraPermLauncher.launch(Manifest.permission.CAMERA) },
                    modifier = Modifier.fillMaxWidth(),
                )
                OptiButton(
                    text = "Skip — use manual block mapping",
                    variant = OptiButtonVariant.OUTLINE,
                    onClick = {
                        onPermissionsChange("denied", "denied")
                        showPermSheet = false
                        regStatus = "manual"
                        onStageChange(LightShowStage.REGISTER)
                    },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

@Composable
private fun ConnectionStatusTile(health: ConnectionHealth) {
    val c = OptiCrowdThemeTokens.colors
    val tone = when (health) {
        ConnectionHealth.HEALTHY -> BadgeTone.SUCCESS
        ConnectionHealth.WEAK, ConnectionHealth.RECONNECTING -> BadgeTone.CAUTION
        ConnectionHealth.RESYNC, ConnectionHealth.OFFLINE -> BadgeTone.ERROR
    }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text("CONNECTION", style = EyebrowStyle, color = c.textMuted)
        StatusBadge(health.label, tone, showDot = true)
        Text(
            when (health) {
                ConnectionHealth.HEALTHY -> "Monotonic clock locked"
                ConnectionHealth.WEAK -> "Using cached timeline"
                ConnectionHealth.RECONNECTING -> "Full-jitter backoff active"
                ConnectionHealth.RESYNC -> "Standby #09132B until resync"
                ConnectionHealth.OFFLINE -> "Local fallback ready"
            },
            style = MaterialTheme.typography.bodySmall,
            color = c.textSecondary,
        )
    }
}

/** Pure WHITE card with crisp quiet zone — NEVER inverted in dark mode! */
@Composable
private fun ArucoMarkerWhiteCard(
    markerId: Int,
    assignedBlock: String,
    status: String,
) {
    val grid = remember(markerId) { MarkerPoolAllocator.buildMarker4x4Grid(markerId) }
    val statusTone = when (status) {
        "matched" -> BadgeTone.SUCCESS
        "manual" -> BadgeTone.CAUTION
        else -> BadgeTone.PRIMARY
    }
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(OptiCrowdRadius.Lg))
            .background(Color.White)
            .border(1.dp, Color(0xFFE8DDD4), RoundedCornerShape(OptiCrowdRadius.Lg))
            .padding(24.dp),
    ) {
        StatusBadge(
            label = when (status) {
                "matched" -> "Matched · $assignedBlock"
                "manual" -> "Manual · $assignedBlock"
                else -> "Waiting for stage camera…"
            },
            tone = statusTone,
            showDot = true,
        )
        Spacer(Modifier.height(16.dp))
        // Pure white quiet zone around 6x6 ArUco (1-cell solid black border + 4x4 deterministic inner matrix)
        Box(
            modifier = Modifier
                .background(Color.White)
                .padding(14.dp)
                .size(192.dp),
        ) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val cell = size.width / 6f
                for (r in 0 until 6) {
                    for (col in 0 until 6) {
                        val isBorder = r == 0 || r == 5 || col == 0 || col == 5
                        // Matches design/src/components/ui/LightShowWidgets.tsx: bit == 1 is BLACK, bit == 0 is WHITE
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
            text = "EPHEMERAL ID #$markerId (DICT_4X4_50)",
            style = EyebrowStyle.copy(fontSize = 12.sp),
            color = Color(0xFF1D1412),
        )
        Text(
            text = "Zone: $assignedBlock · Zero PII stored",
            style = MaterialTheme.typography.bodySmall,
            color = Color(0xFF695751),
        )
    }
}

@Composable
private fun FullscreenActiveDisplay(
    eventId: String,
    connectionHealth: ConnectionHealth,
    powerMode: PowerMode,
    reducedMotion: Boolean,
    arTracker: ArCoreTracker,
    onExit: () -> Unit,
    onReconnect: () -> Unit,
    onCycleConnection: () -> Unit,
    onTogglePower: () -> Unit,
    onFinishShow: () -> Unit,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current

    var selectedEffect by remember { mutableStateOf(EffectType.WAVE) }
    var slotIndex by remember { mutableIntStateOf(0) }
    val slot = CoreDemoBridge.DEMO_PHONE_SLOTS[slotIndex]

    val guard = remember { PlaybackAuthorityGuard() }
    var epoch by remember { mutableIntStateOf(1) }
    var startMonoMs by remember { mutableLongStateOf(ClockSync.monotonicNowMs().toLong()) }
    val manifest = remember(eventId, selectedEffect, epoch, startMonoMs) {
        CoreDemoBridge.buildDemoShowManifest(eventId, selectedEffect, showVersion = epoch, authorityEpoch = epoch, startAtMs = startMonoMs)
    }
    var nowMonoMs by remember { mutableLongStateOf(startMonoMs) }
    var pausedSafetyStandby by remember { mutableStateOf(false) }
    var demoControlsExpanded by remember { mutableStateOf(false) }

    val leaseLost = connectionHealth == ConnectionHealth.RESYNC ||
        connectionHealth == ConnectionHealth.OFFLINE ||
        connectionHealth == ConnectionHealth.RECONNECTING

    // Arm authority guard with PREPARE + COMMIT (monotonic epoch + bounded 30s lease)
    LaunchedEffect(manifest) {
        guard.clearLocalExitForRejoin()
        val now = ClockSync.monotonicNowMs().toLong()
        guard.applyCommand(
            CompactControlMessage.Prepare(e = epoch, s = epoch, m = 1, u = "demo", h = "ok", l = now + ProtocolLimits.MAX_LEASE_DURATION_MS),
            now,
        )
        guard.applyCommand(
            CompactControlMessage.Commit(e = epoch, s = epoch, ts = startMonoMs, l = now + ProtocolLimits.MAX_LEASE_DURATION_MS),
            now,
        )
        nowMonoMs = now // prevent 1-frame neutral flash when switching presets or re-syncing
    }

    // Renew bounded 30s playback lease automatically while healthy/weak (never while offline/resync/paused/ended)
    LaunchedEffect(manifest, pausedSafetyStandby, leaseLost) {
        while (!pausedSafetyStandby && !leaseLost) {
            delay(10_000L)
            val now = ClockSync.monotonicNowMs().toLong()
            if (!guard.isLeaseActive(now) || now >= manifest.startAtMs + manifest.durationMs) break
            guard.applyCommand(
                CompactControlMessage.Renew(e = epoch, s = epoch, l = now + ProtocolLimits.MAX_LEASE_DURATION_MS),
                now,
            )
        }
    }

    val guardState = guard.getState()
    val playback = remember(manifest, guardState, powerMode) {
        CoreDemoBridge.forDemoPlayback(manifest, guardState, powerMode == PowerMode.LOW_POWER)
    }
    val finished = nowMonoMs >= manifest.startAtMs + manifest.durationMs
    val needsStandby = pausedSafetyStandby || leaseLost || playback == null ||
        !guard.isLeaseActive(nowMonoMs) || finished

    LaunchedEffect(finished, pausedSafetyStandby, leaseLost, manifest) {
        if (finished && !pausedSafetyStandby && !leaseLost && playback != null) {
            guard.triggerLocalExit()
            onFinishShow()
        }
    }

    // Keep screen awake ONLY while active non-standby display is running
    DisposableEffect(context, needsStandby) {
        val window = (context as? Activity)?.window
        if (needsStandby) {
            window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
            window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
        onDispose {
            window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    // Safety cutoff on ON_PAUSE / background / screen lock
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_PAUSE) {
                pausedSafetyStandby = true
                guard.triggerLocalExit()
                arTracker.invalidateOnPause()
                (context as? Activity)?.window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    // Deterministic monotonic frame loop (~30 FPS normal, ~5 FPS static/low-power) — zero network streaming!
    LaunchedEffect(pausedSafetyStandby, leaseLost, powerMode, reducedMotion) {
        while (!pausedSafetyStandby && !leaseLost) {
            nowMonoMs = ClockSync.monotonicNowMs().toLong()
            delay(if (powerMode == PowerMode.LOW_POWER || reducedMotion) 200L else 33L)
        }
    }

    val displayColor = if (needsStandby) {
        SafeStandbyBlue
    } else {
        val activePlayback = playback ?: return@FullscreenActiveDisplay
        val eval = PresetRenderer.evaluateShowManifestAtTime(
            manifest = activePlayback,
            u = slot.u,
            v = slot.v,
            estimatedServerNowMs = nowMonoMs,
            options = RenderOptions(
                safetyProfile = activePlayback.safetyProfile,
                reducedMotion = reducedMotion || powerMode == PowerMode.LOW_POWER,
            ),
        )
        Color(eval.color.r, eval.color.g, eval.color.b)
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(displayColor),
    ) {
        // Minimal top sync pill + ALWAYS-VISIBLE accessible Exit Show button
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .windowInsetsPadding(WindowInsets.statusBars)
                .padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier
                    .clip(RoundedCornerShape(OptiCrowdRadius.Pill))
                    .background(Color(0x8809132B))
                    .padding(horizontal = 12.dp, vertical = 8.dp),
            ) {
                Box(
                    Modifier
                        .size(7.dp)
                        .clip(CircleShape)
                        .background(if (needsStandby) Color(0xFFFBBF49) else Color(0xFF3CDCA8))
                )
                Text(
                    text = if (needsStandby) "Standby #09132B" else "Demo · ${slot.label}",
                    color = Color.White,
                    style = MaterialTheme.typography.labelSmall,
                )
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
                modifier = Modifier
                    .clip(RoundedCornerShape(OptiCrowdRadius.Pill))
                    .background(Color(0xCC100B11))
                    .border(1.dp, Color.White.copy(alpha = 0.25f), RoundedCornerShape(OptiCrowdRadius.Pill))
                    .clickable {
                        guard.triggerLocalExit()
                        onExit()
                    }
                    .padding(horizontal = 14.dp, vertical = 10.dp),
            ) {
                Icon(Icons.Rounded.Close, contentDescription = "Exit Show", tint = Color.White, modifier = Modifier.size(16.dp))
                Text("Exit Show", color = Color.White, style = MaterialTheme.typography.labelLarge)
            }
        }

        // Safe standby card when sync lost, lease expired, stopped, or paused
        if (needsStandby) {
            BentoCard(
                containerColor = Color(0xFF101D3D),
                borderColor = Color.White.copy(alpha = 0.22f),
                modifier = Modifier
                    .align(Alignment.Center)
                    .padding(24.dp)
                    .fillMaxWidth(),
            ) {
                Text("SAFE STANDBY (#09132B)", style = EyebrowStyle, color = Color(0xFFFBBF49))
                Spacer(Modifier.height(6.dp))
                Text(
                    text = if (pausedSafetyStandby) "Display paused while app was inactive"
                    else if (!guard.isLeaseActive(nowMonoMs)) "Bounded 30s playback lease expired"
                    else "Connection interrupted (${connectionHealth.label})",
                    style = MaterialTheme.typography.titleLarge,
                    color = Color.White,
                )
                Spacer(Modifier.height(6.dp))
                Text(
                    "This is a local preview. Restart when you are ready.",
                    style = MaterialTheme.typography.bodySmall,
                    color = Color.White.copy(alpha = 0.8f),
                )
                Spacer(Modifier.height(14.dp))
                OptiButton(
                    text = "Restart local demo",
                    variant = OptiButtonVariant.GRADIENT,
                    onClick = {
                        pausedSafetyStandby = false
                        epoch += 1
                        val freshNow = ClockSync.monotonicNowMs().toLong()
                        startMonoMs = freshNow
                        nowMonoMs = freshNow
                        onReconnect()
                    },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }

        // Collapsible bottom Demo Controls (keeps active pixel canvas clean by default)
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .windowInsetsPadding(WindowInsets.navigationBars)
                .padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (demoControlsExpanded) {
                BentoCard(
                    containerColor = Color(0xE6100B11),
                    borderColor = Color.White.copy(alpha = 0.2f),
                    padding = PaddingValues(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("DEMO PRESET", style = EyebrowStyle, color = Color.White.copy(alpha = 0.72f))
                    Spacer(Modifier.height(6.dp))
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        CoreDemoBridge.SELECTABLE_DEMO_EFFECTS.forEach { opt ->
                            val active = opt.effect == selectedEffect
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(OptiCrowdRadius.Pill))
                                    .background(if (active) Color(0xFFFF6B52) else Color.White.copy(alpha = 0.14f))
                                    .clickable {
                                        selectedEffect = opt.effect
                                        epoch += 1
                                        startMonoMs = ClockSync.monotonicNowMs().toLong()
                                    }
                                    .padding(horizontal = 12.dp, vertical = 7.dp),
                            ) {
                                Text(
                                    opt.label,
                                    color = Color.White,
                                    style = MaterialTheme.typography.labelSmall,
                                )
                            }
                        }
                    }
                    Spacer(Modifier.height(10.dp))
                    Text("PIXEL POSITION", style = EyebrowStyle, color = Color.White.copy(alpha = 0.72f))
                    Spacer(Modifier.height(6.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                        CoreDemoBridge.DEMO_PHONE_SLOTS.forEachIndexed { idx, s ->
                            val active = idx == slotIndex
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(if (active) Color(0xFFFBBF49) else Color.White.copy(alpha = 0.12f))
                                    .clickable { slotIndex = idx }
                                    .padding(vertical = 8.dp),
                            ) {
                                Text(
                                    s.label,
                                    color = if (active) Color(0xFF100B11) else Color.White,
                                    style = MaterialTheme.typography.labelSmall,
                                )
                            }
                        }
                    }
                    Spacer(Modifier.height(10.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        OptiButton(
                            text = "Signal",
                            variant = OptiButtonVariant.OUTLINE,
                            minHeight = 40.dp,
                            onClick = onCycleConnection,
                            modifier = Modifier.weight(1f),
                        )
                        OptiButton(
                            text = if (powerMode == PowerMode.LOW_POWER) "Normal" else "Low-Pwr",
                            variant = OptiButtonVariant.OUTLINE,
                            minHeight = 40.dp,
                            onClick = onTogglePower,
                            modifier = Modifier.weight(1f),
                        )
                        OptiButton(
                            text = "End",
                            variant = OptiButtonVariant.DANGER,
                            minHeight = 40.dp,
                            onClick = {
                                guard.triggerLocalExit()
                                onFinishShow()
                            },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }

            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(OptiCrowdRadius.Pill))
                    .background(Color(0xB3100B11))
                    .border(1.dp, Color.White.copy(alpha = 0.22f), RoundedCornerShape(OptiCrowdRadius.Pill))
                    .clickable { demoControlsExpanded = !demoControlsExpanded }
                    .padding(horizontal = 16.dp, vertical = 8.dp),
            ) {
                Text(
                    text = if (demoControlsExpanded) "Hide Controls" else "Demo Controls · ${selectedEffect.name}",
                    color = Color.White,
                    style = MaterialTheme.typography.labelSmall,
                )
            }
        }
    }
}
