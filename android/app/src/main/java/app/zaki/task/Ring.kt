package app.zaki.task

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import androidx.core.app.NotificationCompat
import androidx.core.app.Person

/**
 * The call-style ring. What rings (the tone, the vibration) is what the site sent from the owner's setting `notify.ring`; the site also rings again every X minutes, Y times, until the notice is opened.
 * One ring here lasts at most [RING_MAX_MS] so a phone left alone does not ring forever — the site's repeat is what brings it back.
 */
object Ring {
    const val RING_MAX_MS = 60_000L
    private const val GENERAL = "general"

    const val EXTRA_ID = "id"
    const val EXTRA_TITLE = "title"
    const val EXTRA_BODY = "body"
    const val EXTRA_HREF = "href"
    const val ACT_OPEN = "app.zaki.task.OPEN"
    const val ACT_APPROVE = "app.zaki.task.APPROVE"
    const val ACT_REJECT = "app.zaki.task.REJECT"

    fun notifId(id: String): Int = id.hashCode()

    /** The approval's id out of the notice's link `/inbox/approval:<id>`, or null for any other notice. */
    fun approvalOf(href: String?): String? {
        val m = Regex("/inbox/(?:approval:|approval%3A)([^/?#]+)", RegexOption.IGNORE_CASE).find(href ?: "") ?: return null
        return Uri.decode(m.groupValues[1])
    }

    private fun vibration(s: String?): LongArray {
        val v = s?.split(",")?.mapNotNull { it.trim().toLongOrNull() }.orEmpty()
        return if (v.isEmpty()) longArrayOf(0, 800, 300, 800, 300, 800) else (listOf(0L) + v).toLongArray()
    }

    private fun ringChannel(c: Context, tone: String?, vibrate: String?, silent: Boolean): String {
        val nm = c.getSystemService(NotificationManager::class.java)
        val mute = silent || tone == "none"
        val id = "ring-${if (mute) "mute" else "tone"}-${(vibrate ?: "").hashCode()}"
        // one channel per sound + vibration (a channel's sound cannot change after it is made): the ones the owner left behind are removed
        nm.notificationChannels.filter { it.id.startsWith("ring-") && it.id != id }.forEach { nm.deleteNotificationChannel(it.id) }
        if (nm.getNotificationChannel(id) == null) {
            val ch = NotificationChannel(id, "رنّة القرار الأحمر", NotificationManager.IMPORTANCE_HIGH)
            ch.description = "بيرنّ متل المكالمة لما في قرار أحمر"
            ch.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            ch.enableVibration(true)
            ch.vibrationPattern = vibration(vibrate)
            if (mute) ch.setSound(null, null)
            else ch.setSound(
                RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
                AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build(),
            )
            nm.createNotificationChannel(ch)
        }
        return id
    }

    private fun generalChannel(c: Context): String {
        val nm = c.getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(GENERAL) == null) nm.createNotificationChannel(NotificationChannel(GENERAL, "الإشعارات", NotificationManager.IMPORTANCE_DEFAULT))
        return GENERAL
    }

    private fun flags() = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE

    private fun openIntent(c: Context, d: Map<String, String>, requestCode: Int): PendingIntent {
        val i = Intent(c, MainActivity::class.java).setAction(ACT_OPEN).putExtra(EXTRA_HREF, d["href"]).putExtra(EXTRA_ID, d["id"]).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        return PendingIntent.getActivity(c, requestCode, i, flags())
    }

    private fun receiverIntent(c: Context, action: String, d: Map<String, String>, requestCode: Int): PendingIntent {
        val i = Intent(c, ActionReceiver::class.java).setAction(action).putExtra(EXTRA_ID, d["id"]).putExtra(EXTRA_HREF, d["href"])
        return PendingIntent.getBroadcast(c, requestCode, i, flags())
    }

    /** An ordinary notice: a normal notification that opens the site at its page. */
    fun plain(c: Context, d: Map<String, String>) {
        val id = d["id"] ?: return
        val n = NotificationCompat.Builder(c, generalChannel(c))
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle(d["title"])
            .setContentText(d["body"])
            .setStyle(NotificationCompat.BigTextStyle().bigText(d["body"]))
            .setAutoCancel(true)
            .setContentIntent(openIntent(c, d, notifId(id)))
            .build()
        c.getSystemService(NotificationManager::class.java).notify(notifId(id), n)
    }

    /** A red decision: a full-screen incoming-call notification with «شوف» · «وافق» · «ارفض», sounding and vibrating until it is answered. */
    fun show(c: Context, d: Map<String, String>) {
        val id = d["id"] ?: return
        val nid = notifId(id)
        val approval = approvalOf(d["href"])
        val person = Person.Builder().setName(d["title"] ?: "قرار").setImportant(true).build()
        val full = PendingIntent.getActivity(
            c, nid,
            Intent(c, CallActivity::class.java).putExtra(EXTRA_ID, id).putExtra(EXTRA_TITLE, d["title"]).putExtra(EXTRA_BODY, d["body"]).putExtra(EXTRA_HREF, d["href"]).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            flags(),
        )
        val b = NotificationCompat.Builder(c, ringChannel(c, d["tone"], d["vibrate"], d["silent"] == "1"))
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle(d["title"])
            .setContentText(d["body"])
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setTimeoutAfter(RING_MAX_MS)
            .setFullScreenIntent(full, true)
            .setContentIntent(openIntent(c, d, nid))
            .setStyle(NotificationCompat.CallStyle.forIncomingCall(person, receiverIntent(c, ACT_REJECT, d, nid + 1), openIntent(c, d, nid + 2)))
        if (approval != null) {
            // the money is never moved from a locked phone: the answer needs the phone unlocked first
            b.addAction(NotificationCompat.Action.Builder(0, "وافق", receiverIntent(c, ACT_APPROVE, d, nid + 3)).setAuthenticationRequired(true).build())
        }
        val n = b.build()
        // the sound and the vibration go on until the notification is answered (or times out)
        n.flags = n.flags or Notification.FLAG_INSISTENT
        c.getSystemService(NotificationManager::class.java).notify(nid, n)
    }

    fun stop(c: Context, id: String) {
        c.getSystemService(NotificationManager::class.java).cancel(notifId(id))
    }

    /** «جرّب الرنّة» on the status screen: a ring like the real one, with the starting tone and vibration. */
    fun test(c: Context) {
        show(c, mapOf("id" to "test-${System.currentTimeMillis() / 1000}", "title" to "تجربة الرنّة", "body" to "هيك بيرنّ التلفون لما يجي قرار أحمر", "href" to "/inbox", "ring" to "1", "tone" to "default", "vibrate" to "800,300,800,300,800"))
    }

}
