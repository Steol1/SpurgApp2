// ESEMPIO DA INSERIRE NEL PROGETTO CAPACITOR ANDROID
// Sostituire il package con quello reale dell'app.
package it.pozzetti.app

import android.os.Bundle
import android.view.KeyEvent
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        // Usiamo solo ACTION_DOWN ed evitiamo l'auto-repeat tenendo premuto il tasto.
        if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
            when (event.keyCode) {
                KeyEvent.KEYCODE_VOLUME_UP -> {
                    sendHardwareAction("PRIMARY")
                    return true
                }
                KeyEvent.KEYCODE_VOLUME_DOWN -> {
                    sendHardwareAction("BACK")
                    return true
                }
                KeyEvent.KEYCODE_CAMERA -> {
                    sendHardwareAction("PRIMARY")
                    return true
                }
            }
        }
        return super.dispatchKeyEvent(event)
    }

    private fun sendHardwareAction(action: String) {
        val js = "window.PozzettiHardware && window.PozzettiHardware.action('" + action + "');"
        bridge.webView.post {
            bridge.webView.evaluateJavascript(js, null)
        }
    }
}
