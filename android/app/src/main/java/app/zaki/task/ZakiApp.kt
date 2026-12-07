package app.zaki.task

import android.app.Application

class ZakiApp : Application() {
    override fun onCreate() {
        super.onCreate()
        Push.initFromPrefs(this)
    }
}
