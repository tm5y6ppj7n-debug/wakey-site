//go:build linux

package main

// Le bureau Linux : icône de la fenêtre, curseur « main » du thème, entrée dans le menu des applications.

import (
	"bytes"
	"encoding/binary"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	xdraw "golang.org/x/image/draw"

	"github.com/jezek/xgb/render"
	"github.com/jezek/xgb/xproto"
)

func logoAt(size int) *image.RGBA {
	src, err := png.Decode(bytes.NewReader(logoPNG))
	if err != nil {
		return nil
	}
	img := image.NewRGBA(image.Rect(0, 0, size, size))
	xdraw.CatmullRom.Scale(img, img.Bounds(), src, src.Bounds(), xdraw.Src, nil)
	return img
}

// windowIcon : _NET_WM_ICON (largeur, hauteur, puis les points en ARGB), en plusieurs tailles
func windowIcon() []uint32 {
	var out []uint32
	for _, s := range []int{16, 32, 48, 64, 128} {
		img := logoAt(s)
		if img == nil {
			return nil
		}
		out = append(out, uint32(s), uint32(s))
		for i := 0; i+3 < len(img.Pix); i += 4 {
			r, g, b, a := uint32(img.Pix[i]), uint32(img.Pix[i+1]), uint32(img.Pix[i+2]), uint32(img.Pix[i+3])
			if a > 0 && a < 255 { // image.RGBA est prémultipliée, l'icône ne l'est pas
				r, g, b = r*255/a, g*255/a, b*255/a
			}
			out = append(out, a<<24|r<<16|g<<8|b)
		}
	}
	return out
}

/* ---------- curseur « main » (thème Xcursor du bureau, sinon celui de X) ---------- */

func iconDirs() []string {
	if p := os.Getenv("XCURSOR_PATH"); p != "" {
		return strings.Split(p, ":")
	}
	home, _ := os.UserHomeDir()
	data := os.Getenv("XDG_DATA_HOME")
	if data == "" {
		data = filepath.Join(home, ".local/share")
	}
	dirs := []string{filepath.Join(data, "icons"), filepath.Join(home, ".icons")}
	xdd := os.Getenv("XDG_DATA_DIRS")
	if xdd == "" {
		xdd = "/usr/local/share:/usr/share"
	}
	for _, d := range strings.Split(xdd, ":") {
		dirs = append(dirs, filepath.Join(d, "icons"))
	}
	return append(dirs, "/usr/share/pixmaps")
}

func findCursor(theme string, names []string, depth int) []byte {
	if depth > 5 || theme == "" {
		return nil
	}
	dirs := iconDirs()
	for _, d := range dirs {
		for _, n := range names {
			if b, err := os.ReadFile(filepath.Join(d, theme, "cursors", n)); err == nil && len(b) > 16 {
				return b
			}
		}
	}
	for _, d := range dirs {
		b, err := os.ReadFile(filepath.Join(d, theme, "index.theme"))
		if err != nil {
			continue
		}
		for _, l := range strings.Split(string(b), "\n") {
			if k, v, ok := strings.Cut(l, "="); ok && strings.TrimSpace(k) == "Inherits" {
				for _, t := range strings.Split(v, ",") {
					if c := findCursor(strings.TrimSpace(t), names, depth+1); c != nil {
						return c
					}
				}
			}
		}
	}
	return nil
}

// xcursor : l'image du fichier Xcursor la plus proche de la taille voulue
func xcursor(b []byte, want int) (w, h, xh, yh int, argb []byte) {
	le := binary.LittleEndian
	if len(b) < 16 || string(b[:4]) != "Xcur" {
		return
	}
	n := int(le.Uint32(b[12:]))
	best, bestPos := -1, 0
	for i := 0; i < n && 16+12*i+12 <= len(b); i++ {
		e := b[16+12*i:]
		if le.Uint32(e) != 0xfffd0002 {
			continue
		}
		size, pos := int(le.Uint32(e[4:])), int(le.Uint32(e[8:]))
		if best < 0 || abs(size-want) < abs(best-want) {
			best, bestPos = size, pos
		}
	}
	if best < 0 || bestPos+36 > len(b) {
		return
	}
	c := b[bestPos:]
	w, h = int(le.Uint32(c[16:])), int(le.Uint32(c[20:]))
	xh, yh = int(le.Uint32(c[24:])), int(le.Uint32(c[28:]))
	if w <= 0 || h <= 0 || w > 256 || h > 256 || 36+w*h*4 > len(c) {
		return 0, 0, 0, 0, nil
	}
	return w, h, xh, yh, c[36 : 36+w*h*4] // ARGB prémultiplié, petit-boutiste : B, G, R, A
}

func abs(v int) int {
	if v < 0 {
		return -v
	}
	return v
}

func loadHandCursor(h *xHost, dpi int) xproto.Cursor {
	db := rootString(h, "RESOURCE_MANAGER")
	theme := firstNonEmpty(os.Getenv("XCURSOR_THEME"), resource(db, "Xcursor.theme"), "default")
	size, _ := strconv.Atoi(firstNonEmpty(os.Getenv("XCURSOR_SIZE"), resource(db, "Xcursor.size")))
	if size <= 0 {
		size = 24 * dpi / 96
	}
	names := []string{"pointer", "hand2", "pointing_hand", "hand1", "hand"}
	data := findCursor(theme, names, 0)
	if data == nil {
		data = findCursor("default", names, 0)
	}
	if data == nil {
		data = findCursor("Adwaita", names, 0)
	}
	if data != nil {
		if c := themedCursor(h, data, size); c != 0 {
			return c
		}
	}
	// le curseur « main » de X (police cursor, caractère 60 : hand2)
	f, err := xproto.NewFontId(h.conn)
	if err != nil {
		return 0
	}
	if xproto.OpenFontChecked(h.conn, f, 6, "cursor").Check() != nil {
		return 0
	}
	c, err := xproto.NewCursorId(h.conn)
	if err != nil {
		return 0
	}
	xproto.CreateGlyphCursor(h.conn, c, f, f, 60, 61, 0, 0, 0, 0xffff, 0xffff, 0xffff)
	xproto.CloseFont(h.conn, f)
	return c
}

func themedCursor(h *xHost, data []byte, size int) xproto.Cursor {
	w, hh, xh, yh, argb := xcursor(data, size)
	if argb == nil || render.Init(h.conn) != nil {
		return 0
	}
	fm, err := render.QueryPictFormats(h.conn).Reply()
	if err != nil {
		return 0
	}
	var format render.Pictformat
	for _, f := range fm.Formats {
		d := f.Direct
		if f.Depth == 32 && f.Type == render.PictTypeDirect && d.AlphaMask == 0xff && d.AlphaShift == 24 && d.RedShift == 16 && d.GreenShift == 8 && d.BlueShift == 0 {
			format = f.Id
		}
	}
	if format == 0 {
		return 0
	}
	pix, err1 := xproto.NewPixmapId(h.conn)
	gc, err2 := xproto.NewGcontextId(h.conn)
	pic, err3 := render.NewPictureId(h.conn)
	cur, err4 := xproto.NewCursorId(h.conn)
	if err1 != nil || err2 != nil || err3 != nil || err4 != nil {
		return 0
	}
	if xproto.CreatePixmapChecked(h.conn, 32, pix, xproto.Drawable(h.screen.Root), uint16(w), uint16(hh)).Check() != nil {
		return 0
	}
	defer xproto.FreePixmap(h.conn, pix)
	xproto.CreateGC(h.conn, gc, xproto.Drawable(pix), 0, nil)
	defer xproto.FreeGC(h.conn, gc)
	xproto.PutImage(h.conn, xproto.ImageFormatZPixmap, xproto.Drawable(pix), gc, uint16(w), uint16(hh), 0, 0, 0, 32, argb)
	render.CreatePicture(h.conn, pic, xproto.Drawable(pix), format, 0, nil)
	defer render.FreePicture(h.conn, pic)
	if render.CreateCursorChecked(h.conn, cur, pic, uint16(xh), uint16(yh)).Check() != nil {
		return 0
	}
	return cur
}

/* ---------- menu des applications ---------- */

// desktopExec : le chemin de l'appli, échappé pour la ligne Exec= d'un fichier .desktop
func desktopExec(p string) string {
	r := strings.NewReplacer(`\`, `\\\\`, `"`, `\\"`, "`", "\\\\`", "$", `\\$`, "%", "%%")
	return `"` + r.Replace(p) + `"`
}

// ensureDesktopEntry : vrai si l'entrée du menu vient d'être créée (première fois, ou appli déplacée).
// Installée par le paquet .deb, l'appli a déjà la sienne (/usr/share/applications).
func ensureDesktopEntry() bool {
	exe, err := os.Executable()
	if err != nil {
		return false
	}
	if e, err := filepath.EvalSymlinks(exe); err == nil {
		exe = e
	}
	if strings.HasPrefix(exe, "/usr/") || strings.HasPrefix(exe, "/tmp/") || os.Getenv("WAKEY_SANS_MENU") != "" {
		return false
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return false
	}
	data := os.Getenv("XDG_DATA_HOME")
	if data == "" {
		data = filepath.Join(home, ".local/share")
	}
	icon := filepath.Join(data, "icons/hicolor/256x256/apps/wakey.png")
	if !exists(icon) {
		if img := logoAt(256); img != nil {
			var b bytes.Buffer
			if png.Encode(&b, img) == nil && os.MkdirAll(filepath.Dir(icon), 0o755) == nil {
				if writeAtomic(icon, b.Bytes()) == nil {
					os.Chmod(icon, 0o644)
				}
			}
		}
	}
	entry := "[Desktop Entry]\nType=Application\nName=Wakey\nGenericName=Cours, guides et QCM\n" +
		"Comment=Les cours, les guides de jeux, les QCM et la politique de wakey-bot.fr, lisibles hors ligne\n" +
		"Exec=" + desktopExec(exe) + "\nIcon=wakey\nTerminal=false\nCategories=Education;Game;\n" +
		"Keywords=cours;guides;qcm;jeux;politique;wakey;\nStartupWMClass=Wakey\n"
	path := filepath.Join(data, "applications/wakey.desktop")
	if old, err := os.ReadFile(path); err == nil && string(old) == entry {
		return false
	}
	if os.MkdirAll(filepath.Dir(path), 0o755) != nil {
		return false
	}
	if writeAtomic(path, []byte(entry)) != nil {
		return false
	}
	os.Chmod(path, 0o644)
	return true
}
