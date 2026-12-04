package app.upvpn.upvpn.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.staggeredgrid.LazyVerticalStaggeredGrid
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridCells
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridItemSpan
import androidx.compose.foundation.lazy.staggeredgrid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.outlined.Dns
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.pulltorefresh.rememberPullToRefreshState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import app.upvpn.upvpn.model.DedicatedServer
import app.upvpn.upvpn.model.Location
import app.upvpn.upvpn.model.isActive
import app.upvpn.upvpn.model.isBilledByPlayStore
import app.upvpn.upvpn.model.toLocation
import app.upvpn.upvpn.ui.components.DedicatedServerCard
import app.upvpn.upvpn.ui.state.DedicatedServersContent
import app.upvpn.upvpn.ui.state.LocationUiState
import app.upvpn.upvpn.ui.state.dedicatedServersContent
import kotlinx.coroutines.delay

/** What the servers screen offers where the app has a store to buy servers in. */
data class DedicatedStoreActions(
    val browseAvailableServers: () -> Unit,
    val addData: (DedicatedServer) -> Unit,
    val manageSubscription: () -> Unit,
)

// a server being set up is ready within minutes
private const val SETTING_UP_REFRESH_MS = 10_000L

/**
 * The dedicated servers of the user, to select one as where to connect. [storeActions]
 * is null in an app without a store: servers are then only listed.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DedicatedServersScreen(
    uiState: LocationUiState,
    onRefresh: () -> Unit,
    isSelectedLocation: (Location) -> Boolean,
    onLocationSelected: (Location) -> Unit,
    storeActions: DedicatedStoreActions?,
) {
    val state = rememberPullToRefreshState()

    val lifecycleOwner = LocalLifecycleOwner.current
    val lifecycleState by lifecycleOwner.lifecycle.currentStateFlow.collectAsState()

    // as on the locations screen: the spinner of pull-to-refresh only for a pull
    var userInitiatedRefresh by remember { mutableStateOf(false) }

    val settingUp = uiState.dedicatedServers.any { it.status == "provisioning" }

    // reload servers whenever the screen shows, and while one is being set up
    LaunchedEffect(lifecycleState, settingUp) {
        if (lifecycleState == Lifecycle.State.RESUMED) {
            onRefresh()
            while (settingUp) {
                delay(SETTING_UP_REFRESH_MS)
                onRefresh()
            }
        }
    }

    LaunchedEffect(uiState.isLoadingDedicatedServers) {
        if (!uiState.isLoadingDedicatedServers) {
            userInitiatedRefresh = false
        }
    }

    PullToRefreshBox(
        state = state,
        isRefreshing = userInitiatedRefresh && uiState.isLoadingDedicatedServers,
        onRefresh = {
            userInitiatedRefresh = true
            onRefresh()
        }
    ) {
        Scaffold(
            topBar = {
                TopAppBar(
                    title = {
                        Text(
                            text = "Dedicated Servers",
                            style = MaterialTheme.typography.titleLarge
                        )
                    },
                    actions = {
                        storeActions?.let {
                            IconButton(onClick = it.browseAvailableServers) {
                                Icon(
                                    imageVector = Icons.Default.Add,
                                    contentDescription = "Browse available servers"
                                )
                            }
                        }
                    }
                )
            },
            modifier = Modifier.fillMaxSize()
        ) { innerPadding ->
            Box(modifier = Modifier.padding(innerPadding)) {
                when (uiState.dedicatedServersContent()) {
                    DedicatedServersContent.Loading -> CenteredOnScreen {
                        CircularProgressIndicator(modifier = Modifier.size(20.dp))
                    }

                    DedicatedServersContent.Error -> CenteredOnScreen {
                        Text(
                            text = "Couldn't load your servers",
                            style = MaterialTheme.typography.titleMedium
                        )
                        Button(onClick = onRefresh) {
                            Text("Try Again")
                        }
                    }

                    DedicatedServersContent.Empty -> CenteredOnScreen {
                        Icon(
                            imageVector = Icons.Outlined.Dns,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(48.dp)
                        )
                        Text(
                            text = "No dedicated servers",
                            style = MaterialTheme.typography.titleMedium
                        )
                        Text(
                            text = "A dedicated server is a VPN server only you use, with its own static IP address. Yours are listed here.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            textAlign = TextAlign.Center
                        )
                        storeActions?.let {
                            Button(onClick = it.browseAvailableServers) {
                                Text("Browse Available Servers")
                            }
                        }
                    }

                    DedicatedServersContent.Servers -> LazyVerticalStaggeredGrid(
                        verticalItemSpacing = 12.dp,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        // one card per row on a phone
                        columns = StaggeredGridCells.Adaptive(320.dp),
                        contentPadding = PaddingValues(start = 15.dp, end = 15.dp, bottom = 15.dp),
                        modifier = Modifier.fillMaxSize()
                    ) {
                        items(uiState.dedicatedServers, key = { it.code }) { server ->
                            val location = server.toLocation()
                            DedicatedServerCard(
                                server = server,
                                selected = isSelectedLocation(location),
                                onSelected = { onLocationSelected(location) },
                                onAddData = storeActions
                                    ?.takeIf { server.isActive() }
                                    ?.let { { it.addData(server) } },
                                onManageSubscription = storeActions
                                    ?.takeIf { server.isBilledByPlayStore() }
                                    ?.manageSubscription
                            )
                        }
                        item(span = StaggeredGridItemSpan.FullLine) {
                            Text(
                                text = "Select a server, then turn on the VPN from Home.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(horizontal = 4.dp, vertical = 4.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}

/** A few lines in the middle of the screen, which can still be pulled to refresh. */
@Composable
private fun CenteredOnScreen(content: @Composable () -> Unit) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 32.dp, vertical = 20.dp)
    ) {
        content()
    }
}
