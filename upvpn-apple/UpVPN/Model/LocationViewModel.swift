//
//  LocationViewModel.swift
//  UpVPN
//
//  Created by Himanshu on 7/24/24.
//

import Foundation
import SwiftUI

@MainActor
class LocationViewModel: ObservableObject {

    private static var cannotChangeWhenInProgress = "A VPN session is active. End it to select a location."

    @Published var locations: [Location] = [] {
        didSet {
            self.locationsByCode = Dictionary(self.locations.map { ($0.code, $0) },
                                              uniquingKeysWith: { first, _ in first })
        }
    }
    private var locationsByCode: [String: Location] = [:]
    // When location estimate changes we need a way to identify that
    // and update List view, hence last udpated serves as idenfitifier
    // for list views
    @Published var locationsLastUpdated: Date = Date()
    // most recent is in the end of the list
    @Published var recentLocations: [Location] = []
    // dedicated servers of the user, empty for most users and when they could not be fetched
    @Published var dedicatedServers: [DedicatedServer] = []
    // false until the first answer, of the servers or of an error
    @Published var dedicatedServersLoaded: Bool = false
    // why the last fetch of the servers failed, nil when it did not
    @Published var dedicatedServersError: String? = nil
    @Published var loading: Bool = false
    @Published var selected: Location? = nil

    @Published var locationError: String?

    private var dataRepository: DataRepository
    private var isDisconnected: () -> Bool
    private var delayedDedicatedServersReload: Task<Void, Never>? = nil

    // For iOS 16+ List selection
    var selectionBinding: Binding<Location?> {
            Binding(
                get: { self.selected },
                set: { newValue in
                    Task { @MainActor in
                        guard newValue != self.selected else { return }
                        if self.isDisconnected() {
                            if let location = newValue, self.canSelect(location) {
                                self.selected = location
                            }
                        } else {
                            self.locationError = LocationViewModel.cannotChangeWhenInProgress
                        }
                    }
                }
            )
    }

    init(dataRepository: DataRepository, isDisconnected: @escaping () -> Bool) {
        self.dataRepository = dataRepository
        self.isDisconnected = isDisconnected
    }

    private func updateRecents() {
        self.recentLocations = self.recentLocations.compactMap { recent in
            self.locations.first(where: { $0 == recent })
        }
    }

    /// A dedicated server that cannot be connected to is listed with the reason, never selected.
    private func canSelect(_ location: Location) -> Bool {
        !location.isDedicated || (self.dedicatedServer(for: location)?.isConnectable ?? false)
    }

    /// The location of the same code in the latest list, with its current estimate and
    /// price; the given one when the list has none (a dedicated server, a location no
    /// longer offered).
    func latest(_ location: Location) -> Location {
        self.locationsByCode[location.code] ?? location
    }

    func dedicatedServer(for location: Location) -> DedicatedServer? {
        self.dedicatedServers.first(where: { $0.code == location.code })
    }

    private func reconcileSelected() {
        if let selected = self.selected {
            if selected.isDedicated {
                // not a location of the list: reconciled with the dedicated servers
                return
            }
            if let fresh = self.locations.first(where: { $0 == selected }) {
                // same location from the latest list, to update estimate and price
                self.selected = fresh
            } else if self.isDisconnected() {
                self.selected = self.locations.defaultLocation()
            }
        } else {
            self.selected = self.locations.defaultLocation()
        }
    }

    /// A selected dedicated server that is gone, or that cannot be connected to, makes way
    /// for the default location. One that is only full stays selected: a connection is
    /// freed a few seconds after a session ends, and the API refuses a session meanwhile.
    private func reconcileSelectedDedicated() {
        guard let selected = self.selected, selected.isDedicated else { return }
        if let server = self.dedicatedServer(for: selected) {
            let usable = server.status == .active && !server.isOutOfData
            if usable || !self.isDisconnected() {
                // same server from the latest list, to update its name
                self.selected = server.asLocation()
                return
            }
        }
        if self.isDisconnected() {
            self.selected = self.locations.defaultLocation()
        }
    }

    func reloadDedicatedServers() {
        Task {
            await self.refreshDedicatedServers()
        }
    }

    /// Returns once the servers are fetched, for pull to refresh.
    func refreshDedicatedServers() async {
        switch await self.dataRepository.getDedicatedServers() {
        case .success(let servers):
            self.dedicatedServers = servers
            self.dedicatedServersError = nil
        case .failure(let error):
            // the last known servers are kept: none when they were never fetched
            print("dedicated servers error: \(error.message)")
            self.dedicatedServersError = error.message
        }
        self.dedicatedServersLoaded = true
        self.reconcileSelectedDedicated()
    }

    /// The user signed out: the servers are those of the signed in user.
    func clearDedicatedServers() {
        self.delayedDedicatedServersReload?.cancel()
        self.dedicatedServers = []
        self.dedicatedServersLoaded = false
        self.dedicatedServersError = nil
        self.reconcileSelectedDedicated()
    }

    /// A VPN session started: for a user with dedicated servers, a connection of one may
    /// now be in use.
    func onSessionStarted() {
        guard !self.dedicatedServers.isEmpty || (self.selected?.isDedicated ?? false) else { return }
        self.reloadDedicatedServers()
    }

    func reload() {
        Task {
            await self.fetch()
        }
    }

    /// Returns once the locations and the dedicated servers are fetched, for pull to
    /// refresh: the refresh indicator stays for as long as this is awaited.
    func refresh() async {
        // SwiftUI cancels the task of a refresh when the view goes away or is updated
        // under it. A task of its own is not cancelled with it: a cancelled fetch would
        // drop the locations of the API and report the dedicated servers as failed.
        await Task {
            await self.fetch()
        }.value
    }

    private func fetch() async {
        self.loading = true
        async let dedicatedServers: Void = self.refreshDedicatedServers()

        let stream = await DataRepository.shared.getLocations()
        for await locations in stream {
            if !locations.isEmpty {
                self.locations = locations
                self.reconcileSelected()
                // upon fetching new locations
                self.updateRecents()
                self.locationsLastUpdated = Date()
                self.loading = false
            }
        }
        self.loading = false

        await dedicatedServers
    }

    func reloadRecent() {
        Task {
            let recentLocations = await self.dataRepository.loadRecent()
            await MainActor.run {
                self.recentLocations = recentLocations
            }
        }
    }

    func addRecent(location: Location) {
        // recent locations are looked up in the locations, which a dedicated server is not in
        if location.isDedicated {
            return
        }
        if let index = self.recentLocations.firstIndex(of: location) {
            self.recentLocations.remove(at: index)
        }
        self.recentLocations.append(location)

        Task {
            await self.dataRepository.addRecent(location: location)
        }
    }

    /// A VPN session ended: a selection the API no longer lists, kept while the session
    /// lasted, makes way for the default location so that it cannot be connected to again.
    func onSessionEnded() {
        if !self.dedicatedServers.isEmpty || (self.selected?.isDedicated ?? false) {
            // the connection of the session is freed a few seconds after it ends
            self.delayedDedicatedServersReload?.cancel()
            self.delayedDedicatedServersReload = Task {
                try? await Task.sleep(nanoseconds: 5_000_000_000)
                if Task.isCancelled { return }
                self.reloadDedicatedServers()
            }
        }
        guard let selected = self.selected, !self.locations.isEmpty else { return }
        if selected.isDedicated {
            if self.dedicatedServer(for: selected) == nil {
                self.selected = self.locations.defaultLocation()
            }
        } else if !self.locations.contains(where: { $0 == selected }) {
            self.selected = self.locations.defaultLocation()
        }
    }

    func setSelected(location: Location) {
        if !self.canSelect(location) {
            return
        }
        if self.isDisconnected() {
            self.selected = location
        } else {
            locationError = LocationViewModel.cannotChangeWhenInProgress
        }
    }

    func clearError() {
        self.locationError = nil
    }
}
