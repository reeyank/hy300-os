package app.hy300.os

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * Boot/update safety net for the HOME role. The system normally starts MainActivity directly as the default
 * HOME activity because it is directBootAware (so it is eligible while user 0 is still locked). If the firmware
 * ever keeps the stock launcher instead, BOOT_COMPLETED (sent after USER_UNLOCKED) brings HY300 OS to the
 * front once; MY_PACKAGE_REPLACED does the same after an in-place update. Neither runs again until the next
 * boot/update, so this never fights the user opening another app.
 */
class BootHomeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action
        if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        RemoteTokens.ensure(context)
        RemoteService.ensureRunning(context)
        if (MainActivity.current?.isForeground() == true) return
        try {
            val home = Intent(Intent.ACTION_MAIN)
                .addCategory(Intent.CATEGORY_HOME)
                .setClass(context, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            context.startActivity(home)
            Log.i(MainActivity.TAG, "boot: brought HY300 OS home to the front ($action)")
        } catch (e: Exception) {
            Log.w(MainActivity.TAG, "boot: could not bring home to front (${e.message})")
        }
    }
}
