//go:build linux

// Wakey pour Linux : la même appli que Wakey.exe (cours, guides de jeux, QCM, politique), dans une vraie fenêtre.
// Elle parle directement au serveur X11 (aussi sous Wayland, grâce à XWayland : KDE Plasma, GNOME…) et dessine
// elle-même (canvas_linux.go) : un seul fichier, sans bibliothèque à installer. Ce qu'elle enregistre et ce qu'elle
// demande à Internet : voir store.go (pareil que sous Windows).
package main

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"fmt"
	"image"
	"io"
	"log"
	"net"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"sync/atomic"
	"syscall"
	"time"
	"unsafe"

	"github.com/jezek/xgb"
	"github.com/jezek/xgb/shm"
	"github.com/jezek/xgb/xproto"
)

var (
	host  *xHost
	app   *App
	dir   string
	prefs *Prefs
)

type xHost struct {
	conn   *xgb.Conn
	setup  *xproto.SetupInfo
	screen *xproto.ScreenInfo
	win    xproto.Window
	gc     xproto.Gcontext
	depth  byte
	atoms  map[string]xproto.Atom

	queue     chan func()
	wake      chan struct{}
	sel       chan xproto.SelectionNotifyEvent
	dirty     atomic.Bool
	animating bool
	mapped    bool
	full      bool // tout renvoyer (fenêtre découverte, redimensionnée)
	w, h      int

	canvas *soft
	frame  *image.RGBA
	bg     *image.RGBA
	bgKey  [3]int
	out    []byte // image au format de l'écran
	prev   []byte // ce que l'écran affiche déjà (pour n'envoyer que ce qui change)
	pf     pixFormat
	maxReq int // taille maximale d'une requête X, en octets

	shmSeg  shm.Seg
	shmData []byte

	hot      Rect
	hand     xproto.Cursor
	handOn   bool
	lastTime xproto.Timestamp
	keymap   []xproto.Keysym
	kpk      int
	minKey   xproto.Keycode
	numMask  uint16
	l3Mask   uint16
	dead     rune
	listener net.Listener
	normal   [2]int // taille de la fenêtre quand elle n'est pas agrandie
}

type pixFormat struct {
	rs, gs, bs uint
	std        bool // B, G, R, X (le cas de presque tous les écrans)
	msb        bool
}

func (h *xHost) atom(name string) xproto.Atom {
	if a, ok := h.atoms[name]; ok {
		return a
	}
	r, err := xproto.InternAtom(h.conn, false, uint16(len(name)), name).Reply()
	if err != nil {
		return 0
	}
	h.atoms[name] = r.Atom
	return r.Atom
}

/* ---------- Host (ce que l'App demande à la fenêtre) ---------- */

func (h *xHost) poke() {
	select {
	case h.wake <- struct{}{}:
	default:
	}
}

func (h *xHost) Invalidate() { h.dirty.Store(true); h.poke() }

func (h *xHost) Post(f func()) {
	select {
	case h.queue <- f:
	default:
		go func() { h.queue <- f }()
	}
}

func (h *xHost) Animate() {
	if !h.animating {
		h.animating = true
		h.poke()
	}
}

func (h *xHost) OpenURL(u string) {
	if !strings.HasPrefix(u, "https://") && !strings.HasPrefix(u, "http://") && !strings.HasPrefix(u, "mailto:") {
		return
	}
	for _, tool := range [][]string{{"xdg-open"}, {"gio", "open"}, {"kde-open"}, {"kde-open5"}, {"sensible-browser"}} {
		if p, err := exec.LookPath(tool[0]); err == nil {
			cmd := exec.Command(p, append(tool[1:], u)...)
			if cmd.Start() == nil {
				go cmd.Wait()
				return
			}
		}
	}
	app.Toast("Aucun navigateur trouvé (xdg-open) : "+u, true)
}

// Paste : le texte du presse-papiers (Ctrl+V dans la recherche)
func (h *xHost) Paste() string {
	for len(h.sel) > 0 {
		<-h.sel
	}
	prop := h.atom("WAKEY_COLLER")
	xproto.ConvertSelection(h.conn, h.win, h.atom("CLIPBOARD"), h.atom("UTF8_STRING"), prop, h.lastTime)
	select {
	case e := <-h.sel:
		if e.Property == xproto.AtomNone {
			return ""
		}
		r, err := xproto.GetProperty(h.conn, true, h.win, prop, xproto.GetPropertyTypeAny, 0, 4096).Reply()
		if err != nil || r.Format != 8 {
			return ""
		}
		return strings.ToValidUTF8(string(r.Value), "")
	case <-time.After(time.Second):
		return ""
	}
}

/* ---------- affichage ---------- */

func (h *xHost) initPixels() error {
	h.depth = h.screen.RootDepth
	var vis *xproto.VisualInfo
	for _, d := range h.screen.AllowedDepths {
		for i, v := range d.Visuals {
			if v.VisualId == h.screen.RootVisual {
				vis = &d.Visuals[i]
			}
		}
	}
	bpp := 0
	for _, f := range h.setup.PixmapFormats {
		if f.Depth == h.depth {
			bpp = int(f.BitsPerPixel)
		}
	}
	if vis == nil || bpp != 32 || vis.Class != xproto.VisualClassTrueColor || h.depth < 24 {
		return fmt.Errorf("écran non pris en charge (profondeur %d, %d bits par point)", h.depth, bpp)
	}
	shift := func(m uint32) uint {
		s := uint(0)
		for m != 0 && m&1 == 0 {
			m >>= 1
			s++
		}
		return s
	}
	h.pf = pixFormat{rs: shift(vis.RedMask), gs: shift(vis.GreenMask), bs: shift(vis.BlueMask), msb: h.setup.ImageByteOrder == xproto.ImageOrderMSBFirst}
	h.pf.std = !h.pf.msb && h.pf.rs == 16 && h.pf.gs == 8 && h.pf.bs == 0
	h.maxReq = int(h.setup.MaximumRequestLength) * 4
	return nil
}

func (h *xHost) pixel(c Color) uint32 {
	return uint32(c>>16&0xFF)<<h.pf.rs | uint32(c>>8&0xFF)<<h.pf.gs | uint32(c&0xFF)<<h.pf.bs
}

// convert : RGBA → format de l'écran
func (h *xHost) convert(dst, src []byte) {
	if h.pf.std {
		for i := 0; i+3 < len(src); i += 4 {
			dst[i], dst[i+1], dst[i+2], dst[i+3] = src[i+2], src[i+1], src[i], 0
		}
		return
	}
	for i := 0; i+3 < len(src); i += 4 {
		p := uint32(src[i])<<h.pf.rs | uint32(src[i+1])<<h.pf.gs | uint32(src[i+2])<<h.pf.bs
		if h.pf.msb {
			binary.BigEndian.PutUint32(dst[i:], p)
		} else {
			binary.LittleEndian.PutUint32(dst[i:], p)
		}
	}
}

// Mémoire partagée avec le serveur X (MIT-SHM) : l'image n'est pas recopiée dans la connexion. Sans elle
// (affichage distant), on envoie l'image par morceaux.
func (h *xHost) initShm(size int) {
	h.freeShm()
	if shm.Init(h.conn) != nil {
		return
	}
	id, _, e := syscall.Syscall(syscall.SYS_SHMGET, 0, uintptr(size), 01000|0600) // IPC_PRIVATE, IPC_CREAT
	if e != 0 {
		return
	}
	addr, _, e := syscall.Syscall(syscall.SYS_SHMAT, id, 0, 0)
	if e != 0 {
		syscall.Syscall(syscall.SYS_SHMCTL, id, 0, 0) // IPC_RMID
		return
	}
	seg, err := shm.NewSegId(h.conn)
	if err == nil {
		err = shm.AttachChecked(h.conn, seg, uint32(id), true).Check()
	}
	syscall.Syscall(syscall.SYS_SHMCTL, id, 0, 0) // libérée dès que les deux côtés s'en détachent
	if err != nil {
		syscall.Syscall(syscall.SYS_SHMDT, addr, 0, 0)
		return
	}
	p := *(*unsafe.Pointer)(unsafe.Pointer(&addr)) // adresse donnée par le noyau, hors de la mémoire de Go
	h.shmSeg, h.shmData = seg, unsafe.Slice((*byte)(p), size)
}

func (h *xHost) freeShm() {
	if h.shmData == nil {
		return
	}
	shm.Detach(h.conn, h.shmSeg)
	xproto.GetInputFocus(h.conn).Reply() // le serveur a lâché le segment
	syscall.Syscall(syscall.SYS_SHMDT, uintptr(unsafe.Pointer(&h.shmData[0])), 0, 0)
	h.shmData = nil
}

func (h *xHost) paint() {
	w, hh := h.w, h.h
	if w <= 0 || hh <= 0 {
		return
	}
	if h.frame == nil || h.frame.Rect.Dx() != w || h.frame.Rect.Dy() != hh {
		h.frame = image.NewRGBA(image.Rect(0, 0, w, hh))
		h.prev = make([]byte, w*hh*4)
		h.initShm(w * hh * 4)
		if h.shmData != nil {
			h.out = h.shmData
		} else {
			h.out = make([]byte, w*hh*4)
		}
		h.full = true
	}
	if key := app.BackgroundKey(w, hh); h.bg == nil || key != h.bgKey || h.bg.Rect != h.frame.Rect {
		h.bg = image.NewRGBA(h.frame.Rect)
		h.canvas.begin(h.bg)
		h.canvas.blendRect(h.bg.Rect, th.Bg|0xFF000000)
		app.RenderBackground(h.canvas, w, hh)
		h.bgKey = key
	}
	copy(h.frame.Pix, h.bg.Pix)
	h.canvas.begin(h.frame)
	app.SkipBackground = true
	app.Render(h.canvas, w, hh)
	h.upload()
	h.hot = app.HotRect()
	h.cursor()
}

// upload : envoie à l'écran les bandes de l'image qui ont changé
func (h *xHost) upload() {
	w, hh := h.w, h.h
	h.convert(h.out, h.frame.Pix)
	row := w * 4
	maxRows := (h.maxReq - 32) / row
	if maxRows < 1 {
		return
	}
	put := func(y0, y1 int) {
		if h.shmData != nil {
			shm.PutImage(h.conn, xproto.Drawable(h.win), h.gc, uint16(w), uint16(hh), 0, uint16(y0), uint16(w), uint16(y1-y0), 0, int16(y0), h.depth, xproto.ImageFormatZPixmap, 0, h.shmSeg, 0)
		} else {
			for y := y0; y < y1; y += maxRows {
				n := min(maxRows, y1-y)
				xproto.PutImage(h.conn, xproto.ImageFormatZPixmap, xproto.Drawable(h.win), h.gc, uint16(w), uint16(n), 0, int16(y), 0, h.depth, h.out[y*row:(y+n)*row])
			}
		}
		copy(h.prev[y0*row:y1*row], h.out[y0*row:y1*row])
	}
	const strip = 16
	start := -1
	for y := 0; y < hh; y += strip {
		n := min(strip, hh-y)
		if h.full || !bytes.Equal(h.out[y*row:(y+n)*row], h.prev[y*row:(y+n)*row]) {
			if start < 0 {
				start = y
			}
			continue
		}
		if start >= 0 {
			put(start, y)
			start = -1
		}
	}
	if start >= 0 {
		put(start, hh)
	}
	h.full = false
	if h.shmData != nil {
		xproto.GetInputFocus(h.conn).Reply() // l'écran a lu l'image avant qu'on la redessine
	}
}

func (h *xHost) cursor() {
	on := app.HotRect().W > 0
	if on == h.handOn || h.hand == 0 {
		return
	}
	h.handOn = on
	c := uint32(0) // 0 : le curseur normal (celui du bureau)
	if on {
		c = uint32(h.hand)
	}
	xproto.ChangeWindowAttributes(h.conn, h.win, xproto.CwCursor, []uint32{c})
}

/* ---------- clavier ---------- */

func (h *xHost) loadKeymap() {
	h.minKey = h.setup.MinKeycode
	n := int(h.setup.MaxKeycode) - int(h.setup.MinKeycode) + 1
	if r, err := xproto.GetKeyboardMapping(h.conn, h.setup.MinKeycode, byte(n)).Reply(); err == nil {
		h.keymap, h.kpk = r.Keysyms, int(r.KeysymsPerKeycode)
	}
	h.numMask, h.l3Mask = 0, 0
	if r, err := xproto.GetModifierMapping(h.conn).Reply(); err == nil && r.KeycodesPerModifier > 0 {
		per := int(r.KeycodesPerModifier)
		for mod := 0; mod < 8; mod++ {
			for _, kc := range r.Keycodes[mod*per : (mod+1)*per] {
				for j := 0; j < h.kpk; j++ {
					switch h.sym(kc, j) {
					case 0xff7f: // Num_Lock
						h.numMask |= 1 << mod
					case 0xfe03, 0xff7e: // ISO_Level3_Shift (AltGr), Mode_switch
						if mod >= 3 {
							h.l3Mask |= 1 << mod
						}
					}
				}
			}
		}
	}
}

func (h *xHost) sym(kc xproto.Keycode, j int) xproto.Keysym {
	i := (int(kc)-int(h.minKey))*h.kpk + j
	if kc == 0 || i < 0 || j >= h.kpk || i >= len(h.keymap) {
		return 0
	}
	return h.keymap[i]
}

func (h *xHost) keysym(kc xproto.Keycode, state uint16) xproto.Keysym {
	base := 0
	if h.l3Mask != 0 && state&h.l3Mask != 0 && h.sym(kc, 4) != 0 {
		base = 4
	}
	s0, s1 := h.sym(kc, base), h.sym(kc, base+1)
	if s1 == 0 {
		s1 = s0
		if s0 >= 'a' && s0 <= 'z' {
			s1 = s0 - 32
		}
	}
	shift := state&xproto.ModMaskShift != 0
	if s1 >= 0xff80 && s1 <= 0xffbd && h.numMask != 0 && state&h.numMask != 0 { // pavé numérique
		if shift {
			return s0
		}
		return s1
	}
	if state&xproto.ModMaskLock != 0 && s0 != s1 && keysymRune(s1) != 0 && strings.ToUpper(string(keysymRune(s0))) == string(keysymRune(s1)) {
		shift = !shift
	}
	if shift {
		return s1
	}
	return s0
}

func keysymRune(ks xproto.Keysym) rune {
	switch {
	case ks >= 0x20 && ks <= 0x7e, ks >= 0xa0 && ks <= 0xff:
		return rune(ks)
	case ks >= 0x01000100 && ks <= 0x0110ffff:
		return rune(ks - 0x01000000)
	case ks >= 0xffb0 && ks <= 0xffb9:
		return '0' + rune(ks-0xffb0)
	}
	switch ks {
	case 0xffaa:
		return '*'
	case 0xffab:
		return '+'
	case 0xffac:
		return ','
	case 0xffad:
		return '-'
	case 0xffae:
		return '.'
	case 0xffaf:
		return '/'
	case 0xff80:
		return ' '
	case 0x20ac:
		return '€'
	case 0x13bc:
		return 'Œ'
	case 0x13bd:
		return 'œ'
	case 0x13be:
		return 'Ÿ'
	case 0xaa9:
		return '—'
	case 0xaaa:
		return '–'
	case 0xaae:
		return '…'
	case 0xad0:
		return '‘'
	case 0xad1:
		return '’'
	case 0xad2:
		return '“'
	case 0xad3:
		return '”'
	}
	return 0
}

// touches mortes (^ puis e → ê), comme sur un clavier français
var deadKeys = map[xproto.Keysym]struct {
	alone rune
	pairs string
}{
	0xfe50: {'`', "aàeèiìoòuùAÀEÈIÌOÒUÙ"},
	0xfe51: {'´', "aáeéiíoóuúyýcćAÁEÉIÍOÓUÚYÝCĆ"},
	0xfe52: {'^', "aâeêiîoôuûAÂEÊIÎOÔUÛ"},
	0xfe53: {'~', "aãoõnñAÃOÕNÑ"},
	0xfe57: {'¨', "aäeëiïoöuüyÿAÄEËIÏOÖUÜYŸ"},
}

func compose(dead xproto.Keysym, r rune) []rune {
	d := deadKeys[dead]
	if r == ' ' {
		return []rune{d.alone}
	}
	p := []rune(d.pairs)
	for i := 0; i+1 < len(p); i += 2 {
		if p[i] == r {
			return []rune{p[i+1]}
		}
	}
	return []rune{d.alone, r}
}

func (h *xHost) key(e xproto.KeyPressEvent) {
	h.lastTime = e.Time
	ks := h.keysym(e.Detail, e.State)
	ctrl := e.State&xproto.ModMaskControl != 0
	alt := e.State&xproto.ModMask1 != 0
	altGr := h.l3Mask != 0 && e.State&h.l3Mask != 0
	k := -1
	switch ks {
	case 0xff08:
		k = kBack
		if ctrl {
			k = kDeleteWord
		}
	case 0xff0d, 0xff8d:
		k = kEnter
	case 0xff1b:
		k = kEscape
	case 0xff55, 0xff9a:
		k = kPageUp
	case 0xff56, 0xff9b:
		k = kPageDown
	case 0xff57, 0xff9c:
		k = kEnd
	case 0xff50, 0xff95:
		k = kHome
	case 0xff52, 0xff97:
		k = kUp
	case 0xff54, 0xff99:
		k = kDown
	case 0xff51, 0xff96:
		if alt {
			k = kAltLeft
		}
	case 0x1008ff26: // touche « précédent » des claviers multimédias
		k = kAltLeft
	}
	if ctrl && !altGr {
		switch keysymRune(ks) | 0x20 {
		case 'f', 'k':
			k = kFind
		case 'v':
			k = kPaste
		}
	}
	if k >= 0 {
		app.Key(k)
		return
	}
	if (ctrl && !altGr) || alt {
		return
	}
	if _, ok := deadKeys[ks]; ok {
		h.dead = rune(ks)
		return
	}
	r := keysymRune(ks)
	if r == 0 {
		return
	}
	out := []rune{r}
	if h.dead != 0 {
		out = compose(xproto.Keysym(h.dead), r)
		h.dead = 0
	}
	for _, c := range out {
		app.Char(c)
	}
}

/* ---------- événements ---------- */

func (h *xHost) handle(ev xgb.Event) {
	switch e := ev.(type) {
	case xproto.ExposeEvent:
		h.full = true
		if e.Count == 0 {
			h.Invalidate()
		}
	case xproto.ConfigureNotifyEvent:
		if w, hh := int(e.Width), int(e.Height); w != h.w || hh != h.h {
			h.w, h.h = w, hh
			if !h.maximized() {
				h.normal = [2]int{w, hh}
			}
			h.Invalidate()
		}
	case xproto.MapNotifyEvent:
		h.mapped, h.full = true, true
		h.Invalidate()
	case xproto.UnmapNotifyEvent:
		h.mapped = false
	case xproto.MotionNotifyEvent:
		app.Move(int(e.EventX), int(e.EventY))
		if app.HotRect() != h.hot {
			h.Invalidate()
		}
		h.cursor()
	case xproto.LeaveNotifyEvent:
		app.Move(-1, -1)
		h.cursor()
		h.Invalidate()
	case xproto.ButtonPressEvent:
		h.lastTime = e.Time
		switch e.Detail {
		case 1:
			app.Click(int(e.EventX), int(e.EventY))
		case 4:
			app.Wheel(120)
		case 5:
			app.Wheel(-120)
		case 8: // bouton « précédent » de la souris
			app.Back()
		}
		h.Invalidate()
	case xproto.KeyPressEvent:
		h.key(e)
		h.Invalidate()
	case xproto.MappingNotifyEvent:
		h.loadKeymap()
	case xproto.ClientMessageEvent:
		if e.Type != h.atom("WM_PROTOCOLS") || e.Format != 32 {
			return
		}
		switch xproto.Atom(e.Data.Data32[0]) {
		case h.atom("WM_DELETE_WINDOW"):
			saveWindow()
			os.Exit(0)
		case h.atom("_NET_WM_PING"): // le bureau vérifie que l'appli répond
			e.Window = h.screen.Root
			xproto.SendEvent(h.conn, false, h.screen.Root, xproto.EventMaskSubstructureNotify|xproto.EventMaskSubstructureRedirect, string(e.Bytes()))
		}
	}
}

func (h *xHost) loop() {
	evc := make(chan xgb.Event, 512)
	lost := make(chan struct{})
	go func() {
		for {
			ev, err := h.conn.WaitForEvent()
			if ev == nil && err == nil {
				close(lost)
				return
			}
			if ev == nil {
				continue // erreur X sans conséquence
			}
			if sn, ok := ev.(xproto.SelectionNotifyEvent); ok {
				select {
				case h.sel <- sn:
				default:
				}
				continue
			}
			evc <- ev
		}
	}()
	clock := time.NewTicker(time.Second)
	upd := time.NewTicker(6 * time.Hour)
	news := time.NewTicker(10 * time.Minute)
	var anim, caret *time.Ticker
	var animC, caretC <-chan time.Time
	for {
		if h.animating && anim == nil {
			anim = time.NewTicker(time.Second / 60)
			animC = anim.C
		}
		select {
		case ev := <-evc:
			h.handle(ev)
		case f := <-h.queue:
			f()
		case <-h.wake:
		case <-clock.C:
			h.Invalidate()
		case <-upd.C:
			app.Refresh(dir)
		case <-news.C:
			app.RefreshNews(dir)
		case <-animC:
			if !app.Step() {
				h.animating = false
				anim.Stop()
				anim, animC = nil, nil
			}
			h.dirty.Store(true)
		case <-caretC:
			if !app.Blink() {
				caret.Stop()
				caret, caretC = nil, nil
			}
		case <-lost:
			saveWindow()
			os.Exit(0)
		}
	more:
		for i := 0; i < 256; i++ { // tout ce qui attend, avant de redessiner (les mouvements de souris s'empilent vite)
			select {
			case ev := <-evc:
				h.handle(ev)
			case f := <-h.queue:
				f()
			default:
				break more
			}
		}
		if h.dirty.Load() && h.mapped {
			h.dirty.Store(false)
			h.paint()
		}
		if app.searchFocus && caret == nil {
			caret = time.NewTicker(530 * time.Millisecond)
			caretC = caret.C
		}
	}
}

/* ---------- la fenêtre ---------- */

func (h *xHost) setProp(name, typ string, format byte, data []byte) {
	n := uint32(len(data))
	if format == 32 {
		n /= 4
	}
	xproto.ChangeProperty(h.conn, xproto.PropModeReplace, h.win, h.atom(name), h.atom(typ), format, n, data)
}

func u32s(v ...uint32) []byte {
	b := make([]byte, 4*len(v))
	for i, x := range v {
		binary.LittleEndian.PutUint32(b[4*i:], x) // xgb parle au serveur en petit-boutiste
	}
	return b
}

func (h *xHost) maximized() bool {
	r, err := xproto.GetProperty(h.conn, false, h.win, h.atom("_NET_WM_STATE"), xproto.AtomAtom, 0, 64).Reply()
	if err != nil || r.Format != 32 {
		return false
	}
	v, hz := false, false
	for i := 0; i+3 < len(r.Value); i += 4 {
		switch xproto.Atom(binary.LittleEndian.Uint32(r.Value[i:])) {
		case h.atom("_NET_WM_STATE_MAXIMIZED_VERT"):
			v = true
		case h.atom("_NET_WM_STATE_MAXIMIZED_HORZ"):
			hz = true
		}
	}
	return v && hz
}

// raise : un 2e lancement ramène la fenêtre au premier plan
func (h *xHost) raise() {
	xproto.MapWindow(h.conn, h.win)
	ev := xproto.ClientMessageEvent{Format: 32, Window: h.win, Type: h.atom("_NET_ACTIVE_WINDOW"),
		Data: xproto.ClientMessageDataUnionData32New([]uint32{2, uint32(h.lastTime), 0, 0, 0})}
	xproto.SendEvent(h.conn, false, h.screen.Root, xproto.EventMaskSubstructureNotify|xproto.EventMaskSubstructureRedirect, string(ev.Bytes()))
}

func rootString(h *xHost, prop string) string {
	r, err := xproto.GetProperty(h.conn, false, h.screen.Root, h.atom(prop), xproto.GetPropertyTypeAny, 0, 1<<16).Reply()
	if err != nil || r.Format != 8 {
		return ""
	}
	return string(r.Value)
}

// resource : une valeur des réglages X (Xft.dpi, Xcursor.theme…), posés par le bureau
func resource(db, name string) string {
	for _, l := range strings.Split(db, "\n") {
		if k, v, ok := strings.Cut(l, ":"); ok && strings.TrimSpace(k) == name {
			return strings.TrimSpace(v)
		}
	}
	return ""
}

func (h *xHost) create(dpi int) error {
	var err error
	if h.win, err = xproto.NewWindowId(h.conn); err != nil {
		return err
	}
	sw, sh := int(h.screen.WidthInPixels), int(h.screen.HeightInPixels)
	w, hh := min(app.s(1320), sw-40), min(app.s(880), sh-80)
	maxed := false
	if p := prefs.Win; p != nil {
		if p.W >= 400 && p.H >= 300 {
			w, hh = min(p.W, sw), min(p.H, sh)
		}
		maxed = p.Max
	}
	h.normal = [2]int{w, hh}
	mask := uint32(xproto.CwBackPixel | xproto.CwBitGravity | xproto.CwEventMask)
	events := uint32(xproto.EventMaskExposure | xproto.EventMaskStructureNotify | xproto.EventMaskButtonPress |
		xproto.EventMaskPointerMotion | xproto.EventMaskLeaveWindow | xproto.EventMaskKeyPress | xproto.EventMaskFocusChange)
	err = xproto.CreateWindowChecked(h.conn, h.depth, h.win, h.screen.Root, int16((sw-w)/2), int16((sh-hh)/2), uint16(w), uint16(hh), 0,
		xproto.WindowClassInputOutput, h.screen.RootVisual, mask, []uint32{h.pixel(th.Bg), xproto.GravityNorthWest, events}).Check()
	if err != nil {
		return err
	}
	h.setProp("WM_NAME", "STRING", 8, []byte("Wakey"))
	h.setProp("_NET_WM_NAME", "UTF8_STRING", 8, []byte("Wakey"))
	h.setProp("WM_ICON_NAME", "STRING", 8, []byte("Wakey"))
	h.setProp("WM_CLASS", "STRING", 8, []byte("wakey\x00Wakey\x00"))
	h.setProp("WM_PROTOCOLS", "ATOM", 32, u32s(uint32(h.atom("WM_DELETE_WINDOW")), uint32(h.atom("_NET_WM_PING"))))
	h.setProp("_NET_WM_PID", "CARDINAL", 32, u32s(uint32(os.Getpid())))
	if hn, err := os.Hostname(); err == nil {
		h.setProp("WM_CLIENT_MACHINE", "STRING", 8, []byte(hn))
	}
	h.setProp("_KDE_NET_WM_DESKTOP_FILE", "UTF8_STRING", 8, []byte("wakey"))
	h.setProp("_GTK_APPLICATION_ID", "UTF8_STRING", 8, []byte("wakey"))
	h.setProp("_GTK_THEME_VARIANT", "UTF8_STRING", 8, []byte("dark")) // barre de titre sombre (GNOME)
	// taille minimale (WM_NORMAL_HINTS : PMinSize)
	h.setProp("WM_NORMAL_HINTS", "WM_SIZE_HINTS", 32, u32s(1<<4, 0, 0, 0, 0, uint32(app.s(940)), uint32(app.s(620)), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0))
	if icon := windowIcon(); len(icon) > 0 {
		h.setProp("_NET_WM_ICON", "CARDINAL", 32, u32s(icon...))
	}
	if maxed {
		h.setProp("_NET_WM_STATE", "ATOM", 32, u32s(uint32(h.atom("_NET_WM_STATE_MAXIMIZED_VERT")), uint32(h.atom("_NET_WM_STATE_MAXIMIZED_HORZ"))))
	}
	if h.gc, err = xproto.NewGcontextId(h.conn); err != nil {
		return err
	}
	xproto.CreateGC(h.conn, h.gc, xproto.Drawable(h.win), xproto.GcGraphicsExposures, []uint32{0})
	h.hand = loadHandCursor(h, dpi)
	h.w, h.h = w, hh
	xproto.MapWindow(h.conn, h.win)
	return nil
}

func saveWindow() {
	if host == nil || host.conn == nil || prefs == nil {
		return
	}
	max := host.maximized()
	w, hh := host.normal[0], host.normal[1]
	prefs.Win = &WinPos{W: w, H: hh, Max: max}
	prefs.save()
}

/* ---------- une seule fenêtre ---------- */

func singleInstance(updated bool) (net.Listener, bool) {
	name := "@wakey-app-" + strconv.Itoa(os.Getuid()) // socket abstraite : disparaît avec l'appli
	for i := 0; ; i++ {
		l, err := net.Listen("unix", name)
		if err == nil {
			return l, true
		}
		if updated && i < 40 { // l'ancienne version est en train de se fermer
			time.Sleep(250 * time.Millisecond)
			continue
		}
		if c, err := net.DialTimeout("unix", name, time.Second); err == nil {
			c.Write([]byte("montre\n"))
			c.Close()
			return nil, false
		}
		return nil, true
	}
}

func (h *xHost) serve() {
	for {
		c, err := h.listener.Accept()
		if err != nil {
			return
		}
		go func(c net.Conn) {
			defer c.Close()
			c.SetDeadline(time.Now().Add(2 * time.Second))
			if l, _ := bufio.NewReader(c).ReadString('\n'); strings.TrimSpace(l) == "montre" {
				h.Post(h.raise)
			}
		}(c)
	}
}

func exists(p string) bool { _, err := os.Stat(p); return err == nil }

// relaunch : remplace l'appli par sa nouvelle version (appelé par applyUpdate)
func relaunch(exe string) error {
	host.Post(func() {
		saveWindow()
		if host.listener != nil {
			host.listener.Close()
		}
		host.freeShm()
		err := syscall.Exec(exe, []string{exe, "--mis-a-jour"}, os.Environ())
		cmd := exec.Command(exe, "--mis-a-jour")
		if cmd.Start() == nil || err == nil {
			os.Exit(0)
		}
	})
	return nil
}

func main() {
	updated := len(os.Args) > 1 && os.Args[1] == "--mis-a-jour"
	if len(os.Args) > 1 && (os.Args[1] == "--version" || os.Args[1] == "-v") {
		fmt.Println("Wakey", version)
		return
	}
	xgb.Logger = log.New(io.Discard, "", 0) // pas de messages techniques dans le terminal
	conn, err := xgb.NewConn()
	if err != nil {
		fmt.Fprintln(os.Stderr, "Wakey : impossible d'ouvrir une fenêtre (pas d'écran X11 ni de XWayland ?) :", err)
		fmt.Fprintln(os.Stderr, "Le même contenu est sur", siteURL)
		os.Exit(1)
	}
	listener, first := singleInstance(updated)
	if !first {
		return
	}
	loadFonts()
	dir = dataDir()
	prefs = loadPrefs(dir)
	data := loadContent(dir)

	host = &xHost{conn: conn, atoms: map[string]xproto.Atom{}, queue: make(chan func(), 256), wake: make(chan struct{}, 1),
		sel: make(chan xproto.SelectionNotifyEvent, 1), canvas: newSoft(), listener: listener}
	host.setup = xproto.Setup(conn)
	host.screen = host.setup.DefaultScreen(conn)
	if err := host.initPixels(); err != nil {
		fmt.Fprintln(os.Stderr, "Wakey :", err)
		os.Exit(1)
	}
	db := rootString(host, "RESOURCE_MANAGER")
	dpi := 96
	if v, err := strconv.ParseFloat(resource(db, "Xft.dpi"), 64); err == nil && v >= 48 && v <= 480 {
		dpi = int(v + 0.5)
	}
	if v, err := strconv.Atoi(os.Getenv("WAKEY_DPI")); err == nil && v >= 48 && v <= 480 {
		dpi = v
	}
	app = NewApp(host, dpi, data, prefs)
	app.contentStatus(false)
	host.loadKeymap()
	if err := host.create(dpi); err != nil {
		fmt.Fprintln(os.Stderr, "Wakey : impossible d'ouvrir la fenêtre :", err)
		os.Exit(1)
	}
	if listener != nil {
		go host.serve()
	}
	app.news = loadNews(dir)
	app.RefreshNews(dir)
	go func() { // Wakey dans le menu des applications du bureau
		if ensureDesktopEntry() {
			host.Post(func() {
				app.Toast("Wakey est dans le menu des applications : cherche « Wakey »", false)
			})
		}
	}()
	if updated {
		app.Toast("Wakey est à jour (version "+versionLabel()+")", false)
	}
	app.Refresh(dir)
	host.loop()
}
