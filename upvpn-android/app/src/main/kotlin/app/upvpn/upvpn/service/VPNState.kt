package app.upvpn.upvpn.service

import android.os.Parcelable
import android.os.SystemClock
import app.upvpn.upvpn.model.EndpointIpVersion
import app.upvpn.upvpn.model.Location
import app.upvpn.upvpn.model.ServerReady
import app.upvpn.upvpn.model.VpnSessionStatus
import com.wireguard.config.Config
import com.wireguard.config.InetAddresses
import com.wireguard.config.InetNetwork
import com.wireguard.config.Interface
import com.wireguard.config.Peer
import kotlinx.parcelize.Parcelize
import java.util.UUID

@Parcelize
sealed class VPNState : Parcelable {
    data object Disconnected : VPNState()
    data class Requesting(val location: Location) : VPNState()
    // requestedAt is SystemClock.elapsedRealtime() of when new vpn session was accepted
    data class Accepted(val location: Location, val requestedAt: Long) : VPNState()
    data class ServerCreated(val location: Location, val requestedAt: Long) : VPNState()
    data class ServerRunning(val location: Location, val requestedAt: Long) : VPNState()
    data class ServerReady(val location: Location) : VPNState()
    data class Connecting(val location: Location) : VPNState()
    data class Connected(val location: Location, val time: Long) : VPNState()
    data class Disconnecting(val location: Location) : VPNState()
}

fun VPNState.progress(): Int {
    return when (this) {
        is VPNState.Requesting -> 10
        is VPNState.Accepted -> 25
        is VPNState.ServerCreated -> 50
        is VPNState.ServerRunning -> 75
        is VPNState.ServerReady -> 80
        is VPNState.Connecting -> 95
        is VPNState.Connected -> 100
        is VPNState.Disconnecting,
        is VPNState.Disconnected -> 0
    }
}

sealed class VPNOrchestratorState {
    data object Disconnected : VPNOrchestratorState()
    data class Requesting(val requestId: UUID, val location: Location) : VPNOrchestratorState()
    // requestedAt is stamped once when session is accepted and carried forward as is,
    // so that repeated updates for same status result in equal state
    data class Accepted(
        val location: Location,
        val accepted: app.upvpn.upvpn.model.Accepted,
        val interFace: Interface,
        val requestedAt: Long
    ) :
        VPNOrchestratorState()

    data class ServerCreated(
        val location: Location,
        val serverCreated: app.upvpn.upvpn.model.ServerCreated,
        val interFace: Interface,
        val requestedAt: Long
    ) : VPNOrchestratorState()

    data class ServerRunning(
        val location: Location,
        val serverRunning: app.upvpn.upvpn.model.ServerRunning,
        val interFace: Interface,
        val requestedAt: Long
    ) : VPNOrchestratorState()

    data class ServerReady(
        val location: Location,
        val serverReady: app.upvpn.upvpn.model.ServerReady,
        val config: Config
    ) : VPNOrchestratorState()

    data class Connecting(
        val location: Location,
        val serverReady: app.upvpn.upvpn.model.ServerReady,
        val config: Config
    ) : VPNOrchestratorState()

    data class Connected(
        val location: Location,
        val time: Long,
        val serverReady: app.upvpn.upvpn.model.ServerReady,
        val config: Config
    ) : VPNOrchestratorState()

    data class Disconnecting(val location: Location) : VPNOrchestratorState()

    fun isDisconnected(): Boolean = this is VPNOrchestratorState.Disconnected

    fun isServerReady(): Boolean = this is VPNOrchestratorState.ServerReady

    fun isDisconnectingOrDisconnected(): Boolean = when (this) {
        is VPNOrchestratorState.Disconnected,
        is VPNOrchestratorState.Disconnecting
        -> true

        else -> false
    }

    fun toVPNState(): VPNState {
        return when (this) {
            is Disconnected -> VPNState.Disconnected
            is Requesting -> VPNState.Requesting(this.location)
            is Accepted -> VPNState.Accepted(this.location, this.requestedAt)
            is ServerCreated -> VPNState.ServerCreated(this.location, this.requestedAt)
            is ServerRunning -> VPNState.ServerRunning(this.location, this.requestedAt)
            is ServerReady -> VPNState.ServerReady(this.location)
            is Connecting -> VPNState.Connecting(this.location)
            is Connected -> VPNState.Connected(this.location, this.time)
            is Disconnecting -> VPNState.Disconnecting(this.location)
        }
    }

    // return triple (new orchestrator state, should turn off VPN, request ID of vpn session)
    fun transitionOnDisconnect(): Triple<VPNOrchestratorState, Boolean, UUID?> {
        return when (this) {
            is Disconnected -> Triple(Disconnected, false, null)
            is Requesting -> Triple(Disconnected, false, this.requestId)
            is Accepted -> Triple(Disconnected, false, this.accepted.requestId)
            is ServerCreated -> Triple(Disconnected, false, this.serverCreated.requestId)
            is ServerRunning -> Triple(Disconnected, false, this.serverRunning.requestId)
            is ServerReady -> Triple(Disconnected, false, this.serverReady.requestId)
            // duplicate onDisconnect (previous disconnect would already be in progress)
            is Disconnecting -> Triple(Disconnecting(this.location), false, null)
            is Connecting -> Triple(Disconnecting(this.location), true, this.serverReady.requestId)
            is Connected -> Triple(Disconnecting(this.location), true, this.serverReady.requestId)
        }
    }

    // move state machine of orchestrator state forward only
    fun newStateFromUpdate(
        location: Location,
        status: VpnSessionStatus,
        endpointIpVersion: EndpointIpVersion
    ): VPNOrchestratorState? {
        return when (status) {
            is VpnSessionStatus.Accepted -> {
                when (this is VPNOrchestratorState.Accepted) {
                    true -> this // no update
                    else -> null
                }
            }
            // session failed or ended on server while it was still being setup.
            is VpnSessionStatus.Failed -> {
                when(this) {
                    is Accepted -> Disconnected
                    is ServerCreated -> Disconnected
                    is ServerRunning -> Disconnected
                    else -> null
                }
            }
            is VpnSessionStatus.Ended -> {
                when(this) {
                    is Accepted -> Disconnected
                    is ServerCreated -> Disconnected
                    is ServerRunning -> Disconnected
                    else -> null
                }
            }
            is VpnSessionStatus.ServerCreated -> {
                when (this) {
                    is VPNOrchestratorState.Accepted -> ServerCreated(
                        location,
                        status.content,
                        this.interFace,
                        this.requestedAt
                    )

                    is VPNOrchestratorState.ServerCreated -> this // no update
                    else -> null
                }
            }

            is VpnSessionStatus.ServerRunning -> {
                when (this) {
                    is Accepted -> ServerRunning(
                        location,
                        status.content,
                        this.interFace,
                        this.requestedAt
                    )

                    is ServerCreated -> ServerRunning(
                        location,
                        status.content,
                        this.interFace,
                        this.requestedAt
                    )

                    is ServerRunning -> this // no update
                    else -> null
                }
            }

            is VpnSessionStatus.ServerReady -> {
                when (this) {
                    is Accepted -> {
                        ServerReady(
                            location,
                            status.content,
                            toConfig(this.interFace, status.content, endpointIpVersion)
                        )
                    }

                    is ServerCreated -> {
                        ServerReady(
                            location,
                            status.content,
                            toConfig(this.interFace, status.content, endpointIpVersion)
                        )
                    }

                    is ServerRunning -> {
                        ServerReady(
                            location,
                            status.content,
                            toConfig(this.interFace, status.content, endpointIpVersion)
                        )
                    }

                    is ServerReady -> this // no update
                    else -> null
                }
            }

            else -> null
        }
    }

}

const val DNS_IPV6 = "2606:4700:4700::1111"

/**
 * [interFace] with the IPv6 address of the device and the IPv6 resolver, for a session that
 * has IPv6: without an address the IPv6 traffic routed to the tunnel has nowhere to go.
 * Null for a session that has none, or whose address cannot be parsed.
 */
private fun interfaceWithIpv6(interFace: Interface, serverReady: ServerReady): Interface? {
    val ipv6 = serverReady.ipv6 ?: return null
    return try {
        val builder = Interface.Builder()
            .setKeyPair(interFace.keyPair)
            .addAddresses(interFace.addresses)
            .addAddress(InetNetwork.parse("${ipv6.deviceAddress}/128"))
            .addDnsServers(interFace.dnsServers)
            .addDnsServer(InetAddresses.parse(DNS_IPV6))
            .addDnsSearchDomains(interFace.dnsSearchDomains)
            .excludeApplications(interFace.excludedApplications)
            .includeApplications(interFace.includedApplications)
        if (interFace.mtu.isPresent) builder.setMtu(interFace.mtu.get())
        if (interFace.listenPort.isPresent) builder.setListenPort(interFace.listenPort.get())
        builder.build()
    } catch (e: Exception) {
        null
    }
}

/**
 * [endpointIpVersion] is what the server is reached over. A session that has no IPv6 is
 * reached over IPv4 whatever is asked for.
 */
fun toConfig(
    interFace: Interface,
    serverReady: ServerReady,
    endpointIpVersion: EndpointIpVersion
): Config {
    val interfaceIpv6 = interfaceWithIpv6(interFace, serverReady)

    val peerBuilder = Peer.Builder()
    val ipv6Endpoint = serverReady.ipv6?.endpoint
    val overIpv6 = interfaceIpv6 != null && ipv6Endpoint != null &&
            endpointIpVersion == EndpointIpVersion.IPV6 &&
            try {
                peerBuilder.parseEndpoint(ipv6Endpoint)
                true
            } catch (e: Exception) {
                false
            }
    if (!overIpv6) {
        peerBuilder.parseEndpoint(serverReady.ipv4Endpoint)
    }

    val peer = peerBuilder
        .parsePublicKey(serverReady.publicKey)
        .parseAllowedIPs("0.0.0.0/0, ::0/0")
        .setPersistentKeepalive(25)
        .apply { serverReady.presharedKey?.let { parsePreSharedKey(it) } }
        .build()

    return Config.Builder()
        .setInterface(interfaceIpv6 ?: interFace)
        .addPeer(peer)
        .build()
}


fun VPNOrchestratorState.ServerReady.toConnecting(): VPNOrchestratorState.Connecting {
    return VPNOrchestratorState.Connecting(this.location, this.serverReady, this.config)
}

fun VPNOrchestratorState.Connecting.toConnected(): VPNOrchestratorState.Connected {
    return VPNOrchestratorState.Connected(
        this.location,
        SystemClock.elapsedRealtime(),
        this.serverReady,
        this.config
    )
}
