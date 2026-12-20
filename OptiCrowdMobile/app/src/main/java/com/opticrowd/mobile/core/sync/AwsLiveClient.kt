package com.opticrowd.mobile.core.sync

import com.opticrowd.mobile.core.config.AwsConfig
import com.opticrowd.mobile.core.protocol.ClockSync
import com.opticrowd.mobile.core.spatial.ArUcoFrameDetection
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.UUID
import java.util.concurrent.TimeUnit

data class ResolvedEventInfo(
    val eventId: String,
    val joinCode: String,
    val name: String,
    val venue: String,
    val status: String,
    val zoneId: String,
    val mapVersion: Int,
    val slotsAvailable: Int,
    val totalSlots: Int,
)

data class LiveGuestSession(
    val eventId: String,
    val joinCode: String,
    val eventName: String,
    val venue: String,
    val participantId: String,
    val guestToken: String,
    val markerId: Int?,
    val slot: String,
    val label: String,
    val u: Double,
    val v: Double,
    val zoneId: String,
)

data class LiveSlotState(
    val slot: String,
    val label: String,
    val u: Double,
    val v: Double,
    val occupied: Boolean,
    val participantId: String?,
    val displayName: String? = null,
    val markerId: Int?,
    val mappingSource: String = "ORIGIN_0_0",
    val positionStale: Boolean = false,
    val motionState: String = "STATIONARY",
    val trackingState: String = "normal",
    val connected: Boolean,
    val ready: Boolean,
    val syncUncertaintyMs: Double?,
    val positionUpdatedAtMs: Long? = null,
)

data class CognitoSignUpResult(
    val username: String,
    val userConfirmed: Boolean,
)

data class OrganizerEventSummary(
    val eventId: String,
    val joinCode: String,
    val name: String,
    val venue: String,
    val status: String,
    val updatedAtMs: Long,
)

data class UserJoinedEventSummary(
    val eventId: String,
    val joinCode: String,
    val eventName: String,
    val venue: String,
    val slot: String,
    val markerId: Int?,
    val joinedAtMs: Long,
)

data class UserAccountMe(
    val sub: String,
    val email: String,
    val displayName: String,
    val role: String,
    val groups: List<String>,
    val joinedEvents: List<UserJoinedEventSummary>,
    val organizedEvents: List<OrganizerEventSummary>,
)

data class AnchorObservation(
    val anchorId: Int,
    val u: Double,
    val v: Double,
    val confidence: Double = 0.95,
)

data class LiveManifestData(
    val eventId: String,
    val showVersion: Int,
    val mapVersion: Int,
    val title: String,
    val status: String,
    val authorityEpoch: Int,
    val startAtMs: Long,
    val durationMs: Long,
    val leaseUntilMs: Long,
    val effect: String,
    val paletteHex: List<String>,
    val speedHz: Double,
    val directionDeg: Double,
    val originU: Double,
    val originV: Double,
    val seed: Int,
    val countdownFrom: Int,
    val maxBrightness: Double,
    val reducedMotion: Boolean,
)

data class LiveSnapshot(
    val serverNowMs: Long,
    val eventId: String,
    val joinCode: String,
    val name: String,
    val venue: String,
    val eventStatus: String,
    val mapVersion: Int,
    val authorityEpoch: Int,
    val showVersion: Int,
    val showStatus: String,
    val startAtMs: Long?,
    val durationMs: Long,
    val leaseUntilMs: Long?,
    val slots: List<LiveSlotState>,
    val occupiedCount: Int,
    val connectedCount: Int,
    val readyCount: Int,
    val manifest: LiveManifestData?,
    val hasDraftMap: Boolean,
    val draftAcceptedCount: Int,
)

data class CognitoOrganizerSession(
    val idToken: String,
    val accessToken: String,
    val refreshToken: String?,
    val email: String,
    val sub: String,
    val groups: List<String>,
    val expiresAtMs: Long,
    val displayName: String = "",
)

sealed class OrganizerAuthResult {
    data class Authenticated(val session: CognitoOrganizerSession) : OrganizerAuthResult()
    data class NewPasswordRequired(val username: String, val sessionToken: String) : OrganizerAuthResult()
}

data class CameraSessionInfo(
    val eventId: String,
    val sessionId: String,
    val zoneId: String,
    val registrationEpoch: Int,
    val pairingCode: String,
    val expiresAtMs: Long,
)

data class PairedCameraInfo(
    val eventId: String,
    val sessionId: String,
    val zoneId: String,
    val cameraToken: String,
    val eventName: String,
    val joinCode: String,
)

data class AllocatedMarkerInfo(
    val markerId: Int,
    val participantId: String,
    val slot: String,
    val connected: Boolean,
)

data class ObservationSubmitResult(
    val acceptedCount: Int,
    val rejectedCount: Int,
    val expectedCount: Int,
    val warnings: List<String>,
    val mappedPositions: List<Triple<Int, Double, Double>>,
)

class AwsApiException(val statusCode: Int, val errorCode: String, override val message: String) : IOException(message)

/**
 * Production HTTPS client connecting directly to OptiCrowd's AWS API Gateway (opticrowd-dev)
 * and Amazon Cognito User Pool. Zero localhost, zero LAN IP, zero embedded IAM credentials.
 */
class AwsLiveClient(
    private val apiBaseUrl: String = AwsConfig.HTTP_API_BASE_URL,
    private val region: String = AwsConfig.AWS_REGION,
    private val cognitoClientId: String = AwsConfig.COGNITO_CLIENT_ID,
    transport: OkHttpClient.Builder = OkHttpClient.Builder(),
) {
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()
    private val cognitoMedia = "application/x-amz-json-1.1".toMediaType()

    private val http = transport
        .connectTimeout(6, TimeUnit.SECONDS)
        .readTimeout(8, TimeUnit.SECONDS)
        .writeTimeout(8, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()

    private fun base(): String = apiBaseUrl.trimEnd('/')

    private suspend fun requestJson(
        path: String,
        method: String = "GET",
        bearerToken: String? = null,
        body: JSONObject? = null,
    ): Pair<Int, JSONObject> = withContext(Dispatchers.IO) {
        val builder = Request.Builder()
            .url("${base()}$path")
            .header("Accept", "application/json")
            .header("Cache-Control", "no-store")
        if (!bearerToken.isNullOrBlank()) {
            builder.header("Authorization", "Bearer $bearerToken")
        }
        when (method) {
            "GET" -> builder.get()
            "POST" -> builder.post((body ?: JSONObject()).toString().toRequestBody(jsonMedia))
            "PUT" -> builder.put((body ?: JSONObject()).toString().toRequestBody(jsonMedia))
            "PATCH" -> builder.patch((body ?: JSONObject()).toString().toRequestBody(jsonMedia))
            else -> throw IllegalArgumentException("Unsupported method: $method")
        }
        http.newCall(builder.build()).execute().use { res ->
            val raw = res.body?.string().orEmpty()
            val obj = try { if (raw.isNotBlank()) JSONObject(raw) else JSONObject() } catch (_: Exception) { JSONObject() }
            if (!res.isSuccessful) {
                val errCode = obj.optString("error", "HTTP_${res.code}")
                val msg = obj.optString("message", errCode)
                throw AwsApiException(res.code, errCode, msg)
            }
            res.code to obj
        }
    }

    suspend fun checkHealth(): Boolean = try {
        val (_, json) = requestJson("/health")
        json.optString("status") == "healthy"
    } catch (_: Exception) {
        false
    }

    /** NTP-style 5-sample low-RTT monotonic clock offset estimate. */
    suspend fun syncClockOffsetMs(): Pair<Double, Double> = withContext(Dispatchers.IO) {
        var bestRtt = Double.MAX_VALUE
        var bestOffset = 0.0
        for (i in 0 until 5) {
            try {
                val t1 = ClockSync.monotonicNowMs()
                val req = Request.Builder()
                    .url("${base()}/time")
                    .header("Cache-Control", "no-store")
                    .get()
                    .build()
                http.newCall(req).execute().use { res ->
                    val t4 = ClockSync.monotonicNowMs()
                    if (!res.isSuccessful) return@use
                    val obj = JSONObject(res.body?.string().orEmpty())
                    val t2 = obj.optDouble("serverRecvMs", Double.NaN)
                    val t3 = obj.optDouble("serverSendMs", Double.NaN)
                    if (t2.isNaN() || t3.isNaN()) return@use
                    val rawRtt = (t4 - t1) - (t3 - t2)
                    if (rawRtt >= -2.0) {
                        val rtt = rawRtt.coerceAtLeast(0.0)
                        if (rtt <= bestRtt) {
                            bestRtt = rtt
                            bestOffset = ((t2 - t1) + (t3 - t4)) * 0.5
                        }
                    }
                }
            } catch (_: Exception) {
                // ignore individual dropped probe
            }
        }
        val uncertainty = if (bestRtt < Double.MAX_VALUE) (bestRtt * 0.5).coerceAtLeast(1.0) else 250.0
        bestOffset to uncertainty
    }

    suspend fun resolveEvent(code: String): ResolvedEventInfo {
        val (_, obj) = requestJson(
            path = "/events/resolve",
            method = "POST",
            body = JSONObject().put("code", code.trim().uppercase()),
        )
        return ResolvedEventInfo(
            eventId = obj.getString("eventId"),
            joinCode = obj.getString("joinCode"),
            name = obj.optString("name", "OptiCrowd Event"),
            venue = obj.optString("venue", "Main Venue"),
            status = obj.optString("status", "OPEN"),
            zoneId = obj.optString("zoneId", "ZONE_A"),
            mapVersion = obj.optInt("mapVersion", 1),
            slotsAvailable = obj.optInt("slotsAvailable", 0),
            totalSlots = obj.optInt("totalSlots", 4),
        )
    }

    suspend fun joinEvent(
        eventId: String,
        joinCode: String,
        existingParticipantId: String? = null,
        existingGuestToken: String? = null,
    ): LiveGuestSession {
        val body = JSONObject().put("code", joinCode.trim().uppercase())
        if (!existingParticipantId.isNullOrBlank()) body.put("participantId", existingParticipantId)
        if (!existingGuestToken.isNullOrBlank()) body.put("guestToken", existingGuestToken)
        val (_, obj) = requestJson(
            path = "/events/${encode(eventId)}/join",
            method = "POST",
            bearerToken = existingGuestToken,
            body = body,
        )
        return LiveGuestSession(
            eventId = obj.getString("eventId"),
            joinCode = obj.getString("joinCode"),
            eventName = obj.optString("eventName", "OptiCrowd Event"),
            venue = obj.optString("venue", "Main Venue"),
            participantId = obj.getString("participantId"),
            guestToken = obj.getString("guestToken"),
            markerId = if (obj.has("markerId") && !obj.isNull("markerId")) obj.getInt("markerId") else null,
            slot = obj.optString("slot", "TL"),
            label = obj.optString("label", "Position"),
            u = obj.optDouble("u", 0.5),
            v = obj.optDouble("v", 0.5),
            zoneId = obj.optString("zoneId", "ZONE_A"),
        )
    }

    suspend fun leaveEvent(eventId: String, guestToken: String) {
        requestJson(path = "/events/${encode(eventId)}/leave", method = "POST", bearerToken = guestToken)
    }

    suspend fun fetchGuestSnapshot(eventId: String, guestToken: String): LiveSnapshot {
        val (_, obj) = requestJson(path = "/events/${encode(eventId)}/snapshot", bearerToken = guestToken)
        return parseSnapshot(obj)
    }

    suspend fun sendReadyAck(
        eventId: String,
        guestToken: String,
        epoch: Int,
        showVersion: Int,
        mapVersion: Int,
        uncertaintyMs: Double,
    ) {
        requestJson(
            path = "/events/${encode(eventId)}/ready",
            method = "POST",
            bearerToken = guestToken,
            body = JSONObject()
                .put("epoch", epoch)
                .put("showVersion", showVersion)
                .put("mapVersion", mapVersion)
                .put("uncertaintyMs", uncertaintyMs),
        )
    }

    // ── Cognito Authentication (Organizer & Attendee Public Clients, Zero Secrets) ──

    suspend fun signInOrganizer(email: String, password: String): OrganizerAuthResult =
        signInWithCognito(email, password, cognitoClientId)

    suspend fun signInWithCognito(
        email: String,
        password: String,
        clientId: String = cognitoClientId,
    ): OrganizerAuthResult = withContext(Dispatchers.IO) {
        val username = email.trim().lowercase()
        val payload = JSONObject()
            .put("AuthFlow", "USER_PASSWORD_AUTH")
            .put("ClientId", clientId)
            .put("AuthParameters", JSONObject().put("USERNAME", username).put("PASSWORD", password))
        val obj = callCognito("AWSCognitoIdentityProviderService.InitiateAuth", payload)
        if (obj.optString("ChallengeName") == "NEW_PASSWORD_REQUIRED") {
            return@withContext OrganizerAuthResult.NewPasswordRequired(username, obj.getString("Session"))
        }
        val auth = obj.getJSONObject("AuthenticationResult")
        OrganizerAuthResult.Authenticated(parseCognitoSession(username, auth, null))
    }

    suspend fun completeNewPassword(
        username: String,
        sessionToken: String,
        newPassword: String,
        clientId: String = cognitoClientId,
    ): CognitoOrganizerSession = withContext(Dispatchers.IO) {
        val payload = JSONObject()
            .put("ChallengeName", "NEW_PASSWORD_REQUIRED")
            .put("ClientId", clientId)
            .put("Session", sessionToken)
            .put("ChallengeResponses", JSONObject().put("USERNAME", username).put("NEW_PASSWORD", newPassword))
        val obj = callCognito("AWSCognitoIdentityProviderService.RespondToAuthChallenge", payload)
        parseCognitoSession(username, obj.getJSONObject("AuthenticationResult"), null)
    }

    suspend fun refreshCognitoSession(
        current: CognitoOrganizerSession,
        clientId: String = cognitoClientId,
    ): CognitoOrganizerSession = withContext(Dispatchers.IO) {
        val refresh = current.refreshToken
            ?: throw AwsApiException(401, "SESSION_EXPIRED", "Session expired — please sign in again.")
        val payload = JSONObject()
            .put("AuthFlow", "REFRESH_TOKEN_AUTH")
            .put("ClientId", clientId)
            .put("AuthParameters", JSONObject().put("REFRESH_TOKEN", refresh))
        val obj = callCognito("AWSCognitoIdentityProviderService.InitiateAuth", payload)
        parseCognitoSession(current.email, obj.getJSONObject("AuthenticationResult"), refresh)
    }

    suspend fun signUpCognito(
        email: String,
        password: String,
        displayName: String = "",
        clientId: String = cognitoClientId,
    ): CognitoSignUpResult = withContext(Dispatchers.IO) {
        val username = email.trim().lowercase()
        val attrs = JSONArray().put(JSONObject().put("Name", "email").put("Value", username))
        val cleanName = displayName.trim().take(50)
        if (cleanName.isNotEmpty()) {
            attrs.put(JSONObject().put("Name", "name").put("Value", cleanName))
        }
        val payload = JSONObject()
            .put("ClientId", clientId)
            .put("Username", username)
            .put("Password", password)
            .put("UserAttributes", attrs)
        val obj = callCognito("AWSCognitoIdentityProviderService.SignUp", payload)
        CognitoSignUpResult(
            username = username,
            userConfirmed = obj.optBoolean("UserConfirmed", false),
        )
    }

    suspend fun confirmSignUpCognito(
        username: String,
        code: String,
        clientId: String = cognitoClientId,
    ): Unit = withContext(Dispatchers.IO) {
        val payload = JSONObject()
            .put("ClientId", clientId)
            .put("Username", username.trim().lowercase())
            .put("ConfirmationCode", code.trim())
        callCognito("AWSCognitoIdentityProviderService.ConfirmSignUp", payload)
    }

    suspend fun resendConfirmationCognito(
        username: String,
        clientId: String = cognitoClientId,
    ): Unit = withContext(Dispatchers.IO) {
        val payload = JSONObject()
            .put("ClientId", clientId)
            .put("Username", username.trim().lowercase())
        callCognito("AWSCognitoIdentityProviderService.ResendConfirmationCode", payload)
    }

    suspend fun forgotPasswordCognito(
        email: String,
        clientId: String = cognitoClientId,
    ): Unit = withContext(Dispatchers.IO) {
        val payload = JSONObject()
            .put("ClientId", clientId)
            .put("Username", email.trim().lowercase())
        callCognito("AWSCognitoIdentityProviderService.ForgotPassword", payload)
    }

    suspend fun confirmForgotPasswordCognito(
        email: String,
        code: String,
        newPassword: String,
        clientId: String = cognitoClientId,
    ): Unit = withContext(Dispatchers.IO) {
        val payload = JSONObject()
            .put("ClientId", clientId)
            .put("Username", email.trim().lowercase())
            .put("ConfirmationCode", code.trim())
            .put("Password", newPassword)
        callCognito("AWSCognitoIdentityProviderService.ConfirmForgotPassword", payload)
    }

    suspend fun fetchMe(idToken: String): UserAccountMe {
        val (_, obj) = requestJson(path = "/me", bearerToken = idToken)
        val p = obj.getJSONObject("profile")
        val groups = mutableListOf<String>()
        val gArr = p.optJSONArray("groups")
        if (gArr != null) {
            for (i in 0 until gArr.length()) groups.add(gArr.optString(i))
        }
        val joined = mutableListOf<UserJoinedEventSummary>()
        val jArr = obj.optJSONArray("joinedEvents")
        if (jArr != null) {
            for (i in 0 until jArr.length()) {
                val it = jArr.getJSONObject(i)
                joined.add(
                    UserJoinedEventSummary(
                        eventId = it.optString("eventId"),
                        joinCode = it.optString("joinCode"),
                        eventName = it.optString("eventName", "OptiCrowd Event"),
                        venue = it.optString("venue", ""),
                        slot = it.optString("slot", "TL"),
                        markerId = if (it.has("markerId") && !it.isNull("markerId")) it.optInt("markerId") else null,
                        joinedAtMs = it.optLong("joinedAtMs", 0L),
                    )
                )
            }
        }
        val orgEvents = mutableListOf<OrganizerEventSummary>()
        val oArr = obj.optJSONArray("organizedEvents")
        if (oArr != null) {
            for (i in 0 until oArr.length()) {
                val it = oArr.getJSONObject(i)
                orgEvents.add(
                    OrganizerEventSummary(
                        eventId = it.optString("eventId"),
                        joinCode = it.optString("joinCode"),
                        name = it.optString("name", "OptiCrowd Event"),
                        venue = it.optString("venue", ""),
                        status = it.optString("status", "OPEN"),
                        updatedAtMs = it.optLong("updatedAtMs", 0L),
                    )
                )
            }
        }
        return UserAccountMe(
            sub = p.optString("sub"),
            email = p.optString("email"),
            displayName = p.optString("displayName"),
            role = p.optString("role", "participant"),
            groups = groups,
            joinedEvents = joined,
            organizedEvents = orgEvents,
        )
    }

    suspend fun updateMyDisplayName(idToken: String, displayName: String): String {
        val (_, obj) = requestJson(
            path = "/me",
            method = "PUT",
            bearerToken = idToken,
            body = JSONObject().put("displayName", displayName.trim()),
        )
        return obj.optJSONObject("profile")?.optString("displayName", displayName.trim()) ?: displayName.trim()
    }

    suspend fun joinEventAsUser(
        eventId: String,
        joinCode: String,
        idToken: String,
        displayName: String? = null,
    ): LiveGuestSession {
        val body = JSONObject().put("code", joinCode.trim().uppercase())
        if (!displayName.isNullOrBlank()) body.put("displayName", displayName.trim().take(32))
        val (_, obj) = requestJson(
            path = "/me/events/${encode(eventId)}/join",
            method = "POST",
            bearerToken = idToken,
            body = body,
        )
        return LiveGuestSession(
            eventId = obj.getString("eventId"),
            joinCode = obj.getString("joinCode"),
            eventName = obj.optString("eventName", "OptiCrowd Event"),
            venue = obj.optString("venue", "Main Venue"),
            participantId = obj.getString("participantId"),
            guestToken = obj.getString("guestToken"),
            markerId = if (obj.has("markerId") && !obj.isNull("markerId")) obj.getInt("markerId") else null,
            slot = obj.optString("slot", "TL"),
            label = obj.optString("label", "Position"),
            u = obj.optDouble("u", 0.5),
            v = obj.optDouble("v", 0.5),
            zoneId = obj.optString("zoneId", "ZONE_A"),
        )
    }

    private fun callCognito(target: String, body: JSONObject): JSONObject {
        val req = Request.Builder()
            .url("https://cognito-idp.$region.amazonaws.com/")
            .header("Content-Type", "application/x-amz-json-1.1")
            .header("X-Amz-Target", target)
            .post(body.toString().toRequestBody(cognitoMedia))
            .build()
        http.newCall(req).execute().use { res ->
            val raw = res.body?.string().orEmpty()
            val obj = try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
            if (!res.isSuccessful) {
                val code = obj.optString("__type", "AuthError").substringAfter('#')
                val msg = obj.optString("message", code)
                throw AwsApiException(res.code, code, msg)
            }
            return obj
        }
    }

    private fun parseCognitoSession(emailFallback: String, auth: JSONObject, oldRefresh: String?): CognitoOrganizerSession {
        val idToken = auth.getString("IdToken")
        val claims = parseJwtClaims(idToken)
        val groups = mutableListOf<String>()
        val rawGroups = claims.opt("cognito:groups")
        if (rawGroups is JSONArray) {
            for (i in 0 until rawGroups.length()) groups.add(rawGroups.optString(i))
        } else if (rawGroups is String && rawGroups.isNotBlank()) {
            groups.addAll(rawGroups.split(Regex("[\\s,]+")).filter { it.isNotBlank() })
        }
        val resolvedEmail = claims.optString("email", emailFallback).trim().lowercase()
        val rawName = claims.optString("name", "").trim()
        val resolvedName = rawName.ifBlank { resolvedEmail.substringBefore('@').ifBlank { "User" } }
        val expiresInSec = auth.optLong("ExpiresIn", 3600L).coerceAtLeast(60L)
        return CognitoOrganizerSession(
            idToken = idToken,
            accessToken = auth.getString("AccessToken"),
            refreshToken = auth.optString("RefreshToken").ifBlank { oldRefresh ?: "" }.ifBlank { null },
            email = resolvedEmail,
            sub = claims.optString("sub", ""),
            groups = groups,
            expiresAtMs = System.currentTimeMillis() + expiresInSec * 1000L,
            displayName = resolvedName,
        )
    }

    private fun parseJwtClaims(jwt: String): JSONObject {
        val parts = jwt.split('.')
        if (parts.size < 2) return JSONObject()
        val decoded = android.util.Base64.decode(parts[1], android.util.Base64.URL_SAFE or android.util.Base64.NO_PADDING)
        return JSONObject(String(decoded, Charsets.UTF_8))
    }

    // ── Organizer & Optical Camera Scanner AWS Endpoints ──

    suspend fun listOrganizerEvents(idToken: String): List<OrganizerEventSummary> {
        val (_, obj) = requestJson(path = "/events", bearerToken = idToken)
        val arr = obj.optJSONArray("events") ?: return emptyList()
        return buildList {
            for (i in 0 until arr.length()) {
                val it = arr.getJSONObject(i)
                add(
                    OrganizerEventSummary(
                        eventId = it.optString("eventId"),
                        joinCode = it.optString("joinCode"),
                        name = it.optString("name", "OptiCrowd Event"),
                        venue = it.optString("venue", ""),
                        status = it.optString("status", "OPEN"),
                        updatedAtMs = it.optLong("updatedAtMs", 0L),
                    )
                )
            }
        }
    }

    suspend fun createEvent(
        eventId: String,
        joinCode: String,
        name: String,
        venue: String,
        idToken: String,
    ): LiveSnapshot {
        val body = JSONObject()
            .put("eventId", eventId.trim())
            .put("joinCode", joinCode.trim().uppercase())
            .put("name", name.trim())
            .put("venue", venue.trim())
            .put("status", "OPEN")
        val (_, obj) = requestJson(path = "/events", method = "POST", bearerToken = idToken, body = body)
        return parseSnapshot(obj)
    }

    suspend fun updateEvent(
        eventId: String,
        joinCode: String,
        name: String,
        venue: String,
        status: String,
        idToken: String,
    ): LiveSnapshot {
        val body = JSONObject()
            .put("joinCode", joinCode.trim().uppercase())
            .put("name", name.trim())
            .put("venue", venue.trim())
            .put("status", status)
        val (_, obj) = requestJson(path = "/events/${encode(eventId)}", method = "PATCH", bearerToken = idToken, body = body)
        return parseSnapshot(obj)
    }

    suspend fun approveManualPositions(
        eventId: String,
        idToken: String,
        positions: Map<String, Pair<Double, Double>>,
        mappingSource: String = "MANUAL_GRID",
    ): LiveSnapshot {
        val participants = JSONObject()
        for ((pid, pos) in positions) {
            participants.put(
                pid,
                JSONObject()
                    .put("u", pos.first)
                    .put("v", pos.second)
                    .put("mappingSource", mappingSource),
            )
        }
        val body = JSONObject()
            .put("participants", participants)
            .put("forceBoundary", true)
        val (_, obj) = requestJson(
            path = "/events/${encode(eventId)}/maps/approve",
            method = "POST",
            bearerToken = idToken,
            body = body,
        )
        return parseSnapshot(obj.optJSONObject("snapshot") ?: obj)
    }

    suspend fun prepareShow(
        eventId: String,
        idToken: String,
        effect: String,
        paletteHex: List<String>,
        speedHz: Double = 0.25,
        directionDeg: Double = 35.0,
        maxBrightness: Double = 0.9,
        durationSec: Int = 60,
    ): LiveSnapshot {
        val durationMs = durationSec.coerceIn(10, 300) * 1000L
        val step = JSONObject()
            .put("id", "show_${effect.lowercase()}")
            .put("effect", effect)
            .put("offsetMs", 0L)
            .put("durationMs", durationMs)
            .put("transitionInMs", 350L)
            .put("palette", JSONArray(paletteHex))
            .put(
                "parameters",
                JSONObject()
                    .put("speedHz", speedHz)
                    .put("directionDeg", directionDeg)
                    .put("originU", 0.5)
                    .put("originV", 0.5)
                    .put("seed", 2027)
                    .put("countdownFrom", 5),
            )
        val manifest = JSONObject()
            .put("title", "$effect Look")
            .put("durationMs", durationMs)
            .put("timeline", JSONArray().put(step))
            .put(
                "safetyProfile",
                JSONObject()
                    .put("maxBrightness", maxBrightness)
                    .put("maxTransitionHz", 1.5)
                    .put("reducedMotion", false),
            )
            .put(
                "reducedMotionFallback",
                JSONObject()
                    .put("effect", "SOLID")
                    .put("palette", JSONArray(listOf(paletteHex.getOrElse(1) { "#3B82F6" }))),
            )
        val body = JSONObject()
            .put("manifest", manifest)
            .put("prepareWindowMs", 120_000L)
        val (_, obj) = requestJson(
            path = "/events/${encode(eventId)}/control/prepare",
            method = "POST",
            bearerToken = idToken,
            body = body,
        )
        return parseSnapshot(obj.optJSONObject("snapshot") ?: obj)
    }

    suspend fun commitShow(
        eventId: String,
        idToken: String,
        epoch: Int,
        showVersion: Int,
        mapVersion: Int,
        leadTimeMs: Long = 2_500L,
        leaseMs: Long = 30_000L,
    ): LiveSnapshot {
        val body = JSONObject()
            .put("epoch", epoch)
            .put("showVersion", showVersion)
            .put("mapVersion", mapVersion)
            .put("leadTimeMs", leadTimeMs)
            .put("leaseMs", leaseMs)
        val (_, obj) = requestJson(
            path = "/events/${encode(eventId)}/control/commit",
            method = "POST",
            bearerToken = idToken,
            body = body,
        )
        return parseSnapshot(obj.optJSONObject("snapshot") ?: obj)
    }

    suspend fun renewLease(
        eventId: String,
        idToken: String,
        epoch: Int,
        showVersion: Int,
        leaseMs: Long = 30_000L,
    ) {
        val body = JSONObject()
            .put("epoch", epoch)
            .put("showVersion", showVersion)
            .put("leaseMs", leaseMs)
        requestJson(
            path = "/events/${encode(eventId)}/control/renew",
            method = "POST",
            bearerToken = idToken,
            body = body,
        )
    }

    suspend fun stopShow(eventId: String, idToken: String): LiveSnapshot {
        val (_, obj) = requestJson(
            path = "/events/${encode(eventId)}/control/stop",
            method = "POST",
            bearerToken = idToken,
            body = JSONObject(),
        )
        return parseSnapshot(obj.optJSONObject("snapshot") ?: obj)
    }

    suspend fun fetchOrganizerSnapshot(eventId: String, idToken: String): LiveSnapshot {
        val (_, obj) = requestJson(path = "/events/${encode(eventId)}/organizer/snapshot", bearerToken = idToken)
        return parseSnapshot(obj)
    }

    suspend fun openCameraSession(eventId: String, idToken: String, zoneId: String = "ZONE_A"): CameraSessionInfo {
        val (_, obj) = requestJson(
            path = "/events/${encode(eventId)}/camera-sessions",
            method = "POST",
            bearerToken = idToken,
            body = JSONObject().put("zoneId", zoneId),
        )
        return CameraSessionInfo(
            eventId = obj.getString("eventId"),
            sessionId = obj.getString("sessionId"),
            zoneId = obj.optString("zoneId", zoneId),
            registrationEpoch = obj.optInt("registrationEpoch", 1),
            pairingCode = obj.getString("pairingCode"),
            expiresAtMs = obj.optLong("expiresAtMs", 0L),
        )
    }

    suspend fun pairCameraSession(eventId: String, sessionId: String, pairingCode: String): PairedCameraInfo {
        val (_, obj) = requestJson(
            path = "/events/${encode(eventId)}/camera-sessions/${encode(sessionId)}/pair",
            method = "POST",
            body = JSONObject().put("pairingCode", pairingCode),
        )
        return PairedCameraInfo(
            eventId = obj.getString("eventId"),
            sessionId = obj.getString("sessionId"),
            zoneId = obj.optString("zoneId", "ZONE_A"),
            cameraToken = obj.getString("cameraToken"),
            eventName = obj.optString("eventName", "OptiCrowd Event"),
            joinCode = obj.optString("joinCode", ""),
        )
    }

    suspend fun fetchAllocatedMarkers(eventId: String, cameraToken: String): List<AllocatedMarkerInfo> {
        val (_, obj) = requestJson(path = "/events/${encode(eventId)}/markers", bearerToken = cameraToken)
        val arr = obj.optJSONArray("markers") ?: return emptyList()
        return buildList {
            for (i in 0 until arr.length()) {
                val m = arr.getJSONObject(i)
                if (m.has("markerId") && !m.isNull("markerId")) {
                    add(
                        AllocatedMarkerInfo(
                            markerId = m.getInt("markerId"),
                            participantId = m.getString("participantId"),
                            slot = m.optString("slot", ""),
                            connected = m.optBoolean("connected", false),
                        )
                    )
                }
            }
        }
    }

    suspend fun submitObservations(
        eventId: String,
        cameraToken: String,
        cameraSessionId: String,
        seq: Int,
        frameWidth: Int,
        frameHeight: Int,
        detections: List<ArUcoFrameDetection>,
        anchors: List<AnchorObservation> = emptyList(),
        captureMode: String = "SNAPSHOT",
    ): ObservationSubmitResult {
        val detArr = JSONArray()
        for (d in detections) {
            val cornersArr = JSONArray()
            for ((cx, cy) in d.corners) {
                cornersArr.put(JSONArray().put(cx).put(cy))
            }
            detArr.put(
                JSONObject()
                    .put("markerId", d.markerId)
                    .put("u", d.u)
                    .put("v", d.v)
                    .put("corners", cornersArr)
                    .put("apparentAreaRatio", d.apparentAreaRatio)
                    .put("dwellFrames", d.dwellFrames)
                    .put("trackingState", d.trackingState)
                    .put("uncertainty", d.uncertainty)
                    .put("qualityFlags", JSONArray(d.qualityFlags))
            )
        }
        val anchorArr = JSONArray()
        for (a in anchors) {
            anchorArr.put(
                JSONObject()
                    .put("anchorId", a.anchorId)
                    .put("u", a.u)
                    .put("v", a.v)
                    .put("confidence", a.confidence)
            )
        }
        val body = JSONObject()
            .put("schemaVersion", "1.0")
            .put("eventId", eventId)
            .put("zoneId", "ZONE_A")
            .put("cameraSessionId", cameraSessionId)
            .put("idempotencyKey", UUID.randomUUID().toString())
            .put("seq", seq)
            .put("capturedAtMs", System.currentTimeMillis())
            .put("frame", "view-normalized")
            .put("captureMode", captureMode)
            .put(
                "cameraMeta",
                JSONObject()
                    .put("widthPx", frameWidth)
                    .put("heightPx", frameHeight)
                    .put("facing", "rear")
                    .put("deviceOrientationDeg", 0),
            )
            .put("anchors", anchorArr)
            .put("detections", detArr)
            .put("rejectedCount", 0)
        val (_, obj) = requestJson(
            path = "/events/${encode(eventId)}/maps/observations",
            method = "POST",
            bearerToken = cameraToken,
            body = body,
        )
        val draft = obj.optJSONObject("draftMap") ?: JSONObject()
        val warns = mutableListOf<String>()
        val wArr = draft.optJSONArray("warnings")
        if (wArr != null) {
            for (i in 0 until wArr.length()) warns.add(wArr.optString(i))
        }
        val mapped = mutableListOf<Triple<Int, Double, Double>>()
        val pObj = draft.optJSONObject("participants")
        if (pObj != null) {
            val keys = pObj.keys()
            while (keys.hasNext()) {
                val item = pObj.getJSONObject(keys.next())
                if (item.has("markerId") && !item.isNull("markerId")) {
                    mapped.add(Triple(item.getInt("markerId"), item.getDouble("u"), item.getDouble("v")))
                }
            }
        }
        return ObservationSubmitResult(
            acceptedCount = draft.optInt("acceptedCount", mapped.size),
            rejectedCount = draft.optInt("rejectedCount", 0),
            expectedCount = draft.optInt("expectedCount", 4),
            warnings = warns,
            mappedPositions = mapped.sortedBy { it.first },
        )
    }

    suspend fun approveMap(eventId: String, idToken: String, forceBoundary: Boolean = false): Int {
        val (_, obj) = requestJson(
            path = "/events/${encode(eventId)}/maps/approve",
            method = "POST",
            bearerToken = idToken,
            body = JSONObject().put("forceBoundary", forceBoundary),
        )
        return obj.optInt("mapVersion", 1)
    }

    suspend fun reportPose(
        eventId: String,
        guestToken: String,
        motionState: String,
        trackingState: String,
        positionStale: Boolean,
        arCapability: String,
        seq: Int,
        u: Double? = null,
        v: Double? = null,
        mappingSource: String? = null,
    ): LiveSnapshot {
        val body = JSONObject()
            .put("motionState", motionState)
            .put("trackingState", trackingState)
            .put("positionStale", positionStale)
            .put("arCapability", arCapability)
            .put("seq", seq)
            .put("observedAtMs", System.currentTimeMillis())
        if (u != null && v != null) {
            body.put("u", u)
            body.put("v", v)
        }
        if (!mappingSource.isNullOrBlank()) {
            body.put("mappingSource", mappingSource)
        }
        val (_, obj) = requestJson(
            path = "/events/${encode(eventId)}/pose",
            method = "POST",
            bearerToken = guestToken,
            body = body,
        )
        return parseSnapshot(obj.optJSONObject("snapshot") ?: obj)
    }

    suspend fun closeCameraSession(eventId: String, sessionId: String, token: String) {
        try {
            requestJson(
                path = "/events/${encode(eventId)}/camera-sessions/${encode(sessionId)}/close",
                method = "POST",
                bearerToken = token,
            )
        } catch (_: Exception) {
            // Best effort cleanup
        }
    }

    private fun parseSnapshot(obj: JSONObject): LiveSnapshot {
        val slots = mutableListOf<LiveSlotState>()
        val arr = obj.optJSONArray("slots")
        if (arr != null) {
            for (i in 0 until arr.length()) {
                val s = arr.getJSONObject(i)
                slots.add(
                    LiveSlotState(
                        slot = s.optString("slot", "TL"),
                        label = s.optString("label", ""),
                        u = s.optDouble("u", 0.0),
                        v = s.optDouble("v", 0.0),
                        occupied = s.optBoolean("occupied", false),
                        participantId = if (s.isNull("participantId")) null else s.optString("participantId"),
                        displayName = if (!s.has("displayName") || s.isNull("displayName")) null else s.optString("displayName").ifBlank { null },
                        markerId = if (s.has("markerId") && !s.isNull("markerId")) s.optInt("markerId") else null,
                        mappingSource = s.optString("mappingSource", "ORIGIN_0_0"),
                        positionStale = s.optBoolean("positionStale", false),
                        motionState = s.optString("motionState", "STATIONARY"),
                        trackingState = s.optString("trackingState", "normal"),
                        connected = s.optBoolean("connected", false),
                        ready = s.optBoolean("ready", false),
                        syncUncertaintyMs = if (s.has("syncUncertaintyMs") && !s.isNull("syncUncertaintyMs")) s.optDouble("syncUncertaintyMs") else null,
                        positionUpdatedAtMs = if (s.has("positionUpdatedAtMs") && !s.isNull("positionUpdatedAtMs")) s.optLong("positionUpdatedAtMs") else null,
                    )
                )
            }
        }
        val mObj = obj.optJSONObject("manifest")
        val manifest = mObj?.let { m ->
            val timeline = m.optJSONArray("timeline")
            val step = if (timeline != null && timeline.length() > 0) timeline.getJSONObject(0) else JSONObject()
            val palArr = step.optJSONArray("palette")
            val palette = buildList {
                if (palArr != null) {
                    for (i in 0 until palArr.length()) add(palArr.optString(i))
                }
                if (isEmpty()) {
                    add("#0E2447"); add("#3B82F6"); add("#7DD3FC"); add("#FBBF49")
                }
            }
            val sp = m.optJSONObject("safetyProfile") ?: JSONObject()
            val params = step.optJSONObject("parameters") ?: JSONObject()
            LiveManifestData(
                eventId = m.optString("eventId", obj.optString("eventId")),
                showVersion = m.optInt("showVersion", obj.optInt("showVersion")),
                mapVersion = m.optInt("mapVersion", obj.optInt("mapVersion")),
                title = m.optString("title", "OptiCrowd Show"),
                status = m.optString("status", obj.optString("showStatus")),
                authorityEpoch = m.optInt("authorityEpoch", obj.optInt("authorityEpoch")),
                startAtMs = m.optLong("startAtMs", 0L),
                durationMs = m.optLong("durationMs", 60_000L),
                leaseUntilMs = m.optLong("leaseUntilMs", 0L),
                effect = step.optString("effect", "WAVE"),
                paletteHex = palette,
                speedHz = params.optDouble("speedHz", 0.22),
                directionDeg = params.optDouble("directionDeg", 35.0),
                originU = params.optDouble("originU", 0.5),
                originV = optDoubleOr("originV", params, 0.5),
                seed = params.optInt("seed", 2027),
                countdownFrom = params.optInt("countdownFrom", 5),
                maxBrightness = sp.optDouble("maxBrightness", 0.9),
                reducedMotion = sp.optBoolean("reducedMotion", false),
            )
        }
        val draft = obj.optJSONObject("draftMap")
        return LiveSnapshot(
            serverNowMs = obj.optLong("serverNowMs", System.currentTimeMillis()),
            eventId = obj.optString("eventId"),
            joinCode = obj.optString("joinCode"),
            name = obj.optString("name"),
            venue = obj.optString("venue"),
            eventStatus = obj.optString("eventStatus", "OPEN"),
            mapVersion = obj.optInt("mapVersion", 1),
            authorityEpoch = obj.optInt("authorityEpoch", 0),
            showVersion = obj.optInt("showVersion", 0),
            showStatus = obj.optString("showStatus", "IDLE"),
            startAtMs = if (obj.has("startAtMs") && !obj.isNull("startAtMs")) obj.optLong("startAtMs") else null,
            durationMs = obj.optLong("durationMs", 60_000L),
            leaseUntilMs = if (obj.has("leaseUntilMs") && !obj.isNull("leaseUntilMs")) obj.optLong("leaseUntilMs") else null,
            slots = slots,
            occupiedCount = obj.optInt("occupiedCount", 0),
            connectedCount = obj.optInt("connectedCount", 0),
            readyCount = obj.optInt("readyCount", 0),
            manifest = manifest,
            hasDraftMap = obj.optBoolean("hasDraftMap", draft != null),
            draftAcceptedCount = draft?.optInt("acceptedCount", 0) ?: 0,
        )
    }

    private fun optDoubleOr(key: String, obj: JSONObject, fallback: Double): Double =
        if (obj.has(key) && !obj.isNull(key)) obj.optDouble(key, fallback) else fallback

    private fun encode(s: String): String = java.net.URLEncoder.encode(s, "UTF-8").replace("+", "%20")
}
