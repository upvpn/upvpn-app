package app.upvpn.upvpn.model

import kotlinx.serialization.Serializable
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

@Serializable
data class DedicatedServerLocation(
    val city: String = "",
    val state: String? = null,
    val stateCode: String? = null,
    val country: String = "",
    val countryCode: String = "",
)

@Serializable
data class DedicatedServerConnections(
    val used: Int = 0,
    val max: Int = 0,
)

@Serializable
data class DedicatedServerData(
    val usedBytes: Long = 0,
    val limitBytes: Long = 0,
)

@Serializable
data class DedicatedServerPeriod(
    /** when the current period ends and the data allowance renews, ISO 8601 */
    val endsAt: String? = null,
    /** the subscription will not renew: the server ends at [endsAt] */
    val cancelAtPeriodEnd: Boolean = false,
)

/**
 * A server only this user connects to, from `/api/v1/dedicated-servers`. It is rented on
 * the website or, where the app has a store, in the app.
 *
 * Every field but [code] has a default, and [status] is a string rather than an enum, so
 * that a server the API describes in a way this version does not know still decodes: it
 * is then shown as not available instead of failing the whole list.
 */
@Serializable
data class DedicatedServer(
    val code: String,
    val name: String = "",
    val status: String = "",
    val location: DedicatedServerLocation = DedicatedServerLocation(),
    val ipv4: String? = null,
    val connections: DedicatedServerConnections = DedicatedServerConnections(),
    val data: DedicatedServerData = DedicatedServerData(),
    val period: DedicatedServerPeriod = DedicatedServerPeriod(),
    /** who bills the server: `stripe`, `app_store`, `play_store` or `admin` */
    val billingSource: String? = null,
)

@Serializable
data class DedicatedServers(
    val servers: List<DedicatedServer> = listOf(),
)

private const val DEDICATED_SERVER_ACTIVE = "active"

fun DedicatedServer.displayName(): String = name.ifBlank { code }

fun DedicatedServer.isOutOfData(): Boolean = data.usedBytes >= data.limitBytes

fun DedicatedServer.isFull(): Boolean = connections.used >= connections.max

/** Why a session cannot be started on this server now, null when it can. */
fun DedicatedServer.notConnectableReason(): String? = when (status) {
    DEDICATED_SERVER_ACTIVE -> when {
        isOutOfData() -> prettyDate(period.endsAt)?.let { "Out of data until $it" }
            ?: "Out of data"

        isFull() -> "All ${connections.max} connections are in use"
        else -> null
    }

    "provisioning" -> "Still being set up"
    "pending_payment" -> "Waiting for the payment"
    "past_due" -> "Paused: the payment failed"
    "failed" -> "Not ready yet"
    "terminating" -> "Being shut down"
    else -> "Not available"
}

fun DedicatedServer.isConnectable(): Boolean = notConnectableReason() == null

fun DedicatedServer.isActive(): Boolean = status == DEDICATED_SERVER_ACTIVE

enum class DedicatedServerProblemKind {
    /** passes on its own: being set up, all connections in use */
    Waiting,

    /** needs the user: out of data, the payment failed */
    Blocking,
}

data class DedicatedServerProblem(val text: String, val kind: DedicatedServerProblemKind)

/** What the card of a server says when the server cannot be used now, null when it can. */
fun DedicatedServer.problem(): DedicatedServerProblem? {
    val reason = notConnectableReason() ?: return null
    val waiting = when (status) {
        "provisioning", "pending_payment", "terminating" -> true
        DEDICATED_SERVER_ACTIVE -> isOutOfData().not() && isFull()
        else -> false
    }
    return DedicatedServerProblem(
        reason,
        if (waiting) DedicatedServerProblemKind.Waiting else DedicatedServerProblemKind.Blocking
    )
}

/**
 * Whether this server can remain the selected one. A full server can: its connections
 * come and go (one is freed a few seconds after a session of this device ends), and the
 * API says so when a session is requested while it is still full.
 */
fun DedicatedServer.canStaySelected(): Boolean =
    status == DEDICATED_SERVER_ACTIVE && isOutOfData().not()

/**
 * The server as a location, which is what gets selected and connected to: a session on a
 * dedicated server is requested with the server code in place of a location code.
 */
fun DedicatedServer.toLocation(): Location = Location(
    code = code,
    country = location.country,
    countryCode = location.countryCode,
    city = location.city,
    cityCode = "",
    state = location.state,
    stateCode = location.stateCode,
    // the server is already running
    estimate = 0,
    dedicatedName = displayName(),
)

/** "City, Country", with the state code where locations show one. */
fun DedicatedServer.locationText(): String =
    listOf(toLocation().displayText(), location.country)
        .filter { it.isNotBlank() }
        .joinToString(", ")

fun DedicatedServer.connectionsText(): String =
    "${connections.used} of ${connections.max} in use"

fun DedicatedServer.dataText(): String =
    "${data.usedBytes.prettyBytes()} of ${data.limitBytes.prettyBytes()}"

fun DedicatedServer.dataUsedFraction(): Float =
    if (data.limitBytes <= 0) 1f
    else (data.usedBytes.toDouble() / data.limitBytes).toFloat().coerceIn(0f, 1f)

enum class DedicatedDataLevel { Normal, Low, Out }

/** How the data bar is coloured: a warning from 80% used, an error when nothing is left. */
fun DedicatedServer.dataLevel(): DedicatedDataLevel = when {
    isOutOfData() -> DedicatedDataLevel.Out
    data.usedBytes.toDouble() >= 0.8 * data.limitBytes -> DedicatedDataLevel.Low
    else -> DedicatedDataLevel.Normal
}

/** "Period ends Dec 14", or "Ends Dec 14" for a server which will not renew. */
fun DedicatedServer.periodText(zone: ZoneId = ZoneId.systemDefault()): String? {
    val date = parseInstant(period.endsAt)
        ?.let { DateTimeFormatter.ofPattern("MMM d", Locale.getDefault()).withZone(zone).format(it) }
        ?: return null
    return if (period.cancelAtPeriodEnd) "Ends $date" else "Period ends $date"
}

/** Whether the subscription of this server is managed (cancelled) in Google Play. */
fun DedicatedServer.isBilledByPlayStore(): Boolean = billingSource == STORE_PLAY

// decimal units (1 GB is 1,000,000,000 bytes), as the allowance of a server is sold
fun Long.prettyBytes(): String {
    val units = listOf("B", "KB", "MB", "GB", "TB")
    var value = this.coerceAtLeast(0).toDouble()
    var unit = 0
    while (value >= 1000 && unit < units.lastIndex) {
        value /= 1000
        unit += 1
    }
    val number = if (value >= 100) {
        "%.0f".format(Locale.US, value)
    } else {
        "%.1f".format(Locale.US, value).removeSuffix(".0")
    }
    return "$number ${units[unit]}"
}

private fun parseInstant(iso: String?): Instant? {
    iso ?: return null
    return runCatching { OffsetDateTime.parse(iso).toInstant() }.getOrNull()
        ?: runCatching { Instant.parse(iso) }.getOrNull()
}

private fun prettyDate(iso: String?): String? {
    val instant = parseInstant(iso) ?: return null
    return DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM)
        .withZone(ZoneId.systemDefault())
        .format(instant)
}
