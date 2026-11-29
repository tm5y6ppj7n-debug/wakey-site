package fr.wakeybot.app

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage

// Guides de jeux : les franchises, leurs jeux, les modes et les fiches (cartes, boss, biomes…)

@Composable
fun Illustration(url: String, modifier: Modifier = Modifier) {
    AsyncImage(
        model = url, contentDescription = null, contentScale = ContentScale.Crop,
        modifier = modifier.fillMaxWidth().aspectRatio(16f / 7f).clip(RoundedCornerShape(14.dp)).background(W.night2),
    )
}

@Composable
fun GuidesScreen(c: Content, nav: Nav) {
    Page("Guides de jeux", nav, "Histoire, modes, cartes et secrets : tout est lisible hors ligne.") {
        items(c.guides) { g ->
            val first = g.games.firstOrNull()
            Card(onClick = { nav.go(Screen.Guide(g.key)) }) {
                if (first != null) Illustration(g.img(first.slug, "couverture"))
                Text(g.name, style = W.h2, modifier = Modifier.padding(top = 10.dp))
                Text("${g.games.size} jeu(x) · ${g.maps.size} fiches", style = W.small)
            }
        }
    }
}

@Composable
fun GuideScreen(c: Content, nav: Nav, key: String) {
    val g = c.guide(key) ?: return
    var series by remember(key) { mutableStateOf("") }
    Page(g.name, nav, plain(g.lead).take(300)) {
        if (g.series.size > 1) item {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Chip("Tous", series == "") { series = "" }
                for ((k, s) in g.series) Chip(s.label, series == k, Color(s.color)) { series = k }
            }
        }
        items(g.games.filter { series == "" || it.series == series }) { x ->
            val col = g.series[x.series]?.color?.let { Color(it) } ?: W.sun
            Card(accent = col, onClick = { nav.go(Screen.Game(g.key, x.slug)) }) {
                Illustration(g.img(x.slug, "couverture"))
                Text(x.title, style = W.h3, modifier = Modifier.padding(top = 10.dp))
                Text(listOf(x.year, x.studio).filter { it.isNotEmpty() }.joinToString(" · "), style = W.small.copy(color = col))
                if (x.tagline.isNotEmpty()) Text(plain(x.tagline), style = W.small, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
        if (g.glossary.isNotEmpty()) {
            item { SectionTitle("Vocabulaire") }
            item {
                Card {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        for ((t, d) in g.glossary) Column {
                            Text(t, style = W.h3.copy(color = W.sun))
                            Text(rich(d), style = W.body)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun GameScreen(c: Content, nav: Nav, open: (String) -> Unit, key: String, slug: String) {
    val g = c.guide(key) ?: return
    val x = g.game(slug) ?: return
    val link = { l: String -> follow(c, nav, open, l, g.prefix) }
    Page(x.title, nav, listOf(x.released.ifEmpty { x.year }, x.studio, x.platforms).filter { it.isNotEmpty() }.joinToString(" · ")) {
        item { Illustration(g.img(x.slug, "couverture")) }
        if (x.tagline.isNotEmpty()) item { Text(rich(x.tagline, link), style = W.h3.copy(color = W.sun)) }
        if (x.era.isNotEmpty()) item { Text("Époque : ${x.era}", style = W.small) }
        item { Blocks(x.intro, link) }
        if (x.essentials.isNotEmpty()) item {
            Box2("L'essentiel", W.sun) { for (e in x.essentials) Bullet("•") { Text(rich(e, link), style = W.body) } }
        }
        if (x.stores.isNotEmpty()) item {
            Box2("🛒 Où y jouer", W.sun) {
                for (st in x.stores) Bullet("•") {
                    Text(rich("**${st.where}** : ${st.price}" + if (st.note.isNotEmpty()) " (${st.note.trimEnd('.')})" else "", link), style = W.body)
                }
                Text("Prix indicatifs hors promotions : vérifie sur la boutique avant d'acheter.", style = W.small)
            }
        }
        if (x.modes.isNotEmpty()) {
            item { SectionTitle("Les modes") }
            item {
                RowGroup {
                    x.modes.forEachIndexed { i, m ->
                        if (i > 0) Sep()
                        val n = m.maps.size + m.missions.size
                        ListRow(m.label, plain(m.short), lead = m.icon.ifEmpty { "🎮" }, end = if (n > 0) "$n" else null) { nav.go(Screen.ModePage(g.key, x.slug, m.id)) }
                    }
                }
            }
        }
    }
}

@Composable
fun ModeScreen(c: Content, nav: Nav, open: (String) -> Unit, key: String, slug: String, id: String) {
    val g = c.guide(key) ?: return
    val x = g.game(slug) ?: return
    val m = x.modes.firstOrNull { it.id == id } ?: return
    val link = { l: String -> follow(c, nav, open, l, g.prefix) }
    Page("${m.icon} ${m.label}".trim(), nav, x.title) {
        if (m.body.isNotBlank()) item { Blocks(m.body, link) }
        if (m.missions.isNotEmpty()) {
            item { SectionTitle(m.missionsTitle.ifEmpty { "Les missions" }) }
            items(m.missions) { mi ->
                Card {
                    Text(mi.name, style = W.h3)
                    if (mi.where.isNotEmpty()) Text(mi.where, style = W.small.copy(color = W.sun))
                    if (mi.body.isNotBlank()) Column(Modifier.padding(top = 6.dp)) { Blocks(mi.body, link) }
                }
            }
        }
        val cards = m.maps.mapNotNull { g.maps["$slug/$it"] }
        if (cards.isNotEmpty()) {
            item { SectionTitle(if (m.unit.isNotEmpty()) "Les fiches (${m.unit}s)" else "Les cartes") }
            items(cards) { mc ->
                Card(onClick = { nav.go(Screen.MapPage(g.key, "$slug/${mc.id}")) }) {
                    Illustration(g.img(slug, mc.id))
                    Text(mc.name, style = W.h3, modifier = Modifier.padding(top = 10.dp))
                    val lieu = mc.facts.firstOrNull { it.first == "Lieu" }?.second
                    Text(listOfNotNull(mc.whenText.ifEmpty { null }, lieu).joinToString(" · "), style = W.small)
                }
            }
        }
    }
}

@Composable
fun MapScreen(c: Content, nav: Nav, open: (String) -> Unit, key: String, mapKey: String) {
    val g = c.guide(key) ?: return
    val mc = g.maps[mapKey] ?: return
    val game = g.game(mc.game)
    val link = { l: String -> follow(c, nav, open, l, g.prefix) }
    var quest by remember(mapKey) { mutableStateOf(false) }
    Page(mc.name, nav, listOfNotNull(game?.title, mc.whenText.ifEmpty { null }).joinToString(" · ")) {
        item { Illustration(g.img(mc.game, mc.id)) }
        if (mc.facts.isNotEmpty()) item {
            RowGroup {
                mc.facts.forEachIndexed { i, (k, v) ->
                    if (i > 0) Sep()
                    Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp)) {
                        Text(k, style = W.small, modifier = Modifier.width(110.dp))
                        Text(rich(v, link), style = W.body, modifier = Modifier.weight(1f))
                    }
                }
            }
        }
        if (mc.intro.isNotBlank()) item { Blocks(mc.intro, link) }
        if (mc.body.isNotBlank()) item { Blocks(mc.body, link) }
        if (mc.quest.isNotBlank()) item {
            Column(Modifier.fillMaxWidth().background(W.night2, RoundedCornerShape(14.dp)).border(1.dp, W.sun.copy(alpha = 0.4f), RoundedCornerShape(14.dp))) {
                Text(
                    (if (quest) "▾ " else "▸ ") + mc.questTitle.ifEmpty { "Quête principale" } + if (quest) "" else " (spoilers)",
                    style = W.h3.copy(color = W.sun, fontWeight = FontWeight.Bold), modifier = Modifier.fillMaxWidth().clickable { quest = !quest }.padding(14.dp),
                )
                if (quest) Box(Modifier.padding(start = 14.dp, end = 14.dp, bottom = 14.dp)) { Blocks(mc.quest, link) }
            }
        }
    }
}
