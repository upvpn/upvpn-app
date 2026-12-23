//
//  NetworkPath.swift
//  UpVPN
//

import Foundation
import Network

enum NetworkPath {
    /// Whether the network the device is on can reach IPv6 destinations.
    ///
    /// Asked before a tunnel is up, hence it is about the network and not the tunnel.
    /// Answers true when the network does not report in time: a session over an endpoint
    /// that cannot be reached is better than refusing one that could have worked.
    static func supportsIPv6(timeout: TimeInterval = 2) async -> Bool {
        let monitor = NWPathMonitor()
        let queue = DispatchQueue(label: "app.upvpn.network-path")

        return await withCheckedContinuation { continuation in
            let once = Once()
            let answer: @Sendable (Bool) -> Void = { supported in
                guard once.first() else { return }
                monitor.cancel()
                continuation.resume(returning: supported)
            }

            monitor.pathUpdateHandler = { path in
                answer(path.status != .satisfied || path.supportsIPv6)
            }
            queue.asyncAfter(deadline: .now() + timeout) {
                answer(true)
            }
            monitor.start(queue: queue)
        }
    }
}

/// True for the first caller only. Used on one serial queue, hence no lock.
private final class Once: @unchecked Sendable {
    private var done = false

    func first() -> Bool {
        if done { return false }
        done = true
        return true
    }
}
