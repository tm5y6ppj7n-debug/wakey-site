package fr.wakeybot.app

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// Les polices du site (hébergées dans l'appli, licence OFL) : Anton pour les grands titres, Fira Sans pour le texte,
// Bitter pour les cours (le cahier), Gelasio pour la politique (l'hémicycle)
val Anton = FontFamily(Font(R.font.wakey_anton))
val Fira = FontFamily(Font(R.font.wakey_fira_regular, FontWeight.Normal), Font(R.font.wakey_fira_medium, FontWeight.Medium), Font(R.font.wakey_fira_semibold, FontWeight.SemiBold), Font(R.font.wakey_fira_bold, FontWeight.Bold))
val Bitter = FontFamily(Font(R.font.wakey_bitter_bold, FontWeight.Bold))
val Gelasio = FontFamily(Font(R.font.wakey_gelasio_bold, FontWeight.Bold))

/** Un univers : la nuit (accueil, guides, QCM), le cahier (cours), midi dans l'hémicycle (politique) */
class Pal(
    val light: Boolean, val bg: Color, val night: Color, val night2: Color, val night3: Color, val line: Color,
    val text: Color, val body: Color, val muted: Color, val faint: Color,
    val cyan: Color, val rose: Color, val sun: Color, val violet: Color, val ok: Color, val bad: Color,
    val head: FontFamily, val title: FontFamily, val onSun: Color = Color(0xFF2A1300),
)
// la palette vient du logo : minuit (le fond), aurore (le bas du soleil), soleil (le haut), horizon (la courbe)
val NUIT = Pal(false, Color(0xFF140829), Color(0xFF1F0E42), Color(0xFF2A1454), Color(0xFF3A1C6E), Color(0x26ECE2FF),
    Color(0xFFF6F2FF), Color(0xFFDDD5F2), Color(0xFFB9ACD9), Color(0xFF9283B8),
    Color(0xFFFFB224), Color(0xFFFF4F6D), Color(0xFFFFB224), Color(0xFFC62BFF), Color(0xFF3DDC97), Color(0xFFFF6B81), Fira, Anton)
val CAHIER = Pal(true, Color(0xFFFBFAFF), Color(0xFFFFFFFF), Color(0xFFF4F0FD), Color(0xFFE6DEFA), Color(0x2946308C),
    Color(0xFF160A2C), Color(0xFF3B2A5E), Color(0xFF5D527C), Color(0xFF7A6F98),
    Color(0xFFD6335A), Color(0xFFD6335A), Color(0xFFC46E00), Color(0xFF6E2BA8), Color(0xFF13955E), Color(0xFFC9304A), Bitter, Bitter)
val MIDI = Pal(true, Color(0xFFF3F4F8), Color(0xFFFFFFFF), Color(0xFFECEEF5), Color(0xFFDFE3EF), Color(0x2417203D),
    Color(0xFF0C1430), Color(0xFF2C3656), Color(0xFF545E7C), Color(0xFF727B97),
    Color(0xFF2F4FBF), Color(0xFF2F4FBF), Color(0xFF9A5F00), Color(0xFF2F4FBF), Color(0xFF14895A), Color(0xFFC13045), Gelasio, Gelasio)

fun palFor(s: Screen?): Pal = when (s) {
    is Screen.Subject, is Screen.Topic, is Screen.Quiz -> CAHIER
    Screen.Politique, is Screen.PartiPage -> MIDI
    else -> NUIT
}

// Couleurs et textes : ceux de l'univers de l'écran affiché (lus dans la pile de navigation : tout se redessine quand on change d'écran)
object W {
    var nav: Nav? = null
    val pal: Pal get() = palFor(nav?.stack?.lastOrNull())
    val bg get() = pal.bg
    val night get() = pal.night
    val night2 get() = pal.night2
    val night3 get() = pal.night3
    val line get() = pal.line
    val text get() = pal.text
    val muted get() = pal.muted
    val faint get() = pal.faint
    val cyan get() = pal.cyan
    val rose get() = pal.rose
    val sun get() = pal.sun
    val violet get() = pal.violet
    val ok get() = pal.ok
    val bad get() = pal.bad
    val onSun get() = pal.onSun

    val h1 get() = TextStyle(fontFamily = pal.title, fontSize = if (pal.title == Anton) 32.sp else 27.sp, fontWeight = if (pal.title == Anton) FontWeight.Normal else FontWeight.Bold, color = text, lineHeight = if (pal.title == Anton) 36.sp else 32.sp)
    val h2 get() = TextStyle(fontFamily = pal.head, fontSize = 19.sp, fontWeight = FontWeight.Bold, color = text, lineHeight = 24.sp)
    val h3 get() = TextStyle(fontFamily = Fira, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = text, lineHeight = 21.sp)
    val body get() = TextStyle(fontFamily = Fira, fontSize = 15.5.sp, color = pal.body, lineHeight = 23.sp)
    val small get() = TextStyle(fontFamily = Fira, fontSize = 13.sp, color = muted, lineHeight = 18.sp)
    val mono get() = TextStyle(fontSize = 13.5.sp, fontFamily = FontFamily.Monospace, color = text, lineHeight = 20.sp)
    /** les heures et les grands chiffres : Anton, partout */
    val big get() = TextStyle(fontFamily = Anton, fontSize = 28.sp, color = text, lineHeight = 32.sp)
}

/** Le cahier à grands carreaux (Seyès) derrière les écrans de cours : lignes fines tous les 8 dp, marge rouge */
fun Modifier.seyes(on: Boolean): Modifier = if (!on) this else drawBehind {
    val step = 8.dp.toPx()
    var y = 0f; var i = 0
    while (y < size.height) {
        drawLine(Color(if (i % 4 == 0) 0x6B6E82D7 else 0x2B6E82D7), Offset(0f, y), Offset(size.width, y), strokeWidth = 1f)
        y += step; i++
    }
    var x = 0f
    while (x < size.width) { drawLine(Color(0x386E82D7), Offset(x, 0f), Offset(x, size.height), strokeWidth = 1f); x += step * 4 }
    drawLine(Color(0x80D6335A), Offset(9.dp.toPx(), 0f), Offset(9.dp.toPx(), size.height), strokeWidth = 1.5.dp.toPx())   // la marge, dans le blanc à gauche du texte
}

/** Carte arrondie (fond nuit, liseré) */
@Composable
fun Card(modifier: Modifier = Modifier, accent: Color? = null, onClick: (() -> Unit)? = null, content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(18.dp)
    var m = modifier.fillMaxWidth().background(W.night, shape).border(1.dp, accent?.copy(alpha = 0.45f) ?: W.line, shape)
    if (onClick != null) m = m.clickable { onClick() }
    Column(m.padding(14.dp)) { content() }
}

@Composable
fun SectionTitle(text: String) {
    Text(text, style = W.small.copy(fontWeight = FontWeight.Bold, color = W.faint, letterSpacing = 0.6.sp), modifier = Modifier.padding(top = 18.dp, bottom = 8.dp, start = 4.dp))
}

@Composable
fun ListRow(title: String, sub: String? = null, lead: String? = null, leadColor: Color = W.sun, end: String? = null, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable { onClick() }.padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (lead != null) {
            Box(Modifier.size(34.dp).background(leadColor.copy(alpha = 0.16f), RoundedCornerShape(10.dp)), contentAlignment = Alignment.Center) {
                Text(lead, fontSize = 16.sp, color = leadColor)
            }
            Box(Modifier.size(12.dp))
        }
        Column(Modifier.weight(1f)) {
            Text(title, style = W.h3, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (!sub.isNullOrBlank()) Text(sub, style = W.small, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        if (end != null) Text(end, style = W.small, modifier = Modifier.padding(start = 8.dp))
        Text("›", color = W.faint, fontSize = 20.sp, modifier = Modifier.padding(start = 8.dp))
    }
}

/** Groupe de lignes dans une carte, séparées par un trait */
@Composable
fun RowGroup(content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(16.dp)
    Column(Modifier.fillMaxWidth().background(W.night, shape).border(1.dp, W.line, shape)) { content() }
}

@Composable
fun Sep() = Box(Modifier.fillMaxWidth().padding(horizontal = 14.dp).size(1.dp).background(W.line))

@Composable
fun Chip(text: String, on: Boolean, color: Color = W.sun, onClick: () -> Unit) {
    val shape = RoundedCornerShape(50)
    Text(
        text, style = W.small.copy(color = if (on) (if (W.pal.light) Color.White else W.onSun) else W.text, fontWeight = if (on) FontWeight.Bold else FontWeight.Normal),
        modifier = Modifier.background(if (on) color else W.night2, shape).border(1.dp, if (on) color else W.line, shape).clickable { onClick() }.padding(horizontal = 14.dp, vertical = 7.dp),
    )
}

@Composable
fun Box2(label: String, color: Color, content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(14.dp)
    Column(Modifier.fillMaxWidth().background(color.copy(alpha = 0.09f), shape).border(1.dp, color.copy(alpha = 0.4f), shape).padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, style = W.small.copy(fontWeight = FontWeight.Bold, color = color))
        content()
    }
}

/** Libellé sans l'émoji du début (« 🧮 Mathématiques » → émoji + nom) */
fun splitEmoji(label: String): Pair<String, String> {
    val i = label.indexOf(' ')
    if (i in 1..8 && !label[0].isLetterOrDigit()) return label.substring(0, i) to label.substring(i + 1)
    return "" to label
}
