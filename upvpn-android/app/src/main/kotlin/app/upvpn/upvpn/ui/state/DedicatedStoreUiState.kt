package app.upvpn.upvpn.ui.state

import app.upvpn.upvpn.model.CatalogOffering
import app.upvpn.upvpn.model.DedicatedDataPack
import app.upvpn.upvpn.model.DedicatedServer
import app.upvpn.upvpn.model.StoreAvailability

data class CatalogRow(
    val offering: CatalogOffering,
    // price of the store, formatted by it; null when the store did not return the product
    val price: String?,
    val availability: StoreAvailability,
    // the Google account of the device has the subscription, though this UpVPN account has
    // no server of it
    val subscribedElsewhere: Boolean = false,
)

sealed class CatalogState {
    data object Loading : CatalogState()
    data class Loaded(val rows: List<CatalogRow>) : CatalogState()
    data class Error(val msg: String) : CatalogState()
}

data class DataPackRow(
    val pack: DedicatedDataPack,
    // as for a CatalogRow: null cannot be bought
    val price: String?,
)

sealed class DataPacksState {
    data object Loading : DataPacksState()
    data class Loaded(val rows: List<DataPackRow>) : DataPacksState()
    data class Error(val msg: String) : DataPacksState()
}

/** The sheet to add data to [server]. */
data class DataPackSheet(
    val server: DedicatedServer,
    val packs: DataPacksState = DataPacksState.Loading,
)

enum class DedicatedStoreEvent {
    /** a purchase made on this screen reached the backend */
    PurchaseCompleted,

    /** an earlier purchase reached the backend on a retry */
    ServersChanged,
}

/** Buying dedicated servers and data for them in the store of the app. */
data class DedicatedStoreUiState(
    val catalog: CatalogState = CatalogState.Loading,
    // null when the sheet is closed
    val dataPackSheet: DataPackSheet? = null,
    // from the order until the store reports how the purchase went
    val isPurchasing: Boolean = false,
    // to tell the user, once
    val message: String? = null,
    // to act on, once: the servers of the user are to be loaded again
    val event: DedicatedStoreEvent? = null,
)
