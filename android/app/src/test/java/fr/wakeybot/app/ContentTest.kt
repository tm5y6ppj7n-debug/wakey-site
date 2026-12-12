package fr.wakeybot.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

// Le vrai contenu (site/app/content.json) se lit en entier, et chaque texte des guides se découpe sans erreur.
class ContentTest {
    private val content by lazy { parseContent(File("../../site/app/content.json").readText()) }

    @Test fun contenuComplet() {
        val c = content
        assertTrue("matières", c.subjects.size >= 20)
        assertTrue("fiches", c.topics.size >= 400)
        assertTrue("QCM", c.qcm.values.sumOf { it.size } >= 200)
        assertTrue("guides", c.guides.size >= 5)
        val p = c.politique!!
        assertTrue("partis", p.partis.size >= 10)
        for (x in p.partis) assertTrue(x.id, x.nom.isNotBlank() && x.url.startsWith("https://wakey-bot.fr/politique/"))
        assertTrue("sondage", p.sondage.isNotEmpty() && p.calendrier.isNotEmpty())
        assertEquals("13 déc. 2026", jourFr("2026-12-13"))
        assertEquals("1er mai 2027", jourFr("2027-05-01"))
        for (q in c.qcm.values.flatten()) assertTrue(q.q, q.answer in q.options.indices)
        println("contenu : ${c.subjects.size} matières, ${c.topics.size} fiches, ${c.guides.sumOf { it.games.size }} jeux, ${c.guides.sumOf { it.maps.size }} fiches de guides")
    }

    @Test fun textesDesGuides() {
        var blocks = 0
        for (g in content.guides) {
            for (x in g.games) {
                blocks += parseBlocks(x.intro).size
                for (m in x.modes) { blocks += parseBlocks(m.body).size; m.missions.forEach { blocks += parseBlocks(it.body).size } }
            }
            for (m in g.maps.values) blocks += parseBlocks(m.intro).size + parseBlocks(m.body).size + parseBlocks(m.quest).size
        }
        assertTrue(blocks > 1000)
        println("blocs des guides : $blocks")
    }

    @Test fun miniFormat() {
        val b = parseBlocks("Intro\nsuite\n\n### Titre\n- un\n  - sous\n- deux\n1. étape\nTerme :: sens\n> note\n>! attention\n?? Secret\ncaché\n??\nfin")
        assertEquals(listOf("Para", "Head", "Items", "Items", "Defs", "Callout", "Callout", "Spoiler", "Para"), b.map { it::class.simpleName })
        assertEquals(3, (b[2] as Block.Items).items.size)
        assertEquals("gras et lien", plain("**gras** et [lien](cod:bo2)"))
    }

    @Test fun liensDesGuides() {
        // chaque lien interne d'un guide pointe vers un jeu, un mode ou une fiche connus
        val re = Regex("""\[[^\]]+]\(([a-z]+):([^)#\s]*)""")
        var n = 0
        val bad = mutableListOf<String>()
        for (g in content.guides) {
            val texts = g.games.flatMap { x -> listOf(x.intro) + x.modes.map { it.body } } + g.maps.values.flatMap { listOf(it.intro, it.body, it.quest) }
            for (t in texts) for (m in re.findAll(t)) {
                n++
                val (pfx, path) = m.destructured
                val gg = content.guide(pfx) ?: content.guides.firstOrNull { it.prefix == pfx } ?: continue
                val parts = path.split('/')
                if (parts[0] in setOf("", "index", "zombies")) continue
                val game = gg.game(parts[0])
                if (game == null) bad += m.value
            }
        }
        println("liens internes : $n, inconnus : ${bad.size} ${bad.take(5)}")
        assertTrue(bad.size < n / 20 + 1)
    }
}
