package app.zaki.task

import android.app.Activity
import android.app.NotificationManager
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

/** «حالة التطبيق» (long-press the icon): the version, the push registration, a test ring, the update, and the phone switches the ring needs. */
class StatusActivity : Activity() {
    private lateinit var info: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(40, 80, 40, 40); layoutDirection = View.LAYOUT_DIRECTION_RTL }
        info = TextView(this).apply { textSize = 16f; setTextColor(Color.BLACK) }
        col.addView(info)
        fun btn(label: String, f: () -> Unit) = col.addView(
            Button(this).apply { text = label; setOnClickListener { f() } },
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { setMargins(0, 16, 0, 0) },
        )
        btn("جرّب الرنّة") { Ring.test(this) }
        btn("سجّل الجهاز للإشعارات من جديد") {
            Toast.makeText(this, "عم نسجّل…", Toast.LENGTH_SHORT).show()
            Thread { Push.ensure(applicationContext); runOnUiThread { refresh() } }.start()
        }
        btn("دوّر على تحديث") {
            Thread {
                val r = runCatching { Updater.latest() }
                val f = r.getOrNull()
                runOnUiThread {
                    if (r.isFailure) Toast.makeText(this, "ما قدرنا نوصل للتحديثات هلق، جرّب كمان شوي", Toast.LENGTH_LONG).show()
                    else if (f == null) Toast.makeText(this, "أنت على آخر نسخة", Toast.LENGTH_LONG).show()
                    else startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP).also { MainActivity.declined = false; Prefs.setLastUpdateCheck(this, 0) })
                }
            }.start()
        }
        btn("إذن الإشعارات بشاشة كاملة") {
            if (Build.VERSION.SDK_INT >= 34) startActivity(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:$packageName")))
            else startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
        }
        btn("استثناء من توفير البطارية") { startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)) }
        btn("افتح الموقع") { startActivity(Intent(this, MainActivity::class.java)) }
        setContentView(ScrollView(this).apply { addView(col) })
        refresh()
    }

    private fun refresh() {
        val nm = getSystemService(NotificationManager::class.java)
        val fullScreen = if (Build.VERSION.SDK_INT >= 34) nm.canUseFullScreenIntent() else true
        val battery = getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(packageName)
        info.text = buildString {
            appendLine("Zaki Tasks ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
            appendLine("الموقع: ${BuildConfig.SITE_URL}")
            appendLine()
            appendLine("الإشعارات: ${if (nm.areNotificationsEnabled()) "مفعّلة ✓" else "مطفية ✗"}")
            appendLine("شاشة كاملة فوق القفل: ${if (fullScreen) "مسموحة ✓" else "ممنوعة ✗"}")
            appendLine("استثناء البطارية: ${if (battery) "نعم ✓" else "لا (ممكن النظام يوقف الرنّة)"}")
            appendLine("تسجيل الجهاز: ${Prefs.pushStatus(this@StatusActivity)}")
        }
        info.gravity = Gravity.START
    }

    override fun onResume() {
        super.onResume()
        refresh()
    }
}
