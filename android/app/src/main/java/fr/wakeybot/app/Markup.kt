package fr.wakeybot.app

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// Texte enrichi des cours et des guides : **gras**, *italique*, `code`, [lien](cible) ; et les blocs du mini-format des guides
// (### titres, listes, « terme :: explication », encadrés > >+ >!, blocs repliés ??).

private val inlineRe = Regex("""`([^`]+)`|\*\*([^*]+)\*\*|(?<![*\w])\*([^*\n]+)\*(?!\*)|\[([^\]]+)]\(([^)\s]+)\)""")

fun rich(src: String, onLink: ((String) -> Unit)? = null): AnnotatedString = buildAnnotatedString {
    var last = 0
    for (m in inlineRe.findAll(src)) {
        append(src.substring(last, m.range.first))
        val g = m.groupValues
        when {
            g[1].isNotEmpty() -> withStyle(SpanStyle(fontFamily = FontFamily.Monospace, background = W.cyan.copy(alpha = 0.13f), color = if (W.pal.light) Color(0xFF9B1D55) else Color(0xFFFFD58A))) { append(g[1]) }
            g[2].isNotEmpty() -> withStyle(SpanStyle(fontWeight = FontWeight.Bold, color = W.text)) { append(g[2]) }
            g[3].isNotEmpty() -> withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { append(g[3]) }
            g[4].isNotEmpty() -> {
                val target = g[5]
                if (onLink != null) {
                    withLink(LinkAnnotation.Clickable(target, TextLinkStyles(SpanStyle(color = W.sun, fontWeight = FontWeight.SemiBold))) { onLink(target) }) { append(g[4]) }
                } else append(g[4])
            }
        }
        last = m.range.last + 1
    }
    append(src.substring(last))
}

fun plain(src: String) = src.replace(Regex("""\[([^\]]+)]\([^)]+\)"""), "$1").replace(Regex("""[*`]"""), "")

/** Texte d'un cours : paragraphes et listes « - » (sur des lignes séparées par \n). */
@Composable
fun CourseText(src: String, modifier: Modifier = Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        for (line in src.split('\n')) {
            val l = line.trimEnd()
            if (l.isBlank()) continue
            if (l.startsWith("- ")) Bullet("•") { Text(rich(l.drop(2)), style = W.body) }
            else Text(rich(l), style = W.body)
        }
    }
}

@Composable
fun Bullet(mark: String, indent: Int = 0, content: @Composable () -> Unit) {
    Row(Modifier.padding(start = (indent * 18).dp)) {
        Text(mark, style = W.body, color = W.sun, modifier = Modifier.width(22.dp))
        Column(Modifier.weight(1f)) { content() }
    }
}

/* ---------- blocs du mini-format des guides ---------- */
sealed class Block {
    data class Para(val text: String) : Block()
    data class Head(val text: String, val level: Int) : Block()
    data class Items(val items: List<Pair<String, Int>>, val ordered: Boolean) : Block()
    data class Defs(val defs: List<Pair<String, String>>) : Block()
    data class Callout(val kind: String, val text: String) : Block()
    data class Spoiler(val title: String, val blocks: List<Block>) : Block()
}

fun parseBlocks(src: String): List<Block> {
    val lines = src.replace("\r", "").split('\n')
    val out = mutableListOf<Block>()
    var i = 0
    val isUl = { l: String -> Regex("""^\s*- """).containsMatchIn(l) }
    val isOl = { l: String -> Regex("""^\s*\d+\. """).containsMatchIn(l) }
    val isDef = { l: String -> l.contains(" :: ") && !Regex("""^\s*(- |\d+\. |>|#|\?\?)""").containsMatchIn(l) }
    val isCall = { l: String -> Regex("""^>[+!]?( |$)""").containsMatchIn(l) }
    val isHead = { l: String -> Regex("""^####? """).containsMatchIn(l) }
    val isSpoil = { l: String -> Regex("""^\?\? \S""").containsMatchIn(l) }
    val starts = { l: String -> isUl(l) || isOl(l) || isDef(l) || isCall(l) || isHead(l) || isSpoil(l) }
    while (i < lines.size) {
        val l = lines[i]
        when {
            l.isBlank() || l.trim() == "@cartes" -> i++
            isHead(l) -> { val lv = if (l.startsWith("####")) 4 else 3; out += Block.Head(l.dropWhile { it == '#' }.trim(), lv); i++ }
            isSpoil(l) -> {
                val title = l.removePrefix("??").trim()
                val body = mutableListOf<String>()
                i++
                while (i < lines.size && lines[i].trim() != "??") { body += lines[i]; i++ }
                i++
                out += Block.Spoiler(title, parseBlocks(body.joinToString("\n")))
            }
            isCall(l) -> {
                val kind = when { l.startsWith(">+") -> "tip"; l.startsWith(">!") -> "warn"; else -> "note" }
                val parts = mutableListOf<String>()
                while (i < lines.size && isCall(lines[i]) && (lines[i].startsWith(">+") == (kind == "tip")) && (lines[i].startsWith(">!") == (kind == "warn"))) {
                    parts += lines[i].replace(Regex("""^>[+!]?\s?"""), ""); i++
                }
                out += Block.Callout(kind, parts.joinToString("\n"))
            }
            isUl(l) || isOl(l) -> {
                val ordered = isOl(l) && !Regex("""^\s{2,}""").containsMatchIn(l)
                val items = mutableListOf<Pair<String, Int>>()
                val sameKind = { x: String -> Regex("""^\s{2,}""").containsMatchIn(x) || (if (ordered) isOl(x) else isUl(x)) }
                while (i < lines.size && (((isUl(lines[i]) || isOl(lines[i])) && sameKind(lines[i])) || (lines[i].isNotBlank() && !starts(lines[i]) && items.isNotEmpty() && lines[i].startsWith("  ")))) {
                    val x = lines[i]
                    val depth = if (Regex("""^\s{2,}""").containsMatchIn(x)) 1 else 0
                    val t = x.trim().replace(Regex("""^(- |\d+\. )"""), "")
                    if (!isUl(x) && !isOl(x)) {
                        val (pt, pd) = items.removeAt(items.size - 1); items += (pt + " " + x.trim()) to pd
                    } else items += t to depth
                    i++
                }
                out += Block.Items(items, ordered)
            }
            isDef(l) -> {
                val defs = mutableListOf<Pair<String, String>>()
                while (i < lines.size && isDef(lines[i])) { val (a, b) = lines[i].split(" :: ", limit = 2); defs += a.trim() to b.trim(); i++ }
                out += Block.Defs(defs)
            }
            else -> {
                val parts = mutableListOf<String>()
                while (i < lines.size && lines[i].isNotBlank() && !starts(lines[i]) && lines[i].trim() != "@cartes") { parts += lines[i].trim(); i++ }
                out += Block.Para(parts.joinToString(" "))
            }
        }
    }
    return out
}

@Composable
fun Blocks(src: String, onLink: (String) -> Unit) {
    val blocks = remember(src) { parseBlocks(src) }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) { for (b in blocks) BlockView(b, onLink) }
}

@Composable
private fun BlockView(b: Block, onLink: (String) -> Unit) {
    when (b) {
        is Block.Para -> Text(rich(b.text, onLink), style = W.body)
        is Block.Head -> Text(plain(b.text), style = if (b.level == 3) W.h2 else W.h3, modifier = Modifier.padding(top = if (b.level == 3) 10.dp else 4.dp))
        is Block.Items -> Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            var n = 0
            for ((t, d) in b.items) {
                val mark = if (b.ordered && d == 0) "${++n}." else if (d > 0) "◦" else "•"
                Bullet(mark, d) { Text(rich(t, onLink), style = W.body) }
            }
        }
        is Block.Defs -> Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            for ((t, d) in b.defs) Column {
                Text(rich(t, onLink), style = W.body.copy(fontWeight = FontWeight.Bold, color = W.sun))
                Text(rich(d, onLink), style = W.body)
            }
        }
        is Block.Callout -> {
            val (label, col) = when (b.kind) { "tip" -> "Astuce" to W.ok; "warn" -> "Attention" to W.bad; else -> "Bon à savoir" to W.cyan }
            Column(
                Modifier.fillMaxWidth().background(col.copy(alpha = 0.10f), RoundedCornerShape(12.dp)).border(1.dp, col.copy(alpha = 0.4f), RoundedCornerShape(12.dp)).padding(12.dp),
            ) {
                Text(label, style = W.small.copy(fontWeight = FontWeight.Bold, color = col))
                Spacer(Modifier.padding(2.dp))
                Text(rich(b.text, onLink), style = W.body)
            }
        }
        is Block.Spoiler -> {
            var open by remember { mutableStateOf(false) }
            Column(Modifier.fillMaxWidth().background(W.night2, RoundedCornerShape(12.dp)).border(1.dp, W.line, RoundedCornerShape(12.dp))) {
                Row(Modifier.fillMaxWidth().clickable { open = !open }.padding(12.dp)) {
                    Text(if (open) "▾ " else "▸ ", color = W.sun, style = W.body)
                    Text(plain(b.title), style = W.body.copy(fontWeight = FontWeight.SemiBold), modifier = Modifier.weight(1f))
                    if (!open) Text("spoilers", style = W.small)
                }
                if (open) Column(Modifier.padding(start = 12.dp, end = 12.dp, bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    for (x in b.blocks) BlockView(x, onLink)
                }
            }
        }
    }
}

@Suppress("unused")
private val unusedSize = 0.sp
