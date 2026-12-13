//go:build windows

// Rendu GDI+ (gdiplus.dll, livrée avec Windows) : formes lissées, dégradés, texte ClearType, le logo.
package main

import (
	"embed"
	"math"
	"syscall"
	"unsafe"
)

//go:embed logo.png
var logoPNG []byte // copié depuis site/logo.png par build.sh

var (
	gdiplus = syscall.NewLazyDLL("gdiplus.dll")
	shlwapi = syscall.NewLazyDLL("shlwapi.dll")

	gpStartup              = gdiplus.NewProc("GdiplusStartup")
	gpCreateFromHDC        = gdiplus.NewProc("GdipCreateFromHDC")
	gpDeleteGraphics       = gdiplus.NewProc("GdipDeleteGraphics")
	gpSetSmoothingMode     = gdiplus.NewProc("GdipSetSmoothingMode")
	gpSetPixelOffsetMode   = gdiplus.NewProc("GdipSetPixelOffsetMode")
	gpSetTextRenderingHint = gdiplus.NewProc("GdipSetTextRenderingHint")
	gpSetInterpolationMode = gdiplus.NewProc("GdipSetInterpolationMode")
	gpCreateSolidFill      = gdiplus.NewProc("GdipCreateSolidFill")
	gpCreateLineBrushI     = gdiplus.NewProc("GdipCreateLineBrushI")
	gpDeleteBrush          = gdiplus.NewProc("GdipDeleteBrush")
	gpCreatePen1           = gdiplus.NewProc("GdipCreatePen1")
	gpDeletePen            = gdiplus.NewProc("GdipDeletePen")
	gpCreatePath           = gdiplus.NewProc("GdipCreatePath")
	gpDeletePath           = gdiplus.NewProc("GdipDeletePath")
	gpAddPathArc           = gdiplus.NewProc("GdipAddPathArc")
	gpClosePathFigure      = gdiplus.NewProc("GdipClosePathFigure")
	gpFillPath             = gdiplus.NewProc("GdipFillPath")
	gpDrawPath             = gdiplus.NewProc("GdipDrawPath")
	gpFillRectangleI       = gdiplus.NewProc("GdipFillRectangleI")
	gpFillEllipseI         = gdiplus.NewProc("GdipFillEllipseI")
	gpCreateFontFamily     = gdiplus.NewProc("GdipCreateFontFamilyFromName")
	gpCreateFont           = gdiplus.NewProc("GdipCreateFont")
	gpGenericTypographic   = gdiplus.NewProc("GdipStringFormatGetGenericTypographic")
	gpCloneStringFormat    = gdiplus.NewProc("GdipCloneStringFormat")
	gpSetFormatAlign       = gdiplus.NewProc("GdipSetStringFormatAlign")
	gpSetFormatLineAlign   = gdiplus.NewProc("GdipSetStringFormatLineAlign")
	gpSetFormatTrimming    = gdiplus.NewProc("GdipSetStringFormatTrimming")
	gpSetFormatFlags       = gdiplus.NewProc("GdipSetStringFormatFlags")
	gpDrawString           = gdiplus.NewProc("GdipDrawString")
	gpMeasureString        = gdiplus.NewProc("GdipMeasureString")
	gpSetClipRectI         = gdiplus.NewProc("GdipSetClipRectI")
	gpResetClip            = gdiplus.NewProc("GdipResetClip")
	gpCreateBitmapStream   = gdiplus.NewProc("GdipCreateBitmapFromStream")
	gpDrawImageRectI       = gdiplus.NewProc("GdipDrawImageRectI")
	gpDrawLinesI           = gdiplus.NewProc("GdipDrawLinesI")
	gpFillPolygonI         = gdiplus.NewProc("GdipFillPolygonI")
	pSHCreateMemStream     = shlwapi.NewProc("SHCreateMemStream")

	gpNewPrivateFontCollection = gdiplus.NewProc("GdipNewPrivateFontCollection")
	gpPrivateAddMemoryFont     = gdiplus.NewProc("GdipPrivateAddMemoryFont")
)

// Les polices du site, embarquées (licence OFL, voir fonts/) : Anton, Fira Sans, Bitter (cours), Gelasio (politique).
//
//go:embed fonts/*.ttf
var fontFiles embed.FS
var fontData [][]byte // gardées en mémoire tant que l'appli tourne (GDI+ les lit sur place)

type rectF struct{ X, Y, W, H float32 }

func f32(v float64) uintptr { return uintptr(math.Float32bits(float32(v))) }

type gdip struct {
	g        uintptr
	priv     uintptr // collection des polices embarquées
	fonts    map[Font]uintptr
	formats  [3]uintptr
	families map[string]uintptr
	logo     uintptr
}

var gp *gdip

func gdipInit() bool {
	in := struct {
		Version                      uint32
		Callback                     uintptr
		NoBackgroundThread, NoCodecs int32
	}{Version: 1}
	var token uintptr
	if r, _, _ := gpStartup.Call(uintptr(unsafe.Pointer(&token)), uintptr(unsafe.Pointer(&in)), 0); r != 0 {
		return false
	}
	gp = &gdip{fonts: map[Font]uintptr{}, families: map[string]uintptr{}}
	var typo uintptr
	gpGenericTypographic.Call(uintptr(unsafe.Pointer(&typo)))
	for al := 0; al < 3; al++ {
		var f uintptr
		gpCloneStringFormat.Call(typo, uintptr(unsafe.Pointer(&f)))
		gpSetFormatAlign.Call(f, uintptr(al))
		gpSetFormatLineAlign.Call(f, 1)
		gpSetFormatTrimming.Call(f, 3)                // « … »
		gpSetFormatFlags.Call(f, 0x1000|0x800|0x2000) // une ligne, espaces comptés, pas de coupe partielle
		gp.formats[al] = f
	}
	gp.logo = bitmapFrom(logoPNG)
	if r, _, _ := gpNewPrivateFontCollection.Call(uintptr(unsafe.Pointer(&gp.priv))); r == 0 {
		names, _ := fontFiles.ReadDir("fonts")
		for _, n := range names {
			b, err := fontFiles.ReadFile("fonts/" + n.Name())
			if err != nil || len(b) == 0 {
				continue
			}
			fontData = append(fontData, b)
			gpPrivateAddMemoryFont.Call(gp.priv, uintptr(unsafe.Pointer(&b[0])), uintptr(len(b)))
		}
	} else {
		gp.priv = 0
	}
	return true
}

func bitmapFrom(data []byte) uintptr {
	if len(data) == 0 {
		return 0
	}
	var bmp uintptr
	if s, _, _ := pSHCreateMemStream.Call(uintptr(unsafe.Pointer(&data[0])), uintptr(len(data))); s != 0 {
		if r, _, _ := gpCreateBitmapStream.Call(s, uintptr(unsafe.Pointer(&bmp))); r != 0 {
			bmp = 0
		}
		release := *(*uintptr)(unsafe.Pointer(*(*uintptr)(unsafe.Pointer(s)) + 2*unsafe.Sizeof(uintptr(0))))
		syscall.SyscallN(release, s)
	}
	return bmp
}

type pointI struct{ X, Y int32 }

func points(p []int) []pointI {
	out := make([]pointI, 0, len(p)/2)
	for i := 0; i+1 < len(p); i += 2 {
		out = append(out, pointI{int32(p[i]), int32(p[i+1])})
	}
	return out
}

func (c *gdip) begin(hdc uintptr) {
	gpCreateFromHDC.Call(hdc, uintptr(unsafe.Pointer(&c.g)))
	gpSetSmoothingMode.Call(c.g, 4)     // anticrénelage
	gpSetPixelOffsetMode.Call(c.g, 4)   // bords nets
	gpSetTextRenderingHint.Call(c.g, 5) // ClearType
	gpSetInterpolationMode.Call(c.g, 7) // images lissées
}
func (c *gdip) end() { gpDeleteGraphics.Call(c.g); c.g = 0 }

func (c *gdip) family(names ...string) uintptr {
	for _, n := range names {
		if f, ok := c.families[n]; ok {
			if f != 0 {
				return f
			}
			continue
		}
		var f uintptr
		if c.priv != 0 { // les polices embarquées d'abord
			if r, _, _ := gpCreateFontFamily.Call(uintptr(unsafe.Pointer(u16(n))), c.priv, uintptr(unsafe.Pointer(&f))); r != 0 {
				f = 0
			}
		}
		if f == 0 {
			if r, _, _ := gpCreateFontFamily.Call(uintptr(unsafe.Pointer(u16(n))), 0, uintptr(unsafe.Pointer(&f))); r != 0 {
				f = 0
			}
		}
		c.families[n] = f
		if f != 0 {
			return f
		}
	}
	return 0
}

func (c *gdip) font(f Font) uintptr {
	if h, ok := c.fonts[f]; ok {
		return h
	}
	var fam uintptr
	style := 0
	switch {
	case f.Icon:
		fam = c.family("Segoe Fluent Icons", "Segoe MDL2 Assets")
	case f.Mono:
		fam = c.family("Cascadia Mono", "Consolas")
	case f.Display:
		// les titres : Anton (le site), ou Bitter / Gelasio dans les univers des cours et de la politique ; Bahnschrift en secours
		fam = c.family(f.Face, "Anton", "Bahnschrift SemiBold", "Bahnschrift")
		if fam == 0 {
			fam, style = c.family("Segoe UI Semibold", "Segoe UI"), 0
		}
	case f.Bold:
		fam = c.family("Fira Sans SemiBold", "Segoe UI Semibold", "Segoe UI")
		if fam == c.family("Segoe UI") {
			style = 1
		}
	default:
		fam = c.family("Fira Sans", "Segoe UI Variable Text", "Segoe UI")
	}
	if f.Italic {
		style |= 2
	}
	var h uintptr
	gpCreateFont.Call(fam, f32(f.Size), uintptr(style), 2, uintptr(unsafe.Pointer(&h))) // 2 = pixels
	c.fonts[f] = h
	return h
}

func argb(c Color) uintptr { return uintptr(uint32(c)) }

func (c *gdip) path(r Rect, rad int, inset float64) uintptr {
	var p uintptr
	gpCreatePath.Call(0, uintptr(unsafe.Pointer(&p)))
	x, y := float64(r.X)+inset, float64(r.Y)+inset
	w, h := float64(r.W)-2*inset, float64(r.H)-2*inset
	d := math.Min(float64(2*rad), math.Min(w, h))
	gpAddPathArc.Call(p, f32(x), f32(y), f32(d), f32(d), f32(180), f32(90))
	gpAddPathArc.Call(p, f32(x+w-d), f32(y), f32(d), f32(d), f32(270), f32(90))
	gpAddPathArc.Call(p, f32(x+w-d), f32(y+h-d), f32(d), f32(d), f32(0), f32(90))
	gpAddPathArc.Call(p, f32(x), f32(y+h-d), f32(d), f32(d), f32(90), f32(90))
	gpClosePathFigure.Call(p)
	return p
}

func (c *gdip) Fill(r Rect, rad int, col Color) {
	if r.W <= 0 || r.H <= 0 || col>>24 == 0 {
		return
	}
	var b uintptr
	gpCreateSolidFill.Call(argb(col), uintptr(unsafe.Pointer(&b)))
	if rad <= 0 {
		gpFillRectangleI.Call(c.g, b, uintptr(r.X), uintptr(r.Y), uintptr(r.W), uintptr(r.H))
	} else {
		p := c.path(r, rad, 0)
		gpFillPath.Call(c.g, b, p)
		gpDeletePath.Call(p)
	}
	gpDeleteBrush.Call(b)
}

func (c *gdip) Stroke(r Rect, rad int, col Color, width float64) {
	if r.W <= 1 || r.H <= 1 || col>>24 == 0 {
		return
	}
	var pen uintptr
	gpCreatePen1.Call(argb(col), f32(width), 2, uintptr(unsafe.Pointer(&pen)))
	p := c.path(r, rad, width/2)
	gpDrawPath.Call(c.g, pen, p)
	gpDeletePath.Call(p)
	gpDeletePen.Call(pen)
}

func (c *gdip) Circle(cx, cy, rad int, col Color) {
	var b uintptr
	gpCreateSolidFill.Call(argb(col), uintptr(unsafe.Pointer(&b)))
	gpFillEllipseI.Call(c.g, b, uintptr(cx-rad), uintptr(cy-rad), uintptr(2*rad), uintptr(2*rad))
	gpDeleteBrush.Call(b)
}

func (c *gdip) Lines(p []int, col Color, width float64) {
	pts := points(p)
	if len(pts) < 2 {
		return
	}
	var pen uintptr
	gpCreatePen1.Call(argb(col), f32(width), 2, uintptr(unsafe.Pointer(&pen)))
	gpDrawLinesI.Call(c.g, pen, uintptr(unsafe.Pointer(&pts[0])), uintptr(len(pts)))
	gpDeletePen.Call(pen)
}

func (c *gdip) Poly(p []int, col Color) {
	pts := points(p)
	if len(pts) < 3 {
		return
	}
	var b uintptr
	gpCreateSolidFill.Call(argb(col), uintptr(unsafe.Pointer(&b)))
	gpFillPolygonI.Call(c.g, b, uintptr(unsafe.Pointer(&pts[0])), uintptr(len(pts)), 0)
	gpDeleteBrush.Call(b)
}

func (c *gdip) GradPoly(p []int, c1, c2 Color) {
	pts := points(p)
	if len(pts) < 3 {
		return
	}
	x0, x1, y0 := pts[0].X, pts[0].X, pts[0].Y
	for _, q := range pts {
		x0, x1 = min(x0, q.X), max(x1, q.X)
	}
	a, b := pointI{x0 - 1, y0}, pointI{x1 + 1, y0}
	var br uintptr
	gpCreateLineBrushI.Call(uintptr(unsafe.Pointer(&a)), uintptr(unsafe.Pointer(&b)), argb(c1), argb(c2), 0, uintptr(unsafe.Pointer(&br)))
	gpFillPolygonI.Call(c.g, br, uintptr(unsafe.Pointer(&pts[0])), uintptr(len(pts)), 0)
	gpDeleteBrush.Call(br)
}

func (c *gdip) Text(r Rect, s string, f Font, col Color, align int) {
	if s == "" || r.W <= 0 {
		return
	}
	var b uintptr
	gpCreateSolidFill.Call(argb(col), uintptr(unsafe.Pointer(&b)))
	rf := rectF{float32(r.X), float32(r.Y), float32(r.W), float32(r.H)}
	w, _ := syscall.UTF16FromString(s)
	gpDrawString.Call(c.g, uintptr(unsafe.Pointer(&w[0])), uintptr(len(w)-1), c.font(f), uintptr(unsafe.Pointer(&rf)), c.formats[align], b)
	gpDeleteBrush.Call(b)
}

func (c *gdip) Measure(s string, f Font) int {
	if s == "" || c.g == 0 {
		return 0
	}
	w, _ := syscall.UTF16FromString(s)
	layout := rectF{0, 0, 100000, 1000}
	var box rectF
	gpMeasureString.Call(c.g, uintptr(unsafe.Pointer(&w[0])), uintptr(len(w)-1), c.font(f), uintptr(unsafe.Pointer(&layout)), c.formats[0], uintptr(unsafe.Pointer(&box)), 0, 0)
	return int(math.Ceil(float64(box.W)))
}

func (c *gdip) Logo(r Rect) {
	if c.logo != 0 {
		gpDrawImageRectI.Call(c.g, c.logo, uintptr(r.X), uintptr(r.Y), uintptr(r.W), uintptr(r.H))
	}
}

func (c *gdip) Clip(r Rect) {
	gpSetClipRectI.Call(c.g, uintptr(r.X), uintptr(r.Y), uintptr(r.W), uintptr(r.H), 0)
}
func (c *gdip) Unclip() { gpResetClip.Call(c.g) }
