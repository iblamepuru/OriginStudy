package `in`.originstudy.app

import android.content.Context
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebResourceResponse
import java.io.ByteArrayInputStream
import java.io.FilterInputStream
import java.net.HttpURLConnection
import java.net.URI
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

object ServerPolicy {
    private val local = setOf("localhost", "127.0.0.1", "10.0.2.2")
    fun origin(raw: String): String? = runCatching {
        val u = URI(raw.trim().trimEnd('/'))
        require(u.rawUserInfo == null && u.rawQuery == null && u.rawFragment == null && u.rawPath.isEmpty())
        require(!u.host.isNullOrEmpty() && u.port in -1..65535 && u.port != 0)
        require(u.scheme == "https" || (u.scheme == "http" && u.host in local))
        u.toASCIIString()
    }.getOrNull()

    fun permitted(url: String, server: String, method: String): Boolean = runCatching {
        val u = URI(url)
        val base = origin(u.scheme + "://" + u.rawAuthority) ?: return false
        require(u.scheme == "http" && u.rawFragment == null && u.normalize() == u)
        (u.rawPath == "/health" && method == "GET") ||
            (base == server && u.rawPath.startsWith("/api/") &&
                method in setOf("GET","POST","PUT","PATCH","DELETE"))
    }.getOrDefault(false)
}

// Only local development traffic uses this path. HTTPS endpoints use normal WebView fetch and CORS.
// Transfer the body separately because shouldInterceptRequest doesn't expose POST bodies.
open class Transport(context: Context) {
    private val prefs = context.getSharedPreferences("server", Context.MODE_PRIVATE)
    private data class Request(val url: String, val method: String, val binary: Boolean, val body: String)
    private val pending = ConcurrentHashMap<String, Request>()

    @JavascriptInterface fun serverUrl(): String =
        prefs.getString("origin", null) ?: ServerPolicy.origin(BuildConfig.DEFAULT_SERVER_URL) ?: ""

    @JavascriptInterface fun setServerUrl(raw: String): Boolean {
        val next = ServerPolicy.origin(raw) ?: return false
        prefs.edit().putString("origin", next).apply()
        pending.clear()
        return true
    }

    @JavascriptInterface fun stage(url: String, method: String, binary: Boolean, body: String): String {
        if (!ServerPolicy.permitted(url, serverUrl(), method) || body.length > 8_000_000 || pending.size >= 32) return ""
        val id = UUID.randomUUID().toString()
        pending[id] = Request(url, method, binary, body)
        return id
    }
    @JavascriptInterface fun discard(id: String) { pending.remove(id) }

    fun receive(id: String): WebResourceResponse {
        val r = pending.remove(id) ?: return failure()
        if (!ServerPolicy.permitted(r.url, serverUrl(), r.method)) return failure()
        var connection: HttpURLConnection? = null
        return try {
            val c = URI(r.url).toURL().openConnection() as HttpURLConnection
            connection = c
            c.instanceFollowRedirects = false
            c.useCaches = false
            c.connectTimeout = 5000
            c.readTimeout = if (r.url.endsWith("/health")) 6000 else 95000
            c.requestMethod = r.method
            c.setRequestProperty("Accept", "application/x-ndjson, application/json")
            if (r.method != "GET" && r.body.isNotEmpty()) {
                val bytes = if (r.binary) Base64.decode(r.body, Base64.DEFAULT) else r.body.toByteArray()
                c.doOutput = true
                c.setRequestProperty("Content-Type", if (r.binary) "application/octet-stream" else "application/json")
                c.setFixedLengthStreamingMode(bytes.size)
                c.outputStream.use { it.write(bytes) }
            }
            val status = c.responseCode
            require(status in 200..299 || status in 400..599)
            val type = if (c.contentType?.contains("application/x-ndjson") == true) "application/x-ndjson" else "application/json"
            val source = if (status >= 400) c.errorStream ?: ByteArrayInputStream(byteArrayOf()) else c.inputStream
            val stream = object: FilterInputStream(source) {
                override fun close() { try { super.close() } finally { c.disconnect() } }
            }
            WebResourceResponse(type, "UTF-8", status, if (status >= 400) "Error" else "OK",
                mapOf("Cache-Control" to "no-store","X-Content-Type-Options" to "nosniff"), stream)
        } catch (_: Exception) {
            connection?.disconnect()
            failure()
        }
    }

    private fun failure() = WebResourceResponse("application/json","UTF-8", 503,"Server unavailable",
        mapOf("X-Origin-Offline" to "true", "Cache-Control" to "no-store"),
        ByteArrayInputStream("""{"detail":"Can't reach server"}""".toByteArray()))
}
