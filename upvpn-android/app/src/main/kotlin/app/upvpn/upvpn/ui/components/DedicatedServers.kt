package app.upvpn.upvpn.ui.components

import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Dns
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.RadioButtonUnchecked
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.Card
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import app.upvpn.upvpn.model.DedicatedDataLevel
import app.upvpn.upvpn.model.DedicatedServer
import app.upvpn.upvpn.model.DedicatedServerConnections
import app.upvpn.upvpn.model.DedicatedServerData
import app.upvpn.upvpn.model.DedicatedServerLocation
import app.upvpn.upvpn.model.DedicatedServerPeriod
import app.upvpn.upvpn.model.DedicatedServerProblemKind
import app.upvpn.upvpn.model.LOCATION_WARM_COLOR
import app.upvpn.upvpn.model.connectionsText
import app.upvpn.upvpn.model.dataLevel
import app.upvpn.upvpn.model.dataText
import app.upvpn.upvpn.model.dataUsedFraction
import app.upvpn.upvpn.model.displayName
import app.upvpn.upvpn.model.isConnectable
import app.upvpn.upvpn.model.locationText
import app.upvpn.upvpn.model.periodText
import app.upvpn.upvpn.model.problem

// amber: what passes on its own, and data running low
val DEDICATED_WAITING_COLOR = Color(217, 119, 6, 255)

@Preview
@Composable
fun PreviewDedicatedServerCard() {
    val server = DedicatedServer(
        code = "dedi_k3x9a2m7qp",
        name = "Office exit",
        status = "active",
        location = DedicatedServerLocation(
            city = "Ashburn",
            stateCode = "VA",
            country = "United States",
            countryCode = "US"
        ),
        ipv4 = "203.0.113.7",
        connections = DedicatedServerConnections(used = 1, max = 5),
        data = DedicatedServerData(usedBytes = 412_000_000_000, limitBytes = 1_000_000_000_000),
        period = DedicatedServerPeriod(endsAt = "2026-12-14T10:00:00Z"),
    )
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        DedicatedServerCard(
            server = server,
            selected = true,
            onSelected = {},
            onAddData = {},
            onManageSubscription = {})
        DedicatedServerCard(
            server = server.copy(status = "provisioning", ipv4 = null),
            selected = false,
            onSelected = {},
            onAddData = null,
            onManageSubscription = null
        )
    }
}

/**
 * A dedicated server of the user: tap to select it as where to connect, which one that
 * cannot be connected to now refuses, saying why. [onAddData] and [onManageSubscription]
 * are null where the server (or the app) has no such action.
 */
@Composable
fun DedicatedServerCard(
    server: DedicatedServer,
    selected: Boolean,
    onSelected: () -> Unit,
    onAddData: (() -> Unit)?,
    onManageSubscription: (() -> Unit)?,
    modifier: Modifier = Modifier
) {
    val labelStyle = MaterialTheme.typography.labelSmall
    val labelColor = MaterialTheme.colorScheme.onSurfaceVariant
    val problem = server.problem()

    Card(modifier = modifier.fillMaxWidth()) {
        Column(
            verticalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier
                .fillMaxWidth()
                .clickable(
                    enabled = server.isConnectable(),
                    onClick = onSelected,
                    interactionSource = remember { MutableInteractionSource() },
                    indication = ripple(color = MaterialTheme.colorScheme.primary)
                )
                .padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 14.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(
                    text = server.displayName(),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f)
                )
                if (selected) {
                    Icon(
                        imageVector = Icons.Rounded.CheckCircle,
                        contentDescription = "selected",
                        tint = LOCATION_WARM_COLOR,
                        modifier = Modifier.size(22.dp)
                    )
                } else {
                    Icon(
                        imageVector = Icons.Rounded.RadioButtonUnchecked,
                        contentDescription = "not selected",
                        tint = MaterialTheme.colorScheme.outline,
                        modifier = Modifier.size(22.dp)
                    )
                }
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                CountryIcon(
                    countryCode = server.location.countryCode,
                    modifier = Modifier.size(width = 22.dp, height = 16.dp)
                )
                Text(
                    text = server.locationText(),
                    style = MaterialTheme.typography.bodyMedium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }

            problem?.let {
                val waiting = it.kind == DedicatedServerProblemKind.Waiting
                val color =
                    if (waiting) DEDICATED_WAITING_COLOR else MaterialTheme.colorScheme.error
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Icon(
                        imageVector = if (waiting) Icons.Rounded.Schedule else Icons.Rounded.Warning,
                        contentDescription = null,
                        tint = color,
                        modifier = Modifier.size(16.dp)
                    )
                    Text(
                        text = it.text,
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.Medium,
                        color = color
                    )
                }
            }

            HorizontalDivider(thickness = 0.5.dp, color = MaterialTheme.colorScheme.outlineVariant)

            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Column(
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Text(text = "IP address", style = labelStyle, color = labelColor)
                    Text(
                        text = server.ipv4 ?: "Not assigned yet",
                        style = MaterialTheme.typography.bodyMedium,
                        fontFamily = if (server.ipv4 != null) FontFamily.Monospace else null,
                        color = if (server.ipv4 != null) Color.Unspecified else labelColor,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Column(
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                    horizontalAlignment = Alignment.End
                ) {
                    Text(text = "Connections", style = labelStyle, color = labelColor)
                    Text(
                        text = server.connectionsText(),
                        style = MaterialTheme.typography.bodyMedium,
                        maxLines = 1
                    )
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                val dataColor = when (server.dataLevel()) {
                    DedicatedDataLevel.Normal -> MaterialTheme.colorScheme.primary
                    DedicatedDataLevel.Low -> DEDICATED_WAITING_COLOR
                    DedicatedDataLevel.Out -> MaterialTheme.colorScheme.error
                }
                LinearProgressIndicator(
                    progress = { server.dataUsedFraction() },
                    color = dataColor,
                    drawStopIndicator = {},
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(6.dp)
                        .clip(RoundedCornerShape(3.dp))
                )
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(
                        text = server.dataText(),
                        style = MaterialTheme.typography.bodySmall,
                        maxLines = 1,
                        modifier = Modifier.weight(1f)
                    )
                    server.periodText()?.let {
                        Text(
                            text = it,
                            style = MaterialTheme.typography.bodySmall,
                            color = labelColor,
                            maxLines = 1
                        )
                    }
                }
            }
        }

        if (onAddData != null || onManageSubscription != null) {
            HorizontalDivider(thickness = 0.5.dp, color = MaterialTheme.colorScheme.outlineVariant)
            Row(
                horizontalArrangement = Arrangement.End,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 8.dp)
            ) {
                onManageSubscription?.let {
                    TextButton(onClick = it) { Text("Manage Subscription") }
                }
                onAddData?.let {
                    TextButton(onClick = it) { Text("Add Data") }
                }
            }
        }
    }
}

/**
 * Says on the home card that the selected location is a dedicated server, and which. It
 * is as wide as its text up to the width it is given, the name giving way first.
 */
@Composable
fun DedicatedServerChip(name: String, modifier: Modifier = Modifier) {
    Surface(
        shape = RoundedCornerShape(50),
        // stands out from the card it is on
        color = MaterialTheme.colorScheme.surface,
        contentColor = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = modifier
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp)
        ) {
            Icon(
                imageVector = Icons.Filled.Dns,
                contentDescription = null,
                modifier = Modifier.size(14.dp)
            )
            Text(
                text = "Dedicated server",
                style = MaterialTheme.typography.labelMedium,
                maxLines = 1,
                softWrap = false
            )
            Text(
                text = name,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f, fill = false)
            )
        }
    }
}
