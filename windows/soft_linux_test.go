//go:build linux

package main

// Le canevas de l'appli Linux : quelques pages dessinées pour de vrai (PNG si APERCU_LINUX=dossier), et le temps de dessin.
//   APERCU_LINUX=/tmp/apercu-linux go test -run TestSoft

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestSoft(t *testing.T) {
	c := loadTestContent(t)
	loadFonts()
	if fonts.regular == nil || fonts.display == nil || fonts.symbols == nil || fonts.emoji == nil || fonts.mono == nil {
		t.Fatal("polices embarquées illisibles")
	}
	out := os.Getenv("APERCU_LINUX")
	if out != "" {
		os.MkdirAll(out, 0o755)
	}
	nav := func(rs ...route) func(a *App) {
		return func(a *App) {
			for _, r := range rs {
				a.Go(r)
			}
		}
	}
	shots := []struct {
		name   string
		dpi    int
		setup  func(a *App)
		scroll int
	}{
		{"accueil", 96, func(a *App) {}, 0},
		{"cours", 96, nav(route{page: "cours"}), 0},
		{"fiche", 96, nav(route{page: "cours"}, route{page: "subject", a: "reseau"}, route{page: "topic", a: "reseau", b: "osi"}), 0},
		{"maths", 120, nav(route{page: "cours"}, route{page: "subject", a: "maths"}, route{page: "topic", a: "maths", b: "complexes-exponentielle"}), 0},
		{"trame", 96, nav(route{page: "cours"}, route{page: "subject", a: "reseau"}, route{page: "topic", a: "reseau", b: "trame-ethernet"}), 0},
		{"guide", 96, nav(route{page: "guides"}, route{page: "guide", a: "fortnite"}), 0},
		{"politique", 96, nav(route{page: "politique"}), 0},
		{"qcm", 96, nav(route{page: "qcm"}), 0},
		{"recherche", 96, func(a *App) { a.search = "dérivée ∫ π"; a.searchFocus = true; a.caretOn = true }, 0},
	}
	cv := newSoft()
	for _, sh := range shots {
		a := NewApp(&fakeHost{}, sh.dpi, c, loadPrefs(""))
		a.contentStatus(false)
		sh.setup(a)
		w, h := a.s(1320), a.s(880)
		img := image.NewRGBA(image.Rect(0, 0, w, h))
		cv.begin(img)
		a.Render(cv, w, h)
		if sh.scroll > 0 {
			a.top().scroll = float64(a.s(sh.scroll))
			a.target = a.top().scroll
		}
		bg := image.NewRGBA(img.Rect)
		cv.begin(bg)
		a.RenderBackground(cv, w, h)
		a.SkipBackground = true
		t0 := time.Now()
		for i := 0; i < 5; i++ {
			copy(img.Pix, bg.Pix)
			cv.begin(img)
			a.Render(cv, w, h)
		}
		t.Logf("%s : %v par image (%dx%d)", sh.name, time.Since(t0)/5, w, h)
		if out != "" {
			f, _ := os.Create(filepath.Join(out, sh.name+".png"))
			png.Encode(f, img)
			f.Close()
		}
	}
}

func TestDesktopExec(t *testing.T) {
	if got := desktopExec(`/home/a b/Wakey "x"/$y%`); got != `"/home/a b/Wakey \\"x\\"/\\$y%%"` {
		t.Fatalf("Exec : %s", got)
	}
	if r := keysymRune(0x01000153); r != 'œ' || keysymRune(0xe9) != 'é' || string(compose(0xfe52, 'e')) != "ê" || string(compose(0xfe57, 'z')) != "¨z" {
		t.Fatal("clavier")
	}
}

func TestUpdateArchive(t *testing.T) {
	var b bytes.Buffer
	zw := gzip.NewWriter(&b)
	tw := tar.NewWriter(zw)
	for _, f := range []struct{ name, body string }{{"wakey/LISEZMOI.txt", "x"}, {"wakey/wakey", "\x7fELF-programme"}} {
		tw.WriteHeader(&tar.Header{Name: f.name, Mode: 0o755, Size: int64(len(f.body)), Typeflag: tar.TypeReg})
		tw.Write([]byte(f.body))
	}
	tw.Close()
	zw.Close()
	bin, err := fromTarGz(b.Bytes(), "wakey")
	if err != nil || string(bin) != "\x7fELF-programme" {
		t.Fatalf("archive : %q %v", bin, err)
	}
	if sumFor([]byte("abc  Wakey.exe\nDEF  Wakey-linux-amd64.tar.gz\n"), "Wakey-linux-amd64.tar.gz") != "def" {
		t.Fatal("SHA256SUMS")
	}
}
