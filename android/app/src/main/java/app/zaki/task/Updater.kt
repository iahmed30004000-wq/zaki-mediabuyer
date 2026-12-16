package app.zaki.task

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * The update: the app reads ONE fixed GitHub release (tag `BuildConfig.UPDATE_TAG`, the same release every build replaces, so the download link never changes). It holds two files: the APK (`UPDATE_APK`)
 * and a small `UPDATE_INFO` (version.json: the build number, its name, the APK's SHA-256 and a note). When the number is newer than this build the app offers it in one tap, downloads it, checks the SHA-256
 * and hands it to the phone's installer, which asks the owner to confirm and refuses an APK signed with a different key. The app never installs by itself.
 */
object Updater {
    data class Found(val code: Int, val name: String, val url: String, val notes: String, val sha256: String)

    private fun base() = "https://github.com/${BuildConfig.UPDATE_REPO}/releases/download/${BuildConfig.UPDATE_TAG}"

    /** The fixed release's version note, when it names a build newer than this one; null otherwise. Blocking. */
    fun latest(): Found? {
        val conn = URL("${base()}/${BuildConfig.UPDATE_INFO}").openConnection() as HttpURLConnection
        try {
            conn.connectTimeout = 15_000
            conn.readTimeout = 20_000
            conn.instanceFollowRedirects = true
            if (conn.responseCode != 200) return null
            val o = JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
            val code = o.optInt("code", 0)
            val sha = o.optString("sha256").lowercase()
            // a note without a number or a checksum is not an update (never install what cannot be checked)
            if (code <= BuildConfig.VERSION_CODE || !Regex("^[0-9a-f]{64}$").matches(sha)) return null
            return Found(code, o.optString("name", "0.1.$code"), "${base()}/${BuildConfig.UPDATE_APK}", o.optString("notes"), sha)
        } finally {
            conn.disconnect()
        }
    }

    /** Downloads the APK to the app's cache; `progress` gets 0..100. Blocking. */
    fun download(c: Context, f: Found, progress: (Int) -> Unit): File {
        val dir = File(c.cacheDir, "updates").apply { mkdirs(); listFiles()?.forEach { it.delete() } }
        val out = File(dir, "zaki-mediabuyer-${f.code}.apk")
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
        // the file must be exactly the one the note describes: a cut or swapped download is deleted, never offered to the installer
        val md = MessageDigest.getInstance("SHA-256")
        out.inputStream().use { i ->
            val buf = ByteArray(64 * 1024)
            while (true) {
                val n = i.read(buf)
                if (n < 0) break
                md.update(buf, 0, n)
            }
        }
        if (md.digest().joinToString("") { "%02x".format(it) } != f.sha256) {
            out.delete()
            throw IllegalStateException("التنزيل مش سليم، جرّب مرة تانية")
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
