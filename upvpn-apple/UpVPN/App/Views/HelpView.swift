//
//  HelpView.swift
//  UpVPN
//
//  Created by Himanshu on 8/5/24.
//

import SwiftUI
#if os(iOS)
import SafariServices
#elseif os(macOS)
import WebKit
#endif

/// A web page to show inside the app.
struct WebPage: Identifiable {
    let url: URL
    var id: String { url.absoluteString }
}

struct HelpView: View {

    /// the web page open in the app, if any: every http(s) link on this page opens here
    @State private var presentedPage: WebPage? = nil

    var body: some View {
        #if os(iOS)
        // scrolls when the screen is too short for it all (a small phone, large text); on a
        // taller one it still fills the screen, with the last text at the bottom
        GeometryReader { geometry in
            ScrollView {
                page
                    .frame(minHeight: geometry.size.height, alignment: .top)
            }
        }
        .modifier(pageModifier)
        #else
        page
            .modifier(pageModifier)
        #endif
    }

    private var page: some View {
        VStack(alignment: .leading) {

            Text("**What do indicators mean?**")
            Divider()
            HStack {
                Circle()
                    .fill(Location.WARM_COLOR)
                    .frame(width: 12, height: 12)
                Text("Connect quickly to available servers")

            }
            HStack {
                Circle()
                    .fill(Location.COLD_COLOR)
                    .frame(width: 12, height: 12)
                Text("Create and connect to a new server")

            }
            HStack {
                // sized to match the dots above
                Text("💰")
                    .font(.system(size: 12))
                    .frame(width: 12, height: 12)
                Text("Premium location, costs higher")
            }

            Text("**Dedicated Servers**").padding(.top)
            Divider()
            Text(
                """
                A server only you use, with a static IP address. Connect to it with the UpVPN apps or the official WireGuard apps.

                If its monthly data runs out, add a data pack. Added data carries over until it is used or the subscription ends.
                """
            )

            Text("**Pricing Calculator**").padding(.top)
            Divider()
            Text("[Estimate cost](https://upvpn.app/pricing-calculator/) of standard locations on pay as you go, or premium locations on any plan")

            Text("**Questions about product or pricing?**").padding(.top)
            Divider()
            Text("Email us at [support@upvpn.app](mailto:support@upvpn.app) and we'll be happy to assist. You can also visit our [FAQ](https://upvpn.app/faq/) page.")

            Spacer()
            Text(
                """
                To delete your account, visit the [account page on the dashboard](https://upvpn.app/dashboard/account)


                [Acknowledgements](https://upvpn.app/oss/apple/)
                """
            ).font(.caption).foregroundStyle(.secondary)
        }
        .multilineTextAlignment(.leading)
        .textSelection(.enabled)
        .padding()
        .padding()
        .frame(maxWidth: .infinity)
    }

    private var pageModifier: HelpPageModifier {
        HelpPageModifier(presentedPage: $presentedPage)
    }

    /// Whether a web link opens inside the app. The dashboard needs sign in, and its Google
    /// and Apple sign-in use popups and refuse embedded web views, so on macOS (a plain web
    /// view) it goes to the browser, which may already hold a dashboard session. On iOS the
    /// in-app view is Safari itself, where sign-in works.
    static func opensInApp(_ url: URL) -> Bool {
        #if os(macOS)
        return !url.path.hasPrefix("/dashboard")
        #else
        return true
        #endif
    }
}

private struct HelpPageModifier: ViewModifier {
    @Binding var presentedPage: WebPage?

    func body(content: Content) -> some View {
        content
            .navigationTitle("Help")
            // web links on this page (FAQ, pricing calculator, acknowledgements) open inside the
            // app; anything else (mailto, and the dashboard on macOS) goes to the system
            .environment(\.openURL, OpenURLAction { url in
                if let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http",
                   HelpView.opensInApp(url) {
                    presentedPage = WebPage(url: url)
                    return .handled
                }
                return .systemAction
            })
            .sheet(item: $presentedPage) { page in
                InAppBrowserView(url: page.url)
            }
    }
}

#if os(iOS)
/// A web page in an in-app Safari view: the platform's own way to show a web page without
/// leaving the app, with its Done button and share sheet.
struct InAppBrowserView: UIViewControllerRepresentable {
    var url: URL

    func makeUIViewController(context: Context) -> SFSafariViewController {
        let configuration = SFSafariViewController.Configuration()
        configuration.entersReaderIfAvailable = false
        return SFSafariViewController(url: url, configuration: configuration)
    }

    func updateUIViewController(_ uiViewController: SFSafariViewController, context: Context) {}
}
#elseif os(macOS)
/// A web page in a web view inside a sheet, so that the user does not have to leave the
/// app, with a way to open it in the browser instead.
struct InAppBrowserView: View {
    @Environment(\.dismiss) private var dismiss

    var url: URL

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text(url.host ?? "")
                    .font(.headline)
                Spacer()
                Button("Open in Browser") {
                    // straight to the workspace: the sheet inherits HelpView's openURL
                    // action, which would show the page in the app again
                    NSWorkspace.shared.open(url)
                }
                Button("Done") {
                    dismiss()
                }
                .keyboardShortcut(.defaultAction)
            }
            .padding()

            Divider()

            WebKitPageView(url: url)
        }
        .frame(minWidth: 800, minHeight: 650)
    }
}

/// A WKWebView showing one page. Not named `WebView`: SwiftUI has a `WebView` of its own from
/// macOS 26, and the app's type would shadow it.
struct WebKitPageView: NSViewRepresentable {
    var url: URL

    func makeNSView(context: Context) -> WKWebView {
        let webView = WKWebView()
        webView.load(URLRequest(url: url))
        return webView
    }

    func updateNSView(_ nsView: WKWebView, context: Context) {}
}
#endif

#Preview {
    HelpView()
}
