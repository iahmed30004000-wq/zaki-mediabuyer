package app.zaki.task

import android.content.Context
import org.json.JSONObject

/** «وافق» / «ارفض» from the ring: the same site call the web page makes (`POST /api/approvals/<id>`), with the owner's session. Blocking. */
object Decide {
    fun run(c: Context, noticeId: String, approvalId: String, action: String): String {
        return try {
            val r = Net.call("POST", "/api/approvals/" + java.net.URLEncoder.encode(approvalId, "UTF-8"), JSONObject().put("action", action).toString())
            when {
                r.code in 200..299 -> {
                    // the notice is read, so the site stops ringing it again
                    runCatching { Net.call("POST", "/api/notifications/read", JSONObject().put("ids", org.json.JSONArray().put(noticeId)).toString()) }
                    Ring.stop(c, noticeId)
                    if (action == "approve") "تمت الموافقة ✓" else "انرفض ✓"
                }
                r.code == 401 || r.code == 403 -> "افتح التطبيق وسجّل دخول أول"
                r.code == 409 -> { Ring.stop(c, noticeId); "القرار انجاوب من قبل" }
                else -> "ما تنفّذ (${r.code}) — افتح القرار"
            }
        } catch (e: Exception) {
            "ما في اتصال — افتح القرار"
        }
    }
}
