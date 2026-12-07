package app.upvpn.upvpn

import app.upvpn.upvpn.model.CatalogOffering
import app.upvpn.upvpn.model.DedicatedServer
import app.upvpn.upvpn.model.DedicatedServerDetail
import app.upvpn.upvpn.model.PlayPurchaseRequest
import app.upvpn.upvpn.model.StoreAvailability
import app.upvpn.upvpn.model.StoreOrder
import app.upvpn.upvpn.model.StoreOrderRequest
import app.upvpn.upvpn.model.allowanceText
import app.upvpn.upvpn.model.availability
import app.upvpn.upvpn.model.byCountry
import app.upvpn.upvpn.model.cityText
import app.upvpn.upvpn.model.detailText
import app.upvpn.upvpn.ui.state.DedicatedServersContent
import app.upvpn.upvpn.ui.state.LocationUiState
import app.upvpn.upvpn.ui.state.dedicatedServersContent
import app.upvpn.upvpn.ui.viewmodels.isPlanProduct
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DedicatedStoreTest {
    // as in DefaultAppContainer
    private val json = Json {
        ignoreUnknownKeys = true
        coerceInputValues = true
    }

    private val catalog = json.decodeFromString<List<CatalogOffering>>(
        """
        [ {
            "code": "ds-abc", "displayName": "Standard",
            "cloud": {"code": "hetzner", "name": "Hetzner"},
            "location": {"city": "Ashburn", "state": "Virginia", "stateCode": "VA", "country": "United States", "countryCode": "US"},
            "monthlyPriceCents": 1499, "currency": "usd",
            "dataAllowanceBytes": 1000000000000, "maxConnections": 5,
            "store": "play_store",
            "productId": "dedicated.ds_abc.monthly",
            "subscribed": false
        }, {
            "code": "ds-fra", "displayName": "Standard",
            "cloud": {"code": "hetzner", "name": "Hetzner"},
            "location": {"city": "Falkenstein", "state": null, "stateCode": null, "country": "Germany", "countryCode": "DE"},
            "monthlyPriceCents": 999, "currency": "usd",
            "dataAllowanceBytes": 500000000000, "maxConnections": 1,
            "store": "play_store",
            "productId": "dedicated.ds_fra.monthly",
            "subscribed": true
        }, {
            "code": "ds-sfo",
            "location": {"city": "Fremont", "stateCode": "ca", "country": "United States", "countryCode": "US"}
        } ]
        """
    )

    @Test
    fun catalogDecodes() {
        val offering = catalog.first()
        assertEquals("dedicated.ds_abc.monthly", offering.productId)
        assertEquals("Ashburn, VA", offering.cityText())
        assertEquals("1 TB data · 5 connections", offering.allowanceText())
        assertEquals("Standard · Hetzner", offering.detailText())
        assertEquals("500 GB data · 1 connection", catalog[1].allowanceText())

        // store, productId and subscribed may be absent
        val bare = catalog.last()
        assertNull(bare.store)
        assertNull(bare.productId)
        assertFalse(bare.subscribed)
        assertEquals("", bare.detailText())
    }

    @Test
    fun availabilityOfAnOffering() {
        val fromPlay = setOf("dedicated.ds_abc.monthly", "dedicated.ds_fra.monthly")
        assertEquals(StoreAvailability.Available, catalog[0].availability(fromPlay))
        // already subscribed, whether or not the store returned the product
        assertEquals(StoreAvailability.Subscribed, catalog[1].availability(fromPlay))
        assertEquals(StoreAvailability.Subscribed, catalog[1].availability(setOf()))
        // the store did not return the product, or there is none
        assertEquals(StoreAvailability.NotAvailable, catalog[0].availability(setOf()))
        // the Google account has it, through another UpVPN account
        assertEquals(
            StoreAvailability.Subscribed,
            catalog[0].availability(fromPlay, setOfNotNull(catalog[0].productId))
        )
        assertEquals(StoreAvailability.NotAvailable, catalog[2].availability(fromPlay))
    }

    @Test
    fun catalogByCountry() {
        val countries = catalog.byCountry { it }
        assertEquals(listOf("Germany", "United States"), countries.map { it.country })
        assertEquals("DE", countries[0].countryCode)
        assertEquals(listOf("Ashburn", "Fremont"), countries[1].rows.map { it.location.city })
    }

    @Test
    fun storeOrderBodies() {
        assertEquals(
            """{"store":"play_store","offeringCode":"ds-abc"}""",
            json.encodeToString(
                StoreOrderRequest.serializer(),
                StoreOrderRequest(store = "play_store", offeringCode = "ds-abc")
            )
        )
        assertEquals(
            """{"store":"play_store","packId":3,"serverCode":"dedi_x"}""",
            json.encodeToString(
                StoreOrderRequest.serializer(),
                StoreOrderRequest(store = "play_store", packId = 3, serverCode = "dedi_x")
            )
        )
        assertEquals(
            """{"productId":"dedicated.data.100gb","purchaseToken":"token","subscription":false}""",
            json.encodeToString(
                PlayPurchaseRequest.serializer(),
                PlayPurchaseRequest("dedicated.data.100gb", "token", false)
            )
        )
        val order = json.decodeFromString<StoreOrder>(
            """{"orderId": "0b0e5a4e-8f0c-4f67-9d0a-6a4f8a4f2a11", "productId": "dedicated.ds_abc.monthly"}"""
        )
        assertEquals("0b0e5a4e-8f0c-4f67-9d0a-6a4f8a4f2a11", order.orderId)
    }

    @Test
    fun dataPacksOfAServer() {
        val detail = json.decodeFromString<DedicatedServerDetail>(
            """
            { "server": {"code": "dedi_x", "billingSource": "play_store"},
              "dataPacks": [
                {"id": 3, "bytes": 100000000000, "priceCents": 499, "currency": "usd", "productId": "dedicated.data.100gb"},
                {"id": 4, "bytes": 500000000000}
              ] }
            """
        )
        assertEquals(listOf(3L, 4L), detail.dataPacks.map { it.id })
        assertEquals("dedicated.data.100gb", detail.dataPacks[0].productId)
        assertNull(detail.dataPacks[1].productId)
        // none sold in the store
        assertTrue(json.decodeFromString<DedicatedServerDetail>("""{"server": {}}""").dataPacks.isEmpty())
    }

    @Test
    fun planProductsAreNotDedicated() {
        listOf("prepaid.99", "prepaid.199", "prepaid.3000", "subscription.yearly").forEach {
            assertTrue(it, isPlanProduct(it))
        }
        listOf("dedicated.ds_abc.monthly", "dedicated.data.100gb").forEach {
            assertFalse(it, isPlanProduct(it))
        }
    }

    @Test
    fun serversScreenContent() {
        val server = DedicatedServer(code = "dedi_x")
        // not asked yet, and while asking
        assertEquals(DedicatedServersContent.Loading, LocationUiState().dedicatedServersContent())
        assertEquals(
            DedicatedServersContent.Loading,
            LocationUiState(
                isLoadingDedicatedServers = true,
                dedicatedServersFetchError = "Network issue"
            ).dedicatedServersContent()
        )
        assertEquals(
            DedicatedServersContent.Empty,
            LocationUiState(dedicatedServersLoaded = true).dedicatedServersContent()
        )
        assertEquals(
            DedicatedServersContent.Error,
            LocationUiState(dedicatedServersFetchError = "Network issue").dedicatedServersContent()
        )
        // servers received before stay through a failure and a refresh
        assertEquals(
            DedicatedServersContent.Servers,
            LocationUiState(
                dedicatedServers = listOf(server),
                isLoadingDedicatedServers = true,
                dedicatedServersFetchError = "Network issue"
            ).dedicatedServersContent()
        )
    }
}
