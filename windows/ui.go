// Interface de l'appli, dessinée à la main (aucune bibliothèque) : la fenêtre Windows (main_windows.go) fournit
// un Canvas GDI+ et transmet la souris et le clavier ; tout le reste est ici, testable sans Windows (preview_test.go).
package main

import (
	"math"
	"strings"
	"time"
)

type Rect struct{ X, Y, W, H int }

func (r Rect) In(x, y int) bool { return x >= r.X && y >= r.Y && x < r.X+r.W && y < r.Y+r.H }
func (r Rect) Inter(o Rect) Rect {
	x0, y0 := max(r.X, o.X), max(r.Y, o.Y)
	x1, y1 := min(r.X+r.W, o.X+o.W), min(r.Y+r.H, o.Y+o.H)
	if x1 <= x0 || y1 <= y0 {
		return Rect{}
	}
	return Rect{x0, y0, x1 - x0, y1 - y0}
}

type Color uint32 // 0xAARRGGBB

func (c Color) A(alpha uint8) Color { return Color(uint32(c)&0x00FFFFFF | uint32(alpha)<<24) }

// mix : mélange deux couleurs opaques (t = 0 → a, 1 → b)
func mix(a, b Color, t float64) Color {
	ch := func(sh uint) uint32 {
		x, y := float64(uint32(a)>>sh&255), float64(uint32(b)>>sh&255)
		return uint32(math.Round(x+(y-x)*t)) << sh
	}
	return Color(0xFF000000 | ch(16) | ch(8) | ch(0))
}

// Les couleurs du site (site/style.css) : la palette du logo (minuit, aurore, soleil, horizon). Chaque rubrique a son
// univers, comme sur le site : la nuit (accueil, guides, QCM), le cahier Seyès (cours), midi dans l'hémicycle (politique).
type theme struct {
	Bg, Night, Night2, Night3, Line, Line2, Text, Body, Muted, Faint, Cyan, Rose, Sun, Orange, Violet, OK, Bad, Ink Color
	Head                                                                                                            string // police des titres : Anton, Wakey Bitter (cours) ou Wakey Gelasio (politique)
	Light                                                                                                           bool
	Name                                                                                                            string
}

var thNuit = theme{
	Bg: 0xFF140829, Night: 0xFF1F0E42, Night2: 0xFF2A1454, Night3: 0xFF3A1C6E,
	Line: 0x26ECE2FF, Line2: 0x4DECE2FF,
	Text: 0xFFF6F2FF, Body: 0xFFDDD5F2, Muted: 0xFFB9ACD9, Faint: 0xFF9283B8,
	Cyan: 0xFFFFB224, Rose: 0xFFFF4F6D, Sun: 0xFFFFB224, Orange: 0xFFFF8A3D, Violet: 0xFFC62BFF, OK: 0xFF3DDC97, Bad: 0xFFFF6B81,
	Ink: 0xFF2A1300, Head: "Anton", Name: "nuit",
}
var thCahier = theme{
	Bg: 0xFFFBFAFF, Night: 0xFFFFFFFF, Night2: 0xFFF4F0FD, Night3: 0xFFE6DEFA,
	Line: 0x2946308C, Line2: 0x4D46308C,
	Text: 0xFF160A2C, Body: 0xFF3B2A5E, Muted: 0xFF5D527C, Faint: 0xFF7A6F98,
	Cyan: 0xFFD6335A, Rose: 0xFFD6335A, Sun: 0xFFC46E00, Orange: 0xFFC46E00, Violet: 0xFF6E2BA8, OK: 0xFF13955E, Bad: 0xFFC9304A,
	Ink: 0xFF2A1300, Head: "Wakey Bitter", Light: true, Name: "cahier",
}
var thMidi = theme{
	Bg: 0xFFF3F4F8, Night: 0xFFFFFFFF, Night2: 0xFFECEEF5, Night3: 0xFFDFE3EF,
	Line: 0x2417203D, Line2: 0x4717203D,
	Text: 0xFF0C1430, Body: 0xFF2C3656, Muted: 0xFF545E7C, Faint: 0xFF727B97,
	Cyan: 0xFF2F4FBF, Rose: 0xFF2F4FBF, Sun: 0xFF9A5F00, Orange: 0xFF9A5F00, Violet: 0xFF2F4FBF, OK: 0xFF14895A, Bad: 0xFFC13045,
	Ink: 0xFF2A1300, Head: "Wakey Gelasio", Light: true, Name: "midi",
}
var th = thNuit

// sunBtn : le jaune soleil des boutons principaux, le même dans tous les univers
const sunBtn Color = 0xFFFFB224

// Font : Display = titres (Face : Anton, ou la police de l'univers), sinon Fira Sans (embarquée) ; Mono = Cascadia Mono
type Font struct {
	Size                              float64
	Bold, Mono, Display, Italic, Icon bool
	Face                              string
}

const (
	Left = iota
	Center
	Right
)

type Canvas interface {
	Fill(r Rect, rad int, c Color)
	Stroke(r Rect, rad int, c Color, w float64)
	Circle(cx, cy, rad int, c Color)
	Text(r Rect, s string, f Font, c Color, al int) // une ligne, centrée verticalement dans r, « … » si trop longue
	Measure(s string, f Font) int
	Lines(p []int, c Color, w float64)
	Poly(p []int, c Color)
	GradPoly(p []int, c1, c2 Color) // dégradé horizontal (gauche → droite)
	Logo(r Rect)
	Clip(r Rect)
	Unclip()
}

type Host interface {
	Invalidate()
	Post(f func())
	OpenURL(u string)
	Paste() string
	Animate() // demande des images tant que App.Step() renvoie vrai
}

// icônes (Segoe Fluent Icons / Segoe MDL2 Assets, livrées avec Windows)
const (
	icHome      = ""
	icCours     = ""
	icGame      = ""
	icQuiz      = ""
	icStar      = ""
	icStarOn    = ""
	icSearch    = ""
	icBack      = ""
	icOpen      = ""
	icNext      = ""
	icDown      = ""
	icUp        = ""
	icUpdate    = ""
	icClose     = ""
	icCheck     = ""
	icRefresh   = ""
	icPolitique = ""
)

type route struct {
	page    string // home, cours, subject, topic, guides, guide, game, mode, map, politique, parti, qcm, quiz, favs
	a, b, c string
	scroll  float64
}

type hit struct {
	r  Rect
	fn func()
}

type quizState struct {
	subj   string
	order  []int
	i      int
	score  int
	chosen int
}

type App struct {
	SkipBackground bool      // le fond (lueurs, grille) est déjà posé : la fenêtre le garde en cache, il ne change qu'avec la taille
	lastStep       time.Time // pour une animation qui va à la même vitesse quel que soit le nombre d'images par seconde
	host           Host
	dpi            int
	data           *Content
	prefs          *Prefs

	stack  []route
	hits   []hit
	mx, my int
	clip   Rect // zone où les clics comptent (le contenu qui défile)
	w, h   int

	search      string
	searchFocus bool
	caretOn     bool

	target    float64 // défilement visé (animation douce)
	maxScroll float64
	viewH     int

	open   map[string]bool // blocs repliés ouverts
	filter map[string]string
	quiz   *quizState

	toastText  string
	toastBad   bool
	toastUntil time.Time

	news     *News  // actualités de Wakey (store.go), nil tant qu'elles n'ont jamais été lues
	status   string // ligne d'état en bas de la barre latérale
	update   *release
	updating bool

	measure map[mkey]int
	idx     []hitEntry
	idxFor  *Content
	now     func() time.Time
}

type mkey struct {
	s string
	f Font
}

func NewApp(h Host, dpi int, data *Content, prefs *Prefs) *App {
	a := &App{host: h, dpi: dpi, data: data, prefs: prefs, open: map[string]bool{}, filter: map[string]string{}, measure: map[mkey]int{}, now: time.Now}
	a.stack = []route{{page: "home"}}
	return a
}

func (a *App) s(v int) int { return int(math.Round(float64(v) * float64(a.dpi) / 96)) }
func (a *App) px(size float64) float64 {
	return size * float64(a.dpi) / 96
}
func (a *App) f(size float64) Font  { return Font{Size: a.px(size)} }
func (a *App) fb(size float64) Font { return Font{Size: a.px(size), Bold: true} }
func (a *App) fd(size float64) Font { return Font{Size: a.px(size), Display: true, Face: th.Head} }

// fa : Anton, quel que soit l'univers (les heures, les grands chiffres)
func (a *App) fa(size float64) Font { return Font{Size: a.px(size), Display: true, Face: "Anton"} }
func (a *App) fi(size float64) Font { return Font{Size: a.px(size), Icon: true} }
func (a *App) fm(size float64) Font { return Font{Size: a.px(size), Mono: true} }

func (a *App) SetDPI(dpi int) {
	a.dpi = dpi
	a.measure = map[mkey]int{}
}

func (a *App) mw(c Canvas, s string, f Font) int {
	k := mkey{s, f}
	if v, ok := a.measure[k]; ok {
		return v
	}
	v := c.Measure(s, f)
	if len(a.measure) > 200000 {
		a.measure = map[mkey]int{}
	}
	a.measure[k] = v
	return v
}

func (a *App) top() *route { return &a.stack[len(a.stack)-1] }

func (a *App) Go(r route) {
	a.search, a.searchFocus = "", false
	a.top().scroll = a.target
	a.stack = append(a.stack, r)
	if len(a.stack) > 60 {
		a.stack = append([]route{a.stack[0]}, a.stack[len(a.stack)-59:]...)
	}
	a.target = 0
	if r.page == "topic" {
		a.prefs.addRecent(r.a + "/" + r.b)
	}
	a.host.Invalidate()
}

// Nav : une rubrique de la barre latérale (repart de zéro)
func (a *App) Nav(page string) {
	a.search, a.searchFocus = "", false
	a.stack = []route{{page: "home"}}
	if page != "home" {
		a.stack = append(a.stack, route{page: page})
	}
	a.target = 0
	a.top().scroll = 0
	a.host.Invalidate()
}

func (a *App) Back() bool {
	if a.search != "" || a.searchFocus {
		a.search, a.searchFocus = "", false
		a.host.Invalidate()
		return true
	}
	if len(a.stack) <= 1 {
		return false
	}
	a.stack = a.stack[:len(a.stack)-1]
	a.target = a.top().scroll
	a.host.Invalidate()
	return true
}

func (a *App) Toast(text string, bad bool) {
	a.toastText, a.toastBad, a.toastUntil = text, bad, a.now().Add(4*time.Second)
	a.host.Invalidate()
}

func (a *App) addHit(r Rect, fn func()) {
	if a.clip.W > 0 {
		r = r.Inter(a.clip)
	}
	if r.W > 0 && r.H > 0 {
		a.hits = append(a.hits, hit{r, fn})
	}
}

func (a *App) hover(r Rect) bool {
	if a.clip.W > 0 && !a.clip.In(a.mx, a.my) {
		return false
	}
	return r.In(a.mx, a.my)
}

/* ---------- formes du site ---------- */

// chamfer : rectangle aux coins coupés (en haut à gauche et en bas à droite), comme les boutons du site
func chamfer(r Rect, cut int) []int {
	return []int{r.X + cut, r.Y, r.X + r.W, r.Y, r.X + r.W, r.Y + r.H - cut, r.X + r.W - cut, r.Y + r.H, r.X, r.Y + r.H, r.X, r.Y + cut, r.X + cut, r.Y}
}

// hud : les quatre équerres lumineuses des panneaux du site
func (a *App) hud(c Canvas, r Rect, col Color) {
	l, t := a.s(16), max(2, a.s(2))
	for _, p := range [][2]int{{r.X, r.Y}, {r.X + r.W - l, r.Y}, {r.X, r.Y + r.H - t}, {r.X + r.W - l, r.Y + r.H - t}} {
		c.Fill(Rect{p[0], p[1], l, t}, 0, col)
	}
	for _, p := range [][2]int{{r.X, r.Y}, {r.X + r.W - t, r.Y}, {r.X, r.Y + r.H - l}, {r.X + r.W - t, r.Y + r.H - l}} {
		c.Fill(Rect{p[0], p[1], t, l}, 0, col)
	}
}

func (a *App) panel(c Canvas, r Rect, rad int, hot bool) {
	fill, line := th.Night.A(0xE6), th.Line
	if hot {
		fill, line = th.Night2.A(0xF0), th.Line2
	}
	c.Fill(r, rad, fill)
	c.Stroke(r, rad, line, 1)
}

type btnKind int

const (
	btnPrimary btnKind = iota
	btnLine
	btnQuiet
)

func (a *App) btnW(c Canvas, icon, label string) int {
	w := a.mw(c, label, a.fb(14)) + a.s(36)
	if icon != "" {
		w += a.s(24)
	}
	return w
}

func (a *App) button(c Canvas, r Rect, icon, label string, k btnKind, fn func()) {
	hot := fn != nil && a.hover(r)
	pill := r.H / 2
	col := th.Text
	switch k {
	case btnPrimary:
		fill := sunBtn
		if hot {
			fill = 0xFFFFC54D
		}
		c.Fill(r, pill, fill)
		col = th.Ink
	case btnLine:
		if hot {
			c.Fill(r, pill, th.Cyan.A(0x16))
		}
		c.Stroke(r, pill, map[bool]Color{false: th.Line2, true: th.Cyan.A(0xB0)}[hot], 1.5)
	case btnQuiet:
		if hot {
			c.Fill(r, a.s(8), th.Night3.A(0x90))
		}
		col = th.Muted
		if hot {
			col = th.Text
		}
	}
	tw := a.mw(c, label, a.fb(14))
	x := r.X + (r.W-tw)/2
	if icon != "" {
		x = r.X + (r.W-tw-a.s(24))/2
		c.Text(Rect{x, r.Y, a.s(18), r.H}, icon, a.fi(13), col, Left)
		x += a.s(24)
	}
	c.Text(Rect{x, r.Y, tw + a.s(4), r.H}, label, a.fb(14), col, Left)
	if fn != nil {
		a.addHit(r, fn)
	}
}

func (a *App) pill(c Canvas, x, y int, text string, col Color) int {
	f := a.fb(12)
	w := a.mw(c, text, f) + a.s(18)
	r := Rect{x, y, w, a.s(24)}
	c.Fill(r, a.s(12), col.A(0x24))
	c.Stroke(r, a.s(12), col.A(0x50), 1)
	c.Text(Rect{x + a.s(9), y, w, r.H}, text, f, col, Left)
	return w
}

func levelColor(l int) Color {
	switch l {
	case 1:
		return th.OK
	case 2:
		return th.Sun
	case 3:
		return th.Bad
	}
	return th.Cyan
}

/* ---------- l'afficheur 7 segments (le réveil du site) ---------- */

var segDigits = [10]uint8{0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F}

// segment : polygones des 7 segments d'un chiffre (a en haut, puis b, c… dans le sens horaire, g au milieu)
func segPolys(x, y, w, h int) [7][]int {
	t := max(2, w/5) // épaisseur
	m := y + h/2
	hs := func(x0, x1, yc int) []int { // horizontal, bouts en pointe
		return []int{x0, yc, x0 + t/2, yc - t/2, x1 - t/2, yc - t/2, x1, yc, x1 - t/2, yc + t/2, x0 + t/2, yc + t/2}
	}
	vs := func(xc, y0, y1 int) []int {
		return []int{xc, y0, xc + t/2, y0 + t/2, xc + t/2, y1 - t/2, xc, y1, xc - t/2, y1 - t/2, xc - t/2, y0 + t/2}
	}
	g := 1
	return [7][]int{
		hs(x+t/2+g, x+w-t/2-g, y+t/2),
		vs(x+w-t/2, y+t/2+g, m-g),
		vs(x+w-t/2, m+g, y+h-t/2-g),
		hs(x+t/2+g, x+w-t/2-g, y+h-t/2),
		vs(x+t/2, m+g, y+h-t/2-g),
		vs(x+t/2, y+t/2+g, m-g),
		hs(x+t/2+g, x+w-t/2-g, m),
	}
}

// seg : une heure en Anton (h = hauteur des chiffres) ; colon faux = les deux-points pâlissent (ils battent la seconde)
func (a *App) seg(c Canvas, x, y, h int, text string, col Color, colon bool) int {
	f := Font{Size: float64(h) * 1.18, Display: true, Face: "Anton"}
	for _, part := range strings.SplitAfter(text, ":") {
		if part == "" {
			continue
		}
		digits, sep := part, ""
		if strings.HasSuffix(part, ":") {
			digits, sep = part[:len(part)-1], ":"
		}
		w := c.Measure(digits, f)
		c.Text(Rect{x, y - h/8, w + 2, h + h/4}, digits, f, col, Left)
		x += w
		if sep != "" {
			sc := col
			if !colon {
				sc = col.A(0x55)
			}
			sw := c.Measure(":", f)
			c.Text(Rect{x, y - h/8, sw + 2, h + h/4}, ":", f, sc, Left)
			x += sw
		}
	}
	return x
}

/* ---------- rendu ---------- */

func (a *App) Render(c Canvas, w, h int) {
	a.w, a.h = w, h
	switch a.section() {
	case "cours":
		th = thCahier
	case "politique":
		th = thMidi
	default:
		th = thNuit
	}
	a.hits = a.hits[:0]
	a.clip = Rect{}
	if !a.SkipBackground {
		a.background(c, w, h)
	}
	side := a.s(248)
	a.sidebar(c, Rect{0, 0, side, h})
	a.topbar(c, Rect{side, 0, w - side, a.s(72)})
	area := Rect{side, a.s(72), w - side, h - a.s(72)}
	a.content(c, area)
	a.toast(c)
}

func (a *App) background(c Canvas, w, h int) {
	c.Fill(Rect{0, 0, w, h}, 0, th.Bg)
	side, top := a.s(248), a.s(72)
	switch th.Name {
	case "cahier":
		// le cahier à grands carreaux (Seyès) : une ligne fine tous les 8, une plus marquée tous les 32, la marge rouge
		g := a.s(8)
		for i, y := 0, top; y < h; i, y = i+1, y+g {
			al := uint8(0x2B)
			if i%4 == 0 {
				al = 0x66
			}
			c.Fill(Rect{side, y, w - side, 1}, 0, Color(0xFF6E82D7).A(al))
		}
		for x := side + 4*g; x < w; x += 4 * g {
			c.Fill(Rect{x, top, 1, h - top}, 0, Color(0xFF6E82D7).A(0x38))
		}
		c.Fill(Rect{side + a.s(34), top, max(1, a.s(2)), h - top}, 0, Color(0xFFD6335A).A(0x80))
	case "midi":
		// les rangées de l'hémicycle, très légères, autour d'un point sous le bas de la fenêtre
		cx, cy := side+(w-side)/2, h+a.s(260)
		for r := a.s(120); r < w+h; r += a.s(56) {
			a.ring(c, cx, cy, r, Color(0xFF17203D).A(0x10))
		}
	default:
		// le soleil du logo qui se lève derrière la courbe d'une planète, en bas à droite
		for i := 0; i < 24; i++ {
			y0, y1 := h*i/24, h*(i+1)/24
			c.Fill(Rect{0, y0, w, y1 - y0 + 1}, 0, mix(0xFF120625, 0xFF2E0F52, float64(i)/23))
		}
		glow := func(cx, cy, r int, col Color, n int) {
			for i := n; i >= 1; i-- {
				c.Circle(cx, cy, r*i/n, col.A(uint8(60/n)))
			}
		}
		sx, sy := w-a.s(260), h-a.s(150)
		glow(sx, sy, a.s(520), 0xFFFF6A6A, 14)
		glow(sx, sy, a.s(200), 0xFFFFB070, 10)
		// le disque du soleil en trois bandes, comme le logo : jaune en haut, orange, rose en bas
		sr := a.s(44)
		c.Circle(sx, sy, sr, 0xFFFF4F6D)
		c.Poly(chordPts(sx, sy, sr, 0.25), 0xFFFF8A3D)
		c.Poly(chordPts(sx, sy, sr, -0.2), 0xFFFFC94A)
		R := max(w, h) * 2
		pcx, pcy := side+(w-side)*42/100, h-a.s(120)+R
		a.disc(c, pcx, pcy, R+a.s(10), Color(0xFFE04BFF).A(0x30))
		a.disc(c, pcx, pcy, R, 0xFF170730)
		a.ring(c, pcx, pcy, R, Color(0xFFE04BFF).A(0xB0))
	}
}

// chordPts : la partie d'un disque au-dessus de la ligne y = cy + k·r (k entre -1 et 1)
func chordPts(cx, cy, r int, k float64) []int {
	a0 := math.Asin(math.Max(-1, math.Min(1, k)))
	var p []int
	for i := 0; i <= 48; i++ {
		t := math.Pi - a0 + (math.Pi+2*a0)*float64(i)/48
		p = append(p, cx+int(float64(r)*math.Cos(t)), cy+int(float64(r)*math.Sin(t)))
	}
	return p
}

// disc et ring : un très grand cercle (une planète, les rangées de l'hémicycle), tracé en polygone
func circlePts(cx, cy, r, n int) []int {
	p := make([]int, 0, 2*n+2)
	for i := 0; i <= n; i++ {
		t := 2 * math.Pi * float64(i) / float64(n)
		p = append(p, cx+int(float64(r)*math.Cos(t)), cy+int(float64(r)*math.Sin(t)))
	}
	return p
}
func (a *App) disc(c Canvas, cx, cy, r int, col Color) { c.Poly(circlePts(cx, cy, r, 720), col) }
func (a *App) ring(c Canvas, cx, cy, r int, col Color) { c.Lines(circlePts(cx, cy, r, 720), col, 1.2) }

var frDays = []string{"dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"}
var frMonths = []string{"janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"}

func frDate(t time.Time) string {
	return frDays[t.Weekday()] + " " + itoa(t.Day()) + " " + frMonths[t.Month()-1]
}

func (a *App) sidebar(c Canvas, r Rect) {
	c.Fill(r, 0, th.Night.A(0xF2))
	c.Fill(Rect{r.X + r.W - 1, 0, 1, r.H}, 0, th.Line)
	x := r.X + a.s(22)
	y := a.s(22)
	c.Logo(Rect{x, y, a.s(34), a.s(34)})
	c.Text(Rect{x + a.s(44), y, a.s(160), a.s(34)}, "Wakey", a.fa(24), th.Text, Left)
	y += a.s(58)

	// le réveil : l'heure en 7 segments, couleur soleil
	t := a.now()
	hhmm := t.Format("15:04")
	a.seg(c, x+a.s(2), y, a.s(38), hhmm, th.Sun, t.Second()%2 == 0)
	y += a.s(48)
	c.Text(Rect{x, y, r.W - a.s(44), a.s(20)}, capFirst(frDate(t)), a.f(13), th.Muted, Left)
	y += a.s(40)

	nav := []struct{ page, icon, label string }{
		{"home", icHome, "Accueil"}, {"cours", icCours, "Cours"}, {"guides", icGame, "Guides de jeux"}, {"politique", icPolitique, "Politique"}, {"qcm", icQuiz, "QCM"}, {"favs", icStar, "Favoris"},
	}
	cur := a.section()
	for _, n := range nav {
		row := Rect{r.X + a.s(12), y, r.W - a.s(24), a.s(42)}
		active := a.search == "" && cur == n.page
		hot := a.hover(row)
		if active {
			c.Fill(row, a.s(10), th.Night3.A(0xB0))
			c.Fill(Rect{row.X, row.Y + a.s(10), a.s(3), row.H - a.s(20)}, 1, th.Sun)
		} else if hot {
			c.Fill(row, a.s(10), th.Night2)
		}
		col := th.Muted
		if active || hot {
			col = th.Text
		}
		ic := n.icon
		if n.page == "favs" && len(a.prefs.Fav) > 0 {
			ic = icStarOn
		}
		icol := col
		if active {
			icol = th.Sun
		}
		c.Text(Rect{row.X + a.s(16), row.Y, a.s(22), row.H}, ic, a.fi(15), icol, Left)
		c.Text(Rect{row.X + a.s(48), row.Y, row.W - a.s(90), row.H}, n.label, a.fb(14.5), col, Left)
		if n.page == "favs" && len(a.prefs.Fav) > 0 {
			c.Text(Rect{row.X, row.Y, row.W - a.s(14), row.H}, itoa(len(a.prefs.Fav)), a.f(12.5), th.Faint, Right)
		}
		page := n.page
		a.addHit(row, func() { a.Nav(page) })
		y += a.s(46)
	}

	// en bas : mise à jour de l'appli, le site, l'état du contenu
	by := r.H - a.s(22)
	by -= a.s(36)
	c.Text(Rect{x, by, r.W - a.s(44), a.s(18)}, a.status, a.f(12), th.Faint, Left)
	c.Text(Rect{x, by + a.s(18), r.W - a.s(44), a.s(18)}, "Appli "+versionLabel(), a.f(12), th.Faint, Left)
	by -= a.s(48)
	site := Rect{r.X + a.s(12), by, r.W - a.s(24), a.s(40)}
	hot := a.hover(site)
	if hot {
		c.Fill(site, a.s(10), th.Night2)
	}
	col := th.Muted
	if hot {
		col = th.Text
	}
	c.Text(Rect{site.X + a.s(16), site.Y, a.s(22), site.H}, icOpen, a.fi(14), col, Left)
	c.Text(Rect{site.X + a.s(48), site.Y, site.W - a.s(56), site.H}, "wakey-bot.fr", a.fb(14), col, Left)
	a.addHit(site, func() { a.host.OpenURL(siteURL) })
	if a.update != nil {
		by -= a.s(58)
		br := Rect{r.X + a.s(18), by, r.W - a.s(36), a.s(44)}
		label := "Installer la mise à jour"
		var fn func()
		if a.updating {
			label = "Téléchargement…"
		} else {
			fn = a.installUpdate
		}
		a.button(c, br, icUpdate, label, btnPrimary, fn)
		c.Text(Rect{br.X, by - a.s(24), br.W, a.s(20)}, "Nouvelle version disponible", a.f(12.5), th.Sun, Left)
	}
}

func capFirst(s string) string {
	for i, r := range s {
		return strings.ToUpper(string(r)) + s[i+len(string(r)):]
	}
	return s
}

// section : la rubrique de la barre latérale qui contient la page actuelle
func (a *App) section() string {
	if len(a.stack) > 1 {
		switch a.stack[1].page {
		case "cours", "subject", "topic":
			return "cours"
		case "guides", "guide", "game", "mode", "map":
			return "guides"
		case "politique", "parti":
			return "politique"
		case "qcm", "quiz":
			return "qcm"
		case "favs":
			return "favs"
		}
	}
	return "home"
}

func (a *App) topbar(c Canvas, r Rect) {
	y := r.Y + a.s(18)
	x := r.X + a.s(28)
	if len(a.stack) > 1 || a.search != "" {
		b := Rect{x, y, a.s(36), a.s(36)}
		hot := a.hover(b)
		c.Stroke(b, b.H/2, map[bool]Color{false: th.Line2, true: th.Cyan.A(0xB0)}[hot], 1.5)
		c.Text(b, icBack, a.fi(13), map[bool]Color{false: th.Muted, true: th.Text}[hot], Center)
		a.addHit(b, func() { a.Back() })
		x += a.s(50)
	}
	// fil d'Ariane
	sw := min(a.s(360), r.W/2-a.s(20))
	crumbs := a.crumbs()
	if a.search != "" {
		crumbs = []string{"Recherche"}
	}
	cx := x
	maxX := r.X + r.W - sw - a.s(48)
	for i, s := range crumbs {
		f, col := a.f(13.5), th.Faint
		if i == len(crumbs)-1 {
			f, col = a.fb(13.5), th.Text
		}
		tw := min(a.mw(c, s, f), max(0, maxX-cx))
		if tw <= 0 {
			break
		}
		c.Text(Rect{cx, y, tw + a.s(2), a.s(36)}, s, f, col, Left)
		cx += tw
		if i < len(crumbs)-1 {
			c.Text(Rect{cx + a.s(6), y, a.s(16), a.s(36)}, icNext, a.fi(9), th.Faint, Left)
			cx += a.s(24)
		}
	}
	// recherche
	sr := Rect{r.X + r.W - sw - a.s(28), y, sw, a.s(38)}
	hot := a.hover(sr)
	c.Fill(sr, a.s(19), th.Night.A(0xF0))
	bc := th.Line
	if a.searchFocus {
		bc = th.Cyan.A(0xC0)
	} else if hot {
		bc = th.Line2
	}
	c.Stroke(sr, a.s(19), bc, 1)
	c.Text(Rect{sr.X + a.s(15), sr.Y, a.s(20), sr.H}, icSearch, a.fi(13), th.Faint, Left)
	tx := sr.X + a.s(42)
	tw := sr.W - a.s(42) - a.s(56)
	if a.search == "" {
		c.Text(Rect{tx, sr.Y, tw - a.s(14), sr.H}, "Rechercher une fiche, un jeu…", a.f(13.5), th.Faint, Left)
	} else {
		s := trimFront(a.search, func(x string) bool { return a.mw(c, x, a.f(13.5)) <= tw })
		c.Text(Rect{tx, sr.Y, tw + a.s(4), sr.H}, s, a.f(13.5), th.Text, Left)
		if a.searchFocus && a.caretOn {
			cxp := tx + a.mw(c, s, a.f(13.5)) + 1
			c.Fill(Rect{cxp, sr.Y + a.s(10), max(1, a.s(1)), sr.H - a.s(20)}, 0, th.Cyan)
		}
	}
	if a.search != "" {
		xr := Rect{sr.X + sr.W - a.s(40), sr.Y + a.s(5), a.s(28), a.s(28)}
		if a.hover(xr) {
			c.Fill(xr, a.s(14), th.Night3)
		}
		c.Text(xr, icClose, a.fi(10), th.Muted, Center)
		a.addHit(xr, func() { a.search = ""; a.searchFocus = false; a.host.Invalidate() })
	} else if !a.searchFocus {
		k := Rect{sr.X + sr.W - a.s(58), sr.Y + a.s(9), a.s(46), sr.H - a.s(18)}
		c.Stroke(k, a.s(5), th.Line, 1)
		c.Text(k, "Ctrl F", a.f(11), th.Faint, Center)
	} else if a.searchFocus && a.caretOn {
		c.Fill(Rect{tx, sr.Y + a.s(10), max(1, a.s(1)), sr.H - a.s(20)}, 0, th.Cyan)
	}
	a.hits = append(a.hits, hit{sr, func() { a.searchFocus = true; a.caretOn = true; a.host.Invalidate() }})
	c.Fill(Rect{r.X, r.Y + r.H - 1, r.W, 1}, 0, th.Line)
}

func trimFront(s string, ok func(string) bool) string {
	for len(s) > 0 && !ok(s) {
		_, n := firstRune(s)
		s = s[n:]
	}
	return s
}
func firstRune(s string) (rune, int) {
	for i, r := range s {
		if i == 0 {
			return r, len(string(r))
		}
	}
	return 0, 1
}
func lastRune(s string) (rune, int) {
	for i := len(s) - 1; i >= 0; i-- {
		if s[i]&0xC0 != 0x80 {
			return []rune(s[i:])[0], len(s) - i
		}
	}
	return 0, 1
}

func (a *App) content(c Canvas, area Rect) {
	r := a.top()
	pad := a.s(44)
	cw := min(area.W-2*pad, a.s(920))
	d := &Doc{a: a, c: c, X: area.X + pad, W: cw, top: area.Y, bottom: area.Y + area.H}
	d.Y = area.Y + a.s(34) - int(math.Round(r.scroll))
	y0 := d.Y
	c.Clip(area)
	a.clip = area
	if a.search != "" {
		a.pageSearch(d)
	} else {
		a.page(d, r)
	}
	a.clip = Rect{}
	c.Unclip()
	total := d.Y - y0 + a.s(60)
	a.viewH = area.H
	a.maxScroll = math.Max(0, float64(total-area.H))
	if a.target > a.maxScroll {
		a.target = a.maxScroll
	}
	if r.scroll > a.maxScroll { // fenêtre agrandie, bloc replié : on remonte (et on redessine)
		r.scroll = a.maxScroll
		a.host.Invalidate()
	}
	// barre de défilement
	if a.maxScroll > 0 {
		th0 := max(a.s(40), area.H*area.H/total)
		ty := area.Y + int(float64(area.H-th0)*r.scroll/a.maxScroll)
		c.Fill(Rect{area.X + area.W - a.s(8), ty + a.s(4), a.s(4), th0 - a.s(8)}, a.s(2), th.Line2)
	}
}

func (a *App) toast(c Canvas) {
	if a.toastText == "" || a.now().After(a.toastUntil) {
		return
	}
	f := a.fb(13.5)
	w := a.mw(c, a.toastText, f) + a.s(48)
	r := Rect{a.s(248) + (a.w-a.s(248)-w)/2, a.h - a.s(76), w, a.s(44)}
	c.Fill(r, a.s(10), th.Night3)
	col := th.Cyan
	if a.toastBad {
		col = th.Bad
	}
	c.Stroke(r, a.s(10), col.A(0x90), 1)
	c.Text(Rect{r.X + a.s(24), r.Y, w, r.H}, a.toastText, f, th.Text, Left)
}

/* ---------- événements ---------- */

func (a *App) Move(x, y int) { a.mx, a.my = x, y }

// HotRect : la zone cliquable sous la souris (la fenêtre ne redessine que si elle change)
func (a *App) HotRect() Rect {
	for i := len(a.hits) - 1; i >= 0; i-- {
		if a.hits[i].r.In(a.mx, a.my) {
			return a.hits[i].r
		}
	}
	return Rect{}
}

func (a *App) Click(x, y int) {
	a.mx, a.my = x, y
	focus := a.searchFocus
	for i := len(a.hits) - 1; i >= 0; i-- {
		if a.hits[i].r.In(x, y) {
			a.searchFocus = false
			a.hits[i].fn()
			a.host.Invalidate()
			return
		}
	}
	if focus {
		a.searchFocus = false
		a.host.Invalidate()
	}
}

func (a *App) scrollBy(dy float64) {
	a.target = math.Max(0, math.Min(a.maxScroll, a.target+dy))
	a.host.Animate()
}

func (a *App) Wheel(delta int) { a.scrollBy(-float64(delta) / 120 * float64(a.s(110))) }

// RenderBackground : le fond seul (mis en cache par la fenêtre)
func (a *App) RenderBackground(c Canvas, w, h int) { a.background(c, w, h) }

// BackgroundKey : ce dont dépend le fond (taille et échelle) ; le cache est refait quand ça change
func (a *App) BackgroundKey(w, h int) [3]int { return [3]int{w, h, a.s(1000)} }

// Step : une image de l'animation du défilement ; faux quand c'est fini.
// L'avancée dépend du temps écoulé (et pas du nombre d'images) : aussi douce à 60 qu'à 144 images par seconde.
func (a *App) Step() bool {
	r := a.top()
	now := time.Now()
	dt := now.Sub(a.lastStep).Seconds()
	if a.lastStep.IsZero() || dt > 0.1 {
		dt = 1.0 / 60
	}
	a.lastStep = now
	d := a.target - r.scroll
	if math.Abs(d) < 0.5 {
		r.scroll = a.target
		a.lastStep = time.Time{}
		a.host.Invalidate()
		return false
	}
	r.scroll += d * (1 - math.Exp(-dt*20))
	a.host.Invalidate()
	return true
}

func (a *App) Blink() bool {
	if !a.searchFocus {
		return false
	}
	a.caretOn = !a.caretOn
	a.host.Invalidate()
	return true
}

func (a *App) Char(r rune) {
	if r < 32 || r == 127 {
		return
	}
	if !a.searchFocus {
		if a.top().page == "quiz" && a.quizKey(r) {
			return
		}
		if r == ' ' {
			a.scrollBy(float64(a.viewH) * 0.85)
			return
		}
		a.searchFocus = true
	}
	if len(a.search) < 120 {
		a.search += string(r)
	}
	a.target = 0
	a.top().scroll = 0
	a.caretOn = true
	a.host.Invalidate()
}

const (
	kBack = iota
	kEnter
	kEscape
	kUp
	kDown
	kPageUp
	kPageDown
	kHome
	kEnd
	kFind
	kPaste
	kDeleteWord
	kAltLeft
)

func (a *App) Key(k int) bool {
	switch k {
	case kFind:
		a.searchFocus, a.caretOn = true, true
	case kPaste:
		if !a.searchFocus {
			return false
		}
		s := strings.Join(strings.Fields(a.host.Paste()), " ")
		if len(a.search)+len(s) <= 120 {
			a.search += s
		}
	case kBack:
		if a.searchFocus {
			if a.search != "" {
				_, n := lastRune(a.search)
				a.search = a.search[:len(a.search)-n]
			}
		} else {
			return a.Back()
		}
	case kDeleteWord:
		if !a.searchFocus {
			return false
		}
		s := strings.TrimRight(a.search, " ")
		if i := strings.LastIndexByte(s, ' '); i >= 0 {
			a.search = s[:i+1]
		} else {
			a.search = ""
		}
	case kAltLeft:
		return a.Back()
	case kEscape:
		if a.searchFocus || a.search != "" {
			a.search, a.searchFocus = "", false
		} else {
			return a.Back()
		}
	case kEnter:
		if a.top().page == "quiz" && !a.searchFocus {
			a.quizNext()
			return true
		}
		a.searchFocus = false
	case kUp:
		a.scrollBy(-float64(a.s(60)))
	case kDown:
		a.scrollBy(float64(a.s(60)))
	case kPageUp:
		a.scrollBy(-float64(a.viewH) * 0.85)
	case kPageDown:
		a.scrollBy(float64(a.viewH) * 0.85)
	case kHome:
		if a.searchFocus {
			return false
		}
		a.scrollBy(-a.target)
	case kEnd:
		if a.searchFocus {
			return false
		}
		a.scrollBy(a.maxScroll)
	default:
		return false
	}
	a.host.Invalidate()
	return true
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	neg := n < 0
	if neg {
		n = -n
	}
	var b [20]byte
	i := len(b)
	for n > 0 {
		i--
		b[i] = byte('0' + n%10)
		n /= 10
	}
	if neg {
		i--
		b[i] = '-'
	}
	return string(b[i:])
}

// nombre avec espace des milliers (« 1 234 »)
func num(n int) string {
	s := itoa(n)
	if len(s) <= 3 {
		return s
	}
	var out []byte
	for i := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			out = append(out, " "...)
		}
		out = append(out, s[i])
	}
	return string(out)
}

func plural(n int, one, many string) string {
	if n > 1 {
		return num(n) + " " + many
	}
	return num(n) + " " + one
}
