package app.zaki.task

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class ZakiMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        Thread { Push.ensure(applicationContext) }.start()
    }

    /** The site sends data only: a red decision rings like a call, anything else is an ordinary notification. */
    override fun onMessageReceived(message: RemoteMessage) {
        val d = message.data
        if (d["id"].isNullOrBlank() && d["title"].isNullOrBlank()) return
        if (d["ring"] == "1") Ring.show(applicationContext, d) else Ring.plain(applicationContext, d)
    }
}
