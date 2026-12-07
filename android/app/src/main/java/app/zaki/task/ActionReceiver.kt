package app.zaki.task

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.widget.Toast

/** The notification's buttons «وافق» and «ارفض». */
class ActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getStringExtra(Ring.EXTRA_ID) ?: return
        val approval = Ring.approvalOf(intent.getStringExtra(Ring.EXTRA_HREF))
        val action = when (intent.action) {
            Ring.ACT_APPROVE -> "approve"
            Ring.ACT_REJECT -> "reject"
            else -> return
        }
        if (approval == null) {
            // a notice that is not a decision: «ارفض» just silences it
            Ring.stop(context, id)
            return
        }
        val pending = goAsync()
        val app = context.applicationContext
        Thread {
            val said = Decide.run(app, id, approval, action)
            Handler(Looper.getMainLooper()).post { Toast.makeText(app, said, Toast.LENGTH_LONG).show() }
            pending.finish()
        }.start()
    }
}
