package app.upvpn.upvpn.ui.viewmodels

import android.app.Activity
import android.content.Context
import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import app.upvpn.upvpn.BuildConfig
import app.upvpn.upvpn.data.PlanRepository
import app.upvpn.upvpn.data.VPNRepository
import app.upvpn.upvpn.model.CatalogOffering
import app.upvpn.upvpn.model.DedicatedDataPack
import app.upvpn.upvpn.model.DedicatedServer
import app.upvpn.upvpn.model.PlayPurchaseRequest
import app.upvpn.upvpn.model.STORE_PLAY
import app.upvpn.upvpn.model.StoreOrderRequest
import app.upvpn.upvpn.model.availability
import app.upvpn.upvpn.ui.state.CatalogRow
import app.upvpn.upvpn.ui.state.CatalogState
import app.upvpn.upvpn.ui.state.DataPackRow
import app.upvpn.upvpn.ui.state.DataPackSheet
import app.upvpn.upvpn.ui.state.DataPacksState
import app.upvpn.upvpn.ui.state.DedicatedStoreEvent
import app.upvpn.upvpn.ui.state.DedicatedStoreUiState
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClient.BillingResponseCode
import com.android.billingclient.api.BillingClient.ProductType
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.PurchasesUpdatedListener
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import com.android.billingclient.api.queryProductDetails
import com.android.billingclient.api.queryPurchasesAsync
import com.github.michaelbull.result.fold
import com.github.michaelbull.result.onErr
import com.github.michaelbull.result.onOk
import com.github.michaelbull.result.getOrElse
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.getAndUpdate
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.min

data class ProductInfo(
    val productId: String,
    val name: String,
    val description: String,
    val formattedPrice: String,
    val productDetails: ProductDetails
)

fun ProductInfo.prepaidCreditCents(): Int? {
    if (productId.startsWith("prepaid").not()) return null
    return productId.split(".").getOrNull(1)?.toIntOrNull()?.takeIf { it > 0 }
}

// the balance is in USD, so format it US style ("$4.99") regardless of the device locale;
// the default locale would produce a hybrid like "$4,99" that matches no convention
fun ProductInfo.prepaidUSD(): String? {
    return prepaidCreditCents()?.let { String.format(Locale.US, "$%.2f", it / 100f) }
}

private fun stripZeroCents(price: String): String {
    return when {
        price.endsWith(".00") -> price.removeSuffix(".00")
        price.endsWith(",00") -> price.removeSuffix(",00")
        else -> price
    }
}

fun ProductInfo.compactFormattedPrice(): String = stripZeroCents(formattedPrice)

fun ProductInfo.compactPrepaidCredit(): String? = prepaidUSD()?.let(::stripZeroCents)

fun ProductInfo.bonusText(): String? {
    return when (productId) {
        "prepaid.3000" -> "$5 FREE"
        else -> null
    }
}

fun ProductInfo.promoHeading(): String? {
    return when (productId) {
        "prepaid.3000" -> {
            val credit = compactPrepaidCredit() ?: "$30"
            "Pay ${compactFormattedPrice()} receive $credit in usage credit. That's $5 free!"
        }

        else -> null
    }
}

fun ProductInfo.displayText(): String {
    promoHeading()?.let { return it }
    return when (productDetails.productType) {
        ProductType.INAPP -> "Prepaid balance never expires. VPN sessions start at $0.02/hr + $0.04/GB + $0.05 base."
        ProductType.SUBS -> "Yearly at just $3.33/mo. Unlimited data."
        else -> ""
    }
}

fun ProductInfo.buyButtonText(): String {
    return when (productDetails.productType) {
        ProductType.INAPP -> "Add ${prepaidUSD()} to balance"
        ProductType.SUBS -> "Upgrade"
        else -> ""
    }
}

/**
 * Whether [productId] is a product of the plans (prepaid balance, yearly subscription),
 * including those no longer for sale. Every other product bought in the app belongs to a
 * dedicated server: those are named by the backend, so they are known only as "not a plan".
 */
fun isPlanProduct(productId: String): Boolean =
    productId.startsWith("prepaid.") || productId.startsWith("subscription.")

/**
 * The price a subscription renews at, as the store formats it, of the base plan or offer
 * the billing flow is launched with (the first): its last phase, the ones before being
 * an introductory price or a free trial.
 */
private fun ProductDetails.recurringPrice(): String? =
    subscriptionOfferDetails?.firstOrNull()?.pricingPhases?.pricingPhaseList?.lastOrNull()
        ?.formattedPrice

private const val PLAY_UNREACHABLE = "Couldn't reach Google Play. Please try again."

private fun BillingResult.failureMessage(): String = when (responseCode) {
    BillingResponseCode.BILLING_UNAVAILABLE ->
        "Purchases are not available on this device. Check that you are signed in to Google Play."

    BillingResponseCode.ITEM_UNAVAILABLE -> "This is not available for purchase right now."
    BillingResponseCode.ITEM_ALREADY_OWNED ->
        "Your Google account already has this. Manage it in your Google Play subscriptions."

    BillingResponseCode.SERVICE_UNAVAILABLE,
    BillingResponseCode.SERVICE_DISCONNECTED,
    BillingResponseCode.NETWORK_ERROR -> PLAY_UNREACHABLE

    else -> "The purchase could not be completed. Please try again."
}

class BillingViewModel(
    private val planRepository: PlanRepository,
    private val vpnRepository: VPNRepository,
    private val dispatcher: CoroutineDispatcher = Dispatchers.IO
) : ViewModel() {
    private val tag = "BillingViewModel"
    private var billingClient: BillingClient? = null

    private var retryCount = 0
    private val maxRetryAttempts = 5
    private var retryJob: Job? = null

    // the id carries the credited cents: prepaid.3000 is priced $24.99 and credits $30
    // ("$25 + $5 free", as on web). prepaid.199 is no longer for sale in the app; the
    // server still maps it so refunds of past purchases revert correctly.
    private val prepaidProductIds =
        listOf("prepaid.99", "prepaid.499", "prepaid.999", "prepaid.3000")
    private val yearlyProductId = "subscription.yearly"

    private val _prepaidProducts = MutableStateFlow<List<ProductInfo>>(emptyList())
    val prepaidProducts = _prepaidProducts.asStateFlow()

    private val _yearlyProduct = MutableStateFlow<ProductInfo?>(null)
    val yearlyProduct = _yearlyProduct.asStateFlow()

    private val _selectedProduct = MutableStateFlow<ProductInfo?>(null)
    val selectedProduct = _selectedProduct.asStateFlow()

    private val _purchaseError = MutableStateFlow<String?>(null)
    val purchaseError = _purchaseError.asStateFlow()

    private val _isPurchasing = MutableStateFlow<Boolean>(false)
    val isPurchasing = _isPurchasing.asStateFlow()

    private val _dedicatedStoreState = MutableStateFlow(DedicatedStoreUiState())
    val dedicatedStoreState = _dedicatedStoreState.asStateFlow()

    // products of dedicated offerings and data packs as Play last returned them, by id
    private val dedicatedProducts = ConcurrentHashMap<String, ProductDetails>()

    // ids of the subscriptions the Google account of the device has, of whichever UpVPN
    // account: Play sells an account one subscription of a product
    @Volatile
    private var ownedSubscriptionIds: Set<String> = setOf()

    private val billingReady = MutableStateFlow(false)

    private fun getRetryDelay(): Long {
        return min(1L shl retryCount, 64) * 1000
    }

    // Google Play blocks purchases when obfuscatedAccountId/obfuscatedProfileId
    // contain PII (such as a cleartext email) and requires values to be at most
    // 64 characters. Passing the raw email caused Play to reject the billing flow
    // with a generic "Something went wrong on our end" error for some accounts.
    // Send a one-way SHA-256 hash instead, as recommended by Google:
    // https://developer.android.com/google/play/billing/developer-payload
    // https://developer.android.com/reference/com/android/billingclient/api/BillingFlowParams.Builder#setObfuscatedProfileId(java.lang.String)
    private fun obfuscate(value: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(value.toByteArray())
        return digest.joinToString("") { "%02x".format(it) } // 64 hex chars
    }

    fun initializeBillingClient(context: Context) {
        if (billingClient?.isReady == true
            // asked for again (by another screen) before the connection is up
            || billingClient?.connectionState == BillingClient.ConnectionState.CONNECTING
        ) {
            return
        }

        billingClient = BillingClient.newBuilder(context)
            .setListener(purchasesUpdatedListener)
            .enablePendingPurchases(
                PendingPurchasesParams.newBuilder().enableOneTimeProducts().build()
            )
            .build()

        startBillingConnection()
    }

    private val purchasesUpdatedListener =
        PurchasesUpdatedListener { billingResult, purchases ->
            if (billingResult.responseCode == BillingClient.BillingResponseCode.OK && purchases != null) {
                for (purchase in purchases) {
                    // todo
                    if (BuildConfig.DEBUG) {
                        Log.d(tag, "purchased: $purchase")
                    }
                }
                // subscribed: drop the yearly selection, its card is gone once the plan is a
                // subscription; a prepaid selection stays since that chip is still for sale
                if (purchases.any { it.productIds.contains(yearlyProductId) }) {
                    _selectedProduct.update { null }
                }

            } else if (billingResult.responseCode == BillingClient.BillingResponseCode.USER_CANCELED) {
                Log.d(tag, "purchase cancelled")
            } else {
                Log.d(tag, "Purchase error: ${billingResult.debugMessage}")
            }
            _isPurchasing.update { false }
            onDedicatedPurchasesUpdated(billingResult, purchases.orEmpty())
        }


    private fun startBillingConnection() {
        billingClient?.startConnection(object : BillingClientStateListener {
            override fun onBillingSetupFinished(billingResult: BillingResult) {
                when (billingResult.responseCode) {
                    BillingClient.BillingResponseCode.OK -> {
                        if (BuildConfig.DEBUG) {
                            Log.d(tag, "Billing client connected")
                        }
                        retryCount = 0
                        retryJob?.cancel()
                        billingReady.update { true }
                        // a dedicated purchase the backend was not told about, if any
                        syncDedicatedPurchases()
                        // Fetch products once connection is established
                        viewModelScope.launch {
                            fetchProducts()
                        }
                    }

                    else -> {
                        if (BuildConfig.DEBUG) {
                            Log.d(tag, "Billing client setup failed: ${billingResult.debugMessage}")
                        }
                        retryConnection()
                    }
                }
            }

            override fun onBillingServiceDisconnected() {
                if (BuildConfig.DEBUG) {
                    Log.d(tag, "Billing service disconnected")
                }
                billingReady.update { false }
                retryConnection()
            }
        })
    }

    private fun retryConnection() {
        retryJob?.cancel()

        if (retryCount >= maxRetryAttempts) {
            if (BuildConfig.DEBUG) {
                Log.d(tag, "Failed to connect after $maxRetryAttempts attempts")
            }
            return
        }

        retryJob = viewModelScope.launch {
            val delay = getRetryDelay()
            if (BuildConfig.DEBUG) {
                Log.d(
                    tag,
                    "Retrying connection in ${delay / 1000} seconds... (Attempt ${retryCount + 1}/$maxRetryAttempts)"
                )
            }
            delay(delay)
            retryCount++
            startBillingConnection()
        }
    }

    suspend fun fetchProducts() {
        viewModelScope.launch {
            fetchPrepaidProducts()
            fetchYearlyProduct()
        }
    }

    private suspend fun fetchPrepaidProducts() {
        val params = QueryProductDetailsParams.newBuilder().setProductList(
            prepaidProductIds.map {
                QueryProductDetailsParams.Product.newBuilder()
                    .setProductId(it)
                    .setProductType(ProductType.INAPP)
                    .build()
            }
        ).build()
        val result = billingClient?.queryProductDetails(params)

        val newPrepaidProduct = mutableListOf<ProductInfo>()

        if (result?.billingResult?.responseCode == BillingClient.BillingResponseCode.OK) {
            result.productDetailsList?.forEach { productDetails ->
                newPrepaidProduct.add(
                    ProductInfo(
                        productDetails.productId,
                        productDetails.name,
                        productDetails.description,
                        productDetails.oneTimePurchaseOfferDetails?.formattedPrice ?: "",
                        productDetails
                    )
                )
            }
            _prepaidProducts.update { newPrepaidProduct.sortedBy { it.productDetails.oneTimePurchaseOfferDetails?.priceAmountMicros } }

        }
    }

    private suspend fun fetchYearlyProduct() {
        val params = QueryProductDetailsParams.newBuilder().setProductList(
            listOf(
                QueryProductDetailsParams.Product.newBuilder()
                    .setProductId(yearlyProductId)
                    .setProductType(ProductType.SUBS)
                    .build()
            )
        ).build()

        val result = billingClient?.queryProductDetails(params)

        var newYearlyProduct: ProductInfo? = null

        if (result?.billingResult?.responseCode == BillingClient.BillingResponseCode.OK) {
            result.productDetailsList?.forEach { productDetails ->
                newYearlyProduct = ProductInfo(
                    productDetails.productId,
                    productDetails.name,
                    productDetails.description,
                    productDetails.subscriptionOfferDetails?.first()?.pricingPhases?.pricingPhaseList?.first()?.formattedPrice
                        ?: "",
                    productDetails
                )
            }
            _yearlyProduct.update { newYearlyProduct }
        }
    }

    fun setSelectedProduct(productInfo: ProductInfo) {
        // only allow setting product when not purchasing
        if (_isPurchasing.value.not()) {
            _selectedProduct.update { productInfo }
        }
    }

    fun isSelectedProduct(productInfo: ProductInfo): Boolean {
        return _selectedProduct.value?.productId == productInfo.productId
    }

    fun clearPurchaseError() {
        _purchaseError.update { null }
    }

    fun makePurchase(activity: Activity?, productInfo: ProductInfo) {
        if (activity == null) {
            _purchaseError.update { "cannot start billing flow: no activity" }
            return
        }

        if (billingClient?.isReady == true) {
            _isPurchasing.update { true }
            when (productInfo.productDetails.productType) {
                ProductType.INAPP -> viewModelScope.launch { purchaseInApp(activity, productInfo) }
                ProductType.SUBS -> viewModelScope.launch { purchaseSub(activity, productInfo) }
            }
        } else {
            _purchaseError.update { "Billing client is not ready" }
        }
    }

    private suspend fun purchaseInApp(activity: Activity, productInfo: ProductInfo) {

        val emailAndDeviceId = planRepository.getEmailAndDeviceId()

        emailAndDeviceId.fold(
            success = {
                val billingFlowParams = BillingFlowParams.newBuilder()
                    .setProductDetailsParamsList(
                        listOf(
                            BillingFlowParams.ProductDetailsParams.newBuilder()
                                .setProductDetails(productInfo.productDetails)
                                .build()
                        )
                    )
                    .setObfuscatedAccountId(it.deviceId.toString())
                    .setObfuscatedProfileId(obfuscate(it.email))
                    .build()

                val result = billingClient?.launchBillingFlow(activity, billingFlowParams)

                if (result != null && result.responseCode != BillingResponseCode.OK) {
                    if (BuildConfig.DEBUG) {
                        Log.d(tag, result.debugMessage)
                    }
                    _purchaseError.update { "cannot launch billing flow" }
                }
            },
            failure = {
                _purchaseError.update { it }
            }
        )
    }

    private suspend fun purchaseSub(activity: Activity, productInfo: ProductInfo) {
        val emailAndDeviceId = planRepository.getEmailAndDeviceId()

        emailAndDeviceId.fold(
            success = {
                val offerToken =
                    productInfo.productDetails.subscriptionOfferDetails?.firstOrNull()?.offerToken

                val params = BillingFlowParams.ProductDetailsParams.newBuilder()
                    .setProductDetails(productInfo.productDetails)

                if (offerToken != null) {
                    params.setOfferToken(offerToken)
                }

                val billingFlowParams = BillingFlowParams.newBuilder()
                    .setProductDetailsParamsList(listOf(params.build()))
                    .setObfuscatedAccountId(it.deviceId.toString())
                    .setObfuscatedProfileId(obfuscate(it.email))
                    .build()

                val result = billingClient?.launchBillingFlow(activity, billingFlowParams)

                if (result != null && result.responseCode != BillingResponseCode.OK) {
                    if (BuildConfig.DEBUG) {
                        Log.d(tag, result.debugMessage)
                    }
                    _purchaseError.update { "cannot launch billing flow" }
                }
            },
            failure = {
                _purchaseError.update { it }
            }
        )
    }

    // Dedicated servers and data packs. Unlike a plan purchase, which reaches the backend
    // only through Google's notifications, these are also posted to it: the backend then
    // verifies the purchase with Google, creates the server (or adds the data) and
    // acknowledges or consumes the purchase itself. The app must do neither.

    /** The billing client once connected, null when it does not connect in a few seconds. */
    private suspend fun connectedBillingClient(): BillingClient? {
        // The connection is given up after a few attempts (Play not signed in, or not
        // reachable, when the app started): asking again starts it again, or "Try Again"
        // could never work until the app is restarted.
        val client = billingClient
        if (client != null && client.isReady.not()
            && client.connectionState != BillingClient.ConnectionState.CONNECTING
            && retryJob?.isActive != true
        ) {
            retryCount = 0
            startBillingConnection()
        }
        withTimeoutOrNull(5_000) { billingReady.first { it } }
        return billingClient?.takeIf { it.isReady }
    }

    /**
     * Asks Play for the products of the backend's catalog, remembered in
     * [dedicatedProducts]; one Play does not return is forgotten. False when Play could
     * not be asked.
     */
    private suspend fun queryDedicatedProducts(productIds: List<String>, type: String): Boolean {
        if (productIds.isEmpty()) {
            return true
        }
        val client = connectedBillingClient() ?: return false
        val params = QueryProductDetailsParams.newBuilder().setProductList(
            productIds.map {
                QueryProductDetailsParams.Product.newBuilder()
                    .setProductId(it)
                    .setProductType(type)
                    .build()
            }
        ).build()
        val result = client.queryProductDetails(params)
        if (result.billingResult.responseCode != BillingResponseCode.OK) {
            if (BuildConfig.DEBUG) {
                Log.d(tag, "dedicated products: ${result.billingResult.debugMessage}")
            }
            return false
        }
        productIds.forEach { dedicatedProducts.remove(it) }
        result.productDetailsList?.forEach { dedicatedProducts[it.productId] = it }
        return true
    }

    /** Remembers the subscriptions the Google account has; what was known stays on failure. */
    private suspend fun queryOwnedSubscriptions() {
        val client = connectedBillingClient() ?: return
        val result = client.queryPurchasesAsync(
            QueryPurchasesParams.newBuilder().setProductType(ProductType.SUBS).build()
        )
        if (result.billingResult.responseCode == BillingResponseCode.OK) {
            ownedSubscriptionIds = result.purchasesList
                .filter { it.purchaseState == Purchase.PurchaseState.PURCHASED }
                .flatMap { it.productIds }
                .toSet()
        }
    }

    /** Servers for sale: the catalog of the backend with the prices of Play. */
    fun loadDedicatedCatalog() {
        // a catalog already shown stays while it is loaded again
        _dedicatedStoreState.update {
            if (it.catalog is CatalogState.Loaded) it else it.copy(catalog = CatalogState.Loading)
        }
        viewModelScope.launch {
            val catalog = vpnRepository.getDedicatedStoreCatalog(STORE_PLAY).fold(
                success = { offerings ->
                    val productIds = offerings.mapNotNull { it.productId }.distinct()
                    if (queryDedicatedProducts(productIds, ProductType.SUBS)) {
                        queryOwnedSubscriptions()
                        CatalogState.Loaded(offerings.map { it.toCatalogRow() })
                    } else {
                        CatalogState.Error(PLAY_UNREACHABLE)
                    }
                },
                failure = { CatalogState.Error(it) }
            )
            _dedicatedStoreState.update { it.copy(catalog = catalog) }
        }
    }

    private fun CatalogOffering.toCatalogRow(): CatalogRow {
        val price = productId?.let { dedicatedProducts[it] }?.recurringPrice()
        return CatalogRow(
            offering = this,
            price = price,
            // a product without a price to show cannot be bought either
            availability = availability(
                if (price != null) setOfNotNull(productId) else setOf(),
                ownedSubscriptionIds
            ),
            subscribedElsewhere = subscribed.not() && productId != null
                    && productId in ownedSubscriptionIds
        )
    }

    /** Opens the sheet to add data to [server], with the packs sold for it in Play. */
    fun openDataPacks(server: DedicatedServer) {
        _dedicatedStoreState.update { it.copy(dataPackSheet = DataPackSheet(server)) }
        viewModelScope.launch {
            val packs = vpnRepository.getDedicatedDataPacks(server.code, STORE_PLAY).fold(
                success = { packs ->
                    val productIds = packs.mapNotNull { it.productId }.distinct()
                    if (queryDedicatedProducts(productIds, ProductType.INAPP)) {
                        DataPacksState.Loaded(packs.map { pack ->
                            DataPackRow(
                                pack,
                                pack.productId?.let { dedicatedProducts[it] }
                                    ?.oneTimePurchaseOfferDetails?.formattedPrice
                            )
                        })
                    } else {
                        DataPacksState.Error(PLAY_UNREACHABLE)
                    }
                },
                failure = { DataPacksState.Error(it) }
            )
            _dedicatedStoreState.update { value ->
                // unless the sheet was closed, or opened for another server, meanwhile
                if (value.dataPackSheet?.server?.code == server.code) {
                    value.copy(dataPackSheet = value.dataPackSheet.copy(packs = packs))
                } else {
                    value
                }
            }
        }
    }

    fun closeDataPacks() {
        _dedicatedStoreState.update { it.copy(dataPackSheet = null) }
    }

    fun clearDedicatedStoreMessage() {
        _dedicatedStoreState.update { it.copy(message = null) }
    }

    fun ackDedicatedStoreEvent() {
        _dedicatedStoreState.update { it.copy(event = null) }
    }

    /** What was shown to the user who signed out is not for the next one. */
    fun clearDedicatedStore() {
        _dedicatedStoreState.update { DedicatedStoreUiState() }
    }

    fun buyDedicatedServer(activity: Activity?, offering: CatalogOffering) {
        startDedicatedPurchase(
            activity,
            offering.productId,
            StoreOrderRequest(store = STORE_PLAY, offeringCode = offering.code)
        )
    }

    fun buyDataPack(activity: Activity?, server: DedicatedServer, pack: DedicatedDataPack) {
        startDedicatedPurchase(
            activity,
            pack.productId,
            StoreOrderRequest(store = STORE_PLAY, packId = pack.id, serverCode = server.code)
        )
    }

    private fun startDedicatedPurchase(
        activity: Activity?,
        productId: String?,
        request: StoreOrderRequest
    ) {
        val productDetails = productId?.let { dedicatedProducts[it] }
        if (activity == null || productDetails == null) {
            _dedicatedStoreState.update {
                it.copy(message = "This is not available for purchase right now.")
            }
            return
        }
        // one purchase at a time
        if (_dedicatedStoreState.getAndUpdate { it.copy(isPurchasing = true) }.isPurchasing) {
            return
        }
        viewModelScope.launch {
            val failure = launchDedicatedBillingFlow(activity, productDetails, request)
            if (failure != null) {
                _dedicatedStoreState.update { it.copy(isPurchasing = false, message = failure) }
            }
            // launched: purchasesUpdatedListener is told how it went
        }
    }

    /** Orders from the backend, then starts the purchase in Play. A message when it fails. */
    private suspend fun launchDedicatedBillingFlow(
        activity: Activity,
        productDetails: ProductDetails,
        request: StoreOrderRequest
    ): String? {
        val client = connectedBillingClient() ?: return PLAY_UNREACHABLE
        val deviceId = planRepository.getEmailAndDeviceId().getOrElse { return it }.deviceId
        // the message of the API says why not: no longer sold, limit of servers reached, ...
        val order = vpnRepository.createDedicatedStoreOrder(request).getOrElse { return it }
        if (order.productId != null && order.productId != productDetails.productId) {
            // the backend now sells this as another product than the one listed
            return "This offer has changed. Reload and try again."
        }

        val params = BillingFlowParams.ProductDetailsParams.newBuilder()
            .setProductDetails(productDetails)
        // a subscription is bought through its first base plan or offer
        productDetails.subscriptionOfferDetails?.firstOrNull()?.offerToken?.let {
            params.setOfferToken(it)
        }

        val billingFlowParams = BillingFlowParams.newBuilder()
            .setProductDetailsParamsList(listOf(params.build()))
            // the device, exactly as for a plan; the order is what ties the purchase to
            // the user, the server name and (for a data pack) the server
            .setObfuscatedAccountId(deviceId.toString())
            .setObfuscatedProfileId(order.orderId)
            .build()

        val result = client.launchBillingFlow(activity, billingFlowParams)
        if (result.responseCode != BillingResponseCode.OK) {
            if (BuildConfig.DEBUG) {
                Log.d(tag, result.debugMessage)
            }
            return result.failureMessage()
        }
        return null
    }

    private fun onDedicatedPurchasesUpdated(billingResult: BillingResult, purchases: List<Purchase>) {
        val dedicatedPurchases = purchases.filter { purchase ->
            purchase.productIds.any { isPlanProduct(it).not() }
        }
        val isPurchasing = _dedicatedStoreState.value.isPurchasing

        when {
            billingResult.responseCode == BillingResponseCode.OK && dedicatedPurchases.isNotEmpty() ->
                viewModelScope.launch { onDedicatedPurchases(dedicatedPurchases) }

            // about a plan
            isPurchasing.not() -> {}

            billingResult.responseCode == BillingResponseCode.OK
                    || billingResult.responseCode == BillingResponseCode.USER_CANCELED ->
                _dedicatedStoreState.update { it.copy(isPurchasing = false) }

            else -> {
                _dedicatedStoreState.update {
                    it.copy(isPurchasing = false, message = billingResult.failureMessage())
                }
                if (billingResult.responseCode == BillingResponseCode.ITEM_ALREADY_OWNED) {
                    // owned, but no server or data came of it: tell the backend again
                    syncDedicatedPurchases()
                }
            }
        }
    }

    private suspend fun onDedicatedPurchases(purchases: List<Purchase>) {
        var posted = false
        var pending = false
        var error: String? = null
        var typeUnknown = false

        for (purchase in purchases) {
            if (purchase.purchaseState != Purchase.PurchaseState.PURCHASED) {
                // e.g. a payment in cash: Play reports it again once paid
                pending = true
                continue
            }
            for (productId in purchase.productIds.filterNot(::isPlanProduct)) {
                val type = dedicatedProducts[productId]?.productType
                if (type == null) {
                    typeUnknown = true
                    continue
                }
                postDedicatedPurchase(productId, purchase, type).fold(
                    success = { posted = true },
                    failure = { error = it }
                )
            }
        }

        _dedicatedStoreState.update {
            it.copy(
                isPurchasing = false,
                dataPackSheet = if (posted) null else it.dataPackSheet,
                event = if (posted) DedicatedStoreEvent.PurchaseCompleted else it.event,
                message = when {
                    error != null -> "Your purchase went through, but we could not confirm it " +
                            "yet ($error). There is nothing more to pay: it will show up shortly."

                    pending -> "Your payment is pending. What you bought will show up once " +
                            "the payment completes."

                    else -> it.message
                }
            )
        }

        if (typeUnknown) {
            // not bought from a list this view model loaded: Play knows what it is
            syncDedicatedPurchases()
        }
    }

    private suspend fun postDedicatedPurchase(productId: String, purchase: Purchase, type: String) =
        vpnRepository.postPlayPurchase(
            PlayPurchaseRequest(
                productId = productId,
                purchaseToken = purchase.purchaseToken,
                subscription = type == ProductType.SUBS
            )
        )

    /**
     * Tells the backend about the purchases of dedicated products it has not processed
     * yet, which it acknowledges (or consumes) when it does: the retry of a post which
     * failed after a purchase. Purchases of plans are left alone.
     */
    fun syncDedicatedPurchases() {
        viewModelScope.launch {
            val client = connectedBillingClient() ?: return@launch
            var posted = false
            for (type in listOf(ProductType.SUBS, ProductType.INAPP)) {
                val result = client.queryPurchasesAsync(
                    QueryPurchasesParams.newBuilder().setProductType(type).build()
                )
                if (result.billingResult.responseCode != BillingResponseCode.OK) {
                    continue
                }
                for (purchase in result.purchasesList) {
                    if (purchase.purchaseState != Purchase.PurchaseState.PURCHASED
                        || purchase.isAcknowledged
                    ) {
                        continue
                    }
                    for (productId in purchase.productIds.filterNot(::isPlanProduct)) {
                        postDedicatedPurchase(productId, purchase, type)
                            .onOk { posted = true }
                            .onErr { Log.i(tag, "dedicated purchase not posted: $it") }
                    }
                }
            }
            if (posted) {
                _dedicatedStoreState.update {
                    it.copy(event = it.event ?: DedicatedStoreEvent.ServersChanged)
                }
            }
        }
    }

    override fun onCleared() {
        super.onCleared()
        retryJob?.cancel()
        billingClient?.endConnection()
    }
}

/** Ids of the products of a purchase; `Purchase.products` is deprecated for `productsList`. */
private val Purchase.productIds: List<String>
    get() = productsList.map { it.productId }
