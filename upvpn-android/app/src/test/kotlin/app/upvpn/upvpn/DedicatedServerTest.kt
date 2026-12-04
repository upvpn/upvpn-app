package app.upvpn.upvpn

import app.upvpn.upvpn.model.DedicatedDataLevel
import app.upvpn.upvpn.model.DedicatedServerProblemKind
import app.upvpn.upvpn.model.DedicatedServers
import app.upvpn.upvpn.model.canStaySelected
import app.upvpn.upvpn.model.connectionsText
import app.upvpn.upvpn.model.dataLevel
import app.upvpn.upvpn.model.dataText
import app.upvpn.upvpn.model.isBilledByPlayStore
import app.upvpn.upvpn.model.isConnectable
import app.upvpn.upvpn.model.isDedicated
import app.upvpn.upvpn.model.locationText
import app.upvpn.upvpn.model.notConnectableReason
import app.upvpn.upvpn.model.periodText
import app.upvpn.upvpn.model.problem
import app.upvpn.upvpn.model.prettyBytes
import app.upvpn.upvpn.model.toLocation
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.ZoneOffset

class DedicatedServerTest {
    // as in DefaultAppContainer
    private val json = Json {
        ignoreUnknownKeys = true
        coerceInputValues = true
    }

    private fun server(
        status: String = "active",
        used: Int = 2,
        usedBytes: Long = 61203283968,
        cancelAtPeriodEnd: Boolean = false,
        billingSource: String = "stripe"
    ) = json.decodeFromString<DedicatedServers>(
        """
        { "servers": [ {
            "code": "dedi_k3x9a2m7qp", "name": "Office exit",
            "status": "$status",
            "offeringCode": "ds-abc",
            "cloud": {"code": "hcloud", "name": "Hetzner"},
            "location": {"city": "Fremont", "state": "California", "stateCode": "ca", "country": "United States", "countryCode": "US"},
            "ipv4": "203.0.113.7", "ipv6": null,
            "connections": {"used": $used, "max": 5},
            "data": {"usedBytes": $usedBytes, "limitBytes": 107374182400, "purchasedBytes": 0},
            "period": {"endsAt": "2026-12-28T10:00:00Z", "cancelAtPeriodEnd": $cancelAtPeriodEnd, "deleteAfter": null},
            "billingSource": "$billingSource",
            "createdAt": "2026-11-28T10:00:00Z"
        } ], "limit": 5 }
        """
    ).servers.single()

    @Test
    fun activeServerIsConnectable() {
        val server = server()
        assertNull(server.notConnectableReason())
        assertEquals("61.2 GB of 107 GB", server.dataText())
        assertEquals("2 of 5 in use", server.connectionsText())
        assertEquals("Fremont, CA, United States", server.locationText())

        val location = server.toLocation()
        assertEquals("dedi_k3x9a2m7qp", location.code)
        assertEquals("Office exit", location.dedicatedName)
        assertTrue(location.isDedicated)
    }

    @Test
    fun bytesInDecimalUnits() {
        assertEquals("0 B", 0L.prettyBytes())
        assertEquals("999 B", 999L.prettyBytes())
        assertEquals("1 KB", 1_000L.prettyBytes())
        assertEquals("61.2 GB", 61_203_283_968L.prettyBytes())
        assertEquals("860 GB", 860_000_000_000L.prettyBytes())
        assertEquals("1 TB", 1_000_000_000_000L.prettyBytes())
        assertEquals("1.1 TB", 1_100_000_000_000L.prettyBytes())
        assertEquals("2500 TB", 2_500_000_000_000_000L.prettyBytes())
    }

    @Test
    fun notConnectableReasons() {
        assertEquals("Still being set up", server(status = "provisioning").notConnectableReason())
        assertEquals("Paused: the payment failed", server(status = "past_due").notConnectableReason())
        assertEquals("All 5 connections are in use", server(used = 5).notConnectableReason())
        assertTrue(
            server(usedBytes = 107374182400).notConnectableReason()!!
                .startsWith("Out of data until ")
        )
        // a status this version does not know
        assertFalse(server(status = "suspended").isConnectable())
    }

    @Test
    fun onlyFullServerStaysSelected() {
        assertTrue(server(used = 5).canStaySelected())
        assertFalse(server(usedBytes = 107374182400).canStaySelected())
        assertFalse(server(status = "terminating").canStaySelected())
    }

    @Test
    fun missingAndNullFieldsDecode() {
        val servers = json.decodeFromString<DedicatedServers>(
            """{ "servers": [ { "code": "dedi_x", "name": null, "location": null } ] }"""
        ).servers
        assertFalse(servers.single().isConnectable())
        assertEquals("dedi_x", servers.single().toLocation().dedicatedName)
    }

    @Test
    fun problemOfTheCard() {
        assertNull(server().problem())
        // pass on their own
        assertEquals(
            DedicatedServerProblemKind.Waiting,
            server(status = "provisioning").problem()!!.kind
        )
        val full = server(used = 5).problem()!!
        assertEquals(DedicatedServerProblemKind.Waiting, full.kind)
        assertEquals("All 5 connections are in use", full.text)
        // need the user
        assertEquals(
            DedicatedServerProblemKind.Blocking,
            server(usedBytes = 107374182400).problem()!!.kind
        )
        assertEquals(
            DedicatedServerProblemKind.Blocking,
            server(status = "past_due").problem()!!.kind
        )
        // out of data wins over full
        assertEquals(
            DedicatedServerProblemKind.Blocking,
            server(used = 5, usedBytes = 107374182400).problem()!!.kind
        )
        assertEquals(
            DedicatedServerProblemKind.Blocking,
            server(status = "suspended").problem()!!.kind
        )
    }

    @Test
    fun dataBarLevel() {
        assertEquals(DedicatedDataLevel.Normal, server().dataLevel())
        assertEquals(DedicatedDataLevel.Normal, server(usedBytes = 85899345919).dataLevel())
        // 80%
        assertEquals(DedicatedDataLevel.Low, server(usedBytes = 85899345920).dataLevel())
        assertEquals(DedicatedDataLevel.Out, server(usedBytes = 107374182400).dataLevel())
    }

    @Test
    fun periodEnd() {
        assertEquals("Period ends Dec 28", server().periodText(ZoneOffset.UTC))
        assertEquals(
            "Ends Dec 28",
            server(cancelAtPeriodEnd = true).periodText(ZoneOffset.UTC)
        )
    }

    @Test
    fun billingSourceAndPeriodMayBeAbsent() {
        assertFalse(server().isBilledByPlayStore())
        assertTrue(server(billingSource = "play_store").isBilledByPlayStore())

        val server = json.decodeFromString<DedicatedServers>(
            """{ "servers": [ { "code": "dedi_x", "status": "active", "period": null } ] }"""
        ).servers.single()
        assertNull(server.billingSource)
        assertFalse(server.isBilledByPlayStore())
        assertFalse(server.period.cancelAtPeriodEnd)
        assertNull(server.periodText())
    }
}
