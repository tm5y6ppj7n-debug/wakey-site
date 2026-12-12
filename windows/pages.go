// Les pages de l'appli : les mêmes que sur wakey-bot.fr et dans l'appli Android (cours, guides de jeux, QCM).
package main

import (
	"math/rand"
	"sort"
	"strings"
	"time"
)

const siteURL = "https://wakey-bot.fr/"

func topicURL(t *Topic) string {
	return siteURL + "cours/" + string(t.subject.Key) + "/" + string(t.ID) + ".html"
}

func (a *App) cols(d *Doc) int {
	switch {
	case d.W >= a.s(780):
		return 3
	case d.W >= a.s(480):
		return 2
	}
	return 1
}

func (a *App) crumbs() []string {
	r := a.top()
	c := a.data
	switch r.page {
	case "cours":
		return []string{"Cours"}
	case "subject", "topic", "quiz":
		s := c.subject(r.a)
		if s == nil {
			return []string{"Cours"}
		}
		if r.page == "quiz" {
			return []string{"QCM", noIcon(string(s.Label))}
		}
		out := []string{"Cours", noIcon(string(s.Label))}
		if t := c.topic(r.a, r.b); t != nil && r.page == "topic" {
			out = append(out, plain(string(t.Title)))
		}
		return out
	case "guides":
		return []string{"Guides de jeux"}
	case "guide", "game", "mode", "map":
		g := c.guide(r.a)
		if g == nil {
			return []string{"Guides de jeux"}
		}
		out := []string{"Guides de jeux", string(g.Name)}
		gameSlug := r.b
		if r.page == "map" {
			gameSlug = strings.SplitN(r.b, "/", 2)[0]
		}
		if gm := g.game(gameSlug); gm != nil && r.page != "guide" {
			out = append(out, string(gm.Short))
			if m := gm.mode(r.c); m != nil && r.page == "mode" {
				out = append(out, noIcon(string(m.Label)))
			}
			if mc := g.Maps[r.b]; mc != nil && r.page == "map" {
				out = append(out, string(mc.Name))
			}
		}
		return out
	case "politique":
		return []string{"Politique"}
	case "parti":
		out := []string{"Politique"}
		if x := c.Politique.parti(r.a); x != nil {
			out = append(out, string(x.Nom))
		}
		return out
	case "qcm":
		return []string{"QCM"}
	case "favs":
		return []string{"Favoris"}
	}
	return []string{"Accueil"}
}

func (a *App) page(d *Doc, r *route) {
	switch r.page {
	case "cours":
		a.pageCours(d)
	case "subject":
		a.pageSubject(d, r.a)
	case "topic":
		a.pageTopic(d, r.a, r.b)
	case "guides":
		a.pageGuides(d)
	case "guide":
		a.pageGuide(d, r.a)
	case "game":
		a.pageGame(d, r.a, r.b)
	case "mode":
		a.pageMode(d, r.a, r.b, r.c)
	case "map":
		a.pageMap(d, r.a, r.b)
	case "politique":
		a.pagePolitique(d)
	case "parti":
		a.pageParti(d, r.a)
	case "qcm":
		a.pageQcm(d)
	case "quiz":
		a.pageQuiz(d, r.a)
	case "favs":
		a.pageFavs(d)
	default:
		a.pageHome(d)
	}
}

// follow : liens des cours (« reseau:ports ») et des guides (« cod:black-ops-2/origins#quete », « mc:index »)
func (a *App) follow(link, fromGuide string) {
	if strings.HasPrefix(link, "http://") || strings.HasPrefix(link, "https://") {
		a.host.OpenURL(link)
		return
	}
	if strings.HasPrefix(link, "/") {
		a.host.OpenURL(strings.TrimSuffix(siteURL, "/") + link)
		return
	}
	pfx, rest := fromGuide, link
	if i := strings.IndexByte(link, ':'); i > 0 {
		pfx, rest = link[:i], link[i+1:]
	}
	if i := strings.IndexByte(rest, '#'); i >= 0 {
		rest = rest[:i]
	}
	c := a.data
	if s := c.subject(pfx); s != nil {
		if t := c.topic(pfx, rest); t != nil {
			a.Go(route{page: "topic", a: pfx, b: rest})
		} else {
			a.Go(route{page: "subject", a: pfx})
		}
		return
	}
	g := c.guide(pfx)
	if g == nil {
		return
	}
	key := string(g.Key)
	parts := strings.Split(rest, "/")
	gm := g.game(parts[0])
	switch {
	case gm == nil:
		a.Go(route{page: "guide", a: key})
	case len(parts) == 1:
		a.Go(route{page: "game", a: key, b: parts[0]})
	case gm.mode(parts[1]) != nil:
		a.Go(route{page: "mode", a: key, b: parts[0], c: parts[1]})
	case g.Maps[parts[0]+"/"+parts[1]] != nil:
		a.Go(route{page: "map", a: key, b: parts[0] + "/" + parts[1]})
	default:
		a.Go(route{page: "game", a: key, b: parts[0]})
	}
}

/* ---------- accueil ---------- */

func (a *App) dayTopic() *Topic {
	c := a.data
	if c.topics == 0 {
		return nil
	}
	t := a.now()
	n := (t.Year()*372 + int(t.Month())*31 + t.Day()) * 7919 % c.topics
	for _, s := range c.Subjects {
		if n < len(s.Topics) {
			return s.Topics[n]
		}
		n -= len(s.Topics)
	}
	return nil
}

func (a *App) topicRow(d *Doc, t *Topic, lines int) {
	s := t.subject
	lv := t.Level
	badge := noIcon(s.Levels[itoa(lv)])
	d.Row(Row{Title: plain(string(t.Title)), Sub: plain(string(t.Summary)), Lines: lines, Mark: hexColor(string(s.Color), th.Cyan), Badge: badge, BadgeCol: levelColor(lv), Meta: noIcon(string(s.Label))},
		func() { a.Go(route{page: "topic", a: string(s.Key), b: string(t.ID)}) })
}

func (a *App) pageHome(d *Doc) {
	c := a.data
	cc := d.c
	// le panneau d'accueil : coins de HUD, comme le réveil du site
	x0, w0 := d.X, d.W
	pad := d.s(34)
	inner := func() {
		d.X, d.W = x0+pad, w0-2*pad
		d.Y += pad
		d.Plain("Les cours et les guides de Wakey, sur ton PC.", a.fd(34), th.Text)
		d.Gap(14)
		d.Rich(plural(len(c.Subjects), "matière", "matières")+", "+plural(c.topics, "fiche de cours", "fiches de cours")+", "+plural(c.games(), "jeu", "jeux")+" expliqués et "+plural(c.questions(), "question", "questions")+" de QCM : le même contenu que wakey-bot.fr, lisible même sans connexion. Il se met à jour tout seul.", a.f(16.5), th.Muted)
		d.Gap(24)
		d.Buttons(
			btnItem{icCours, "Parcourir les cours", btnPrimary, func() { a.Nav("cours") }},
			btnItem{icGame, "Guides de jeux", btnLine, func() { a.Nav("guides") }},
			btnItem{icPolitique, "La politique en France", btnLine, func() { a.Nav("politique") }},
			btnItem{icQuiz, "Faire un QCM", btnLine, func() { a.Nav("qcm") }},
		)
		d.Y += pad
		d.X, d.W = x0, w0
	}
	h := d.measure(inner)
	if d.vis(d.Y, h) {
		r := Rect{x0, d.Y, w0, h}
		cc.Fill(r, 0, th.Night.A(0xE0))
		cc.GradPoly([]int{r.X, r.Y, r.X + r.W, r.Y, r.X + r.W, r.Y + max(2, d.s(3)), r.X, r.Y + max(2, d.s(3))}, 0xFFFFC53D, th.Rose)
		a.hud(cc, r, th.Cyan.A(0xCC))
	}
	inner()
	a.homeNews(d)

	if t := a.dayTopic(); t != nil {
		d.H2("La fiche du jour")
		a.topicRow(d, t, 2)
	}
	if rec := a.prefs.recentTopics(c, 4); len(rec) > 0 {
		d.H2("Reprendre là où tu t'étais arrêté")
		for _, t := range rec {
			a.topicRow(d, t, 1)
		}
	}
	d.H2("Les guides de jeux")
	var chips []Chip
	for _, g := range c.Guides {
		key := string(g.Key)
		chips = append(chips, Chip{Label: string(g.Name), Col: guideColor(g), Fn: func() { a.Go(route{page: "guide", a: key}) }})
	}
	d.Chips(chips)
}

// L'accueil, en direct : le serveur Discord de Wakey, ses chiffres et les dernières nouveautés (store.go : RefreshNews)
func (a *App) homeNews(d *Doc) {
	n := a.news
	if n == nil {
		return
	}
	invite := firstNonEmpty(n.Links.Support, n.Discord.Invite)
	d.H2("Wakey en direct")
	online := ""
	if n.Discord.Online > 0 {
		online = num(n.Discord.Online) + " en ligne en ce moment"
	}
	stats := []Stat{
		{Value: num(n.Discord.Members), Label: "Membres sur le Discord", Sub: firstNonEmpty(online, "Le serveur de Wakey"), Col: 0xFF8C9BFF, Fn: func() { a.host.OpenURL(invite) }},
		{Value: num(n.Bot.Servers), Label: "Serveurs avec Wakey", Sub: "Ajoute-le au tien", Col: th.Sun, Fn: func() { a.host.OpenURL(n.Links.Add) }},
		{Value: num(n.Bot.Users), Label: "Membres touchés", Sub: "Sur tous ces serveurs", Col: th.Rose},
		{Value: num(n.Bot.Commands), Label: "Commandes", Sub: "Cours, jeux, musique…", Col: th.Cyan, Fn: func() { a.host.OpenURL(siteURL + "#commands") }},
	}
	if n.Discord.Members == 0 {
		stats = stats[1:]
	}
	d.Stats(stats, 4)
	d.Buttons(
		btnItem{icOpen, "Rejoindre le Discord", btnPrimary, func() { a.host.OpenURL(invite) }},
		btnItem{icOpen, "Tableau de bord", btnLine, func() { a.host.OpenURL(firstNonEmpty(n.Links.Dashboard, "https://dashboard.wakey-bot.fr")) }},
	)
	if len(n.Items) == 0 {
		return
	}
	d.H2("Les nouveautés")
	marks := []Color{th.Sun, th.Rose, th.Cyan, th.Violet, th.OK}
	for i, it := range n.Items {
		if i >= 4 {
			break
		}
		meta := ""
		if it.Date > 0 {
			t := time.UnixMilli(it.Date).Local()
			meta = itoa(t.Day()) + " " + frMonths[t.Month()-1] + " " + itoa(t.Year())
		}
		link := firstNonEmpty(it.URL, invite)
		d.Row(Row{Title: noIcon(it.Title), Sub: it.Text, Lines: 3, Mark: marks[i%len(marks)], Meta: meta}, func() { a.host.OpenURL(link) })
	}
}

/* ---------- cours ---------- */

func (a *App) pageCours(d *Doc) {
	c := a.data
	d.H1("Cours")
	d.Lead(plural(len(c.Subjects), "matière", "matières") + " et " + plural(c.topics, "fiche", "fiches") + ", du collège au supérieur : l'essentiel, des exemples et ce qu'il faut retenir.")
	for _, g := range groupNames {
		var subs []*Subject
		for _, s := range c.Subjects {
			if string(s.Group) == g.key && (string(s.Sub) == g.sub) {
				subs = append(subs, s)
			}
		}
		if len(subs) == 0 {
			continue
		}
		d.H2(g.name)
		var ts []Tile
		for _, s := range subs {
			ts = append(ts, Tile{Title: noIcon(string(s.Label)), Desc: plain(string(s.Desc)), Meta: plural(len(s.Topics), "fiche", "fiches"), Col: hexColor(string(s.Color), th.Cyan)})
		}
		d.Tiles(ts, a.cols(d), func(i int) { a.Go(route{page: "subject", a: string(subs[i].Key)}) })
	}
	// matières d'un groupe inconnu (ajoutées au site après cette version de l'appli)
	known := map[string]bool{}
	for _, g := range groupNames {
		known[g.key+"/"+g.sub] = true
	}
	var other []*Subject
	for _, s := range c.Subjects {
		if !known[string(s.Group)+"/"+string(s.Sub)] {
			other = append(other, s)
		}
	}
	if len(other) > 0 {
		d.H2("Autres matières")
		var ts []Tile
		for _, s := range other {
			ts = append(ts, Tile{Title: noIcon(string(s.Label)), Desc: plain(string(s.Desc)), Meta: plural(len(s.Topics), "fiche", "fiches"), Col: hexColor(string(s.Color), th.Cyan)})
		}
		d.Tiles(ts, a.cols(d), func(i int) { a.Go(route{page: "subject", a: string(other[i].Key)}) })
	}
}

func (a *App) pageSubject(d *Doc, key string) {
	c := a.data
	s := c.subject(key)
	if s == nil {
		d.Empty("Cette matière n'existe plus.")
		return
	}
	d.H1(string(s.Title))
	d.Lead(string(s.Desc))
	d.Gap(18)
	var btns []btnItem
	if len(c.QCM[key]) > 0 {
		btns = append(btns, btnItem{icQuiz, "Faire le QCM", btnPrimary, func() { a.startQuiz(key) }})
	}
	btns = append(btns, btnItem{icOpen, "Ouvrir sur le site", btnLine, func() { a.host.OpenURL(siteURL + "cours/" + key + "/") }})
	d.Buttons(btns...)
	var order []string
	bySec := map[string][]*Topic{}
	for _, t := range s.Topics {
		k := string(t.Section)
		if _, ok := bySec[k]; !ok {
			order = append(order, k)
		}
		bySec[k] = append(bySec[k], t)
	}
	for _, sec := range order {
		if sec != "" {
			d.H2(noIcon(sec))
		} else {
			d.Gap(20)
		}
		for _, t := range bySec[sec] {
			lv := t.Level
			t := t
			d.Row(Row{Title: plain(string(t.Title)), Sub: plain(string(t.Summary)), Lines: 2, Badge: noIcon(s.Levels[itoa(lv)]), BadgeCol: levelColor(lv)},
				func() { a.Go(route{page: "topic", a: key, b: string(t.ID)}) })
		}
	}
}

func (a *App) pageTopic(d *Doc, sk, id string) {
	c := a.data
	t := c.topic(sk, id)
	if t == nil {
		d.Empty("Cette fiche n'existe plus.")
		return
	}
	s := t.subject
	scol := hexColor(string(s.Color), th.Cyan)
	d.H1(plain(string(t.Title)))
	// niveau et partie
	x := d.X
	if d.vis(d.Y, d.s(24)) {
		x += a.pill(d.c, x, d.Y, noIcon(s.Levels[itoa(t.Level)]), levelColor(t.Level)) + d.s(8)
		if t.Section != "" {
			x += a.pill(d.c, x, d.Y, noIcon(string(t.Section)), scol) + d.s(8)
		}
	}
	d.Gap(44)
	d.Rich(string(t.Summary), a.f(17.5), th.Body)
	d.Gap(20)
	fav := a.prefs.isFav(sk + "/" + id)
	favLabel, favIc := "Ajouter aux favoris", icStar
	if fav {
		favLabel, favIc = "Dans tes favoris", icStarOn
	}
	d.Buttons(
		btnItem{favIc, favLabel, btnLine, func() {
			on := a.prefs.toggleFav(sk + "/" + id)
			if on {
				a.Toast("Ajoutée aux favoris", false)
			} else {
				a.Toast("Retirée des favoris", false)
			}
		}},
		btnItem{icOpen, "Ouvrir sur le site", btnQuiet, func() { a.host.OpenURL(topicURL(t)) }},
	)
	if t.Diagram != "" {
		d.Gap(26)
		a.diagram(d, string(t.Diagram), scol)
	}
	for _, p := range t.Points {
		d.Gap(30)
		d.Plain(plain(string(p.Title)), a.fd(19.5), th.Text)
		d.Gap(10)
		d.Course(string(p.Text), a.f(15.5))
	}
	if t.Example != "" {
		d.Gap(28)
		d.Box("Exemple", th.Cyan, func() { d.Course(string(t.Example), a.f(15.5)) })
	}
	if t.Tip != "" {
		d.Gap(16)
		d.Box("À retenir", th.Sun, func() { d.Course(string(t.Tip), a.f(15.5)) })
	}
	if len(t.Related) > 0 {
		var chips []Chip
		for _, rid := range t.Related {
			rs, rid2 := sk, rid
			if i := strings.IndexByte(rid, ':'); i > 0 {
				rs, rid2 = rid[:i], rid[i+1:]
			}
			if rt := c.topic(rs, rid2); rt != nil {
				rs, rid2 := rs, rid2
				chips = append(chips, Chip{Label: plain(string(rt.Title)), Col: scol, Fn: func() { a.Go(route{page: "topic", a: rs, b: rid2}) }})
			}
		}
		if len(chips) > 0 {
			d.H2("Fiches liées")
			d.Chips(chips)
		}
	}
	// fiche suivante de la matière
	for i, x := range s.Topics {
		if x == t && i+1 < len(s.Topics) {
			n := s.Topics[i+1]
			d.H2("Fiche suivante")
			d.Row(Row{Title: plain(string(n.Title)), Sub: plain(string(n.Summary)), Lines: 1, Mark: scol}, func() {
				a.stack = a.stack[:len(a.stack)-1] // on avance dans la matière sans empiler les fiches
				a.Go(route{page: "topic", a: sk, b: string(n.ID)})
			})
			break
		}
	}
	if len(c.QCM[sk]) > 0 {
		d.Gap(6)
		d.Buttons(btnItem{icQuiz, "Le QCM de " + noIcon(string(s.Label)), btnLine, func() { a.startQuiz(sk) }})
	}
}

// diagram : schéma en texte à chasse fixe (comme le bloc <pre> du site)
func (a *App) diagram(d *Doc, src string, col Color) {
	lines := strings.Split(strings.TrimRight(src, "\n"), "\n")
	f := a.fm(13.5)
	lh := int(f.Size * 1.55)
	pad := d.s(20)
	h := len(lines)*lh + 2*pad
	if d.vis(d.Y, h) {
		r := Rect{d.X, d.Y, d.W, h}
		d.c.Fill(r, d.s(12), 0xF0080B22)
		d.c.Stroke(r, d.s(12), col.A(0x50), 1)
		d.c.Clip(r.Inter(a.clip))
		for i, l := range lines {
			y := d.Y + pad + i*lh
			if y+lh >= d.top && y <= d.bottom {
				d.c.Text(Rect{d.X + pad, y, d.W*3 + 2000, lh}, l, f, 0xFFCFE9FF, Left)
			}
		}
		d.c.Clip(a.clip)
	}
	d.Y += h
}

/* ---------- guides ---------- */

func guideColor(g *Guide) Color {
	for _, k := range g.seriesOrder() {
		return hexColor(string(g.Series[k].Color), th.Sun)
	}
	return th.Sun
}

func (a *App) pageGuides(d *Doc) {
	c := a.data
	d.H1("Guides de jeux")
	d.Lead("Histoire, modes, cartes et secrets de " + plural(c.games(), "jeu", "jeux") + " : tout est lisible hors ligne.")
	d.Gap(22)
	var ts []Tile
	for _, g := range c.Guides {
		desc := plain(string(g.Lead))
		if desc == "" {
			var ls []string
			for _, k := range g.seriesOrder() {
				ls = append(ls, string(g.Series[k].Label))
			}
			desc = strings.Join(ls, ", ")
		}
		ts = append(ts, Tile{Title: string(g.Name), Desc: desc, Meta: guideMeta(g), Col: guideColor(g)})
	}
	d.Tiles(ts, a.cols(d), func(i int) { a.Go(route{page: "guide", a: string(c.Guides[i].Key)}) })
}

func guideMeta(g *Guide) string {
	s := plural(len(g.Games), "jeu", "jeux")
	if len(g.Maps) > 0 {
		s += ", " + plural(len(g.Maps), "fiche", "fiches")
	}
	return s
}

func (a *App) pageGuide(d *Doc, key string) {
	g := a.data.guide(key)
	if g == nil {
		d.Empty("Ce guide n'existe plus.")
		return
	}
	d.guide = string(g.Prefix)
	d.H1(string(g.Name))
	if g.Lead != "" {
		d.Lead(string(g.Lead))
	}
	series := g.seriesOrder()
	cur := a.filter[key]
	if len(series) > 1 {
		d.Gap(20)
		chips := []Chip{{Label: "Tous", On: cur == "", Fn: func() { delete(a.filter, key) }}}
		for _, k := range series {
			k := k
			chips = append(chips, Chip{Label: string(g.Series[k].Label), Col: hexColor(string(g.Series[k].Color), th.Sun), On: cur == k, Fn: func() { a.filter[key] = k }})
		}
		d.Chips(chips)
		if sr, ok := g.Series[cur]; ok && sr.Desc != "" {
			d.Gap(12)
			d.Rich(string(sr.Desc), a.f(14), th.Muted)
		}
	}
	d.Gap(20)
	for _, gm := range g.Games {
		if cur != "" && string(gm.Series) != cur {
			continue
		}
		gm := gm
		meta := strings.Trim(gm.year()+", "+string(gm.Studio), ", ")
		col := th.Sun
		if sr, ok := g.Series[string(gm.Series)]; ok {
			col = hexColor(string(sr.Color), th.Sun)
		}
		d.Row(Row{Title: string(gm.Title), Sub: plain(string(gm.Tagline)), Lines: 2, Meta: meta, Mark: col}, func() { a.Go(route{page: "game", a: key, b: string(gm.Slug)}) })
	}
	if len(g.Glossary) > 0 {
		d.H2("Le vocabulaire")
		var defs [][2]string
		for _, p := range g.Glossary {
			if len(p) >= 2 {
				defs = append(defs, [2]string{p[0], p[1]})
			}
		}
		d.blocks([]block{{kind: bDefs, defs: defs}}, "gloss")
	}
}

func (a *App) pageGame(d *Doc, key, slug string) {
	g := a.data.guide(key)
	var gm *Game
	if g != nil {
		gm = g.game(slug)
	}
	if gm == nil {
		d.Empty("Ce jeu n'existe plus.")
		return
	}
	d.guide = string(g.Prefix)
	d.H1(string(gm.Title))
	if gm.Tagline != "" {
		d.Lead(string(gm.Tagline))
	}
	d.Gap(22)
	var facts [][2]string
	add := func(k, v string) {
		if strings.TrimSpace(v) != "" {
			facts = append(facts, [2]string{k, v})
		}
	}
	add("Sortie", firstNonEmpty(string(gm.Released), gm.year()))
	add("Studio", string(gm.Studio))
	add("Plateformes", string(gm.Platforms))
	add("Époque", string(gm.Era))
	if sr, ok := g.Series[string(gm.Series)]; ok {
		add("Série", string(sr.Label))
	}
	d.Facts(facts)
	if gm.Intro != "" {
		d.Gap(24)
		d.Blocks(string(gm.Intro), "intro:"+slug)
	}
	if len(gm.Essentials) > 0 {
		d.H2("L'essentiel")
		for i, e := range gm.Essentials {
			if i > 0 {
				d.Gap(6)
			}
			d.bullet("•", 0, e, a.f(15.5))
		}
	}
	if len(gm.Modes) > 0 {
		d.H2("Les modes de jeu")
		for _, m := range gm.Modes {
			id := string(m.ID)
			badge := ""
			if n := len(m.Missions); n > 0 {
				badge = plural(n, "mission", "missions")
			} else if n := len(m.Maps); n > 0 {
				badge = plural(n, "carte", "cartes")
			}
			d.Row(Row{Title: noIcon(string(m.Label)), Sub: plain(string(m.Short)), Badge: badge, BadgeCol: th.Cyan}, func() { a.Go(route{page: "mode", a: key, b: slug, c: id}) })
		}
	}
	if len(gm.Stores) > 0 {
		d.H2("Où y jouer")
		var defs [][2]string
		for _, st := range gm.Stores {
			v := string(st.Price)
			if st.Note != "" {
				v = strings.Trim(v+". "+string(st.Note), ". ")
			}
			defs = append(defs, [2]string{string(st.Where), v})
		}
		d.Facts(defs)
		d.Gap(8)
		d.Plain("Prix indicatifs, hors promotions.", a.f(12.5), th.Faint)
	}
	d.Gap(26)
	d.Buttons(btnItem{icOpen, "Ouvrir sur le site", btnLine, func() { a.host.OpenURL(string(g.URL) + slug + "/") }})
}

func firstNonEmpty(v ...string) string {
	for _, s := range v {
		if strings.TrimSpace(s) != "" {
			return s
		}
	}
	return ""
}

func (a *App) pageMode(d *Doc, key, slug, id string) {
	g := a.data.guide(key)
	var gm *Game
	if g != nil {
		gm = g.game(slug)
	}
	var m *Mode
	if gm != nil {
		m = gm.mode(id)
	}
	if m == nil {
		d.Empty("Cette page n'existe plus.")
		return
	}
	d.guide = string(g.Prefix)
	d.H1(noIcon(string(m.Label)) + " de " + string(gm.Short))
	if m.Short != "" {
		d.Lead(string(m.Short))
	}
	d.Gap(24)
	d.Blocks(string(m.Body), "mode:"+slug+"/"+id)
	if len(m.Missions) > 0 {
		title := string(m.MissionsTitle)
		if title == "" {
			title = "Les missions"
		}
		d.H2(title)
		for i, mi := range m.Missions {
			if i > 0 {
				d.Gap(8)
			}
			name := string(mi.Name)
			if mi.Where != "" {
				name += " (" + string(mi.Where) + ")"
			}
			d.spoiler(block{kind: bSpoiler, text: name, sub: parseBlocks(string(mi.Body))}, "mission:"+slug+"/"+id+"/"+itoa(i))
		}
	}
	if len(m.Maps) > 0 {
		unit := "Les cartes"
		if m.Unit != "" {
			unit = capFirst(string(m.Unit))
		}
		d.H2(unit)
		for _, mid := range m.Maps {
			k := slug + "/" + mid
			mc := g.Maps[k]
			if mc == nil {
				continue
			}
			d.Row(Row{Title: string(mc.Name), Sub: plain(string(mc.Intro)), Lines: 2, Badge: string(mc.When), BadgeCol: th.Violet}, func() { a.Go(route{page: "map", a: key, b: k}) })
		}
	}
	d.Gap(26)
	d.Buttons(btnItem{icOpen, "Ouvrir sur le site", btnLine, func() { a.host.OpenURL(string(g.URL) + slug + "/" + id + ".html") }})
}

func (a *App) pageMap(d *Doc, key, mk string) {
	g := a.data.guide(key)
	var mc *MapCard
	if g != nil {
		mc = g.Maps[mk]
	}
	if mc == nil {
		d.Empty("Cette fiche n'existe plus.")
		return
	}
	d.guide = string(g.Prefix)
	d.H1(string(mc.Name))
	gm := g.game(string(mc.Game))
	if gm != nil {
		d.Plain(string(gm.Title)+firstNonEmpty(map[bool]string{true: ", " + string(mc.When)}[mc.When != ""]), a.f(15), th.Muted)
	}
	if len(mc.Facts) > 0 {
		d.Gap(22)
		var facts [][2]string
		for _, p := range mc.Facts {
			if len(p) >= 2 {
				facts = append(facts, [2]string{p[0], p[1]})
			}
		}
		d.Facts(facts)
	}
	if mc.Intro != "" {
		d.Gap(24)
		d.Blocks(string(mc.Intro), "mapintro:"+mk)
	}
	if mc.Body != "" {
		d.Gap(16)
		d.Blocks(string(mc.Body), "map:"+mk)
	}
	if mc.Quest != "" {
		d.H2(firstNonEmpty(string(mc.QuestTitle), "La quête"))
		d.Blocks(string(mc.Quest), "quest:"+mk)
	}
	d.Gap(26)
	parts := strings.SplitN(mk, "/", 2)
	d.Buttons(btnItem{icOpen, "Ouvrir sur le site", btnLine, func() { a.host.OpenURL(string(g.URL) + parts[0] + "/" + parts[len(parts)-1] + ".html") }})
}

/* ---------- QCM ---------- */

func (a *App) pageQcm(d *Doc) {
	c := a.data
	d.H1("QCM")
	d.Lead(plural(c.questions(), "question", "questions") + " pour vérifier ce que tu as retenu. Chaque réponse est expliquée, avec un lien vers la fiche du cours.")
	d.Gap(22)
	for _, s := range c.Subjects {
		qs := c.QCM[string(s.Key)]
		if len(qs) == 0 {
			continue
		}
		key := string(s.Key)
		badge, bcol := "", th.OK
		if b, ok := a.prefs.Best[key]; ok {
			badge = "Record : " + itoa(b) + "/" + itoa(len(qs))
			if b*2 < len(qs) {
				bcol = th.Sun
			}
		}
		d.Row(Row{Title: noIcon(string(s.Label)), Sub: plural(len(qs), "question", "questions"), Mark: hexColor(string(s.Color), th.Cyan), Badge: badge, BadgeCol: bcol}, func() { a.startQuiz(key) })
	}
}

func (a *App) startQuiz(key string) {
	qs := a.data.QCM[key]
	order := rand.New(rand.NewSource(time.Now().UnixNano())).Perm(len(qs))
	a.quiz = &quizState{subj: key, order: order, chosen: -1}
	if a.top().page == "quiz" {
		a.target, a.top().scroll = 0, 0
		a.host.Invalidate()
		return
	}
	a.Go(route{page: "quiz", a: key})
}

func (a *App) answer(i int) {
	q := a.quiz
	if q == nil || q.chosen >= 0 || q.i >= len(q.order) {
		return
	}
	qs := a.data.QCM[q.subj]
	q.chosen = i
	if qs[q.order[q.i]].A == i {
		q.score++
	}
	a.host.Invalidate()
}

func (a *App) quizNext() {
	q := a.quiz
	if q == nil || q.chosen < 0 {
		return
	}
	q.i++
	q.chosen = -1
	if q.i >= len(q.order) {
		a.prefs.setBest(q.subj, q.score)
	}
	a.target, a.top().scroll = 0, 0
	a.host.Invalidate()
}

func (a *App) quizKey(r rune) bool {
	q := a.quiz
	if q == nil {
		return false
	}
	switch {
	case r >= '1' && r <= '9':
		a.answer(int(r - '1'))
	case r >= 'a' && r <= 'f':
		a.answer(int(r - 'a'))
	case r >= 'A' && r <= 'F':
		a.answer(int(r - 'A'))
	default:
		return false
	}
	return true
}

func (a *App) pageQuiz(d *Doc, key string) {
	c := a.data
	s := c.subject(key)
	qs := c.QCM[key]
	if s == nil || len(qs) == 0 {
		d.Empty("Ce QCM n'existe plus.")
		return
	}
	if a.quiz == nil || a.quiz.subj != key || len(a.quiz.order) != len(qs) {
		a.quiz = &quizState{subj: key, order: rand.New(rand.NewSource(time.Now().UnixNano())).Perm(len(qs)), chosen: -1}
	}
	q := a.quiz
	scol := hexColor(string(s.Color), th.Cyan)
	d.H1("QCM : " + noIcon(string(s.Label)))
	// progression : une case par question
	n := len(q.order)
	gap := d.s(4)
	cw := (d.W - gap*(n-1)) / n
	if d.vis(d.Y, d.s(6)) {
		for i := 0; i < n; i++ {
			col := th.Night3
			switch {
			case i < q.i:
				col = th.Cyan.A(0xB0)
			case i == q.i:
				col = th.Sun
			}
			d.c.Fill(Rect{d.X + i*(cw+gap), d.Y, cw, d.s(6)}, d.s(3), col)
		}
	}
	d.Gap(28)
	if q.i >= n {
		a.quizEnd(d, s, q, len(qs))
		return
	}
	qq := qs[q.order[q.i]]
	x0, w0 := d.X, d.W
	pad := d.s(30)
	inner := func() {
		d.X, d.W = x0+pad, w0-2*pad
		d.Y += pad
		d.Plain("Question "+itoa(q.i+1)+" sur "+itoa(n), a.fb(13), scol)
		d.Gap(10)
		d.Rich(string(qq.Q), a.fd(22), th.Text)
		d.Gap(22)
		for i, o := range qq.O {
			if i > 0 {
				d.Gap(10)
			}
			a.option(d, i, o, qq, q)
		}
		if q.chosen >= 0 {
			d.Gap(20)
			ok := q.chosen == qq.A
			label, col := "Bonne réponse", th.OK
			if !ok {
				label, col = "Pas tout à fait", th.Bad
			}
			d.Box(label, col, func() {
				d.Rich(string(qq.E), a.f(15.5), th.Body)
				if qq.See != "" {
					see := string(qq.See)
					ss, sid := key, see
					if i := strings.IndexByte(see, ':'); i > 0 {
						ss, sid = see[:i], see[i+1:]
					}
					if t := c.topic(ss, sid); t != nil {
						d.Gap(8)
						d.Rich("Revoir la fiche : ["+plain(string(t.Title))+"]("+ss+":"+sid+")", a.f(14.5), th.Muted)
					}
				}
			})
			d.Gap(20)
			label2 := "Question suivante"
			if q.i+1 >= n {
				label2 = "Voir le résultat"
			}
			d.Buttons(btnItem{icNext, label2, btnPrimary, a.quizNext})
			d.Gap(8)
			d.Plain("Entrée pour continuer", a.f(12.5), th.Faint)
		} else {
			d.Gap(16)
			d.Plain("Clique sur une réponse, ou tape son numéro (1 à "+itoa(len(qq.O))+").", a.f(12.5), th.Faint)
		}
		d.Y += pad
		d.X, d.W = x0, w0
	}
	h := d.measure(inner)
	if d.vis(d.Y, h) {
		r := Rect{x0, d.Y, w0, h}
		d.c.Fill(r, 0, th.Night.A(0xE6))
		a.hud(d.c, r, scol.A(0xCC))
	}
	inner()
}

func (a *App) option(d *Doc, i int, text string, qq *Question, q *quizState) {
	c := d.c
	letter := string(rune('A' + i))
	f := a.f(15.5)
	tx := d.X + d.s(62)
	tw := d.W - d.s(62) - d.s(18)
	th0 := d.measure(func() { d.Y += d.flow(tx, d.Y, tw, inline(text), f, th.Body, 0) })
	h := max(d.s(52), th0+d.s(28))
	r := Rect{d.X, d.Y, d.W, h}
	if d.vis(r.Y, r.H) {
		hot := q.chosen < 0 && a.hover(r)
		fill, line, lc := th.Night2.A(0xC0), th.Line2, th.Muted
		switch {
		case q.chosen >= 0 && i == qq.A:
			fill, line, lc = th.OK.A(0x22), th.OK.A(0xC0), th.OK
		case q.chosen == i:
			fill, line, lc = th.Bad.A(0x22), th.Bad.A(0xC0), th.Bad
		case hot:
			fill, line, lc = th.Night3.A(0xC0), th.Cyan.A(0x90), th.Cyan
		}
		c.Fill(r, d.s(12), fill)
		c.Stroke(r, d.s(12), line, 1)
		box := Rect{d.X + d.s(14), d.Y + (h-d.s(32))/2, d.s(32), d.s(32)}
		c.Lines(chamfer(box, d.s(6)), lc.A(0xC0), 1)
		ic := letter
		fnt := a.fb(14)
		if q.chosen >= 0 && i == qq.A {
			ic, fnt = icCheck, a.fi(12)
		} else if q.chosen == i {
			ic, fnt = icClose, a.fi(11)
		}
		c.Text(box, ic, fnt, lc, Center)
		d.flow(tx, d.Y+(h-th0)/2, tw, inline(text), f, th.Body, 0)
		if q.chosen < 0 {
			k := i
			a.addHit(r, func() { a.answer(k) })
		}
	}
	d.Y += h
}

func (a *App) quizEnd(d *Doc, s *Subject, q *quizState, n int) {
	x0, w0 := d.X, d.W
	pad := d.s(34)
	key := string(s.Key)
	inner := func() {
		d.X, d.W = x0+pad, w0-2*pad
		d.Y += pad
		d.Plain("Ton score", a.fb(13), th.Muted)
		d.Gap(14)
		sh := d.s(64)
		if d.vis(d.Y, sh) {
			col := th.OK
			if q.score*2 < n {
				col = th.Sun
			}
			x := a.seg(d.c, d.X, d.Y, sh, itoa(q.score), col, true)
			d.c.Text(Rect{x + d.s(4), d.Y, d.s(200), sh}, "sur "+itoa(n), a.fd(24), th.Muted, Left)
		}
		d.Y += sh
		d.Gap(20)
		msg := "Il reste des notions à revoir : relis les fiches, puis retente ta chance."
		switch {
		case q.score == n:
			msg = "Sans faute. Tout est acquis."
		case q.score*10 >= n*8:
			msg = "Très bien : il ne manque presque rien."
		case q.score*2 >= n:
			msg = "Pas mal : encore un petit effort sur les questions manquées."
		}
		d.Plain(msg, a.f(16.5), th.Body)
		if b, ok := a.prefs.Best[key]; ok {
			d.Gap(6)
			d.Plain("Ton record : "+itoa(b)+" sur "+itoa(n)+".", a.f(14), th.Faint)
		}
		d.Gap(24)
		d.Buttons(
			btnItem{icRefresh, "Recommencer", btnPrimary, func() { a.startQuiz(key) }},
			btnItem{icCours, "Revoir les fiches", btnLine, func() {
				a.stack = a.stack[:len(a.stack)-1]
				a.Go(route{page: "subject", a: key})
			}},
		)
		d.Y += pad
		d.X, d.W = x0, w0
	}
	h := d.measure(inner)
	if d.vis(d.Y, h) {
		r := Rect{x0, d.Y, w0, h}
		d.c.Fill(r, 0, th.Night.A(0xE6))
		a.hud(d.c, r, th.Sun.A(0xCC))
	}
	inner()
}

/* ---------- favoris ---------- */

func (a *App) pageFavs(d *Doc) {
	c := a.data
	d.H1("Favoris")
	d.Lead("Les fiches marquées d'une étoile. Elles restent sur ce PC.")
	d.Gap(22)
	var favs []*Topic
	for _, k := range a.prefs.Fav {
		p := strings.SplitN(k, "/", 2)
		if len(p) == 2 {
			if t := c.topic(p[0], p[1]); t != nil {
				favs = append(favs, t)
			}
		}
	}
	if len(favs) == 0 {
		d.Empty("Aucune fiche pour l'instant : ouvre une fiche et clique sur « Ajouter aux favoris ».")
	}
	for _, t := range favs {
		a.topicRow(d, t, 1)
	}
	if rec := a.prefs.recentTopics(c, 12); len(rec) > 0 {
		d.H2("Ouvertes récemment")
		for _, t := range rec {
			a.topicRow(d, t, 1)
		}
	}
}

/* ---------- recherche ---------- */

var foldR = strings.NewReplacer("à", "a", "â", "a", "ä", "a", "á", "a", "ç", "c", "é", "e", "è", "e", "ê", "e", "ë", "e", "î", "i", "ï", "i", "í", "i", "ô", "o", "ö", "o", "ó", "o", "ù", "u", "û", "u", "ü", "u", "ú", "u", "ÿ", "y", "œ", "oe", "æ", "ae", "’", "'", "-", " ")

func fold(s string) string { return foldR.Replace(strings.ToLower(s)) }

type hitEntry struct {
	kind  int // 0 fiche, 1 jeu, 2 carte
	title string
	text  string // titre + mots-clés + résumé, sans accents
	head  string // titre sans accents
	t     *Topic
	g     *Guide
	gm    *Game
	mk    string
}

func (a *App) index() []hitEntry {
	if a.idx != nil && a.idxFor == a.data {
		return a.idx
	}
	var out []hitEntry
	for _, s := range a.data.Subjects {
		for _, t := range s.Topics {
			title := plain(string(t.Title))
			out = append(out, hitEntry{kind: 0, title: title, head: fold(title), text: fold(title + " " + strings.Join(t.Tags, " ") + " " + plain(string(t.Summary)) + " " + noIcon(string(s.Label))), t: t})
		}
	}
	for _, g := range a.data.Guides {
		for _, gm := range g.Games {
			out = append(out, hitEntry{kind: 1, title: string(gm.Title), head: fold(string(gm.Title) + " " + string(gm.Short)), text: fold(string(gm.Title) + " " + string(gm.Short) + " " + string(g.Name) + " " + gm.year() + " " + string(gm.Studio) + " " + plain(string(gm.Tagline))), g: g, gm: gm})
		}
		keys := make([]string, 0, len(g.Maps))
		for k := range g.Maps {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		for _, k := range keys {
			mc := g.Maps[k]
			out = append(out, hitEntry{kind: 2, title: string(mc.Name), head: fold(string(mc.Name)), text: fold(string(mc.Name) + " " + plain(string(mc.Intro))), g: g, mk: k})
		}
	}
	a.idx, a.idxFor = out, a.data
	return out
}

func (a *App) pageSearch(d *Doc) {
	q := strings.TrimSpace(a.search)
	d.H1("« " + q + " »")
	terms := strings.Fields(fold(q))
	type scored struct {
		e     *hitEntry
		score int
	}
	var res [3][]scored
	idx := a.index()
	for i := range idx {
		e := &idx[i]
		score := 0
		ok := true
		for _, t := range terms {
			switch {
			case strings.HasPrefix(e.head, t) || strings.Contains(e.head, " "+t):
				score += 6
			case strings.Contains(e.head, t):
				score += 4
			case strings.Contains(e.text, t):
				score += 1
			default:
				ok = false
			}
		}
		if ok && len(terms) > 0 {
			res[e.kind] = append(res[e.kind], scored{e, score})
		}
	}
	total := 0
	for k := range res {
		sort.SliceStable(res[k], func(i, j int) bool { return res[k][i].score > res[k][j].score })
		total += len(res[k])
	}
	if total == 0 {
		d.Gap(10)
		d.Empty("Rien trouvé. Essaie un autre mot, ou un mot plus court.")
		return
	}
	d.Plain(plural(total, "résultat", "résultats"), a.f(15), th.Muted)
	limits := [3]int{30, 15, 15}
	names := [3]string{"Fiches de cours", "Jeux", "Cartes et fiches de jeux"}
	for k := range res {
		if len(res[k]) == 0 {
			continue
		}
		d.H2(names[k])
		for i, sc := range res[k] {
			if i >= limits[k] {
				d.Plain("Et "+plural(len(res[k])-limits[k], "autre", "autres")+" : précise ta recherche.", a.f(13.5), th.Faint)
				break
			}
			e := sc.e
			switch e.kind {
			case 0:
				a.topicRow(d, e.t, 1)
			case 1:
				key, slug := string(e.g.Key), string(e.gm.Slug)
				d.Row(Row{Title: e.title, Sub: plain(string(e.gm.Tagline)), Meta: string(e.g.Name) + ", " + e.gm.year(), Mark: guideColor(e.g)}, func() { a.Go(route{page: "game", a: key, b: slug}) })
			case 2:
				key, mk := string(e.g.Key), e.mk
				mc := e.g.Maps[mk]
				meta := string(e.g.Name)
				if gm := e.g.game(string(mc.Game)); gm != nil {
					meta = string(gm.Title)
				}
				d.Row(Row{Title: e.title, Sub: plain(string(mc.Intro)), Meta: meta, Mark: th.Violet}, func() { a.Go(route{page: "map", a: key, b: mk}) })
			}
		}
	}
}
