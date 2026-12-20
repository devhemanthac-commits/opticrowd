package com.opticrowd.mobile.ui.components

import android.content.SharedPreferences
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.opticrowd.mobile.core.sync.AwsLiveClient
import com.opticrowd.mobile.core.sync.CognitoOrganizerSession
import com.opticrowd.mobile.core.sync.OrganizerAuthResult
import com.opticrowd.mobile.ui.theme.EyebrowStyle
import com.opticrowd.mobile.ui.theme.OptiCrowdThemeTokens
import kotlinx.coroutines.launch

private enum class AuthPanelMode { SIGNIN, SIGNUP, FORGOT }

fun saveCognitoSessionPrefs(prefs: SharedPreferences, prefix: String, s: CognitoOrganizerSession) {
    prefs.edit()
        .putString("${prefix}_idToken", s.idToken)
        .putString("${prefix}_accessToken", s.accessToken)
        .putString("${prefix}_refreshToken", s.refreshToken ?: "")
        .putString("${prefix}_email", s.email)
        .putString("${prefix}_sub", s.sub)
        .putString("${prefix}_groups", s.groups.joinToString(","))
        .putLong("${prefix}_expiresAtMs", s.expiresAtMs)
        .putString("${prefix}_displayName", s.displayName)
        .apply()
}

fun loadCognitoSessionPrefs(prefs: SharedPreferences, prefix: String): CognitoOrganizerSession? {
    val idToken = prefs.getString("${prefix}_idToken", null) ?: return null
    val accessToken = prefs.getString("${prefix}_accessToken", null) ?: return null
    val email = prefs.getString("${prefix}_email", null) ?: return null
    val sub = prefs.getString("${prefix}_sub", null) ?: return null
    val refresh = prefs.getString("${prefix}_refreshToken", null)?.ifBlank { null }
    val groups = prefs.getString("${prefix}_groups", "")
        ?.split(',')
        ?.map { it.trim() }
        ?.filter { it.isNotEmpty() }
        ?: emptyList()
    val expiresAtMs = prefs.getLong("${prefix}_expiresAtMs", 0L)
    val displayName = prefs.getString("${prefix}_displayName", "") ?: ""
    return CognitoOrganizerSession(
        idToken = idToken,
        accessToken = accessToken,
        refreshToken = refresh,
        email = email,
        sub = sub,
        groups = groups,
        expiresAtMs = expiresAtMs,
        displayName = displayName.ifBlank { email.substringBefore('@') },
    )
}

fun clearCognitoSessionPrefs(prefs: SharedPreferences, prefix: String) {
    prefs.edit()
        .remove("${prefix}_idToken")
        .remove("${prefix}_accessToken")
        .remove("${prefix}_refreshToken")
        .remove("${prefix}_email")
        .remove("${prefix}_sub")
        .remove("${prefix}_groups")
        .remove("${prefix}_expiresAtMs")
        .remove("${prefix}_displayName")
        .apply()
}

@Composable
fun CognitoAuthCard(
    eyebrow: String,
    title: String,
    subtitle: String,
    client: AwsLiveClient,
    clientId: String,
    requireOrganizerGroup: Boolean,
    onAuthenticated: (CognitoOrganizerSession) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = OptiCrowdThemeTokens.colors
    val scope = rememberCoroutineScope()

    var mode by remember { mutableStateOf(AuthPanelMode.SIGNIN) }
    var displayName by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var confirmPassword by remember { mutableStateOf("") }
    var verificationCode by remember { mutableStateOf("") }
    var pendingVerifyEmail by remember { mutableStateOf<String?>(null) }
    var pendingNewPasswordUser by remember { mutableStateOf<Pair<String, String>?>(null) }
    var forgotStepCode by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var statusMsg by remember { mutableStateOf<String?>(null) }

    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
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
            Text(eyebrow, style = EyebrowStyle, color = c.primaryInk)
            Spacer(Modifier.height(4.dp))
            Text(title, style = MaterialTheme.typography.titleLarge, color = c.text)
            Spacer(Modifier.height(4.dp))
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = c.textSecondary)
            Spacer(Modifier.height(12.dp))

            val challenge = pendingNewPasswordUser
            val verifyEmail = pendingVerifyEmail
            when {
                challenge != null -> {
                    OutlinedTextField(
                        value = password,
                        onValueChange = { password = it },
                        label = { Text("New Permanent Password") },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(10.dp))
                    OptiButton(
                        text = if (busy) "Updating…" else "Set Password & Sign In",
                        enabled = !busy && password.length >= 8,
                        variant = OptiButtonVariant.GRADIENT,
                        onClick = {
                            busy = true
                            errorMsg = null
                            scope.launch {
                                try {
                                    val s = client.completeNewPassword(challenge.first, challenge.second, password, clientId)
                                    if (requireOrganizerGroup && !s.groups.contains("organizer")) {
                                        throw IllegalStateException("This account is not in the Cognito organizer group.")
                                    }
                                    pendingNewPasswordUser = null
                                    password = ""
                                    onAuthenticated(s)
                                } catch (e: Exception) {
                                    errorMsg = e.message ?: "Password update failed"
                                } finally {
                                    busy = false
                                }
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                verifyEmail != null -> {
                    Text(
                        "Enter the 6-digit code sent to $verifyEmail",
                        style = MaterialTheme.typography.bodySmall,
                        color = c.textSecondary,
                    )
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = verificationCode,
                        onValueChange = { verificationCode = it.trim() },
                        label = { Text("6-Digit Verification Code") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(10.dp))
                    OptiButton(
                        text = if (busy) "Verifying…" else "Verify Email & Sign In",
                        enabled = !busy && verificationCode.isNotBlank(),
                        variant = OptiButtonVariant.GRADIENT,
                        onClick = {
                            busy = true
                            errorMsg = null
                            scope.launch {
                                try {
                                    client.confirmSignUpCognito(verifyEmail, verificationCode, clientId)
                                    val signInRes = client.signInWithCognito(verifyEmail, password, clientId)
                                    pendingVerifyEmail = null
                                    verificationCode = ""
                                    if (signInRes is OrganizerAuthResult.Authenticated) {
                                        if (requireOrganizerGroup && !signInRes.session.groups.contains("organizer")) {
                                            throw IllegalStateException("Verified! Please sign in with the Organizer app.")
                                        }
                                        password = ""
                                        onAuthenticated(signInRes.session)
                                    } else {
                                        mode = AuthPanelMode.SIGNIN
                                        statusMsg = "Email verified! Sign in below."
                                    }
                                } catch (e: Exception) {
                                    errorMsg = e.message ?: "Verification failed"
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
                            text = "Resend Code",
                            variant = OptiButtonVariant.OUTLINE,
                            enabled = !busy,
                            onClick = {
                                busy = true
                                errorMsg = null
                                scope.launch {
                                    try {
                                        client.resendConfirmationCognito(verifyEmail, clientId)
                                        statusMsg = "Sent a new code to $verifyEmail."
                                    } catch (e: Exception) {
                                        errorMsg = e.message ?: "Could not resend code"
                                    } finally {
                                        busy = false
                                    }
                                }
                            },
                            modifier = Modifier.weight(1f),
                        )
                        OptiButton(
                            text = "Back",
                            variant = OptiButtonVariant.SECONDARY,
                            onClick = { pendingVerifyEmail = null; verificationCode = "" },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }

                else -> {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                        OptiButton(
                            text = "Sign In",
                            variant = if (mode == AuthPanelMode.SIGNIN) OptiButtonVariant.PRIMARY else OptiButtonVariant.OUTLINE,
                            onClick = { mode = AuthPanelMode.SIGNIN; errorMsg = null; statusMsg = null },
                            modifier = Modifier.weight(1f),
                        )
                        OptiButton(
                            text = "Create",
                            variant = if (mode == AuthPanelMode.SIGNUP) OptiButtonVariant.PRIMARY else OptiButtonVariant.OUTLINE,
                            onClick = { mode = AuthPanelMode.SIGNUP; errorMsg = null; statusMsg = null },
                            modifier = Modifier.weight(1f),
                        )
                        OptiButton(
                            text = "Reset",
                            variant = if (mode == AuthPanelMode.FORGOT) OptiButtonVariant.PRIMARY else OptiButtonVariant.OUTLINE,
                            onClick = { mode = AuthPanelMode.FORGOT; forgotStepCode = false; errorMsg = null; statusMsg = null },
                            modifier = Modifier.weight(1f),
                        )
                    }
                    Spacer(Modifier.height(10.dp))

                    if (mode == AuthPanelMode.SIGNUP) {
                        OutlinedTextField(
                            value = displayName,
                            onValueChange = { displayName = it },
                            label = { Text("Display Name") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(8.dp))
                    }

                    OutlinedTextField(
                        value = email,
                        onValueChange = { email = it },
                        label = { Text("Email Address") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(8.dp))

                    if (mode == AuthPanelMode.FORGOT && forgotStepCode) {
                        OutlinedTextField(
                            value = verificationCode,
                            onValueChange = { verificationCode = it.trim() },
                            label = { Text("Email Reset Code") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(8.dp))
                    }

                    if (mode != AuthPanelMode.FORGOT || forgotStepCode) {
                        OutlinedTextField(
                            value = password,
                            onValueChange = { password = it },
                            label = {
                                Text(
                                    when {
                                        mode == AuthPanelMode.FORGOT -> "New Password (8+ chars, A-Z, 0-9, symbol)"
                                        mode == AuthPanelMode.SIGNUP -> "Password (8+ chars, A-Z, a-z, 0-9, symbol)"
                                        else -> "Password"
                                    }
                                )
                            },
                            visualTransformation = PasswordVisualTransformation(),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(8.dp))
                    }

                    if (mode == AuthPanelMode.SIGNUP) {
                        OutlinedTextField(
                            value = confirmPassword,
                            onValueChange = { confirmPassword = it },
                            label = { Text("Confirm Password") },
                            visualTransformation = PasswordVisualTransformation(),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(10.dp))
                    }

                    OptiButton(
                        text = when {
                            busy -> "Please wait…"
                            mode == AuthPanelMode.SIGNUP -> "Create Account"
                            mode == AuthPanelMode.FORGOT && !forgotStepCode -> "Send Reset Code"
                            mode == AuthPanelMode.FORGOT && forgotStepCode -> "Save New Password"
                            else -> "Sign In"
                        },
                        enabled = !busy,
                        variant = OptiButtonVariant.GRADIENT,
                        onClick = {
                            busy = true
                            errorMsg = null
                            statusMsg = null
                            scope.launch {
                                try {
                                    when (mode) {
                                        AuthPanelMode.SIGNIN -> {
                                            when (val res = client.signInWithCognito(email, password, clientId)) {
                                                is OrganizerAuthResult.NewPasswordRequired ->
                                                    pendingNewPasswordUser = res.username to res.sessionToken
                                                is OrganizerAuthResult.Authenticated -> {
                                                    if (requireOrganizerGroup && !res.session.groups.contains("organizer")) {
                                                        throw IllegalStateException("This account is not in the Cognito organizer group. Create an account here in Organizer mode.")
                                                    }
                                                    password = ""
                                                    onAuthenticated(res.session)
                                                }
                                            }
                                        }
                                        AuthPanelMode.SIGNUP -> {
                                            if (password != confirmPassword) {
                                                throw IllegalArgumentException("Passwords do not match.")
                                            }
                                            if (password.length < 8) {
                                                throw IllegalArgumentException("Password must be at least 8 characters (uppercase, lowercase, number, symbol).")
                                            }
                                            val res = client.signUpCognito(email, password, displayName, clientId)
                                            if (res.userConfirmed) {
                                                val signInRes = client.signInWithCognito(res.username, password, clientId)
                                                if (signInRes is OrganizerAuthResult.Authenticated) {
                                                    password = ""
                                                    confirmPassword = ""
                                                    onAuthenticated(signInRes.session)
                                                }
                                            } else {
                                                pendingVerifyEmail = res.username
                                                statusMsg = "Verification code sent to ${res.username}."
                                            }
                                        }
                                        AuthPanelMode.FORGOT -> {
                                            if (!forgotStepCode) {
                                                client.forgotPasswordCognito(email, clientId)
                                                forgotStepCode = true
                                                statusMsg = "Reset code sent to ${email.trim().lowercase()}."
                                            } else {
                                                client.confirmForgotPasswordCognito(email, verificationCode, password, clientId)
                                                forgotStepCode = false
                                                verificationCode = ""
                                                password = ""
                                                mode = AuthPanelMode.SIGNIN
                                                statusMsg = "Password updated! Sign in now."
                                            }
                                        }
                                    }
                                } catch (e: Exception) {
                                    errorMsg = e.message ?: "Authentication failed"
                                } finally {
                                    busy = false
                                }
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        }
    }
}
