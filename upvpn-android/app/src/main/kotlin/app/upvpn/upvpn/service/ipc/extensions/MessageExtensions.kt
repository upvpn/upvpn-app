package app.upvpn.upvpn.service.ipc.extensions

import android.os.Message
import androidx.core.os.BundleCompat
import app.upvpn.upvpn.service.ipc.Event
import app.upvpn.upvpn.service.ipc.OrchestratorMessage
import app.upvpn.upvpn.service.ipc.Request

private fun <T> Message.convertor(key: String, clazz: Class<T>): T? {
    val bundle = this.data
    bundle.classLoader = clazz.classLoader
    return BundleCompat.getParcelable(bundle, key, clazz)
}

fun Message.toRequest(): Request? =
    this.convertor(REQUEST_KEY, Request::class.java)

fun Message.toEvent(): Event? =
    this.convertor(EVENT_KEY, Event::class.java)

fun Message.toOrchestratorMessage(): OrchestratorMessage? =
    this.convertor(ORCHESTRATOR_KEY, OrchestratorMessage::class.java)

