package app.upvpn.upvpn.service

import android.content.Context
import android.net.ConnectivityManager
import java.net.Inet6Address

/**
 * Whether the network the device is on has IPv6: an address that can reach the internet,
 * and a default route.
 *
 * For before a tunnel is up, hence it is about the network and not the tunnel. Answers true
 * when the network cannot be told: a session over an endpoint that cannot be reached is
 * better than refusing one that could have worked.
 */
fun networkHasIpv6(context: Context): Boolean {
    val connectivityManager =
        context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            ?: return true
    val linkProperties = try {
        connectivityManager.activeNetwork?.let { connectivityManager.getLinkProperties(it) }
    } catch (e: SecurityException) {
        null
    } ?: return true

    // an address alone is not a way out: a default route too
    return linkProperties.linkAddresses.any { isGlobalIpv6(it.address) } &&
            linkProperties.routes.any { it.isDefaultRoute && it.destination.address is Inet6Address }
}

private fun isGlobalIpv6(address: java.net.InetAddress): Boolean {
    if (address !is Inet6Address) return false
    if (address.isLinkLocalAddress || address.isLoopbackAddress || address.isSiteLocalAddress) {
        return false
    }
    // unique local (fc00::/7): of the local network only
    val first = address.address[0].toInt() and 0xff
    return (first and 0xfe) != 0xfc
}
