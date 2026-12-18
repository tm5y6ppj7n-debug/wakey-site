//go:build linux

package main

// Le dessin de l'appli Linux : tout est calculé dans une image en mémoire (formes lissées avec x/image/vector,
// texte avec les polices embarquées), puis la fenêtre X11 l'affiche. Aucune bibliothèque du système n'est nécessaire.

import (
	"bytes"
	"embed"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"math"

	xdraw "golang.org/x/image/draw"
	"golang.org/x/image/font"
	"golang.org/x/image/font/opentype"
	"golang.org/x/image/font/sfnt"
	"golang.org/x/image/math/fixed"
	"golang.org/x/image/vector"
)

//go:embed logo.png
var logoPNG []byte // copié depuis site/logo.png par build.sh

// Les polices du site (Wakey Orbite pour les titres, Fira Sans pour le texte), plus trois polices de secours
// renommées (fonts/extra) : symboles et lettres grecques (DejaVu), chiffres alignés (DejaVu Mono), emojis (Noto Emoji).
//
//go:embed fonts/*.ttf fonts/extra/*.ttf
var fontFiles embed.FS

type fontLib struct {
	regular, italic, bold, boldItalic, display, mono, symbols, emoji *sfnt.Font
}

var fonts fontLib

func loadFonts() {
	get := func(name string) *sfnt.Font {
		b, err := fontFiles.ReadFile("fonts/" + name)
		if err != nil {
			return nil
		}
		f, err := opentype.Parse(b)
		if err != nil {
			return nil
		}
		return f
	}
	fonts = fontLib{
		regular:    get("wakey_fira_regular.ttf"),
		italic:     get("wakey_fira_italic.ttf"),
		bold:       get("wakey_fira_semibold.ttf"),
		boldItalic: get("wakey_fira_semibolditalic.ttf"),
		display:    get("wakey_orbite_bold.ttf"),
		mono:       get("extra/wakey_mono.ttf"),
		symbols:    get("extra/wakey_symboles.ttf"),
		emoji:      get("extra/wakey_emoji.ttf"),
	}
}

/* ---------- texte ---------- */

type txFace struct {
	sf        *sfnt.Font
	ff        font.Face
	asc, desc fixed.Int26_6
	adv       map[rune]fixed.Int26_6
}

type txStyle struct {
	faces     []*txFace
	pick      map[rune]int8
	asc, desc fixed.Int26_6
}

type glyphKey struct {
	fc  *txFace
	r   rune
	sub uint8
}

type txGlyph struct {
	mask *image.Alpha
	off  image.Point
}

type textCache struct {
	styles  map[Font]*txStyle
	faces   map[faceKey]*txFace
	glyphs  map[glyphKey]*txGlyph
	measure map[measureKey]int
	buf     sfnt.Buffer
}

type faceKey struct {
	sf   *sfnt.Font
	size float64
}

type measureKey struct {
	s string
	f Font
}

var tc = textCache{styles: map[Font]*txStyle{}, faces: map[faceKey]*txFace{}, glyphs: map[glyphKey]*txGlyph{}, measure: map[measureKey]int{}}

func (t *textCache) txFace(sf *sfnt.Font, size float64) *txFace {
	k := faceKey{sf, size}
	if fc, ok := t.faces[k]; ok {
		return fc
	}
	ff, err := opentype.NewFace(sf, &opentype.FaceOptions{Size: size, DPI: 72, Hinting: font.HintingNone})
	if err != nil {
		return nil
	}
	m := ff.Metrics()
	fc := &txFace{sf: sf, ff: ff, asc: m.Ascent, desc: m.Descent, adv: map[rune]fixed.Int26_6{}}
	t.faces[k] = fc
	return fc
}

func (t *textCache) style(f Font) *txStyle {
	if st, ok := t.styles[f]; ok {
		return st
	}
	if len(t.styles) > 400 || len(t.glyphs) > 20000 { // tailles très variées (zoom) : on repart de zéro
		t.styles, t.faces, t.glyphs = map[Font]*txStyle{}, map[faceKey]*txFace{}, map[glyphKey]*txGlyph{}
	}
	var chain []*sfnt.Font
	switch {
	case f.Mono:
		chain = []*sfnt.Font{fonts.mono, fonts.regular}
	case f.Display:
		chain = []*sfnt.Font{fonts.display, fonts.bold}
	case f.Bold && f.Italic:
		chain = []*sfnt.Font{fonts.boldItalic, fonts.bold}
	case f.Italic:
		chain = []*sfnt.Font{fonts.italic, fonts.regular}
	case f.Bold:
		chain = []*sfnt.Font{fonts.bold}
	default:
		chain = []*sfnt.Font{fonts.regular}
	}
	chain = append(chain, fonts.symbols, fonts.emoji)
	size := f.Size
	if size < 1 {
		size = 1
	}
	st := &txStyle{pick: map[rune]int8{}}
	for _, sf := range chain {
		if sf == nil {
			continue
		}
		if fc := t.txFace(sf, size); fc != nil {
			st.faces = append(st.faces, fc)
		}
	}
	if len(st.faces) > 0 {
		st.asc, st.desc = st.faces[0].asc, st.faces[0].desc
	}
	t.styles[f] = st
	return st
}

// ignorable : sélecteurs de variante, liants d'emoji, teintes de peau… (GDI+ ne les affiche pas non plus)
func ignorable(r rune) bool {
	return r == 0xFE0F || r == 0xFE0E || r == 0x200D || r == 0x200B || r == 0x2060 || r == 0xAD ||
		(r >= 0x1F3FB && r <= 0x1F3FF) || (r >= 0xE0020 && r <= 0xE007F) || r == '\n' || r == '\r'
}

func (st *txStyle) faceFor(r rune) *txFace {
	if i, ok := st.pick[r]; ok {
		return st.faces[i]
	}
	i := int8(0)
	for j, fc := range st.faces {
		if g, err := fc.sf.GlyphIndex(&tc.buf, r); err == nil && g != 0 {
			i = int8(j)
			break
		}
	}
	st.pick[r] = i
	return st.faces[i]
}

func (fc *txFace) advance(r rune) fixed.Int26_6 {
	if a, ok := fc.adv[r]; ok {
		return a
	}
	a, _ := fc.ff.GlyphAdvance(r)
	fc.adv[r] = a
	return a
}

// run : avance du texte (avec crénage dans une même police)
func (st *txStyle) width(s string) fixed.Int26_6 {
	if len(st.faces) == 0 {
		return 0
	}
	var w fixed.Int26_6
	var prev rune = -1
	var pf *txFace
	for _, r := range s {
		if r == '\t' {
			r = ' '
		}
		if ignorable(r) {
			continue
		}
		fc := st.faceFor(r)
		if pf == fc && prev >= 0 {
			w += fc.ff.Kern(prev, r)
		}
		w += fc.advance(r)
		prev, pf = r, fc
	}
	return w
}

func (t *textCache) glyph(fc *txFace, r rune, sub uint8) *txGlyph {
	k := glyphKey{fc, r, sub}
	if g, ok := t.glyphs[k]; ok {
		return g
	}
	g := &txGlyph{}
	dr, mask, mp, _, ok := fc.ff.Glyph(fixed.Point26_6{X: fixed.Int26_6(sub) * 16}, r)
	if ok && !dr.Empty() {
		a := image.NewAlpha(image.Rect(0, 0, dr.Dx(), dr.Dy()))
		draw.Draw(a, a.Bounds(), mask, mp, draw.Src)
		g.mask, g.off = a, dr.Min
	}
	t.glyphs[k] = g
	return g
}

/* ---------- le canevas ---------- */

type soft struct {
	img  *image.RGBA
	clip image.Rectangle
	z    vector.Rasterizer
	logo map[[2]int]*image.RGBA
	src  image.Image
}

func newSoft() *soft { return &soft{logo: map[[2]int]*image.RGBA{}} }

// begin : dessine désormais dans img (tout le canevas visible)
func (c *soft) begin(img *image.RGBA) {
	c.img = img
	c.clip = img.Bounds()
}

func nrgba(col Color) color.NRGBA {
	return color.NRGBA{R: uint8(col >> 16), G: uint8(col >> 8), B: uint8(col), A: uint8(col >> 24)}
}

func toRect(r Rect) image.Rectangle { return image.Rect(r.X, r.Y, r.X+r.W, r.Y+r.H) }

type pt struct{ x, y float64 }

// fill : remplit des contours (lissés) ; un contour à l'envers creuse les autres (anneaux)
func (c *soft) fill(contours [][]pt, src image.Image) {
	if c.img == nil {
		return
	}
	x0, y0, x1, y1 := math.Inf(1), math.Inf(1), math.Inf(-1), math.Inf(-1)
	for _, ct := range contours {
		for _, p := range ct {
			x0, y0, x1, y1 = math.Min(x0, p.x), math.Min(y0, p.y), math.Max(x1, p.x), math.Max(y1, p.y)
		}
	}
	if x0 > x1 {
		return
	}
	b := image.Rect(int(math.Floor(x0)), int(math.Floor(y0)), int(math.Ceil(x1)), int(math.Ceil(y1))).Intersect(c.clip)
	if b.Empty() {
		return
	}
	c.z.Reset(b.Dx(), b.Dy())
	c.z.DrawOp = draw.Over
	ox, oy := float64(b.Min.X), float64(b.Min.Y)
	for _, ct := range contours {
		if len(ct) < 3 {
			continue
		}
		c.z.MoveTo(float32(ct[0].x-ox), float32(ct[0].y-oy))
		for _, p := range ct[1:] {
			c.z.LineTo(float32(p.x-ox), float32(p.y-oy))
		}
		c.z.ClosePath()
	}
	c.z.Draw(c.img, b, src, b.Min)
}

func uniform(col Color) image.Image { return image.NewUniform(nrgba(col)) }

func area(ct []pt) float64 {
	s := 0.0
	for i := range ct {
		a, b := ct[i], ct[(i+1)%len(ct)]
		s += a.x*b.y - b.x*a.y
	}
	return s / 2
}

// oriented : le même contour, toujours dans le même sens (les morceaux qui se chevauchent ne s'annulent pas)
func oriented(ct []pt, positive bool) []pt {
	if (area(ct) >= 0) != positive {
		for i, j := 0, len(ct)-1; i < j; i, j = i+1, j-1 {
			ct[i], ct[j] = ct[j], ct[i]
		}
	}
	return ct
}

func roundRect(x, y, w, h, rad float64) []pt {
	rad = math.Max(0, math.Min(rad, math.Min(w, h)/2))
	if rad < 0.5 {
		return []pt{{x, y}, {x + w, y}, {x + w, y + h}, {x, y + h}}
	}
	n := int(math.Min(16, math.Max(3, rad/1.5)))
	out := make([]pt, 0, 4*(n+1))
	corner := func(cx, cy, a0 float64) {
		for i := 0; i <= n; i++ {
			a := a0 + float64(i)/float64(n)*math.Pi/2
			out = append(out, pt{cx + rad*math.Cos(a), cy + rad*math.Sin(a)})
		}
	}
	corner(x+rad, y+rad, math.Pi)
	corner(x+w-rad, y+rad, -math.Pi/2)
	corner(x+w-rad, y+h-rad, 0)
	corner(x+rad, y+h-rad, math.Pi/2)
	return out
}

func circle(cx, cy, r float64) []pt {
	n := int(math.Min(160, math.Max(12, r*1.6)))
	out := make([]pt, n)
	for i := range out {
		a := float64(i) / float64(n) * 2 * math.Pi
		out[i] = pt{cx + r*math.Cos(a), cy + r*math.Sin(a)}
	}
	return out
}

// blendRect : rectangle plein, sans lissage (le cas le plus fréquent, fait à la main)
func (c *soft) blendRect(b image.Rectangle, col Color) {
	b = b.Intersect(c.clip)
	a := uint32(col >> 24)
	if b.Empty() || a == 0 || c.img == nil {
		return
	}
	r, g, bl := uint32(col>>16&0xFF), uint32(col>>8&0xFF), uint32(col&0xFF)
	pix, stride := c.img.Pix, c.img.Stride
	for y := b.Min.Y; y < b.Max.Y; y++ {
		i := (y-c.img.Rect.Min.Y)*stride + (b.Min.X-c.img.Rect.Min.X)*4
		row := pix[i : i+b.Dx()*4 : i+b.Dx()*4]
		if a == 255 {
			for j := 0; j < len(row); j += 4 {
				row[j], row[j+1], row[j+2], row[j+3] = uint8(r), uint8(g), uint8(bl), 255
			}
			continue
		}
		na := 255 - a
		for j := 0; j < len(row); j += 4 {
			row[j] = uint8((r*a + uint32(row[j])*na + 127) / 255)
			row[j+1] = uint8((g*a + uint32(row[j+1])*na + 127) / 255)
			row[j+2] = uint8((bl*a + uint32(row[j+2])*na + 127) / 255)
			row[j+3] = uint8(a + (uint32(row[j+3])*na+127)/255)
		}
	}
}

// blendMask : une lettre (masque de couverture) posée en couleur
func (c *soft) blendMask(m *image.Alpha, at image.Point, col Color, clip image.Rectangle) {
	b := m.Rect.Add(at).Intersect(clip)
	if b.Empty() {
		return
	}
	ca := uint32(col >> 24)
	r, g, bl := uint32(col>>16&0xFF), uint32(col>>8&0xFF), uint32(col&0xFF)
	pix, stride := c.img.Pix, c.img.Stride
	for y := b.Min.Y; y < b.Max.Y; y++ {
		mi := (y-at.Y-m.Rect.Min.Y)*m.Stride + (b.Min.X - at.X - m.Rect.Min.X)
		di := (y-c.img.Rect.Min.Y)*stride + (b.Min.X-c.img.Rect.Min.X)*4
		for x := b.Min.X; x < b.Max.X; x, mi, di = x+1, mi+1, di+4 {
			mv := uint32(m.Pix[mi])
			if mv == 0 {
				continue
			}
			a := (mv*ca + 127) / 255
			na := 255 - a
			pix[di] = uint8((r*a + uint32(pix[di])*na + 127) / 255)
			pix[di+1] = uint8((g*a + uint32(pix[di+1])*na + 127) / 255)
			pix[di+2] = uint8((bl*a + uint32(pix[di+2])*na + 127) / 255)
			pix[di+3] = uint8(a + (uint32(pix[di+3])*na+127)/255)
		}
	}
}

func (c *soft) Fill(r Rect, rad int, col Color) {
	if r.W <= 0 || r.H <= 0 || col>>24 == 0 {
		return
	}
	if rad <= 0 {
		c.blendRect(toRect(r), col)
		return
	}
	ct := [][]pt{roundRect(float64(r.X), float64(r.Y), float64(r.W), float64(r.H), float64(rad))}
	k := rad + 1
	if r.W < 2*k+2 || r.H < 2*k+2 {
		c.fill(ct, uniform(col))
		return
	}
	// l'intérieur, plein, se remplit tout droit ; seuls les quatre coins passent par le lissage
	x0, y0, x1, y1 := r.X, r.Y, r.X+r.W, r.Y+r.H
	c.blendRect(image.Rect(x0+k, y0, x1-k, y1), col)
	c.blendRect(image.Rect(x0, y0+k, x0+k, y1-k), col)
	c.blendRect(image.Rect(x1-k, y0+k, x1, y1-k), col)
	c.parts(ct, uniform(col), image.Rect(x0, y0, x0+k, y0+k), image.Rect(x1-k, y0, x1, y0+k), image.Rect(x0, y1-k, x0+k, y1), image.Rect(x1-k, y1-k, x1, y1))
}

// parts : un dessin lissé, limité à quelques zones (le reste de sa surface est déjà fait, ou vide)
func (c *soft) parts(ct [][]pt, src image.Image, zones ...image.Rectangle) {
	keep := c.clip
	for _, z := range zones {
		c.clip = keep.Intersect(z)
		if !c.clip.Empty() {
			c.fill(ct, src)
		}
	}
	c.clip = keep
}

func (c *soft) Stroke(r Rect, rad int, col Color, w float64) {
	if r.W <= 1 || r.H <= 1 || col>>24 == 0 {
		return
	}
	x, y, ww, hh := float64(r.X), float64(r.Y), float64(r.W), float64(r.H)
	rr := math.Max(0, math.Min(float64(rad), (math.Min(ww, hh)-w)/2))
	outer := oriented(roundRect(x, y, ww, hh, rr+w/2), true)
	inner := oriented(roundRect(x+w, y+w, ww-2*w, hh-2*w, math.Max(0, rr-w/2)), false)
	if ww <= 2*w || hh <= 2*w {
		inner = nil
	}
	k := int(math.Ceil(rr+w)) + 1
	if inner == nil || r.W < 2*k+2 || r.H < 2*k+2 {
		c.fill([][]pt{outer, inner}, uniform(col))
		return
	}
	// seulement le tour : le milieu (vide) ne coûte rien
	x0, y0, x1, y1 := r.X, r.Y, r.X+r.W, r.Y+r.H
	c.parts([][]pt{outer, inner}, uniform(col), image.Rect(x0, y0, x1, y0+k), image.Rect(x0, y1-k, x1, y1), image.Rect(x0, y0+k, x0+k, y1-k), image.Rect(x1-k, y0+k, x1, y1-k))
}

func (c *soft) Circle(cx, cy, rad int, col Color) {
	if rad <= 0 || col>>24 == 0 {
		return
	}
	c.fill([][]pt{circle(float64(cx), float64(cy), float64(rad))}, uniform(col))
}

// strokeLine : un trait épais (bouts plats, coudes arrondis), en contours qui vont tous dans le même sens
func strokeLine(p []pt, w float64, closed bool) [][]pt {
	var out [][]pt
	n := len(p)
	if closed && n > 2 {
		p = append(p[:n:n], p[0])
	}
	hw := w / 2
	for i := 0; i+1 < len(p); i++ {
		a, b := p[i], p[i+1]
		dx, dy := b.x-a.x, b.y-a.y
		l := math.Hypot(dx, dy)
		if l < 1e-6 {
			continue
		}
		nx, ny := -dy/l*hw, dx/l*hw
		out = append(out, oriented([]pt{{a.x + nx, a.y + ny}, {b.x + nx, b.y + ny}, {b.x - nx, b.y - ny}, {a.x - nx, a.y - ny}}, true))
		if i+2 < len(p) || closed {
			out = append(out, oriented(circle(b.x, b.y, hw), true))
		}
	}
	return out
}

func ipts(p []int) []pt {
	out := make([]pt, 0, len(p)/2)
	for i := 0; i+1 < len(p); i += 2 {
		out = append(out, pt{float64(p[i]), float64(p[i+1])})
	}
	return out
}

func (c *soft) Lines(p []int, col Color, w float64) {
	pts := ipts(p)
	if len(pts) < 2 || col>>24 == 0 {
		return
	}
	c.fill(strokeLine(pts, w, false), uniform(col))
}

func (c *soft) Poly(p []int, col Color) {
	pts := ipts(p)
	if len(pts) < 3 || col>>24 == 0 {
		return
	}
	c.fill([][]pt{pts}, uniform(col))
}

type hgrad struct {
	x0, x1 float64
	c1, c2 color.NRGBA
}

func (g *hgrad) ColorModel() color.Model { return color.NRGBAModel }
func (g *hgrad) Bounds() image.Rectangle { return image.Rect(-1<<20, -1<<20, 1<<20, 1<<20) }
func (g *hgrad) At(x, _ int) color.Color {
	t := (float64(x) + 0.5 - g.x0) / math.Max(1, g.x1-g.x0)
	t = math.Max(0, math.Min(1, t))
	l := func(a, b uint8) uint8 { return uint8(float64(a) + (float64(b)-float64(a))*t + 0.5) }
	return color.NRGBA{l(g.c1.R, g.c2.R), l(g.c1.G, g.c2.G), l(g.c1.B, g.c2.B), l(g.c1.A, g.c2.A)}
}

func (c *soft) GradPoly(p []int, c1, c2 Color) {
	pts := ipts(p)
	if len(pts) < 3 {
		return
	}
	x0, x1 := pts[0].x, pts[0].x
	for _, q := range pts {
		x0, x1 = math.Min(x0, q.x), math.Max(x1, q.x)
	}
	c.fill([][]pt{pts}, &hgrad{x0 - 1, x1 + 1, nrgba(c1), nrgba(c2)})
}

func (c *soft) Measure(s string, f Font) int {
	if s == "" {
		return 0
	}
	if f.Icon {
		return int(math.Ceil(f.Size)) * len([]rune(s))
	}
	k := measureKey{s, f}
	if v, ok := tc.measure[k]; ok {
		return v
	}
	if len(tc.measure) > 50000 {
		tc.measure = map[measureKey]int{}
	}
	w := tc.style(f).width(s)
	v := int(math.Ceil(float64(w) / 64))
	tc.measure[k] = v
	return v
}

func (c *soft) Text(r Rect, s string, f Font, col Color, al int) {
	if s == "" || r.W <= 0 || col>>24 == 0 || c.img == nil {
		return
	}
	if f.Icon {
		c.icons(r, s, f, col, al)
		return
	}
	st := tc.style(f)
	if len(st.faces) == 0 {
		return
	}
	limit := fixed.I(r.W)
	w := st.width(s)
	if w > limit { // trop long : coupé, avec « … » (comme GDI+)
		ell := st.width("…")
		var acc fixed.Int26_6
		cut := 0
		for i, ch := range s {
			if ignorable(ch) {
				continue
			}
			a := st.faceFor(ch).advance(ch)
			if acc+a+ell > limit {
				break
			}
			acc += a
			cut = i + len(string(ch))
		}
		s = s[:cut] + "…"
		w = st.width(s)
	}
	x := fixed.I(r.X)
	switch al {
	case 1:
		x += (limit - w) / 2
	case 2:
		x += limit - w
	}
	base := fixed.I(r.Y) + (fixed.I(r.H)-(st.asc+st.desc))/2 + st.asc
	by := base.Round()
	clip := image.Rect(r.X-2, c.clip.Min.Y, r.X+r.W+2, c.clip.Max.Y).Intersect(c.clip)
	var prev rune = -1
	var pf *txFace
	for _, ch := range s {
		if ch == '\t' {
			ch = ' '
		}
		if ignorable(ch) {
			continue
		}
		fc := st.faceFor(ch)
		if pf == fc && prev >= 0 {
			x += fc.ff.Kern(prev, ch)
		}
		if ch != ' ' {
			sub := uint8((x & 63) / 16)
			if g := tc.glyph(fc, ch, sub); g.mask != nil {
				c.blendMask(g.mask, image.Pt(x.Floor()+g.off.X, by+g.off.Y), col, clip)
			}
		}
		x += fc.advance(ch)
		prev, pf = ch, fc
	}
}

func (c *soft) Logo(r Rect) {
	if r.W <= 0 || r.H <= 0 || c.img == nil {
		return
	}
	k := [2]int{r.W, r.H}
	img, ok := c.logo[k]
	if !ok {
		if src, err := png.Decode(bytes.NewReader(logoPNG)); err == nil {
			img = image.NewRGBA(image.Rect(0, 0, r.W, r.H))
			xdraw.CatmullRom.Scale(img, img.Bounds(), src, src.Bounds(), xdraw.Src, nil)
		}
		c.logo[k] = img
	}
	if img == nil {
		return
	}
	b := toRect(r).Intersect(c.clip)
	if !b.Empty() {
		draw.Draw(c.img, b, img, b.Min.Sub(image.Pt(r.X, r.Y)), draw.Over)
	}
}

func (c *soft) Clip(r Rect) {
	if c.img != nil {
		c.clip = toRect(r).Intersect(c.img.Bounds())
	}
}

func (c *soft) Unclip() {
	if c.img != nil {
		c.clip = c.img.Bounds()
	}
}

/* ---------- icônes (dessinées : Segoe Fluent Icons n'existe que sous Windows) ---------- */

func (c *soft) icons(r Rect, s string, f Font, col Color, al int) {
	sz := f.Size
	n := float64(len([]rune(s)))
	x := float64(r.X)
	switch al {
	case 1:
		x += (float64(r.W) - sz*n) / 2
	case 2:
		x += float64(r.W) - sz*n
	}
	y := float64(r.Y) + (float64(r.H)-sz)/2
	for _, ch := range s {
		c.icon(string(ch), x, y, sz, col)
		x += sz
	}
}

func (c *soft) icon(ic string, x, y, sz float64, col Color) {
	k := sz / 16
	P := func(v ...float64) []pt {
		out := make([]pt, 0, len(v)/2)
		for i := 0; i+1 < len(v); i += 2 {
			out = append(out, pt{x + v[i]*k, y + v[i+1]*k})
		}
		return out
	}
	lw := math.Max(1, sz*0.078)
	src := uniform(col)
	var cs [][]pt
	line := func(closed bool, v ...float64) { cs = append(cs, strokeLine(P(v...), lw, closed)...) }
	ring := func(cx, cy, rad float64) {
		cs = append(cs, oriented(circle(x+cx*k, y+cy*k, rad*k+lw/2), true), oriented(circle(x+cx*k, y+cy*k, math.Max(0, rad*k-lw/2)), false))
	}
	dot := func(cx, cy, rad float64) { cs = append(cs, oriented(circle(x+cx*k, y+cy*k, rad*k), true)) }
	star := func() []pt {
		var out []pt
		for i := 0; i < 10; i++ {
			rad := 7.0
			if i%2 == 1 {
				rad = 2.9
			}
			a := -math.Pi/2 + float64(i)*math.Pi/5
			out = append(out, pt{x + (8+rad*math.Cos(a))*k, y + (8.6+rad*math.Sin(a))*k})
		}
		return out
	}
	switch ic {
	case icHome:
		line(false, 1.8, 8, 8, 2.2, 14.2, 8)
		line(false, 3.5, 6.6, 3.5, 14, 12.5, 14, 12.5, 6.6)
		line(false, 6.6, 14, 6.6, 10, 9.4, 10, 9.4, 14)
	case icCours:
		line(true, 8, 4.4, 5, 3, 1.5, 3, 1.5, 13, 5, 13, 8, 14.4, 11, 13, 14.5, 13, 14.5, 3, 11, 3)
		line(false, 8, 4.4, 8, 14.4)
	case icGame:
		cs = append(cs, oriented(roundRect(x+1.2*k-lw/2, y+4.5*k-lw/2, 13.6*k+lw, 7.6*k+lw, 3.8*k+lw/2), true),
			oriented(roundRect(x+1.2*k+lw/2, y+4.5*k+lw/2, 13.6*k-lw, 7.6*k-lw, math.Max(0, 3.8*k-lw/2)), false))
		line(false, 3.4, 8.3, 6.6, 8.3)
		line(false, 5, 6.7, 5, 9.9)
		dot(10.6, 7.4, 0.95)
		dot(12.3, 9.3, 0.95)
	case icQuiz:
		ring(8, 8, 6.6)
		q := Font{Size: sz * 0.72, Bold: true}
		st := tc.style(q)
		if len(st.faces) > 0 {
			w := float64(st.width("?")) / 64
			bx := fixed.Int26_6((x + 8*k - w/2) * 64)
			by := int(math.Round(y + 8*k + sz*0.25))
			fc := st.faceFor('?')
			if g := tc.glyph(fc, '?', uint8((bx&63)/16)); g.mask != nil {
				c.blendMask(g.mask, image.Pt(bx.Floor()+g.off.X, by+g.off.Y), col, c.clip)
			}
		}
	case icStar:
		cs = append(cs, strokeLine(star(), lw, true)...)
	case icStarOn:
		cs = append(cs, star())
	case icSearch:
		ring(6.6, 6.6, 4.6)
		line(false, 10, 10, 14.2, 14.2)
	case icBack:
		line(false, 2.6, 8, 14, 8)
		line(false, 7.6, 3, 2.6, 8, 7.6, 13)
	case icOpen:
		line(false, 7, 3, 3, 3, 3, 13, 13, 13, 13, 9)
		line(false, 7.6, 8.4, 13.6, 2.4)
		line(false, 9, 2.4, 13.6, 2.4, 13.6, 7)
	case icNext:
		line(false, 6, 3, 11, 8, 6, 13)
	case icDown:
		line(false, 3, 5.8, 8, 10.8, 13, 5.8)
	case icUp:
		line(false, 3, 10.4, 8, 5.4, 13, 10.4)
	case icUpdate:
		line(false, 8, 1.8, 8, 11)
		line(false, 4, 7.2, 8, 11.2, 12, 7.2)
		line(false, 2.6, 14.2, 13.4, 14.2)
	case icClose:
		line(false, 3.4, 3.4, 12.6, 12.6)
		line(false, 12.6, 3.4, 3.4, 12.6)
	case icCheck:
		line(false, 2.4, 8.6, 6, 12.2, 13.6, 4.4)
	case icRefresh:
		var arc []float64
		a0, a1 := -1.0, 4.1 // radians, dans le sens des aiguilles d'une montre
		for i := 0; i <= 24; i++ {
			a := a0 + (a1-a0)*float64(i)/24
			arc = append(arc, 8+5.6*math.Cos(a), 8+5.6*math.Sin(a))
		}
		line(false, arc...)
		ex, ey := 8+5.6*math.Cos(a0), 8+5.6*math.Sin(a0)
		line(false, ex-0.2, ey-4, ex, ey, ex-4, ey+0.4)
	case icPolitique:
		line(true, 1.6, 5.6, 8, 2, 14.4, 5.6)
		line(false, 3.6, 7.4, 3.6, 12)
		line(false, 6.5, 7.4, 6.5, 12)
		line(false, 9.5, 7.4, 9.5, 12)
		line(false, 12.4, 7.4, 12.4, 12)
		line(false, 1.6, 13.8, 14.4, 13.8)
	default:
		ring(8, 8, 2.5)
	}
	if len(cs) > 0 {
		c.fill(cs, src)
	}
}
