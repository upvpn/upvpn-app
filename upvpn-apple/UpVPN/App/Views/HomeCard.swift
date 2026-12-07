//
//  HomeCard.swift
//  UpVPN
//
//  Created by Himanshu on 7/28/24.
//

import SwiftUI

struct HomeCard: View {
    var tunnelStatus: TunnelStatus
    var start: () -> Void = {}
    var stop: () -> Void = {}

    @EnvironmentObject private var locationViewModel: LocationViewModel

    /// room kept under the switch for the chip of a dedicated server, and as much above the
    /// shield to keep the card centered: on a short card the shield shrinks, the chip never
    /// covers the switch
    private static let chipRoom: CGFloat = 34

    private var dedicatedName: String? {
        guard let selected = locationViewModel.selected, selected.isDedicated else { return nil }
        return selected.dedicatedName ?? ""
    }

    private var isOnBinding: Binding<Bool> {
            Binding(
                get: { self.tunnelStatus.shouldToggleBeOn() },
                set: { newValue in
                    if newValue != self.tunnelStatus.shouldToggleBeOn() {
                        if newValue {
                            self.start()
                        } else {
                            self.stop()
                        }
                    }
                }
            )
        }


    var body: some View {
        VStack {
            Spacer(minLength: dedicatedName == nil ? 0 : Self.chipRoom)
            VStack(spacing: 15) {

                Image(systemName: tunnelStatus.shieldSystemImage())
                    .resizable()
                    .scaledToFit()
                    .frame(minWidth: 50, maxWidth: 100,  minHeight: 50, maxHeight: 100)
                    .font(.headline.weight(.light))

                if !tunnelStatus.isConnected() {
                    Text(tunnelStatus.displayText())
                        .font(.headline)
                        .padding(.bottom, 2).padding(.top, 2)
                        .padding(.trailing, 10)
                        .padding(.leading, 10)
                        .background(
                            Capsule().stroke()
                        )
                }
            }

            //            Spacer()
            HomeCardDivider(tunnelStatus: tunnelStatus)
                .padding(.vertical)
            //            Spacer()

            VStack(spacing: 15) {

                HomeCardLocation(
                    isDisconnectedOrConnected: tunnelStatus.isDisconnectedOrConnected(),
                    isDisconnected: tunnelStatus.isDisconnected())

                Toggle("", isOn: isOnBinding)
                    .labelsHidden()
                    .toggleStyle(.switch)
                    .modifier(VPNToggleEnabled(tunnelStatus: tunnelStatus))
            }
            Spacer(minLength: dedicatedName == nil ? 0 : Self.chipRoom)
        }
        .padding(.vertical, 10)
        .overlay(alignment: .bottom) {
            if let name = dedicatedName {
                DedicatedServerLabel(name: name)
                    .padding(.horizontal)
                    .padding(.bottom, 10)
            }
        }
        .modifier(CardBackground())
        .frame(maxWidth: .infinity)
    }
}

#Preview {
    HomeCard(tunnelStatus: TunnelStatus.connected(Location.default, Date.now))
        .environmentObject(LocationViewModel(dataRepository: DataRepository.shared, isDisconnected: { return true }))
}

// session in progress cannot be ended yet
#Preview {
    HomeCard(tunnelStatus: TunnelStatus.serverRunning(Location.default, Date.now))
        .environmentObject(LocationViewModel(dataRepository: DataRepository.shared, isDisconnected: { return true }))
}

// session in progress can be ended
#Preview {
    HomeCard(tunnelStatus: TunnelStatus.serverRunning(Location.default, Date.distantPast))
        .environmentObject(LocationViewModel(dataRepository: DataRepository.shared, isDisconnected: { return true }))
}
