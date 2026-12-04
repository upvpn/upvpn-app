//
//  VPNApiService.swift
//  UpVPN
//
//  Created by Himanshu on 7/10/24.
//

import Foundation

protocol VPNApiService {

    func addDevice(request: AddDeviceRequest) async -> Result<AddDeviceResponse, ApiError>

    func signOut() async -> Result<(), ApiError>

    func getLocations() async -> Result<[Location], ApiError>

    func getDedicatedServers() async -> Result<[DedicatedServer], ApiError>
    func getDedicatedCatalog() async -> Result<[DedicatedOffering], ApiError>
    func getDedicatedServerDetail(code: String) async -> Result<DedicatedServerDetail, ApiError>
    func createDedicatedStoreOrder(request: DedicatedStoreOrderRequest) async -> Result<DedicatedStoreOrder, ApiError>

    func newVpnSession(request: NewSession) async -> Result<Accepted, ApiError>

    func getVpnSessionStatus(request: VpnSessionStatusRequest) async -> Result<VpnSessionStatus, ApiError>

    func endVpnSession(request: EndSessionApi) async -> Result<Ended, ApiError>
    func endVpnSessionOnce(request: EndSessionApi) async -> Result<Ended, ApiError>

    func requestCode(onlyEmail: OnlyEmail) async -> Result<(), ApiError>

    func signUp(userCredsWithCode: UserCredentialsWithCode) async -> Result<(), ApiError>

    func ssoAddDevice(request: SsoAddDeviceRequest) async -> Result<AddDeviceResponse, ApiError>

}

protocol PlanApiService {
    func getUserPlan() async -> Result<UserPlan, ApiError>
    func processTransaction(environment: String, id: UInt64) async -> Result<(), ApiError>
}

class DefaultVpnApiService: VPNApiService, PlanApiService {

    static var shared = DefaultVpnApiService()

    private var getAuthToken: () async -> String?

    private init() {
        getAuthToken = {
            guard case .success(let device) = await DeviceStore.getDevice() else {
                return nil
            }
            return device?.token
        }
    }

    private lazy var client: Client  = {
        return Client(baseURL: AppConfig.baseURL, getAuthToken: self.getAuthToken)
    }()

    func addDevice(request: AddDeviceRequest) async -> Result<AddDeviceResponse, ApiError> {
        return await self.client.request("v1/devices", method: .post, body: encodeToData(request))
            .mapError(mapClientError)
    }

    func ssoAddDevice(request: SsoAddDeviceRequest) async -> Result<AddDeviceResponse, ApiError> {
        return await self.client.request("v1/sso/devices", method: .post, body: encodeToData(request))
            .mapError(mapClientError)
    }
    
    func signOut() async -> Result<(), ApiError> {
        let result: Result<Empty, ApiError> = await self.client.request("v1/sign-out", method: .post)
            .mapError(mapClientError)

        return result.map { _ in () }
    }

    func signUp(userCredsWithCode: UserCredentialsWithCode) async -> Result<(), ApiError> {
        let result: Result<Empty, ApiError> = await self.client.request("v1/account", method: .post,
                                                                        body: encodeToData(userCredsWithCode))
            .mapError(mapClientError)
        return result.map { _ in () }
    }

    func requestCode(onlyEmail: OnlyEmail) async -> Result<(), ApiError> {
        let result: Result<Empty, ApiError> = await self.client.request("v1/account/send-code", method: .post,
                                                                        body: encodeToData(onlyEmail))
            .mapError(mapClientError)
        return result.map { _ in () }
    }

    func getLocations() async -> Result<[Location], ApiError> {
        let result: Result<LocationsV2, ApiError> = await self.client.request("v2/locations")
            .mapError(mapClientError)
        return result.map { $0.locations }
    }

    func getDedicatedServers() async -> Result<[DedicatedServer], ApiError> {
        let result: Result<DedicatedServers, ApiError> = await self.client.request("v1/dedicated-servers")
            .mapError(mapClientError)
        return result.map { $0.servers }
    }

    func getDedicatedCatalog() async -> Result<[DedicatedOffering], ApiError> {
        let result: Result<DedicatedCatalog, ApiError> = await self.client.request(
            "v1/dedicated-servers/store-catalog?store=\(DedicatedStore.appStore)")
            .mapError(mapClientError)
        return result.map { $0.offerings }
    }

    func getDedicatedServerDetail(code: String) async -> Result<DedicatedServerDetail, ApiError> {
        return await self.client.request("v1/dedicated-servers/\(code)?store=\(DedicatedStore.appStore)")
            .mapError(mapClientError)
    }

    func createDedicatedStoreOrder(request: DedicatedStoreOrderRequest) async -> Result<DedicatedStoreOrder, ApiError> {
        return await self.client.request("v1/dedicated-servers/store-orders", method: .post,
                                         body: encodeToData(request))
            .mapError(mapClientError)
    }
    
    func newVpnSession(request: NewSession) async -> Result<Accepted, ApiError> {
        // retried when no answer came (a timeout, a dropped connection): the server answers a
        // request id it already accepted with the same session, so asking again is safe
        return await self.client.request("v2/new-vpn-session", method: .post, body: encodeToData(request),
                                         options: RequestOptions(maxRetries: 1, retryDelay: 0.5))
            .mapError(mapClientError)
    }
    
    func getVpnSessionStatus(request: VpnSessionStatusRequest) async -> Result<VpnSessionStatus, ApiError> {
        return await self.client.request("v1/vpn-session-status", method: .post, body: encodeToData(request))
            .mapError(mapClientError)
    }
    
    func endVpnSession(request: EndSessionApi) async -> Result<Ended, ApiError> {
        return await self.client.request("v1/end-vpn-session", method: .post, body: encodeToData(request),
                                         options: RequestOptions(maxRetries: 3, retryDelay: 0.2))
            .mapError(mapClientError)
    }

    // asked once: for the caller that must not wait long and tries again another time
    func endVpnSessionOnce(request: EndSessionApi) async -> Result<Ended, ApiError> {
        return await self.client.request("v1/end-vpn-session", method: .post, body: encodeToData(request),
                                         options: RequestOptions(maxRetries: 0, retryDelay: 0.2))
            .mapError(mapClientError)
    }

    func processTransaction(environment: String, id: UInt64) async -> Result<(), ApiError> {
        let result: Result<Empty, ApiError> = await self.client.request("v1/iap/transaction/\(environment)/\(id)", method: .post)
            .mapError(mapClientError)

        return result.map { _ in () }
    }

    func getUserPlan() async -> Result<UserPlan, ApiError> {
        return await self.client.request("v1/plan/current")
            .mapError(mapClientError)
    }
}
