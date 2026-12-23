package app.upvpn.upvpn.service

import android.net.VpnService
import android.os.Looper
import android.os.Messenger
import android.os.SystemClock
import android.util.Log
import app.upvpn.upvpn.BuildConfig
import app.upvpn.upvpn.data.AppContainer
import app.upvpn.upvpn.data.DefaultAppContainer
import app.upvpn.upvpn.model.Accepted
import app.upvpn.upvpn.model.EndpointIpVersion
import app.upvpn.upvpn.model.Location
import app.upvpn.upvpn.model.VPNNotification
import app.upvpn.upvpn.model.VpnSessionStatus
import app.upvpn.upvpn.notification.VPNNotificationManager
import app.upvpn.upvpn.notification.VPNStateNotification.toNotification
import app.upvpn.upvpn.service.ipc.Event
import app.upvpn.upvpn.service.ipc.MessageHandler
import app.upvpn.upvpn.service.ipc.OrchestratorMessage
import app.upvpn.upvpn.service.ipc.Request
import app.upvpn.upvpn.service.ipc.extensions.sendEvent
import app.upvpn.upvpn.service.ipc.extensions.toMessage
import app.upvpn.upvpn.service.ipc.extensions.toOrchestratorMessage
import app.upvpn.upvpn.service.ipc.extensions.toRequest
import com.github.michaelbull.result.Result
import com.github.michaelbull.result.fold
import com.github.michaelbull.result.onFailure
import com.wireguard.config.Interface
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import java.util.UUID

// keys added to the interface of the runtime configuration sent to clients (Event.WgConfig)
const val WG_CONFIG_ADDRESSES = "upvpn_addresses"
const val WG_CONFIG_DNS_SERVERS = "upvpn_dns_servers"

class VPNOrchestrator(
    private val vpnService: VPNService,
    private val looper: Looper,
    private val appContainer: AppContainer = DefaultAppContainer(vpnService)
) {

    private val tag = "VPNOrchestrator"
    private var vpnOrchestratorState: VPNOrchestratorState = VPNOrchestratorState.Disconnected
    private val messageHandler = MessageHandler(looper) { msg -> msg.toRequest() }
    private val orchestratorMessageHandler =
        MessageHandler(looper) { msg -> msg.toOrchestratorMessage() }
    private var listeners = mutableMapOf<Int, Messenger>()
    private var listenerId = 0
    private val vpnSessionScope = CoroutineScope(SupervisorJob())
    private val vpnSessionRepository = appContainer.vpnSessionRepository
    private val endVpnSessionScope = appContainer.appScope
    private val vpnNotificationManager = appContainer.vpnNotificationManager
    private val settingsRepository = appContainer.settingsRepository

    // What the server of the session in progress is reached over: the setting as it was when
    // the session was requested, so that changing it applies to the next session.
    private var endpointIpVersion = EndpointIpVersion.DEFAULT
    private var wgConfigJob: Job? = null

    // request ID of the most recent connect request, messages produced for
    // any other request are stale
    private var latestRequestId: UUID? = null

    init {
        // Sessions stored when this process starts are stale: a tunnel cannot have outlived
        // it. Marking completes before this constructor returns, so that no connect request
        // (handled on this looper, after construction) can insert a live session first.
        runBlocking {
            vpnSessionRepository.markAllForReclaim()
        }
        endVpnSessionScope.launch {
            vpnSessionRepository.runReclaimer(endVpnSessionScope)
        }
    }

    private fun getListenerId(): Int {
        synchronized(this) {
            listenerId++
            return listenerId
        }
    }

    init {
        messageHandler.registerHandler(Request.RegisterListener::class) { request ->
            onRegisterListener(request.messenger)
        }
        messageHandler.registerHandler(Request.DeregisterListener::class) { request ->
            onDeregisterListener(request.id)
        }
        messageHandler.registerHandler(Request.Connect::class) { request ->
            onConnect(request.location)
        }
        messageHandler.registerHandler(Request.Disconnect::class) {
            onDisconnect("user requested")
        }

        orchestratorMessageHandler.registerHandler(OrchestratorMessage.ConnectResponse::class) {
            onConnectResponse(it.requestId, it.location, it.result)
        }
        orchestratorMessageHandler.registerHandler(OrchestratorMessage.VpnSessionUpdate::class) {
            onVpnSessionUpdate(it.requestId, it.location, it.status, it.isUnauthorized)
        }
        orchestratorMessageHandler.registerHandler(OrchestratorMessage.GetAndPublishWGConfig::class) {
            onGetAndPublishWGConfig()
        }
    }

    val messenger = Messenger(messageHandler)

    private fun sendOrchestratorMessage(msg: OrchestratorMessage) {
        synchronized(this) {
            orchestratorMessageHandler.sendMessage(msg.toMessage())
        }
    }

    private fun onConnect(location: Location) {
        // see if a session is in progress
        if (vpnOrchestratorState.isDisconnected().not()) {
            dispatchVpnNotification("VPN session is already in progress")
            Log.i(tag, "onConnect VPN session is already in progress: $vpnOrchestratorState")
            return
        }

        // here state is disconnected, first check if vpn permission is available
        // then start foreground service else return
        if (VpnService.prepare(vpnService) != null) {
            dispatchVpnNotification("No VPN permission")
            return
        }

        endpointIpVersion = runBlocking { settingsRepository.endpointIpVersion() }

        // WireGuard reports a tunnel as up without reaching its server, hence a network with
        // no IPv6 is refused here: before a server is asked for, and with what to do about it
        if (endpointIpVersion == EndpointIpVersion.IPV6 && !networkHasIpv6(vpnService)) {
            dispatchVpnNotification(
                "This network has no IPv6. Change the server connection to IPv4 in VPN Settings and try again."
            )
            return
        }

        vpnService.startForeground(
            VPNNotificationManager.SESSION_NOTIFICATION_ID,
            vpnOrchestratorState.toVPNState().toNotification(vpnService)
        )

        // update state & send event
        val requestId = UUID.randomUUID()
        latestRequestId = requestId
        updateStateAndNotifyClients(VPNOrchestratorState.Requesting(requestId, location))

        // create new vpn session
        // on success also start watcher
        vpnSessionRepository.newVpnSession(
            vpnSessionScope,
            requestId,
            location,
            onConnectResponseCallback = { result ->
                sendOrchestratorMessage(
                    OrchestratorMessage.ConnectResponse(requestId, location, result)
                )
            },
            onVpnSessionUpdateCallback = { status, isUnauthorized ->
                sendOrchestratorMessage(
                    OrchestratorMessage.VpnSessionUpdate(requestId, location, status, isUnauthorized)
                )
            }
        )
    }

    private fun onConnectResponse(
        requestId: UUID,
        location: Location,
        result: Result<Pair<Accepted, Interface>, String>
    ) {
        Log.i(tag, "onConnectResponse $result")

        // before connect response could arrive, vpn might already have been disconnected
        // or even requested again, response is only for the request still waiting for it
        val state = vpnOrchestratorState
        if (state !is VPNOrchestratorState.Requesting || state.requestId != requestId) {
            Log.i(tag, "no VPN session request in progress, dropping on connect response $result")
            return
        }

        result.fold(
            success = {
                Log.i(tag, "onConnectResponse success $it")
                // update state & send event to clients
                // session is requested as of now, clients use it to allow ending a session
                // which is taking long to be ready
                updateStateAndNotifyClients(
                    VPNOrchestratorState.Accepted(
                        location,
                        it.first,
                        it.second,
                        SystemClock.elapsedRealtime()
                    )
                )
            },
            failure = {
                Log.i(tag, "onConnectResponse failure $it")
                // notify in-app that error occurred
                dispatchVpnNotification(it)
                // update state & send event to clients
                updateStateAndNotifyClients(VPNOrchestratorState.Disconnected)
            }
        )
    }

    private fun onVpnSessionUpdate(
        requestId: UUID,
        location: Location,
        status: VpnSessionStatus,
        isUnauthorized: Boolean
    ) {
        Log.i(tag, "onVpnSessionUpdate $status")

        // before update could arrive, vpn might already have been disconnected
        if (vpnOrchestratorState.isDisconnectingOrDisconnected()) {
            Log.i(tag, "no VPN session in progress, dropping on onVpnSessionUpdate $status")
            return
        }

        // or a session was ended and new one requested, update of an ended session
        // must not move the new one
        if (requestId != latestRequestId) {
            Log.i(tag, "not for VPN session in progress, dropping on onVpnSessionUpdate $status")
            return
        }

        // on Failed status send in-app notification
        if (status is VpnSessionStatus.Failed) {
            if (isUnauthorized) {
                dispatchVpnNotification("unauthorized")
            } else {
                dispatchVpnNotification("Unavailable. Please try again or choose a different location.")
            }
        }

        // check for permission on every update
        if (disconnectAndNotifyIfNoVPNPermission("No VPN permission during onVpnSessionUpdate. Disconnecting")) {
            return
        }

        val newOrchestratorState = vpnOrchestratorState.newStateFromUpdate(location, status, endpointIpVersion)

        if (newOrchestratorState != null) {
            // update state and notify clients
            updateStateAndNotifyClients(newOrchestratorState)

            when (newOrchestratorState) {
                is VPNOrchestratorState.ServerReady -> {
                    if (endpointIpVersion == EndpointIpVersion.IPV6 && status is VpnSessionStatus.ServerReady && status.content.ipv6 == null) {
                        Log.i(tag, "session has no IPv6, its server is reached over IPv4")
                    }
                    // Begin setting up VPN connection
                    turnOnVPN(newOrchestratorState)
                }

                else -> {}
            }
        }
    }

    private fun disconnectAndNotifyIfNoVPNPermission(contextMsg: String): Boolean {
        if (VpnService.prepare(vpnService) != null) {
            Log.i(tag, contextMsg)
            dispatchVpnNotification("No VPN permission")
            onDisconnect("no vpn perms")
            return true
        }
        return false
    }

    // at this point we have all the required info setup tunnel
    private fun turnOnVPN(state: VPNOrchestratorState.ServerReady) {
        Log.i(tag, "Turning VPN on")
        // check again that permission has not been revoked
        if (disconnectAndNotifyIfNoVPNPermission("No VPN permission just on onset of turnOnVPN. Disconnecting")) {
            return
        }

        // transition to connecting
        val connectingState = state.toConnecting()
        updateStateAndNotifyClients(connectingState)

        // setup tunnel
        // on failure end vpn session, set state to disconnected, send notification
        val result = vpnService.turnOnVPN(state.config)
        result.onFailure {
            // send in-app notification
            dispatchVpnNotification(it)
            onDisconnect(it)
            return
        }

        // transition to connected
        val connectedState = connectingState.toConnected()
        updateStateAndNotifyClients(connectedState)

        // start job to send wg config events to client
        startWgConfigJob()

        // TODO: send client connected call to backend
    }

    private fun turnOffVPN() {
        Log.i(tag, "Turning off VPN")

        // if there is any active tunnel turn it off
        vpnService.turnOffVPN()

        // set state to disconnected and notify clients
        updateStateAndNotifyClients(VPNOrchestratorState.Disconnected)
    }

    // called by user UI events or VpnService.onRevoke or disconnect from notification
    private fun onDisconnect(reason: String) {
        synchronized(this) {
            if (vpnOrchestratorState.isDisconnected()) {
                Log.i(tag, "Already disconnected")
                return
            }

            // stop wg config job
            stopWgConfigJob()

            // when disconnect is received before session was even ready and watcher is running
            // cancel those coroutines first
            vpnSessionScope.coroutineContext.cancelChildren()

            val (newOrchestratorState, shouldTurnOff, requestId) = vpnOrchestratorState.transitionOnDisconnect()
            updateStateAndNotifyClients(newOrchestratorState)

            // end vpn session on server
            requestId?.let {
                vpnSessionRepository.endVpnSession(endVpnSessionScope, it, reason)
            }

            // turn of VPN on device
            if (shouldTurnOff) {
                turnOffVPN()
            }

            // clear any client side config
            dispatchEvent(Event.WgConfig(null))

            // service may need to stop here because disconnect
            // can arrive from notification and without activity visible
            // or when vpn is revoked
            ifNoListenersAndDisconnectedThenStopService()
        }

        Log.i(tag, "onDisconnect DONE")
    }

    private fun updateStateAndNotifyClients(vpnOrchestratorState: VPNOrchestratorState) {
        this.vpnOrchestratorState = vpnOrchestratorState
        val vpnState = vpnOrchestratorState.toVPNState()
        vpnNotificationManager.updateVpnSessionNotification(vpnState.toNotification(vpnService))
        dispatchEvent(Event.VpnState(vpnState))
    }

    private fun cleanupIPC() {
        orchestratorMessageHandler.removeCallbacksAndMessages(null)
        messageHandler.removeCallbacksAndMessages(null)
    }

    private fun onGetAndPublishWGConfig() {
        if (listeners.isNotEmpty()) {
            // WireGuard does not report the addresses and DNS servers of the interface:
            // added here for the client to show, as they are for the session in progress
            val config = vpnService.getWgConfig()?.let { wgConfig ->
                val state = vpnOrchestratorState
                if (state is VPNOrchestratorState.Connected) {
                    val interFace = state.config.`interface`
                    val addresses = interFace.addresses.joinToString(", ")
                    val dnsServers = interFace.dnsServers.mapNotNull { it.hostAddress }.joinToString(", ")
                    "$WG_CONFIG_ADDRESSES=$addresses\n$WG_CONFIG_DNS_SERVERS=$dnsServers\n$wgConfig"
                } else {
                    wgConfig
                }
            }
            dispatchEvent(Event.WgConfig(config))
        }
    }

    private fun stopWgConfigJob() {
        synchronized(this) {
            wgConfigJob?.cancel()
            wgConfigJob = null
        }
    }

    private fun startWgConfigJob() {
        synchronized(this) {
            if (wgConfigJob == null) {
                wgConfigJob = vpnSessionScope.launch {
                    while (true) {
                        sendOrchestratorMessage(OrchestratorMessage.GetAndPublishWGConfig)
                        delay(1000)
                    }
                }
            }
        }
    }

    fun onDestroy() {
        synchronized(this) {
            cleanupIPC()
            onDisconnect("destroyed")
            // no need to stop service as it is already being destroyed
        }
    }

    fun onRevoke() {
        synchronized(this) {
            cleanupIPC()
            onDisconnect("revoked")
            // no need to stop service here as disconnect will take care of it
        }
    }

    private fun stopService() {
        Log.i(tag, "Stopping Service")
        vpnService.stopForeground(VpnService.STOP_FOREGROUND_REMOVE)
        vpnService.stopSelf()
    }

    private fun ifNoListenersAndDisconnectedThenStopService() {
        // if there are no more listeners and vpn is disconnected stop the service.
        // When any UI becomes visible it will start and bind to service again.
        if (vpnOrchestratorState.isDisconnected() && listeners.isEmpty()) {
            stopService()
        }
    }

    private fun onRegisterListener(listener: Messenger) {
        val id = getListenerId()
        listeners[id] = listener

        val events = listOf<Event>(
            Event.VpnState(vpnOrchestratorState.toVPNState()),
            Event.ListenerRegistered(id)
        )

        val allSent = events.all {
            listener.sendEvent(it)
        }

        if (allSent.not()) {
            listeners.remove(id)
        }
    }

    private fun onDeregisterListener(id: Int) {
        listeners.remove(id)
        Log.d(tag, "deregistered $id")

        // when Activity was is no longer visible (registered here), services can be stopped
        ifNoListenersAndDisconnectedThenStopService()
    }

    private fun dispatchVpnNotification(msg: String) {
        dispatchEvent(Event.VpnNotification(VPNNotification(msg)))
    }

    private fun dispatchEvent(event: Event) {
        if (BuildConfig.DEBUG) {
            Log.d(tag, "dispatching: $event")
        }
        val deadListeners = mutableSetOf<Int>()
        for ((id, listener) in listeners) {
            if (listener.sendEvent(event).not()) {
                deadListeners.add(id)
            }
        }
        deadListeners.forEach { listeners.remove(it) }
    }
}
