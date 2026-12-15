package `in`.originstudy.app

import android.Manifest
import android.app.AlertDialog
import android.content.*
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.*
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.*
import androidx.webkit.WebViewAssetLoader
import `in`.originstudy.app.focus.FocusBridge
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File

class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    private lateinit var bridge: NativeBridge
    private val host = "appassets.androidplatform.net"
    private var waiting: ((Boolean) -> Unit)? = null
    private var upload: ValueCallback<Array<Uri>>? = null
    private var photo: Uri? = null
    private var audio: PermissionRequest? = null
    private val permission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val callback = waiting
        waiting = null
        callback?.invoke(granted)
    }
    private val camera = registerForActivityResult(ActivityResultContracts.TakePicture()) {
        deliver(if (it) photo else null)
    }
    private val files = registerForActivityResult(ActivityResultContracts.OpenDocument()) {
        // A picker cannot grant access back to this app's own private provider.
        deliver(it?.takeIf { uri -> uri.scheme == "content" && uri.authority != "$packageName.files" })
    }

    private fun deliver(uri: Uri?) {
        upload?.onReceiveValue(uri?.let { arrayOf(it) })
        upload = null
        photo = null
    }

    fun ask(name: String, reason: String, result: (Boolean) -> Unit) {
        if (ContextCompat.checkSelfPermission(this,name) == PackageManager.PERMISSION_GRANTED) return result(true)
        if (waiting != null || isFinishing || isDestroyed) return result(false)
        waiting = result
        fun decline() { waiting = null; result(false) }
        AlertDialog.Builder(this).setTitle("OriginStudy").setMessage(reason)
            .setPositiveButton("Continue") { _, _ -> permission.launch(name) }
            .setNegativeButton("Not now") { _, _ -> decline() }
            .setOnCancelListener { decline() }.show()
    }

    fun message(text: String) = Toast.makeText(this, text, Toast.LENGTH_LONG).show()
    fun event(name: String, detail: JSONObject) {
        if (!isDestroyed) web.evaluateJavascript(
            "window.dispatchEvent(new CustomEvent('originnative:$name',{detail:$detail}))", null)
    }

    fun printPage() {
        val printer = getSystemService(android.print.PrintManager::class.java)
        printer.print("OriginStudy", web.createPrintDocumentAdapter("OriginStudy"), null)
    }

    private fun local(u: Uri) = u.scheme == "https" && u.authority == host
    private fun picker(images: Boolean) {
        try {
            files.launch(if (images) arrayOf("image/*") else arrayOf("*/*"))
        } catch (_: ActivityNotFoundException) { deliver(null); message("No file picker is installed.") }
    }

    private fun takePhoto() {
        ask(Manifest.permission.CAMERA,"Take a photo of a printed question. OriginStudy reads the text on this phone.") { ok ->
            if (!ok) { deliver(null); return@ask }
            try {
                val output = File.createTempFile("question-", ".jpg", File(cacheDir,"camera").apply { mkdirs() })
                val uri = FileProvider.getUriForFile(this,"$packageName.files",output)
                photo = uri
                camera.launch(uri)
            } catch (_: Exception) { deliver(null); message("Camera unavailable. Choose an image from Files.") }
        }
    }

    private inner class Chrome : WebChromeClient() {
        override fun onShowFileChooser(view: WebView, cb: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            if (!local(Uri.parse(view.url ?: ""))) return false
            deliver(null)
            upload = cb
            val image = params.acceptTypes.any { it.startsWith("image/") }
            if (image && params.isCaptureEnabled) takePhoto()
            else if (image) AlertDialog.Builder(this@MainActivity).setTitle("Choose a photo")
                .setItems(arrayOf("Camera","Gallery or files")) { _, which -> if (which == 0) takePhoto() else picker(true) }
                .setOnCancelListener { deliver(null) }.show()
            else picker(false)
            return true
        }

        override fun onPermissionRequest(request: PermissionRequest) {
            val mic = PermissionRequest.RESOURCE_AUDIO_CAPTURE
            if (!local(request.origin) || mic !in request.resources || audio != null) return request.deny()
            audio = request
            ask(Manifest.permission.RECORD_AUDIO, "Pocket Lab uses the microphone to measure pitch and amplitude on your phone.") {
                if (audio === request) {
                    audio = null
                    if (it) request.grant(arrayOf(mic)) else request.deny()
                }
            }
        }
        override fun onPermissionRequestCanceled(request: PermissionRequest) {
            if (request === audio) audio = null
        }
    }

    private fun asset(path: String): WebResourceResponse? {
        val file = path.ifEmpty { "index.html" }
        if (file.contains("..") || file.contains('\\') || file.startsWith('/')) return null
        val mime = when (file.substringAfterLast('.')) {
            "js" -> "text/javascript"
            "css" -> "text/css"
            "html" -> "text/html"
            "svg" -> "image/svg+xml"
            "png" -> "image/png"
            "woff2" -> "font/woff2"
            "webmanifest" -> "application/manifest+json"
            else -> "application/octet-stream"
        }
        val input = try { assets.open("web/$file") } catch (_: Exception) { return null }
        val script = if (file == "revision.html") "'unsafe-inline'" else "'wasm-unsafe-eval'"
        val policy = "default-src 'self'; script-src 'self' $script; worker-src 'self' blob:; " +
            "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https: blob: data:; " +
            "media-src 'self' blob:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
        return WebResourceResponse(mime, if (mime.startsWith("text/")) "UTF-8" else null,
            200,"OK",mapOf("Content-Security-Policy" to policy,"X-Content-Type-Options" to "nosniff"),input)
    }

    private inner class Pages : WebViewClient() {
        val loader = WebViewAssetLoader.Builder().addPathHandler("/") { asset(it) }.build()
        private fun denied() = WebResourceResponse("text/plain","UTF-8",404,"Missing",emptyMap(),
            ByteArrayInputStream(byteArrayOf()))

        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            val u = request.url
            if (!local(u)) return if (request.isForMainFrame || u.scheme != "https") denied() else null
            if (u.path?.startsWith("/_local/") == true && !request.isForMainFrame)
                return bridge.receive(u.lastPathSegment ?: "")
            return loader.shouldInterceptRequest(u) ?: denied()
        }

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val u = request.url
            if (local(u)) return u.path !in setOf("/", "/index.html", "/revision.html")
            if (request.isForMainFrame && u.scheme in setOf("https","http")) {
                try { CustomTabsIntent.Builder().build().launchUrl(this@MainActivity,u) }
                catch (_: ActivityNotFoundException) { message("Install a browser to open this resource.") }
            }
            return true
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window,false)
        val root = FrameLayout(this)
        root.setBackgroundColor(Color.parseColor("#f7f8fc"))
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val padding = insets.getInsets(WindowInsetsCompat.Type.systemBars() or
                WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            view.setPadding(padding.left,padding.top,padding.right,padding.bottom)
            WindowInsetsCompat.CONSUMED
        }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        web = WebView(this)
        root.addView(web, ViewGroup.LayoutParams(-1,-1))
        setContentView(root)
        // API 35+ can leave the decor view uncreated until setContentView.
        // Request the system bar controller only after the window has content.
        WindowCompat.getInsetsController(window, root).apply {
            isAppearanceLightStatusBars = true
            isAppearanceLightNavigationBars = true
        }
        web.setBackgroundColor(Color.parseColor("#f7f8fc"))
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowContentAccess = false
            allowFileAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportMultipleWindows(false)
        }
        for (folder in listOf("camera","exports"))
            File(cacheDir,folder).listFiles()?.filter { it.lastModified() < System.currentTimeMillis()-86400000L }?.forEach { it.delete() }
        bridge = NativeBridge(this)
        web.webChromeClient = Chrome()
        web.webViewClient = Pages()
        web.addJavascriptInterface(bridge,"OriginNative")
        web.addJavascriptInterface(FocusBridge(this),"FocusDevice")
        onBackPressedDispatcher.addCallback(this, object: OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                web.evaluateJavascript("window.originBack ? window.originBack() : false") { handled ->
                    if (handled != "true") {
                        if (web.canGoBack()) web.goBack() else finish()
                    }
                }
            }
        })
        web.loadUrl("https://$host/")
    }

    override fun onDestroy() {
        deliver(null)
        bridge.shutdown()
        (web.parent as? ViewGroup)?.removeView(web)
        web.destroy()
        super.onDestroy()
    }
}
