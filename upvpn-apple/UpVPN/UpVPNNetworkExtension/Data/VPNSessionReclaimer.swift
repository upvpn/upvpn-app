//
//  VPNSessionReclaimer.swift
//  UpVPN
//
//  Created by Himanshu on 7/24/24.
//

import Foundation
import os.log

class VPNSessionReclaimer {
    // quick: for the run a new session waits for. Each session is asked to end once, and the
    // run stops at the first that cannot be ended: on a network where requests time out, the
    // sessions left over would otherwise hold up every connect (and the disconnect queued
    // behind it) for the timeouts and retries of each. What is left is ended another time.
    func run(deviceUniqueId: UUID, vpnApiService: VPNApiService, quick: Bool = false) async {
        let toReclaim = await VPNSessionStore.shared.sessionsToReclaim()

        if toReclaim.isEmpty {
            return
        }

        for requestId in toReclaim {
            let request = EndSessionApi(requestId: requestId, deviceUniqueId: deviceUniqueId, reason: "reclaimed")
            let result = quick
                ? await vpnApiService.endVpnSessionOnce(request: request)
                : await vpnApiService.endVpnSession(request: request)

            if case .success = result {
                os_log("%{public}@", "reclaimed \(requestId.uuidString)")
                await VPNSessionStore.shared.delete(requestId: requestId)
            } else if quick {
                return
            }
        }
    }
}
