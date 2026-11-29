// Mise en page du contenu qui défile : un curseur vertical (Y) qui descend à chaque élément.
// Chaque élément calcule sa hauteur même hors de l'écran (mesures en cache) mais n'est dessiné que s'il est visible.
package main

import (
	"math"
	"strings"
)

type Doc struct {
	a           *App
	c           Canvas
	X, Y, W     int
	top, bottom int
	dry         bool   // mesure seulement (rien n'est dessiné, aucun clic enregistré)
	guide       string // guide de la page : pour les liens relatifs (« black-ops/zombies »)
}

func (d *Doc) s(v int) int       { return d.a.s(v) }
func (d *Doc) Gap(v int)         { d.Y += d.s(v) }
func (d *Doc) vis(y, h int) bool { return !d.dry && y+h >= d.top && y <= d.bottom }

// measure : hauteur qu'occuperait fn, sans rien dessiner
func (d *Doc) measure(fn func()) int {
	y, dry := d.Y, d.dry
	d.dry = true
	fn()
	h := d.Y - y
	d.Y, d.dry = y, dry
	return h
}

func (d *Doc) fontOf(sp span, base Font, col Color) (Font, Color) {
	f := base
	switch sp.st {
	case sBold:
		f.Bold = true
		if !base.Display {
			col = th.Text
		}
	case sItalic:
		f.Italic = true
	case sCode:
		f.Mono, f.Bold, f.Display = true, false, false
		f.Size = base.Size * 0.88
		col = 0xFFA6F4FF
	case sLink:
		f.Bold = true
		col = th.Sun
	}
	return f, col
}

type placed struct {
	x, w, line, si int
	s              string
}

// flow : texte enrichi sur plusieurs lignes dans [x, x+w) à partir de y ; renvoie la hauteur
func (d *Doc) flow(x, y, w int, spans []span, base Font, col Color, maxLines int) int {
	a, c := d.a, d.c
	mul := 1.6
	if base.Display {
		mul = 1.25
	}
	lh := int(math.Round(base.Size * mul))
	var ps []placed
	line, cx := 0, 0
	for si, sp := range spans {
		f, _ := d.fontOf(sp, base, col)
		for pi, part := range strings.Split(sp.text, "\n") {
			if pi > 0 {
				line++
				cx = 0
			}
			for _, wd := range words(part) {
				trimmed := strings.TrimRight(wd, " \t")
				if cx == 0 && trimmed == "" {
					continue
				}
				ww, tw := a.mw(c, wd, f), a.mw(c, trimmed, f)
				if cx > 0 && cx+tw > w {
					line++
					cx = 0
					if trimmed == "" {
						continue
					}
				}
				ps = append(ps, placed{cx, ww, line, si, wd})
				cx += ww
			}
		}
	}
	if len(ps) == 0 {
		return 0
	}
	lines := ps[len(ps)-1].line + 1
	if maxLines > 0 && lines > maxLines {
		n := 0
		for n < len(ps) && ps[n].line < maxLines {
			n++
		}
		ps = ps[:n]
		ell := a.mw(c, "…", base)
		for len(ps) > 1 && ps[len(ps)-1].x+a.mw(c, strings.TrimRight(ps[len(ps)-1].s, " "), base)+ell > w {
			ps = ps[:len(ps)-1]
		}
		last := &ps[len(ps)-1]
		last.s = strings.TrimRight(last.s, " ,;:") + "…"
		lines = maxLines
	}
	if d.dry {
		return lines * lh
	}
	for i := 0; i < len(ps); {
		j := i
		var b strings.Builder
		for j < len(ps) && ps[j].si == ps[i].si && ps[j].line == ps[i].line {
			b.WriteString(ps[j].s)
			j++
		}
		p := ps[i]
		i = j
		ly := y + p.line*lh
		if ly+lh < d.top || ly > d.bottom {
			continue
		}
		sp := spans[p.si]
		f, fc := d.fontOf(sp, base, col)
		s := strings.TrimRight(b.String(), " \t")
		tw := a.mw(c, s, f)
		r := Rect{x + p.x, ly, tw + a.s(4), lh}
		switch sp.st {
		case sCode:
			c.Fill(Rect{r.X - a.s(3), ly + lh*16/100, tw + a.s(6), lh * 68 / 100}, a.s(4), th.Cyan.A(0x16))
		case sLink:
			link := sp.link
			hot := a.hover(r)
			if hot {
				fc = 0xFFFFD27A
				c.Fill(Rect{r.X, ly + lh*80/100, tw, max(1, a.s(1))}, 0, fc)
			}
			guide := d.guide
			a.addHit(r, func() { a.follow(link, guide) })
		}
		c.Text(r, s, f, fc, Left)
	}
	return lines * lh
}

// Rich : un paragraphe de texte enrichi
func (d *Doc) Rich(src string, f Font, col Color) {
	d.Y += d.flow(d.X, d.Y, d.W, inline(src), f, col, 0)
}

func (d *Doc) Plain(src string, f Font, col Color) {
	d.Y += d.flow(d.X, d.Y, d.W, []span{{text: src}}, f, col, 0)
}

func (d *Doc) H1(text string) {
	d.Plain(text, d.a.fd(31), th.Text)
	d.Gap(10)
}

func (d *Doc) H2(text string) {
	d.Gap(26)
	d.Plain(text, d.a.fd(21), th.Text)
	d.Gap(12)
}

func (d *Doc) Lead(text string) {
	d.Rich(text, d.a.f(16.5), th.Muted)
}

// Course : texte d'une fiche de cours (lignes, puces « - » ou « • »)
func (d *Doc) Course(src string, f Font) {
	first := true
	for _, l := range strings.Split(src, "\n") {
		l = strings.TrimRight(l, " ")
		if strings.TrimSpace(l) == "" {
			continue
		}
		if !first {
			d.Gap(6)
		}
		first = false
		t := strings.TrimSpace(l)
		if strings.HasPrefix(t, "- ") || strings.HasPrefix(t, "• ") {
			d.bullet("•", 0, strings.TrimSpace(t[strings.IndexByte(t, ' ')+1:]), f)
			continue
		}
		d.Rich(l, f, th.Body)
	}
}

func (d *Doc) bullet(mark string, depth int, text string, f Font) {
	ind := d.s(22) * depth
	if !d.dry && d.vis(d.Y, int(f.Size*1.6)) {
		col := th.Sun
		if depth > 0 {
			col = th.Faint
		}
		d.c.Text(Rect{d.X + ind, d.Y, d.s(22), int(math.Round(f.Size * 1.6))}, mark, Font{Size: f.Size, Bold: true}, col, Left)
	}
	d.Y += d.flow(d.X+ind+d.s(24), d.Y, d.W-ind-d.s(24), inline(text), f, th.Body, 0)
}

func (d *Doc) Blocks(src, key string) {
	d.blocks(parseBlocks(src), key)
}

func (d *Doc) blocks(bs []block, key string) {
	a := d.a
	body := a.f(15.5)
	for i, b := range bs {
		if i > 0 {
			d.Gap(12)
		}
		switch b.kind {
		case bPara:
			d.Rich(b.text, body, th.Body)
		case bHead:
			if b.level == 3 {
				if i > 0 {
					d.Gap(12)
				}
				d.Plain(plain(b.text), a.fd(19.5), th.Text)
			} else {
				d.Gap(2)
				d.Plain(plain(b.text), a.fb(16), th.Text)
			}
		case bItems:
			n := 0
			for k, it := range b.items {
				if k > 0 {
					d.Gap(5)
				}
				mark := "•"
				if b.ordered && it.depth == 0 {
					n++
					mark = itoa(n) + "."
				} else if it.depth > 0 {
					mark = "◦"
				}
				d.bullet(mark, it.depth, it.text, body)
			}
		case bDefs:
			for k, df := range b.defs {
				if k > 0 {
					d.Gap(8)
				}
				d.Rich(df[0], a.fb(15.5), th.Sun)
				d.Gap(2)
				d.Rich(df[1], body, th.Body)
			}
		case bCallout:
			label, col := "Bon à savoir", th.Cyan
			if b.call == "tip" {
				label, col = "Astuce", th.OK
			} else if b.call == "warn" {
				label, col = "Attention", th.Bad
			}
			d.Box(label, col, func() { d.Course(b.text, body) })
		case bSpoiler:
			d.spoiler(b, key+"/"+itoa(i))
		}
	}
}

// Box : encadré (fond teinté, liseré, petit titre de couleur)
func (d *Doc) Box(label string, col Color, fn func()) {
	pad := d.s(18)
	x0, w0 := d.X, d.W
	inner := func() {
		d.X, d.W = x0+pad, w0-2*pad
		d.Y += pad
		if label != "" {
			d.Plain(label, d.a.fb(13), col)
			d.Gap(4)
		}
		fn()
		d.Y += pad
		d.X, d.W = x0, w0
	}
	h := d.measure(inner)
	if d.vis(d.Y, h) {
		r := Rect{x0, d.Y, w0, h}
		d.c.Fill(r, d.s(12), col.A(0x14))
		d.c.Stroke(r, d.s(12), col.A(0x55), 1)
		d.c.Fill(Rect{x0, d.Y + d.s(14), max(2, d.s(3)), h - d.s(28)}, d.s(2), col)
	}
	inner()
}

func (d *Doc) spoiler(b block, key string) {
	a, c := d.a, d.c
	open := a.open[key]
	hh := d.s(48)
	x0, w0 := d.X, d.W
	h := hh
	if open {
		h += d.measure(func() {
			d.X, d.W = x0+d.s(18), w0-d.s(36)
			d.blocks(b.sub, key)
			d.X, d.W = x0, w0
		}) + d.s(18)
	}
	if d.vis(d.Y, h) {
		r := Rect{x0, d.Y, w0, h}
		head := Rect{x0, d.Y, w0, hh}
		hot := a.hover(head)
		c.Fill(r, d.s(12), th.Night2.A(0xE0))
		c.Stroke(r, d.s(12), map[bool]Color{false: th.Line, true: th.Line2}[hot], 1)
		ic := icNext
		if open {
			ic = icDown
		}
		c.Text(Rect{x0 + d.s(16), d.Y, d.s(18), hh}, ic, a.fi(10), th.Sun, Left)
		c.Text(Rect{x0 + d.s(40), d.Y, w0 - d.s(140), hh}, plain(b.text), a.fb(15), th.Text, Left)
		if !open {
			c.Text(Rect{x0, d.Y, w0 - d.s(18), hh}, "spoilers", a.f(12.5), th.Faint, Right)
		}
		a.addHit(head, func() { a.open[key] = !a.open[key] })
	}
	d.Y += hh
	if open {
		d.X, d.W = x0+d.s(18), w0-d.s(36)
		d.blocks(b.sub, key)
		d.X, d.W = x0, w0
		d.Y += d.s(18)
	}
}

// Facts : tableau « libellé / valeur » (fiches des jeux et des cartes)
func (d *Doc) Facts(pairs [][2]string) {
	a, c := d.a, d.c
	if len(pairs) == 0 {
		return
	}
	lw := min(d.s(170), d.W/3)
	x0, w0 := d.X, d.W
	inner := func() {
		d.Y += d.s(6)
		for i, p := range pairs {
			if i > 0 {
				if d.vis(d.Y, 1) {
					c.Fill(Rect{x0 + d.s(18), d.Y, w0 - d.s(36), 1}, 0, th.Line)
				}
			}
			d.Y += d.s(10)
			y := d.Y
			if d.vis(y, d.s(24)) {
				c.Text(Rect{x0 + d.s(18), y, lw - d.s(10), int(a.px(14) * 1.6)}, p[0], a.f(13.5), th.Faint, Left)
			}
			h := d.flow(x0+d.s(18)+lw, y, w0-lw-d.s(36), inline(p[1]), a.f(14.5), th.Body, 0)
			d.Y = y + h + d.s(10)
		}
		d.Y += d.s(6)
	}
	h := d.measure(inner)
	if d.vis(d.Y, h) {
		r := Rect{x0, d.Y, w0, h}
		c.Fill(r, d.s(12), th.Night.A(0xE6))
		c.Stroke(r, d.s(12), th.Line, 1)
	}
	inner()
}

// Row : une ligne cliquable (titre, sous-titre, badge à droite)
type Row struct {
	Title, Sub, Badge string
	BadgeCol, Mark    Color // Mark : petite barre de couleur à gauche
	Meta              string
	Lines             int // lignes du sous-titre (1 par défaut)
}

func (d *Doc) Row(r Row, fn func()) {
	a, c := d.a, d.c
	x := d.X + d.s(20)
	if r.Mark != 0 {
		x += d.s(10)
	}
	right := d.s(44)
	if r.Badge != "" {
		right += a.mw(c, r.Badge, a.fb(12)) + d.s(28)
	}
	tw := d.W - (x - d.X) - right
	lines := r.Lines
	if lines == 0 {
		lines = 1
	}
	subF := a.f(13.5)
	sh := 0
	if r.Sub != "" {
		sh = d.measure(func() { d.Y += d.flow(x, d.Y, tw, []span{{text: r.Sub}}, subF, th.Muted, lines) })
	}
	h := d.s(16) + int(a.px(15.5)*1.5) + sh + d.s(16)
	if r.Meta != "" {
		h += d.s(20)
	}
	box := Rect{d.X, d.Y, d.W, h}
	if d.vis(d.Y, h) {
		hot := fn != nil && a.hover(box)
		a.panel(c, box, d.s(12), hot)
		if r.Mark != 0 {
			c.Fill(Rect{d.X + d.s(14), d.Y + d.s(16), max(3, d.s(4)), h - d.s(32)}, d.s(2), r.Mark)
		}
		y := d.Y + d.s(16)
		c.Text(Rect{x, y, tw, int(a.px(15.5) * 1.5)}, r.Title, a.fb(15.5), th.Text, Left)
		y += int(a.px(15.5) * 1.5)
		if r.Sub != "" {
			y += d.flow(x, y, tw, []span{{text: r.Sub}}, subF, th.Muted, lines)
		}
		if r.Meta != "" {
			c.Text(Rect{x, y + d.s(2), tw, d.s(18)}, r.Meta, a.f(12.5), th.Faint, Left)
		}
		if r.Badge != "" {
			bw := a.mw(c, r.Badge, a.fb(12)) + d.s(18)
			a.pill(c, d.X+d.W-d.s(40)-bw, d.Y+(h-d.s(24))/2, r.Badge, r.BadgeCol)
		}
		if fn != nil {
			col := th.Faint
			if hot {
				col = th.Sun
			}
			c.Text(Rect{d.X + d.W - d.s(32), d.Y, d.s(16), h}, icNext, a.fi(11), col, Left)
			a.addHit(box, fn)
		}
	}
	d.Y += h + d.s(10)
}

// Tiles : grille de cartes (matières, guides)
type Tile struct {
	Title, Desc, Meta string
	Col               Color
}

func (d *Doc) Tiles(ts []Tile, cols int, pick func(i int)) {
	a, c := d.a, d.c
	if cols < 1 {
		cols = 1
	}
	gap := d.s(14)
	tw := (d.W - gap*(cols-1)) / cols
	th0 := d.s(172)
	for i, t := range ts {
		col := i % cols
		if col == 0 && i > 0 {
			d.Y += th0 + gap
		}
		r := Rect{d.X + col*(tw+gap), d.Y, tw, th0}
		if !d.vis(r.Y, r.H) {
			continue
		}
		hot := a.hover(r)
		a.panel(c, r, d.s(14), hot)
		// bande de couleur en haut, coupée en biais comme les panneaux du site
		bw := min(d.s(84), tw/3)
		c.Poly([]int{r.X + d.s(18), r.Y, r.X + d.s(18) + bw, r.Y, r.X + d.s(18) + bw - d.s(4), r.Y + d.s(4), r.X + d.s(18), r.Y + d.s(4)}, t.Col)
		if hot {
			c.Stroke(r, d.s(14), t.Col.A(0x70), 1)
		}
		x := r.X + d.s(18)
		w := tw - d.s(36)
		y := r.Y + d.s(20)
		c.Text(Rect{x, y, w, d.s(30)}, t.Title, a.fd(18), th.Text, Left)
		y += d.s(34)
		d.flow(x, y, w, []span{{text: t.Desc}}, a.f(13.5), th.Muted, 3)
		c.Text(Rect{x, r.Y + th0 - d.s(34), w, d.s(20)}, t.Meta, a.fb(12.5), mix(t.Col, th.Text, 0.35), Left)
		k := i
		a.addHit(r, func() { pick(k) })
	}
	if len(ts) > 0 {
		d.Y += th0 + gap
	}
}

// Chips : liens courts côte à côte (fiches liées, filtres)
type Chip struct {
	Label string
	Col   Color
	On    bool
	Fn    func()
}

func (d *Doc) Chips(cs []Chip) {
	a, c := d.a, d.c
	x := d.X
	h := d.s(34)
	f := a.fb(13.5)
	for _, ch := range cs {
		w := a.mw(c, ch.Label, f) + d.s(30)
		if x > d.X && x+w > d.X+d.W {
			x = d.X
			d.Y += h + d.s(8)
		}
		r := Rect{x, d.Y, w, h}
		if d.vis(r.Y, r.H) {
			hot := a.hover(r)
			col := ch.Col
			if col == 0 {
				col = th.Cyan
			}
			switch {
			case ch.On:
				c.Fill(r, h/2, col.A(0x30))
				c.Stroke(r, h/2, col.A(0xC0), 1)
			case hot:
				c.Fill(r, h/2, col.A(0x18))
				c.Stroke(r, h/2, col.A(0x80), 1)
			default:
				c.Fill(r, h/2, th.Night.A(0xD0))
				c.Stroke(r, h/2, th.Line2, 1)
			}
			tc := th.Body
			if ch.On || hot {
				tc = th.Text
			}
			c.Text(Rect{x + d.s(15), r.Y, w, h}, ch.Label, f, tc, Left)
			if ch.Fn != nil {
				a.addHit(r, ch.Fn)
			}
		}
		x += w + d.s(8)
	}
	d.Y += h
}

func (d *Doc) Buttons(items ...btnItem) {
	a, c := d.a, d.c
	x := d.X
	h := d.s(42)
	for _, b := range items {
		w := a.btnW(c, b.icon, b.label)
		if d.vis(d.Y, h) {
			a.button(c, Rect{x, d.Y, w, h}, b.icon, b.label, b.kind, b.fn)
		}
		x += w + d.s(10)
	}
	d.Y += h
}

type btnItem struct {
	icon, label string
	kind        btnKind
	fn          func()
}

func (d *Doc) Empty(text string) {
	a, c := d.a, d.c
	h := d.s(96)
	if d.vis(d.Y, h) {
		r := Rect{d.X, d.Y, d.W, h}
		c.Fill(r, d.s(14), th.Night.A(0x90))
		c.Stroke(r, d.s(14), th.Line, 1)
		c.Text(r, text, a.f(14.5), th.Muted, Center)
	}
	d.Y += h
}

// Stats : grands chiffres en tuiles (accueil : le serveur Discord et Wakey en direct)
type Stat struct {
	Value, Label, Sub string
	Col               Color
	Fn                func()
}

func (d *Doc) Stats(ss []Stat, cols int) {
	a, c := d.a, d.c
	gap := d.s(14)
	if d.W < d.s(620) {
		cols = 2
	}
	tw := (d.W - gap*(cols-1)) / cols
	th0 := d.s(118)
	for i, st := range ss {
		col := i % cols
		if col == 0 && i > 0 {
			d.Y += th0 + gap
		}
		r := Rect{d.X + col*(tw+gap), d.Y, tw, th0}
		if !d.vis(r.Y, r.H) {
			continue
		}
		hot := st.Fn != nil && a.hover(r)
		a.panel(c, r, d.s(14), hot)
		// lueur de la couleur de la tuile, en haut à gauche, et filet dégradé
		c.Circle(r.X+r.W-d.s(52), r.Y+d.s(52), d.s(40), st.Col.A(0x12))
		c.Circle(r.X+r.W-d.s(52), r.Y+d.s(52), d.s(24), st.Col.A(0x12))
		c.GradPoly([]int{r.X + d.s(14), r.Y, r.X + r.W - d.s(14), r.Y, r.X + r.W - d.s(14), r.Y + max(2, d.s(3)), r.X + d.s(14), r.Y + max(2, d.s(3))}, st.Col, st.Col.A(0x10))
		x, w := r.X+d.s(18), tw-d.s(36)
		c.Text(Rect{x, r.Y + d.s(16), w, d.s(44)}, st.Value, a.fd(30), st.Col, Left)
		c.Text(Rect{x, r.Y + d.s(62), w, d.s(22)}, st.Label, a.fb(14), th.Text, Left)
		if st.Sub != "" {
			c.Text(Rect{x, r.Y + d.s(84), w, d.s(20)}, st.Sub, a.f(12.5), th.Muted, Left)
		}
		if hot {
			c.Stroke(r, d.s(14), st.Col.A(0x80), 1)
		}
		if st.Fn != nil {
			a.addHit(r, st.Fn)
		}
	}
	if len(ss) > 0 {
		d.Y += th0 + gap
	}
}
