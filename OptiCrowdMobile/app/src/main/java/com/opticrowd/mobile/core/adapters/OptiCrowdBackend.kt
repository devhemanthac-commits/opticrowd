package com.opticrowd.mobile.core.adapters

import com.opticrowd.mobile.core.contracts.ApprovedMapVersion
import com.opticrowd.mobile.core.contracts.CompactControlMessage
import com.opticrowd.mobile.core.contracts.Native6DoFPoseUpdate
import com.opticrowd.mobile.core.contracts.ShowManifest

data class AwsHealthResult(
    val ok: Boolean,
    val statusCode: Int,
    val latencyMs: Long,
    val body: String?,
    val error: String?
)

data class JoinResult(
    val ok: Boolean,
    val participantId: String?,
    val error: String?
)

class AwsRouteNotDeployedException(route: String) : Exception("Route not yet deployed on opticrowd-dev AWS API Gateway: $route")

/**
 * Clean swappable backend adapter interface for AWS Integration.
 */
interface OptiCrowdBackend {
    suspend fun checkHealth(): AwsHealthResult
    suspend fun joinEvent(eventId: String, joinCode: String): JoinResult
    suspend fun fetchShowManifest(eventId: String, showVersion: Int): ShowManifest
    suspend fun submitReadyAck(ack: CompactControlMessage.ReadyAck)
    suspend fun sendPoseUpdate(update: Native6DoFPoseUpdate)
    suspend fun fetchApprovedMap(eventId: String, mapVersion: Int): ApprovedMapVersion
}
