package app.upvpn.upvpn.ui.components

import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.SheetValue
import androidx.compose.material3.rememberBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import app.upvpn.upvpn.ui.screens.PlanScreen
import app.upvpn.upvpn.ui.viewmodels.PlanState

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PlanBottomSheet(
    showPlanSheet: Boolean,
    dismissPlanSheet: () -> Unit,
    planState: PlanState,
    isRefreshing: Boolean,
    refresh: () -> Unit,
) {
    val sheetState = rememberBottomSheetState(
        initialValue = SheetValue.Hidden,
        enabledValues = setOf(SheetValue.Hidden, SheetValue.Expanded),
    )

    if (showPlanSheet) {
        ModalBottomSheet(
            modifier = Modifier.fillMaxHeight(),
            sheetState = sheetState,
            onDismissRequest = dismissPlanSheet
        ) {
            PlanScreen(planState, isRefreshing, refresh, dismissPlanSheet)
        }
    }
}
