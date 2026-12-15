package `in`.originstudy.app.focus

import android.app.Activity
import android.content.*
import android.os.SystemClock
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject

class FocusBridge(private val activity: Activity) {
    private val prefs = Device.prefs(activity)
    private val boot = Device.boot(activity)
    private var visible = emptySet<String>()

    init {
        if (boot < 0 || prefs.getInt("boot", -1) != boot) prefs.edit().clear().apply()
    }

    @JavascriptInterface fun now() = SystemClock.elapsedRealtime()
    @JavascriptInterface fun connected() = FocusService.connected
    @JavascriptInterface fun hits() = prefs.getInt("hits", 0)
    @JavascriptInterface fun read() = prefs.getString("session", "{}") ?: "{}"
    @JavascriptInterface fun copy(text: String) = activity.runOnUiThread {
        activity.getSystemService(ClipboardManager::class.java)
            .setPrimaryClip(ClipData.newPlainText("OriginStudy", text))
    }
    @JavascriptInterface fun settings() = openAccessibilitySettings()
    @JavascriptInterface fun openAccessibilitySettings() = activity.runOnUiThread {
        try {
            activity.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(activity, "Open Accessibility in Settings", Toast.LENGTH_LONG).show()
        }
    }

    @JavascriptInterface fun apps(): String {
        val labels = Device.apps(activity)
        visible = labels.keys
        return JSONArray(labels.entries.sortedBy { it.value.lowercase() }.map {
            JSONObject().put("id", it.key).put("name", it.value)
        }).toString()
    }

    @JavascriptInterface fun startSession(json: String) = store(json)

    // Local escape even if the learning server is unavailable.
    @JavascriptInterface fun stopSession() {
        prefs.edit().remove("session").remove("targets").remove("start").remove("end").remove("hits").apply()
    }

    @JavascriptInterface fun store(json: String): Boolean {
        return try {
            val s = JSONObject(json)
            val rule = s.getString("rule")
            val start = s.getLong("started")
            val end = FocusRules.deadline(start, s.getLong("elapsed"), s.getString("mode") == "watch", s.getInt("minutes"))
            var targets = emptySet<String>()
            if (start > 0 && rule != "off") {
                if (!connected() || !FocusRules.running(boot, boot, start, end, now())) return false
                val ids = s.getJSONArray(rule)
                val selected = (0 until ids.length()).map { ids.getString(it) }.toSet()
                targets = FocusRules.blocked(visible, Device.essential(activity), rule, selected)
                if (targets.isEmpty()) return false
            }
            val edit = prefs.edit().putString("session", json).putInt("boot", boot)
                .putLong("start", start).putLong("end", end).putStringSet("targets", targets)
            if (s.optString("id") != JSONObject(read()).optString("id")) edit.putInt("hits", 0)
            edit.apply()
            true
        } catch (_: Exception) { false }
    }
}
