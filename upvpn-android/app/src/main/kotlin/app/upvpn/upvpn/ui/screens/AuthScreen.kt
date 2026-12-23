package app.upvpn.upvpn.ui.screens

import android.app.Activity
import android.util.Patterns
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextObfuscationMode
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Email
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedSecureTextField
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.SheetValue
import androidx.compose.material3.rememberBottomSheetState
import androidx.compose.material3.windowsizeclass.ExperimentalMaterial3WindowSizeClassApi
import androidx.compose.material3.windowsizeclass.WindowHeightSizeClass
import androidx.compose.material3.windowsizeclass.WindowSizeClass
import androidx.compose.material3.windowsizeclass.WindowWidthSizeClass
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.upvpn.upvpn.R
import app.upvpn.upvpn.ui.components.AuthFooter
import app.upvpn.upvpn.ui.components.EmailCodeField
import app.upvpn.upvpn.ui.state.AuthAction
import app.upvpn.upvpn.ui.state.AuthUiState
import app.upvpn.upvpn.ui.state.SignInState
import app.upvpn.upvpn.ui.theme.UpVPNTheme


@OptIn(ExperimentalMaterial3WindowSizeClassApi::class)
@Preview(showSystemUi = true)
@Composable
fun SignInScreenNotSignedIn() {
    UpVPNTheme {
        SignInScreen(
            WindowSizeClass.calculateFromSize(DpSize.Unspecified),
            authUIState = AuthUiState(signInState = SignInState.NotSignedIn),
            onEmailValueChange = {},
            onPasswordValueChange = {},
            togglePasswordVisibility = {},
            onSubmit = {},
            showSnackBar = {},
            setAuthAction = {},
            onSignUpCodeChange = {},
            onRequestSignUpCode = {},
            onGoogleSignInBottomSheet = {},
            onGoogleSignInButton = {},
        )
    }
}

@Composable
fun SignInScreen(
    windowSize: WindowSizeClass,
    authUIState: AuthUiState,
    onEmailValueChange: (String) -> Unit,
    onPasswordValueChange: (String) -> Unit,
    togglePasswordVisibility: () -> Unit,
    onSubmit: () -> Unit,
    showSnackBar: (String) -> Unit,
    setAuthAction: (AuthAction) -> Unit,
    onSignUpCodeChange: (String) -> Unit,
    onRequestSignUpCode: () -> Unit,
    onGoogleSignInBottomSheet: (Activity) -> Unit,
    onGoogleSignInButton: (Activity) -> Unit,
) {
    when (authUIState.signInState) {
        is SignInState.SignedIn -> Brand()
        is SignInState.CheckingLocal -> Brand()
        else -> {
            // Auto-trigger bottom sheet for returning users
            if (authUIState.isGoogleSignInAvailable) {
                val context = LocalContext.current
                LaunchedEffect(Unit) {
                    (context as? Activity)?.let { onGoogleSignInBottomSheet(it) }
                }
            }

            if (windowSize.widthSizeClass == WindowWidthSizeClass.Compact && windowSize.heightSizeClass == WindowHeightSizeClass.Compact) {
                Column(
                    verticalArrangement = Arrangement.Center,
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .padding(vertical = 20.dp)
                ) {
                    SignInCard(
                        authUIState = authUIState,
                        onEmailValueChange = onEmailValueChange,
                        onPasswordValueChange = onPasswordValueChange,
                        togglePasswordVisibility = togglePasswordVisibility,
                        onSubmit = onSubmit,
                        showSnackBar = showSnackBar,
                        setAuthAction = setAuthAction,
                        onSignUpCodeChange = onSignUpCodeChange,
                        onRequestSignUpCode = onRequestSignUpCode,
                        onGoogleSignInButton = onGoogleSignInButton,
                    )
                }
            } else {
                Column(
                    verticalArrangement = Arrangement.Center,
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .padding(vertical = 20.dp)
                ) {
                    SignInHeader()
                    SignInCard(
                        authUIState,
                        onEmailValueChange,
                        onPasswordValueChange,
                        togglePasswordVisibility,
                        onSubmit,
                        showSnackBar,
                        setAuthAction,
                        onSignUpCodeChange,
                        onRequestSignUpCode,
                        onGoogleSignInButton,
                    )
                }
            }
        }
    }
}

@Composable
fun SignInHeader() {
    val primary = MaterialTheme.colorScheme.primary
    val logoShape = RoundedCornerShape(24.dp)

    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier.fillMaxWidth()
    ) {
        // soft brand glow behind the logo, also keeps the black tile visible in dark mode
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier
                .size(136.dp)
                .background(
                    Brush.radialGradient(
                        0.5f to primary.copy(alpha = 0.25f),
                        1f to Color.Transparent
                    )
                )
        ) {
            Icon(
                painter = painterResource(R.drawable.upvpn),
                contentDescription = "UpVPN Logo",
                tint = Color.White,
                modifier = Modifier
                    .size(88.dp)
                    .shadow(elevation = 12.dp, shape = logoShape, spotColor = primary)
                    .background(color = Color.Black, shape = logoShape)
                    .border(width = 1.dp, color = Color.White.copy(alpha = 0.12f), shape = logoShape)
            )
        }
        Text(
            text = "UpVPN",
            style = MaterialTheme.typography.displaySmall,
            fontWeight = FontWeight.Bold,
            letterSpacing = (-1).sp
        )
        Spacer(modifier = Modifier.height(4.dp))
        Text(
            text = "A Modern Serverless VPN",
            style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}

private fun isValidEmail(email: String): Boolean {
    val pattern = Patterns.EMAIL_ADDRESS
    return pattern.matcher(email).matches()
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SignInCard(
    authUIState: AuthUiState,
    onEmailValueChange: (String) -> Unit,
    onPasswordValueChange: (String) -> Unit,
    togglePasswordVisibility: () -> Unit,
    onSubmit: () -> Unit,
    showSnackBar: (String) -> Unit,
    setAuthAction: (AuthAction) -> Unit,
    onSignUpCodeChange: (String) -> Unit,
    onRequestSignUpCode: () -> Unit,
    onGoogleSignInButton: (Activity) -> Unit,
) {

    // email form lives in a sheet behind "Continue with Email"; without Google sign-in
    // email is the only option, so the form is shown directly
    var showEmailSheet by rememberSaveable { mutableStateOf(false) }

    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier
            .widthIn(max = 480.dp)
            .padding(20.dp)
    ) {

        if (authUIState.isGoogleSignInAvailable) {
            val context = LocalContext.current
            AuthOptionButton(
                text = "Continue with Google",
                onClick = { (context as? Activity)?.let { onGoogleSignInButton(it) } },
                enabled = !authUIState.isGoogleSignInButtonSubmitting,
                loading = authUIState.isGoogleSignInButtonSubmitting,
            ) {
                Image(
                    painter = painterResource(id = R.drawable.ic_google_logo),
                    contentDescription = null,
                    modifier = Modifier.size(20.dp)
                )
            }

            Spacer(modifier = Modifier.height(12.dp))

            AuthOptionButton(
                text = "Continue with Email",
                onClick = { showEmailSheet = true },
                enabled = !authUIState.isGoogleSignInButtonSubmitting,
            ) {
                Icon(
                    imageVector = Icons.Outlined.Email,
                    contentDescription = null,
                    modifier = Modifier.size(20.dp)
                )
            }
        } else {
            EmailAuthForm(
                authUIState = authUIState,
                onEmailValueChange = onEmailValueChange,
                onPasswordValueChange = onPasswordValueChange,
                togglePasswordVisibility = togglePasswordVisibility,
                onSubmit = onSubmit,
                setAuthAction = setAuthAction,
                onSignUpCodeChange = onSignUpCodeChange,
                onRequestSignUpCode = onRequestSignUpCode,
            )
        }

        Spacer(modifier = Modifier.height(25.dp))

        AuthFooter()

    }

    if (showEmailSheet) {
        ModalBottomSheet(
            sheetState = rememberBottomSheetState(
                initialValue = SheetValue.Hidden,
                enabledValues = setOf(SheetValue.Hidden, SheetValue.Expanded),
            ),
            onDismissRequest = { showEmailSheet = false },
        ) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .imePadding()
                    .padding(start = 20.dp, end = 20.dp, bottom = 20.dp)
            ) {
                Text(
                    text = "Continue with Email",
                    style = MaterialTheme.typography.titleLarge,
                )

                Spacer(modifier = Modifier.height(20.dp))

                EmailAuthForm(
                    authUIState = authUIState,
                    onEmailValueChange = onEmailValueChange,
                    onPasswordValueChange = onPasswordValueChange,
                    togglePasswordVisibility = togglePasswordVisibility,
                    onSubmit = onSubmit,
                    setAuthAction = setAuthAction,
                    onSignUpCodeChange = onSignUpCodeChange,
                    onRequestSignUpCode = onRequestSignUpCode,
                )

                Spacer(modifier = Modifier.height(25.dp))

                AuthFooter()
            }
        }
    }
}

// one of the sign-in choices, neutral theme colors so all choices look alike
@Composable
private fun AuthOptionButton(
    text: String,
    onClick: () -> Unit,
    enabled: Boolean,
    loading: Boolean = false,
    icon: @Composable () -> Unit,
) {
    OutlinedButton(
        onClick = onClick,
        enabled = enabled,
        shape = RoundedCornerShape(5.dp),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        colors = ButtonDefaults.outlinedButtonColors(
            contentColor = MaterialTheme.colorScheme.onSurface,
        ),
        modifier = Modifier
            .fillMaxWidth()
            .height(50.dp)
    ) {
        if (loading) {
            CircularProgressIndicator(
                modifier = Modifier.size(20.dp)
            )
        } else {
            icon()
            Spacer(modifier = Modifier.width(12.dp))
            Text(
                text = text,
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = FontWeight.Medium
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun EmailAuthForm(
    authUIState: AuthUiState,
    onEmailValueChange: (String) -> Unit,
    onPasswordValueChange: (String) -> Unit,
    togglePasswordVisibility: () -> Unit,
    onSubmit: () -> Unit,
    setAuthAction: (AuthAction) -> Unit,
    onSignUpCodeChange: (String) -> Unit,
    onRequestSignUpCode: () -> Unit,
) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        SingleChoiceSegmentedButtonRow(modifier = Modifier.fillMaxWidth()) {
            SegmentedButton(
                onClick = { setAuthAction(AuthAction.SignUp) },
                selected = authUIState.authAction == AuthAction.SignUp,
                shape = SegmentedButtonDefaults.itemShape(index = 0, count = 2),
            ) {
                Text(
                    text = "Sign Up",
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.Medium
                )
            }

            SegmentedButton(
                onClick = { setAuthAction(AuthAction.SignIn) },
                selected = authUIState.authAction == AuthAction.SignIn,
                shape = SegmentedButtonDefaults.itemShape(index = 1, count = 2),
            ) {
                Text(
                    text = "Sign In",
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.Medium
                )
            }
        }

        Spacer(modifier = Modifier.height(5.dp))

        OutlinedTextField(
            enabled = authUIState.signInState != SignInState.Submitting,
            isError = false,
            singleLine = true,
            label = {
                Text(text = "Email")
            },
            keyboardOptions = KeyboardOptions(
                keyboardType = KeyboardType.Email,
                capitalization = KeyboardCapitalization.None,
                autoCorrectEnabled = false,
                imeAction = ImeAction.Next
            ),
            value = authUIState.email,
            onValueChange = onEmailValueChange,
            modifier = Modifier
                .fillMaxWidth()
        )

        Spacer(modifier = Modifier.height(5.dp))

        // The field owns the text; the view model follows it, and only takes it back when it
        // clears the password after a sign in.
        val passwordState = rememberTextFieldState(authUIState.password)
        val currentPassword by rememberUpdatedState(authUIState.password)
        val currentOnPasswordValueChange by rememberUpdatedState(onPasswordValueChange)

        LaunchedEffect(passwordState) {
            snapshotFlow { passwordState.text.toString() }.collect {
                // not when nothing changed: a change of password resets the sign in state
                if (it != currentPassword) {
                    currentOnPasswordValueChange(it)
                }
            }
        }

        LaunchedEffect(authUIState.password) {
            if (authUIState.password.isEmpty() && passwordState.text.isNotEmpty()) {
                passwordState.clearText()
            }
        }

        OutlinedSecureTextField(
            state = passwordState,
            enabled = authUIState.signInState != SignInState.Submitting,
            label = {
                Text(text = "Password")
            },
            keyboardOptions = KeyboardOptions(
                keyboardType = KeyboardType.Password,
                capitalization = KeyboardCapitalization.None,
                autoCorrectEnabled = false,
                imeAction = if (authUIState.authAction == AuthAction.SignUp) ImeAction.Next else ImeAction.Done
            ),
            onKeyboardAction = { performDefaultAction ->
                // Next moves on to the code field, Done submits
                if (authUIState.authAction == AuthAction.SignUp) {
                    performDefaultAction()
                } else {
                    onSubmit()
                }
            },
            textObfuscationMode = if (authUIState.passwordVisible) TextObfuscationMode.Visible else TextObfuscationMode.Hidden,
            trailingIcon = {
                val (icon, description) = when (authUIState.passwordVisible) {
                    true -> Icons.Filled.Visibility to "Password visible"
                    false -> Icons.Filled.VisibilityOff to "Password invisible"
                }
                IconButton(onClick = togglePasswordVisibility) {
                    Icon(icon, contentDescription = description)
                }
            },
            modifier = Modifier
                .fillMaxWidth()
        )


        if (authUIState.authAction == AuthAction.SignUp) {

            Spacer(modifier = Modifier.height(5.dp))
            EmailCodeField(authUIState, onSignUpCodeChange, onRequestSignUpCode)

        }


        Spacer(modifier = Modifier.height(15.dp))

        Button(
            onClick = onSubmit,
            enabled = (
                    (authUIState.signInState != SignInState.Submitting) &&
                            authUIState.email.isNotEmpty() &&
                            authUIState.password.isNotEmpty() &&
                            isValidEmail(authUIState.email) &&
                            !authUIState.isSigningUp &&
                            (authUIState.authAction == AuthAction.SignIn || (
                                    authUIState.authAction == AuthAction.SignUp && authUIState.signUpCode.isNotEmpty()
                                    ))
                    ),
            shape = RoundedCornerShape(5.dp),
            modifier = Modifier
                .fillMaxWidth()
                .height(50.dp)
        ) {
            if (authUIState.signInState == SignInState.Submitting || authUIState.isSigningUp) {
                CircularProgressIndicator(
                    modifier = Modifier
                        .size(20.dp)
                        .align(Alignment.CenterVertically)
                )
            } else {
                Text(
                    text = if (authUIState.authAction == AuthAction.SignUp) "SIGN UP" else "SIGN IN",
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.SemiBold,
                    letterSpacing = 1.2.sp
                )
            }
        }
    }
}

@Composable
fun Brand(
) {
    Box(
        modifier = Modifier.fillMaxSize(),
        contentAlignment = Alignment.Center
    ) {
        SignInHeader()
    }
}
