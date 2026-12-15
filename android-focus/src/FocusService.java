package in.originstudy.focus;

import android.accessibilityservice.*;
import android.content.*;
import android.os.*;
import android.view.accessibility.AccessibilityEvent;
import android.widget.Toast;
import java.util.*;

public final class FocusService extends AccessibilityService implements SharedPreferences.OnSharedPreferenceChangeListener {
    static volatile boolean connected;
    private SharedPreferences prefs;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable expire = this::configure;
    private long previous;
    private int boot;
    private Set<String> targets = Collections.emptySet();

    @Override protected void onServiceConnected() {
        super.onServiceConnected();
        prefs = Device.prefs(this);
        boot = Device.boot(this);
        prefs.registerOnSharedPreferenceChangeListener(this);
        configure();
        connected = boot >= 0;
    }

    private boolean active(long now) {
        return prefs != null && FocusRules.running(prefs.getInt("boot",-1), boot,
            prefs.getLong("start",0), prefs.getLong("end",0), now);
    }

    private void configure() {
        handler.removeCallbacks(expire);
        long now = SystemClock.elapsedRealtime();
        targets = new HashSet<>();
        if (active(now)) {
            targets.addAll(prefs.getStringSet("targets", Collections.emptySet()));
            targets.removeAll(Device.essential(this));
            handler.postDelayed(expire, prefs.getLong("end",0)-now);
        }
        AccessibilityServiceInfo info = getServiceInfo();
        if (info == null) return;
        info.packageNames = targets.isEmpty() ? new String[]{getPackageName()} : targets.toArray(new String[0]);
        info.eventTypes = targets.isEmpty() ? 0 : AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED;
        setServiceInfo(info);
    }

    @Override public void onSharedPreferenceChanged(SharedPreferences p,String key) {
        if ("session".equals(key)) configure();
    }

    @Override public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null || event.getEventType()!=AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return;
        long now = SystemClock.elapsedRealtime();
        if (!active(now)) return;
        String id = String.valueOf(event.getPackageName());
        if (!targets.contains(id) || !prefs.getStringSet("targets",Collections.emptySet()).contains(id)) return;
        if (performGlobalAction(GLOBAL_ACTION_HOME)) {
            if (now-previous<550) return;
            previous = now;
            prefs.edit().putInt("hits", Math.min(10000,prefs.getInt("hits",0)+1)).apply();
            Toast.makeText(this, "Focus is on. Pause in OriginStudy Focus to open this app.",Toast.LENGTH_SHORT).show();
        }
    }

    @Override public void onInterrupt() {}
    @Override public boolean onUnbind(Intent intent) {
        connected = false;
        handler.removeCallbacks(expire);
        if (prefs!=null) prefs.unregisterOnSharedPreferenceChangeListener(this);
        return super.onUnbind(intent);
    }
}
