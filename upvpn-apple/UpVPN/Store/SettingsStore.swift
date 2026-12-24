//
//  SettingsStore.swift
//  UpVPN
//

import Foundation

/// IP version of the connection to the VPN server (the WireGuard endpoint).
/// It does not change what is inside the tunnel: a session that has IPv6 carries
/// both IPv4 and IPv6 whichever of the two the server is reached over.
enum EndpointIpVersion: String, Codable, CaseIterable, Identifiable {
    case ipv4
    case ipv6

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .ipv4: "IPv4"
        case .ipv6: "IPv6"
        }
    }
}

/// Settings of the app, stored as one JSON document.
///
/// To add a setting: add a property with a default and decode it in `init(from:)`
/// falling back to that default. A document written by an older version of the app
/// has no such key, and one written by a newer version may have a value this
/// version does not know: both decode to the default, so no migration is needed.
struct VPNSettings: Codable, Equatable {
    static let currentVersion = 1

    var version: Int = VPNSettings.currentVersion
    var endpointIpVersion: EndpointIpVersion = .ipv4

    init() {}

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        self.version = (try? container.decode(Int.self, forKey: .version)) ?? VPNSettings.currentVersion
        self.endpointIpVersion = (try? container.decode(EndpointIpVersion.self, forKey: .endpointIpVersion)) ?? .ipv4
    }
}

/// Settings are kept in UserDefaults of the app group: written by the app, and read
/// by the network extension when a tunnel starts (the OS can start a tunnel without
/// the app, so settings cannot be handed over in start options).
///
/// None of the settings is a secret, hence these are not in Keychain.
///
/// UserDefault API usage requires privacy manifest (PrivacyInfo.xcprivacy), which
/// declares access to UserDefaults of the app group (1C8F.1).
enum SettingsStore {
    private static let key = "settings"

    private static var userDefaults: UserDefaults {
        if let appGroupId = FileManager.appGroupId, let userDefaults = UserDefaults(suiteName: appGroupId) {
            return userDefaults
        }
        return UserDefaults.standard
    }

    /// Stored settings, or defaults when there are none or they cannot be read
    static func load() -> VPNSettings {
        guard let data = userDefaults.data(forKey: key),
              let settings = try? JSONDecoder().decode(VPNSettings.self, from: data) else {
            return VPNSettings()
        }
        return settings
    }

    static func save(_ settings: VPNSettings) {
        guard let data = try? JSONEncoder().encode(settings) else {
            return
        }
        userDefaults.set(data, forKey: key)
    }
}
