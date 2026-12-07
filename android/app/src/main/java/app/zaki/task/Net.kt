package app.zaki.task

import android.webkit.CookieManager
import java.net.HttpURLConnection
import java.net.URL

/** A call to the site as the signed-in owner: the WebView's cookie plus the site's own Origin (the site refuses a change that does not come from itself). Blocking — never on the main thread. */
object Net {
    data class Resp(val code: Int, val text: String)

    fun call(method: String, path: String, json: String? = null): Resp {
        val conn = URL(BuildConfig.SITE_URL + path).openConnection() as HttpURLConnection
        try {
            conn.requestMethod = method
            conn.connectTimeout = 15_000
            conn.readTimeout = 20_000
            conn.setRequestProperty("Accept", "application/json")
            conn.setRequestProperty("Origin", BuildConfig.SITE_URL)
            CookieManager.getInstance().getCookie(BuildConfig.SITE_URL)?.let { conn.setRequestProperty("Cookie", it) }
            if (json != null) {
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", "application/json")
                conn.outputStream.use { it.write(json.toByteArray()) }
            }
            val code = conn.responseCode
            val stream = if (code in 200..399) conn.inputStream else conn.errorStream
            return Resp(code, stream?.bufferedReader()?.use { it.readText() } ?: "")
        } finally {
            conn.disconnect()
        }
    }
}
