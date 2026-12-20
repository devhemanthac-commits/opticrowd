package com.opticrowd.mobile.core.adapters

import com.opticrowd.mobile.core.config.DynamoKeys
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class AwsAdapterTest {

    @Test
    fun testAwsHealthAndUndeployedRoutes() = runBlocking {
        val adapter = AwsBackendAdapter()

        // Calls live AWS API Gateway health endpoint when network is available
        val health = adapter.checkHealth()
        if (health.error == null) {
            assertTrue(health.ok)
            assertEquals(200, health.statusCode)
            assertTrue(health.body?.contains("healthy") == true)
        }

        try {
            adapter.joinEvent("123", "CODE")
            fail("Expected AwsRouteNotDeployedException")
        } catch (e: AwsRouteNotDeployedException) {
            assertTrue(e.message?.contains("Route not yet deployed") == true)
        }
    }

    @Test
    fun testDynamoKeys() {
        val (pk1, sk1) = DynamoKeys.event("ev1")
        assertEquals("EVENT#ev1", pk1)
        assertEquals("META", sk1)

        val (pk2, sk2) = DynamoKeys.approvedMap("ev1", 12)
        assertEquals("EVENT#ev1", pk2)
        assertEquals("MAP#0012", sk2)

        val (pk3, sk3) = DynamoKeys.showManifest("ev1", 7)
        assertEquals("EVENT#ev1", pk3)
        assertEquals("SHOW#0007", sk3)

        val (pk4, sk4) = DynamoKeys.markerLease("ev1", "ZONE_A", 4)
        assertEquals("EVENT#ev1#ZONE#ZONE_A", pk4)
        assertEquals("MARKER#004", sk4)

        val (_, sk5) = DynamoKeys.markerLease("ev1", "ZONE_A", "42")
        assertEquals("MARKER#042", sk5)

        val expiresAt = DynamoKeys.toExpiresAtEpochSeconds(1700000000000L, 600L)
        assertEquals(1700000000L + 600L, expiresAt)

        // Minimum TTL guard (60s)
        val minExpiresAt = DynamoKeys.toExpiresAtEpochSeconds(1700000000000L, 5L)
        assertEquals(1700000000L + 60L, minExpiresAt)
    }
}
