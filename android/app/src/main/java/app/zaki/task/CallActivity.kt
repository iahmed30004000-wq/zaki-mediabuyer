package app.zaki.task

import android.app.Activity
import android.app.KeyguardManager
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast

/** The full-screen ring over the lock screen: what it is, and «شوف» · «وافق» · «ارفض». The sound and vibration are the notification's own and stop when it is answered. */
class CallActivity : Activity() {
    private lateinit var id: String
    private var href: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        id = intent.getStringExtra(Ring.EXTRA_ID) ?: run { finish(); return }
        href = intent.getStringExtra(Ring.EXTRA_HREF)
        val approval = Ring.approvalOf(href)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#0B1F33"))
            setPadding(48, 96, 48, 96)
            layoutDirection = View.LAYOUT_DIRECTION_RTL
        }
        fun text(s: String?, size: Float, bold: Boolean) = TextView(this).apply {
            text = s ?: ""
            textSize = size
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            if (bold) typeface = Typeface.DEFAULT_BOLD
            setPadding(0, 16, 0, 16)
        }
        root.addView(text("Zaki Tasks", 16f, false))
        root.addView(text(intent.getStringExtra(Ring.EXTRA_TITLE), 28f, true))
        root.addView(text(intent.getStringExtra(Ring.EXTRA_BODY), 18f, false))
        root.addView(View(this), LinearLayout.LayoutParams(1, 64))

        fun button(label: String, color: String, onClick: () -> Unit) = Button(this).apply {
            text = label
            textSize = 20f
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.parseColor(color))
            setOnClickListener { onClick() }
        }
        val lp = { LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 168).apply { setMargins(0, 16, 0, 16) } }
        root.addView(button("شوف", "#2E7D32") { open() }, lp())
        if (approval != null) {
            root.addView(button("وافق", "#1565C0") { decide(approval, "approve") }, lp())
        }
        root.addView(button("ارفض", "#C62828") { if (approval != null) decide(approval, "reject") else { Ring.stop(this, id); finish() } }, lp())
        setContentView(root)
    }

    private fun open() {
        Ring.stop(this, id)
        startActivity(Intent(this, MainActivity::class.java).setAction(Ring.ACT_OPEN).putExtra(Ring.EXTRA_HREF, href).putExtra(Ring.EXTRA_ID, id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP))
        finish()
    }

    private fun decide(approval: String, action: String) {
        val go = {
            val app = applicationContext
            Thread {
                val said = Decide.run(app, id, approval, action)
                runOnUiThread {
                    Toast.makeText(app, said, Toast.LENGTH_LONG).show()
                    if (said.endsWith("✓") || said.contains("انجاوب")) finish()
                }
            }.start()
        }
        val km = getSystemService(KeyguardManager::class.java)
        if (action == "approve" && km.isKeyguardLocked) {
            // approving is never done from a locked phone: ask for the unlock first
            km.requestDismissKeyguard(this, object : KeyguardManager.KeyguardDismissCallback() {
                override fun onDismissSucceeded() { go() }
            })
        } else go()
    }
}
