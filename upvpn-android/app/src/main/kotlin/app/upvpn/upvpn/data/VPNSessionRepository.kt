package app.upvpn.upvpn.data

import android.util.Log
import app.upvpn.upvpn.data.db.VPNDatabase
import app.upvpn.upvpn.data.db.VpnSession
import app.upvpn.upvpn.data.db.toDbLocation
import app.upvpn.upvpn.model.Accepted
import app.upvpn.upvpn.model.EndSessionApi
import app.upvpn.upvpn.model.Location
import app.upvpn.upvpn.model.NewSession
import app.upvpn.upvpn.model.VpnSessionStatus
import app.upvpn.upvpn.model.VpnSessionStatusRequest
import app.upvpn.upvpn.network.VPNApiService
import app.upvpn.upvpn.network.retryOnClientException
import app.upvpn.upvpn.network.toResult
import com.github.michaelbull.result.Result
import com.github.michaelbull.result.fold
import com.github.michaelbull.result.map
import com.github.michaelbull.result.mapError
import com.github.michaelbull.result.onFailure
import com.github.michaelbull.result.onSuccess
import com.wireguard.config.InetAddresses
import com.wireguard.config.InetNetwork
import com.wireguard.config.Interface
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import java.util.UUID

interface VPNSessionRepository {
    // manage VPN Session
    fun newVpnSession(
        newSessionScope: CoroutineScope,
        requestId: UUID,
        location: Location,
        onConnectResponseCallback: (Result<Pair<Accepted, Interface>, String>) -> Unit,
        onVpnSessionUpdateCallback: (status: VpnSessionStatus, isUnauthorized: Boolean) -> Unit
    )

    suspend fun getVpnSessionStatus(request: VpnSessionStatusRequest): Result<VpnSessionStatus, String>

    /** [attempts]: how many times the server is asked when no answer comes */
    fun endVpnSession(
        scope: CoroutineScope,
        requestId: UUID,
        reason: String,
        attempts: Int = 3
    ): Job

    suspend fun runReclaimer(scope: CoroutineScope, quick: Boolean = false)

    /**
     * Marks every stored session to be ended by the next [runReclaimer]. For the VPN
     * service process when it starts: a tunnel cannot have outlived the process, so any
     * session it finds is stale. Not for the UI process, which may start while the
     * service holds a session.
     */
    suspend fun markAllForReclaim()

}


class DefaultVPNSessionRepository(
    private val vpnApiService: VPNApiService,
    private val vpnDatabase: VPNDatabase,
) : VPNSessionRepository {

    private val tag = "DefaultVPNSessionRepository"


    override suspend fun runReclaimer(scope: CoroutineScope, quick: Boolean) {
        val newReclaimer = VpnSessionReclaimer(vpnDatabase, this)
        newReclaimer.reclaim(scope, quick)
    }

    override suspend fun markAllForReclaim() {
        vpnDatabase.vpnSessionDao().markAllForDeletion()
    }

    override fun newVpnSession(
        newSessionScope: CoroutineScope,
        requestId: UUID,
        location: Location,
        onConnectResponseCallback: (Result<Pair<Accepted, Interface>, String>) -> Unit,
        onVpnSessionUpdateCallback: (status: VpnSessionStatus, isUnauthorized: Boolean) -> Unit
    ) {
        newSessionScope.launch(Dispatchers.IO) {
            // reclaim past sessions before this one is stored: the reclaimer must never find,
            // and end, the request that is about to be made
            runReclaimer(newSessionScope, quick = true)

            val vpnSessionDb = VpnSession(requestId, location.toDbLocation())
            vpnDatabase.vpnSessionDao().insert(vpnSessionDb)
            // TODO init if device is null? or return error?
            val deviceDb = vpnDatabase.deviceDao().getDevice()

            val newSession =
                NewSession(vpnSessionDb.requestId, deviceDb!!.uniqueId, vpnSessionDb.code)

            // retried when no answer came (a timeout, a dropped connection): the server answers
            // a request id it already accepted with the same session, so asking again is safe
            val acceptedResult = retryOnClientException {
                vpnApiService.newVpnSession(newSession).toResult()
            }.mapError { e -> e.message }

            val response = acceptedResult.map {
                val updatedVpnSessionDb = vpnSessionDb.copy(sessionUUID = it.vpnSessionUuid)
                vpnDatabase.vpnSessionDao().update(updatedVpnSessionDb)

                // TODO: wild !!, is it safe assumption?
                val interFace = Interface.Builder()
                    .addAddress(InetNetwork.parse(deviceDb.ipv4Address!!))
                    .addDnsServer(InetAddresses.parse("1.1.1.1"))
                    .parsePrivateKey(deviceDb.privateKey)
                    .setMtu(1280)
                    .build()

                it to interFace
            }

            // first call callback so that orchestrator can update the state before first
            // vpn session update arrives from network
            onConnectResponseCallback(response)

            response.onSuccess { (accepted, _) ->
                // start vpn session watch, as a child so that it cannot outlive
                // cancellation of this session
                launch {
                    val watcher = VPNSessionWatcher(
                        VpnSessionStatusRequest(
                            accepted.requestId,
                            deviceDb.uniqueId,
                            accepted.vpnSessionUuid
                        ), vpnDatabase, this@DefaultVPNSessionRepository
                    )
                    watcher.watch(onVpnSessionUpdateCallback)
                }
            }

            response.onFailure {
                // the server may have accepted the session though no answer came back: kept
                // and marked, so that the reclaimer ends it before the next session if
                // ending it now fails or is cut short
                vpnDatabase.vpnSessionDao().markForDeletion(requestId)
                // ends whatever the server made of the request, by its request id, and
                // removes it here once the server confirmed
                endVpnSession(this, requestId, "new session failed").join()
            }

        }
    }

    override suspend fun getVpnSessionStatus(request: VpnSessionStatusRequest): Result<VpnSessionStatus, String> {
        return vpnApiService.getVpnSessionStatus(request).toResult().mapError { e -> e.message }
    }

    override fun endVpnSession(
        scope: CoroutineScope,
        requestId: UUID,
        reason: String,
        attempts: Int
    ): Job {
        return scope.launch(Dispatchers.IO) {
            Log.i(tag, "endVpnSession: reason: $reason, requestId: $requestId")
            val device = vpnDatabase.deviceDao().getDevice()

            val vpnSession = vpnDatabase.vpnSessionDao().withRequestId(requestId)

            val request = device?.let {
                EndSessionApi(
                    requestId = requestId,
                    reason = reason,
                    deviceUniqueId = it.uniqueId,
                    vpnSessionUuid = vpnSession?.sessionUUID
                )
            }

            if (request != null) {
                Log.i(tag, "Ending session for $requestId: $request \n vpnSession: $vpnSession")
                val apiResult = retryOnClientException(maxAttempts = attempts) {
                    vpnApiService.endVpnSession(request).toResult()
                }

                apiResult.fold(
                    success = {
                        vpnSession?.let {
                            vpnDatabase.vpnSessionDao().delete(it)
                        }
                    },
                    failure = { it ->
                        if (it.errorType == "not_found") {
                            vpnSession?.let { vpnSession ->
                                vpnDatabase.vpnSessionDao().delete(vpnSession)
                            }
                        } else {
                            // only this one: a session that started meanwhile is not
                            // this one's to end
                            vpnSession?.let {
                                vpnDatabase.vpnSessionDao().markForDeletion(requestId)
                            }
                        }
                    }
                )

                Log.i(tag, "End session response: $apiResult")
            }
        }
    }

    companion object {
        var globalIndex = 0
    }


}
