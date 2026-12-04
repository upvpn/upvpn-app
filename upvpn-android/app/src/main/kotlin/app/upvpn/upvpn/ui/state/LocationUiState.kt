package app.upvpn.upvpn.ui.state

import app.upvpn.upvpn.model.DedicatedServer
import app.upvpn.upvpn.model.Location
import app.upvpn.upvpn.model.LocationTier

data class LocationUiState(
    val locations: List<Location> = listOf<Location>(),
    // empty for a user without dedicated servers
    val dedicatedServers: List<DedicatedServer> = listOf(),
    val isLoadingDedicatedServers: Boolean = false,
    // whether the API has answered about the servers of this user
    val dedicatedServersLoaded: Boolean = false,
    val dedicatedServersFetchError: String? = null,
    val search: String = "",
    // null shows every tier
    val tierFilter: LocationTier? = null,
    val selectedLocation: Location? = null,
    val isLoading: Boolean = true,
    val locationFetchError: String? = null,
)

enum class DedicatedServersContent { Loading, Error, Empty, Servers }

/**
 * What the servers screen shows. Servers received before stay through a refresh and a
 * failure to refresh; an error only when there is nothing else to show.
 */
fun LocationUiState.dedicatedServersContent(): DedicatedServersContent = when {
    dedicatedServers.isNotEmpty() -> DedicatedServersContent.Servers
    isLoadingDedicatedServers -> DedicatedServersContent.Loading
    dedicatedServersFetchError != null -> DedicatedServersContent.Error
    dedicatedServersLoaded -> DedicatedServersContent.Empty
    // not asked yet
    else -> DedicatedServersContent.Loading
}
