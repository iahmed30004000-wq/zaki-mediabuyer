package app.zaki.task

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.app.NotificationManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

/** The app is the site inside one WebView: the same session (the cookie is kept, so it stays signed in), the same pages. The phone side — the ring, the update — is native. */
class MainActivity : Activity() {
    private var offering = false

    companion object {
        /** «مش هلق»: in memory only, so the next opening of the app asks again. */
        @Volatile var declined = false
    }

    private lateinit var web: WebView
    private var chooser: ValueCallback<Array<Uri>>? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = FrameLayout(this)
        web = WebView(this)
        root.addView(web, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        setContentView(root)
        // the app draws edge to edge: keep the page clear of the status bar, the navigation bar and the keyboard
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        CookieManager.getInstance().setAcceptCookie(true)
        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            userAgentString = "$userAgentString ZakiTaskApp/${BuildConfig.VERSION_NAME}"
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val u = request.url
                if (u.toString().startsWith(BuildConfig.SITE_URL)) return false
                runCatching { startActivity(Intent(Intent.ACTION_VIEW, u)) }
                return true
            }

            override fun onPageFinished(view: WebView, url: String) {
                CookieManager.getInstance().flush()
                // signed in (any page but the login): the phone registers for pushes, at most every 6 hours
                if (url.startsWith(BuildConfig.SITE_URL) && !url.contains("/login")) Push.ensureSoon(applicationContext)
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (!request.isForMainFrame) return
                view.loadDataWithBaseURL(
                    null,
                    "<html dir='rtl'><body style='font-family:sans-serif;text-align:center;padding:48px'><h2>ما في اتصال</h2><p>تأكد من الإنترنت وجرّب كمان مرة.</p><button style='font-size:20px;padding:12px 24px' onclick='history.back();location.reload()'>جرّب كمان مرة</button></body></html>",
                    "text/html",
                    "utf-8",
                    null,
                )
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(view: WebView, cb: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                chooser?.onReceiveValue(null)
                chooser = cb
                return try {
                    startActivityForResult(params.createIntent(), 7)
                    true
                } catch (e: Exception) {
                    chooser = null
                    false
                }
            }
        }

        if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        if (savedInstanceState != null) web.restoreState(savedInstanceState) else load(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        load(intent)
    }

    /** A tap on a notification opens its page; otherwise the site's home. The notice is answered, so the ring stops. */
    private fun load(i: Intent?) {
        val href = i?.getStringExtra(Ring.EXTRA_HREF)
        i?.getStringExtra(Ring.EXTRA_ID)?.let { Ring.stop(this, it) }
        web.loadUrl(BuildConfig.SITE_URL + if (href != null && href.startsWith("/") && !href.startsWith("//")) href else "/")
    }

    override fun onResume() {
        super.onResume()
        // the phone is open: the ring on its screen is answered
        getSystemService(NotificationManager::class.java).activeNotifications.filter { it.notification.category == "call" }.forEach { getSystemService(NotificationManager::class.java).cancel(it.id) }
        if (Build.VERSION.SDK_INT >= 34 && !getSystemService(NotificationManager::class.java).canUseFullScreenIntent()) {
            Toast.makeText(this, "فعّل «الإشعارات بشاشة كاملة» ليرنّ فوق شاشة القفل", Toast.LENGTH_LONG).show()
            runCatching { startActivity(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:$packageName"))) }
        }
        // at every opening (and when it comes back to the front): at most once an hour
        checkUpdate()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == 7) {
            chooser?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data))
            chooser = null
        } else super.onActivityResult(requestCode, resultCode, data)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else super.onBackPressed()
    }

    /** At every opening, at most once an hour: is there a newer build on the repo's releases? One question, then it downloads and opens the installer. */
    private fun checkUpdate() {
        // «لاحقاً» keeps it quiet until the app is opened again (the process starts again); the status screen's button asks anyway (it clears the flag)
        if (declined) return
        if (System.currentTimeMillis() - Prefs.lastUpdateCheck(this) < 3_600_000L) return
        Thread {
            val r = runCatching { Updater.latest() }
            // a look that failed (no network) is tried again in 15 minutes, not after an hour and not at every open
            Prefs.setLastUpdateCheck(applicationContext, if (r.isSuccess) System.currentTimeMillis() else System.currentTimeMillis() - 3_600_000L + 15 * 60_000L)
            val found = r.getOrNull()
            if (found != null) runOnUiThread { offer(found) }
        }.start()
    }

    fun offer(found: Updater.Found) {
        if (isFinishing || offering) return
        offering = true
        AlertDialog.Builder(this)
            .setTitle("في تحديث جديد")
            .setMessage("في تحديث جديد (النسخة ${found.name}) — نزّله؟${if (found.notes.isNotBlank()) "\n${found.notes.take(200)}" else ""}\nالجوال رح يطلب تأكيدك عالتركيب.")
            .setPositiveButton("نزّل وثبّت") { _, _ -> offering = false; updateNow(found) }
            .setNegativeButton("مش هلق") { _, _ -> offering = false; declined = true }
            .setOnCancelListener { offering = false; declined = true }
            .show()
    }

    fun updateNow(found: Updater.Found) {
        val bar = AlertDialog.Builder(this).setTitle("عم ننزّل التحديث…").setMessage("0%").setCancelable(false).show()
        Thread {
            try {
                val apk = Updater.download(applicationContext, found) { p -> runOnUiThread { bar.setMessage("$p%") } }
                runOnUiThread { bar.dismiss(); Updater.install(this, apk) }
            } catch (e: Exception) {
                runOnUiThread { bar.dismiss(); Toast.makeText(this, if (e is IllegalStateException) (e.message ?: "ما نزل التحديث") else "ما نزل التحديث — جرّب كمان مرة", Toast.LENGTH_LONG).show() }
            }
        }.start()
    }
}
