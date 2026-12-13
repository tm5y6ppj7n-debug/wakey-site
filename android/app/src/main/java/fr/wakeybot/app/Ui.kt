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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// Les polices du site (hébergées dans l'appli) : Wakey Orbite pour les titres (d'après TeX Gyre Adventor, licence GUST),
// Fira Sans pour le texte (licence OFL)
val Orbite = FontFamily(Font(R.font.wakey_orbite_bold, FontWeight.Bold))
val Fira = FontFamily(Font(R.font.wakey_fira_regular, FontWeight.Normal), Font(R.font.wakey_fira_medium, FontWeight.Medium), Font(R.font.wakey_fira_semibold, FontWeight.SemiBold), Font(R.font.wakey_fira_bold, FontWeight.Bold))

/** Une lumière dans l'espace : tout l'appli est dans le même espace profond, chaque rubrique a sa lumière (accent) */
class Pal(
    val light: Boolean, val bg: Color, val night: Color, val night2: Color, val night3: Color, val line: Color,
    val text: Color, val body: Color, val muted: Color, val faint: Color,
    val cyan: Color, val rose: Color, val sun: Color, val violet: Color, val ok: Color, val bad: Color,
    val head: FontFamily, val title: FontFamily, val onSun: Color = Color(0xFF1D1000),
)
// comme sur le site : le vide, le plasma (repères), la nébuleuse (accents), le soleil Wakey (actions)
private fun espace(accent: Color, accent2: Color) = Pal(false, Color(0xFF050314), Color(0xFF0D0A2A), Color(0xFF151038), Color(0xFF221A52), Color(0x24DCE2FF),
    Color(0xFFEEF0FF), Color(0xFFCFD3F2), Color(0xFFA3A8D0), Color(0xFF7D82AD),
    accent, accent2, Color(0xFFFFB224), Color(0xFF8B6CFF), Color(0xFF3DDC97), Color(0xFFFF6B81), Fira, Orbite)
val ESPACE = espace(Color(0xFF62E4FF), Color(0xFFFF4FD8))          // accueil, guides, QCM
val SAVOIR = espace(Color(0xFFFFB07A), Color(0xFFFF5A7A))          // les cours : l'orange de la planète Savoir
val HEMICYCLE = espace(Color(0xFF8FB4FF), Color(0xFFB49CFF))       // la politique : un bleu

fun palFor(s: Screen?): Pal = when (s) {
    is Screen.Subject, is Screen.Topic, is Screen.Quiz -> SAVOIR
    Screen.Politique, is Screen.PartiPage -> HEMICYCLE
    else -> ESPACE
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

    val h1 get() = TextStyle(fontFamily = Orbite, fontSize = 28.sp, fontWeight = FontWeight.Bold, color = text, lineHeight = 31.sp, letterSpacing = (-0.6).sp)
    val h2 get() = TextStyle(fontFamily = Orbite, fontSize = 19.sp, fontWeight = FontWeight.Bold, color = text, lineHeight = 23.sp, letterSpacing = (-0.3).sp)
    val h3 get() = TextStyle(fontFamily = Fira, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = text, lineHeight = 21.sp)
    val body get() = TextStyle(fontFamily = Fira, fontSize = 15.5.sp, color = pal.body, lineHeight = 23.sp)
    val small get() = TextStyle(fontFamily = Fira, fontSize = 13.sp, color = muted, lineHeight = 18.sp)
    val mono get() = TextStyle(fontSize = 13.5.sp, fontFamily = FontFamily.Monospace, color = text, lineHeight = 20.sp)
    /** les grands chiffres : Orbite, partout */
    val big get() = TextStyle(fontFamily = Orbite, fontWeight = FontWeight.Bold, fontSize = 28.sp, color = text, lineHeight = 32.sp, letterSpacing = (-0.5).sp)
}

/** Le ciel étoilé derrière tous les écrans : des étoiles fixes (toujours les mêmes) et deux lueurs de nébuleuse */
private val STARS: List<Triple<Float, Float, Float>> = run {
    val r = java.util.Random(20261213L)
    List(170) { Triple(r.nextFloat(), r.nextFloat(), r.nextFloat()) }
}
fun Modifier.etoiles(): Modifier = drawBehind {
    val w = size.width; val h = size.height
    drawCircle(Brush.radialGradient(listOf(Color(0x24FF4FD8), Color.Transparent), center = Offset(w * 0.9f, h * 0.12f), radius = w * 0.9f), w * 0.9f, Offset(w * 0.9f, h * 0.12f))
    drawCircle(Brush.radialGradient(listOf(Color(0x1F62E4FF), Color.Transparent), center = Offset(w * 0.05f, h * 0.85f), radius = w * 0.8f), w * 0.8f, Offset(w * 0.05f, h * 0.85f))
    val px = 1.dp.toPx()
    for ((x, y, k) in STARS) {
        val c = if (k > 0.9f) Color(0xFFFFE6C8) else if (k > 0.75f) Color(0xFFCFE6FF) else Color.White
        drawCircle(c.copy(alpha = 0.25f + 0.6f * k), px * (0.5f + k * 0.9f), Offset(x * w, y * h))
    }
}

/** Carte arrondie (fond nuit, liseré) */
@Composable
fun Card(modifier: Modifier = Modifier, accent: Color? = null, onClick: (() -> Unit)? = null, content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(18.dp)
    var m = modifier.fillMaxWidth().background(W.night.copy(alpha = 0.86f), shape).border(1.dp, accent?.copy(alpha = 0.45f) ?: W.line, shape)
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
