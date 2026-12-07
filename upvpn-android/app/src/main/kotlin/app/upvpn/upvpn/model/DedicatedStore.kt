package app.upvpn.upvpn.model

import kotlinx.serialization.Serializable

/** Name of Google Play for the API, as a `store` and as the `billingSource` of a server. */
const val STORE_PLAY = "play_store"

@Serializable
data class DedicatedCloud(
    val code: String = "",
    val name: String = "",
)

/**
 * A kind of dedicated server the user can buy in a store, from
 * `/api/v1/dedicated-servers/store-catalog`. The product to buy is [productId]: the app
 * knows no product id of its own. As for a [DedicatedServer], everything but [code] may be
 * absent.
 */
@Serializable
data class CatalogOffering(
    val code: String,
    val displayName: String = "",
    val cloud: DedicatedCloud = DedicatedCloud(),
    val location: DedicatedServerLocation = DedicatedServerLocation(),
    // only a fallback: the price shown is the one of the store for productId
    val monthlyPriceCents: Int = 0,
    val currency: String = "",
    val dataAllowanceBytes: Long = 0,
    val maxConnections: Int = 0,
    val store: String? = null,
    val productId: String? = null,
    /** the user already has a server of this offering billed by this store */
    val subscribed: Boolean = false,
)

/** Data to add to a server, kept until it is used or the subscription ends, sold in a store as [productId]. */
@Serializable
data class DedicatedDataPack(
    val id: Long,
    val bytes: Long = 0,
    val priceCents: Int = 0,
    val currency: String = "",
    val productId: String? = null,
)

/** `/api/v1/dedicated-servers/{code}`, of which the app needs the data packs. */
@Serializable
data class DedicatedServerDetail(
    val dataPacks: List<DedicatedDataPack> = listOf(),
)

/**
 * What is about to be bought in a store: a server of [offeringCode], or [packId] for the
 * server [serverCode]. Absent fields are not sent.
 */
@Serializable
data class StoreOrderRequest(
    val store: String,
    val offeringCode: String? = null,
    val packId: Long? = null,
    val serverCode: String? = null,
)

@Serializable
data class StoreOrder(
    val orderId: String,
    val productId: String? = null,
)

@Serializable
data class PlayPurchaseRequest(
    val productId: String,
    val purchaseToken: String,
    val subscription: Boolean,
)

enum class StoreAvailability {
    Available,

    /** a store sells one subscription of a product to an account */
    Subscribed,

    /** the store did not return the product */
    NotAvailable,
}

/**
 * Whether the offering can be bought, given the ids of the products the store returned and
 * of the subscriptions the store account of the device has: those may be of another UpVPN
 * account that was signed in on this device, and the store sells its account one of each.
 */
fun CatalogOffering.availability(
    storeProductIds: Set<String>,
    ownedProductIds: Set<String> = setOf(),
): StoreAvailability = when {
    subscribed || (productId != null && productId in ownedProductIds) -> StoreAvailability.Subscribed
    productId == null || productId !in storeProductIds -> StoreAvailability.NotAvailable
    else -> StoreAvailability.Available
}

fun StoreAvailability.buttonText(): String = when (this) {
    StoreAvailability.Available -> "Buy"
    StoreAvailability.Subscribed -> "Subscribed"
    StoreAvailability.NotAvailable -> "Not available"
}

/** City of the offering, with the state code where locations show one. */
fun CatalogOffering.cityText(): String = Location(
    code = code,
    country = location.country,
    countryCode = location.countryCode,
    city = location.city,
    cityCode = "",
    state = location.state,
    stateCode = location.stateCode,
).displayText()

/** "1 TB data · 5 connections" */
fun CatalogOffering.allowanceText(): String {
    val connections = if (maxConnections == 1) "1 connection" else "$maxConnections connections"
    return "${dataAllowanceBytes.prettyBytes()} data · $connections"
}

/** "Standard · Hetzner" */
fun CatalogOffering.detailText(): String =
    listOf(displayName, cloud.name).filter { it.isNotBlank() }.joinToString(" · ")

data class CatalogCountry<T>(
    val country: String,
    val countryCode: String,
    val rows: List<T>,
)

/** Rows of the catalog under their country, countries and the cities of one in order. */
fun <T> List<T>.byCountry(offering: (T) -> CatalogOffering): List<CatalogCountry<T>> =
    this.sortedWith(
        compareBy<T> { offering(it).location.country }
            .thenBy { offering(it).location.city }
    )
        .groupBy { offering(it).location.country }
        .map { (country, rows) ->
            CatalogCountry(country, offering(rows.first()).location.countryCode, rows)
        }
