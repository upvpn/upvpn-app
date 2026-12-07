//
//  LoginView.swift
//  UpVPN
//
//  Created by Himanshu on 7/26/24.
//

import SwiftUI
import AuthenticationServices
#if !os(tvOS)
import GoogleSignIn

struct ContinueWithGoogleButton: View {
    var action: () -> Void
    var height: CGFloat = 44

    // Google Blue #4285F4
    private static let googleBlue = Color(red: 0x42/255.0, green: 0x85/255.0, blue: 0xF4/255.0)

    private var logoSize: CGFloat {
        #if os(macOS)
        return 12
        #else
        return 14
        #endif
    }

    private var fontSize: CGFloat {
        #if os(macOS)
        return 12
        #else
        return 16
        #endif
    }

    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Image("google_logo")
                    .resizable()
                    .scaledToFit()
                    .frame(width: logoSize, height: logoSize)
                    .padding(3)
                    .background(Color.white)
                    .cornerRadius(3)
                Text("Continue with Google")
                    .font(.system(size: fontSize, weight: .medium))
            }
            .frame(maxWidth: .infinity)
            .frame(height: height)
            .background(Self.googleBlue)
            .foregroundColor(.white)
            .cornerRadius(6)
        }
        .buttonStyle(.plain)
    }
}
#endif

struct ContinueWithEmailButton: View {
    var action: () -> Void
    var height: CGFloat = 44

    private var fontSize: CGFloat {
        #if os(macOS)
        return 12
        #else
        return 16
        #endif
    }

    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Image(systemName: "envelope.fill")
                    .font(.system(size: fontSize - 2))
                Text("Continue with Email")
                    .font(.system(size: fontSize, weight: .medium))
            }
            .frame(maxWidth: .infinity)
            .frame(height: height)
            .background(Color.primary.opacity(0.1))
            .foregroundColor(.primary)
            .cornerRadius(6)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

struct SsoSectionView: View {
    var onContinueWithEmail: () -> Void

    @EnvironmentObject private var authViewModel: AuthViewModel
    @Environment(\.colorScheme) private var colorScheme

    @State private var appleButtonWidth: CGFloat? = nil

    private var appleButtonStyle: SignInWithAppleButton.Style {
        colorScheme == .dark ? .white : .black
    }

    private var ssoButtonHeight: CGFloat {
        #if os(macOS)
        return 32
        #else
        return 44
        #endif
    }

    var body: some View {
        VStack(spacing: 16) {
            if authViewModel.isSsoSigningIn {
                ProgressView()
                    .modifier(ScaleEffectModifier())
                    .padding(.vertical, 8)
            } else {
                SignInWithAppleButton(.continue) { request in
                    request.requestedScopes = [.email]
                } onCompletion: { result in
                    switch result {
                    case .success(let authorization):
                        if let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
                           let identityTokenData = credential.identityToken,
                           let idToken = String(data: identityTokenData, encoding: .utf8) {
                            let email = credential.email ?? JWTUtils.extractEmail(fromIdToken: idToken) ?? ""
                            authViewModel.signInWithApple(idToken: idToken, email: email)
                        }
                    case .failure(let error):
                        if (error as NSError).domain != ASAuthorizationError.errorDomain {
                            authViewModel.ssoErrorMessage = error.localizedDescription
                        }
                    }
                }
                .signInWithAppleButtonStyle(appleButtonStyle)
                // the button keeps the style it was created with, recreate it when appearance changes
                .id(colorScheme)
                .frame(height: ssoButtonHeight)
                .background(GeometryReader { geo in
                    Color.clear.onAppear {
                        appleButtonWidth = geo.size.width
                    }
                    .onChange(of: geo.size.width) { newWidth in
                        appleButtonWidth = newWidth
                    }
                })
                #if !os(tvOS)
                if GoogleSignInManager.shared.isAvailable {
                    ContinueWithGoogleButton(action: {
                        authViewModel.signInWithGoogle()
                    }, height: ssoButtonHeight)
                    .frame(maxWidth: appleButtonWidth)
                }
                #endif
                ContinueWithEmailButton(action: onContinueWithEmail, height: ssoButtonHeight)
                    .frame(maxWidth: appleButtonWidth)
            }
        }
        .disabled(authViewModel.signInState == .signingIn || authViewModel.isSigningUp || authViewModel.isSsoSigningIn)
    }
}

/// "See how your data is managed" and the terms, shown under every sign in option.
struct AuthLegalFooter: View {
    @State private var dataForUserConsentIsPresented = false

    var body: some View {
        VStack(spacing: 10) {
            Button {
                dataForUserConsentIsPresented = true
            } label: {
                Text("See how your data is managed")
                    .foregroundColor(.accentColor)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)

            Text("""
By using UpVPN.app you agree to our [Terms](https://upvpn.app/terms-of-service) and [Privacy Policy](https://upvpn.app/privacy-policy)
""")
        }
        .font(.caption)
        .multilineTextAlignment(.center)
        .sheet(isPresented: $dataForUserConsentIsPresented) {
            if #available(iOS 16, macOS 13, *) {
               UserDataConsent()
                    .presentationDragIndicator(.visible)
                    .presentationDetents([.medium, .large])

            } else {
                UserDataConsent()
                    #if os(macOS)
                    .toolbar {
                        // on macOS 12 ESC doesnt close it, hence provide a button
                        if #unavailable(macOS 13) {
                            Button {
                                dataForUserConsentIsPresented.toggle()
                            } label : {
                                Text("Close")
                            }
                        }
                    }
                    #endif
            }
        }
    }
}

/// Sign up / sign in with email and password, presented as a sheet from `AuthView`.
struct EmailAuthView: View {
    @EnvironmentObject private var authViewModel: AuthViewModel
    @Environment(\.dismiss) private var dismiss

    @State private var isSignInErrorPresented = false
    @State private var isSignUpErrorPresented = false

    // a request is in flight; the sheet stays up until it ends, as its errors are shown here
    private var isBusy: Bool {
        authViewModel.signInState == .signingIn || authViewModel.isSigningUp
    }

    private var buttonDisabled: Bool {
        return isBusy
              || (authViewModel.authAction == .signUp
                  && UInt32(authViewModel.signUpEmailCode) ?? 0 <= UInt32(99999))
    }

    private var form: some View {
        VStack(spacing: 20) {
            Picker("", selection: $authViewModel.authAction) {
                Text("Sign Up")
                    .tag(AuthAction.signUp)

                Text("Sign In")
                    .tag(AuthAction.signIn)
            }
            .pickerStyle(.segmented)
            .labelsHidden()

            TextField("Email", text: $authViewModel.userCredentials.email)
                .padding(12)
                .textFieldStyle(PlainTextFieldStyle())
                .background(RoundedRectangle(cornerRadius: 9)
                    .strokeBorder(Color.gray, lineWidth: 1)
                )
#if os(iOS)
                .keyboardType(.emailAddress)
                .textInputAutocapitalization(.never)
#endif

            PasswordField(password: $authViewModel.userCredentials.password)

            if case .signUp = authViewModel.authAction {
                EmailCodeView()
            }

            Button {
                authViewModel.onSubmit()
            } label: {
                if authViewModel.signInState == .signingIn || authViewModel.isSigningUp {
                    if #available(macOS 13, iOS 15, *) {
                        ProgressView()
                            .modifier(ScaleEffectModifier())
                            .padding(.vertical, 5)
                            .frame(maxWidth: .infinity)
                    } else {
                        // on macOS 12 progress view spinner goes out of button boundary
                        Text(authViewModel.isSigningUp ? "Signing Up": "Signing In")
                            .padding(.vertical, 5)
                            .frame(maxWidth: .infinity)
                    }
                } else {
                    Text(authViewModel.authAction == .signIn ? "Sign In": "Create Account")
                        .padding(.vertical, 5)
                        .frame(maxWidth: .infinity)
                }
            }
            .keyboardShortcut(.defaultAction)
            .buttonStyle(.borderedProminent)
            .disabled(buttonDisabled)
        }
        .disabled(authViewModel.signInState == .signingIn || authViewModel.isSigningUp)
    }

    @ViewBuilder
    private var content: some View {
        #if os(iOS)
        NavigationView {
            ScrollView {
                VStack(spacing: 24) {
                    form
                    AuthLegalFooter()
                }
                .frame(maxWidth: 400)
                .padding()
                .frame(maxWidth: .infinity)
            }
            .navigationTitle("Continue with Email")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") {
                        dismiss()
                    }
                    .disabled(isBusy)
                }
            }
        }
        .navigationViewStyle(.stack)
        #else
        VStack(spacing: 20) {
            Text("Continue with Email")
                .font(.headline)
            form
            AuthLegalFooter()
            Button("Cancel", role: .cancel) {
                dismiss()
            }
            .keyboardShortcut(.cancelAction)
            .disabled(isBusy)
        }
        .padding(24)
        .frame(width: 380)
        #endif
    }

    var body: some View {
        content
        .interactiveDismissDisabled(isBusy)
        .onReceive(authViewModel.$userCredentials) { _ in
            authViewModel.clearSignInError()
            authViewModel.clearSignUpError()
        }
        .onReceive(authViewModel.$signInErrorMessage)  { error in
            if let error = error {
                if !error.isEmpty {
                    isSignInErrorPresented = true
                }
            }
        }
        .onReceive(authViewModel.$signUpErrorMessage) { error in
            if let error = error {
                if !error.isEmpty {
                    isSignUpErrorPresented = true
                }
            }
        }
        .onSubmit {
            authViewModel.onSubmit()
        }
        .alert(
            "Sign In",
            isPresented: $isSignInErrorPresented,
            presenting: authViewModel.signInErrorMessage
        ) { _ in
            Button(role: .cancel) {
                authViewModel.clearSignInError()
            } label: {
                Text("OK")
            }
        } message: { error in
            Text(error)
        }
        .alert("Sign Up",
               isPresented: $isSignUpErrorPresented,
               presenting: authViewModel.signUpErrorMessage
        ) { _ in
            Button(role: .cancel) {
                authViewModel.clearSignUpError()
            } label: {
                Text("OK")
            }
        } message: { error in
            Text(error)
        }
    }
}

struct AuthView: View {
    @EnvironmentObject private var authViewModel: AuthViewModel

    @State private var isSsoErrorPresented = false
    @State private var isEmailAuthPresented = false

    var body: some View {
        GeometryReader { proxy in
            ScrollView {
                VStack(spacing: 24) {
                    Spacer(minLength: 0)

                    VStack(spacing: 5) {
                        WelcomeView(showSpinnner: false)
                            // room for the glow around the logo
                            .padding(.vertical, 20)
                        Text("UpVPN")
                            .font(.largeTitle.bold())

                        Text("A Modern Serverless VPN")
                            .font(.headline.weight(.thin))
                    }

                    SsoSectionView(onContinueWithEmail: {
                        isEmailAuthPresented = true
                    })

                    Spacer(minLength: 0)

                    AuthLegalFooter()
                }
                .frame(maxWidth: 400)
                .padding()
                // sign in options centered, terms at the bottom; scrolls when it doesn't fit
                .frame(maxWidth: .infinity, minHeight: proxy.size.height)
            }
        }
        .frame(minWidth: 400, maxWidth: .infinity)
        .onReceive(authViewModel.$ssoErrorMessage) { error in
            if let error = error {
                if !error.isEmpty {
                    isSsoErrorPresented = true
                }
            }
        }
        .alert("Sign In",
               isPresented: $isSsoErrorPresented,
               presenting: authViewModel.ssoErrorMessage
        ) { _ in
            Button(role: .cancel) {
                authViewModel.clearSsoError()
            } label: {
                Text("OK")
            }
        } message: { error in
            Text(error)
        }
        .sheet(isPresented: $isEmailAuthPresented) {
            EmailAuthView()
                .environmentObject(authViewModel)
        }
    }
}

#Preview {
    AuthView()
        .environmentObject(AuthViewModel(dataRepository: DataRepository.shared, isDisconnected: { return true }))
}
