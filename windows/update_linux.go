//go:build linux

package main

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

// debArch : amd64 (PC Intel ou AMD) ou arm64, comme les noms des fichiers de la release
func debArch() string {
	switch runtime.GOARCH {
	case "amd64", "arm64":
		return runtime.GOARCH
	}
	return ""
}

func sumFor(sums []byte, name string) string {
	for _, l := range strings.Split(string(sums), "\n") {
		f := strings.Fields(l)
		if len(f) == 2 && strings.TrimPrefix(f[1], "*") == name {
			return strings.ToLower(f[0])
		}
	}
	return ""
}

// download : un fichier de la release, vérifié avec son empreinte SHA-256 (SHA256SUMS.txt de la même release)
func download(rel *release, name string) ([]byte, error) {
	url := rel.Files[name]
	if url == "" || rel.Sums == "" {
		return nil, errors.New("fichier absent de la release")
	}
	sums, err := fetch(rel.Sums, 64<<10)
	if err != nil {
		return nil, err
	}
	want := sumFor(sums, name)
	if len(want) != 64 {
		return nil, errors.New("empreinte introuvable")
	}
	body, err := fetch(url, 100<<20)
	if err != nil {
		return nil, err
	}
	sum := sha256.Sum256(body)
	if hex.EncodeToString(sum[:]) != want {
		return nil, errors.New("fichier téléchargé abîmé")
	}
	return body, nil
}

// applyUpdate : installe la nouvelle version puis relance l'appli.
//   - installée par le paquet .deb (/usr/bin/wakey) : le nouveau paquet, installé avec pkexec (le bureau demande
//     le mot de passe) ;
//   - lancée depuis l'archive .tar.gz : le nouveau programme remplace celui-ci, au même endroit.
func applyUpdate(rel *release) error {
	arch := debArch()
	if arch == "" {
		return errors.New("processeur non pris en charge")
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	if p, err := filepath.EvalSymlinks(exe); err == nil {
		exe = p
	}
	if strings.HasPrefix(exe, "/usr/") {
		return updateDeb(rel, arch, exe)
	}
	body, err := download(rel, "Wakey-linux-"+arch+".tar.gz")
	if err != nil {
		return err
	}
	bin, err := fromTarGz(body, "wakey")
	if err != nil {
		return err
	}
	tmp := exe + ".new"
	if err := os.WriteFile(tmp, bin, 0o755); err != nil {
		return errors.New("dossier protégé en écriture")
	}
	if err := os.Rename(tmp, exe); err != nil { // le programme en cours garde l'ancien fichier jusqu'à la relance
		os.Remove(tmp)
		return errors.New("dossier protégé en écriture")
	}
	return relaunch(exe)
}

func fromTarGz(b []byte, name string) ([]byte, error) {
	zr, err := gzip.NewReader(bytes.NewReader(b))
	if err != nil {
		return nil, err
	}
	tr := tar.NewReader(zr)
	for {
		hd, err := tr.Next()
		if err != nil {
			return nil, errors.New("archive sans le programme")
		}
		if hd.Typeflag == tar.TypeReg && filepath.Base(hd.Name) == name {
			bin, err := io.ReadAll(io.LimitReader(tr, 100<<20))
			if err != nil {
				return nil, err
			}
			if !bytes.HasPrefix(bin, []byte("\x7fELF")) {
				return nil, errors.New("fichier téléchargé abîmé")
			}
			return bin, nil
		}
	}
}

func updateDeb(rel *release, arch, exe string) error {
	pk, err := exec.LookPath("pkexec")
	if err != nil {
		return errors.New("installée par le paquet .deb, pkexec absent")
	}
	dpkg := "/usr/bin/dpkg"
	if !exists(dpkg) {
		return errors.New("installée par un paquet, dpkg absent")
	}
	body, err := download(rel, "Wakey-linux-"+arch+".deb")
	if err != nil {
		return err
	}
	if !bytes.HasPrefix(body, []byte("!<arch>\n")) {
		return errors.New("fichier téléchargé abîmé")
	}
	tmp, err := os.MkdirTemp("", "wakey-maj-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmp)
	deb := filepath.Join(tmp, "wakey.deb")
	if err := os.WriteFile(deb, body, 0o644); err != nil {
		return err
	}
	os.Chmod(tmp, 0o755) // dpkg (root) lit le paquet
	if out, err := exec.Command(pk, dpkg, "-i", deb).CombinedOutput(); err != nil {
		if len(out) == 0 {
			return errors.New("installation annulée")
		}
		return errors.New("installation refusée ou impossible")
	}
	return relaunch(exe)
}
