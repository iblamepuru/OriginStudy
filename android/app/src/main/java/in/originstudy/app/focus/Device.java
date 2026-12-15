package in.originstudy.app.focus;

import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.provider.*;
import android.telecom.TelecomManager;
import java.util.*;

final class Device {
    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("focus", Context.MODE_PRIVATE);
    }

    static int boot(Context c) {
        return Settings.Global.getInt(c.getContentResolver(), Settings.Global.BOOT_COUNT, -1);
    }

    static Set<String> essential(Context c) {
        Set<String> keep = new HashSet<>(Arrays.asList(c.getPackageName(), "android",
            "com.android.systemui", "com.android.settings", "com.android.phone",
            "com.android.incallui", "com.android.emergency", "com.android.dialer",
            "com.android.packageinstaller", "com.google.android.packageinstaller",
            "com.android.permissioncontroller", "com.google.android.permissioncontroller",
            "com.google.android.apps.safetyhub", "com.android.deskclock", "com.android.contacts"));
        TelecomManager calls = c.getSystemService(TelecomManager.class);
        if (calls != null) keep.add(calls.getDefaultDialerPackage());
        for (Intent intent : new Intent[]{
                new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME),
                new Intent(Intent.ACTION_DIAL, Uri.parse("tel:")),
                new Intent(Settings.ACTION_SETTINGS), new Intent(AlarmClock.ACTION_SET_ALARM),
                new Intent("android.intent.action.EMERGENCY_ASSISTANCE")}) {
            for (ResolveInfo r : c.getPackageManager().queryIntentActivities(intent, 0))
                keep.add(r.activityInfo.packageName);
        }
        return keep;
    }

    static Map<String,String> apps(Context c) {
        Map<String,String> result = new HashMap<>();
        Set<String> skip = essential(c);
        PackageManager pm = c.getPackageManager();
        Intent intent = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        for (ResolveInfo r : pm.queryIntentActivities(intent, 0)) {
            String pkg = r.activityInfo.packageName;
            if (!skip.contains(pkg) && r.activityInfo.exported)
                result.put(pkg, r.loadLabel(pm).toString());
        }
        return result;
    }
}
