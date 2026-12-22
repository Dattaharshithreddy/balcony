package com.harshith.balcony

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.util.Base64
import android.util.Log
import android.webkit.WebSettings
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import org.json.JSONObject

/** Shows each service's own site icon, the way a browser does for bookmarks. Nothing is bundled; icons are cached on the phone. */
class SiteIcons(private val context: Context, private val show: (name: String, dataUrl: String) -> Unit) {
    private val pool = Executors.newScheduledThreadPool(4)
    private val dir = File(context.filesDir, "icons3").apply { mkdirs(); listOf("icons", "icons2").forEach { File(context.filesDir, it).deleteRecursively() } }
    private val agent = WebSettings.getDefaultUserAgent(context)
    private val sites = HashMap<String, String>()          // name -> host

    fun load(name: String, page: String, storeId: Long) {
        synchronized(sites) { sites[name] = site(URL(page).host) }
        run {
            val f = file(name)
            if (f.exists()) show(f, name)
            if (!f.exists() || System.currentTimeMillis() - f.lastModified() > MONTH) attempt(name, page, storeId, 0)
        }
    }

    /** The phone may be offline or slow when the app opens, so try again a few times, further apart each time. */
    private fun attempt(name: String, page: String, storeId: Long, n: Int) {
        val b = store(name, storeId) ?: find(page)
        if (b != null) save(name, b)
        else {
            Log.i("SiteIcons", "$name not found, try ${n + 1}")
            if (n < 3 && !pool.isShutdown) pool.schedule({ try { attempt(name, page, storeId, n + 1) } catch (e: Exception) { Log.i("SiteIcons", "$name: $e") } }, 6L * (n + 1), TimeUnit.SECONDS)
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
        val out = tile(b)
        file(name).outputStream().use { out.compress(Bitmap.CompressFormat.PNG, 100, it) }
        Log.i("SiteIcons", "$name ${b.width}px")
        show(file(name), name)
    }

    /** Every icon leaves here as the same full square: solid icons edge to edge, see-through ones trimmed and centred on a dark tile. */
    private fun tile(b: Bitmap): Bitmap {
        val n = 160
        val out = Bitmap.createBitmap(n, n, Bitmap.Config.ARGB_8888)
        val c = Canvas(out); val paint = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
        c.drawColor(0xFF0D1020.toInt())
        val w = b.width; val h = b.height
        val px = IntArray(w * h); b.getPixels(px, 0, w, 0, 0, w, h)
        fun solid(x: Int, y: Int) = (px[y * w + x] ushr 24) > 40
        var l = w; var t = h; var r = -1; var m = -1
        for (y in 0 until h) for (x in 0 until w) if (solid(x, y)) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > m) m = y }
        if (r < 0) return out
        val iw = r - l + 1; val ih = m - t + 1
        fun at(fx: Float, fy: Float) = (l + (iw - 1) * fx).toInt() to (t + (ih - 1) * fy).toInt()
        fun allSolid(vararg pts: Pair<Int, Int>) = pts.all { solid(it.first, it.second) }
        val square = abs(iw - ih) <= maxOf(iw, ih) / 12
        val corners = allSolid(at(.1f, .1f), at(.9f, .1f), at(.1f, .9f), at(.9f, .9f))
        // Round icon in one colour: carry that colour out to the corners so it fills the tile.
        val rim = listOf(at(.05f, .5f), at(.95f, .5f), at(.5f, .05f), at(.5f, .95f), at(.19f, .19f), at(.81f, .81f))
        val tone = px[rim[0].second * w + rim[0].first]
        val round = square && !corners && rim.all { (x, y) -> val q = px[y * w + x]
            (q ushr 24) > 230 && listOf(16, 8, 0).all { abs(((q shr it) and 255) - ((tone shr it) and 255)) < 40 } }
        if (round) c.drawColor(tone or (0xFF shl 24))
        val full = square && corners || round
        val room = if (full) n.toFloat() else n * .7f
        val k = if (full) maxOf(room / iw, room / ih) else minOf(room / iw, room / ih)
        val dw = iw * k; val dh = ih * k
        c.drawBitmap(b, Rect(l, t, r + 1, m + 1), RectF((n - dw) / 2, (n - dh) / 2, (n + dw) / 2, (n + dh) / 2), paint)
        return out
    }

    private fun show(f: File, name: String) = show(name, "data:image/png;base64," + Base64.encodeToString(f.readBytes(), Base64.NO_WRAP))

    /** The service's current app icon, from Apple's public lookup service. Skipped unless the app's name matches. */
    private fun store(name: String, id: Long): Bitmap? {
        if (id == 0L) return null
        for (country in listOf("in", "us")) try {
            val r = JSONObject(String(get("https://itunes.apple.com/lookup?id=$id&country=$country", 200_000)!!.second)).getJSONArray("results").getJSONObject(0)
            val title = r.getString("trackName")
            Log.i("SiteIcons", "store $name = $title")
            if (!plain(title).contains(plain(name))) return null
            image(r.optString("artworkUrl512").ifEmpty { r.getString("artworkUrl100") })?.let { return it }
        } catch (e: Exception) { Log.i("SiteIcons", "store $name $country: $e") }
        return null
    }
    private fun plain(s: String) = s.lowercase().filter { it.isLetterOrDigit() }

    private fun find(page: String): Bitmap? {
        val phone = search(page, agent)
        if (phone != null && phone.width >= SHARP) return phone
        val desk = search(page.replace("://m.", "://www."), DESKTOP)          // desktop pages often list bigger icons
        return listOfNotNull(phone, desk).maxByOrNull { it.width }
    }

    private fun search(page: String, ua: String): Bitmap? {
        val found = ArrayList<Pair<Int, String>>()
        val (base, body) = get(page, 900_000, ua) ?: (URL(page) to ByteArray(0))
        fun add(size: Int, href: String) { try { found += size to URL(base, href).toString() } catch (e: Exception) { } }
        for (tag in LINK.findAll(String(body))) {
            val a = ATTR.findAll(tag.value).associate { it.groupValues[1].lowercase() to (it.groupValues[2] + it.groupValues[3]) }
            val rel = a["rel"]?.lowercase() ?: continue
            val href = a["href"]?.replace("&amp;", "&") ?: continue
            if (rel == "manifest") manifest(URL(base, href), ua).forEach { add(it.first, it.second) }
            if (!rel.contains("icon") || rel.contains("mask")) continue
            add(a["sizes"]?.lowercase()?.substringBefore('x')?.toIntOrNull() ?: if (rel.contains("apple")) 180 else 32, href)
        }
        add(120, "/apple-touch-icon.png"); add(16, "/favicon.ico")
        var best: Bitmap? = null
        for (u in found.sortedBy { if (it.first >= 96) it.first else 10_000 - it.first }.map { it.second }.distinct().take(8)) {
            val b = image(u) ?: continue
            if (b.width >= SHARP) return b
            if (b.width > (best?.width ?: 0)) best = b
        }
        return best?.takeIf { it.width >= 32 }
    }

    private fun manifest(url: URL, ua: String): List<Pair<Int, String>> = try {
        val (base, body) = get(url.toString(), 200_000, ua)!!
        val l = JSONObject(String(body)).getJSONArray("icons")
        (0 until l.length()).map { l.getJSONObject(it) }.filter { !it.optString("purpose").contains("monochrome") }
            .map { (it.optString("sizes").lowercase().substringBefore('x').toIntOrNull() ?: 32) to URL(base, it.getString("src")).toString() }
    } catch (e: Exception) { emptyList() }

    private fun image(url: String): Bitmap? {
        val data = get(url, 600_000)?.second ?: return null
        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(data, 0, data.size, o)
        if (o.outWidth !in 16..2048 || o.outHeight !in 16..2048) return null
        return BitmapFactory.decodeByteArray(data, 0, data.size)
    }

    private fun get(url: String, limit: Int, ua: String = agent): Pair<URL, ByteArray>? {
        if (!url.startsWith("https://")) return null
        val c = URL(url).openConnection() as HttpURLConnection
        return try {
            c.connectTimeout = 8000; c.readTimeout = 8000
            c.setRequestProperty("User-Agent", ua); c.setRequestProperty("Accept-Language", "en-IN,en")
            if (c.responseCode != 200) return null
            val out = ByteArrayOutputStream(); val buf = ByteArray(16384)
            c.inputStream.use { s -> while (out.size() < limit) { val n = s.read(buf); if (n < 0) break; out.write(buf, 0, n) } }
            c.url to out.toByteArray()
        } catch (e: java.io.IOException) { Log.i("SiteIcons", "${URL(url).host}: $e"); null } finally { c.disconnect() }
    }

    private companion object {
        const val SHARP = 96
        const val DESKTOP = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36"
        const val MONTH = 30L * 24 * 3600 * 1000
        val LINK = Regex("<link\\b[^>]*>", RegexOption.IGNORE_CASE)
        val ATTR = Regex("([a-zA-Z-]+)\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')")
    }
}
