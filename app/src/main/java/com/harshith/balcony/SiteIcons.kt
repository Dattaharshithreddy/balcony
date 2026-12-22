package com.harshith.balcony

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import android.util.Log
import android.webkit.WebSettings
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/** Shows each service's own site icon, the way a browser does for bookmarks. Nothing is bundled; icons are cached on the phone. */
class SiteIcons(private val context: Context, private val show: (name: String, dataUrl: String) -> Unit) {
    private val pool = Executors.newFixedThreadPool(3)
    private val dir = File(context.filesDir, "icons").apply { mkdirs() }
    private val agent = WebSettings.getDefaultUserAgent(context)
    private val sites = HashMap<String, String>()          // name -> host

    fun load(name: String, page: String) {
        synchronized(sites) { sites[name] = site(URL(page).host) }
        run {
            val f = file(name)
            if (f.exists()) show(f, name)
            if (!f.exists() || System.currentTimeMillis() - f.lastModified() > MONTH) find(page)?.let { save(name, it) }
        }
    }

    /** The page being visited announced its icon: use it if we could not find one earlier. */
    fun announced(pageHost: String, iconUrl: String) {
        val name = synchronized(sites) { sites.entries.firstOrNull { it.value == site(pageHost) }?.key } ?: return
        if (!file(name).exists()) run { image(iconUrl)?.let { save(name, it) } }
    }

    fun close() { pool.shutdownNow() }

    private fun run(job: () -> Unit) { if (!pool.isShutdown) pool.execute { try { job() } catch (e: Exception) { Log.i("SiteIcons", "skipped: $e") } } }
    private fun site(host: String) = host.split('.').takeLast(2).joinToString(".")
    private fun file(name: String) = File(dir, name.filter { it.isLetterOrDigit() } + ".png")

    private fun save(name: String, b: Bitmap) {
        val side = minOf(b.width, b.height)
        val square = Bitmap.createBitmap(b, (b.width - side) / 2, (b.height - side) / 2, side, side)
        val out = if (side > 144) Bitmap.createScaledBitmap(square, 144, 144, true) else square
        file(name).outputStream().use { out.compress(Bitmap.CompressFormat.PNG, 100, it) }
        Log.i("SiteIcons", "$name ${b.width}px")
        show(file(name), name)
    }

    private fun show(f: File, name: String) = show(name, "data:image/png;base64," + Base64.encodeToString(f.readBytes(), Base64.NO_WRAP))

    private fun find(page: String): Bitmap? {
        val found = ArrayList<Pair<Int, String>>()
        val (base, body) = get(page, 700_000) ?: (URL(page) to ByteArray(0))
        for (tag in LINK.findAll(String(body))) {
            val a = ATTR.findAll(tag.value).associate { it.groupValues[1].lowercase() to (it.groupValues[2] + it.groupValues[3]) }
            val rel = a["rel"]?.lowercase() ?: continue
            val href = a["href"]?.replace("&amp;", "&") ?: continue
            if (!rel.contains("icon") || rel.contains("mask")) continue
            val size = a["sizes"]?.substringBefore('x')?.toIntOrNull() ?: if (rel.contains("apple")) 180 else 32
            found += size to URL(base, href).toString()
        }
        val order = found.sortedBy { if (it.first >= 96) it.first else 10_000 - it.first }.map { it.second } +
            listOf("/apple-touch-icon.png", "/favicon.ico").map { URL(base, it).toString() }
        var best: Bitmap? = null
        for (u in order.distinct().take(7)) {
            val b = image(u) ?: continue
            if (b.width >= 72) return b
            if (b.width > (best?.width ?: 0)) best = b
        }
        return best?.takeIf { it.width >= 32 }
    }

    private fun image(url: String): Bitmap? {
        val data = get(url, 600_000)?.second ?: return null
        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(data, 0, data.size, o)
        if (o.outWidth !in 16..2048 || o.outHeight !in 16..2048) return null
        return BitmapFactory.decodeByteArray(data, 0, data.size)
    }

    private fun get(url: String, limit: Int): Pair<URL, ByteArray>? {
        if (!url.startsWith("https://")) return null
        val c = URL(url).openConnection() as HttpURLConnection
        return try {
            c.connectTimeout = 8000; c.readTimeout = 8000
            c.setRequestProperty("User-Agent", agent); c.setRequestProperty("Accept-Language", "en-IN,en")
            if (c.responseCode != 200) return null
            val out = ByteArrayOutputStream(); val buf = ByteArray(16384)
            c.inputStream.use { s -> while (out.size() < limit) { val n = s.read(buf); if (n < 0) break; out.write(buf, 0, n) } }
            c.url to out.toByteArray()
        } catch (e: java.io.IOException) { null } finally { c.disconnect() }
    }

    private companion object {
        const val MONTH = 30L * 24 * 3600 * 1000
        val LINK = Regex("<link\\b[^>]*>", RegexOption.IGNORE_CASE)
        val ATTR = Regex("([a-zA-Z-]+)\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')")
    }
}
