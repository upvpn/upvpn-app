package app.upvpn.upvpn.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Card
import androidx.compose.material3.DividerDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import app.upvpn.upvpn.model.EndpointIpVersion

@Preview(showSystemUi = true)
@Composable
fun PreviewVPNSettingsScreen() {
    VPNSettingsScreen(EndpointIpVersion.IPV4, {}, {})
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VPNSettingsScreen(
    endpointIpVersion: EndpointIpVersion,
    onEndpointIpVersionSelected: (EndpointIpVersion) -> Unit,
    navigateUp: () -> Unit,
    modifier: Modifier = Modifier
) {
    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(text = "VPN Settings", style = MaterialTheme.typography.titleLarge)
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
        Column(
            modifier = modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(innerPadding)
                .padding(horizontal = 15.dp)
                .padding(bottom = 20.dp)
        ) {
            Text(
                text = "SERVER CONNECTION",
                style = MaterialTheme.typography.labelMedium,
                modifier = Modifier.padding(15.dp, 4.dp)
            )

            Card(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.selectableGroup()) {
                    EndpointIpVersion.entries.forEachIndexed { index, option ->
                        if (index > 0) {
                            HorizontalDivider(color = DividerDefaults.color.copy(alpha = 0.45f))
                        }
                        Row(
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier
                                .fillMaxWidth()
                                .selectable(
                                    selected = option == endpointIpVersion,
                                    onClick = { onEndpointIpVersionSelected(option) },
                                    role = Role.RadioButton
                                )
                                .padding(horizontal = 15.dp)
                        ) {
                            Text(
                                text = option.displayName,
                                modifier = Modifier.padding(vertical = 10.dp)
                            )
                            // selection is of the row
                            RadioButton(selected = option == endpointIpVersion, onClick = null)
                        }
                    }
                }
            }

            Text(
                text = "How the app reaches the VPN server. IPv4 works on nearly every network. " +
                        "Choose IPv6 for a network where IPv4 is absent or poor. A server without " +
                        "IPv6 is reached over IPv4. Applies to the next connection.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(15.dp, 8.dp)
            )
        }
    }
}
