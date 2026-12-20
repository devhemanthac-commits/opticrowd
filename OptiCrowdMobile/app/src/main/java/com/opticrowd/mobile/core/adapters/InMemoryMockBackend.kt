package com.opticrowd.mobile.core.adapters

import com.opticrowd.mobile.core.contracts.ApprovedMapVersion
import com.opticrowd.mobile.core.contracts.CompactControlMessage
import com.opticrowd.mobile.core.contracts.Native6DoFPoseUpdate
import com.opticrowd.mobile.core.contracts.ShowManifest

/**
 * Default active implementation for demo until AWS routes go live.
 * Powers full Light Show demo cleanly offline using AwsBackendAdapter.checkHealth()
 * purely for live cloud connectivity readout.
 */
class InMemoryMockBackend(private val awsAdapter: AwsBackendAdapter) : OptiCrowdBackend {

    override suspend fun checkHealth(): AwsHealthResult {
        // Delegate to the real AWS adapter so UI can show true cloud status
        return awsAdapter.checkHealth()
    }

    override suspend fun joinEvent(eventId: String, joinCode: String): JoinResult {
        return JoinResult(true, "mock-participant-123", null)
    }

    override suspend fun fetchShowManifest(eventId: String, showVersion: Int): ShowManifest {
        throw UnsupportedOperationException("Mock logic should use local dummy manifests.")
    }

    override suspend fun submitReadyAck(ack: CompactControlMessage.ReadyAck) {
        // No-op for mock
    }

    override suspend fun sendPoseUpdate(update: Native6DoFPoseUpdate) {
        // No-op for mock
    }

    override suspend fun fetchApprovedMap(eventId: String, mapVersion: Int): ApprovedMapVersion {
        throw UnsupportedOperationException("Mock logic should use local dummy maps.")
    }
}
