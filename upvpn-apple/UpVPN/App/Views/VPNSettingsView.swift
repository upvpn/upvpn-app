//
//  VPNSettingsView.swift
//  UpVPN
//

import SwiftUI

/// Choice of what the VPN server is reached over, saved as it is changed
struct EndpointIpVersionPicker: View {
    @State private var settings = SettingsStore.load()

    var body: some View {
        Picker("Connect to server over", selection: Binding(
            get: { settings.endpointIpVersion },
            set: { endpointIpVersion in
                settings.endpointIpVersion = endpointIpVersion
                SettingsStore.save(settings)
            }
        )) {
            ForEach(EndpointIpVersion.allCases) { endpointIpVersion in
                Text(endpointIpVersion.displayName).tag(endpointIpVersion)
            }
        }
        .onAppear {
            settings = SettingsStore.load()
        }
    }
}

struct EndpointIpVersionHelp: View {
    var body: some View {
        Text("How the app reaches the VPN server. IPv4 works on nearly every network. Choose IPv6 for a network where IPv4 is absent or poor. A server without IPv6 is reached over IPv4. Applies to the next connection.")
    }
}

struct VPNSettingsView: View {
    var body: some View {
        Form {
            Section {
                EndpointIpVersionPicker()
            } header: {
                Text("Server connection")
            } footer: {
                EndpointIpVersionHelp()
            }
        }
        .modifier(FormModifier())
        .navigationTitle("VPN Settings")
    }
}

#Preview {
    VPNSettingsView()
}
