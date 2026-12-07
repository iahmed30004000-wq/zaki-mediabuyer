package app.zaki.task

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.core.content.FileProvider
import org.json.JSONArray
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/**
 * The update: the app looks at the repo's GitHub Releases (tags `android-v<N>`, the APK is `zaki-task-<N>.apk`, N = the build number), and when N is newer than this build offers it in one tap.
 * The phone's own installer asks the owner to confirm — the app never installs by itself.
 */
object Updater {
    data class Found(val code: Int, val url: String, val notes: String, val test: Boolean)

    /** The newest release newer than this build, or null. Blocking. */
    fun latest(): Found? {
        val conn = URL("https://api.github.com/repos/${BuildConfig.UPDATE_REPO}/releases?per_page=30").openConnection() as HttpURLConnection
        try {
            conn.connectTimeout = 15_000
            conn.readTimeout = 20_000
            conn.setRequestProperty("Accept", "application/vnd.github+json")
            if (conn.responseCode != 200) return null
            val arr = JSONArray(conn.inputStream.bufferedReader().use { it.readText() })
            var best: Found? = null
            for (i in 0 until arr.length()) {
                val r = arr.getJSONObject(i)
                if (r.optBoolean("draft") || !r.optString("tag_name").startsWith("android-v")) continue
                val assets = r.optJSONArray("assets") ?: continue
                for (k in 0 until assets.length()) {
                    val a = assets.getJSONObject(k)
                    val code = Regex("^zaki-task-(\\d+)\\.apk$").find(a.optString("name"))?.groupValues?.get(1)?.toIntOrNull() ?: continue
                    if (code > BuildConfig.VERSION_CODE && (best == null || code > best.code)) best = Found(code, a.getString("browser_download_url"), r.optString("body"), r.optBoolean("prerelease"))
                }
            }
            return best
        } finally {
            conn.disconnect()
        }
    }

    /** Downloads the APK to the app's cache; `progress` gets 0..100. Blocking. */
    fun download(c: Context, f: Found, progress: (Int) -> Unit): File {
        val dir = File(c.cacheDir, "updates").apply { mkdirs(); listFiles()?.forEach { it.delete() } }
        val out = File(dir, "zaki-task-${f.code}.apk")
        val conn = URL(f.url).openConnection() as HttpURLConnection
        try {
            conn.connectTimeout = 15_000
            conn.readTimeout = 60_000
            conn.instanceFollowRedirects = true
            val total = conn.contentLengthLong
            conn.inputStream.use { input ->
                out.outputStream().use { o ->
                    val buf = ByteArray(64 * 1024)
                    var done = 0L
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        o.write(buf, 0, n)
                        done += n
                        if (total > 0) progress((done * 100 / total).toInt())
                    }
                }
            }
        } finally {
            conn.disconnect()
        }
        return out
    }

    /** Hands the APK to the phone's installer (after the one-time «allow installs from this app» switch). */
    fun install(c: Context, apk: File) {
        if (!c.packageManager.canRequestPackageInstalls()) {
            c.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${c.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            return
        }
        val uri = FileProvider.getUriForFile(c, "${c.packageName}.files", apk)
        c.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}
