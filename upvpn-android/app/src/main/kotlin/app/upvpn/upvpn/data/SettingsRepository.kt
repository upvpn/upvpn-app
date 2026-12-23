package app.upvpn.upvpn.data

import app.upvpn.upvpn.data.db.Setting
import app.upvpn.upvpn.data.db.VPNDatabase
import app.upvpn.upvpn.model.EndpointIpVersion
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

/**
 * Settings of the app, in the database: written by the UI and read by the VPN service, which
 * runs in a process of its own.
 *
 * To add a setting: a name here, and a typed getter, flow and setter that fall back to the
 * default for a missing or unknown value. Nothing changes in the database.
 */
interface SettingsRepository {
    suspend fun endpointIpVersion(): EndpointIpVersion
    fun endpointIpVersionFlow(): Flow<EndpointIpVersion>
    suspend fun setEndpointIpVersion(endpointIpVersion: EndpointIpVersion)
}

class DefaultSettingsRepository(private val vpnDatabase: VPNDatabase) : SettingsRepository {

    private companion object {
        const val ENDPOINT_IP_VERSION = "endpoint_ip_version"
    }

    override suspend fun endpointIpVersion(): EndpointIpVersion =
        EndpointIpVersion.fromValue(vpnDatabase.settingDao().get(ENDPOINT_IP_VERSION))

    override fun endpointIpVersionFlow(): Flow<EndpointIpVersion> =
        vpnDatabase.settingDao().observe(ENDPOINT_IP_VERSION).map { EndpointIpVersion.fromValue(it) }

    override suspend fun setEndpointIpVersion(endpointIpVersion: EndpointIpVersion) {
        vpnDatabase.settingDao().set(Setting(ENDPOINT_IP_VERSION, endpointIpVersion.value))
    }
}
