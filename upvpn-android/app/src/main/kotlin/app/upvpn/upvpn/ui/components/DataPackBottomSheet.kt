package app.upvpn.upvpn.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.SheetValue
import androidx.compose.material3.rememberBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import app.upvpn.upvpn.model.DedicatedDataPack
import app.upvpn.upvpn.model.displayName
import app.upvpn.upvpn.model.prettyBytes
import app.upvpn.upvpn.ui.state.DataPackSheet
import app.upvpn.upvpn.ui.state.DataPacksState

/** Data to buy for a dedicated server in the store of the app; [sheet] null hides it. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DataPackBottomSheet(
    sheet: DataPackSheet?,
    isPurchasing: Boolean,
    onBuy: (DedicatedDataPack) -> Unit,
    onRetry: () -> Unit,
    dismiss: () -> Unit,
) {
    val sheetState = rememberBottomSheetState(
        initialValue = SheetValue.Hidden,
        enabledValues = setOf(SheetValue.Hidden, SheetValue.Expanded),
    )

    if (sheet != null) {
        ModalBottomSheet(sheetState = sheetState, onDismissRequest = dismiss) {
            Column(
                verticalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(start = 20.dp, end = 20.dp, bottom = 24.dp)
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(text = "Add Data", style = MaterialTheme.typography.titleLarge)
                    Text(
                        text = "For ${sheet.server.displayName()}. Added data carries over until it is used or the subscription ends.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }

                when (val packs = sheet.packs) {
                    DataPacksState.Loading -> Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 24.dp)
                    ) {
                        CircularProgressIndicator(modifier = Modifier.size(20.dp))
                    }

                    is DataPacksState.Error -> Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(text = packs.msg, style = MaterialTheme.typography.bodyMedium)
                        TextButton(onClick = onRetry) {
                            Text("Try Again")
                        }
                    }

                    is DataPacksState.Loaded -> if (packs.rows.isEmpty()) {
                        Text(
                            text = "No data can be added in the app right now.",
                            style = MaterialTheme.typography.bodyMedium,
                            modifier = Modifier.padding(vertical = 12.dp)
                        )
                    } else {
                        packs.rows.forEachIndexed { index, row ->
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    text = row.pack.bytes.prettyBytes(),
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.weight(1f)
                                )
                                row.price?.let {
                                    Text(text = it, style = MaterialTheme.typography.bodyMedium)
                                }
                                Button(
                                    onClick = { onBuy(row.pack) },
                                    enabled = row.price != null && isPurchasing.not()
                                ) {
                                    Text(if (row.price != null) "Buy" else "Not available")
                                }
                            }
                            if (index < packs.rows.lastIndex) {
                                HorizontalDivider(
                                    thickness = 0.5.dp,
                                    color = MaterialTheme.colorScheme.outlineVariant
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
