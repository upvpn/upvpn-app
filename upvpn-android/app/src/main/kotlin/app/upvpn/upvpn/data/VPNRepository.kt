package app.upvpn.upvpn.data

import android.os.Build
import android.util.Log
import androidx.room.withTransaction
import app.upvpn.upvpn.data.db.Device
import app.upvpn.upvpn.data.db.User
import app.upvpn.upvpn.data.db.VPNDatabase
import app.upvpn.upvpn.data.db.toDbLocation
import app.upvpn.upvpn.data.db.toDeviceInfo
import app.upvpn.upvpn.data.db.toModelLocation
import app.upvpn.upvpn.model.AddDeviceRequest
import app.upvpn.upvpn.model.CatalogOffering
import app.upvpn.upvpn.model.DedicatedDataPack
import app.upvpn.upvpn.model.DedicatedServer
import app.upvpn.upvpn.model.Location
import app.upvpn.upvpn.model.OnlyEmail
import app.upvpn.upvpn.model.PlayPurchaseRequest
import app.upvpn.upvpn.model.StoreOrder
import app.upvpn.upvpn.model.StoreOrderRequest
import app.upvpn.upvpn.model.SsoAddDeviceRequest
import app.upvpn.upvpn.model.SsoCredentials
import app.upvpn.upvpn.model.UserCredentials
import app.upvpn.upvpn.model.UserCredentialsWithCode
import app.upvpn.upvpn.network.VPNApiService
import app.upvpn.upvpn.network.retryOnClientException
import app.upvpn.upvpn.network.toResult
import com.github.michaelbull.result.Err
import com.github.michaelbull.result.Ok
import com.github.michaelbull.result.Result
import com.github.michaelbull.result.fold
import com.github.michaelbull.result.map
import com.github.michaelbull.result.mapError
import com.github.michaelbull.result.onSuccess
import com.wireguard.crypto.KeyPair
import java.util.UUID

interface VPNRepository {
    suspend fun initDevice()
    suspend fun isAuthenticated(): String?
    suspend fun addDevice(userCredentials: UserCredentials): Result<String, String>
    suspend fun ssoAddDevice(email: String, ssoCredentials: SsoCredentials): Result<String, String>
    suspend fun signOut(): Result<Unit, String>
    suspend fun signUp(request: UserCredentialsWithCode): Result<Unit, String>
    suspend fun requestCode(request: OnlyEmail): Result<Unit, String>
    suspend fun getLocations(): Result<List<Location>, String>
    /** Locations as last received from the API, to show until [getLocations] responds. */
    suspend fun getCachedLocations(): List<Location>
    /** Dedicated servers of the user, none for most users. */
    suspend fun getDedicatedServers(): Result<List<DedicatedServer>, String>
    /** Dedicated servers the user can buy in [store], with the product of the store for each. */
    suspend fun getDedicatedStoreCatalog(store: String): Result<List<CatalogOffering>, String>
    /** Data packs sold in [store] for the server [serverCode]. */
    suspend fun getDedicatedDataPacks(
        serverCode: String,
        store: String
    ): Result<List<DedicatedDataPack>, String>
    /** To call right before a store purchase: the order ties the purchase to the user. */
    suspend fun createDedicatedStoreOrder(request: StoreOrderRequest): Result<StoreOrder, String>
    /** Tells the API about a Google Play purchase of a dedicated product; safe to repeat. */
    suspend fun postPlayPurchase(request: PlayPurchaseRequest): Result<Unit, String>
    suspend fun getUser(): User?
    suspend fun getRecentLocations(limit: Int): List<Location>
    suspend fun addRecentLocation(location: Location)
}

class DefaultVPNRepository(
    private val vpnApiService: VPNApiService,
    private val vpnDatabase: VPNDatabase
) : VPNRepository {

    private val tag = "DefaultVPNRepository"

    private fun createDevice(): Device {
        val keyPair = KeyPair()
        val device = Device(
            uniqueId = UUID.randomUUID(),
            name = "${Build.MANUFACTURER} ${Build.PRODUCT}",
            version = Build.VERSION.RELEASE,
            arch = System.getProperty("os.arch") ?: "UNKNOWN",
            privateKey = keyPair.privateKey.toBase64()
        )
        Log.i(
            tag,
            "New device name: ${device.name} uniqueId: ${device.uniqueId} version: ${device.version} arch: ${device.arch}"
        )
        return device
    }

    override suspend fun initDevice() {
        val device = vpnDatabase.deviceDao().getDevice()
        if (device == null) {
            Log.i(tag, "Initializing device")
            vpnDatabase.deviceDao().insert(createDevice())
        } else {
            Log.i(tag, "Device already initialized ipv4 ${device.ipv4Address}")
        }
    }

    override suspend fun isAuthenticated(): String? {
        val user = vpnDatabase.userDao().getUser()
        return user?.email
    }

    override suspend fun addDevice(userCredentials: UserCredentials): Result<String, String> {
        // initialize device when user signs out and sign in again
        initDevice()
        val device = vpnDatabase.deviceDao().getDevice()!!
        val addDeviceResponse =
            vpnApiService.addDevice(AddDeviceRequest(userCredentials, device.toDeviceInfo()))
                .toResult().mapError { e -> e.message }

        addDeviceResponse.onSuccess {
            val updatedDevice =
                device.copy(ipv4Address = it.deviceAddresses.ipv4Address.hostAddress)
            vpnDatabase.withTransaction {
                val user = User(email = userCredentials.email, token = it.token)
                vpnDatabase.userDao().insert(user)
                vpnDatabase.deviceDao().update(updatedDevice)
            }
        }

        return addDeviceResponse.map { it.token }
    }

    override suspend fun ssoAddDevice(
        email: String,
        ssoCredentials: SsoCredentials
    ): Result<String, String> {
        initDevice()
        val device = vpnDatabase.deviceDao().getDevice()!!
        val request = SsoAddDeviceRequest(ssoCredentials, device.toDeviceInfo())
        val addDeviceResponse =
            vpnApiService.ssoAddDevice(request).toResult().mapError { e -> e.message }

        addDeviceResponse.onSuccess {
            val updatedDevice =
                device.copy(ipv4Address = it.deviceAddresses.ipv4Address.hostAddress)
            vpnDatabase.withTransaction {
                val user = User(email = email, token = it.token)
                vpnDatabase.userDao().insert(user)
                vpnDatabase.deviceDao().update(updatedDevice)
            }
        }

        return addDeviceResponse.map { it.token }
    }

    private suspend fun postSignOutCleanup() {
        vpnDatabase.withTransaction {
            val device = vpnDatabase.deviceDao().getDevice()
            val user = vpnDatabase.userDao().getUser()
            device?.let { vpnDatabase.deviceDao().delete(it) }
            user?.let { vpnDatabase.userDao().delete(it) }
        }
    }

    override suspend fun signOut(): Result<Unit, String> {
        val signedOut = vpnApiService.signOut().toResult().mapError { e -> e.message }

        return signedOut.fold(
            success = {
                postSignOutCleanup()
                Ok(Unit)
            },
            failure = {
                if (it == "unauthorized") {
                    postSignOutCleanup()
                    Ok(Unit)
                } else {
                    Err(it)
                }
            }
        )
    }

    override suspend fun requestCode(request: OnlyEmail): Result<Unit, String> {
        return vpnApiService.requestCode(request).toResult().mapError { e -> e.message }
    }

    override suspend fun signUp(request: UserCredentialsWithCode): Result<Unit, String> {
        return vpnApiService.signUp(request).toResult().mapError { e -> e.message }
    }

    override suspend fun getLocations(): Result<List<Location>, String> {

        val apiResult = vpnApiService.getLocations().toResult()
            .map { it.locations }
            .mapError { e -> e.message }

        var result = apiResult.fold(
            success = { newLocations ->
                Log.i(tag, "received ${newLocations.size} locations from API")
                val newLocationCodes = newLocations.map { it.code }
                vpnDatabase.withTransaction {
                    val locationDao = vpnDatabase.locationDao()
                    // lastAccess is local information, which the API response must not reset
                    val lastAccess = locationDao.getLocations()
                        .associate { it.code to it.lastAccess }
                    locationDao.deleteNotIn(newLocationCodes)
                    locationDao.upsert(newLocations.map {
                        it.toDbLocation().copy(lastAccess = lastAccess[it.code])
                    })
                }
                Ok(newLocations)
            },
            failure = { error ->
                Log.i(tag, "failed to get locations from API $error")
                Err(error)
            }
        )

        return result
    }

    override suspend fun getCachedLocations(): List<Location> {
        return vpnDatabase.locationDao().getLocations().map { it.toModelLocation() }
    }

    override suspend fun getDedicatedServers(): Result<List<DedicatedServer>, String> {
        return vpnApiService.getDedicatedServers().toResult()
            .map { it.servers }
            .mapError { e -> e.message }
    }

    override suspend fun getDedicatedStoreCatalog(store: String): Result<List<CatalogOffering>, String> {
        return vpnApiService.getDedicatedStoreCatalog(store).toResult()
            .mapError { e -> e.message }
    }

    override suspend fun getDedicatedDataPacks(
        serverCode: String,
        store: String
    ): Result<List<DedicatedDataPack>, String> {
        return vpnApiService.getDedicatedServer(serverCode, store).toResult()
            .map { it.dataPacks }
            .mapError { e -> e.message }
    }

    override suspend fun createDedicatedStoreOrder(request: StoreOrderRequest): Result<StoreOrder, String> {
        return vpnApiService.createDedicatedStoreOrder(request).toResult()
            .mapError { e -> e.message }
    }

    override suspend fun postPlayPurchase(request: PlayPurchaseRequest): Result<Unit, String> {
        // the purchase is already paid for, and the API accepts it any number of times
        return retryOnClientException { vpnApiService.postPlayPurchase(request).toResult() }
            .mapError { e -> e.message }
    }

    override suspend fun getRecentLocations(limit: Int): List<Location> {
        return vpnDatabase.locationDao().recentLocations(limit)
            .map { it.toModelLocation() }
    }

    override suspend fun addRecentLocation(location: Location) {
        // update last access for recent locations
        vpnDatabase.locationDao()
            .updateLastAccess(location.code, System.currentTimeMillis() / 1000)

    }

    override suspend fun getUser(): User? {
        return vpnDatabase.userDao().getUser()
    }

}
