package app.zaki.task

import android.content.Context
import android.os.Build
import com.google.android.gms.tasks.Tasks
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.TimeUnit

/**
 * The phone's push registration. Firebase starts at run time from the site's public values (`/api/push/config` → `android`), so no key file is built into the app.
 * Then the phone's token goes to the site as a device of kind `fcm_android` (the site sends it a data-only message, which [ZakiMessagingService] turns into a ring).
 */
object Push {
    /** Starts Firebase from what was saved last time (the process may be woken by a message before any screen opens). */
    fun initFromPrefs(c: Context) {
        val raw = Prefs.firebase(c) ?: return
        runCatching { start(c, JSONObject(raw)) }
    }

    private fun start(c: Context, o: JSONObject) {
        if (FirebaseApp.getApps(c).isNotEmpty()) return
        FirebaseApp.initializeApp(
            c,
            FirebaseOptions.Builder()
                .setApiKey(o.getString("apiKey"))
                .setProjectId(o.getString("projectId"))
                .setGcmSenderId(o.getString("messagingSenderId"))
                .setApplicationId(o.getString("appId"))
                .build(),
        )
    }

    /** Registers this phone with the site. Blocking; returns the sentence the status screen shows (also saved). */
    fun ensure(c: Context): String {
        val said = try {
            val cfg = Net.call("GET", "/api/push/config")
            when {
                cfg.code == 401 || cfg.code == 403 -> "سجّل دخول بالتطبيق وبرجع بسجّل الجهاز لحاله"
                cfg.code != 200 -> "الموقع ما رد (${cfg.code})"
                else -> {
                    val j = JSONObject(cfg.text)
                    val android = j.optJSONObject("android")
                    if (android == null) {
                        "الموقع لسا ما ضاف تطبيق الأندرويد لفايربيس (FIREBASE_ANDROID_APP_ID بصفحة الربط)"
                    } else {
                        Prefs.setFirebase(c, android.toString())
                        start(c, android)
                        val token = Tasks.await(FirebaseMessaging.getInstance().token, 30, TimeUnit.SECONDS)
                        val body = JSONObject().put("token", token).put("kind", "fcm_android").put("platform", "android").put("label", Build.MODEL.take(55)).toString()
                        val r = Net.call("POST", "/api/push/devices", body)
                        if (r.code in 200..299) {
                            Prefs.setLastRegisterAt(c, System.currentTimeMillis())
                            "شغّال ✓ " + SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).format(Date())
                        } else {
                            "الموقع ما قبل الجهاز (${r.code})"
                        }
                    }
                }
            }
        } catch (e: Exception) {
            "ما قدرنا نسجّل الجهاز: " + (e.message ?: e.javaClass.simpleName).take(80)
        }
        Prefs.setPushStatus(c, said)
        return said
    }

    /** At most one registration every 6 hours from the screens (a new token registers at once). */
    fun ensureSoon(c: Context) {
        if (System.currentTimeMillis() - Prefs.lastRegisterAt(c) < 6 * 3_600_000L) return
        Thread { ensure(c) }.start()
    }
}
