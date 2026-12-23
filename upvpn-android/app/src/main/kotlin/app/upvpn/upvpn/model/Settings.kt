package app.upvpn.upvpn.model

/**
 * IP version of the connection to the VPN server (the WireGuard endpoint).
 * It does not change what is inside the tunnel: a session that has IPv6 carries both
 * IPv4 and IPv6 whichever of the two the server is reached over.
 *
 * [value] is what is stored: it must not change for an entry there is.
 */
enum class EndpointIpVersion(val value: String, val displayName: String) {
    IPV4("ipv4", "IPv4"),
    IPV6("ipv6", "IPv6");

    companion object {
        val DEFAULT = IPV4

        /** [DEFAULT] for a value that is not known, e.g. written by a newer version of the app */
        fun fromValue(value: String?): EndpointIpVersion =
            entries.firstOrNull { it.value == value } ?: DEFAULT
    }
}
