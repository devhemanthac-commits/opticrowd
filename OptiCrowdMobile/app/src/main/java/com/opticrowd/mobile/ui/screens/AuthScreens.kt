package com.opticrowd.mobile.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ExperimentalGetImage
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.common.InputImage
import com.opticrowd.mobile.R
import com.opticrowd.mobile.data.MockData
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
import java.util.concurrent.Executors

@Composable
fun WelcomeScreen(
    onSignUp: () -> Unit,
    onLogIn: () -> Unit,
    onContinueGuest: () -> Unit,
    onClose: () -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.bg)
            .windowInsetsPadding(WindowInsets.statusBars)
            .verticalScroll(rememberScrollState())
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(40.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(c.brandBrush),
            ) {
                Icon(Icons.Rounded.AutoAwesome, contentDescription = null, tint = Color.White, modifier = Modifier.size(20.dp))
            }
            Text("OPTICROWD", style = EyebrowStyle, color = c.primaryInk)
        }

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(290.dp)
                .clip(RoundedCornerShape(OptiCrowdRadius.Xl)),
        ) {
            Image(
                painter = painterResource(R.drawable.hero_festival),
                contentDescription = "Solstice Pulse festival",
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(Color.Transparent, Color(0xCC100B11))
                        )
                    )
            )
            Column(
                modifier = Modifier
                    .align(Alignment.BottomStart)
                    .padding(20.dp),
            ) {
                StatusBadge("Guest-friendly · Zero forced sign-up", BadgeTone.PRIMARY)
                Spacer(Modifier.height(8.dp))
                Text(
                    "One sky.\nThousands of lights.",
                    style = MaterialTheme.typography.headlineLarge,
                    color = Color.White,
                )
            }
        }

        Text(
            "Join synchronized crowd light shows right away as a guest, or sign in to keep tickets, snacks, and sponsor perks synced.",
            style = MaterialTheme.typography.bodyMedium,
            color = c.textSecondary,
        )

        Spacer(Modifier.height(4.dp))
        OptiButton("Create Account", onClick = onSignUp, variant = OptiButtonVariant.GRADIENT, modifier = Modifier.fillMaxWidth())
        OptiButton("Log In", onClick = onLogIn, variant = OptiButtonVariant.PRIMARY, modifier = Modifier.fillMaxWidth())
        OptiButton("Continue as Guest", onClick = onContinueGuest, variant = OptiButtonVariant.OUTLINE, modifier = Modifier.fillMaxWidth())
        OptiButton("Close", onClick = onClose, variant = OptiButtonVariant.SECONDARY, modifier = Modifier.fillMaxWidth())
    }
}

@Composable
fun AuthFormScreen(
    signup: Boolean,
    onBack: () -> Unit,
    onSubmit: (name: String, contact: String) -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    var name by remember { mutableStateOf("") }
    var contact by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var showPassword by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.bg)
            .windowInsetsPadding(WindowInsets.statusBars)
    ) {
        SimpleBackHeader(if (signup) "Create Account" else "Log In", onBack)
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            if (errorMsg != null) AlertBanner(errorMsg!!, BadgeTone.ERROR)

            if (signup) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it; errorMsg = null },
                    label = { Text("Display name") },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            OutlinedTextField(
                value = contact,
                onValueChange = { contact = it; errorMsg = null },
                label = { Text("Email or phone") },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
                value = password,
                onValueChange = { password = it; errorMsg = null },
                label = { Text("Password") },
                singleLine = true,
                visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                trailingIcon = {
                    IconButton(onClick = { showPassword = !showPassword }) {
                        Icon(
                            if (showPassword) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                            contentDescription = "Toggle password",
                        )
                    }
                },
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth(),
            )

            Spacer(Modifier.height(6.dp))
            OptiButton(
                text = if (signup) "Create Account" else "Log In",
                onClick = {
                    when {
                        contact.isBlank() -> errorMsg = "Enter an email or phone number."
                        password.length < 4 -> errorMsg = "Password must be at least 4 characters."
                        else -> onSubmit(name.ifBlank { contact.substringBefore("@").ifBlank { "Member" } }, contact)
                    }
                },
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@androidx.annotation.OptIn(markerClass = [ExperimentalGetImage::class])
@Composable
fun JoinEventScreen(
    onBack: () -> Unit,
    onEventFound: (String) -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current

    var code by remember { mutableStateOf("") }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var scannerActive by remember { mutableStateOf(false) }

    val permLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) scannerActive = true
        else errorMsg = "Camera denied. Enter the event code manually below."
    }

    val matchCode: (String) -> Unit = { raw ->
        val cleaned = raw.trim().uppercase()
        val found = MockData.EVENTS.firstOrNull {
            it.code.equals(cleaned, ignoreCase = true) || cleaned.contains(it.code)
        }
        if (found != null) {
            scannerActive = false
            onEventFound(found.id)
        } else {
            errorMsg = "No event matched '$cleaned'. Try SOL-2026, AUR-118, DME-404, or LNT-209."
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.bg)
            .windowInsetsPadding(WindowInsets.statusBars)
    ) {
        SimpleBackHeader("Join Event", onBack)
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text(
                "Scan an organizer QR code as a fast shortcut to join — or type the event code below.",
                style = MaterialTheme.typography.bodyMedium,
                color = c.textSecondary,
            )

            if (errorMsg != null) AlertBanner(errorMsg!!, BadgeTone.CAUTION)

            if (scannerActive) {
                val cameraExecutor = remember { Executors.newSingleThreadExecutor() }
                val scanner = remember { BarcodeScanning.getClient() }
                var activeProvider by remember { mutableStateOf<ProcessCameraProvider?>(null) }
                var activeAnalysis by remember { mutableStateOf<ImageAnalysis?>(null) }
                var activePreview by remember { mutableStateOf<Preview?>(null) }
                var scannerDisposed by remember { mutableStateOf(false) }

                DisposableEffect(Unit) {
                    onDispose {
                        scannerDisposed = true
                        activeAnalysis?.clearAnalyzer()
                        val provider = activeProvider
                        val p = activePreview
                        val a = activeAnalysis
                        if (provider != null && p != null && a != null) {
                            provider.unbind(p, a)
                        }
                        scanner.close()
                        cameraExecutor.shutdown()
                    }
                }
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(260.dp)
                        .clip(RoundedCornerShape(OptiCrowdRadius.Lg))
                        .border(2.dp, c.primary, RoundedCornerShape(OptiCrowdRadius.Lg))
                ) {
                    AndroidView(
                        modifier = Modifier.fillMaxSize(),
                        factory = { ctx ->
                            val previewView = PreviewView(ctx)
                            val future = ProcessCameraProvider.getInstance(ctx)
                            future.addListener({
                                if (scannerDisposed) return@addListener
                                try {
                                    val provider = future.get()
                                    val preview = Preview.Builder().build().also {
                                        it.setSurfaceProvider(previewView.surfaceProvider)
                                    }
                                    val analysis = ImageAnalysis.Builder()
                                        .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                                        .build()
                                    analysis.setAnalyzer(cameraExecutor) { proxy ->
                                        val mediaImage = proxy.image
                                        if (!scannerDisposed && mediaImage != null) {
                                            val image = InputImage.fromMediaImage(mediaImage, proxy.imageInfo.rotationDegrees)
                                            scanner.process(image)
                                                .addOnSuccessListener { barcodes ->
                                                    if (!scannerDisposed) {
                                                        barcodes.firstOrNull()?.rawValue?.let(matchCode)
                                                    }
                                                }
                                                .addOnCompleteListener { proxy.close() }
                                        } else {
                                            proxy.close()
                                        }
                                    }
                                    activeProvider = provider
                                    activePreview = preview
                                    activeAnalysis = analysis
                                    provider.unbindAll()
                                    provider.bindToLifecycle(
                                        lifecycleOwner,
                                        CameraSelector.DEFAULT_BACK_CAMERA,
                                        preview,
                                        analysis,
                                    )
                                } catch (e: Exception) {
                                    if (!scannerDisposed) {
                                        scannerActive = false
                                        errorMsg = "Camera unavailable. Enter the event code manually below."
                                    }
                                }
                            }, ContextCompat.getMainExecutor(ctx))
                            previewView
                        },
                    )
                }
                OptiButton("Close Scanner", { scannerActive = false }, variant = OptiButtonVariant.OUTLINE, modifier = Modifier.fillMaxWidth())
            } else {
                OptiButton(
                    text = "Scan Event QR Code",
                    icon = Icons.Rounded.QrCodeScanner,
                    variant = OptiButtonVariant.GRADIENT,
                    onClick = {
                        val hasPerm = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                            PackageManager.PERMISSION_GRANTED
                        if (hasPerm) scannerActive = true else permLauncher.launch(Manifest.permission.CAMERA)
                    },
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            BentoCard(modifier = Modifier.fillMaxWidth()) {
                Text("ENTER EVENT CODE", style = EyebrowStyle, color = c.textMuted)
                Spacer(Modifier.height(10.dp))
                OutlinedTextField(
                    value = code,
                    onValueChange = { code = it; errorMsg = null },
                    placeholder = { Text("e.g. SOL-2026") },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(12.dp))
                OptiButton("Find Event", { matchCode(code) }, modifier = Modifier.fillMaxWidth())
                Spacer(Modifier.height(8.dp))
            }
        }
    }
}

@Composable
fun ConfirmEventScreen(
    eventId: String,
    onBack: () -> Unit,
    onConfirm: () -> Unit,
) {
    val c = OptiCrowdThemeTokens.colors
    val event = MockData.EVENTS.firstOrNull { it.id == eventId } ?: MockData.EVENTS.first()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.bg)
            .windowInsetsPadding(WindowInsets.statusBars)
    ) {
        SimpleBackHeader("Confirm Event", onBack)
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Image(
                painter = painterResource(event.imageRes),
                contentDescription = event.title,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(210.dp)
                    .clip(RoundedCornerShape(OptiCrowdRadius.Lg)),
            )
            BentoCard(modifier = Modifier.fillMaxWidth()) {
                StatusBadge(event.code, BadgeTone.PRIMARY)
                Spacer(Modifier.height(8.dp))
                Text(event.title, style = MaterialTheme.typography.headlineMedium, color = c.text)
                Spacer(Modifier.height(4.dp))
                Text("${event.venue}, ${event.city}", style = MaterialTheme.typography.bodyMedium, color = c.textSecondary)
                Text("${event.dateLabel} · Starts ${event.startTime}", style = MaterialTheme.typography.bodySmall, color = c.textMuted)
            }
            OptiButton("Join Event", onClick = onConfirm, variant = OptiButtonVariant.GRADIENT, modifier = Modifier.fillMaxWidth())
            OptiButton("Cancel", onClick = onBack, variant = OptiButtonVariant.OUTLINE, modifier = Modifier.fillMaxWidth())
        }
    }
}
