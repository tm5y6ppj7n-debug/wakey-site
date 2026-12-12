package fr.wakeybot.app

import org.json.JSONArray
import org.json.JSONObject

// Contenu de l'app : généré par scripts/build-app-data.js (le même que le site wakey-bot.fr)

data class Point(val title: String, val text: String)

data class Topic(
    val id: String, val subject: String, val title: String, val section: String, val level: Int, val tags: List<String>,
    val summary: String, val diagram: String?, val points: List<Point>, val example: String?, val tip: String?, val related: List<String>,
)

data class Subject(
    val key: String, val group: String, val sub: String?, val label: String, val title: String, val desc: String,
    val color: Long, val levels: Map<Int, String>, val topics: List<Topic>,
)

data class Question(val q: String, val options: List<String>, val answer: Int, val explain: String, val see: String?)

data class Mission(val name: String, val where: String, val body: String)
data class Mode(
    val id: String, val label: String, val short: String, val body: String, val icon: String, val unit: String,
    val missionsTitle: String, val missions: List<Mission>, val maps: List<String>,
)
data class Game(
    val slug: String, val title: String, val short: String, val year: String, val released: String, val studio: String,
    val series: String, val era: String, val platforms: String, val tagline: String, val intro: String,
    val essentials: List<String>, val modes: List<Mode>,
    val stores: List<Store> = emptyList(),
)
/* « Où y jouer » : une boutique, son prix indicatif, une précision */
data class Store(val where: String, val price: String, val note: String)
data class MapCard(
    val id: String, val game: String, val name: String, val whenText: String, val facts: List<Pair<String, String>>,
    val intro: String, val body: String, val questTitle: String, val quest: String,
)
data class Series(val label: String, val color: Long)
data class Guide(
    val key: String, val name: String, val slug: String, val prefix: String, val url: String, val lead: String,
    val series: Map<String, Series>, val glossary: List<Pair<String, String>>, val games: List<Game>, val maps: Map<String, MapCard>,
) {
    fun game(slug: String) = games.firstOrNull { it.slug == slug }
    fun img(game: String, key: String) = "${url}${game}/img/${key}.svg"
}

/* La politique en France : les mêmes données que wakey-bot.fr/politique/ (faits datés et sourcés, sans avis) */
data class Parti(
    val id: String, val nom: String, val sigle: String, val famille: String, val dirigeant: String, val fonde: String,
    val deputes: String, val senateurs: String, val groupeAN: String, val senat: String, val aide: String,
    val candidat: String, val statut: String, val sondage: String, val note: String,
    val prog: List<Pair<String, List<String>>>, val progNote: String, val agenda: List<List<String>>,
    val histoire: List<Pair<String, String>>, val resultats: List<Pair<String, String>>, val url: String,
)
data class Politique(
    val maj: String, val url: String, val president: List<String>, val premier: List<String>,
    val soutiens: List<Pair<String, String>>, val actu: List<Pair<String, String>>, val chiffres: List<Pair<String, String>>,
    val majorite: Int, val total: Int, val groupes: List<List<String>>, val censures: String,
    val calendrier: List<List<String>>, val sondageTitre: String, val sondageNote: String, val sondageDernier: String,
    val sondage: List<Triple<String, Double, Double>>, val autres: List<Pair<String, String>>, val partis: List<Parti>,
) {
    fun parti(id: String) = partis.firstOrNull { it.id == id }
}

class Content(val hash: String, val subjects: List<Subject>, val qcm: Map<String, List<Question>>, val guides: List<Guide>, val politique: Politique? = null) {
    val topics: Map<String, Topic> = subjects.flatMap { s -> s.topics.map { "${s.key}:${it.id}" to it } }.toMap()
    fun subject(key: String) = subjects.firstOrNull { it.key == key }
    fun guide(key: String) = guides.firstOrNull { it.key == key || it.prefix == key }
    fun topicById(id: String): Pair<Subject, Topic>? {
        for (s in subjects) s.topics.firstOrNull { it.id == id }?.let { return s to it }
        return null
    }
}

private fun JSONObject.str(k: String) = if (isNull(k)) "" else optString(k, "")
private fun JSONObject.strOrNull(k: String) = if (has(k) && !isNull(k)) optString(k).ifEmpty { null } else null
private fun JSONArray?.strings(): List<String> = if (this == null) emptyList() else (0 until length()).map { optString(it) }
private inline fun <T> JSONArray?.objs(f: (JSONObject) -> T): List<T> =
    if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it)?.let(f) }

private fun color(s: String, def: Long): Long = runCatching { 0xFF000000 or s.removePrefix("#").toLong(16) }.getOrDefault(def)

private fun pairs(a: JSONArray?): List<Pair<String, String>> {
    if (a == null) return emptyList()
    return (0 until a.length()).mapNotNull { i ->
        when (val x = a.opt(i)) {
            is JSONArray -> x.optString(0) to x.optString(1)
            is JSONObject -> x.optString("term", x.optString("t")) to x.optString("def", x.optString("d"))
            else -> null
        }
    }
}

fun parseContent(text: String): Content {
    val o = JSONObject(text)
    val subjects = o.optJSONArray("subjects").objs { s ->
        val key = s.str("key")
        val lv = s.optJSONObject("levels")
        Subject(
            key, s.str("group"), s.strOrNull("sub"), s.str("label"), s.str("title"), s.str("desc"), color(s.str("color"), 0xFF6366F1),
            lv?.keys()?.asSequence()?.associate { it.toInt() to lv.optString(it) } ?: emptyMap(),
            s.optJSONArray("topics").objs { t ->
                Topic(
                    t.str("id"), key, t.str("title"), t.str("section"), t.optInt("level", 1), t.optJSONArray("tags").strings(), t.str("summary"),
                    t.strOrNull("diagram"), t.optJSONArray("points").objs { p -> Point(p.str("title"), p.str("text")) },
                    t.strOrNull("example"), t.strOrNull("tip"), t.optJSONArray("related").strings(),
                )
            },
        )
    }
    val qo = o.optJSONObject("qcm")
    val qcm = qo?.keys()?.asSequence()?.associate { k ->
        k to qo.optJSONArray(k).objs { q -> Question(q.str("q"), q.optJSONArray("o").strings(), q.optInt("a"), q.str("e"), q.strOrNull("see")) }
    } ?: emptyMap()
    val guides = o.optJSONArray("guides").objs { g ->
        val so = g.optJSONObject("series")
        val mo = g.optJSONObject("maps")
        Guide(
            g.str("key"), g.str("name"), g.str("slug"), g.str("prefix"), g.str("url"), g.str("lead"),
            so?.keys()?.asSequence()?.associate { k -> val x = so.getJSONObject(k); k to Series(x.str("label"), color(x.str("color"), 0xFFFFB43A)) } ?: emptyMap(),
            pairs(g.optJSONArray("glossary")),
            g.optJSONArray("games").objs { x ->
                Game(
                    x.str("slug"), x.str("title"), x.str("short").ifEmpty { x.str("title") }, x.str("yearShown").ifEmpty { x.str("year") }, x.str("released"), x.str("studio"),
                    x.str("series"), x.str("era"), x.str("platforms"), x.str("tagline"), x.str("intro"), x.optJSONArray("essentials").strings(),
                    x.optJSONArray("modes").objs { m ->
                        Mode(
                            m.str("id"), m.str("label"), m.str("short"), m.str("body"), m.str("icon"), m.str("unit"), m.str("missionsTitle"),
                            m.optJSONArray("missions").objs { mi -> Mission(mi.str("name"), mi.str("where"), mi.str("body")) },
                            m.optJSONArray("maps").strings(),
                        )
                    },
                    x.optJSONArray("stores").objs { st -> Store(st.str("where"), st.str("price"), st.str("note")) },
                )
            },
            mo?.keys()?.asSequence()?.associate { k ->
                val m = mo.getJSONObject(k)
                k to MapCard(m.str("id"), m.str("game"), m.str("name"), m.str("when"), pairs(m.optJSONArray("facts")), m.str("intro"), m.str("body"), m.str("questTitle"), m.str("quest"))
            } ?: emptyMap(),
        )
    }
    return Content(o.str("hash"), subjects, qcm, guides, o.optJSONObject("politique")?.let { parsePolitique(it) })
}

private fun rows(a: JSONArray?): List<List<String>> =
    if (a == null) emptyList() else (0 until a.length()).mapNotNull { i -> a.optJSONArray(i)?.let { r -> (0 until r.length()).map { r.optString(it) } } }

fun parsePolitique(o: JSONObject): Politique {
    val an = o.optJSONObject("assemblee")
    val so = o.optJSONObject("sondage")
    return Politique(
        o.str("maj"), o.str("url"), o.optJSONArray("president").strings(), o.optJSONArray("premier").strings(),
        pairs(o.optJSONArray("soutiens")), pairs(o.optJSONArray("actu")), pairs(o.optJSONArray("chiffres")),
        an?.optInt("majorite") ?: 0, an?.optInt("total") ?: 0, rows(an?.optJSONArray("groupes")), o.str("censures"),
        rows(o.optJSONArray("calendrier")), so?.str("titre") ?: "", so?.str("note") ?: "", so?.str("dernier") ?: "",
        so?.optJSONArray("lignes").let { a -> if (a == null) emptyList() else (0 until a.length()).mapNotNull { i -> a.optJSONArray(i)?.let { Triple(it.optString(0), it.optDouble(1), it.optDouble(2)) } } },
        pairs(o.optJSONArray("autres")),
        o.optJSONArray("partis").objs { p ->
            val prog = p.optJSONArray("prog")
            Parti(
                p.str("id"), p.str("nom"), p.str("sigle"), p.str("famille"), p.str("dirigeant"), p.str("fonde"),
                p.str("deputes"), p.str("senateurs"), p.str("groupeAN"), p.str("senat"), p.str("aide"),
                p.str("candidat"), p.str("statut"), p.str("sondage"), p.str("note"),
                if (prog == null) emptyList() else (0 until prog.length()).mapNotNull { i -> prog.optJSONArray(i)?.let { it.optString(0) to it.optJSONArray(1).strings() } },
                p.str("progNote"), rows(p.optJSONArray("agenda")), pairs(p.optJSONArray("histoire")), pairs(p.optJSONArray("resultats")), p.str("url"),
            )
        },
    )
}
