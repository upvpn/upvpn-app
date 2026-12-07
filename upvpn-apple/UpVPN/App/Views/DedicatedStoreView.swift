//
//  DedicatedStoreView.swift
//  UpVPN
//

import SwiftUI
import StoreKit

/// How a purchase of a dedicated server, or of data for one, went.
enum DedicatedPurchaseOutcome {
    case purchased
    case cancelled
    /// the Apple Account has this subscription already, bought for another purchase than
    /// this one (by another UpVPN account, or for a server that is no more)
    case alreadySubscribed
    /// waiting for an approval (Ask to Buy): the transaction comes later, to the listener
    case pending
    case failed(String)

    /// What to tell the user under what was being bought, nil when it was bought.
    var note: DedicatedPurchaseNote? {
        switch self {
        case .purchased:
            return nil
        case .cancelled:
            // nothing to tell: the button is there to buy again
            return nil
        case .alreadySubscribed:
            return DedicatedPurchaseNote(text: DedicatedPurchase.alreadySubscribedText, isError: false)
        case .pending:
            return DedicatedPurchaseNote(
                text: "The purchase is waiting for approval. It is added to your account once approved.",
                isError: false)
        case .failed(let message):
            return DedicatedPurchaseNote(text: message, isError: true)
        }
    }
}

struct DedicatedPurchaseNote: Equatable {
    var text: String
    var isError: Bool
}

@MainActor
enum DedicatedPurchase {

    nonisolated static let alreadySubscribedText =
        "Your Apple Account is already subscribed to this server. Manage it in your App Store subscriptions."

    /// The ids of the subscriptions the Apple Account of the device has now, whichever UpVPN
    /// account bought them: the App Store sells an Apple Account one subscription of a product.
    static func subscribedProductIds() async -> Set<String> {
        var ids = Set<String>()
        for await result in Transaction.currentEntitlements {
            if case .verified(let transaction) = result, transaction.productType == .autoRenewable {
                ids.insert(transaction.productID)
            }
        }
        return ids
    }

    /// The products of the store by their id; those it does not return cannot be bought.
    static func products(for ids: [String]) async -> [String: Product] {
        guard !ids.isEmpty else { return [:] }
        do {
            let products = try await Product.products(for: Set(ids))
            return Dictionary(products.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        } catch {
            print("dedicated products error: \(error)")
            return [:]
        }
    }

    /// The order first: its id is the app account token of the purchase, by which the API
    /// knows whose the transaction is and what it is for. The verified transaction is then
    /// posted as the transaction of a plan is, and finished only once the API accepted it.
    static func buy(_ product: Product, order request: DedicatedStoreOrderRequest) async -> DedicatedPurchaseOutcome {
        let order: DedicatedStoreOrder
        switch await DataRepository.shared.createDedicatedStoreOrder(request: request) {
        case .success(let created):
            order = created
        case .failure(let error):
            return .failed(error.message)
        }

        // the product sold changed since it was listed: the order is for another product
        guard order.productId == product.id else {
            return .failed("This has changed since it was listed. Refresh and try again.")
        }

        do {
            let result = try await product.purchase(options: [.appAccountToken(order.orderId)])
            switch result {
            case .success(let verification):
                guard case .verified(let transaction) = verification else {
                    return .failed("The App Store could not verify the purchase.")
                }
                // The App Store answers a purchase of a subscription the Apple Account has
                // already with that subscription's transaction: not this purchase, nothing
                // was bought. It stays as it is, for the listener and the account it is of.
                guard transaction.appAccountToken == order.orderId else {
                    return .alreadySubscribed
                }
                var lastError = ""
                for attempt in 0..<3 {
                    if attempt > 0 {
                        try? await Task.sleep(nanoseconds: 2_000_000_000)
                    }
                    switch await PlanRepository.shared.processTransaction(environment: transaction.environmentString,
                                                                          id: transaction.id) {
                    case .success:
                        await transaction.finish()
                        return .purchased
                    case .failure(let error):
                        lastError = error.message
                    }
                }
                // left unfinished: the listener posts it again when the app next starts
                print("dedicated purchase not confirmed: \(lastError)")
                return .failed("The purchase was made but could not be confirmed yet. It is completed the next time the app is opened.")
            case .userCancelled:
                return .cancelled
            case .pending:
                return .pending
            @unknown default:
                return .failed("The purchase could not be completed.")
            }
        } catch {
            return .failed(error.localizedDescription)
        }
    }

    /// A subscription of the App Store is cancelled and renewed there.
    static func manageSubscriptions() async {
        #if os(iOS)
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        if let scene = scenes.first(where: { $0.activationState == .foregroundActive }) ?? scenes.first {
            do {
                try await AppStore.showManageSubscriptions(in: scene)
                return
            } catch {
                print("manage subscriptions error: \(error)")
            }
        }
        #endif
        guard let url = URL(string: "https://apps.apple.com/account/subscriptions") else { return }
        #if os(iOS)
        await UIApplication.shared.open(url)
        #elseif os(macOS)
        NSWorkspace.shared.open(url)
        #else
        // Apple TV: subscriptions are managed in Settings, there is nothing to open
        _ = url
        #endif
    }
}

/// What stands in a row for its purchase: the button, or why there is none.
private struct DedicatedBuyButton: View {
    /// nil when the store did not return the product
    var product: Product?
    /// the Apple Account has the subscription, though this UpVPN account has no server of it
    var subscribedElsewhere: Bool = false
    /// false until the store answered
    var productsLoaded: Bool
    var subscribed: Bool = false
    var isPurchasing: Bool
    /// a purchase runs, of this row or of another
    var isBusy: Bool
    var buy: (Product) -> Void

    var body: some View {
        if subscribed || subscribedElsewhere {
            Button("Subscribed") {}
                .buttonStyle(.bordered)
                .disabled(true)
        } else if let product = product {
            // a style of its own: a default button would make the whole row of a List its target
            Button {
                buy(product)
            } label: {
                if isPurchasing {
                    ProgressView()
                        #if os(macOS)
                        .controlSize(.small)
                        #endif
                } else {
                    Text("Buy")
                        .fontWeight(.semibold)
                }
            }
            .buttonStyle(.borderedProminent)
            .disabled(isBusy)
        } else if productsLoaded {
            Button("Not available") {}
                .buttonStyle(.bordered)
                .disabled(true)
        } else {
            ProgressView()
                #if os(macOS)
                .controlSize(.small)
                #endif
        }
    }
}

private struct DedicatedPurchaseNoteView: View {
    var note: DedicatedPurchaseNote

    var body: some View {
        Text(note.text)
            .font(.footnote)
            .foregroundColor(note.isError ? .red : .secondary)
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// The dedicated servers the user can buy in the App Store, each a monthly subscription.
struct DedicatedCatalogView: View {

    static let title = "Available Servers"

    /// a server was bought and the user's servers were reloaded: back to them
    var onPurchased: () -> Void = {}

    @EnvironmentObject private var locationViewModel: LocationViewModel

    // nil until the first answer
    @State private var offerings: [DedicatedOffering]? = nil
    @State private var failed = false
    @State private var products: [String: Product] = [:]
    @State private var productsLoaded = false
    // the products the Apple Account is subscribed to
    @State private var subscribedProductIds: Set<String> = []
    // code of the offering being bought
    @State private var purchasing: String? = nil
    // how the last purchase went, under its offering
    @State private var note: DedicatedPurchaseNote? = nil
    @State private var noteCode: String? = nil

    private struct Country: Identifiable {
        var name: String
        var offerings: [DedicatedOffering]
        var id: String { name }
    }

    private var countries: [Country] {
        Dictionary(grouping: offerings ?? [], by: { $0.location.country })
            .map { Country(name: $0.key, offerings: $0.value.sorted { $0.location.city < $1.location.city }) }
            .sorted { $0.name < $1.name }
    }

    var body: some View {
        List {
            if let offerings = offerings, !offerings.isEmpty {
                ForEach(countries) { country in
                    Section(country.name) {
                        ForEach(country.offerings) { offering in
                            DedicatedOfferingView(
                                offering: offering,
                                product: offering.productId.flatMap { products[$0] },
                                productsLoaded: productsLoaded,
                                subscribedElsewhere: !(offering.subscribed ?? false)
                                    && offering.productId.map { subscribedProductIds.contains($0) } ?? false,
                                isPurchasing: purchasing == offering.code,
                                isBusy: purchasing != nil,
                                note: noteCode == offering.code ? note : nil,
                                buy: { product in
                                    Task { await buy(offering, product) }
                                })
                        }
                    }
                }
                Section {
                } footer: {
                    Text("A server is yours alone, with a static IP address.")
                }
            } else {
                Section {
                    placeholder
                        .padding(.vertical, 40)
                }
                .listRowBackground(Color.clear)
            }
        }
        .refreshable {
            await load()
        }
        .task {
            await load()
        }
    }

    @ViewBuilder
    private var placeholder: some View {
        if offerings == nil && !failed {
            ProgressView()
                .frame(maxWidth: .infinity)
        } else if failed {
            DedicatedServersPlaceholder(
                systemImage: "wifi.exclamationmark",
                title: "Couldn't load the servers",
                message: "Check your connection and try again.",
                action: { Task { await load() } }
            )
        } else {
            DedicatedServersPlaceholder(
                systemImage: DedicatedServersView.systemImage,
                title: "No servers available",
                message: "There are no dedicated servers to offer right now."
            )
        }
    }

    private func load() async {
        switch await DataRepository.shared.getDedicatedCatalog() {
        case .success(let offerings):
            self.offerings = offerings
            self.failed = false
            self.products = await DedicatedPurchase.products(for: offerings.compactMap { $0.productId })
            self.subscribedProductIds = await DedicatedPurchase.subscribedProductIds()
            self.productsLoaded = true
        case .failure(let error):
            print("dedicated catalog error: \(error.message)")
            // what was listed stays listed
            self.failed = self.offerings == nil
        }
    }

    private func buy(_ offering: DedicatedOffering, _ product: Product) async {
        guard purchasing == nil else { return }
        purchasing = offering.code
        note = nil
        let outcome = await DedicatedPurchase.buy(product, order: DedicatedStoreOrderRequest(offeringCode: offering.code))
        if case .purchased = outcome {
            // the new server is among them, being set up
            await locationViewModel.refreshDedicatedServers()
            purchasing = nil
            onPurchased()
            return
        }
        purchasing = nil
        note = outcome.note
        noteCode = offering.code
        switch outcome {
        case .failed, .alreadySubscribed:
            // what was refused may no longer be sold, or be subscribed to already
            await load()
        default:
            break
        }
    }
}

struct DedicatedOfferingView: View {
    var offering: DedicatedOffering
    var product: Product?
    var productsLoaded: Bool
    var subscribedElsewhere: Bool = false
    var isPurchasing: Bool
    var isBusy: Bool
    var note: DedicatedPurchaseNote?
    var buy: (Product) -> Void

    private var cityText: String {
        if let stateCode = offering.location.stateCode, !stateCode.isEmpty {
            return "\(offering.location.city), \(stateCode)"
        }
        return offering.location.city
    }

    private var detailText: String {
        let connections = offering.maxConnections == 1 ? "1 connection" : "\(offering.maxConnections) connections"
        return "\(decimalBytes(offering.dataAllowanceBytes)) data · \(connections)"
    }

    private var nameText: String {
        if let cloud = offering.cloud?.name, !cloud.isEmpty {
            return "\(offering.displayName) · \(cloud)"
        }
        return offering.displayName
    }

    /// The price of the store, in the currency of the user's storefront; the price of the API
    /// only until the store answered. None for what the store does not sell.
    private var priceText: String? {
        if let product = product {
            return product.displayPrice
        }
        return productsLoaded ? nil : offering.monthlyPriceText
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: 10) {
                        FlagImage(countryCode: offering.location.countryCode)
                        Text(cityText)
                            .font(.headline)
                    }
                    Text(detailText)
                        .font(.subheadline)
                    Text(nameText)
                        .font(.caption)
                        .foregroundColor(.secondary)
                }
                .accessibilityElement(children: .combine)
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 6) {
                    if let priceText = priceText {
                        (Text(priceText).font(.headline)
                         + Text(" / mo").font(.subheadline).foregroundColor(.secondary))
                            .monospacedDigit()
                    }
                    DedicatedBuyButton(product: product,
                                       subscribedElsewhere: subscribedElsewhere,
                                       productsLoaded: productsLoaded,
                                       subscribed: offering.subscribed ?? false,
                                       isPurchasing: isPurchasing,
                                       isBusy: isBusy,
                                       buy: buy)
                }
                .layoutPriority(1)
            }
            .lineLimit(1)
            if let note = note {
                DedicatedPurchaseNoteView(note: note)
            } else if subscribedElsewhere {
                DedicatedPurchaseNoteView(
                    note: DedicatedPurchaseNote(text: DedicatedPurchase.alreadySubscribedText, isError: false))
            }
        }
        .padding(.vertical, 4)
    }
}

/// The data that can be bought for a server in the App Store, each pack bought once.
struct DedicatedDataPacksView: View {

    static let title = "Add Data"

    var server: DedicatedServer
    /// data was bought and the user's servers were reloaded: back to them
    var onPurchased: () -> Void = {}

    @EnvironmentObject private var locationViewModel: LocationViewModel

    // nil until the first answer
    @State private var packs: [DedicatedDataPack]? = nil
    @State private var failed = false
    @State private var products: [String: Product] = [:]
    @State private var productsLoaded = false
    // id of the pack being bought
    @State private var purchasing: Int? = nil
    @State private var note: DedicatedPurchaseNote? = nil
    @State private var notePack: Int? = nil

    var body: some View {
        List {
            if let packs = packs, !packs.isEmpty {
                Section {
                    ForEach(packs) { pack in
                        row(pack)
                    }
                } header: {
                    Text(server.name)
                } footer: {
                    Text("Added data carries over until it is used or the subscription ends. \(decimalBytes(server.data.usedBytes)) of \(decimalBytes(server.data.limitBytes)) used.")
                }
            } else {
                Section {
                    placeholder
                        .padding(.vertical, 40)
                }
                .listRowBackground(Color.clear)
            }
        }
        .task {
            await load()
        }
    }

    private func row(_ pack: DedicatedDataPack) -> some View {
        let product = pack.productId.flatMap { products[$0] }
        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 12) {
                Text(decimalBytes(pack.bytes))
                    .font(.headline)
                Spacer(minLength: 8)
                if let product = product {
                    Text(product.displayPrice)
                        .font(.subheadline.monospacedDigit())
                        .foregroundColor(.secondary)
                }
                DedicatedBuyButton(product: product,
                                   productsLoaded: productsLoaded,
                                   isPurchasing: purchasing == pack.id,
                                   isBusy: purchasing != nil,
                                   buy: { product in
                                       Task { await buy(pack, product) }
                                   })
            }
            .lineLimit(1)
            if notePack == pack.id, let note = note {
                DedicatedPurchaseNoteView(note: note)
            }
        }
        .padding(.vertical, 4)
    }

    @ViewBuilder
    private var placeholder: some View {
        if packs == nil && !failed {
            ProgressView()
                .frame(maxWidth: .infinity)
        } else if failed {
            DedicatedServersPlaceholder(
                systemImage: "wifi.exclamationmark",
                title: "Couldn't load the data to add",
                message: "Check your connection and try again.",
                action: { Task { await load() } }
            )
        } else {
            DedicatedServersPlaceholder(
                systemImage: "tray",
                title: "No data to add",
                message: "No data can be added in the app right now."
            )
        }
    }

    private func load() async {
        switch await DataRepository.shared.getDedicatedServerDetail(code: server.code) {
        case .success(let detail):
            self.packs = detail.dataPacks.sorted { $0.bytes < $1.bytes }
            self.failed = false
            self.products = await DedicatedPurchase.products(for: detail.dataPacks.compactMap { $0.productId })
            self.productsLoaded = true
        case .failure(let error):
            print("dedicated data packs error: \(error.message)")
            self.failed = self.packs == nil
        }
    }

    private func buy(_ pack: DedicatedDataPack, _ product: Product) async {
        guard purchasing == nil else { return }
        purchasing = pack.id
        note = nil
        let outcome = await DedicatedPurchase.buy(
            product, order: DedicatedStoreOrderRequest(packId: pack.id, serverCode: server.code))
        if case .purchased = outcome {
            // the data of the server is more now
            await locationViewModel.refreshDedicatedServers()
            purchasing = nil
            onPurchased()
            return
        }
        purchasing = nil
        note = outcome.note
        notePack = pack.id
    }
}
