package main

// Aperçu des pages sans Windows : l'App dessine dans un enregistreur, puis preview/render.py (PIL) en fait des PNG.
// Lancer : PREVIEW=/tmp/apercu go test -run TestPreview   (sans PREVIEW : seulement les vérifications de mise en page)

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type recOp struct {
	Op  string  `json:"op"`
	R   *[4]int `json:"r,omitempty"`
	Rad int     `json:"rad,omitempty"`
	C   Color   `json:"c"`
	C2  Color   `json:"c2,omitempty"`
	W   float64 `json:"w,omitempty"`
	X   int     `json:"x,omitempty"`
	Y   int     `json:"y,omitempty"`
	S   string  `json:"s,omitempty"`
	F   *Font   `json:"f,omitempty"`
	Al  int     `json:"al"`
	P   []int   `json:"p,omitempty"`
}

type recorder struct {
	ops    []recOp
	widths map[string]map[string]float64
}

func rr(r Rect) *[4]int { return &[4]int{r.X, r.Y, r.W, r.H} }

func (c *recorder) Fill(r Rect, rad int, col Color) {
	c.ops = append(c.ops, recOp{Op: "fill", R: rr(r), Rad: rad, C: col})
}
func (c *recorder) Stroke(r Rect, rad int, col Color, w float64) {
	c.ops = append(c.ops, recOp{Op: "stroke", R: rr(r), Rad: rad, C: col, W: w})
}
func (c *recorder) Circle(x, y, rad int, col Color) {
	c.ops = append(c.ops, recOp{Op: "circle", X: x, Y: y, Rad: rad, C: col})
}
func (c *recorder) Lines(p []int, col Color, w float64) {
	c.ops = append(c.ops, recOp{Op: "lines", P: p, C: col, W: w})
}
func (c *recorder) Poly(p []int, col Color) { c.ops = append(c.ops, recOp{Op: "poly", P: p, C: col}) }
func (c *recorder) GradPoly(p []int, c1, c2 Color) {
	c.ops = append(c.ops, recOp{Op: "grad", P: p, C: c1, C2: c2})
}
func (c *recorder) Logo(r Rect) { c.ops = append(c.ops, recOp{Op: "logo", R: rr(r)}) }
func (c *recorder) Clip(r Rect) { c.ops = append(c.ops, recOp{Op: "clip", R: rr(r)}) }
func (c *recorder) Unclip()     { c.ops = append(c.ops, recOp{Op: "unclip"}) }
func (c *recorder) Text(r Rect, s string, f Font, col Color, al int) {
	if !f.Icon && c.Measure(s, f) > r.W {
		for len(s) > 0 && c.Measure(s+"…", f) > r.W {
			_, n := lastRune(s)
			s = s[:len(s)-n]
		}
		s += "…"
	}
	ff := f
	c.ops = append(c.ops, recOp{Op: "text", R: rr(r), S: s, F: &ff, C: col, Al: al})
}
func fkey(f Font) string {
	switch {
	case f.Icon:
		return "ic"
	case f.Mono:
		return "m"
	case f.Display:
		switch f.Face {
		case "Wakey Bitter":
			return "db"
		case "Wakey Gelasio":
			return "dg"
		}
		return "da"
	case f.Italic && f.Bold:
		return "bi"
	case f.Italic:
		return "i"
	case f.Bold:
		return "b"
	}
	return "r"
}
func (c *recorder) Measure(s string, f Font) int {
	k := fkey(f)
	w := 0.0
	for _, ch := range s {
		if v, ok := c.widths[k][string(ch)]; ok {
			w += v
		} else {
			w += 600
		}
	}
	return int(w*f.Size/1000 + 0.999)
}

type fakeHost struct{ opened []string }

func (h *fakeHost) Invalidate()      {}
func (h *fakeHost) Post(f func())    { f() }
func (h *fakeHost) OpenURL(u string) { h.opened = append(h.opened, u) }
func (h *fakeHost) Paste() string    { return "" }
func (h *fakeHost) Animate()         {}

func loadTestContent(t *testing.T) *Content {
	b, err := os.ReadFile("../site/app/content.json")
	if err != nil {
		t.Skip("site/app/content.json absent")
	}
	c, err := parseContent(b)
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func testWidths(t *testing.T, c *Content) map[string]map[string]float64 {
	fontsSum, _ := os.ReadFile("preview/render.py") // les largeurs changent avec les polices : elles font partie de la clé
	cache := filepath.Join(os.TempDir(), "wakey-app-widths-"+string(c.Hash)+"-"+itoa(len(fontsSum))+".json")
	if b, err := os.ReadFile(cache); err == nil {
		var w map[string]map[string]float64
		if json.Unmarshal(b, &w) == nil {
			return w
		}
	}
	raw, _ := os.ReadFile("../site/app/content.json")
	var src strings.Builder
	src.Write(raw)
	for _, f := range []string{"ui.go", "pages.go", "doc.go", "store.go", "model.go"} {
		b, _ := os.ReadFile(f)
		src.Write(b)
	}
	chars := filepath.Join(os.TempDir(), "wakey-app-chars.txt")
	os.WriteFile(chars, []byte(src.String()), 0o644)
	out, err := exec.Command("python3", "preview/render.py", "widths", chars).Output()
	if err != nil {
		t.Skip("python3 + PIL indisponibles : ", err)
	}
	os.WriteFile(cache, out, 0o644)
	var w map[string]map[string]float64
	json.Unmarshal(out, &w)
	return w
}

// textes qui se chevauchent : signalés
func overlaps(rec *recorder) []string {
	type box struct {
		x, y, w, h int
		s          string
	}
	var boxes []box
	var clip *[4]int
	for _, o := range rec.ops {
		switch o.Op {
		case "clip":
			clip = o.R
		case "unclip":
			clip = nil
		}
		if clip != nil && o.R != nil && (o.R[1]+o.R[3] <= clip[1] || o.R[1] >= clip[1]+clip[3]) {
			continue // caché sous la barre du haut
		}
		if o.Op != "text" || o.F == nil || o.F.Icon || strings.TrimSpace(o.S) == "" {
			continue
		}
		r := o.R
		tw := rec.Measure(o.S, *o.F)
		h := int(o.F.Size * 1.1)
		x := r[0]
		switch o.Al {
		case Center:
			x = r[0] + (r[2]-tw)/2
		case Right:
			x = r[0] + r[2] - tw
		}
		y := r[1] + (r[3]-h)/2
		if clip != nil && (y < clip[1] || y+h > clip[1]+clip[3]) {
			continue
		}
		boxes = append(boxes, box{x, y, tw, h, o.S})
	}
	var out []string
	for i := range boxes {
		for j := i + 1; j < len(boxes); j++ {
			a, b := boxes[i], boxes[j]
			ix := min(a.x+a.w, b.x+b.w) - max(a.x, b.x)
			iy := min(a.y+a.h, b.y+b.h) - max(a.y, b.y)
			if ix > 3 && iy > 3 {
				out = append(out, fmt.Sprintf("« %s » / « %s »", a.s, b.s))
			}
		}
	}
	return out
}

func TestPreview(t *testing.T) {
	c := loadTestContent(t)
	widths := testWidths(t, c)
	dir := os.Getenv("PREVIEW")
	if dir != "" {
		os.MkdirAll(dir, 0o755)
	}
	type shot struct {
		name   string
		w, h   int
		dpi    int
		setup  func(a *App)
		scroll int
	}
	nav := func(rs ...route) func(a *App) {
		return func(a *App) {
			for _, r := range rs {
				a.Go(r)
			}
		}
	}
	shots := []shot{
		{name: "accueil", w: 1320, h: 880, dpi: 96, setup: func(a *App) { a.prefs.Recent = []string{"reseau/osi", "maths/pourcentages"} }},
		{name: "accueil-actus", w: 1320, h: 1300, dpi: 96, scroll: 300, setup: func(a *App) {
			a.news = parseNews([]byte(`{"discord":{"name":"Wakey","invite":"https://discord.gg/x","members":1284,"online":312},"bot":{"servers":57,"users":18342,"commands":85},"links":{"support":"https://discord.gg/x","add":"https://x","dashboard":"https://dashboard.wakey-bot.fr"},"updated":1,"news":[{"title":"🖥️ Nouveau : le tableau de bord de Wakey","text":"Règle Wakey sur tes serveurs depuis ton navigateur, sans taper une seule commande : réglages, salons, rôles à boutons, et bientôt des modèles de serveur.","date":1795990000000,"url":"https://dashboard.wakey-bot.fr"},{"title":"🚀 L'Activité Wakey devient un menu","text":"FPS Wakey et le quiz « Debout les neurones ! » : rejoins un salon vocal et clique sur la fusée.","date":1795980000000}]}`))
		}},
		{name: "cours", w: 1320, h: 880, dpi: 96, setup: nav(route{page: "cours"})},
		{name: "cours-125", w: 1400, h: 900, dpi: 120, setup: nav(route{page: "cours"}), scroll: 900},
		{name: "matiere", w: 1320, h: 880, dpi: 96, setup: nav(route{page: "cours"}, route{page: "subject", a: "reseau"})},
		{name: "fiche", w: 1320, h: 880, dpi: 96, setup: nav(route{page: "cours"}, route{page: "subject", a: "reseau"}, route{page: "topic", a: "reseau", b: "osi"})},
		{name: "fiche-bas", w: 1320, h: 880, dpi: 96, setup: nav(route{page: "cours"}, route{page: "subject", a: "reseau"}, route{page: "topic", a: "reseau", b: "osi"}), scroll: 1400},
		{name: "guides", w: 1320, h: 880, dpi: 96, setup: nav(route{page: "guides"})},
		{name: "guide", w: 1320, h: 880, dpi: 96, setup: func(a *App) { nav(route{page: "guides"}, route{page: "guide", a: "cod"})(a); a.filter["cod"] = "bo" }},
		{name: "jeu", w: 1320, h: 880, dpi: 96, setup: nav(route{page: "guides"}, route{page: "guide", a: "cod"}, route{page: "game", a: "cod", b: "world-at-war"})},
		{name: "mode", w: 1320, h: 880, dpi: 96, setup: func(a *App) {
			nav(route{page: "guides"}, route{page: "guide", a: "cod"}, route{page: "game", a: "cod", b: "world-at-war"}, route{page: "mode", a: "cod", b: "world-at-war", c: "campagne"})(a)
			a.open["mission:world-at-war/campagne/0"] = true
		}, scroll: 700},
		{name: "carte", w: 1320, h: 880, dpi: 96, setup: nav(route{page: "guides"}, route{page: "map", a: "cod", b: "world-at-war/der-riese"}), scroll: 500},
		{name: "politique", w: 1320, h: 880, dpi: 96, setup: nav(route{page: "politique"})},
		{name: "politique-partis", w: 1320, h: 880, dpi: 96, setup: nav(route{page: "politique"}), scroll: 1500},
		{name: "parti", w: 1320, h: 880, dpi: 96, setup: nav(route{page: "politique"}, route{page: "parti", a: "lfi"})},
		{name: "parti-programme", w: 1320, h: 880, dpi: 96, setup: nav(route{page: "politique"}, route{page: "parti", a: "lfi"}), scroll: 800},
		{name: "qcm", w: 1320, h: 880, dpi: 96, setup: func(a *App) { a.prefs.Best["reseau"] = 12; nav(route{page: "qcm"})(a) }},
		{name: "quiz", w: 1320, h: 880, dpi: 96, setup: func(a *App) {
			a.Nav("qcm")
			a.startQuiz("reseau")
			a.quiz.order = make([]int, len(c.QCM["reseau"]))
			for i := range a.quiz.order {
				a.quiz.order[i] = i
			}
			a.quiz.i = 2
			a.answer(0)
		}},
		{name: "quiz-fin", w: 1320, h: 880, dpi: 96, setup: func(a *App) {
			a.Nav("qcm")
			a.startQuiz("reseau")
			a.quiz.i, a.quiz.score = len(a.quiz.order), 12
		}},
		{name: "recherche", w: 1320, h: 880, dpi: 96, setup: func(a *App) { a.search = "dns"; a.searchFocus = true; a.caretOn = true }},
		{name: "favoris", w: 1320, h: 880, dpi: 96, setup: func(a *App) { a.prefs.Fav = []string{"reseau/dns"}; a.Nav("favs") }},
		{name: "petit", w: 940, h: 620, dpi: 96, setup: nav(route{page: "cours"}, route{page: "subject", a: "reseau"}, route{page: "topic", a: "reseau", b: "reseau-intro"})},
	}
	for _, sh := range shots {
		h := &fakeHost{}
		a := NewApp(h, sh.dpi, c, loadPrefs(""))
		a.now = func() time.Time { return time.Date(2026, 11, 29, 7, 42, 10, 0, time.Local) }
		a.contentStatus(false)
		a.update = &release{Version: "202612011200"}
		sh.setup(a)
		rec := &recorder{widths: widths}
		a.Render(rec, sh.w, sh.h) // première passe : hauteur de la page
		if sh.scroll > 0 {
			a.top().scroll = float64(a.s(sh.scroll))
			a.target = a.top().scroll
			a.Render(&recorder{widths: widths}, sh.w, sh.h)
		}
		rec = &recorder{widths: widths}
		a.Render(rec, sh.w, sh.h)
		for _, o := range overlaps(rec) {
			t.Errorf("%s : textes l'un sur l'autre : %s", sh.name, o)
		}
		if dir == "" {
			continue
		}
		b, _ := json.Marshal(map[string]any{"w": sh.w, "h": sh.h, "ops": rec.ops, "logo": "../site/logo.png"})
		jp := filepath.Join(dir, sh.name+".json")
		os.WriteFile(jp, b, 0o644)
		if out, err := exec.Command("python3", "preview/render.py", jp, filepath.Join(dir, sh.name+".png")).CombinedOutput(); err != nil {
			t.Errorf("%s : %v %s", sh.name, err, out)
		}
	}
}

func TestMarkup(t *testing.T) {
	sp := inline("Le **DNS** traduit `wakey-bot.fr` en *adresse* : voir [les ports](reseau:ports).")
	var kinds []style
	for _, s := range sp {
		kinds = append(kinds, s.st)
	}
	want := []style{sPlain, sBold, sPlain, sCode, sPlain, sItalic, sPlain, sLink, sPlain}
	if fmt.Sprint(kinds) != fmt.Sprint(want) {
		t.Fatalf("inline : %v", kinds)
	}
	bs := parseBlocks("### Titre\nUn paragraphe\nsur deux lignes.\n\n- un\n  - sous\n- deux\n\n1. a\n2. b\n\nTerme :: définition\n\n>+ Astuce\n\n?? Secret\nTexte caché\n??\n")
	var got []blockKind
	for _, b := range bs {
		got = append(got, b.kind)
	}
	if fmt.Sprint(got) != fmt.Sprint([]blockKind{bHead, bPara, bItems, bItems, bDefs, bCallout, bSpoiler}) {
		t.Fatalf("blocs : %v", got)
	}
	if bs[2].items[1].depth != 1 || !bs[3].ordered || bs[6].sub[0].text != "Texte caché" {
		t.Fatalf("détails : %+v", bs)
	}
	if plain("**a** `b` [c](d) *e*") != "a b c e" {
		t.Fatalf("plain : %q", plain("**a** `b` [c](d) *e*"))
	}
	if noIcon("🌐 Réseau") != "Réseau" || noIcon("∑ Maths du supérieur") != "Maths du supérieur" || noIcon("Réseau") != "Réseau" {
		t.Fatal("noIcon")
	}
	if !newer("202612011200", "202611291500") || newer("202611291500", "202611291500") || newer("202612011200", "dev") {
		t.Fatal("newer")
	}
}

func TestLinks(t *testing.T) {
	c := loadTestContent(t)
	h := &fakeHost{}
	a := NewApp(h, 96, c, loadPrefs(""))
	a.follow("reseau:dns", "")
	if r := a.top(); r.page != "topic" || r.b != "dns" {
		t.Fatalf("lien de cours : %+v", r)
	}
	a.follow("cod:world-at-war/der-riese", "")
	if r := a.top(); r.page != "map" || r.b != "world-at-war/der-riese" {
		t.Fatalf("lien de carte : %+v", r)
	}
	a.follow("black-ops/zombies", "cod")
	if r := a.top(); r.page != "mode" || r.c != "zombies" {
		t.Fatalf("lien relatif : %+v", r)
	}
	a.follow("https://exemple.fr", "")
	if len(h.opened) != 1 {
		t.Fatal("lien web")
	}
	// tous les liens du contenu mènent quelque part
	bad := 0
	for _, g := range c.Guides {
		check := func(src string) {
			for _, b := range parseBlocks(src) {
				for _, sp := range inline(b.text) {
					if sp.st == sLink && !strings.HasPrefix(sp.link, "http") {
						n := len(a.stack)
						a.follow(sp.link, string(g.Prefix))
						if len(a.stack) == n {
							bad++
							if bad < 5 {
								t.Logf("lien sans cible : %s (%s)", sp.link, g.Key)
							}
						}
					}
				}
			}
		}
		for _, gm := range g.Games {
			check(string(gm.Intro))
			for _, m := range gm.Modes {
				check(string(m.Body))
			}
		}
	}
	if bad > 0 {
		t.Logf("%d liens sans cible (paragraphes seulement)", bad)
	}
}
