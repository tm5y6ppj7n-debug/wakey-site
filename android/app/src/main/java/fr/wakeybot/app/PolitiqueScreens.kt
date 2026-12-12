package fr.wakeybot.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import java.time.LocalDate

// La politique en France : les mêmes données que wakey-bot.fr/politique/ (faits datés et sourcés, même grille pour chaque parti).

private val MOIS = listOf("janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc.")

/** « 2026-12-13 » → « 13 déc. 2026 » */
fun jourFr(iso: String): String {
    val p = iso.split('-')
    if (p.size != 3) return iso
    val m = p[1].toIntOrNull() ?: return iso
    val d = p[2].toIntOrNull() ?: return iso
    return "${if (d == 1) "1er" else d.toString()} ${MOIS.getOrElse(m - 1) { "" }} ${p[0]}"
}

private fun today(): String = runCatching { LocalDate.now().toString() }.getOrDefault("")

/** Une ligne « libellé : valeur » d'une fiche */
@Composable
private fun Kv(label: String, value: String) {
    if (value.isBlank()) return
    Column(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
        Text(label, style = W.small.copy(color = W.faint))
        Text(value, style = W.body)
    }
}

@Composable
private fun DatedLine(date: String, text: String, tag: String? = null) {
    Row(Modifier.fillMaxWidth().padding(vertical = 5.dp)) {
        Text(date, style = W.small.copy(color = W.sun, fontWeight = FontWeight.Bold), modifier = Modifier.width(96.dp))
        Column(Modifier.weight(1f)) {
            if (!tag.isNullOrBlank()) Text(tag, style = W.small.copy(color = W.cyan))
            Text(text, style = W.body)
        }
    }
}

/** Entrée de l'accueil : une carte vers la page Politique */
@Composable
fun PolitiqueCard(c: Content, nav: Nav) {
    val p = c.politique ?: return
    Card(accent = W.violet, onClick = { nav.go(Screen.Politique) }) {
        Text("🏛️ La politique en France", style = W.h2)
        Text("Les ${p.partis.size} principaux partis, leurs programmes pour 2027, l'Assemblée, les votes et le calendrier de la présidentielle. Neutre et sourcé, à jour au ${jourFr(p.maj)}.", style = W.small, modifier = Modifier.padding(top = 4.dp))
    }
}

@Composable
fun PolitiqueScreen(c: Content, nav: Nav, open: (String) -> Unit) {
    val p = c.politique
    if (p == null) {
        Page("La politique en France", nav) { item { Text("Ces données arrivent avec la prochaine mise à jour du contenu.", style = W.body) } }
        return
    }
    val now = today()
    Page("La politique en France", nav, "Présentation neutre : mêmes informations pour chaque parti, faits datés. Données au ${jourFr(p.maj)}.") {
        item { SectionTitle("Qui gouverne") }
        item {
            Card {
                Kv("Président de la République", "${p.president.getOrElse(0) { "" }}, depuis ${p.president.getOrElse(1) { "" }}")
                Text(p.president.getOrElse(2) { "" }, style = W.small)
                Kv("Premier ministre", "${p.premier.getOrElse(0) { "" }}, depuis le ${p.premier.getOrElse(1) { "" }} (gouvernement ${p.premier.getOrElse(2) { "" }})")
            }
        }
        item {
            Card { for ((t, d) in p.soutiens) Kv(t, d) }
        }
        if (p.actu.isNotEmpty()) {
            item { SectionTitle("Les dernières nouvelles") }
            item { Card { for ((d, t) in p.actu) DatedLine(d, t) } }
        }
        val cal = p.calendrier.filter { it.getOrElse(0) { "" } >= now }
        if (cal.isNotEmpty()) {
            item { SectionTitle("À venir") }
            item { Card { for (r in cal) DatedLine(jourFr(r[0]), r.getOrElse(1) { "" }, r.getOrElse(2) { "" }) } }
        }
        item { SectionTitle("Les partis (par nombre de députés)") }
        item {
            RowGroup {
                p.partis.forEachIndexed { i, x ->
                    if (i > 0) Sep()
                    ListRow(x.nom, "${x.famille} · ${x.candidat}", end = x.sigle) { nav.go(Screen.PartiPage(x.id)) }
                }
            }
        }
        if (p.sondage.isNotEmpty()) {
            item { SectionTitle("Sondage de référence") }
            item {
                Card {
                    Text(p.sondageTitre, style = W.small)
                    val max = 40.0
                    for ((nom, a, b) in p.sondage) {
                        Column(Modifier.padding(top = 8.dp)) {
                            Row {
                                Text(nom, style = W.h3, modifier = Modifier.weight(1f))
                                Text(if (a == b) pct(a) else "${pct(a)} à ${pct(b)}", style = W.small.copy(color = W.text))
                            }
                            Box(Modifier.padding(top = 4.dp).fillMaxWidth().height(6.dp).background(W.night2, RoundedCornerShape(3.dp))) {
                                Box(Modifier.fillMaxWidth((b / max).toFloat().coerceIn(0.02f, 1f)).height(6.dp).background(W.violet, RoundedCornerShape(3.dp)))
                            }
                        }
                    }
                    Text(p.sondageNote, style = W.small, modifier = Modifier.padding(top = 10.dp))
                    if (p.sondageDernier.isNotBlank()) Text(p.sondageDernier, style = W.small, modifier = Modifier.padding(top = 6.dp))
                }
            }
        }
        item { SectionTitle("Assemblée nationale : ${p.total} députés, majorité à ${p.majorite}") }
        item {
            RowGroup {
                p.groupes.forEachIndexed { i, g ->
                    if (i > 0) Sep()
                    Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp)) {
                        Column(Modifier.weight(1f)) {
                            Text(g.getOrElse(1) { "" }, style = W.h3)
                            Text(g.getOrElse(3) { "" }, style = W.small)
                        }
                        Text(g.getOrElse(2) { "" }, style = W.h3.copy(color = W.sun), modifier = Modifier.padding(start = 10.dp))
                    }
                }
            }
        }
        if (p.censures.isNotBlank()) item { Card { Text(p.censures, style = W.body) } }
        if (p.autres.isNotEmpty()) {
            item { SectionTitle("Les autres candidats déclarés") }
            item { Card { Text(p.autres.joinToString(" · ") { (n, parti) -> "$n ($parti)" }, style = W.small) } }
        }
        item {
            Card(onClick = { open(p.url) }) {
                Text("Tout voir sur wakey-bot.fr/politique", style = W.h3.copy(color = W.sun))
                Text("Votes, amendements, chiffres et toutes les sources.", style = W.small)
            }
        }
    }
}

private fun pct(v: Double): String = (if (v % 1.0 == 0.0) v.toInt().toString() else v.toString().replace('.', ',')) + " %"

@Composable
fun PartiScreen(c: Content, nav: Nav, open: (String) -> Unit, id: String) {
    val x = c.politique?.parti(id) ?: return
    val now = today()
    Page(x.nom, nav, "${x.sigle} · ${x.famille}") {
        item {
            Card(accent = W.violet) {
                Kv("Candidat à la présidentielle 2027", listOf(x.candidat, x.statut).filter { it.isNotBlank() }.joinToString(" : "))
                Kv("Intentions de vote", x.sondage)
                if (x.note.isNotBlank()) Text(x.note, style = W.small, modifier = Modifier.padding(top = 6.dp))
            }
        }
        item { SectionTitle("En bref") }
        item {
            Card {
                Kv("Dirigeant", x.dirigeant)
                Kv("Fondé en", x.fonde)
                Kv("Députés rattachés", x.deputes)
                Kv("Groupe à l'Assemblée", x.groupeAN)
                Kv("Sénateurs rattachés", x.senateurs)
                Kv("Au Sénat", x.senat)
                Kv("Aide publique 2026", x.aide)
            }
        }
        if (x.prog.isNotEmpty() || x.progNote.isNotBlank()) {
            item { SectionTitle("Programme 2027 (mesures annoncées)") }
            if (x.progNote.isNotBlank()) item { Text(x.progNote, style = W.small, modifier = Modifier.padding(horizontal = 4.dp)) }
            for ((theme, list) in x.prog) item {
                Card {
                    Text(theme, style = W.h3)
                    Column(Modifier.padding(top = 6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        for (m in list) Bullet("•") { Text(m, style = W.body) }
                    }
                }
            }
        }
        if (x.histoire.isNotEmpty()) {
            item { SectionTitle("Histoire") }
            item { Card { for ((y, t) in x.histoire) DatedLine(y, t) } }
        }
        if (x.resultats.isNotEmpty()) {
            item { SectionTitle("Résultats") }
            item { Card { for ((k, v) in x.resultats) Kv(k, v) } }
        }
        val agenda = x.agenda.filter { it.getOrElse(0) { "" } >= now }
        if (agenda.isNotEmpty()) {
            item { SectionTitle("Agenda") }
            item { Card { for (a in agenda) DatedLine(jourFr(a[0]), a.getOrElse(1) { "" }, a.getOrElse(2) { "" }) } }
        }
        item {
            Card(onClick = { open(x.url) }) {
                Text("Sa page complète sur le site", style = W.h3.copy(color = W.sun))
                Text("Votes et amendements de son groupe, toutes les sources.", style = W.small)
            }
        }
    }
}
