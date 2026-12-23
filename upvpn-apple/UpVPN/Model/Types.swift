//
//  Types.swift
//  UpVPN
//
//  Created by Himanshu on 7/18/24.
//

import Foundation
import WireGuardKit

enum DeviceType: String, Codable {
    case macOS = "macos"
    case ios = "ios"

    static var current: DeviceType {
        #if os(macOS)
        return DeviceType.macOS
        #else
        return DeviceType.ios
        #endif
    }
}


struct DeviceInfo: Codable {
    var name: String
    var version: String
    var arch: String
    var publicKey: String
    var uniqueId: UUID
    var deviceType: DeviceType

    init(from: Device) {
        name = from.name
        version = from.version
        arch = from.arch
        publicKey = PrivateKey(base64Key: from.privateKey)!.publicKey.base64Key
        uniqueId = from.uniqueId
        deviceType = DeviceType.current
    }
}

struct AddDeviceRequest: Codable {
    var userCreds: UserCredentials
    var deviceInfo: DeviceInfo
}

enum SsoProvider: String, Codable {
    case google
    case apple
}

struct SsoCredentials: Codable {
    var provider: SsoProvider
    var idToken: String
}

struct SsoAddDeviceRequest: Codable {
    var ssoCredentials: SsoCredentials
    var deviceInfo: DeviceInfo
}

struct DeviceAddresses: Codable {
    var ipv4Address: String
}

struct AddDeviceResponse: Codable {
    var token: String
    var deviceAddresses: DeviceAddresses
}

struct Empty: Codable {}

struct NewSession : Codable {
    var requestId: UUID
    var deviceUniqueId: UUID
    var locationCode: String
}


struct EndSessionApi : Codable {
    var requestId: UUID
    var deviceUniqueId: UUID
    var vpnSessionUuid: UUID?
    var reason: String
}

struct Accepted : Codable {
    var requestId: UUID
    var vpnSessionUuid: UUID
}

struct ServerCreated : Codable {
    var requestId: UUID
    var vpnSessionUuid: UUID
}

struct ServerRunning : Codable {
    var requestId: UUID
    var vpnSessionUuid: UUID
}

struct Failed : Codable {
    var requestId: UUID
    var vpnSessionUuid: UUID
}

struct ServerReady : Codable {
    var requestId: UUID
    var vpnSessionUuid: UUID
    var publicKey: String
    var ipv4Endpoint: String // todo: native ipv4 data type
    var privateIpv4: String // todo: ip network address type
    var presharedKey: String?
    // absent when the session has no IPv6: its server has no public IPv6 address
    var ipv6: ServerReadyIpv6?
}

// IPv6 of a session, in addition to its IPv4: the addresses for IPv6 inside the tunnel
// and the endpoint to reach the server over IPv6 instead of IPv4
struct ServerReadyIpv6 : Codable {
    var endpoint: String // "[address]:port", same port as ipv4Endpoint
    var deviceAddress: String
    var serverAddress: String
}

struct ClientConnected: Codable {
    var requestId: UUID
    var deviceUniqueId: UUID
    var vpnSessionUuid: UUID
}

struct Ended : Codable {
    var requestId: UUID
    var vpnSessionUuid: UUID
}

struct SessionMeta {
    var requestId: UUID
    var vpnSessionUuid: UUID?
}

struct VpnSessionStatusRequest : Codable {
    var requestId: UUID
    var deviceUniqueId: UUID
    var vpnSessionUuid: UUID
}

enum VpnSessionStatus: Codable {
    case accepted(Accepted)
    case failed(Failed)
    case serverCreated(ServerCreated)
    case serverRunning(ServerRunning)
    case serverReady(ServerReady)
    case clientConnected(ClientConnected)
    case ended(Ended)

    enum CodingKeys: String, CodingKey {
        case type
        case content
    }

    enum StatusType: String, Codable {
        case accepted
        case failed
        case serverCreated
        case serverRunning
        case serverReady
        case clientConnected
        case ended
    }

    init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let type = try container.decode(StatusType.self, forKey: .type)

        switch type {
        case .accepted:
            let accepted = try container.decode(Accepted.self, forKey: .content)
            self = .accepted(accepted)
        case .failed:
            let failed = try container.decode(Failed.self, forKey: .content)
            self = .failed(failed)
        case .serverCreated:
            let serverCreated = try container.decode(ServerCreated.self, forKey: .content)
            self = .serverCreated(serverCreated)
        case .serverRunning:
            let serverRunning = try container.decode(ServerRunning.self, forKey: .content)
            self = .serverRunning(serverRunning)
        case .serverReady:
            let serverReady = try container.decode(ServerReady.self, forKey: .content)
            self = .serverReady(serverReady)
        case .clientConnected:
            let clientConnected = try container.decode(ClientConnected.self, forKey: .content)
            self = .clientConnected(clientConnected)
        case .ended:
            let ended = try container.decode(Ended.self, forKey: .content)
            self = .ended(ended)
        }
    }

    func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)

        switch self {
        case .accepted(let accepted):
            try container.encode(StatusType.accepted, forKey: .type)
            try container.encode(accepted, forKey: .content)
        case .failed(let failed):
            try container.encode(StatusType.failed, forKey: .type)
            try container.encode(failed, forKey: .content)
        case .serverCreated(let serverCreated):
            try container.encode(StatusType.serverCreated, forKey: .type)
            try container.encode(serverCreated, forKey: .content)
        case .serverRunning(let serverRunning):
            try container.encode(StatusType.serverRunning, forKey: .type)
            try container.encode(serverRunning, forKey: .content)
        case .serverReady(let serverReady):
            try container.encode(StatusType.serverReady, forKey: .type)
            try container.encode(serverReady, forKey: .content)
        case .clientConnected(let clientConnected):
            try container.encode(StatusType.clientConnected, forKey: .type)
            try container.encode(clientConnected, forKey: .content)
        case .ended(let ended):
            try container.encode(StatusType.ended, forKey: .type)
            try container.encode(ended, forKey: .content)
        }
    }
}

struct UserPlanPayAsYouGo: Codable {
    var balance: Int32
}

struct UserPlanAnnualSubscription: Codable {
    /// the pay as you go balance in cents, which pays for premium locations
    var balance: Int32
    /// RFC 3339 timestamp of when the subscription started
    var startedAt: String?

    /// `startedAt` as a date, nil when absent or not parseable
    var startedDate: Date? {
        guard let startedAt = startedAt else { return nil }
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = formatter.date(from: startedAt) {
            return date
        }
        formatter.formatOptions = [.withInternetDateTime]
        return formatter.date(from: startedAt)
    }
}

enum UserPlan: Decodable {
    case PayAsYouGo(UserPlanPayAsYouGo)
    case AnnualSubscription(UserPlanAnnualSubscription)

    enum CodingKeys: String, CodingKey {
        case type
        case content
    }

    enum UserPlanType: String, Codable {
        case PayAsYouGo
        case AnnualSubscription
    }


    init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let type = try container.decode(UserPlanType.self, forKey: .type)

        switch type {
        case .PayAsYouGo:
            let payAsYouGo = try container.decode(UserPlanPayAsYouGo.self, forKey: .content)
            self = .PayAsYouGo(payAsYouGo)
        case .AnnualSubscription:
            let annualSubscription = try container.decode(UserPlanAnnualSubscription.self, forKey: .content)
            self = .AnnualSubscription(annualSubscription)
        }
    }

    var displayName: String {
        switch self {
        case .PayAsYouGo: "Pay as you go"
        case .AnnualSubscription: "Yearly"
        }
    }

    /// The pay as you go balance in cents, which every plan carries: it pays for premium locations.
    var balance: Int32 {
        switch self {
        case .PayAsYouGo(let plan): plan.balance
        case .AnnualSubscription(let plan): plan.balance
        }
    }
}
