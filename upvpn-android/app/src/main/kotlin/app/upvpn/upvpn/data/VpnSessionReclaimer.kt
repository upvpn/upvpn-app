package app.upvpn.upvpn.data

import android.util.Log
import app.upvpn.upvpn.data.db.VPNDatabase
import kotlinx.coroutines.CoroutineScope

class VpnSessionReclaimer(
    private val vpnDatabase: VPNDatabase,
    private val vpnSessionRepository: VPNSessionRepository
) {
    private val tag = "VPNSessionReclaimer"

    /**
     * [quick]: for the run a new session waits for. Each session is asked to end once, and
     * the run stops at the first that cannot be ended: on a network where requests time out,
     * the sessions left over would otherwise hold up every connect for the timeouts and
     * retries of each. What is left is ended another time.
     */
    suspend fun reclaim(scope: CoroutineScope, quick: Boolean = false) {
        Log.i(tag, "Reclaiming")
        // requests to be reclaimed
        val requestIds = vpnDatabase.vpnSessionDao().toReclaim()

        if (requestIds.isEmpty()) {
            Log.i(tag, "No more sessions to reclaim")
        } else {
            for (requestId in requestIds) {
                Log.i(tag, "Reclaiming $requestId")
                val job = vpnSessionRepository.endVpnSession(
                    scope, requestId, "reclaimed", attempts = if (quick) 1 else 3
                )
                job.join()
                if (quick && vpnDatabase.vpnSessionDao().withRequestId(requestId) != null) {
                    Log.i(tag, "Could not reclaim $requestId, leaving the rest for later")
                    return
                }
            }
        }
    }
}
