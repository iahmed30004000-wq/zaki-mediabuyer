package app.zaki.task

import android.content.Context
import android.content.SharedPreferences

/** The few things the app remembers on the phone. The login itself lives in the WebView's own cookie store (the site's session, never typed here). */
object Prefs {
    private fun p(c: Context): SharedPreferences = c.applicationContext.getSharedPreferences("zaki", Context.MODE_PRIVATE)

    fun firebase(c: Context): String? = p(c).getString("firebase", null)
    fun setFirebase(c: Context, json: String) = p(c).edit().putString("firebase", json).apply()

    fun pushStatus(c: Context): String = p(c).getString("pushStatus", "لسا ما تسجّل — افتح التطبيق وسجّل دخول") ?: ""
    fun setPushStatus(c: Context, s: String) = p(c).edit().putString("pushStatus", s).apply()

    fun lastRegisterAt(c: Context): Long = p(c).getLong("lastRegisterAt", 0L)
    fun setLastRegisterAt(c: Context, t: Long) = p(c).edit().putLong("lastRegisterAt", t).apply()

    fun lastUpdateCheck(c: Context): Long = p(c).getLong("lastUpdateCheck", 0L)
    fun setLastUpdateCheck(c: Context, t: Long) = p(c).edit().putLong("lastUpdateCheck", t).apply()
}
