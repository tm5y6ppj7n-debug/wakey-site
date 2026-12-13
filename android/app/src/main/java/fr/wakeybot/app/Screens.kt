package fr.wakeybot.app

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.text.Normalizer

/** Page qui défile, avec un titre et (facultatif) un retour */
@Composable
fun Page(title: String?, nav: Nav, sub: String? = null, content: LazyListScope.() -> Unit) {
    LazyColumn(contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 28.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (nav.stack.size > 1) item {
            Text("‹ Retour", color = W.sun, style = W.h3, modifier = Modifier.clickable { nav.back() }.padding(vertical = 6.dp))
        }
        if (title != null) item {
            Column(Modifier.padding(bottom = 6.dp)) {
                Text(title, style = W.h1)
                if (!sub.isNullOrBlank()) Text(sub, style = W.small, modifier = Modifier.padding(top = 4.dp))
            }
        }
        content()
    }
}

private val GROUPS = listOf("college" to "🏫 Collège", "lycee" to "🎓 Lycée", "spe" to "🎯 Spécialités et options", "techno" to "🔧 Bac technologique", "langues" to "🗣️ Langues", "pro" to "🧰 Bac pro et métiers", "sup" to "🏛️ Études supérieures", "tech" to "💻 Informatique")
private fun groupOf(s: Subject) = if (s.group == "lycee" && s.sub == "spe") "spe" else s.group

/* ---------- Accueil : les matières ---------- */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun HomeScreen(c: Content, nav: Nav, news: News? = null, open: (String) -> Unit = {}) {
    Page(null, nav) {
        item { Hero(c) }
        if (news != null) {
            item { SectionTitle("Wakey en direct") }
            item {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        StatTile(fmt(news.discordMembers), "Membres sur le Discord", if (news.discordOnline > 0) "${fmt(news.discordOnline)} en ligne" else "Le serveur de Wakey", Color(0xFFB7A6FF), Modifier.weight(1f)) { open(news.invite) }
                        StatTile(fmt(news.servers), "Serveurs avec Wakey", "Ajoute-le au tien", W.sun, Modifier.weight(1f)) { if (news.add.isNotEmpty()) open(news.add) }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        StatTile(fmt(news.users), "Membres touchés", "Sur tous ces serveurs", W.rose, Modifier.weight(1f), null)
                        StatTile(fmt(news.commands), "Commandes", "Cours, jeux, musique…", W.cyan, Modifier.weight(1f), null)
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        GradientButton("Rejoindre le Discord", Modifier.weight(1f)) { open(news.invite) }
                        OutlineButton("Tableau de bord", Modifier.weight(1f)) { open(news.dashboard) }
                    }
                }
            }
            if (news.items.isNotEmpty()) {
                item { SectionTitle("Les nouveautés") }
                val marks = listOf(W.sun, W.rose, W.cyan, W.violet, W.ok)
                news.items.take(5).forEachIndexed { i, n -> item { NewsCard(n, marks[i % marks.size]) { open(n.url ?: news.invite) } } }
            }
        }
        if (c.politique != null) item { Box(Modifier.padding(top = 14.dp)) { PolitiqueCard(c, nav) } }
        for ((g, label) in GROUPS) {
            val list = c.subjects.filter { groupOf(it) == g && it.topics.isNotEmpty() }
            if (list.isEmpty()) continue
            item { SectionTitle(label) }
            item {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp), maxItemsInEachRow = 2) {
                    for (s in list) SubjectTile(s, Modifier.weight(1f)) { nav.go(Screen.Subject(s.key)) }
                    if (list.size % 2 == 1) Spacer(Modifier.weight(1f))
                }
            }
        }
    }
}

private fun fmt(n: Int): String = java.text.NumberFormat.getIntegerInstance(java.util.Locale.FRANCE).format(n).replace('\u202F', ' ').replace('\u00A0', ' ')

/* l'en-tête de l'accueil : comme le départ du site, le soleil Wakey se lève derrière une planète, dans l'espace */
@Composable
private fun Hero(c: Content) {
    val shape = RoundedCornerShape(26.dp)
    Box(
        Modifier.fillMaxWidth().clip(shape).border(1.dp, Color(0x33DCE2FF), shape).drawBehind {
            val w = size.width; val h = size.height
            drawRect(Brush.verticalGradient(listOf(Color(0xFF070420), Color(0xFF0E0A33), Color(0xFF160B3D))))
            drawCircle(Brush.radialGradient(listOf(Color(0x55FF4FD8), Color.Transparent), center = Offset(w * 0.15f, h * 0.1f), radius = w * 0.7f), w * 0.7f, Offset(w * 0.15f, h * 0.1f))
            drawCircle(Brush.radialGradient(listOf(Color(0x4462E4FF), Color.Transparent), center = Offset(w * 0.55f, h * 0.35f), radius = w * 0.5f), w * 0.5f, Offset(w * 0.55f, h * 0.35f))
            val rnd = java.util.Random(7L); val px = 1.dp.toPx()
            repeat(70) { drawCircle(Color.White.copy(alpha = 0.3f + 0.6f * rnd.nextFloat()), px * (0.5f + rnd.nextFloat()), Offset(rnd.nextFloat() * w, rnd.nextFloat() * h)) }
            // le soleil Wakey, juste au-dessus de l'horizon de la planète
            val big = w * 1.25f; val pc = Offset(w * 1.05f, h * 0.9f + big)
            val sc = Offset(w * 0.87f, h * 0.86f); val r = h * 0.075f
            drawCircle(Brush.radialGradient(listOf(Color(0x99FFC46A), Color(0x33FF7A1A), Color.Transparent), center = sc, radius = r * 5f), r * 5f, sc)
            drawCircle(Brush.radialGradient(listOf(Color(0xFFFFF4D6), Color(0xFFFFC94A), Color(0xFFFF8A1A)), center = sc, radius = r), r, sc)
            // la planète : nuit noire, liseré rose qui s'allume du côté du soleil, villes allumées
            drawCircle(Brush.radialGradient(listOf(Color.Transparent, Color(0x88FF6FB5), Color.Transparent), center = pc, radius = big + 16.dp.toPx()), big + 16.dp.toPx(), pc)
            drawCircle(Brush.verticalGradient(listOf(Color(0xFF1A0F44), Color(0xFF07041A)), startY = pc.y - big, endY = pc.y - big + h * 0.4f), big, pc)
            drawCircle(Color(0xFFFF6FB5), big, pc, style = Stroke(width = 1.6.dp.toPx()))
            repeat(26) { drawCircle(Color(0xCCFFB86B), px * (0.6f + rnd.nextFloat()), Offset(w * (0.45f + 0.5f * rnd.nextFloat()), pc.y - big + h * (0.05f + 0.14f * rnd.nextFloat()))) }
        },
    ) {
        Column(Modifier.padding(start = 20.dp, end = 20.dp, top = 20.dp, bottom = 62.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Image(painterResource(R.mipmap.ic_launcher_fg), contentDescription = null, modifier = Modifier.size(52.dp).background(Color(0x66050314), CircleShape))
                Text("Wakey", style = TextStyle(fontFamily = Orbite, fontWeight = FontWeight.Bold, fontSize = 38.sp, color = Color.White, lineHeight = 42.sp, letterSpacing = (-1).sp), modifier = Modifier.padding(start = 12.dp))
            }
            Text("Réviser, jouer, gérer ton serveur : tout gravite autour de Wakey.", style = W.h3.copy(color = Color.White, fontSize = 17.sp), modifier = Modifier.padding(top = 12.dp, end = 40.dp))
            Text("${c.topics.size} fiches de cours, des QCM et des guides de jeux, même sans connexion.", style = W.body.copy(color = Color(0xFFCFD3F2)), modifier = Modifier.padding(top = 6.dp, end = 60.dp))
        }
    }
}

@Composable
private fun StatTile(value: String, label: String, sub: String, col: Color, modifier: Modifier, onClick: (() -> Unit)?) {
    val shape = RoundedCornerShape(18.dp)
    var m = modifier.clip(shape).background(W.night, shape).border(1.dp, W.line, shape)
    if (onClick != null) m = m.clickable { onClick() }
    Column(m.padding(14.dp)) {
        Text(value, style = W.big.copy(fontSize = 30.sp, color = col))
        Text(label, style = W.h3.copy(fontSize = 14.sp), modifier = Modifier.padding(top = 2.dp), maxLines = 1)
        Text(sub, style = W.small.copy(fontSize = 12.sp), maxLines = 1)
    }
}

@Composable
private fun GradientButton(text: String, modifier: Modifier, onClick: () -> Unit) {
    val shape = RoundedCornerShape(50)
    Box(modifier.clip(shape).background(W.sun, shape).clickable { onClick() }.padding(vertical = 13.dp), contentAlignment = Alignment.Center) {
        Text(text, style = W.h3.copy(color = W.onSun, fontSize = 15.sp, fontWeight = FontWeight.Bold))
    }
}

@Composable
private fun OutlineButton(text: String, modifier: Modifier, onClick: () -> Unit) {
    val shape = RoundedCornerShape(50)
    Box(modifier.clip(shape).border(1.5.dp, W.text.copy(alpha = 0.3f), shape).clickable { onClick() }.padding(vertical = 13.dp), contentAlignment = Alignment.Center) {
        Text(text, style = W.h3.copy(fontSize = 15.sp))
    }
}

@Composable
private fun NewsCard(n: NewsItem, col: Color, onClick: () -> Unit) {
    val shape = RoundedCornerShape(16.dp)
    Row(Modifier.fillMaxWidth().clip(shape).background(W.night, shape).border(1.dp, W.line, shape).clickable { onClick() }.padding(14.dp)) {
        Box(Modifier.width(4.dp).height(64.dp).background(col, RoundedCornerShape(2.dp)))
        Column(Modifier.padding(start = 12.dp)) {
            Text(n.title, style = W.h3, maxLines = 2)
            if (n.text.isNotBlank()) Text(n.text, style = W.small, maxLines = 4, modifier = Modifier.padding(top = 4.dp))
            if (n.date > 0) Text(java.text.SimpleDateFormat("d MMMM yyyy", java.util.Locale.FRANCE).format(java.util.Date(n.date)), style = W.small.copy(color = col, fontSize = 12.sp), modifier = Modifier.padding(top = 6.dp))
        }
    }
}

@Composable
private fun SubjectTile(s: Subject, modifier: Modifier, onClick: () -> Unit) {
    val (emoji, name) = splitEmoji(s.label)
    val col = Color(s.color)
    val shape = RoundedCornerShape(16.dp)
    Column(
        modifier.background(W.night, shape).border(1.dp, col.copy(alpha = 0.45f), shape).clickable { onClick() }.padding(14.dp),
    ) {
        Text(emoji, fontSize = 24.sp)
        Text(name, style = W.h3, modifier = Modifier.padding(top = 6.dp), maxLines = 2)
        Text("${s.topics.size} fiches", style = W.small.copy(color = col))
    }
}

/* ---------- Une matière ---------- */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SubjectScreen(c: Content, nav: Nav, key: String) {
    val s = c.subject(key) ?: return
    var level by remember(key) { mutableIntStateOf(0) }
    val col = Color(s.color)
    Page(s.title, nav, s.desc) {
        if (s.levels.isNotEmpty()) item {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Chip("Tout", level == 0, col) { level = 0 }
                for ((n, l) in s.levels.toSortedMap()) Chip(l, level == n, col) { level = n }
            }
        }
        if (c.qcm[key]?.isNotEmpty() == true) item {
            Card(accent = col, onClick = { nav.go(Screen.Quiz(key)) }) {
                Text("🧪 S'entraîner : QCM de ${splitEmoji(s.label).second}", style = W.h3)
                Text("${c.qcm[key]!!.size} questions, avec les explications", style = W.small)
            }
        }
        val shown = s.topics.filter { level == 0 || it.level == level }
        for ((section, list) in shown.groupBy { it.section.ifEmpty { "Fiches" } }) {
            item { SectionTitle(section) }
            item {
                RowGroup {
                    list.forEachIndexed { i, t ->
                        if (i > 0) Sep()
                        ListRow(t.title, s.levels[t.level] ?: "", end = null) { nav.go(Screen.Topic(key, t.id)) }
                    }
                }
            }
        }
    }
}

/* ---------- Une fiche de cours ---------- */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TopicScreen(c: Content, nav: Nav, prefs: Prefs, subject: String, id: String) {
    val s = c.subject(subject) ?: return
    val t = s.topics.firstOrNull { it.id == id } ?: return
    val fid = "$subject:$id"
    var fav by remember(fid) { mutableStateOf(fid in prefs.favorites()) }
    remember(fid) { prefs.addRecent(fid); 0 }
    val col = Color(s.color)
    Page(t.title, nav, listOfNotNull(s.label, s.levels[t.level], t.section.ifEmpty { null }).joinToString(" · ")) {
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Chip(if (fav) "★ Dans mes favoris" else "☆ Ajouter aux favoris", fav, W.sun) { fav = fid in prefs.toggleFavorite(fid) }
                if (c.qcm[subject]?.isNotEmpty() == true) Chip("🧪 QCM", false, col) { nav.go(Screen.Quiz(subject)) }
            }
        }
        item { Card(accent = col) { CourseText(t.summary) } }
        t.diagram?.let { d ->
            item {
                Box(Modifier.fillMaxWidth().background(Color(0xFF03020C), RoundedCornerShape(14.dp)).border(1.dp, Color(0x3362E4FF), RoundedCornerShape(14.dp)).horizontalScroll(rememberScrollState()).padding(14.dp)) {
                    Text(d, style = W.mono.copy(color = Color(0xFFD9F7FF)))
                }
            }
        }
        items(t.points) { p ->
            Column(Modifier.padding(top = 6.dp)) {
                Text(p.title, style = W.h2.copy(color = col), modifier = Modifier.padding(bottom = 4.dp))
                CourseText(p.text)
            }
        }
        t.example?.let { e -> item { Box2("Exemple", W.cyan) { CourseText(e) } } }
        t.tip?.let { e -> item { Box2("Astuce", W.ok) { CourseText(e) } } }
        val rel = t.related.mapNotNull { r -> s.topics.firstOrNull { it.id == r }?.let { s to it } ?: c.topicById(r) }
        if (rel.isNotEmpty()) {
            item { SectionTitle("À voir aussi") }
            item {
                RowGroup {
                    rel.forEachIndexed { i, (rs, rt) ->
                        if (i > 0) Sep()
                        ListRow(rt.title, rs.label) { nav.go(Screen.Topic(rs.key, rt.id)) }
                    }
                }
            }
        }
    }
}

/* ---------- QCM ---------- */
@Composable
fun QcmHome(c: Content, nav: Nav, prefs: Prefs) {
    Page("QCM", nav, "Choisis une matière : 10 questions au hasard, avec la correction expliquée.") {
        val list = c.subjects.filter { c.qcm[it.key]?.isNotEmpty() == true }
        item {
            RowGroup {
                list.forEachIndexed { i, s ->
                    if (i > 0) Sep()
                    val best = prefs.best(s.key)
                    val (emoji, name) = splitEmoji(s.label)
                    ListRow(name, "${c.qcm[s.key]!!.size} questions", lead = emoji.ifEmpty { "?" }, leadColor = Color(s.color), end = if (best >= 0) "record $best/10" else null) { nav.go(Screen.Quiz(s.key)) }
                }
            }
        }
    }
}

private class QuizState(qs: List<Question>) {
    val questions = qs.shuffled().take(10).map { q ->
        val order = q.options.indices.shuffled()
        Triple(q, order.map { q.options[it] }, order.indexOf(q.answer))
    }
    var i by mutableIntStateOf(0)
    var picked by mutableIntStateOf(-1)
    var score by mutableIntStateOf(0)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun QuizScreen(c: Content, nav: Nav, prefs: Prefs, subject: String) {
    val s = c.subject(subject)
    val all = c.qcm[subject] ?: return
    var round by remember(subject) { mutableIntStateOf(0) }
    val st = remember(subject, round) { QuizState(all) }
    val title = "QCM · " + (s?.let { splitEmoji(it.label).second } ?: subject)
    if (st.i >= st.questions.size) {
        remember(round) { prefs.setBest(subject, st.score); 0 }
        Page(title, nav) {
            item {
                Card(accent = W.sun) {
                    Text("${st.score} / ${st.questions.size}", style = W.h1.copy(fontSize = 40.sp, color = W.sun))
                    Text(
                        when { st.score >= 9 -> "Excellent !"; st.score >= 7 -> "Très bien."; st.score >= 5 -> "Pas mal, encore un effort."; else -> "Relis les fiches et réessaie." },
                        style = W.h3,
                    )
                }
            }
            item { Chip("Recommencer", true) { round++ } }
        }
        return
    }
    val (q, opts, good) = st.questions[st.i]
    Page(title, nav, "Question ${st.i + 1} sur ${st.questions.size} · ${st.score} bonne(s) réponse(s)") {
        item { Card { Text(rich(q.q), style = W.h3) } }
        items(opts.size) { k ->
            val answered = st.picked >= 0
            val bg = when { !answered -> W.night; k == good -> W.ok.copy(alpha = 0.18f); k == st.picked -> W.bad.copy(alpha = 0.18f); else -> W.night }
            val br = when { !answered -> W.line; k == good -> W.ok; k == st.picked -> W.bad; else -> W.line }
            Box(
                Modifier.fillMaxWidth().background(bg, RoundedCornerShape(14.dp)).border(1.dp, br, RoundedCornerShape(14.dp))
                    .clickable(enabled = !answered) { st.picked = k; if (k == good) st.score++ }.padding(14.dp),
            ) { Text(rich(opts[k]), style = W.body) }
        }
        if (st.picked >= 0) {
            item {
                Box2(if (st.picked == good) "Bonne réponse" else "Raté", if (st.picked == good) W.ok else W.bad) {
                    CourseText(q.explain)
                    q.see?.let { see ->
                        val (sk, tid) = see.substringBefore(':') to see.substringAfter(':')
                        c.subject(sk)?.topics?.firstOrNull { it.id == tid }?.let { t ->
                            Text("Revoir la fiche : ${t.title} ›", style = W.body.copy(color = W.sun, fontWeight = FontWeight.SemiBold), modifier = Modifier.clickable { nav.go(Screen.Topic(sk, tid)) })
                        }
                    }
                }
            }
            item { Chip(if (st.i + 1 < st.questions.size) "Question suivante" else "Voir mon score", true) { st.i++; st.picked = -1 } }
        }
    }
}

/* ---------- Recherche ---------- */
fun norm(s: String) = Normalizer.normalize(s.lowercase(), Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "")

@Composable
fun SearchScreen(c: Content, nav: Nav) {
    var q by remember { mutableStateOf("") }
    val n = norm(q.trim())
    Page("Chercher", nav) {
        item {
            Box(Modifier.fillMaxWidth().background(W.night2, RoundedCornerShape(14.dp)).border(1.dp, W.line, RoundedCornerShape(14.dp)).padding(14.dp)) {
                if (q.isEmpty()) Text("Une notion, un jeu, une carte…", style = W.body.copy(color = W.faint))
                BasicTextField(q, { q = it }, textStyle = W.body.copy(color = W.text), cursorBrush = SolidColor(W.sun), singleLine = true, modifier = Modifier.fillMaxWidth())
            }
        }
        if (n.length < 2) {
            item { Text("Tape au moins 2 lettres : les fiches de cours et les guides de jeux sont cherchés en même temps.", style = W.small) }
            return@Page
        }
        val words = n.split(' ').filter { it.isNotBlank() }
        fun hit(vararg fields: String): Boolean { val t = norm(fields.joinToString(" ")); return words.all { t.contains(it) } }
        val topics = c.subjects.flatMap { s -> s.topics.filter { hit(it.title, it.tags.joinToString(" "), it.summary) }.map { s to it } }.take(60)
        val games = c.guides.flatMap { g -> g.games.filter { hit(it.title, it.short, it.tagline) }.map { g to it } }.take(30)
        val maps = c.guides.flatMap { g -> g.maps.values.filter { hit(it.name, it.intro) }.map { g to it } }.take(40)
        if (topics.isEmpty() && games.isEmpty() && maps.isEmpty()) item { Text("Rien trouvé.", style = W.small) }
        if (topics.isNotEmpty()) {
            item { SectionTitle("Cours (${topics.size})") }
            item { RowGroup { topics.forEachIndexed { i, (s, t) -> if (i > 0) Sep(); ListRow(t.title, s.label) { nav.go(Screen.Topic(s.key, t.id)) } } } }
        }
        if (games.isNotEmpty()) {
            item { SectionTitle("Jeux (${games.size})") }
            item { RowGroup { games.forEachIndexed { i, (g, x) -> if (i > 0) Sep(); ListRow(x.title, "${g.name} · ${x.year}") { nav.go(Screen.Game(g.key, x.slug)) } } } }
        }
        if (maps.isNotEmpty()) {
            item { SectionTitle("Fiches des guides (${maps.size})") }
            item { RowGroup { maps.forEachIndexed { i, (g, m) -> if (i > 0) Sep(); ListRow(m.name, "${g.name} · ${g.game(m.game)?.short ?: m.game}") { nav.go(Screen.MapPage(g.key, "${m.game}/${m.id}")) } } } }
        }
    }
}

/* ---------- Favoris et récents ---------- */
@Composable
fun FavoritesScreen(c: Content, nav: Nav, prefs: Prefs) {
    val favs = prefs.favorites().mapNotNull { id -> c.topics[id]?.let { id to it } }.sortedBy { it.second.title }
    val recent = prefs.recent().mapNotNull { id -> c.topics[id]?.let { id to it } }
    Page("Favoris", nav, "Les fiches que tu as gardées, et celles ouvertes récemment.") {
        item { SectionTitle("★ Mes favoris") }
        item {
            if (favs.isEmpty()) Text("Aucun favori : ouvre une fiche et touche « Ajouter aux favoris ».", style = W.small)
            else RowGroup { favs.forEachIndexed { i, (id, t) -> if (i > 0) Sep(); ListRow(t.title, c.subject(t.subject)?.label) { nav.go(Screen.Topic(t.subject, t.id)) } } }
        }
        if (recent.isNotEmpty()) {
            item { SectionTitle("Ouvertes récemment") }
            item { RowGroup { recent.forEachIndexed { i, (_, t) -> if (i > 0) Sep(); ListRow(t.title, c.subject(t.subject)?.label) { nav.go(Screen.Topic(t.subject, t.id)) } } } }
        }
        item { Spacer(Modifier.height(8.dp)) }
    }
}
