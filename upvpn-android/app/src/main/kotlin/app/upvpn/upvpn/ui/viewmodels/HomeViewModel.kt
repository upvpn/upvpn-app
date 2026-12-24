package app.upvpn.upvpn.ui.viewmodels

import android.app.Activity
import android.os.SystemClock
import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import app.upvpn.upvpn.data.VPNRepository
import app.upvpn.upvpn.model.Location
import app.upvpn.upvpn.model.VPNNotification
import app.upvpn.upvpn.review.InAppReviewManager
import app.upvpn.upvpn.service.VPNState
import app.upvpn.upvpn.service.client.VPNServiceConnectionManager
import app.upvpn.upvpn.service.client.WgConfigKV
import app.upvpn.upvpn.ui.state.HomeUiState
import app.upvpn.upvpn.ui.state.VpnUiState
import app.upvpn.upvpn.ui.state.canEndSession
import app.upvpn.upvpn.ui.state.toVPNUiState
import app.upvpn.upvpn.ui.state.transitionToDisconnecting
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

class HomeViewModel(
    private val serviceConnectionManager: VPNServiceConnectionManager,
    private val vpnRepository: VPNRepository,
    private val inAppReviewManager: InAppReviewManager,
    private val dispatcher: CoroutineDispatcher = Dispatchers.IO
) : ViewModel() {
    private val tag = "HomeViewModel"

    private val _uiState = MutableStateFlow(HomeUiState())
    val uiState = _uiState.asStateFlow()

    private val _vpnNotificationState = MutableStateFlow(setOf<VPNNotification>())
    val vpnNotificationState = _vpnNotificationState.asStateFlow()

    private val _wgConfig = MutableStateFlow(null as WgConfigKV?)
    val wgConfig = _wgConfig.asStateFlow()

    private val _shouldRequestReview = MutableStateFlow(false)
    val shouldRequestReview = _shouldRequestReview.asStateFlow()

    // Tracks when VPN connected (SystemClock.elapsedRealtime() value from VPNState.Connected)
    private var connectedStartTime: Long? = null

    // state of the VPN as the service last reported it
    @Volatile
    private var serviceVpnState: VPNState? = null

    init {
        getUpdates()
    }

    @OptIn(ExperimentalCoroutinesApi::class)
    private fun getUpdates() {
        viewModelScope.launch(dispatcher) {
            serviceConnectionManager.vpnServiceClientFlow
                .filterNotNull()
                .flatMapLatest { vpnServiceClient ->
                    vpnServiceClient.vpnManager.vpnStateFlow
                }.collect { vpnState ->
                    when (vpnState) {
                        is VPNState -> {
                            serviceVpnState = vpnState
                            _uiState.update { value -> value.copy(vpnUiState = vpnState.toVPNUiState()) }
                            checkForReviewOpportunity(vpnState)
                        }
                        else -> Unit
                    }
                }
        }

        viewModelScope.launch(dispatcher) {
            serviceConnectionManager.vpnServiceClientFlow
                .filterNotNull()
                .flatMapLatest { vpnServiceClient ->
                    vpnServiceClient.vpnInAppNotificationManager.vpnNotificationFlow
                }
                .collect { newVpnNotifications ->
                    val hasNew = (newVpnNotifications - _vpnNotificationState.value).isNotEmpty()
                    _vpnNotificationState.update { newVpnNotifications }

                    // The service refused a connect request (e.g. a network with no IPv6 when
                    // its server is to be reached over IPv6): it tells why and stays
                    // disconnected, so no state arrives to end the requesting shown here.
                    if (hasNew && serviceVpnState is VPNState.Disconnected) {
                        _uiState.update { value ->
                            if (value.vpnUiState is VpnUiState.Requesting) {
                                value.copy(vpnUiState = VpnUiState.Disconnected)
                            } else {
                                value
                            }
                        }
                    }
                }
        }

        viewModelScope.launch(dispatcher) {
            serviceConnectionManager.vpnServiceClientFlow
                .filterNotNull()
                .flatMapLatest { vpnServiceClient ->
                    vpnServiceClient.wgConfigManager.wgConfigFlow
                }
                .collect { newWgConfig ->
                    _wgConfig.update { newWgConfig }
                }
        }
    }

    private fun checkForReviewOpportunity(vpnState: VPNState) {
        when (vpnState) {
            is VPNState.Connected -> connectedStartTime = vpnState.time
            is VPNState.Disconnected -> {
                val startTime = connectedStartTime
                connectedStartTime = null
                if (startTime != null) {
                    val durationMs = SystemClock.elapsedRealtime() - startTime
                    if (inAppReviewManager.canRequestReview(durationMs)) {
                        inAppReviewManager.recordReviewRequested()
                        _shouldRequestReview.update { true }
                    }
                }
            }
            else -> Unit
        }
    }

    fun ackReviewRequest() {
        _shouldRequestReview.update { false }
    }

    fun launchReviewFlow(activity: Activity) {
        inAppReviewManager.launchReviewFlow(activity)
    }

    fun connectPreVpnPermission(selectedLocation: Location?) {
        selectedLocation?.let {
            _uiState.update { value -> value.copy(vpnUiState = VpnUiState.Requesting(it)) }
        }
    }

    fun connectPostVpnPermission(granted: Boolean, selectedLocation: Location?) {
        if (granted) {
            selectedLocation?.let {
                serviceConnectionManager.vpnManager()?.connect(it)
            }
        } else {
            _uiState.update { value -> value.copy(vpnUiState = VpnUiState.Disconnected) }
        }
    }

    fun disconnect() {
        // without service there is no one to disconnect and to report the new state
        val vpnManager = serviceConnectionManager.vpnManager() ?: return

        // state updates are collected on another thread, so transition atomically and only
        // from a state in which session can be ended: for disconnecting written over a
        // newer state (e.g. disconnected) no further update may arrive to correct it
        while (true) {
            val current = _uiState.value
            if (current.vpnUiState.canEndSession(SystemClock.elapsedRealtime()).not()) {
                return
            }
            val newVpnUiState = current.vpnUiState.transitionToDisconnecting() ?: return
            if (_uiState.compareAndSet(current, current.copy(vpnUiState = newVpnUiState))) {
                break
            }
        }

        vpnManager.disconnect()
    }

    fun ackVpnNotification(vpnNotification: VPNNotification) {
        serviceConnectionManager.vpnInAppNotificationManager()?.ack(vpnNotification)
    }

    override fun onCleared() {
        super.onCleared()
        Log.d(tag, "HomeViewModel::onCleared")
    }
}
