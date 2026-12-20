package com.opticrowd.mobile.core.adapters

import com.opticrowd.mobile.core.config.AwsConfig
import com.opticrowd.mobile.core.contracts.ApprovedMapVersion
import com.opticrowd.mobile.core.contracts.CompactControlMessage
import com.opticrowd.mobile.core.contracts.Native6DoFPoseUpdate
import com.opticrowd.mobile.core.contracts.ShowManifest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.util.concurrent.TimeUnit

class AwsBackendAdapter(private val jwtToken: String? = null) : OptiCrowdBackend {

    private val client = OkHttpClient.Builder()
        .connectTimeout(6, TimeUnit.SECONDS)
        .readTimeout(6, TimeUnit.SECONDS)
        .build()

    internal fun applyAuthHeaders(builder: Request.Builder) {
        jwtToken?.takeIf { it.isNotBlank() }?.let {
            builder.addHeader("Authorization", "Bearer $it")
        }
    }

    override suspend fun checkHealth(): AwsHealthResult = withContext(Dispatchers.IO) {
        val start = System.currentTimeMillis()
        val request = Request.Builder()
            .url("${AwsConfig.HTTP_API_BASE_URL}/health")
            .addHeader("Accept", "application/json")
            .addHeader("Cache-Control", "no-store")
            .build()

        try {
            client.newCall(request).execute().use { response ->
                val latency = System.currentTimeMillis() - start
                val bodyStr = response.body?.string()
                val healthyPayload = try {
                    !bodyStr.isNullOrBlank() && JSONObject(bodyStr).optString("status") == "healthy"
                } catch (_: Exception) {
                    false
                }
                val isOk = response.isSuccessful && healthyPayload
                AwsHealthResult(
                    ok = isOk,
                    statusCode = response.code,
                    latencyMs = latency,
                    body = bodyStr,
                    error = if (isOk) null else "Unexpected health response (HTTP ${response.code})",
                )
            }
        } catch (e: Exception) {
            val latency = System.currentTimeMillis() - start
            AwsHealthResult(
                ok = false,
                statusCode = 0,
                latencyMs = latency,
                body = null,
                error = e.message ?: "Network error",
            )
        }
    }

    override suspend fun joinEvent(eventId: String, joinCode: String): JoinResult {
        throw AwsRouteNotDeployedException("POST /events/$eventId/join")
    }

    override suspend fun fetchShowManifest(eventId: String, showVersion: Int): ShowManifest {
        throw AwsRouteNotDeployedException("GET /shows/$showVersion/manifest")
    }

    override suspend fun submitReadyAck(ack: CompactControlMessage.ReadyAck) {
        throw AwsRouteNotDeployedException("WS ready_ack / POST /events/ack")
    }

    override suspend fun sendPoseUpdate(update: Native6DoFPoseUpdate) {
        throw AwsRouteNotDeployedException("WS pose_update / POST /events/pose")
    }

    override suspend fun fetchApprovedMap(eventId: String, mapVersion: Int): ApprovedMapVersion {
        throw AwsRouteNotDeployedException("GET /events/$eventId/maps/$mapVersion")
    }
}
