package it.spurgapp.app

import android.Manifest
import android.content.Intent
import android.os.Bundle
import android.util.Base64
import android.view.KeyEvent
import android.webkit.JavascriptInterface
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.app.ActivityCompat
import com.getcapacitor.BridgeActivity
import java.io.File

class MainActivity : BridgeActivity() {
    private var pendingWhich: String = "before"

    private val cameraLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        if (result.resultCode == RESULT_OK) {
            val path = result.data?.getStringExtra(CameraActivity.EXTRA_PATH)
            if (!path.isNullOrBlank()) {
                val bytes = File(path).readBytes()
                val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
                val js = "window.PozzettiNativeCamera && window.PozzettiNativeCamera.receive(" +
                    jsQuote(pendingWhich) + "," + jsQuote("data:image/jpeg;base64,$b64") + ");"
                bridge.webView.post { bridge.webView.evaluateJavascript(js, null) }
                File(path).delete()
            }
        } else {
            bridge.webView.post {
                bridge.webView.evaluateJavascript(
                    "window.PozzettiNativeCamera && window.PozzettiNativeCamera.cancelled();", null
                )
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        ActivityCompat.requestPermissions(
            this,
            arrayOf(Manifest.permission.CAMERA, Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
            1001
        )
        bridge.webView.addJavascriptInterface(NativeCameraBridge(), "SpurgNativeCamera")
    }

    inner class NativeCameraBridge {
        @JavascriptInterface
        fun open(which: String) {
            runOnUiThread {
                pendingWhich = if (which == "after") "after" else "before"
                cameraLauncher.launch(Intent(this@MainActivity, CameraActivity::class.java))
            }
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
            when (event.keyCode) {
                KeyEvent.KEYCODE_VOLUME_UP, KeyEvent.KEYCODE_CAMERA -> {
                    sendHardwareAction("PRIMARY")
                    return true
                }
                KeyEvent.KEYCODE_VOLUME_DOWN -> {
                    sendHardwareAction("BACK")
                    return true
                }
            }
        }
        return super.dispatchKeyEvent(event)
    }

    private fun sendHardwareAction(action: String) {
        val js = "window.PozzettiHardware && window.PozzettiHardware.action(" + jsQuote(action) + ");"
        bridge.webView.post { bridge.webView.evaluateJavascript(js, null) }
    }

    private fun jsQuote(value: String): String =
        "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\""
}
