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
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// Couleurs et textes : les mêmes que le site (nuit bleue, soleil, néon)
object W {
    val bg = Color(0xFF060818)
    val night = Color(0xFF0A0D26)
    val night2 = Color(0xFF0F1435)
    val night3 = Color(0xFF19215C)
    val line = Color(0x2984AAFF)
    val text = Color(0xFFF2F5FF)
    val muted = Color(0xFFB0B9DF)
    val faint = Color(0xFF8790BF)
    val cyan = Color(0xFF2EE6FF)
    val rose = Color(0xFFFF3EA5)
    val sun = Color(0xFFFFB43A)
    val violet = Color(0xFF9B7BFF)
    val ok = Color(0xFF3CF0A0)
    val bad = Color(0xFFFF6B8A)

    val h1 = TextStyle(fontSize = 26.sp, fontWeight = FontWeight.Bold, color = text, lineHeight = 31.sp)
    val h2 = TextStyle(fontSize = 19.sp, fontWeight = FontWeight.Bold, color = text, lineHeight = 24.sp)
    val h3 = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = text, lineHeight = 21.sp)
    val body = TextStyle(fontSize = 15.5.sp, color = Color(0xFFDDE3FA), lineHeight = 23.sp)
    val small = TextStyle(fontSize = 13.sp, color = muted, lineHeight = 18.sp)
    val mono = TextStyle(fontSize = 13.5.sp, fontFamily = FontFamily.Monospace, color = text, lineHeight = 20.sp)
}

/** Carte arrondie (fond nuit, liseré) */
@Composable
fun Card(modifier: Modifier = Modifier, accent: Color? = null, onClick: (() -> Unit)? = null, content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(16.dp)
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
        text, style = W.small.copy(color = if (on) W.bg else W.text, fontWeight = if (on) FontWeight.Bold else FontWeight.Normal),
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
