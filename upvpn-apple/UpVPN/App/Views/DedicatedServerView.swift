//
//  DedicatedServerView.swift
//  UpVPN
//

import SwiftUI

/// The screen of the user's dedicated servers; one is selected as a location is.
struct DedicatedServersView: View {

    /// of the tab, short to fit the tab bar
    static let tabTitle = "Servers"
    static let title = "Dedicated Servers"
    static let systemImage = "server.rack"

    /// narrows the servers to those matching it (the sidebar of macOS has a search field)
    var search: String = ""
    /// macOS: whether the toolbar has the button to the servers for sale
    var showCatalogInToolbar: Bool = true

    @EnvironmentObject private var locationViewModel: LocationViewModel

    @State private var showCatalog = false
    // the server data is being bought for
    @State private var addDataServer: DedicatedServer? = nil

    private static let hasCatalog = true

    #if os(tvOS)
    private let columns: [GridItem] = Array(repeating: .init(.flexible(), spacing: 55), count: 2)
    #endif

    private var allServers: [DedicatedServer] {
        locationViewModel.dedicatedServers
    }

    private var servers: [DedicatedServer] {
        let query = search.trimmingCharacters(in: .whitespaces)
        guard !query.isEmpty else { return allServers }
        return allServers.filter { server in
            [server.name, server.location.city, server.location.country, server.ipv4 ?? ""]
                .contains(where: { $0.localizedCaseInsensitiveContains(query) })
        }
    }

    private var isSettingUp: Bool {
        allServers.contains(where: { $0.status == .provisioning })
    }

    var body: some View {
        content
            .onAppear {
                locationViewModel.reloadDedicatedServers()
            }
            // a server just bought is ready in a few minutes: it is seen to be without a
            // pull to refresh
            .task(id: isSettingUp) {
                guard isSettingUp else { return }
                while !Task.isCancelled {
                    try? await Task.sleep(nanoseconds: 10_000_000_000)
                    if Task.isCancelled { return }
                    await locationViewModel.refreshDedicatedServers()
                }
            }
    }

    #if os(tvOS)
    private var content: some View {
        ScrollView(.vertical) {
            if servers.isEmpty {
                placeholder
                    .padding(.top, 120)
            } else {
                LazyVGrid(columns: columns, spacing: 55) {
                    ForEach(servers) { server in
                        DedicatedServerView(server: server, onAddData: { addDataServer = server })
                    }
                }
                .padding(.vertical, 40)

                Button {
                    showCatalog = true
                } label: {
                    Label(DedicatedCatalogView.title, systemImage: "plus")
                }
                .padding(.bottom, 40)

                Text("Hold the select button on a server to add data to it. Selecting a server that is out of data opens Add Data.")
                    .font(.footnote)
                    .foregroundColor(.secondary)
            }
        }
        .scrollClipDisabled()
        // pushed on the stack the tabs are in
        .navigationDestination(isPresented: $showCatalog) {
            DedicatedCatalogView(onPurchased: { showCatalog = false })
                .navigationTitle(DedicatedCatalogView.title)
        }
        .navigationDestination(item: $addDataServer) { server in
            DedicatedDataPacksView(server: server, onPurchased: { addDataServer = nil })
                .navigationTitle(DedicatedDataPacksView.title)
        }
    }
    #else
    private var content: some View {
        List {
            if servers.isEmpty {
                Section {
                    placeholder
                        .padding(.vertical, 40)
                }
                .listRowBackground(Color.clear)
            } else {
                ForEach(servers) { server in
                    Section {
                        DedicatedServerView(server: server, onAddData: { addDataServer = server })
                    } footer: {
                        if server.id == servers.last?.id {
                            Text("Select a server, then turn on the VPN from Home.")
                        }
                    }
                }
            }
        }
        .refreshable {
            // in a task of its own, which SwiftUI does not cancel with the refresh: a
            // cancelled fetch would be reported as a failure to fetch the servers
            await Task {
                await locationViewModel.refreshDedicatedServers()
            }.value
        }
        #if os(iOS)
        // pushed, from the toolbar and from the button when there are no servers
        .background(
            NavigationLink(isActive: $showCatalog) {
                DedicatedCatalogView(onPurchased: { showCatalog = false })
                    .navigationTitle(DedicatedCatalogView.title)
                    .navigationBarTitleDisplayMode(.inline)
            } label: {
                EmptyView()
            }
            .hidden()
        )
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button {
                    showCatalog = true
                } label: {
                    Label(DedicatedCatalogView.title, systemImage: "plus")
                }
            }
        }
        #else
        // the sidebar has no stack to push on: a toolbar button, where the locations have
        // their filter, and a sheet
        .toolbar {
            if showCatalogInToolbar {
                Button {
                    showCatalog = true
                } label: {
                    Label(DedicatedCatalogView.title, systemImage: "plus")
                }
                .help(DedicatedCatalogView.title)
            }
        }
        .sheet(isPresented: $showCatalog) {
            VStack(spacing: 0) {
                HStack {
                    Text(DedicatedCatalogView.title)
                        .font(.headline)
                    Spacer()
                    Button("Close") {
                        showCatalog = false
                    }
                    .keyboardShortcut(.cancelAction)
                }
                .padding()
                DedicatedCatalogView(onPurchased: { showCatalog = false })
            }
            .frame(minWidth: 420, minHeight: 480)
            .environmentObject(locationViewModel)
        }
        #endif
        .sheet(item: $addDataServer) { server in
            dataPacksSheet(server)
                .environmentObject(locationViewModel)
        }
    }

    private func dataPacksSheet(_ server: DedicatedServer) -> some View {
        #if os(iOS)
        NavigationView {
            DedicatedDataPacksView(server: server, onPurchased: { addDataServer = nil })
                .navigationTitle(DedicatedDataPacksView.title)
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Close") {
                            addDataServer = nil
                        }
                    }
                }
        }
        .navigationViewStyle(.stack)
        .halfHeightSheet()
        #else
        VStack(spacing: 0) {
            HStack {
                Text(DedicatedDataPacksView.title)
                    .font(.headline)
                Spacer()
                Button("Close") {
                    addDataServer = nil
                }
                .keyboardShortcut(.cancelAction)
            }
            .padding()
            DedicatedDataPacksView(server: server, onPurchased: { addDataServer = nil })
        }
        .frame(minWidth: 420, minHeight: 360)
        #endif
    }
    #endif

    /// In place of the servers: while they are fetched, when that failed, when there are none.
    @ViewBuilder
    private var placeholder: some View {
        if !locationViewModel.dedicatedServersLoaded {
            ProgressView()
                .frame(maxWidth: .infinity)
        } else if locationViewModel.dedicatedServersError != nil {
            DedicatedServersPlaceholder(
                systemImage: "wifi.exclamationmark",
                title: "Couldn't load your servers",
                message: "Check your connection and try again.",
                action: { locationViewModel.reloadDedicatedServers() }
            )
        } else if !allServers.isEmpty {
            DedicatedServersPlaceholder(
                systemImage: "magnifyingglass",
                title: "No Results",
                message: "None of your servers match the search."
            )
        } else {
            DedicatedServersPlaceholder(
                systemImage: Self.systemImage,
                title: "No dedicated servers",
                message: "A dedicated server is a VPN server only you use, with its own static IP address. Yours are listed here.",
                actionTitle: "Browse Available Servers",
                action: Self.hasCatalog ? { showCatalog = true } : nil
            )
        }
    }
}

struct DedicatedServersPlaceholder: View {
    var systemImage: String
    var title: String
    var message: String
    var actionTitle: String = "Try Again"
    var action: (() -> Void)? = nil

    var body: some View {
        VStack(spacing: 12) {
            Image(systemName: systemImage)
                .font(.system(size: 44))
                .foregroundColor(.secondary)
                .padding(.bottom, 4)
            Text(title)
                .font(.title3.weight(.semibold))
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            Text(message)
                .font(.subheadline)
                .foregroundColor(.secondary)
                .multilineTextAlignment(.center)
                // as tall as it needs: a row of a macOS list would otherwise cut it short
                .lineLimit(nil)
                .fixedSize(horizontal: false, vertical: true)
            if let action = action {
                Button(actionTitle, action: action)
                    #if !os(tvOS)
                    .buttonStyle(.bordered)
                    #endif
                    .padding(.top, 4)
            }
        }
        .frame(maxWidth: 420)
        .frame(maxWidth: .infinity)
    }
}

/// One dedicated server as a card: what it is, why it cannot be used if so, and its numbers.
struct DedicatedServerView: View {

    static let sectionTitle = "Your dedicated servers"

    var server: DedicatedServer
    /// opens what data can be bought for the server; nil where nothing is sold
    var onAddData: (() -> Void)? = nil

    @EnvironmentObject var locationViewModel: LocationViewModel

    #if os(tvOS)
    private static let barHeight: CGFloat = 10
    #else
    private static let barHeight: CGFloat = 6
    #endif

    private var isSelected: Bool {
        server.code == locationViewModel.selected?.code
    }

    private var locationText: String {
        server.asLocation().displayText() + ", " + server.location.country
    }

    private var dataFraction: CGFloat {
        guard server.data.limitBytes > 0 else { return 1 }
        return min(1, max(0, CGFloat(server.data.usedBytes) / CGFloat(server.data.limitBytes)))
    }

    private var dataColor: Color {
        if server.isOutOfData { return .red }
        if dataFraction >= 0.8 { return .orange }
        return .accentColor
    }

    /// waiting passes on its own; the rest needs the user
    private var isWaiting: Bool {
        switch server.status {
        case .provisioning, .pendingPayment, .terminating:
            return true
        case .active:
            return !server.isOutOfData && server.isFull
        default:
            return false
        }
    }

    private var periodEndText: String? {
        guard let endsAt = server.periodEndsAt else { return nil }
        let formatter = DateFormatter()
        formatter.dateStyle = .medium
        formatter.timeStyle = .none
        // a cancelled subscription: the server itself ends with the period
        return "\(server.cancelAtPeriodEnd ? "Ends" : "Period ends") \(formatter.string(from: endsAt))"
    }

    var body: some View {
        #if os(tvOS)
        Button {
            if server.isConnectable {
                withAnimation {
                    locationViewModel.setSelected(location: server.asLocation())
                }
            } else if server.isOutOfData && canAddData {
                // out of data: what the server needs is what its button does
                onAddData?()
            }
        } label: {
            card
                .padding()
        }
        // A disabled button takes no focus on tvOS, and its long press menu could not be
        // opened: a server data can be added to stays focusable when it cannot be connected
        // to (out of data, all connections in use).
        .disabled(!server.isConnectable && !canAddData)
        // the card is one button: what else can be done with the server is behind a long press
        .contextMenu {
            if canAddData {
                Button {
                    onAddData?()
                } label: {
                    Label("Add Data", systemImage: "plus.circle")
                }
            }
        }
        #elseif os(macOS)
        card
            .padding(12)
            .background(
                RoundedRectangle(cornerRadius: 10)
                    .fill(Color.primary.opacity(isSelected ? 0.10 : 0.05))
            )
            .contentShape(Rectangle())
            .onTapGesture {
                locationViewModel.setSelected(location: server.asLocation())
            }
        #else
        card
            .padding(.vertical, 6)
            // as LocationView: List selection doesn't work on iOS 15
            .contentShape(Rectangle())
            .onTapGesture {
                locationViewModel.setSelected(location: server.asLocation())
            }
        #endif
    }

    private var card: some View {
        VStack(alignment: .leading, spacing: 14) {
            header
            if let reason = server.unavailableReason {
                Label(reason, systemImage: isWaiting ? "clock" : "exclamationmark.triangle.fill")
                    .font(.footnote.weight(.medium))
                    .foregroundColor(isWaiting ? .orange : .red)
            }
            Divider()
            HStack(alignment: .top) {
                stat("IP address") {
                    if let ipv4 = server.ipv4, !ipv4.isEmpty {
                        Text(ipv4)
                            .font(.subheadline.monospaced())
                            #if !os(tvOS)
                            .textSelection(.enabled)
                            #endif
                    } else {
                        Text("Not assigned yet")
                            .font(.subheadline)
                            .foregroundColor(.secondary)
                    }
                }
                Spacer(minLength: 12)
                stat("Connections", alignment: .trailing) {
                    Text("\(server.connections.used) of \(server.connections.max) in use")
                        .font(.subheadline.monospacedDigit())
                }
            }
            dataUsage
            #if !os(tvOS)
            if canAddData || server.isBilledByAppStore {
                actions
            }
            #endif
        }
        .lineLimit(1)
    }

    private var canAddData: Bool {
        onAddData != nil && server.status == .active
    }

    #if !os(tvOS)
    /// Buttons of a style of their own: each is its own target, and a tap anywhere else on
    /// the card still selects the server.
    private var actions: some View {
        HStack(spacing: 20) {
            if canAddData {
                Button {
                    onAddData?()
                } label: {
                    Label("Add Data", systemImage: "plus.circle")
                }
            }
            if server.isBilledByAppStore {
                Button("Manage Subscription") {
                    Task {
                        await DedicatedPurchase.manageSubscriptions()
                        // it may have been cancelled, or renewed, there
                        locationViewModel.reloadDedicatedServers()
                    }
                }
            }
            Spacer(minLength: 0)
        }
        .font(.subheadline)
        #if os(macOS)
        .buttonStyle(.link)
        #else
        .buttonStyle(.borderless)
        #endif
    }
    #endif

    private var header: some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 6) {
                Text(server.name)
                    .font(.headline)
                    .foregroundColor(server.isConnectable ? .primary : .secondary)
                // the flag next to the one line it is of, as a location is listed
                HStack(spacing: 8) {
                    FlagImage(countryCode: server.location.countryCode)
                    Text(locationText)
                        .font(.subheadline)
                        .foregroundColor(.secondary)
                }
            }
            Spacer(minLength: 8)
            if isSelected {
                Image(systemName: "checkmark.circle.fill")
                    .font(.title3)
                    .foregroundColor(.green)
                    .accessibilityLabel("Selected")
            } else if server.isConnectable {
                Image(systemName: "circle")
                    .font(.title3)
                    .foregroundColor(.secondary.opacity(0.5))
                    .accessibilityHidden(true)
            }
        }
    }

    private var dataUsage: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("Data this period")
                    .foregroundColor(.secondary)
                Spacer(minLength: 12)
                Text("\(decimalBytes(server.data.usedBytes)) of \(decimalBytes(server.data.limitBytes))")
                    .monospacedDigit()
            }
            .font(.caption)

            GeometryReader { geometry in
                ZStack(alignment: .leading) {
                    Capsule()
                        .fill(Color.secondary.opacity(0.25))
                    Capsule()
                        .fill(dataColor)
                        .frame(width: max(Self.barHeight, geometry.size.width * dataFraction))
                        .opacity(server.data.usedBytes > 0 ? 1 : 0)
                }
            }
            .frame(height: Self.barHeight)
            .accessibilityHidden(true)

            if let periodEndText = periodEndText {
                Text(periodEndText)
                    .font(.caption2)
                    .foregroundColor(.secondary)
            }
        }
    }

    private func stat<Value: View>(_ label: String,
                                   alignment: HorizontalAlignment = .leading,
                                   @ViewBuilder value: () -> Value) -> some View {
        VStack(alignment: alignment, spacing: 3) {
            Text(label)
                .font(.caption)
                .foregroundColor(.secondary)
            value()
        }
    }
}

/// A chip at the bottom of the home card when the selected location is a dedicated server.
struct DedicatedServerLabel: View {
    var name: String?

    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: DedicatedServersView.systemImage)
                .foregroundColor(.accentColor)
            Text("Dedicated server")
                .foregroundColor(.secondary)
                .fixedSize()
            if let name = name, !name.isEmpty {
                Text(name)
                    .fontWeight(.semibold)
                    .truncationMode(.tail)
            }
        }
        .font(.caption)
        .lineLimit(1)
        .padding(.vertical, 5)
        .padding(.horizontal, 10)
        .background(
            Capsule().fill(Color.secondary.opacity(0.14))
        )
    }
}

/// Data allowances are sold in decimal units (1 GB is 1,000,000,000 bytes), unlike prettyBytes:
/// the largest unit the value is at least 1 of, one decimal under 100 unless it is zero.
func decimalBytes(_ bytes: Int64) -> String {
    let units = ["B", "KB", "MB", "GB", "TB"]
    var value = Double(max(0, bytes))
    var unit = 0
    while value >= 1000 && unit < units.count - 1 {
        value /= 1000
        unit += 1
    }
    let tenths = (value * 10).rounded() / 10
    if unit == 0 || tenths >= 100 || tenths == tenths.rounded() {
        return String(format: "%.0f", tenths) + " " + units[unit]
    }
    return String(format: "%.1f", tenths) + " " + units[unit]
}

#if os(iOS)
private extension View {
    /// A sheet that opens over half of the screen and can be pulled up to all of it.
    @ViewBuilder
    func halfHeightSheet() -> some View {
        if #available(iOS 16.4, *) {
            self
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
                // opaque: at half height the system's glass lets the servers show through the rows
                .presentationBackground(Color(uiColor: .systemGroupedBackground))
        } else if #available(iOS 16, *) {
            self
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
        } else {
            self
        }
    }
}
#endif
