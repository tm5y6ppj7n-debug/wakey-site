// Ce que l'appli garde sur le PC (%APPDATA%\Wakey sous Windows, ~/.config/Wakey sous Linux) et ce qu'elle demande à Internet :
//   - content.json : la dernière version du contenu (wakey-bot.fr/app/content.json), sinon celle livrée dans l'appli ;
//   - prefs.json : favoris, fiches récentes, records des QCM, position de la fenêtre (rien d'autre, rien n'est envoyé) ;
//   - news.json : les dernières actualités de Wakey, pour les afficher hors ligne ;
//   - raccourci.txt : où était Wakey.exe quand le raccourci du menu Démarrer a été fait (shortcut_windows.go) ; sous Linux,
//     l'entrée du menu des applications (~/.local/share/applications/wakey.desktop, desktop_linux.go) ;
//   - trois lectures publiques, sans compte ni identifiant : wakey-bot.fr/app/version.json (le contenu a-t-il changé ?),
//     wakey-bot.fr/api/actualites (nouveautés, serveur Discord, chiffres) et la dernière release GitHub du dépôt public
//     (une nouvelle version de l'appli ?).
package main

import (
	"bytes"
	"compress/gzip"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

var version = "dev" // remplacé à la compilation (build.sh : -X main.version=AAAAMMJJhhmm)

const (
	contentURL = siteURL + "app/content.json"
	versionURL = siteURL + "app/version.json"
	newsURL    = siteURL + "api/actualites"
	repo       = "tm5y6ppj7n-debug/wakey-site"
	releaseAPI = "https://api.github.com/repos/" + repo + "/releases/latest"
	releasesUI = "https://github.com/" + repo + "/releases/latest"
)

//go:embed content.json.gz
var embedded []byte // le contenu au moment de la construction (build.sh le copie depuis site/app/content.json)

func dataDir() string {
	base, err := os.UserConfigDir()
	if err != nil || base == "" {
		base = os.TempDir()
	}
	d := filepath.Join(base, "Wakey")
	os.MkdirAll(d, 0o700)
	return d
}

/* ---------- préférences ---------- */

type WinPos struct {
	X, Y, W, H int
	Max        bool
}

type Prefs struct {
	Fav    []string       `json:"fav"`
	Recent []string       `json:"recent"`
	Best   map[string]int `json:"best"`
	Win    *WinPos        `json:"win,omitempty"`
	path   string
	mu     sync.Mutex
}

func loadPrefs(dir string) *Prefs {
	p := &Prefs{Best: map[string]int{}}
	if dir != "" {
		p.path = filepath.Join(dir, "prefs.json")
		if b, err := os.ReadFile(p.path); err == nil {
			json.Unmarshal(b, p)
		}
	}
	if p.Best == nil {
		p.Best = map[string]int{}
	}
	return p
}

func (p *Prefs) save() {
	if p.path == "" {
		return
	}
	p.mu.Lock()
	b, err := json.MarshalIndent(p, "", " ")
	p.mu.Unlock()
	if err == nil {
		writeAtomic(p.path, b)
	}
}

func writeAtomic(path string, b []byte) error {
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

func (p *Prefs) isFav(k string) bool {
	for _, f := range p.Fav {
		if f == k {
			return true
		}
	}
	return false
}

func (p *Prefs) toggleFav(k string) bool {
	for i, f := range p.Fav {
		if f == k {
			p.Fav = append(p.Fav[:i:i], p.Fav[i+1:]...)
			p.save()
			return false
		}
	}
	p.Fav = append([]string{k}, p.Fav...)
	p.save()
	return true
}

func (p *Prefs) addRecent(k string) {
	out := []string{k}
	for _, r := range p.Recent {
		if r != k && len(out) < 20 {
			out = append(out, r)
		}
	}
	p.Recent = out
	p.save()
}

func (p *Prefs) recentTopics(c *Content, n int) []*Topic {
	var out []*Topic
	for _, k := range p.Recent {
		parts := strings.SplitN(k, "/", 2)
		if len(parts) == 2 {
			if t := c.topic(parts[0], parts[1]); t != nil {
				out = append(out, t)
			}
		}
		if len(out) >= n {
			break
		}
	}
	return out
}

func (p *Prefs) setBest(subj string, score int) {
	if b, ok := p.Best[subj]; !ok || score > b {
		p.Best[subj] = score
		p.save()
	}
}

/* ---------- contenu ---------- */

func loadContent(dir string) *Content {
	if dir != "" {
		if b, err := os.ReadFile(filepath.Join(dir, "content.json")); err == nil {
			if c, err := parseContent(b); err == nil && len(c.Subjects) > 0 {
				if e := embeddedContent(); e != nil && e.Built > c.Built {
					return e // le .exe est plus récent que la copie (appli mise à jour hors ligne)
				}
				return c
			}
		}
	}
	if c := embeddedContent(); c != nil {
		return c
	}
	return &Content{QCM: map[string][]*Question{}}
}

func embeddedContent() *Content {
	zr, err := gzip.NewReader(bytes.NewReader(embedded))
	if err != nil {
		return nil
	}
	b, err := io.ReadAll(io.LimitReader(zr, 64<<20))
	if err != nil {
		return nil
	}
	c, err := parseContent(b)
	if err != nil {
		return nil
	}
	return c
}

var httpc = &http.Client{Timeout: 60 * time.Second}

func fetch(url string, limit int64) ([]byte, error) {
	req, err := http.NewRequest("GET", url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Wakey"+platformName()+"/"+version)
	if strings.Contains(url, "api.github.com") {
		req.Header.Set("Accept", "application/vnd.github+json")
	}
	resp, err := httpc.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	b, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil {
		return nil, err
	}
	if int64(len(b)) > limit {
		return nil, errors.New("réponse trop grosse")
	}
	return b, nil
}

// updateContent : nouveau contenu s'il y en a un (nil sinon) ; la copie est enregistrée dans dir
func updateContent(dir, current string) (*Content, error) {
	b, err := fetch(versionURL, 64<<10)
	if err != nil {
		return nil, err
	}
	var v struct {
		Hash string `json:"hash"`
	}
	if json.Unmarshal(b, &v) != nil || v.Hash == "" || v.Hash == current {
		return nil, nil
	}
	body, err := fetch(contentURL, 60<<20)
	if err != nil {
		return nil, err
	}
	c, err := parseContent(body)
	if err != nil || len(c.Subjects) == 0 {
		return nil, errors.New("contenu illisible")
	}
	if dir != "" {
		writeAtomic(filepath.Join(dir, "content.json"), body)
	}
	return c, nil
}

/* ---------- nouvelle version de l'appli ---------- */

type release struct {
	Version string // AAAAMMJJhhmm
	Page    string
	Exe     string
	Sums    string
	Files   map[string]string // tous les fichiers de la release (nom → lien)
}

func latestRelease() (*release, error) {
	b, err := fetch(releaseAPI, 1<<20)
	if err != nil {
		return nil, err
	}
	var r struct {
		Tag    string `json:"tag_name"`
		URL    string `json:"html_url"`
		Assets []struct {
			Name string `json:"name"`
			URL  string `json:"browser_download_url"`
		} `json:"assets"`
	}
	if err := json.Unmarshal(b, &r); err != nil {
		return nil, err
	}
	rel := &release{Version: strings.TrimPrefix(r.Tag, "v"), Page: r.URL, Files: map[string]string{}}
	for _, as := range r.Assets {
		rel.Files[as.Name] = as.URL
		switch as.Name {
		case "Wakey.exe":
			rel.Exe = as.URL
		case "SHA256SUMS.txt":
			rel.Sums = as.URL
		}
	}
	return rel, nil
}

// newer : vrai si la release est plus récente que cette appli (versions AAAAMMJJhhmm)
func newer(rel, cur string) bool {
	a, err1 := strconv.ParseInt(rel, 10, 64)
	b, err2 := strconv.ParseInt(cur, 10, 64)
	return err1 == nil && err2 == nil && a > b
}

// platformName : Windows ou Linux (l'en-tête User-Agent des requêtes de l'appli)
func platformName() string {
	switch runtime.GOOS {
	case "windows":
		return "Windows"
	case "linux":
		return "Linux"
	}
	return runtime.GOOS
}

func versionDate(v string) string {
	if t, err := time.Parse("200601021504", v); err == nil {
		d := itoa(t.Day())
		if t.Day() == 1 {
			d = "1er"
		}
		return "du " + d + " " + frMonths[t.Month()-1] + " " + itoa(t.Year())
	}
	return v
}

func versionLabel() string {
	if version == "dev" {
		return "de développement"
	}
	return versionDate(version)
}

func (a *App) contentStatus(offline bool) {
	d := ""
	if t, err := time.Parse(time.RFC3339, string(a.data.Built)); err == nil {
		t = t.Local()
		d = itoa(t.Day()) + " " + frMonths[t.Month()-1] + " " + itoa(t.Year())
	}
	switch {
	case offline && d != "":
		a.status = "Hors ligne, contenu du " + d
	case offline:
		a.status = "Hors ligne"
	case d != "":
		a.status = "Contenu du " + d
	default:
		a.status = "Contenu à jour"
	}
}

// Refresh : cherche du nouveau contenu et une nouvelle version de l'appli (au démarrage, puis toutes les 6 h)
func (a *App) Refresh(dir string) {
	hash := string(a.data.Hash)
	go func() {
		c, err := updateContent(dir, hash)
		a.host.Post(func() {
			switch {
			case err != nil:
				a.contentStatus(true)
			case c != nil:
				a.data = c
				a.contentStatus(false)
				a.Toast("Contenu mis à jour : "+plural(c.topics, "fiche", "fiches")+", "+plural(c.games(), "jeu", "jeux"), false)
			default:
				a.contentStatus(false)
			}
			a.host.Invalidate()
		})
	}()
	go func() {
		rel, err := latestRelease()
		if err != nil || !newer(rel.Version, version) {
			return
		}
		a.host.Post(func() {
			a.update = rel
			a.host.Invalidate()
		})
	}()
}

func (a *App) installUpdate() {
	rel := a.update
	if rel == nil || a.updating {
		return
	}
	a.updating = true
	a.host.Invalidate()
	go func() {
		err := applyUpdate(rel)
		a.host.Post(func() {
			a.updating = false
			if err != nil {
				a.Toast("Mise à jour impossible ("+err.Error()+") : la page de téléchargement s'ouvre", true)
				a.host.OpenURL(firstNonEmpty(rel.Page, releasesUI))
			}
			a.host.Invalidate()
		})
	}()
}

/* ---------- actualités (nouveautés, serveur Discord, chiffres de Wakey) ---------- */

type NewsItem struct {
	Title string `json:"title"`
	Text  string `json:"text"`
	Date  int64  `json:"date"`
	URL   string `json:"url"`
}
type News struct {
	Discord struct {
		Name    string `json:"name"`
		Invite  string `json:"invite"`
		Members int    `json:"members"`
		Online  int    `json:"online"`
	} `json:"discord"`
	Bot struct {
		Servers  int `json:"servers"`
		Users    int `json:"users"`
		Commands int `json:"commands"`
	} `json:"bot"`
	Links struct {
		Site      string `json:"site"`
		Dashboard string `json:"dashboard"`
		Add       string `json:"add"`
		Support   string `json:"support"`
	} `json:"links"`
	Items   []NewsItem `json:"news"`
	Updated int64      `json:"updated"`
}

func parseNews(b []byte) *News {
	var n News
	if json.Unmarshal(b, &n) != nil || n.Updated == 0 {
		return nil
	}
	if len(n.Items) > 8 {
		n.Items = n.Items[:8]
	}
	return &n
}

func loadNews(dir string) *News {
	b, err := os.ReadFile(filepath.Join(dir, "news.json"))
	if err != nil {
		return nil
	}
	return parseNews(b)
}

// RefreshNews : relit les actualités (au démarrage, puis toutes les 10 minutes) ; gardées sur le PC pour le hors ligne
func (a *App) RefreshNews(dir string) {
	go func() {
		b, err := fetch(newsURL, 256<<10)
		if err != nil {
			return
		}
		n := parseNews(b)
		if n == nil {
			return
		}
		_ = writeAtomic(filepath.Join(dir, "news.json"), b)
		a.host.Post(func() {
			a.news = n
			a.host.Invalidate()
		})
	}()
}
