package app.hy300.os

import android.app.Activity
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.content.Intent

/**
 * Invisible black activity that wakes the projector from standby and puts HY300 OS back on the wall.
 * setTurnScreenOn(true) + setShowWhenLocked(true) is the public API a normal app can use to turn the screen on.
 */
class WakeActivity : Activity() {
    private val handler = Handler(Looper.getMainLooper())

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        }
        Log.i(MainActivity.TAG, "power: WakeActivity started")
    }

    override fun onResume() {
        super.onResume()
        handler.postDelayed({
            if (isFinishing || isDestroyed) return@postDelayed
            try {
                startActivity(
                    Intent(this, MainActivity::class.java).addFlags(
                        Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_SINGLE_TOP,
                    ),
                )
            } catch (e: Exception) {
                Log.w(MainActivity.TAG, "power: launch home failed (${e.javaClass.simpleName}: ${e.message})")
            }
            finish()
        }, WAKE_SETTLE_MS)
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        super.onDestroy()
    }

    companion object {
        private const val WAKE_SETTLE_MS = 120L
    }
}
