//go:build windows

package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"strings"
)

// applyUpdate : télécharge le nouveau Wakey.exe de la release GitHub, vérifie son empreinte SHA-256 (SHA256SUMS.txt de
// la même release), remplace ce .exe (l'ancien est renommé en .old, supprimé au lancement suivant) puis relance.
func applyUpdate(rel *release) error {
	if rel.Exe == "" || rel.Sums == "" {
		return errors.New("fichier absent de la release")
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	if p, err := filepath.EvalSymlinks(exe); err == nil {
		exe = p
	}
	sums, err := fetch(rel.Sums, 64<<10)
	if err != nil {
		return err
	}
	want := ""
	for _, l := range strings.Split(string(sums), "\n") {
		f := strings.Fields(l)
		if len(f) == 2 && strings.TrimPrefix(f[1], "*") == "Wakey.exe" {
			want = strings.ToLower(f[0])
		}
	}
	if len(want) != 64 {
		return errors.New("empreinte introuvable")
	}
	body, err := fetch(rel.Exe, 100<<20)
	if err != nil {
		return err
	}
	sum := sha256.Sum256(body)
	if hex.EncodeToString(sum[:]) != want || !bytes.HasPrefix(body, []byte("MZ")) {
		return errors.New("fichier téléchargé abîmé")
	}
	tmp := exe + ".new"
	if err := os.WriteFile(tmp, body, 0o755); err != nil {
		return errors.New("dossier protégé en écriture")
	}
	old := exe + ".old"
	os.Remove(old)
	if err := os.Rename(exe, old); err != nil {
		os.Remove(tmp)
		return errors.New("dossier protégé en écriture")
	}
	if err := os.Rename(tmp, exe); err != nil {
		os.Rename(old, exe)
		return err
	}
	if err := relaunch(exe); err != nil {
		os.Rename(exe, tmp)
		os.Rename(old, exe)
		return err
	}
	return nil
}
