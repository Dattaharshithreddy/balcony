package com.harshith.balcony

import android.Manifest
import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.content.ClipData
import android.content.Context
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Base64
import androidx.core.content.FileProvider
import java.io.File
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.SystemBarStyle
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import kotlin.random.Random

/**
 * Two WebViews. [ui] is our own screen, loaded only from the APK. [cinema] shows the streaming site,
 * signed in with the viewer's own account. The two never touch: this class passes small JSON messages.
 */
class MainActivity : ComponentActivity() {
    private lateinit var root: FrameLayout
    private lateinit var stage: FrameLayout
    private lateinit var ui: WebView
    private lateinit var chatButton: TextView
    private lateinit var subtitle: TextView
    private var cinema: WebView? = null
    private var fullView: View? = null
    private var fullCallback: WebChromeClient.CustomViewCallback? = null
    private var player: JavaScriptReplyProxy? = null
    private var mode = "home"
    private var side = false
    private var fit = false
    private var pendingMedia: PermissionRequest? = null
    private var mobileUa = ""
    private lateinit var edge: Edge
    private var glowPulse: ObjectAnimator? = null
    private val icons by lazy { SiteIcons(applicationContext) { n, src -> runOnUiThread { if (!isDestroyed) toUi(JSONObject().put("a", "icon").put("n", n).put("src", src)) } } }

    private val askMedia = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        val r = pendingMedia ?: return@registerForActivityResult
        pendingMedia = null
        grantMedia(r)
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
        if (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0) WebView.setWebContentsDebuggingEnabled(true)   // test builds only
        root = FrameLayout(this).apply { setBackgroundColor(HALL) }
        stage = FrameLayout(this).apply { setBackgroundColor(Color.BLACK); visibility = View.GONE }
        ui = WebView(this)
        subtitle = TextView(this).apply {
            setTextColor(Color.WHITE); textSize = 17f; gravity = Gravity.CENTER
            setPadding(dp(14), dp(6), dp(14), dp(6)); maxLines = 3; alpha = 0f
            background = pill(0xB3000000.toInt(), 8)
        }
        chatButton = TextView(this).apply {
            text = "Chat"; setTextColor(0xFFFFFFFF.toInt()); textSize = 14f; gravity = Gravity.CENTER
            background = pill(0xE6232B45.toInt(), 22); setPadding(dp(13), 0, dp(13), 0); alpha = .7f
            setOnClickListener { side = !side; relayout() }
        }
        root.addView(stage); root.addView(ui)
        root.addView(subtitle, FrameLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
        root.addView(chatButton, FrameLayout.LayoutParams(WRAP_CONTENT, dp(38)))
        val outer = FrameLayout(this).apply { addView(root) }
        edge = Edge(this).apply { alpha = 0f; isClickable = false; importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO }
        outer.addView(edge, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        setContentView(outer)
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val i = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            v.setPadding(i.left, i.top, i.right, i.bottom)
            relayout()
            WindowInsetsCompat.CONSUMED
        }
        root.addOnLayoutChangeListener { _, l, t, r, b, ol, ot, or, ob -> if (r - l != or - ol || b - t != ob - ot) root.post { relayout() } }
        setupUi()
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                when {
                    landscape() && side -> { side = false; relayout() }
                    landscape() && mode != "home" -> setWide(false)
                    fullView != null -> closeFull()
                    else -> toUi(JSONObject().put("a", "backKey"))
                }
            }
        })
    }

    // ---------- our own screen ----------
    @SuppressLint("SetJavaScriptEnabled")
    private fun setupUi() {
        val assets = WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this)).build()
        ui.setBackgroundColor(HALL)
        ui.overScrollMode = View.OVER_SCROLL_NEVER
        ui.settings.apply {
            javaScriptEnabled = true; domStorageEnabled = true; mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false; allowContentAccess = false; textZoom = 100
        }
        ui.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? = assets.shouldInterceptRequest(request.url)
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean { root.post { recreate() }; return true }
        }
        ui.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                if (request.origin.host != UI_HOST) return request.deny()
                val need = wanted(request).filter { ContextCompat.checkSelfPermission(this@MainActivity, it) != PackageManager.PERMISSION_GRANTED }
                if (need.isEmpty()) grantMedia(request) else { pendingMedia = request; askMedia.launch(need.toTypedArray()) }
            }
        }
        ui.addJavascriptInterface(object {
            @JavascriptInterface fun post(json: String) { runOnUiThread { if (!isDestroyed) fromUi(JSONObject(json)) } }
        }, "Native")
        ui.loadUrl("https://$UI_HOST/assets/ui/index.html")
    }

    private fun wanted(r: PermissionRequest) = r.resources.mapNotNull {
        when (it) {
            PermissionRequest.RESOURCE_AUDIO_CAPTURE -> Manifest.permission.RECORD_AUDIO
            PermissionRequest.RESOURCE_VIDEO_CAPTURE -> Manifest.permission.CAMERA
            else -> null
        }
    }

    private fun grantMedia(r: PermissionRequest) {
        val ok = wanted(r).let { w -> w.isNotEmpty() && w.all { ContextCompat.checkSelfPermission(this, it) == PackageManager.PERMISSION_GRANTED } }
        if (ok) r.grant(r.resources.filter { it == PermissionRequest.RESOURCE_AUDIO_CAPTURE || it == PermissionRequest.RESOURCE_VIDEO_CAPTURE }.toTypedArray()) else r.deny()
    }

    private fun toUi(o: JSONObject) = ui.evaluateJavascript("window.fromNative&&fromNative($o)", null)

    private fun fromUi(o: JSONObject) {
        when (o.optString("a")) {
            "layout" -> { mode = o.getString("mode"); if (mode == "home") side = false; relayout() }
            "open" -> open(o.getString("url"), o.optBoolean("desktop"))
            "embed" -> embed(o.getString("id"), o.optInt("t"))
            "close" -> closeCinema()
            "back" -> cinema.let { if (fullView != null) closeFull() else if (it != null && it.canGoBack()) it.goBack() else toUi(JSONObject().put("a", "backEnd")) }
            "reload" -> cinema?.reload()
            "desktop" -> cinema?.let { desktop(it, o.getBoolean("on")); it.reload() }
            "player" -> { if (o.optString("cmd") == "fit") fit = o.optBoolean("on"); player?.postMessage(o.toString()) }
            "react" -> floatUp(o.getString("e"))
            "subtitle" -> if (landscape() && !side) showSubtitle((o.optString("name").takeIf { it.isNotEmpty() }?.plus(": ") ?: "") + o.getString("text"))
            "glow" -> glow(o.getString("on"))
            "image" -> shareImage(o.getString("data"), o.optString("text"))
            "wide" -> setWide(o.getBoolean("on"))
            "keep" -> if (o.getBoolean("on")) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            "share" -> startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, o.getString("text")), "Send ticket"))
            "version" -> toUi(JSONObject().put("a", "version").put("v", packageManager.getPackageInfo(packageName, 0).versionName ?: ""))
            "icons" -> o.getJSONArray("sites").let { l -> for (i in 0 until l.length()) icons.load(l.getJSONArray(i).getString(0), l.getJSONArray(i).getString(1), l.getJSONArray(i).optLong(2)) }
            "exit" -> finish()
        }
    }

    // ---------- the streaming site ----------
    /** YouTube's official embedded player. It wants to know which app is showing it, hence the package-name address. */
    private fun embed(id: String, start: Int) {
        if (!Regex("[\\w-]{6,15}").matches(id)) return
        val w = cinemaView()
        closeFull(); player = null
        desktop(w, false)
        val me = "https://$packageName"
        w.loadDataWithBaseURL(me, """<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="strict-origin-when-cross-origin">
            <style>html,body,iframe{margin:0;border:0;width:100%;height:100%;background:#000;overflow:hidden;display:block}</style>
            <iframe src="https://www.youtube.com/embed/$id?autoplay=1&playsinline=1&enablejsapi=1&rel=0&start=$start&origin=$me&widget_referrer=$me" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>""", "text/html", "utf-8", null)
        relayout()
    }

    private fun open(url: String, desktop: Boolean) {
        if (!url.startsWith("https://")) return
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            Toast.makeText(this, "Update Android System WebView from the Play Store, then try again.", Toast.LENGTH_LONG).show(); return
        }
        val w = cinemaView()
        closeFull(); player = null
        desktop(w, desktop)
        w.loadUrl(url)
        relayout()
    }

    private fun cinemaView() = cinema ?: createCinema().also { cinema = it; stage.addView(it, 0, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT)) }

    private fun desktop(w: WebView, on: Boolean) {
        w.settings.userAgentString = if (!on) mobileUa else {
            val chrome = Regex("Chrome/\\d+").find(mobileUa)?.value ?: "Chrome/130"
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) $chrome.0.0.0 Safari/537.36"
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createCinema(): WebView = WebView(this).apply {
        setBackgroundColor(Color.BLACK)
        settings.apply {
            javaScriptEnabled = true; domStorageEnabled = true; mediaPlaybackRequiresUserGesture = false
            useWideViewPort = true; loadWithOverviewMode = true; builtInZoomControls = true; displayZoomControls = false
            allowFileAccess = false; allowContentAccess = false; mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        }
        mobileUa = settings.userAgentString
        CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
        val any = setOf("*")
        WebViewCompat.addWebMessageListener(this, "BalconyBridge", any) { _, message, _, _, reply ->
            val o = try { JSONObject(message.data ?: "") } catch (e: Exception) { return@addWebMessageListener }
            if (o.optBoolean("has") && player !== reply) {
                player = reply
                reply.postMessage(JSONObject().put("cmd", "fit").put("on", fit).toString())
            }
            if (o.optBoolean("has") || o.optBoolean("blocked") || player === reply) toUi(o.put("a", "player"))
        }
        WebViewCompat.addDocumentStartJavaScript(this, assets.open("player.js").bufferedReader().use { it.readText() }, any)
        webViewClient = object : WebViewClient() {
            // Stay on the website: ignore links that try to jump to another app.
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = request.url.scheme != "https"
            override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) { player = null; page(url, "") }
            override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) = page(url, null)
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean { closeCinema(); toUi(JSONObject().put("a", "crash")); return true }
        }
        webChromeClient = object : WebChromeClient() {
            override fun onReceivedTouchIconUrl(view: WebView, url: String, precomposed: Boolean) { view.url?.let { icons.announced(Uri.parse(it).host ?: "", url) } }
            override fun onReceivedTitle(view: WebView, title: String?) = page(view.url ?: "", title ?: "")
            override fun onPermissionRequest(request: PermissionRequest) {
                val drm = PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID          // DRM only: sites never get the mic or camera
                if (request.resources.contains(drm)) request.grant(arrayOf(drm)) else request.deny()
            }
            override fun onShowCustomView(view: View, callback: CustomViewCallback) {
                closeFull(); fullView = view; fullCallback = callback
                view.setBackgroundColor(Color.BLACK)
                stage.addView(view, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))    // fills our frame, chat stays visible
            }
            override fun onHideCustomView() { fullView?.let { stage.removeView(it) }; fullView = null; fullCallback = null }
        }
    }

    private fun page(url: String, title: String?) {
        val o = JSONObject().put("a", "page").put("url", url)
        if (title != null) o.put("title", title)
        toUi(o)
    }

    private fun closeFull() { fullCallback?.onCustomViewHidden(); fullView?.let { stage.removeView(it) }; fullView = null; fullCallback = null }

    private fun closeCinema() {
        closeFull(); player = null
        cinema?.let { stage.removeView(it); it.destroy() }
        cinema = null
        CookieManager.getInstance().flush()
        if (landscape()) setWide(false)
        relayout()
    }

    // ---------- layout ----------
    private fun landscape() = resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
    private fun setWide(on: Boolean) {
        requestedOrientation = if (on) ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE else ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
        toUi(JSONObject().put("a", "wide").put("on", on))
    }

    override fun onConfigurationChanged(newConfig: Configuration) { super.onConfigurationChanged(newConfig); relayout() }

    private fun relayout() {
        val w = root.width - root.paddingLeft - root.paddingRight
        val h = root.height - root.paddingTop - root.paddingBottom
        if (w <= 0 || h <= 0) return
        val movie = cinema != null && (mode == "browse" || mode == "watch")
        val theatre = movie && landscape()
        WindowCompat.getInsetsController(window, root).apply {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            if (theatre) hide(WindowInsetsCompat.Type.systemBars()) else show(WindowInsetsCompat.Type.systemBars())
        }
        root.setBackgroundColor(if (theatre) Color.BLACK else HALL)
        if (!theatre) subtitle.alpha = 0f
        stage.visibility = if (movie) View.VISIBLE else View.GONE
        chatButton.visibility = if (theatre) View.VISIBLE else View.GONE
        if (theatre) {
            val sw = minOf(dp(340), w / 2)
            place(stage, 0, 0, if (side) w - sw else w, h)
            place(ui, w - sw, 0, sw, h)
            ui.translationX = if (side) 0f else sw * 3f          // moved away, not hidden: calls and chat keep running
            chatButton.text = if (side) "Hide" else "Chat"
            chatButton.layoutParams = (chatButton.layoutParams as FrameLayout.LayoutParams).apply { gravity = Gravity.CENTER_VERTICAL or Gravity.END; setMargins(0, 0, (if (side) sw else 0) + dp(8), 0) }
        } else {
            ui.translationX = 0f
            val top = when { !movie -> 0; mode == "browse" -> maxOf(h - dp(148), h / 3); else -> minOf(w * 9 / 16, h / 2) }
            place(stage, 0, 0, w, top)
            place(ui, 0, top, w, h - top)
        }
        subtitle.layoutParams = (subtitle.layoutParams as FrameLayout.LayoutParams).apply { gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL; setMargins(dp(60), 0, dp(60), dp(30)) }
    }

    private fun place(v: View, x: Int, y: Int, w: Int, h: Int) {
        val p = v.layoutParams as FrameLayout.LayoutParams
        if (p.leftMargin == x && p.topMargin == y && p.width == w && p.height == h) return
        v.layoutParams = FrameLayout.LayoutParams(w, h).apply { leftMargin = x; topMargin = y }
    }

    /** In landscape, a friend's message appears like a movie subtitle. */
    private fun showSubtitle(text: String) {
        subtitle.text = text
        subtitle.alpha = 1f
        subtitle.removeCallbacks(hideSubtitle)
        subtitle.postDelayed(hideSubtitle, 4800)          // a timer, so it also stays when phone animations are off
    }
    private val hideSubtitle = Runnable { subtitle.alpha = 0f }

    /** Touch together: soft light around the whole screen and a heartbeat while both friends hold. */
    private fun glow(state: String) {
        val v = if (Build.VERSION.SDK_INT >= 31) getSystemService(VibratorManager::class.java).defaultVibrator else @Suppress("DEPRECATION") (getSystemService(VIBRATOR_SERVICE) as Vibrator)
        v.cancel(); glowPulse?.cancel()
        if (state.isEmpty()) { edge.animate().alpha(0f).setDuration(350).start(); return }
        edge.animate().cancel()
        val both = state == "both"
        edge.strong = both
        glowPulse = ObjectAnimator.ofFloat(edge, "alpha", if (both) .65f else .2f, if (both) 1f else .55f).apply { duration = if (both) 420 else 900; repeatMode = ValueAnimator.REVERSE; repeatCount = ValueAnimator.INFINITE; start() }
        if (both) v.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 55, 110, 75, 640), 0)) else v.vibrate(VibrationEffect.createOneShot(35, 90))
    }

    private class Edge(c: Context) : View(c) {
        var strong = false; set(x) { field = x; invalidate() }
        private val paint = Paint()
        override fun onDraw(canvas: Canvas) {
            val w = width.toFloat(); val h = height.toFloat(); val d = minOf(w, h) * if (strong) .17f else .09f
            fun side(x0: Float, y0: Float, x1: Float, y1: Float, r: RectF, c: Int) { paint.shader = LinearGradient(x0, y0, x1, y1, c, c and 0xFFFFFF, Shader.TileMode.CLAMP); canvas.drawRect(r, paint) }
            side(0f, 0f, d, 0f, RectF(0f, 0f, d, h), 0xE63D7BFF.toInt()); side(w, 0f, w - d, 0f, RectF(w - d, 0f, w, h), 0xE6FF3D9A.toInt())
            side(0f, 0f, 0f, d, RectF(0f, 0f, w, d), 0xCC7A3FF2.toInt()); side(0f, h, 0f, h - d, RectF(0f, h - d, w, h), 0xCC7A3FF2.toInt())
        }
    }

    private fun shareImage(dataUrl: String, text: String) {
        val prefix = "data:image/png;base64,"
        if (!dataUrl.startsWith(prefix)) return
        val f = File(File(cacheDir, "cards").apply { mkdirs() }, "Balcony-memory.png")
        f.writeBytes(Base64.decode(dataUrl.substring(prefix.length), Base64.DEFAULT))
        val uri = FileProvider.getUriForFile(this, "$packageName.files", f)
        val send = Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, uri).putExtra(Intent.EXTRA_TEXT, text).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        send.clipData = ClipData.newRawUri("", uri)
        startActivity(Intent.createChooser(send, "Share memory"))
    }

    private fun floatUp(emoji: String) {
        if (root.childCount > 40) return
        val onStage = stage.visibility == View.VISIBLE
        val area = if (onStage) stage else root
        val v = TextView(this).apply { text = emoji; textSize = 38f }
        root.addView(v, FrameLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply {
            leftMargin = (area.width * (0.55 + Random.nextDouble() * .3)).toInt(); topMargin = (area.height - dp(70)).coerceAtLeast(0)
        })
        v.scaleX = .4f; v.scaleY = .4f
        v.animate().translationY(-area.height * .7f).translationX(Random.nextInt(-dp(30), dp(30)).toFloat()).scaleX(1f).scaleY(1f).alpha(0f).setDuration(2300).withEndAction { root.removeView(v) }.start()
    }

    private fun pill(color: Int, radius: Int) = GradientDrawable().apply { setColor(color); cornerRadius = dp(radius).toFloat() }
    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    override fun onStart() { super.onStart(); if (::ui.isInitialized) toUi(JSONObject().put("a", "bg").put("on", false)) }
    override fun onStop() { super.onStop(); glow(""); toUi(JSONObject().put("a", "bg").put("on", true)); CookieManager.getInstance().flush(); player?.postMessage("{\"cmd\":\"pause\"}") }
    override fun onDestroy() { icons.close(); cinema?.destroy(); ui.destroy(); super.onDestroy() }

    private companion object { const val HALL = 0xFF0A0D18.toInt(); const val UI_HOST = "appassets.androidplatform.net" }
}
