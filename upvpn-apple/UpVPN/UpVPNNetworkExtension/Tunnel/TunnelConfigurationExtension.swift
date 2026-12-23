//
//  TunnelConfigurationExtension.swift
//  UpVPN
//
//  Created by Himanshu on 7/23/24.
//

import Foundation
import WireGuardKit

extension TunnelConfiguration {
    static let dnsIpv6 = "2606:4700:4700::1111"

    /// - Parameter endpointIpVersion: what the server is reached over. A session that has no
    ///   IPv6 is reached over IPv4 whatever is asked for.
    static func from(serverReady: ServerReady,
                     interface: InterfaceConfiguration,
                     endpointIpVersion: EndpointIpVersion) -> TunnelConfiguration {
        var interface = interface
        var endpoint = Endpoint(from: serverReady.ipv4Endpoint)

        // IPv6 inside the tunnel, for a session that has it: without an address the
        // IPv6 traffic routed to the tunnel (::/0 below) has nowhere to go.
        // An address that cannot be parsed leaves the session as one without IPv6.
        if let ipv6 = serverReady.ipv6,
           let deviceAddress = IPAddressRange(from: "\(ipv6.deviceAddress)/128"),
           let dns = DNSServer(from: TunnelConfiguration.dnsIpv6) {
            interface.addresses.append(deviceAddress)
            interface.dns.append(dns)

            if endpointIpVersion == .ipv6, let ipv6Endpoint = Endpoint(from: ipv6.endpoint) {
                endpoint = ipv6Endpoint
            }
        }

        // todo: wild unwrap, todo: allowed IPs?
        var peer = PeerConfiguration(publicKey: PublicKey(base64Key: serverReady.publicKey)!)
        peer.endpoint = endpoint
        peer.allowedIPs = [IPAddressRange(from: "0.0.0.0/0")!, IPAddressRange(from: "::/0")!]
        peer.persistentKeepAlive = 25
        if let presharedKey = serverReady.presharedKey {
            peer.preSharedKey = PreSharedKey(base64Key: presharedKey)
        }

        return TunnelConfiguration(name: "UpVPN", interface: interface, peers: [peer])
    }
}
