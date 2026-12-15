package in.originstudy.app;
import android.webkit.WebView;
import android.view.ViewGroup;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 36)
public class StartupTest {
    @Test public void launchFromColdStart() {
        try (var controller = Robolectric.buildActivity(MainActivity.class)) {
            MainActivity a = controller.setup().get();
            assertFalse(a.isFinishing());
            ViewGroup content = a.findViewById(android.R.id.content);
            WebView web = (WebView)((ViewGroup)content.getChildAt(0)).getChildAt(0);
            assertEquals("https://appassets.androidplatform.net/",web.getUrl());
            assertNotNull(web.getWebViewClient());
        }
    }
}
