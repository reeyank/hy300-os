package app.hy300.os

import android.app.admin.DeviceAdminReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/** Device admin kept for optional force-lock; standby itself now uses the screen-timeout idle path. No other policy is requested. */
class PowerAdminReceiver : DeviceAdminReceiver() {
    override fun onEnabled(context: Context, intent: Intent) {
        Log.i(MainActivity.TAG, "power: device admin enabled")
    }

    override fun onDisabled(context: Context, intent: Intent) {
        Log.i(MainActivity.TAG, "power: device admin disabled")
    }

    override fun onDisableRequested(context: Context, intent: Intent): CharSequence =
        "HY300 OS uses this only to lock the screen; Shut off works without it."
}
