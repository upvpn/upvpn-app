package app.upvpn.upvpn.network

import app.upvpn.upvpn.model.Accepted
import app.upvpn.upvpn.model.AddDeviceRequest
import app.upvpn.upvpn.model.AddDeviceResponse
import app.upvpn.upvpn.model.CatalogOffering
import app.upvpn.upvpn.model.DedicatedServerDetail
import app.upvpn.upvpn.model.DedicatedServers
import app.upvpn.upvpn.model.PlayPurchaseRequest
import app.upvpn.upvpn.model.StoreOrder
import app.upvpn.upvpn.model.StoreOrderRequest
import app.upvpn.upvpn.model.SsoAddDeviceRequest
import app.upvpn.upvpn.model.EndSessionApi
import app.upvpn.upvpn.model.Ended
import app.upvpn.upvpn.model.LocationsV2
import app.upvpn.upvpn.model.NewSession
import app.upvpn.upvpn.model.OnlyEmail
import app.upvpn.upvpn.model.UserCredentialsWithCode
import app.upvpn.upvpn.model.UserPlan
import app.upvpn.upvpn.model.VpnSessionStatus
import app.upvpn.upvpn.model.VpnSessionStatusRequest
import com.skydoves.sandwich.ApiResponse
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

interface VPNApiService {
    @POST("v1/devices")
    suspend fun addDevice(@Body request: AddDeviceRequest): ApiResponse<AddDeviceResponse>

    @POST("v1/sso/devices")
    suspend fun ssoAddDevice(@Body request: SsoAddDeviceRequest): ApiResponse<AddDeviceResponse>

    @POST("v1/sign-out")
    suspend fun signOut(): ApiResponse<Unit>

    @POST("v1/account/send-code")
    suspend fun requestCode(@Body request: OnlyEmail): ApiResponse<Unit>

    @POST("v1/account")
    suspend fun signUp(@Body request: UserCredentialsWithCode): ApiResponse<Unit>

    @GET("v1/plan/current")
    suspend fun getUserPlan(): ApiResponse<UserPlan>

    @GET("v2/locations")
    suspend fun getLocations(): ApiResponse<LocationsV2>

    @GET("v1/dedicated-servers")
    suspend fun getDedicatedServers(): ApiResponse<DedicatedServers>

    @GET("v1/dedicated-servers/store-catalog")
    suspend fun getDedicatedStoreCatalog(@Query("store") store: String): ApiResponse<List<CatalogOffering>>

    @GET("v1/dedicated-servers/{code}")
    suspend fun getDedicatedServer(
        @Path("code") code: String,
        @Query("store") store: String
    ): ApiResponse<DedicatedServerDetail>

    @POST("v1/dedicated-servers/store-orders")
    suspend fun createDedicatedStoreOrder(@Body request: StoreOrderRequest): ApiResponse<StoreOrder>

    @POST("v1/dedicated-servers/play-purchases")
    suspend fun postPlayPurchase(@Body request: PlayPurchaseRequest): ApiResponse<Unit>

    @POST("v2/new-vpn-session")
    suspend fun newVpnSession(@Body request: NewSession): ApiResponse<Accepted>

    @POST("v1/vpn-session-status")
    suspend fun getVpnSessionStatus(@Body request: VpnSessionStatusRequest): ApiResponse<VpnSessionStatus>

    @POST("v1/end-vpn-session")
    suspend fun endVpnSession(@Body request: EndSessionApi): ApiResponse<Ended>
}
