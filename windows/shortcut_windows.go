//go:build windows

// Raccourci dans le menu Démarrer (%APPDATA%\Microsoft\Windows\Start Menu\Programs\Wakey.lnk) : Wakey apparaît alors dans
// la recherche Windows (touche Windows, puis « Wakey »). Il pointe vers l'endroit où se trouve Wakey.exe et il est remis à
// jour si le fichier est déplacé. Créé avec l'objet WScript.Shell de Windows (PowerShell, fenêtre cachée), sans rien installer.
package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
)

func startMenuLink() string {
	appdata := os.Getenv("APPDATA")
	if appdata == "" {
		return ""
	}
	return filepath.Join(appdata, "Microsoft", "Windows", "Start Menu", "Programs", "Wakey.lnk")
}

// ensureStartMenu : vrai si le raccourci vient d'être créé (première fois, ou Wakey.exe déplacé)
func ensureStartMenu(dir string) bool {
	exe, err := os.Executable()
	if err != nil {
		return false
	}
	if p, err := filepath.EvalSymlinks(exe); err == nil {
		exe = p
	}
	low := strings.ToLower(exe)
	if strings.Contains(low, `\temp\`) || strings.Contains(low, `\tmp\`) || strings.HasSuffix(low, ".old") {
		return false // lancé depuis une archive ou un dossier temporaire : le raccourci serait vite cassé
	}
	lnk := startMenuLink()
	if lnk == "" {
		return false
	}
	mark := filepath.Join(dir, "raccourci.txt") // l'emplacement de Wakey.exe au moment du dernier raccourci
	if b, err := os.ReadFile(mark); err == nil && string(b) == exe && exists(lnk) {
		return false
	}
	_ = os.MkdirAll(filepath.Dir(lnk), 0o755)
	ps := `$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:WAKEY_LNK);$s.TargetPath=$env:WAKEY_EXE;` +
		`$s.WorkingDirectory=(Split-Path $env:WAKEY_EXE);$s.IconLocation=$env:WAKEY_EXE+',0';` +
		`$s.Description='Wakey : cours, guides de jeux et QCM';$s.Save()`
	cmd := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", ps)
	cmd.Env = append(os.Environ(), "WAKEY_LNK="+lnk, "WAKEY_EXE="+exe)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000} // CREATE_NO_WINDOW
	if cmd.Run() != nil || !exists(lnk) {
		return false
	}
	created := !exists(mark)
	_ = writeAtomic(mark, []byte(exe))
	return created
}
