package in.originstudy.focus;

import android.app.Activity;
import android.os.*;
import android.view.*;
import android.widget.*;
import android.content.*;
import android.provider.Settings;
import android.net.Uri;
import android.webkit.*;
import java.io.*;
import java.util.*;
import org.json.*;

public final class MainActivity extends Activity {
    private WebView web;
    private SharedPreferences prefs;
    private String html;
    private int boot;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        prefs = Device.prefs(this);
        boot = Device.boot(this);
        if (boot < 0 || boot != prefs.getInt("boot", -1)) prefs.edit().clear().apply();
        FrameLayout root = new FrameLayout(this);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        web = new WebView(this);
        root.addView(web);
        setContentView(root);
        WebSettings settings = web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setJavaScriptEnabled(true);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {return true;}
        });
        web.addJavascriptInterface(new Bridge(), "FocusDevice");
        try (InputStream in = getAssets().open("index.html"); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf,0,n);
            html = out.toString("UTF-8");
        } catch (IOException e) {finish();return;}
        display(getIntent());
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (Intent.ACTION_VIEW.equals(intent.getAction())) display(intent);
    }

    // Links may suggest a duration and role. Only an explicit tap can start a session.
    private void display(Intent intent) {
        Uri uri = intent.getData();
        if (Intent.ACTION_VIEW.equals(intent.getAction()) && uri!=null && "originstudy".equals(uri.getScheme())
                && "focus".equals(uri.getHost())) {
            try {
                JSONObject s = new JSONObject(prefs.getString("session","{}"));
                if (s.optString("id").isEmpty()) {
                    int minutes = Integer.parseInt(uri.getQueryParameter("minutes"));
                    if (minutes>=1 && minutes<=FocusRules.MAX) {
                        s.put("minutes", minutes);
                        s.put("role","interview".equals(uri.getQueryParameter("role"))?"interview":"student");
                        s.put("mode","watch".equals(uri.getQueryParameter("mode"))?"watch":"timer");
                        prefs.edit().putInt("boot",boot).putString("session",s.toString()).apply();
                    }
                }
            } catch (JSONException | NumberFormatException ignored) {}
        }
        web.loadDataWithBaseURL("https://originstudy.invalid/",html,"text/html","UTF-8",null);
    }

    @Override protected void onDestroy() {
        if (web!=null) {web.removeJavascriptInterface("FocusDevice");web.destroy();}
        super.onDestroy();
    }

    public final class Bridge {
        private Set<String> visible;
        @JavascriptInterface public long now() {return SystemClock.elapsedRealtime();}
        @JavascriptInterface public boolean connected() {return FocusService.connected;}
        @JavascriptInterface public int hits() {return prefs.getInt("hits",0);}
        @JavascriptInterface public String read() {return prefs.getString("session","{}");}
        @JavascriptInterface public void copy(String text) {
            runOnUiThread(()->getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("OriginStudy session",text)));
        }
        @JavascriptInterface public void settings() {
            runOnUiThread(()->{
                try {startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));}
                catch (ActivityNotFoundException e) {Toast.makeText(MainActivity.this, "Open Accessibility in Settings", Toast.LENGTH_LONG).show();}
            });
        }

        @JavascriptInterface public String apps() {
            Map<String,String> labels = Device.apps(MainActivity.this);
            visible = labels.keySet();
            ArrayList<String> ids = new ArrayList<>(visible);
            Collections.sort(ids,(a,b)->labels.get(a).compareToIgnoreCase(labels.get(b)));
            JSONArray list = new JSONArray();
            try {
                for(String id:ids) list.put(new JSONObject().put("id",id).put("name",labels.get(id)));
            } catch (JSONException ignored) {}
            return list.toString();
        }

        @JavascriptInterface public boolean store(String raw) {
            try {
                JSONObject s = new JSONObject(raw);
                String rule = s.getString("rule");
                long start = s.getLong("started");
                long end = FocusRules.deadline(start,s.getLong("elapsed"),"watch".equals(s.getString("mode")),s.getInt("minutes"));
                Set<String> targets = Collections.emptySet();
                if (start>0 && !"off".equals(rule)) {
                    if (!connected() || visible==null || !FocusRules.running(boot,boot,start,end,now())) return false;
                    Set<String> selected = new HashSet<>();
                    JSONArray ids = s.getJSONArray(rule);
                    for (int i=0;i<ids.length();i++) selected.add(ids.getString(i));
                    targets = FocusRules.blocked(visible,Device.essential(MainActivity.this),rule,selected);
                    if (targets.isEmpty()) return false;
                }
                SharedPreferences.Editor edit = prefs.edit().putString("session",raw).putInt("boot",boot)
                    .putLong("start",start).putLong("end",end).putStringSet("targets",targets);
                if (!s.optString("id").equals(new JSONObject(read()).optString("id"))) edit.putInt("hits",0);
                edit.apply();
                return true;
            } catch (JSONException e) {return false;}
        }
    }
}
