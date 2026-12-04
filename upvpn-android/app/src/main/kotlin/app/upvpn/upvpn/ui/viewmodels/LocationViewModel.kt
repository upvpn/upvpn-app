package app.upvpn.upvpn.ui.viewmodels

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import app.upvpn.upvpn.data.VPNRepository
import app.upvpn.upvpn.model.Location
import app.upvpn.upvpn.model.LocationTier
import app.upvpn.upvpn.model.canStaySelected
import app.upvpn.upvpn.model.defaultLocation
import app.upvpn.upvpn.model.isDedicated
import app.upvpn.upvpn.model.toLocation
import app.upvpn.upvpn.model.tier
import app.upvpn.upvpn.ui.state.LocationUiState
import com.github.michaelbull.result.fold
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.getAndUpdate
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch


class LocationViewModel(
    private val vpnRepository: VPNRepository,
    private val dispatcher: CoroutineDispatcher = Dispatchers.IO
) : ViewModel() {
    private val tag = "LocationViewModel"

    private val _uiState = MutableStateFlow(LocationUiState())
    val uiState: StateFlow<LocationUiState> = _uiState.asStateFlow()


    private val _recentLocations = MutableStateFlow(listOf<Location>())
    val recentLocations = _recentLocations.asStateFlow()

    // location of the VPN session in progress, if any, as known locally. It stays
    // selected even when the API no longer lists it (e.g. disabled on the backend)
    private val _sessionLocation = MutableStateFlow(null as Location?)

    private var dedicatedServersAfterSessionJob: Job? = null

    private suspend fun getRecentLocations() {
        val newRecentLocations = vpnRepository.getRecentLocations(5)
        _recentLocations.update { newRecentLocations }
    }

    private suspend fun getLocations() {
        _uiState.update { value -> value.copy(isLoading = true) }
        val locations = vpnRepository.getLocations()
        locations.fold(
            success = { newLocations ->
                val sessionLocation = _sessionLocation.value
                _uiState.update { value ->
                    value.copy(
                        isLoading = false,
                        locations = newLocations,
                        // a filter on a tier that no location has anymore would show nothing
                        tierFilter = value.tierFilter
                            ?.takeIf { tier -> newLocations.any { it.tier == tier } },
                        selectedLocation = value.selectedLocation
                            ?.let { sl ->
                                // a dedicated server is not among the locations
                                value.selectableDedicatedServer(sl)
                                // same location from newLocations, to update estimate and price
                                    ?: newLocations.firstOrNull { it.code == sl.code }
                                    // not listed anymore (disabled on the backend) but a session
                                    // to it is in progress: keep showing it from local information
                                    ?: sl.takeIf { sessionLocation?.code == sl.code }
                            }
                        // nothing selected (or selection no longer available): pick a default,
                        // none when there are no locations
                            ?: newLocations.defaultLocation()
                    )
                }

                // refresh recent locations from the API (estimate, price), in their order,
                // dropping those it no longer lists, as the database does
                _recentLocations.update { list ->
                    list.mapNotNull { recentLocation ->
                        newLocations.firstOrNull { it.code == recentLocation.code }
                    }
                }
            },
            failure = { error ->
                _uiState.update { value ->
                    value.copy(
                        isLoading = false,
                        locationFetchError = error
                    )
                }
            }
        )
    }

    /**
     * Locations as last received from the API, shown until the API responds: the list is not
     * empty on a fresh start, and a failure to refresh is not an empty list with an error.
     * The API response replaces them, selection and tier filter settled against it as usual.
     */
    private suspend fun getCachedLocations() {
        val cachedLocations = vpnRepository.getCachedLocations()
        if (cachedLocations.isEmpty()) {
            return
        }
        _uiState.update { value ->
            if (value.locations.isNotEmpty()) {
                // the API responded first
                value
            } else {
                value.copy(
                    locations = cachedLocations,
                    selectedLocation = value.selectedLocation ?: cachedLocations.defaultLocation()
                )
            }
        }
    }

    /** The selected dedicated server as the list has it now, null when it cannot stay selected. */
    private fun LocationUiState.selectableDedicatedServer(selected: Location): Location? =
        if (selected.isDedicated) {
            dedicatedServers.firstOrNull { it.code == selected.code && it.canStaySelected() }
                ?.toLocation()
        } else {
            null
        }

    /**
     * Dedicated servers of the user. On a failure the servers received before, if any,
     * remain, and locations are not affected.
     */
    private suspend fun getDedicatedServers() {
        _uiState.update { value -> value.copy(isLoadingDedicatedServers = true) }
        vpnRepository.getDedicatedServers().fold(
            success = { servers ->
                val sessionLocation = _sessionLocation.value
                _uiState.update { value ->
                    val newValue = value.copy(
                        dedicatedServers = servers,
                        isLoadingDedicatedServers = false,
                        dedicatedServersLoaded = true,
                        dedicatedServersFetchError = null
                    )
                    val selected = value.selectedLocation
                    if (selected == null || selected.isDedicated.not()) {
                        newValue
                    } else {
                        // a selected server which is gone, or cannot be connected to for
                        // long, makes way for the default location unless a session to
                        // it is in progress
                        newValue.copy(
                            selectedLocation = newValue.selectableDedicatedServer(selected)
                                ?: selected.takeIf { sessionLocation?.code == it.code }
                                ?: value.locations.defaultLocation()
                        )
                    }
                }
            },
            failure = { error ->
                Log.i(tag, "failed to get dedicated servers from API $error")
                _uiState.update { value ->
                    value.copy(
                        isLoadingDedicatedServers = false,
                        dedicatedServersFetchError = error
                    )
                }
            }
        )
    }

    init {
        viewModelScope.launch(dispatcher) {
            getCachedLocations()
            getRecentLocations()
            getLocations()
        }
    }

    fun onSearchValueChange(text: String) {
        _uiState.update { value -> value.copy(search = text) }
    }

    fun clearSearchQuery() {
        _uiState.update { value -> value.copy(search = "") }
    }

    fun onRefresh() {
        viewModelScope.launch(dispatcher) {
            getLocations()
        }
    }

    fun onDedicatedServersRefresh() {
        viewModelScope.launch(dispatcher) {
            getDedicatedServers()
        }
    }

    /**
     * Dedicated servers belong to the user: they are fetched once signed in, and those of
     * a user who signed out are not shown to the next one.
     */
    fun onSignedInChange(signedIn: Boolean) {
        if (signedIn) {
            viewModelScope.launch(dispatcher) {
                getDedicatedServers()
            }
        } else {
            val sessionLocation = _sessionLocation.value
            _uiState.update { value ->
                val selected = value.selectedLocation
                value.copy(
                    dedicatedServers = listOf(),
                    isLoadingDedicatedServers = false,
                    dedicatedServersLoaded = false,
                    dedicatedServersFetchError = null,
                    selectedLocation = if (selected != null && selected.isDedicated
                        && sessionLocation?.code != selected.code
                    ) {
                        value.locations.defaultLocation()
                    } else {
                        selected
                    }
                )
            }
        }
    }

    fun onTierFilterChange(tier: LocationTier?) {
        _uiState.update { value -> value.copy(tierFilter = tier) }
    }

    fun onLocationSelected(location: Location) {
        _uiState.update { value -> value.copy(selectedLocation = location) }
    }

    /**
     * Location of the VPN session in progress (null when there is none). It becomes the
     * selected location, and remains so even if the API stops listing it.
     */
    fun onVpnSessionLocation(location: Location?) {
        val previousLocation = _sessionLocation.getAndUpdate { location }
        if ((location ?: previousLocation)?.isDedicated == true
            && (location == null) != (previousLocation == null)
        ) {
            // a session on a dedicated server started or ended, which changes its
            // connections in use: a connection is freed a few seconds after the end
            dedicatedServersAfterSessionJob?.cancel()
            dedicatedServersAfterSessionJob = viewModelScope.launch(dispatcher) {
                getDedicatedServers()
                delay(5_000)
                getDedicatedServers()
            }
        }
        if (location != null) {
            onLocationSelected(location)
        } else {
            // session over: a selection the API no longer lists (kept for the session)
            // makes way for the default location, so that it cannot be connected to again
            _uiState.update { value ->
                val selected = value.selectedLocation
                val available = when {
                    selected == null -> true
                    selected.isDedicated -> value.selectableDedicatedServer(selected) != null
                    else -> value.locations.isEmpty()
                            || value.locations.any { it.code == selected.code }
                }
                if (available) {
                    value
                } else {
                    value.copy(selectedLocation = value.locations.defaultLocation())
                }
            }
        }
    }

    fun addRecentLocation(location: Location) {
        // recent locations are locations: the API and the database know no server among them
        if (location.isDedicated) {
            return
        }
        _recentLocations.update { list ->
            list.filter { it.code != location.code } + location
        }
        viewModelScope.launch {
            vpnRepository.addRecentLocation(location)
        }
    }

    override fun onCleared() {
        super.onCleared()
        Log.d(tag, "LocationViewModel::onCleared")
    }
}
