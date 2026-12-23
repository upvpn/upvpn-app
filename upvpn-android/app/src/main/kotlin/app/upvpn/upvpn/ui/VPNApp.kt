package app.upvpn.upvpn.ui

import android.app.Activity
import android.util.Log
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.windowsizeclass.WindowSizeClass
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import android.net.Uri
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.navArgument
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.window.layout.DisplayFeature
import app.upvpn.upvpn.BuildConfig
import app.upvpn.upvpn.model.Location
import app.upvpn.upvpn.ui.components.DataPackBottomSheet
import app.upvpn.upvpn.ui.components.LocationsPopup
import app.upvpn.upvpn.ui.components.PlanBottomSheet
import app.upvpn.upvpn.ui.components.VPNLayout
import app.upvpn.upvpn.ui.screens.AvailableServersScreen
import app.upvpn.upvpn.ui.screens.DedicatedServersScreen
import app.upvpn.upvpn.ui.screens.DedicatedStoreActions
import app.upvpn.upvpn.ui.screens.HelpScreen
import app.upvpn.upvpn.ui.screens.HomeScreen
import app.upvpn.upvpn.ui.screens.LocationScreen
import app.upvpn.upvpn.ui.screens.PlanScreen
import app.upvpn.upvpn.ui.screens.SettingsScreen
import app.upvpn.upvpn.ui.screens.SignInScreen
import app.upvpn.upvpn.ui.screens.VPNSettingsScreen
import app.upvpn.upvpn.ui.screens.WebViewScreen
import app.upvpn.upvpn.ui.state.DedicatedStoreEvent
import app.upvpn.upvpn.ui.state.SignInState
import app.upvpn.upvpn.ui.state.VpnUiState
import app.upvpn.upvpn.ui.state.getLocation
import app.upvpn.upvpn.ui.state.isVpnSessionActivityInProgress
import app.upvpn.upvpn.ui.viewmodels.AuthViewModel
import app.upvpn.upvpn.ui.viewmodels.BillingViewModel
import app.upvpn.upvpn.ui.viewmodels.HomeViewModel
import app.upvpn.upvpn.ui.viewmodels.LocationViewModel
import app.upvpn.upvpn.ui.viewmodels.PlanViewModel
import app.upvpn.upvpn.ui.viewmodels.SettingsViewModel
import app.upvpn.upvpn.util.getActivityOrNull

enum class VPNScreen() {
    Login,
    Home,
    // dedicated servers of the user
    Servers,
    // dedicated servers for sale in the store of the app
    AvailableServers,
    Location,
    Settings,
    // settings of the VPN, reached from Settings (the account)
    VPNSettings,
    Help,
    Plan,
    // a web page (pricing calculator, FAQ, ...) shown inside the app
    WebPage,
}

private const val WEB_PAGE_URL = "url"
private const val WEB_PAGE_TITLE = "title"

/** Route to [VPNScreen.WebPage] showing [url] under [title]. */
private fun webPageRoute(url: String, title: String): String =
    "${VPNScreen.WebPage.name}?$WEB_PAGE_URL=${Uri.encode(url)}&$WEB_PAGE_TITLE=${Uri.encode(title)}"

@Composable
fun VPNApp(
    windowSize: WindowSizeClass,
    displayFeatures: List<DisplayFeature>,
    showSnackBar: (String) -> Unit,
    navController: NavHostController = rememberNavController(),
    modifier: Modifier = Modifier
) {
    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentVPNScreen = VPNScreen.valueOf(
        // a route may carry arguments after '?'
        backStackEntry?.destination?.route?.substringBefore('?') ?: VPNScreen.Login.name
    )

    val authViewModel: AuthViewModel = viewModel(factory = VPNAppViewModelProvider.Factory)
    val uiState = authViewModel.uiState.collectAsStateWithLifecycle()
    val signOutUiState = authViewModel.signOutUiState.collectAsStateWithLifecycle()

    var showPlanSheet by remember { mutableStateOf(false) }

    val (startDestination, userEmail) = when (uiState.value.signInState) {
        is SignInState.SignedIn -> {
            VPNScreen.Home.name to (uiState.value.signInState as SignInState.SignedIn).email
        }

        else -> {
            VPNScreen.Login.name to ""
        }
    }

    val context = LocalContext.current

    val homeVM: HomeViewModel = viewModel(factory = VPNAppViewModelProvider.Factory)
    val homeUiState = homeVM.uiState.collectAsStateWithLifecycle()
    val wgConfig = homeVM.wgConfig.collectAsStateWithLifecycle()

    val planVM: PlanViewModel = viewModel(factory = VPNAppViewModelProvider.Factory)
    val planState = planVM.planState.collectAsStateWithLifecycle()
    val planIsRefreshing = planVM.isRefreshing.collectAsStateWithLifecycle()

    val locationVM: LocationViewModel = viewModel(factory = VPNAppViewModelProvider.Factory)
    val locationUiState = locationVM.uiState.collectAsStateWithLifecycle()

    val recentLocations = locationVM.recentLocations.collectAsStateWithLifecycle()

    val onLocationSelected: (location: Location) -> Unit = {
        if (homeUiState.value.vpnUiState.isVpnSessionActivityInProgress()) {
            showSnackBar("A VPN session is active. End it to select a location.")
        } else {
            locationVM.onLocationSelected(it)
        }
    }

    val isSelectedLocation: (location: Location) -> Boolean = {
        locationUiState.value.selectedLocation?.code == it.code
    }

    // Dedicated servers are sold through Google Play, which the Amazon build is without:
    // there the servers of the user are listed with nothing to buy.
    val hasDedicatedStore = BuildConfig.IS_AMAZON.not()
    val billingVM: BillingViewModel = viewModel(factory = VPNAppViewModelProvider.Factory)
    val dedicatedStoreState = billingVM.dedicatedStoreState.collectAsStateWithLifecycle()
    val uriHandler = LocalUriHandler.current

    // dedicated servers are of the signed in user
    LaunchedEffect(key1 = userEmail) {
        locationVM.onSignedInChange(userEmail.isNotEmpty())
        if (userEmail.isEmpty()) {
            billingVM.clearDedicatedStore()
        } else if (hasDedicatedStore) {
            // once connected, a dedicated purchase the backend missed is posted to it
            billingVM.initializeBillingClient(context)
        }
    }

    // a dedicated purchase reached the backend: the server (or the data) is there now
    LaunchedEffect(key1 = dedicatedStoreState.value.event) {
        val event = dedicatedStoreState.value.event ?: return@LaunchedEffect
        billingVM.ackDedicatedStoreEvent()
        locationVM.onDedicatedServersRefresh()
        if (event == DedicatedStoreEvent.PurchaseCompleted) {
            if (currentVPNScreen == VPNScreen.AvailableServers) {
                navController.popBackStack(VPNScreen.Servers.name, inclusive = false)
            }
            showSnackBar("Purchase complete")
        }
    }

    dedicatedStoreState.value.message?.let { message ->
        AlertDialog(
            onDismissRequest = { billingVM.clearDedicatedStoreMessage() },
            title = { Text("Purchase") },
            text = { Text(message) },
            confirmButton = {
                TextButton(onClick = { billingVM.clearDedicatedStoreMessage() }) {
                    Text("OK")
                }
            }
        )
    }

    DataPackBottomSheet(
        sheet = dedicatedStoreState.value.dataPackSheet,
        isPurchasing = dedicatedStoreState.value.isPurchasing,
        onBuy = { pack ->
            dedicatedStoreState.value.dataPackSheet?.let {
                billingVM.buyDataPack(context.getActivityOrNull(), it.server, pack)
            }
        },
        onRetry = {
            dedicatedStoreState.value.dataPackSheet?.let { billingVM.openDataPacks(it.server) }
        },
        dismiss = billingVM::closeDataPacks
    )

    // handle in-app notifications
    val vpnNotifications = homeVM.vpnNotificationState.collectAsStateWithLifecycle()

    // check for unauthenticated
    LaunchedEffect(key1 = vpnNotifications.value) {
        var unauthorized = false;
        for (notification in vpnNotifications.value) {
            if (notification.msg == "unauthorized") {
                unauthorized = true;
            }
        }
        if (unauthorized) {
            (authViewModel::onSignOutClick)()
        }
    }

    // show alert dialog for errors
    vpnNotifications.value.forEach { notification ->
        val dismissNotification = {
            homeVM.ackVpnNotification(notification)
            if (notification.msg.lowercase().contains("insufficient balance")) {
                showPlanSheet = true
            }
        }

        AlertDialog(
            onDismissRequest = dismissNotification,
            title = { Text("Oh No") },
            text = { Text(notification.msg) },
            confirmButton = {
                TextButton(onClick = dismissNotification) {
                    Text("OK")
                }
            }
        )
    }

    // trigger in-app review when eligible
    val shouldRequestReview = homeVM.shouldRequestReview.collectAsStateWithLifecycle()
    LaunchedEffect(shouldRequestReview.value) {
        if (shouldRequestReview.value) {
            homeVM.ackReviewRequest()
            (context as? Activity)?.let { activity ->
                homeVM.launchReviewFlow(activity)
            }
        }
    }

    // always update location from the vpn state if present, and let location view model
    // know about the session so that its location is kept even if API stops listing it
    LaunchedEffect(key1 = homeUiState.value.vpnUiState.getLocation()) {
        locationVM.onVpnSessionLocation(homeUiState.value.vpnUiState.getLocation())
    }

    if (BuildConfig.DEBUG) {
        Log.d("VPNApp", "CURRENT SCREEN: $currentVPNScreen")
    }

    // error dialogs
    uiState.value.signInError?.let { errorMessage ->
        AlertDialog(
            onDismissRequest = { authViewModel.clearSignInError() },
            title = { Text("Sign In") },
            text = { Text(errorMessage) },
            confirmButton = {
                TextButton(onClick = { authViewModel.clearSignInError() }) {
                    Text("OK")
                }
            }
        )
    }

    uiState.value.googleSignInError?.let { errorMessage ->
        AlertDialog(
            onDismissRequest = { authViewModel.clearGoogleSignInError() },
            title = { Text("Sign In") },
            text = { Text(errorMessage) },
            confirmButton = {
                TextButton(onClick = { authViewModel.clearGoogleSignInError() }) {
                    Text("OK")
                }
            }
        )
    }

    uiState.value.signUpError?.let { errorMessage ->
        AlertDialog(
            onDismissRequest = { authViewModel.clearSignUpError() },
            title = { Text("Sign Up") },
            text = { Text(errorMessage) },
            confirmButton = {
                TextButton(onClick = { authViewModel.clearSignUpError() }) {
                    Text("OK")
                }
            }
        )
    }

    signOutUiState.value.signOutError?.let { errorMessage ->
        AlertDialog(
            onDismissRequest = { authViewModel.clearSignOutError() },
            title = { Text("Sign Out") },
            text = { Text(errorMessage) },
            confirmButton = {
                TextButton(onClick = { authViewModel.clearSignOutError() }) {
                    Text("OK")
                }
            }
        )
    }

    var showPopup by remember { mutableStateOf(false) }
    val onLocationSelectorClick = {
        showPopup = !showPopup
    }

    LocationsPopup(
        locationUiState = locationUiState.value,
        isSelectedLocation = isSelectedLocation,
        onLocationSelected = onLocationSelected,
        showPopup = showPopup,
        dismissPopup = { showPopup = false },
        onRefresh = locationVM::onRefresh
    )

    PlanBottomSheet(
        showPlanSheet = showPlanSheet,
        dismissPlanSheet = { showPlanSheet = false },
        planState = planState.value,
        isRefreshing = planIsRefreshing.value,
        refresh = { planVM.fetchPlan() })

    // The items of the navigation bar are siblings, not a history: a tap on one leaves only
    // the start destination under it, so that back goes home and then out of the app.
    val navigateToTab: (VPNScreen) -> Unit = { screen ->
        val startRoute = navController.graph.findStartDestination().route
        // from a screen opened inside a tab, a tap on that tab goes back to its first screen
        val poppedToTab = screen.name != startRoute &&
                navController.popBackStack(screen.name, inclusive = false)
        if (!poppedToTab) {
            navController.navigate(screen.name) {
                popUpTo(navController.graph.findStartDestination().id) { saveState = true }
                launchSingleTop = true
                restoreState = true
            }
        }
    }

    NavHost(navController = navController, startDestination = startDestination) {
        composable(route = VPNScreen.Login.name) {
            Box(
                modifier = modifier
                    .fillMaxSize()
                    .statusBarsPadding()
                    .imePadding()
            ) {
                SignInScreen(
                    windowSize,
                    uiState.value,
                    authViewModel::onEmailChange,
                    authViewModel::onPasswordChange,
                    authViewModel::togglePasswordVisibility,
                    authViewModel::onSubmit,
                    showSnackBar,
                    authViewModel::setAuthAction,
                    authViewModel::onSignUpCodeChange,
                    authViewModel::onRequestSignUpCode,
                    authViewModel::onGoogleSignInBottomSheet,
                    authViewModel::onGoogleSignInButton,
                )
            }
        }
        composable(route = VPNScreen.Home.name) {
            // eagerly load current plan when home is shown and vpn is idle
            LaunchedEffect(homeUiState.value.vpnUiState is VpnUiState.Disconnected) {
                if (homeUiState.value.vpnUiState is VpnUiState.Disconnected) {
                    planVM.fetchPlan()
                }
            }
            VPNLayout(
                windowSize = windowSize,
                currentVPNScreen = currentVPNScreen,
                onNavItemPressed = navigateToTab,
                modifier = modifier,
            ) {
                HomeScreen(
                    windowSize,
                    displayFeatures,
                    locationUiState.value.selectedLocation,
                    locationUiState.value,
                    homeUiState.value,
                    recentLocations.value,
                    connectPreVpnPermission = { selectedLocation ->
                        selectedLocation?.let { locationVM.addRecentLocation(it) }
                        homeVM.connectPreVpnPermission(selectedLocation)
                    },
                    homeVM::connectPostVpnPermission,
                    homeVM::disconnect,
                    onLocationSelectorClick = onLocationSelectorClick,
                    reloadLocations = locationVM::onRefresh,
                    isSelectedLocation = isSelectedLocation,
                    onLocationSelected = onLocationSelected,
                    wgConfigKV = wgConfig.value,
                )
            }
        }
        composable(route = VPNScreen.Servers.name) {
            VPNLayout(
                windowSize = windowSize,
                currentVPNScreen = currentVPNScreen,
                onNavItemPressed = navigateToTab,
                modifier = modifier,
            ) {
                DedicatedServersScreen(
                    uiState = locationUiState.value,
                    onRefresh = {
                        locationVM.onDedicatedServersRefresh()
                        if (hasDedicatedStore) {
                            billingVM.syncDedicatedPurchases()
                        }
                    },
                    isSelectedLocation = isSelectedLocation,
                    onLocationSelected = onLocationSelected,
                    storeActions = if (hasDedicatedStore) {
                        DedicatedStoreActions(
                            browseAvailableServers = {
                                navController.navigate(VPNScreen.AvailableServers.name)
                            },
                            addData = billingVM::openDataPacks,
                            manageSubscription = {
                                uriHandler.openUri(
                                    "https://play.google.com/store/account/subscriptions" +
                                            "?package=${BuildConfig.APPLICATION_ID}"
                                )
                            },
                        )
                    } else {
                        null
                    }
                )
            }
        }

        composable(route = VPNScreen.AvailableServers.name) {
            VPNLayout(
                windowSize = windowSize,
                currentVPNScreen = currentVPNScreen,
                onNavItemPressed = navigateToTab,
                modifier = modifier,
            ) {
                AvailableServersScreen(
                    catalog = dedicatedStoreState.value.catalog,
                    isPurchasing = dedicatedStoreState.value.isPurchasing,
                    onLoad = billingVM::loadDedicatedCatalog,
                    onBuy = { offering ->
                        billingVM.buyDedicatedServer(context.getActivityOrNull(), offering)
                    },
                    navigateUp = { navController.navigateUp() },
                )
            }
        }

        composable(route = VPNScreen.Location.name) {
            VPNLayout(
                windowSize = windowSize,
                currentVPNScreen = currentVPNScreen,
                onNavItemPressed = navigateToTab,
                modifier = modifier,
            ) {
                LocationScreen(
                    uiState = locationUiState.value,
                    onSearchValueChange = locationVM::onSearchValueChange,
                    onTierFilterChange = locationVM::onTierFilterChange,
                    onRefresh = locationVM::onRefresh,
                    clearSearchQuery = locationVM::clearSearchQuery,
                    isSelectedLocation = isSelectedLocation,
                    onLocationSelected = onLocationSelected
                )
            }
        }

        composable(route = VPNScreen.Settings.name) {
            VPNLayout(
                windowSize = windowSize,
                currentVPNScreen = currentVPNScreen,
                onNavItemPressed = navigateToTab,
                modifier = modifier,
            ) {
                SettingsScreen(
                    isVpnSessionActivityInProgress = homeUiState.value.vpnUiState.isVpnSessionActivityInProgress(),
                    userEmail,
                    signOutUiState.value.signOutState,
                    authViewModel::onSignOutClick,
                    navigateTo = { screen -> navController.navigate(screen.name) },
                )
            }
        }

        composable(route = VPNScreen.VPNSettings.name) {
            val settingsVM: SettingsViewModel = viewModel(factory = VPNAppViewModelProvider.Factory)
            val endpointIpVersion = settingsVM.endpointIpVersion.collectAsStateWithLifecycle()

            VPNLayout(
                windowSize = windowSize,
                currentVPNScreen = currentVPNScreen,
                onNavItemPressed = navigateToTab,
                modifier = modifier,
            ) {
                VPNSettingsScreen(
                    endpointIpVersion = endpointIpVersion.value,
                    onEndpointIpVersionSelected = settingsVM::setEndpointIpVersion,
                    navigateUp = { navController.navigateUp() },
                )
            }
        }

        composable(route = VPNScreen.Help.name) {
            VPNLayout(
                windowSize = windowSize,
                currentVPNScreen = currentVPNScreen,
                onNavItemPressed = navigateToTab,
                modifier = modifier,
            ) {

                HelpScreen(
                    navigateUp = { navController.navigateUp() },
                    openWebPage = { url, title -> navController.navigate(webPageRoute(url, title)) },
                )

            }
        }

        composable(
            route = "${VPNScreen.WebPage.name}?$WEB_PAGE_URL={$WEB_PAGE_URL}&$WEB_PAGE_TITLE={$WEB_PAGE_TITLE}",
            arguments = listOf(
                navArgument(WEB_PAGE_URL) { type = NavType.StringType },
                navArgument(WEB_PAGE_TITLE) { type = NavType.StringType; defaultValue = "" },
            )
        ) { entry ->
            VPNLayout(
                windowSize = windowSize,
                currentVPNScreen = currentVPNScreen,
                onNavItemPressed = navigateToTab,
                modifier = modifier,
            ) {
                WebViewScreen(
                    url = entry.arguments?.getString(WEB_PAGE_URL) ?: BuildConfig.UPVPN_BASE_URL,
                    title = entry.arguments?.getString(WEB_PAGE_TITLE) ?: "",
                    navigateUp = { navController.navigateUp() },
                )
            }
        }

        composable(route = VPNScreen.Plan.name) {
            VPNLayout(
                windowSize = windowSize,
                currentVPNScreen = currentVPNScreen,
                onNavItemPressed = navigateToTab,
                modifier = modifier,
            ) {

                PlanScreen(
                    planState = planState.value,
                    isRefreshing = planIsRefreshing.value,
                    refresh = { planVM.fetchPlan() },
                    navigateUp = { navController.navigateUp() })
            }
        }


    }
}
