//
//  MainViewContent.swift
//  UpVPNmacOS
//
//  Created by Himanshu on 8/15/24.
//

import SwiftUI

/// The sidebar: the locations or the user's dedicated servers, as the tabs of iOS.
struct SidebarView: View {
    enum Content: Hashable {
        case servers
        case locations
    }

    /// passed on to the locations, see ``LocationsView``
    var showTierFilter: Bool = true

    @State private var content: Content = .locations
    // one search field for both, so that it stays where it is when switching between them
    @State private var search: String = ""

    var body: some View {
        VStack(spacing: 0) {
            Picker("Show", selection: $content) {
                Text("Locations").tag(Content.locations)
                Text(DedicatedServersView.tabTitle).tag(Content.servers)
            }
            .pickerStyle(.segmented)
            .labelsHidden()
            .padding(.horizontal)
            .padding(.vertical, 8)

            switch content {
            case .servers:
                // as the tier filter: no toolbar item while the sidebar is collapsed
                DedicatedServersView(search: search, showCatalogInToolbar: showTierFilter)
            case .locations:
                LocationsView(searchText: $search, showTierFilter: showTierFilter)
            }
        }
        .searchable(text: $search, placement: .sidebar)
    }
}

@available(macOS, introduced: 12, obsoleted: 13)
struct MainViewContent12: View {

    @State private var showInspector: Bool = false
    @State private var showSettings: Bool = false
    @State private var showPlans: Bool = false

    var body: some View {
        NavigationView {
            SidebarView()
                .frame(minWidth: 325)

            HStack {
                if showInspector {
                    HomeView(onStatsTap: { showInspector.toggle() })
                        .frame(minWidth: 400, maxWidth: .infinity)
                    RuntimeConfigurationView()
                        .frame(minWidth: 400)
                } else {
                    HomeView(onStatsTap: { showInspector.toggle() })
                        .frame(minWidth: 400, maxWidth: .infinity)
                }
            }
            .toolbar {
                Button {
                    showSettings.toggle()
                } label: {
                    Label("Account", systemImage: "person")
                }

                Button {
                    showInspector.toggle()
                } label: {
                    Label("Configuration", systemImage: "sidebar.right")
                }
            }
            .sheet(isPresented: $showSettings) {

                VStack(spacing: 20) {
                    AccountView()

                    Button("Plan") {
                        showSettings.toggle()
                        showPlans.toggle()
                    }

                    VStack(spacing: 6) {
                        EndpointIpVersionPicker()
                            .fixedSize()
                        EndpointIpVersionHelp()
                            .font(.footnote)
                            .foregroundColor(.secondary)
                            .multilineTextAlignment(.center)
                            .frame(maxWidth: 320)
                    }

                    SignOutView()

                    VersionView()
                }
                .padding()
                .buttonStyle(LinkButtonStyle())

                .toolbar {
                    Button {
                        showSettings.toggle()
                    } label: {
                        Text("Close")
                    }
                }
            }
            .sheet(isPresented: $showPlans) {
                PlanManagement(isRefreshable: true)
                    .toolbar {
                        Button {
                            showPlans.toggle()
                        } label: {
                            Text("Close")
                        }
                    }
            }
        }
    }
}

// sidebar and inspector share one fixed width, so that the detail stays centered in the
// window when both are open
private let sidePaneWidth: CGFloat = 325

@available(macOS 26, *)
struct MainViewContent26: View {
    @State private var showInspector: Bool = false
    // .detailOnly while the sidebar is collapsed
    @State private var columnVisibility: NavigationSplitViewVisibility = .all
    @State private var showAccountSheet: Bool = false
    @State private var showPlanSheet: Bool = false

    var body: some View {
        NavigationSplitView(columnVisibility: $columnVisibility) {
            SidebarView(showTierFilter: columnVisibility != .detailOnly)
                .frame(maxWidth: .infinity)
                .navigationSplitViewColumnWidth(
                    min: sidePaneWidth,
                    ideal: sidePaneWidth,
                    max: sidePaneWidth
                )
        } detail: {
            HomeView(onStatsTap: { showInspector.toggle() })
                // flexible: so that it fills the width the sidebar or inspector frees when
                // closed; otherwise the split view is centered with blank bands on the sides
                .navigationSplitViewColumnWidth(min: 400, ideal: 400, max: .infinity)
                .toolbar {
                    ToolbarView26(
                        showInspector: $showInspector,
                        showAccountSheet: $showAccountSheet
                    )
                }
        }
        .navigationSplitViewStyle(.balanced)
        .inspector(isPresented: $showInspector) {
            RuntimeConfigurationView()
                .inspectorColumnWidth(min: sidePaneWidth, ideal: sidePaneWidth, max: sidePaneWidth)

        }
        .sheet(isPresented: $showAccountSheet) {
            NavigationStack {
                // the plan opens in its own sheet rather than pushed here: a purchase made
                // inside this sheet attaches StoreKit's confirmation sheet to this window,
                // which then keeps a taller title bar on every screen pushed afterwards
                SettingsView(onPlan: {
                    showAccountSheet = false
                    showPlanSheet = true
                })
                .toolbar {
                    Button("Close", action: { showAccountSheet.toggle() })
                }
            }
        }
        .sheet(isPresented: $showPlanSheet) {
            // refreshable, as it was when pushed from the account view
            PlanManagement(isRefreshable: true)
                .toolbar {
                    Button("Close", action: { showPlanSheet.toggle() })
                }
        }
    }
}

@available(macOS 26, *)
struct ToolbarView26: ToolbarContent {
    @Binding var showInspector: Bool
    @Binding var showAccountSheet: Bool

    var body: some ToolbarContent {
        ToolbarItem {
            Button(action: { showAccountSheet.toggle() }) {
                Label("Account", systemImage: "person")
            }
            .help("Account")
        }

        ToolbarItem {
            Button(action: { showInspector.toggle() }) {
                Label("WireGuard Configuration", systemImage: "sidebar.right")
            }
            .help("WireGuard Configuration")
        }
    }
}

@available(macOS 14, *)
struct MainViewContent14: View {
    @State private var showInspector: Bool = false
    // .detailOnly while the sidebar is collapsed
    @State private var columnVisibility: NavigationSplitViewVisibility = .all

    var body: some View {
        // NavigationStack & NavigationSplitView available from macOS 13+
        NavigationStack {
            NavigationSplitView(columnVisibility: $columnVisibility) {
                SidebarView(showTierFilter: columnVisibility != .detailOnly)
                    .frame(maxWidth: .infinity)
                    .navigationSplitViewColumnWidth(
                        min: sidePaneWidth,
                        ideal: sidePaneWidth,
                        max: sidePaneWidth
                    )
            } detail: {
                HomeView(onStatsTap: { showInspector.toggle() })
                    .navigationSplitViewColumnWidth(
                        min: 400,
                        ideal: 400,
                        max: .infinity
                    )
            }
            .navigationSplitViewStyle(.balanced)
            .toolbar {
                ToolbarView(showInspector: $showInspector)
            }
            // .inspector available only in macOS14+
            .inspector(isPresented: $showInspector) {
                RuntimeConfigurationView()
                    .inspectorColumnWidth(min: sidePaneWidth, ideal: sidePaneWidth, max: sidePaneWidth)
            }
        }
    }
}

@available(macOS, introduced: 13, obsoleted: 14)
struct MainViewContent13: View {

    @State private var showInspector: Bool = false
    // .detailOnly while the sidebar is collapsed
    @State private var columnVisibility: NavigationSplitViewVisibility = .all

    var body: some View {
        NavigationStack {
            NavigationSplitView(columnVisibility: $columnVisibility) {
                SidebarView(showTierFilter: columnVisibility != .detailOnly)
                    .frame(maxWidth: .infinity)
                    .navigationSplitViewColumnWidth(
                        min: 310,
                        ideal: 325,
                        max: .infinity
                    )
            } detail: {
                if showInspector {
                    HStack {
                        HomeView(onStatsTap: { showInspector.toggle() })
                            .frame(minWidth: 400)

                        RuntimeConfigurationView()
                            .frame(minWidth: 400)
                    }
                    .navigationSplitViewColumnWidth(
                        min: 700,
                        ideal: 800,
                        max: .infinity
                    )
                } else {
                    HomeView(onStatsTap: { showInspector.toggle() })
                        .navigationSplitViewColumnWidth(
                            min: 400,
                            ideal: 400,
                            max: .infinity
                        )
                }
            }

            .navigationSplitViewStyle(.balanced)
            .toolbar {
                ToolbarView(showInspector: $showInspector)
            }
        }
    }
}

struct ToolbarView: View {
    @Binding var showInspector: Bool

    var body: some View {
        NavigationLink {
            SettingsView()
                .frame(minWidth: 400, maxWidth: .infinity)
        } label: {
            Label("Account", systemImage: "person")
        }
        .help("Account")

        Button(action: { showInspector.toggle() }) {
            Label("Configuration", systemImage: "sidebar.right")
        }
        .help("WireGuard Config")
    }
}

struct MainViewContent: View {
    var body: some View {
        if #available(macOS 26, *) {
            MainViewContent26()
        } else if #available(macOS 14, *) {
            MainViewContent14()
        } else if #available(macOS 13, *) {
            MainViewContent13()
        } else {
            MainViewContent12()
        }
    }
}

#Preview {
    MainViewContent()
}
