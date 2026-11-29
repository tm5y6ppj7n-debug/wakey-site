//go:build windows

// Wakey pour Windows : une vraie appli (fenêtre Win32, dessin GDI+), sans navigateur ni dépendance.
// Elle lit les cours, les guides de jeux et les QCM de wakey-bot.fr, les garde sur le PC (lisibles hors ligne)
// et les met à jour toute seule. Ce qu'elle enregistre et ce qu'elle demande à Internet : voir store.go.
package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"time"
	"unsafe"
)

var (
	user32   = syscall.NewLazyDLL("user32.dll")
	gdi32    = syscall.NewLazyDLL("gdi32.dll")
	kernel32 = syscall.NewLazyDLL("kernel32.dll")
	shell32  = syscall.NewLazyDLL("shell32.dll")
	dwmapi   = syscall.NewLazyDLL("dwmapi.dll")

	pRegisterClassExW   = user32.NewProc("RegisterClassExW")
	pCreateWindowExW    = user32.NewProc("CreateWindowExW")
	pDefWindowProcW     = user32.NewProc("DefWindowProcW")
	pGetMessageW        = user32.NewProc("GetMessageW")
	pTranslateMessage   = user32.NewProc("TranslateMessage")
	pDispatchMessageW   = user32.NewProc("DispatchMessageW")
	pPostMessageW       = user32.NewProc("PostMessageW")
	pPostQuitMessage    = user32.NewProc("PostQuitMessage")
	pShowWindow         = user32.NewProc("ShowWindow")
	pUpdateWindow       = user32.NewProc("UpdateWindow")
	pGetClientRect      = user32.NewProc("GetClientRect")
	pSetWindowPos       = user32.NewProc("SetWindowPos")
	pLoadCursorW        = user32.NewProc("LoadCursorW")
	pSetCursor          = user32.NewProc("SetCursor")
	pLoadImageW         = user32.NewProc("LoadImageW")
	pSetTimer           = user32.NewProc("SetTimer")
	pKillTimer          = user32.NewProc("KillTimer")
	pBeginPaint         = user32.NewProc("BeginPaint")
	pEndPaint           = user32.NewProc("EndPaint")
	pInvalidateRect     = user32.NewProc("InvalidateRect")
	pGetSystemMetrics   = user32.NewProc("GetSystemMetrics")
	pTrackMouseEvent    = user32.NewProc("TrackMouseEvent")
	pScreenToClient     = user32.NewProc("ScreenToClient")
	pGetKeyState        = user32.NewProc("GetKeyState")
	pSetFocus           = user32.NewProc("SetFocus")
	pSetForegroundWin   = user32.NewProc("SetForegroundWindow")
	pFindWindowW        = user32.NewProc("FindWindowW")
	pGetWindowPlacement = user32.NewProc("GetWindowPlacement")
	pGetDpiForWindow    = user32.NewProc("GetDpiForWindow")
	pSetDpiAwareCtx     = user32.NewProc("SetProcessDpiAwarenessContext")
	pSetProcessDPIAware = user32.NewProc("SetProcessDPIAware")
	pGetDC              = user32.NewProc("GetDC")
	pReleaseDC          = user32.NewProc("ReleaseDC")
	pOpenClipboard      = user32.NewProc("OpenClipboard")
	pCloseClipboard     = user32.NewProc("CloseClipboard")
	pGetClipboardData   = user32.NewProc("GetClipboardData")
	pMessageBoxW        = user32.NewProc("MessageBoxW")

	pCreateCompatibleDC     = gdi32.NewProc("CreateCompatibleDC")
	pCreateCompatibleBitmap = gdi32.NewProc("CreateCompatibleBitmap")
	pSelectObject           = gdi32.NewProc("SelectObject")
	pDeleteObject           = gdi32.NewProc("DeleteObject")
	pDeleteDC               = gdi32.NewProc("DeleteDC")
	pBitBlt                 = gdi32.NewProc("BitBlt")
	pGetDeviceCaps          = gdi32.NewProc("GetDeviceCaps")
	pCreateSolidBrush       = gdi32.NewProc("CreateSolidBrush")

	pGetModuleHandleW = kernel32.NewProc("GetModuleHandleW")
	pCreateMutexW     = kernel32.NewProc("CreateMutexW")
	pCloseHandle      = kernel32.NewProc("CloseHandle")
	pGlobalLock       = kernel32.NewProc("GlobalLock")
	pGlobalUnlock     = kernel32.NewProc("GlobalUnlock")

	pShellExecuteW         = shell32.NewProc("ShellExecuteW")
	pDwmSetWindowAttribute = dwmapi.NewProc("DwmSetWindowAttribute")
	pDwmFlush              = dwmapi.NewProc("DwmFlush")
)

const (
	className = "WakeySiteApp"

	WM_DESTROY       = 0x0002
	WM_SIZE          = 0x0005
	WM_PAINT         = 0x000F
	WM_CLOSE         = 0x0010
	WM_ERASEBKGND    = 0x0014
	WM_SETCURSOR     = 0x0020
	WM_GETMINMAXINFO = 0x0024
	WM_KEYDOWN       = 0x0100
	WM_CHAR          = 0x0102
	WM_SYSKEYDOWN    = 0x0104
	WM_TIMER         = 0x0113
	WM_MOUSEMOVE     = 0x0200
	WM_LBUTTONDOWN   = 0x0201
	WM_MOUSEWHEEL    = 0x020A
	WM_XBUTTONDOWN   = 0x020B
	WM_MOUSELEAVE    = 0x02A3
	WM_DPICHANGED    = 0x02E0
	WM_APP           = 0x8000
	WM_FRAME         = WM_APP + 2 // une image d'animation, calée sur le rafraîchissement de l'écran

	tClock  = 1
	tCaret  = 2
	_       = 3 // ancien minuteur d'animation (remplacé par WM_FRAME)
	tUpdate = 4
	tNews   = 5
)

type WNDCLASSEXW struct {
	Size, Style                        uint32
	WndProc                            uintptr
	ClsExtra, WndExtra                 int32
	Instance, Icon, Cursor, Background uintptr
	MenuName, ClassName                *uint16
	IconSm                             uintptr
}
type POINT struct{ X, Y int32 }
type MSG struct {
	Hwnd    uintptr
	Message uint32
	WParam  uintptr
	LParam  uintptr
	Time    uint32
	Pt      POINT
	_       uint32
}
type RECT struct{ Left, Top, Right, Bottom int32 }
type PAINTSTRUCT struct {
	Hdc         uintptr
	Erase       int32
	Paint       RECT
	Restore     int32
	IncUpdate   int32
	RGBReserved [32]byte
}
type MINMAXINFO struct{ Reserved, MaxSize, MaxPosition, MinTrackSize, MaxTrackSize POINT }
type WINDOWPLACEMENT struct {
	Length, Flags, ShowCmd uint32
	MinPos, MaxPos         POINT
	Normal                 RECT
	Device                 RECT
}

func u16(s string) *uint16 { p, _ := syscall.UTF16PtrFromString(s); return p }
func cref(c Color) uintptr {
	return uintptr(uint32(c)>>16&0xFF | uint32(c)&0xFF00 | (uint32(c)&0xFF)<<16)
}

type winHost struct {
	hwnd         uintptr
	memDC, bmp   uintptr
	bw, bh       int
	bgDC, bgBmp  uintptr // le fond en cache (redessiné seulement quand la taille ou l'échelle change)
	bgKey        [3]int
	queue        chan func()
	animating    bool
	hot          Rect
	arrow, hand  uintptr
	caretRunning bool
}

var (
	host  *winHost
	app   *App
	dir   string
	prefs *Prefs
	mutex uintptr
)

func (h *winHost) Invalidate() { pInvalidateRect.Call(h.hwnd, 0, 0) }
func (h *winHost) Post(f func()) {
	select {
	case h.queue <- f:
	default:
	}
	pPostMessageW.Call(h.hwnd, WM_APP, 0, 0)
}
func (h *winHost) OpenURL(u string) {
	pShellExecuteW.Call(0, uintptr(unsafe.Pointer(u16("open"))), uintptr(unsafe.Pointer(u16(u))), 0, 0, 1)
}

/*
Animation : une image par rafraîchissement de l'écran. DwmFlush attend la prochaine image de l'écran (60, 120, 144 Hz…),

	puis on avance l'animation et on dessine tout de suite (UpdateWindow), au lieu d'un minuteur Windows (~15 ms au mieux, irrégulier).
*/
func (h *winHost) Animate() {
	if !h.animating {
		h.animating = true
		pPostMessageW.Call(h.hwnd, WM_FRAME, 0, 0)
	}
}
func (h *winHost) frame(hwnd uintptr) {
	if !h.animating {
		return
	}
	if r, _, _ := pDwmFlush.Call(); r != 0 {
		time.Sleep(8 * time.Millisecond) // composition indisponible : on vise ~120 images/s
	}
	more := app.Step()
	pUpdateWindow.Call(hwnd)
	if more {
		pPostMessageW.Call(hwnd, WM_FRAME, 0, 0)
	} else {
		h.animating = false
	}
}
func (h *winHost) Paste() string {
	if r, _, _ := pOpenClipboard.Call(h.hwnd); r == 0 {
		return ""
	}
	defer pCloseClipboard.Call()
	mem, _, _ := pGetClipboardData.Call(13) // CF_UNICODETEXT
	if mem == 0 {
		return ""
	}
	p, _, _ := pGlobalLock.Call(mem)
	if p == 0 {
		return ""
	}
	defer pGlobalUnlock.Call(mem)
	var out []uint16
	for i := 0; i < 4096; i++ {
		c := *(*uint16)(unsafe.Pointer(p + uintptr(i)*2))
		if c == 0 {
			break
		}
		out = append(out, c)
	}
	return syscall.UTF16ToString(out)
}

func clientSize(hwnd uintptr) (int, int) {
	var r RECT
	pGetClientRect.Call(hwnd, uintptr(unsafe.Pointer(&r)))
	return int(r.Right - r.Left), int(r.Bottom - r.Top)
}

func (h *winHost) paint(hwnd uintptr) {
	var ps PAINTSTRUCT
	hdc, _, _ := pBeginPaint.Call(hwnd, uintptr(unsafe.Pointer(&ps)))
	w, hh := clientSize(hwnd)
	if w > 0 && hh > 0 {
		if h.memDC == 0 || w != h.bw || hh != h.bh {
			if h.memDC != 0 {
				pDeleteObject.Call(h.bmp)
				pDeleteDC.Call(h.memDC)
			}
			h.memDC, _, _ = pCreateCompatibleDC.Call(hdc)
			h.bmp, _, _ = pCreateCompatibleBitmap.Call(hdc, uintptr(w), uintptr(hh))
			pSelectObject.Call(h.memDC, h.bmp)
			h.bw, h.bh = w, hh
		}
		if key := app.BackgroundKey(w, hh); h.bgDC == 0 || key != h.bgKey {
			if h.bgDC != 0 {
				pDeleteObject.Call(h.bgBmp)
				pDeleteDC.Call(h.bgDC)
			}
			h.bgDC, _, _ = pCreateCompatibleDC.Call(hdc)
			h.bgBmp, _, _ = pCreateCompatibleBitmap.Call(hdc, uintptr(w), uintptr(hh))
			pSelectObject.Call(h.bgDC, h.bgBmp)
			gp.begin(h.bgDC)
			app.RenderBackground(gp, w, hh)
			gp.end()
			h.bgKey = key
		}
		pBitBlt.Call(h.memDC, 0, 0, uintptr(w), uintptr(hh), h.bgDC, 0, 0, 0x00CC0020) // le fond en cache
		gp.begin(h.memDC)
		app.SkipBackground = true
		app.Render(gp, w, hh)
		gp.end()
		pBitBlt.Call(hdc, 0, 0, uintptr(w), uintptr(hh), h.memDC, 0, 0, 0x00CC0020) // SRCCOPY
	}
	pEndPaint.Call(hwnd, uintptr(unsafe.Pointer(&ps)))
	h.hot = app.HotRect()
	if app.searchFocus && !h.caretRunning {
		h.caretRunning = true
		pSetTimer.Call(hwnd, tCaret, 530, 0)
	}
}

func lparamXY(lp uintptr) (int, int) { return int(int16(lp & 0xFFFF)), int(int16(lp >> 16 & 0xFFFF)) }

func keyDown(vk int) bool { r, _, _ := pGetKeyState.Call(uintptr(vk)); return int16(r) < 0 }

func wndProc(hwnd uintptr, msg uint32, wp, lp uintptr) uintptr {
	switch msg {
	case WM_PAINT:
		host.paint(hwnd)
		return 0
	case WM_ERASEBKGND:
		return 1
	case WM_SIZE:
		host.Invalidate()
		return 0
	case WM_GETMINMAXINFO:
		mm := (*MINMAXINFO)(unsafe.Pointer(lp))
		mm.MinTrackSize = POINT{int32(app.s(940)), int32(app.s(620))}
		return 0
	case WM_DPICHANGED:
		app.SetDPI(int(wp & 0xFFFF))
		r := (*RECT)(unsafe.Pointer(lp))
		pSetWindowPos.Call(hwnd, 0, uintptr(r.Left), uintptr(r.Top), uintptr(r.Right-r.Left), uintptr(r.Bottom-r.Top), 0x0004|0x0010) // SWP_NOZORDER|SWP_NOACTIVATE
		host.Invalidate()
		return 0
	case WM_MOUSEMOVE:
		x, y := lparamXY(lp)
		app.Move(x, y)
		tme := struct {
			Size, Flags uint32
			Hwnd        uintptr
			Hover       uint32
		}{Flags: 0x2, Hwnd: hwnd} // TME_LEAVE
		tme.Size = uint32(unsafe.Sizeof(tme))
		pTrackMouseEvent.Call(uintptr(unsafe.Pointer(&tme)))
		if app.HotRect() != host.hot {
			host.Invalidate()
		}
		return 0
	case WM_MOUSELEAVE:
		app.Move(-1, -1)
		host.Invalidate()
		return 0
	case WM_LBUTTONDOWN:
		x, y := lparamXY(lp)
		pSetFocus.Call(hwnd)
		app.Click(x, y)
		return 0
	case WM_XBUTTONDOWN:
		if wp>>16&0xFFFF == 1 { // bouton « précédent » de la souris
			app.Back()
		}
		return 1
	case WM_MOUSEWHEEL:
		app.Wheel(int(int16(wp >> 16 & 0xFFFF)))
		return 0
	case WM_SETCURSOR:
		if lp&0xFFFF == 1 && wp == hwnd { // HTCLIENT
			if app.HotRect().W > 0 {
				pSetCursor.Call(host.hand)
			} else {
				pSetCursor.Call(host.arrow)
			}
			return 1
		}
	case WM_KEYDOWN:
		ctrl := keyDown(0x11)
		k := -1
		switch {
		case wp == 0x08 && ctrl:
			k = kDeleteWord
		case wp == 0x08:
			k = kBack
		case wp == 0x0D:
			k = kEnter
		case wp == 0x1B:
			k = kEscape
		case wp == 0x21:
			k = kPageUp
		case wp == 0x22:
			k = kPageDown
		case wp == 0x23:
			k = kEnd
		case wp == 0x24:
			k = kHome
		case wp == 0x26:
			k = kUp
		case wp == 0x28:
			k = kDown
		case wp == 0xA6: // touche « précédent » des claviers multimédias
			k = kAltLeft
		case ctrl && wp == 'F', ctrl && wp == 'K':
			k = kFind
		case ctrl && wp == 'V':
			k = kPaste
		}
		if k >= 0 && app.Key(k) {
			return 0
		}
	case WM_SYSKEYDOWN:
		if wp == 0x25 { // Alt + ←
			app.Key(kAltLeft)
			return 0
		}
	case WM_CHAR:
		if !keyDown(0x11) || keyDown(0x12) { // AltGr (Ctrl+Alt) donne des caractères : on les garde
			app.Char(rune(wp))
		}
		return 0
	case WM_TIMER:
		switch wp {
		case tClock:
			host.Invalidate()
		case tCaret:
			if !app.Blink() {
				pKillTimer.Call(hwnd, tCaret)
				host.caretRunning = false
			}
		case tUpdate:
			app.Refresh(dir)
		case tNews:
			app.RefreshNews(dir)
		}
		return 0
	case WM_FRAME:
		host.frame(hwnd)
		return 0
	case WM_APP:
		for {
			select {
			case f := <-host.queue:
				f()
				continue
			default:
			}
			break
		}
		return 0
	case WM_CLOSE:
		saveWindow(hwnd)
	case WM_DESTROY:
		pPostQuitMessage.Call(0)
		return 0
	}
	r, _, _ := pDefWindowProcW.Call(hwnd, uintptr(msg), wp, lp)
	return r
}

func saveWindow(hwnd uintptr) {
	wp := WINDOWPLACEMENT{}
	wp.Length = uint32(unsafe.Sizeof(wp))
	if r, _, _ := pGetWindowPlacement.Call(hwnd, uintptr(unsafe.Pointer(&wp))); r != 0 {
		n := wp.Normal
		prefs.Win = &WinPos{int(n.Left), int(n.Top), int(n.Right - n.Left), int(n.Bottom - n.Top), wp.ShowCmd == 3}
		prefs.save()
	}
}

func msgBox(text string) {
	pMessageBoxW.Call(0, uintptr(unsafe.Pointer(u16(text))), uintptr(unsafe.Pointer(u16("Wakey"))), 0x10)
}

func main() {
	// netteté sur les écrans haute densité (DPI par écran, Windows 10 1703+)
	if pSetDpiAwareCtx.Find() == nil {
		pSetDpiAwareCtx.Call(^uintptr(3)) // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 (-4)
	} else {
		pSetProcessDPIAware.Call()
	}
	updated := len(os.Args) > 1 && os.Args[1] == "--mis-a-jour"
	// une seule fenêtre : un 2e lancement ramène la première au premier plan
	for i := 0; ; i++ {
		mutex, _, _ = pCreateMutexW.Call(0, 0, uintptr(unsafe.Pointer(u16("Local\\WakeySiteApp"))))
		if e := syscall.GetLastError(); e != syscall.Errno(183) { // ERROR_ALREADY_EXISTS
			break
		}
		pCloseHandle.Call(mutex)
		if updated && i < 40 { // l'ancienne version est en train de se fermer
			time.Sleep(250 * time.Millisecond)
			continue
		}
		if w, _, _ := pFindWindowW.Call(uintptr(unsafe.Pointer(u16(className))), 0); w != 0 {
			pShowWindow.Call(w, 9) // SW_RESTORE
			pSetForegroundWin.Call(w)
		}
		return
	}
	if exe, err := os.Executable(); err == nil {
		go func() { // l'ancienne version laissée par une mise à jour
			for i := 0; i < 10; i++ {
				if os.Remove(exe+".old") == nil || !exists(exe+".old") {
					return
				}
				time.Sleep(2 * time.Second)
			}
		}()
	}
	if !gdipInit() {
		msgBox("GDI+ est indisponible sur ce Windows.")
		return
	}
	dir = dataDir()
	prefs = loadPrefs(dir)
	data := loadContent(dir)

	dpi := 96
	if dc, _, _ := pGetDC.Call(0); dc != 0 {
		if v, _, _ := pGetDeviceCaps.Call(dc, 88); v > 0 { // LOGPIXELSX
			dpi = int(v)
		}
		pReleaseDC.Call(0, dc)
	}
	host = &winHost{queue: make(chan func(), 256)}
	app = NewApp(host, dpi, data, prefs)
	app.contentStatus(false)

	hInst, _, _ := pGetModuleHandleW.Call(0)
	icon, _, _ := pLoadImageW.Call(hInst, 1, 1, 0, 0, 0x40) // l'icône du .exe (ressource 1)
	host.arrow, _, _ = pLoadCursorW.Call(0, 32512)
	host.hand, _, _ = pLoadCursorW.Call(0, 32649)
	bg, _, _ := pCreateSolidBrush.Call(cref(th.Bg)) // fond sombre dès l'ouverture (pas de flash blanc)
	wc := WNDCLASSEXW{Instance: hInst, Icon: icon, IconSm: icon, Cursor: host.arrow, Background: bg, ClassName: u16(className), WndProc: syscall.NewCallback(wndProc)}
	wc.Size = uint32(unsafe.Sizeof(wc))
	pRegisterClassExW.Call(uintptr(unsafe.Pointer(&wc)))

	sw, _, _ := pGetSystemMetrics.Call(0)
	sh, _, _ := pGetSystemMetrics.Call(1)
	w, h := min(app.s(1320), int(sw)-40), min(app.s(880), int(sh)-80)
	x, y := (int(sw)-w)/2, (int(sh)-h)/2
	show := uintptr(5) // SW_SHOW
	if p := prefs.Win; p != nil && p.W >= 400 && p.H >= 300 {
		vx, _, _ := pGetSystemMetrics.Call(76) // écran virtuel (tous les moniteurs)
		vy, _, _ := pGetSystemMetrics.Call(77)
		vw, _, _ := pGetSystemMetrics.Call(78)
		vh, _, _ := pGetSystemMetrics.Call(79)
		if p.X+p.W/2 > int(int32(vx)) && p.X+p.W/2 < int(int32(vx))+int(vw) && p.Y >= int(int32(vy))-10 && p.Y+40 < int(int32(vy))+int(vh) {
			x, y, w, h = p.X, p.Y, p.W, p.H
		}
		if p.Max {
			show = 3 // SW_SHOWMAXIMIZED
		}
	}
	hwnd, _, _ := pCreateWindowExW.Call(0, uintptr(unsafe.Pointer(u16(className))), uintptr(unsafe.Pointer(u16("Wakey"))),
		0x00CF0000|0x02000000, uintptr(x), uintptr(y), uintptr(w), uintptr(h), 0, 0, hInst, 0) // WS_OVERLAPPEDWINDOW|WS_CLIPCHILDREN
	if hwnd == 0 {
		msgBox("Impossible d'ouvrir la fenêtre.")
		return
	}
	host.hwnd = hwnd
	if pGetDpiForWindow.Find() == nil {
		if v, _, _ := pGetDpiForWindow.Call(hwnd); v > 0 && int(v) != dpi {
			app.SetDPI(int(v))
		}
	}
	// barre de titre sombre (Windows 10 20H1+), aux couleurs de la barre latérale sur Windows 11
	one := int32(1)
	pDwmSetWindowAttribute.Call(hwnd, 20, uintptr(unsafe.Pointer(&one)), 4)
	capCol := uint32(cref(th.Night))
	pDwmSetWindowAttribute.Call(hwnd, 35, uintptr(unsafe.Pointer(&capCol)), 4)
	txtCol := uint32(cref(th.Text))
	pDwmSetWindowAttribute.Call(hwnd, 36, uintptr(unsafe.Pointer(&txtCol)), 4)

	pShowWindow.Call(hwnd, show)
	pUpdateWindow.Call(hwnd)
	pSetTimer.Call(hwnd, tClock, 1000, 0)
	pSetTimer.Call(hwnd, tUpdate, 6*3600*1000, 0)
	pSetTimer.Call(hwnd, tNews, 10*60*1000, 0)
	app.news = loadNews(dir)
	app.RefreshNews(dir)
	go func() { // raccourci du menu Démarrer : Wakey dans la recherche Windows
		if ensureStartMenu(dir) {
			app.host.Post(func() {
				app.Toast("Wakey est dans le menu Démarrer : tape « Wakey » dans la recherche Windows", false)
			})
		}
	}()
	if updated {
		app.Toast("Wakey est à jour (version "+versionLabel()+")", false)
	}
	app.Refresh(dir)

	var m MSG
	for {
		r, _, _ := pGetMessageW.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(r) <= 0 {
			break
		}
		pTranslateMessage.Call(uintptr(unsafe.Pointer(&m)))
		pDispatchMessageW.Call(uintptr(unsafe.Pointer(&m)))
	}
}

func exists(p string) bool { _, err := os.Stat(p); return err == nil }

// relaunch : démarre la nouvelle version et ferme celle-ci (appelé par applyUpdate)
func relaunch(exe string) error {
	pCloseHandle.Call(mutex)
	cmd := exec.Command(exe, "--mis-a-jour")
	cmd.Dir = filepath.Dir(exe)
	if err := cmd.Start(); err != nil {
		return err
	}
	host.Post(func() {
		saveWindow(host.hwnd)
		os.Exit(0)
	})
	return nil
}
