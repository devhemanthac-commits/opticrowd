package com.opticrowd.mobile.core.adapters

import com.opticrowd.mobile.core.config.AwsConfig
import com.opticrowd.mobile.core.contracts.CompactControlMessage
import com.opticrowd.mobile.core.protocol.PlaybackAuthorityGuard
import com.opticrowd.mobile.core.protocol.ProtocolLimits
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Resilient API Gateway WebSocket manager for opticrowd-dev.
 *
 * - Sends manual `{"action":"ping"}` every 4 min (ahead of 10-min idle close).
 * - Proactively rotates every 105 min (ahead of 2-hour hard limit).
 * - Uses full-jitter exponential backoff capped at 15 s (safe against Long overflow).
 * - Supports full SigV4 header maps (Authorization, X-Amz-Date, X-Amz-Security-Token)
 *   for temporary STS credentials — zero permanent AWS keys on device.
 * - Decodes compact control messages (v=1) and emits them via [onControlMessage].
 */
class WebSocketSessionManager(
    private val headerSigner: ((String) -> Map<String, String>)? = null,
    private val onControlMessage: ((CompactControlMessage) -> Unit)? = null,
    private val onConnectionStateChanged: ((Boolean) -> Unit)? = null,
) {
    /** Backwards-compatible constructor for a single Authorization header signer. */
    constructor(
        sigV4Signer: ((String) -> String)?,
        onControlMessage: ((CompactControlMessage) -> Unit)? = null,
    ) : this(
        headerSigner = sigV4Signer?.let { fn -> { url -> mapOf("Authorization" to fn(url)) } },
        onControlMessage = onControlMessage,
    )

    private val client = OkHttpClient.Builder()
        .pingInterval(0, TimeUnit.MILLISECONDS) // Manual ping
        .build()

    @Volatile
    private var webSocket: WebSocket? = null
    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    private var pingJob: Job? = null
    private var rotateJob: Job? = null
    private var reconnectJob: Job? = null

    @Volatile
    private var isConnected = false

    @Volatile
    private var shouldReconnect = false

    @Volatile
    private var attempt = 0

    fun connect() {
        shouldReconnect = true
        attempt = 0
        reconnectJob?.cancel()
        reconnectJob = null
        doConnect()
    }

    fun send(rawJson: String): Boolean = webSocket?.send(rawJson) ?: false

    private fun doConnect() {
        if (!shouldReconnect) return
        val url = AwsConfig.WEBSOCKET_URL
        // Temporary STS credentials plug in via headerSigner — zero permanent keys.
        // Unsigned connects are rejected (403) by IAM auth on opticrowd-dev.
        val requestBuilder = Request.Builder().url(url)
        headerSigner?.invoke(url)?.forEach { (key, value) ->
            if (value.isNotBlank()) {
                requestBuilder.addHeader(key, value)
            }
        }

        val previous = webSocket
        previous?.cancel()

        val request = requestBuilder.build()
        webSocket = client.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                isConnected = true
                attempt = 0
                onConnectionStateChanged?.invoke(true)
                startPingLoop()
                startRotateTimer()
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                try {
                    val json = JSONObject(text)
                    val action = json.optString("action")
                    if (action == "pong") {
                        return
                    }
                    if (json.has("t")) {
                        val msg = PlaybackAuthorityGuard.decodeCompactCommand(text)
                        if (msg != null) {
                            onControlMessage?.invoke(msg)
                        }
                    }
                } catch (_: Exception) {
                    // Ignore malformed frames safely
                }
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                isConnected = false
                cancelLoopJobs()
                onConnectionStateChanged?.invoke(false)
                if (shouldReconnect) {
                    scheduleReconnect()
                }
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                isConnected = false
                cancelLoopJobs()
                onConnectionStateChanged?.invoke(false)
                // Do not auto-reconnect on deliberate close
            }
        })
    }

    private fun startPingLoop() {
        pingJob?.cancel()
        pingJob = scope.launch {
            while (isActive) {
                delay(ProtocolLimits.WS_IDLE_HEARTBEAT_MS)
                if (isConnected) {
                    webSocket?.send("{\"action\":\"ping\"}")
                }
            }
        }
    }

    private fun startRotateTimer() {
        rotateJob?.cancel()
        rotateJob = scope.launch {
            delay(ProtocolLimits.WS_PROACTIVE_RECONNECT_MS)
            if (shouldReconnect) {
                reconnect()
            }
        }
    }

    private fun scheduleReconnect() {
        if (!shouldReconnect) return
        reconnectJob?.cancel()
        reconnectJob = scope.launch {
            val currentAttempt = attempt.coerceAtMost(30)
            val backoff = PlaybackAuthorityGuard.computeFullJitterBackoffMs(currentAttempt)
            attempt = (attempt + 1).coerceAtMost(30)
            delay(backoff)
            if (shouldReconnect) {
                doConnect()
            }
        }
    }

    fun reconnect() {
        cancelLoopJobs()
        reconnectJob?.cancel()
        reconnectJob = null
        webSocket?.close(1000, "Rotating connection")
        webSocket = null
        isConnected = false
        shouldReconnect = true
        attempt = 0
        doConnect()
    }

    fun disconnect() {
        shouldReconnect = false
        cancelLoopJobs()
        reconnectJob?.cancel()
        reconnectJob = null
        webSocket?.close(1000, "Normal closure")
        webSocket = null
        isConnected = false
        onConnectionStateChanged?.invoke(false)
    }

    /** Call when owner (ViewModel/Service) is destroyed to release coroutine scope and client resources. */
    fun release() {
        disconnect()
        scope.cancel()
        client.dispatcher.executorService.shutdown()
    }

    private fun cancelLoopJobs() {
        pingJob?.cancel()
        pingJob = null
        rotateJob?.cancel()
        rotateJob = null
    }
}
