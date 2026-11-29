// mkicon : fabrique rsrc_windows_amd64.syso (l'icône du .exe) à partir du logo du site, sans outil externe.
// Écrit un objet COFF avec une section .rsrc : RT_ICON (PNG 256/64/48/32/16), RT_GROUP_ICON et le manifeste, que l'éditeur de
// liens de Go ajoute tout seul au .exe Windows.  Usage : go run ./mkicon ../public/icons/icon-512.png
package main

import (
	"bytes"
	"encoding/binary"
	"image"
	"image/color"
	"image/png"
	"log"
	"os"
)

// réduction par moyenne de zone (propre pour les petites tailles)
func resize(src image.Image, n int) *image.NRGBA {
	b := src.Bounds()
	dst := image.NewNRGBA(image.Rect(0, 0, n, n))
	sw, sh := float64(b.Dx()), float64(b.Dy())
	for y := 0; y < n; y++ {
		for x := 0; x < n; x++ {
			x0, x1 := int(float64(x)*sw/float64(n)), int(float64(x+1)*sw/float64(n))
			y0, y1 := int(float64(y)*sh/float64(n)), int(float64(y+1)*sh/float64(n))
			if x1 <= x0 {
				x1 = x0 + 1
			}
			if y1 <= y0 {
				y1 = y0 + 1
			}
			var r, g, bl, a, c float64
			for yy := y0; yy < y1; yy++ {
				for xx := x0; xx < x1; xx++ {
					cr, cg, cb, ca := src.At(b.Min.X+xx, b.Min.Y+yy).RGBA()
					r, g, bl, a, c = r+float64(cr), g+float64(cg), bl+float64(cb), a+float64(ca), c+1
				}
			}
			if a == 0 {
				dst.Set(x, y, color.NRGBA{})
				continue
			}
			// prémultiplié -> droit
			dst.Set(x, y, color.NRGBA{uint8(r / a * 255), uint8(g / a * 255), uint8(bl / a * 255), uint8(a / c / 257)})
		}
	}
	return dst
}

func main() {
	if len(os.Args) < 2 {
		log.Fatal("usage : mkicon icone.png")
	}
	f, err := os.Open(os.Args[1])
	if err != nil {
		log.Fatal(err)
	}
	src, err := png.Decode(f)
	if err != nil {
		log.Fatal(err)
	}
	sizes := []int{256, 64, 48, 32, 16}
	var imgs [][]byte
	for _, s := range sizes {
		var buf bytes.Buffer
		if err := png.Encode(&buf, resize(src, s)); err != nil {
			log.Fatal(err)
		}
		imgs = append(imgs, buf.Bytes())
	}

	// manifeste : contrôles Windows modernes (Common Controls 6), netteté sur écrans haute densité, UTF-8
	manifest := []byte(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <assemblyIdentity type="win32" name="Wakey" version="1.0.0.0" processorArchitecture="amd64"/>
  <description>Wakey</description>
  <dependency><dependentAssembly>
    <assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0" processorArchitecture="*" publicKeyToken="6595b64144ccf1df" language="*"/>
  </dependentAssembly></dependency>
  <application xmlns="urn:schemas-microsoft-com:asm.v3"><windowsSettings>
    <dpiAware xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true/pm</dpiAware>
    <dpiAwareness xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">PerMonitorV2, PerMonitor</dpiAwareness>
    <activeCodePage xmlns="http://schemas.microsoft.com/SMI/2019/WindowsSettings">UTF-8</activeCodePage>
  </windowsSettings></application>
  <trustInfo xmlns="urn:schemas-microsoft-com:asm.v3"><security><requestedPrivileges>
    <requestedExecutionLevel level="asInvoker" uiAccess="false"/>
  </requestedPrivileges></security></trustInfo>
  <compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1"><application>
    <supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}"/>
  </application></compatibility>
</assembly>`)

	// ---- section .rsrc : types (triés) -> ids -> langue -> données ----
	le := binary.LittleEndian
	var grp bytes.Buffer
	binary.Write(&grp, le, [3]uint16{0, 1, uint16(len(imgs))})
	for i, s := range sizes {
		d := uint8(s)
		if s >= 256 {
			d = 0
		}
		binary.Write(&grp, le, struct {
			W, H, Colors, Res uint8
			Planes, Bits      uint16
			Size              uint32
			ID                uint16
		}{d, d, 0, 0, 1, 32, uint32(len(imgs[i])), uint16(i + 1)})
	}
	type res struct {
		typ, id uint32
		data    []byte
	}
	var all []res
	for i, b := range imgs {
		all = append(all, res{3, uint32(i + 1), b})
	}
	all = append(all, res{14, 1, grp.Bytes()}, res{24, 1, manifest})
	types := []uint32{3, 14, 24}
	count := func(t uint32) (n int) {
		for _, r := range all {
			if r.typ == t {
				n++
			}
		}
		return
	}
	// tailles : racine 16+8*types ; niveau 2 par type 16+8*n ; niveau 3 par ressource 16+8 ; entrées 16 chacune
	l2 := map[uint32]int{}
	off := 16 + 8*len(types)
	for _, t := range types {
		l2[t] = off
		off += 16 + 8*count(t)
	}
	l3 := off
	entries := l3 + len(all)*24
	data := entries + len(all)*16
	var sec bytes.Buffer
	w := func(v any) { binary.Write(&sec, le, v) }
	dir := func(nID int) {
		w(uint32(0))
		w(uint32(0))
		w(uint16(0))
		w(uint16(0))
		w(uint16(0))
		w(uint16(nID))
	}
	const sub = 0x80000000
	dir(len(types))
	for _, t := range types {
		w(t)
		w(uint32(sub | l2[t]))
	}
	for _, t := range types {
		dir(count(t))
		for i, r := range all {
			if r.typ == t {
				w(r.id)
				w(uint32(sub | (l3 + i*24)))
			}
		}
	}
	for i := range all {
		dir(1)
		w(uint32(0x0409))
		w(uint32(entries + i*16))
	}
	pos := data
	var offs []int
	for _, r := range all {
		offs = append(offs, pos)
		pos += (len(r.data) + 7) &^ 7
	}
	var relocs []uint32
	for i, r := range all {
		relocs = append(relocs, uint32(sec.Len()))
		w(uint32(offs[i]))
		w(uint32(len(r.data)))
		w(uint32(0))
		w(uint32(0))
	}
	if sec.Len() != data {
		log.Fatalf("mise en page fausse : %d au lieu de %d", sec.Len(), data)
	}
	for _, r := range all {
		sec.Write(r.data)
		for sec.Len()%8 != 0 {
			sec.WriteByte(0)
		}
	}
	n := len(imgs)

	// ---- objet COFF ----
	var out bytes.Buffer
	o := func(v any) { binary.Write(&out, le, v) }
	raw := 20 + 40
	relOff := raw + sec.Len()
	symOff := relOff + len(relocs)*10
	o(uint16(0x8664))
	o(uint16(1))
	o(uint32(0))
	o(uint32(symOff))
	o(uint32(1))
	o(uint16(0))
	o(uint16(0))
	out.Write([]byte(".rsrc\x00\x00\x00"))
	o(uint32(0))
	o(uint32(0))
	o(uint32(sec.Len()))
	o(uint32(raw))
	o(uint32(relOff))
	o(uint32(0))
	o(uint16(len(relocs)))
	o(uint16(0))
	o(uint32(0x40000040))
	out.Write(sec.Bytes())
	for _, r := range relocs {
		o(r)
		o(uint32(0))
		o(uint16(3)) // IMAGE_REL_AMD64_ADDR32NB, symbole 0 (.rsrc)
	}
	out.Write([]byte(".rsrc\x00\x00\x00"))
	o(uint32(0))
	o(int16(1))
	o(uint16(0))
	o(uint8(3))
	o(uint8(0))
	o(uint32(4)) // table des chaînes vide
	if err := os.WriteFile("rsrc_windows_amd64.syso", out.Bytes(), 0o644); err != nil {
		log.Fatal(err)
	}
	log.Printf("rsrc_windows_amd64.syso : %d octets, %d tailles d'icône", out.Len(), n)
}
