package app.upvpn.upvpn.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import app.upvpn.upvpn.model.CatalogOffering
import app.upvpn.upvpn.model.DedicatedCloud
import app.upvpn.upvpn.model.DedicatedServerLocation
import app.upvpn.upvpn.model.StoreAvailability
import app.upvpn.upvpn.model.allowanceText
import app.upvpn.upvpn.model.buttonText
import app.upvpn.upvpn.model.byCountry
import app.upvpn.upvpn.model.cityText
import app.upvpn.upvpn.model.detailText
import app.upvpn.upvpn.ui.components.CountryIcon
import app.upvpn.upvpn.ui.state.CatalogRow
import app.upvpn.upvpn.ui.state.CatalogState

@Preview(showSystemUi = true)
@Composable
fun PreviewAvailableServersScreen() {
    val offering = CatalogOffering(
        code = "ds-abc",
        displayName = "Standard",
        cloud = DedicatedCloud(name = "Hetzner"),
        location = DedicatedServerLocation(
            city = "Ashburn", stateCode = "VA", country = "United States", countryCode = "US"
        ),
        dataAllowanceBytes = 1_000_000_000_000,
        maxConnections = 5,
        productId = "dedicated.ds_abc.monthly"
    )
    AvailableServersScreen(
        catalog = CatalogState.Loaded(
            listOf(
                CatalogRow(offering, "$14.99", StoreAvailability.Available),
                CatalogRow(offering.copy(code = "b"), "$14.99", StoreAvailability.Subscribed),
                CatalogRow(offering.copy(code = "c"), null, StoreAvailability.NotAvailable),
            )
        ),
        isPurchasing = false,
        onLoad = {},
        onBuy = {},
        navigateUp = {})
}

/**
 * Dedicated servers for sale in the store of the app, by country. Buying one starts the
 * purchase of the store; the server then shows on the servers screen.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AvailableServersScreen(
    catalog: CatalogState,
    isPurchasing: Boolean,
    onLoad: () -> Unit,
    onBuy: (CatalogOffering) -> Unit,
    navigateUp: () -> Unit,
) {
    val state = rememberPullToRefreshState()

    val lifecycleOwner = LocalLifecycleOwner.current
    val lifecycleState by lifecycleOwner.lifecycle.currentStateFlow.collectAsState()

    // whenever the screen shows, which is also after the purchase of the store closes:
    // what was bought is then listed as subscribed
    LaunchedEffect(lifecycleState) {
        if (lifecycleState == Lifecycle.State.RESUMED) {
            onLoad()
        }
    }

    PullToRefreshBox(
        state = state,
        // loading shows in the content
        isRefreshing = false,
        onRefresh = onLoad
    ) {
        Scaffold(
            topBar = {
                TopAppBar(
                    title = {
                        Text(
                            text = "Available Servers",
                            style = MaterialTheme.typography.titleLarge
                        )
                    },
                    navigationIcon = {
                        IconButton(onClick = navigateUp) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                                contentDescription = "Go Back"
                            )
                        }
                    }
                )
            },
            modifier = Modifier.fillMaxSize()
        ) { innerPadding ->
            Box(modifier = Modifier.padding(innerPadding)) {
                when (catalog) {
                    CatalogState.Loading -> CatalogNotice {
                        CircularProgressIndicator(modifier = Modifier.size(20.dp))
                    }

                    is CatalogState.Error -> CatalogNotice {
                        Text(
                            text = "Couldn't load available servers",
                            style = MaterialTheme.typography.titleMedium
                        )
                        Text(
                            text = catalog.msg,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            textAlign = TextAlign.Center
                        )
                        Button(onClick = onLoad) {
                            Text("Try Again")
                        }
                    }

                    is CatalogState.Loaded -> if (catalog.rows.isEmpty()) {
                        CatalogNotice {
                            Text(
                                text = "No servers are available right now",
                                style = MaterialTheme.typography.titleMedium,
                                textAlign = TextAlign.Center
                            )
                        }
                    } else {
                        val countries = catalog.rows.byCountry { it.offering }
                        LazyColumn(
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                            contentPadding = PaddingValues(start = 15.dp, end = 15.dp, bottom = 15.dp),
                            modifier = Modifier.fillMaxSize()
                        ) {
                            items(countries, key = { it.country }) { country ->
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text(
                                        text = country.country.uppercase(),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        letterSpacing = 0.8.sp,
                                        modifier = Modifier.padding(start = 18.dp, end = 18.dp, top = 8.dp)
                                    )
                                    Card(modifier = Modifier.fillMaxWidth()) {
                                        country.rows.forEachIndexed { index, row ->
                                            CatalogRowComponent(row, isPurchasing, onBuy)
                                            if (index < country.rows.lastIndex) {
                                                HorizontalDivider(
                                                    thickness = 0.5.dp,
                                                    color = MaterialTheme.colorScheme.outlineVariant,
                                                    modifier = Modifier.padding(start = 16.dp)
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CatalogRowComponent(
    row: CatalogRow,
    isPurchasing: Boolean,
    onBuy: (CatalogOffering) -> Unit,
) {
    val offering = row.offering
    val detailStyle = MaterialTheme.typography.bodySmall
    val detailColor = MaterialTheme.colorScheme.onSurfaceVariant

    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 14.dp)
    ) {
        Column(
            verticalArrangement = Arrangement.spacedBy(4.dp),
            modifier = Modifier.weight(1f)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                CountryIcon(
                    countryCode = offering.location.countryCode,
                    modifier = Modifier.size(width = 22.dp, height = 16.dp)
                )
                Text(
                    text = offering.cityText(),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
            row.price?.let {
                Text(text = "$it / month", style = MaterialTheme.typography.bodyMedium)
            }
            Text(text = offering.allowanceText(), style = detailStyle, color = detailColor)
            Text(text = offering.detailText(), style = detailStyle, color = detailColor)
            if (row.subscribedElsewhere) {
                Text(
                    text = "Your Google account is already subscribed to this server. " +
                            "Manage it in your Google Play subscriptions.",
                    style = detailStyle,
                    color = detailColor
                )
            }
        }
        Button(
            onClick = { onBuy(offering) },
            enabled = row.availability == StoreAvailability.Available && isPurchasing.not()
        ) {
            Text(row.availability.buttonText())
        }
    }
}

@Composable
private fun CatalogNotice(content: @Composable () -> Unit) {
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
