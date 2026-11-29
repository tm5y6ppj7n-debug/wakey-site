package fr.wakeybot.app

import android.content.Context
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

// Le contenu : la copie téléchargée (si plus récente) ou celle embarquée dans l'app.
// Mise à jour : wakey-bot.fr/app/version.json donne l'empreinte ; si elle change, on télécharge content.json.
object Repo {
    private const val BASE = "https://wakey-bot.fr/app/"

    private fun local(ctx: Context) = File(ctx.filesDir, "content.json")

    fun load(ctx: Context): Content {
        val f = local(ctx)
        if (f.exists()) {
            runCatching { return parseContent(f.readText()) }
            f.delete() // copie abîmée : on revient à celle de l'app
        }
        return parseContent(ctx.assets.open("content.json").bufferedReader().use { it.readText() })
    }

    private fun get(url: String, max: Int): String {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 8000
        c.readTimeout = 20000
        c.setRequestProperty("User-Agent", "WakeyAndroid/1")
        try {
            if (c.responseCode != 200) error("HTTP ${c.responseCode}")
            val bytes = c.inputStream.use { it.readBytes() }
            if (bytes.size > max) error("trop gros")
            return String(bytes, Charsets.UTF_8)
        } finally {
            c.disconnect()
        }
    }

    /** Renvoie le nouveau contenu s'il y en a un, sinon null (pas de réseau, déjà à jour…). À appeler hors du fil principal. */
    fun update(ctx: Context, current: String): Content? = runCatching {
        val v = JSONObject(get(BASE + "version.json", 64 * 1024))
        val hash = v.optString("hash")
        if (hash.isEmpty() || hash == current) return null
        val text = get(BASE + "content.json", 40 * 1024 * 1024)
        val c = parseContent(text)
        if (c.subjects.isEmpty()) return null
        val f = local(ctx)
        val tmp = File(f.path + ".tmp")
        tmp.writeText(text)
        tmp.renameTo(f)
        c
    }.getOrNull()
}

// Actualités de Wakey (nouveautés, serveur Discord, chiffres) : wakey-bot.fr/api/actualites, gardées pour le hors ligne
data class NewsItem(val title: String, val text: String, val date: Long, val url: String?)
data class News(
    val discordMembers: Int, val discordOnline: Int, val invite: String,
    val servers: Int, val users: Int, val commands: Int,
    val dashboard: String, val add: String, val items: List<NewsItem>,
)

object NewsRepo {
    private const val URL_NEWS = "https://wakey-bot.fr/api/actualites"
    private fun file(ctx: Context) = File(ctx.filesDir, "news.json")

    private fun parse(text: String): News? = runCatching {
        val o = JSONObject(text)
        val d = o.optJSONObject("discord") ?: JSONObject()
        val b = o.optJSONObject("bot") ?: JSONObject()
        val l = o.optJSONObject("links") ?: JSONObject()
        val arr = o.optJSONArray("news")
        val items = (0 until (arr?.length() ?: 0)).mapNotNull { i ->
            val n = arr!!.optJSONObject(i) ?: return@mapNotNull null
            NewsItem(n.optString("title"), n.optString("text"), n.optLong("date"), n.optString("url").takeIf { it.startsWith("https://") })
        }.take(8)
        val invite = l.optString("support").ifEmpty { d.optString("invite") }
        News(d.optInt("members"), d.optInt("online"), invite, b.optInt("servers"), b.optInt("users"), b.optInt("commands"),
            l.optString("dashboard").ifEmpty { "https://dashboard.wakey-bot.fr" }, l.optString("add"), items)
    }.getOrNull()

    fun cached(ctx: Context): News? = file(ctx).takeIf { it.exists() }?.let { parse(it.readText()) }

    /** À appeler hors du fil principal : les actualités fraîches, ou null sans réseau. */
    fun fetch(ctx: Context): News? = runCatching {
        val c = java.net.URL(URL_NEWS).openConnection() as HttpURLConnection
        c.connectTimeout = 8000; c.readTimeout = 15000
        c.setRequestProperty("User-Agent", "WakeyAndroid/1")
        val text = try {
            if (c.responseCode != 200) error("HTTP ${c.responseCode}")
            c.inputStream.use { it.readBytes() }.also { if (it.size > 256 * 1024) error("trop gros") }.toString(Charsets.UTF_8)
        } finally { c.disconnect() }
        val n = parse(text) ?: return null
        file(ctx).writeText(text)
        n
    }.getOrNull()
}

// Favoris et dernières fiches ouvertes (sur le téléphone seulement)
class Prefs(ctx: Context) {
    private val p = ctx.getSharedPreferences("wakey", Context.MODE_PRIVATE)
    fun favorites(): Set<String> = p.getStringSet("fav", emptySet()) ?: emptySet()
    fun toggleFavorite(id: String): Set<String> {
        val s = favorites().toMutableSet()
        if (!s.add(id)) s.remove(id)
        p.edit().putStringSet("fav", s).apply()
        return s
    }
    fun recent(): List<String> = (p.getString("recent", "") ?: "").split('\n').filter { it.isNotEmpty() }
    fun addRecent(id: String) {
        val l = (listOf(id) + recent().filter { it != id }).take(12)
        p.edit().putString("recent", l.joinToString("\n")).apply()
    }
    fun best(subject: String) = p.getInt("qcm:$subject", -1)
    fun setBest(subject: String, score: Int) {
        if (score > best(subject)) p.edit().putInt("qcm:$subject", score).apply()
    }
}
