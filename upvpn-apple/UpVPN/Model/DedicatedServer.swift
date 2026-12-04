//
//  DedicatedServer.swift
//  UpVPN
//

import Foundation

/// `/api/v1/dedicated-servers` response.
struct DedicatedServers: Decodable {
    var servers: [DedicatedServer]

    enum CodingKeys: String, CodingKey {
        case servers
    }

    /// Lenient: a server this version cannot read is left out instead of failing the whole list.
    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        servers = try container.decode([Lossy].self, forKey: .servers).compactMap { $0.server }
    }

    private struct Lossy: Decodable {
        var server: DedicatedServer?

        init(from decoder: Decoder) throws {
            server = try? DedicatedServer(from: decoder)
        }
    }
}

/// A VPN server only the user connects to, with a static IP, a monthly data allowance and
/// a cap on the devices connected at the same time.
///
/// A session to it is requested as to a location, with its `code` as the location code.
struct DedicatedServer: Decodable, Hashable {

    /// every code of a dedicated server starts with it, no code of a location does
    static let codePrefix = "dedi_"

    enum Status: String, Decodable, Hashable {
        case pendingPayment = "pending_payment"
        case provisioning
        case active
        case pastDue = "past_due"
        case terminating
        case terminated
        case failed
        case unknown

        /// Lenient: a status the API adds later decodes as `unknown`, which cannot be connected to.
        init(from decoder: Decoder) throws {
            let raw = try decoder.singleValueContainer().decode(String.self)
            self = Status(rawValue: raw) ?? .unknown
        }
    }

    struct Place: Decodable, Hashable {
        var city: String
        var state: String?
        var stateCode: String?
        var country: String
        var countryCode: String
        /// the pin of where the server is, for the map
        var geo: Geo?

        enum CodingKeys: String, CodingKey {
            case city, state, stateCode, country, countryCode, geo
        }

        init(from decoder: Decoder) throws {
            let container = try decoder.container(keyedBy: CodingKeys.self)
            city = try container.decode(String.self, forKey: .city)
            state = try container.decodeIfPresent(String.self, forKey: .state)
            stateCode = try container.decodeIfPresent(String.self, forKey: .stateCode)
            country = try container.decode(String.self, forKey: .country)
            countryCode = try container.decode(String.self, forKey: .countryCode)
            geo = try? container.decodeIfPresent(Geo.self, forKey: .geo)
        }
    }

    struct Connections: Decodable, Hashable {
        var used: Int
        var max: Int
    }

    struct DataUsage: Decodable, Hashable {
        var usedBytes: Int64
        var limitBytes: Int64
    }

    let code: String
    var name: String
    var status: Status
    var location: Place
    var ipv4: String?
    var connections: Connections
    var data: DataUsage
    /// when the data allowance is renewed
    var periodEndsAt: Date?
    /// the subscription was cancelled: the server ends with the period instead of renewing
    var cancelAtPeriodEnd: Bool = false
    /// who bills the server ("stripe", "app_store", "play_store", "admin"), nil when not told
    var billingSource: String? = nil
}

extension DedicatedServer {
    enum CodingKeys: String, CodingKey {
        case code, name, status, location, ipv4, connections, data, period, billingSource
    }

    private struct Period: Decodable {
        var endsAt: String?
        var cancelAtPeriodEnd: Bool?
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        code = try container.decode(String.self, forKey: .code)
        name = try container.decode(String.self, forKey: .name)
        status = try container.decode(Status.self, forKey: .status)
        location = try container.decode(Place.self, forKey: .location)
        ipv4 = try? container.decodeIfPresent(String.self, forKey: .ipv4)
        connections = try container.decode(Connections.self, forKey: .connections)
        data = try container.decode(DataUsage.self, forKey: .data)
        let period = try? container.decodeIfPresent(Period.self, forKey: .period)
        periodEndsAt = period?.endsAt.flatMap(Self.parseDate)
        cancelAtPeriodEnd = period?.cancelAtPeriodEnd ?? false
        billingSource = try? container.decodeIfPresent(String.self, forKey: .billingSource)
    }

    /// RFC 3339, with or without fractional seconds.
    private static func parseDate(_ string: String) -> Date? {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = formatter.date(from: string) {
            return date
        }
        formatter.formatOptions = [.withInternetDateTime]
        return formatter.date(from: string)
    }
}

extension DedicatedServer: Identifiable {
    var id: String {
        self.code
    }
}

extension DedicatedServer {

    var isOutOfData: Bool {
        self.data.usedBytes >= self.data.limitBytes
    }

    /// every connection is in use; one is freed a few seconds after its session ends
    var isFull: Bool {
        self.connections.used >= self.connections.max
    }

    var freeConnections: Int {
        Swift.max(0, self.connections.max - self.connections.used)
    }

    /// Why the server cannot be connected to now, nil when it can.
    var unavailableReason: String? {
        switch self.status {
        case .provisioning:
            return "Still being set up"
        case .pendingPayment:
            return "Waiting for the payment"
        case .pastDue:
            return "Paused: the payment failed"
        case .failed:
            return "Not ready yet"
        case .terminating:
            return "Being shut down"
        case .terminated, .unknown:
            return "Not available"
        case .active:
            if self.isOutOfData {
                // a cancelled server gets no new allowance when the period ends
                guard let endsAt = self.periodEndsAt, !self.cancelAtPeriodEnd else {
                    return "Out of data"
                }
                let formatter = DateFormatter()
                formatter.dateStyle = .medium
                formatter.timeStyle = .none
                return "Out of data until \(formatter.string(from: endsAt))"
            }
            if self.isFull {
                return "All \(self.connections.max) connections are in use"
            }
            return nil
        }
    }

    var isConnectable: Bool {
        self.unavailableReason == nil
    }

    /// Billed by the App Store: its subscription is managed there, not on the website.
    var isBilledByAppStore: Bool {
        self.billingSource == DedicatedStore.appStore
    }

    /// The server as the location to select and to start a session to.
    func asLocation() -> Location {
        Location(code: self.code,
                 country: self.location.country,
                 countryCode: self.location.countryCode,
                 city: self.location.city,
                 cityCode: "",
                 state: self.location.state,
                 stateCode: self.location.stateCode,
                 estimate: nil,
                 geo: self.location.geo,
                 dedicatedName: self.name)
    }
}

/// The stores of the API; the Apple apps buy from the App Store only.
enum DedicatedStore {
    static let appStore = "app_store"
}

/// `/api/v1/dedicated-servers/store-catalog` response: the servers the user can buy in a store.
struct DedicatedCatalog: Decodable {
    var offerings: [DedicatedOffering]

    /// Lenient: an offering this version cannot read is left out instead of failing the whole list.
    init(from decoder: Decoder) throws {
        offerings = try decoder.singleValueContainer().decode([Lossy].self).compactMap { $0.offering }
    }

    private struct Lossy: Decodable {
        var offering: DedicatedOffering?

        init(from decoder: Decoder) throws {
            offering = try? DedicatedOffering(from: decoder)
        }
    }
}

/// A dedicated server as the catalog of a store lists it.
struct DedicatedOffering: Decodable, Hashable, Identifiable {

    struct Cloud: Decodable, Hashable {
        var name: String
    }

    let code: String
    var displayName: String
    var cloud: Cloud?
    var location: DedicatedServer.Place
    var monthlyPriceCents: Int
    var currency: String
    var dataAllowanceBytes: Int64
    var maxConnections: Int
    /// the product of the store to buy, never hardcoded: the API decides what is sold
    var productId: String?
    /// the user already has a server of this offering billed by the store, which sells
    /// one subscription per product
    var subscribed: Bool?

    var id: String {
        self.code
    }

    /// "$12" or "$12.50": the cents only when there are some
    var monthlyPriceText: String {
        let formatter = NumberFormatter()
        formatter.numberStyle = .currency
        formatter.currencyCode = self.currency.uppercased()
        formatter.maximumFractionDigits = self.monthlyPriceCents % 100 == 0 ? 0 : 2
        let amount = Double(self.monthlyPriceCents) / 100
        return formatter.string(from: NSNumber(value: amount)) ?? "\(amount) \(self.currency.uppercased())"
    }
}

/// `/api/v1/dedicated-servers/{code}?store=` response, of which the apps read what can be
/// bought for the server.
struct DedicatedServerDetail: Decodable {
    var dataPacks: [DedicatedDataPack]

    enum CodingKeys: String, CodingKey {
        case dataPacks
    }

    /// Lenient: a pack this version cannot read is left out, as is the list when it is missing.
    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let packs = try? container.decodeIfPresent([Lossy].self, forKey: .dataPacks)
        dataPacks = (packs ?? []).compactMap { $0.pack }
    }

    private struct Lossy: Decodable {
        var pack: DedicatedDataPack?

        init(from decoder: Decoder) throws {
            pack = try? DedicatedDataPack(from: decoder)
        }
    }
}

/// Data to add to a server's allowance, bought once.
struct DedicatedDataPack: Decodable, Hashable, Identifiable {
    let id: Int
    var bytes: Int64
    var productId: String?
}

/// `/api/v1/dedicated-servers/store-orders` request, made right before the purchase in the
/// store: for a server (`offeringCode`) or for a data pack of a server (`packId`, `serverCode`).
struct DedicatedStoreOrderRequest: Encodable {
    var store: String = DedicatedStore.appStore
    var offeringCode: String? = nil
    var packId: Int? = nil
    var serverCode: String? = nil
}

/// The order the purchase is made for: its id is the purchase's app account token, by which
/// the API ties the store's transaction to the user and to the server.
struct DedicatedStoreOrder: Decodable {
    var orderId: UUID
    var productId: String
}
