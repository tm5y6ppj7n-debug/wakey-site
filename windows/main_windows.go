// Wakey (Windows) : ouvre wakey-bot.fr dans sa propre fenêtre, comme une application (sans onglets ni barre
// d'adresse), avec Microsoft Edge (installé avec Windows) ou, à défaut, Google Chrome. Le site se met à jour tout seul :
// ce petit programme ne fait que l'ouvrir. Aucune donnée envoyée ailleurs, rien d'installé, rien d'enregistré.
package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"unsafe"
)

var version = "dev" // remplacé à la compilation (build.sh : -X main.version=AAAAMMJJhhmm)

const site = "https://wakey-bot.fr/"

var (
	shell32       = syscall.NewLazyDLL("shell32.dll")
	user32        = syscall.NewLazyDLL("user32.dll")
	pShellExecute = shell32.NewProc("ShellExecuteW")
	pMessageBox   = user32.NewProc("MessageBoxW")
)

// navigateurs capables d'ouvrir un site « en application » (--app), dans l'ordre de préférence
func browsers() []string {
	var out []string
	for _, env := range []string{"ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"} {
		base := os.Getenv(env)
		if base == "" {
			continue
		}
		out = append(out,
			filepath.Join(base, "Microsoft", "Edge", "Application", "msedge.exe"),
			filepath.Join(base, "Google", "Chrome", "Application", "chrome.exe"))
	}
	return out
}

func utf16(s string) *uint16 { p, _ := syscall.UTF16PtrFromString(s); return p }

func main() {
	for _, b := range browsers() {
		if _, err := os.Stat(b); err != nil {
			continue
		}
		cmd := exec.Command(b, "--app="+site, "--window-size=1280,860", "--no-first-run", "--no-default-browser-check")
		if cmd.Start() == nil {
			return
		}
	}
	// ni Edge ni Chrome : le navigateur par défaut, dans un onglet
	if r, _, _ := pShellExecute.Call(0, uintptr(unsafe.Pointer(utf16("open"))), uintptr(unsafe.Pointer(utf16(site))), 0, 0, 1); r > 32 {
		return
	}
	pMessageBox.Call(0, uintptr(unsafe.Pointer(utf16("Impossible d'ouvrir "+site+" : aucun navigateur trouvé."))), uintptr(unsafe.Pointer(utf16("Wakey"))), 0x10)
}
