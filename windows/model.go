// Contenu de l'appli : le même fichier que le site et l'appli Android (wakey-bot.fr/app/content.json,
// généré par scripts/build-app-data.js) : les cours, les QCM et les guides de jeux.
package main

import (
	"encoding/json"
	"strconv"
	"strings"
	"unicode"
)

// str : texte JSON tolérant (chaîne, nombre ou null)
type str string

func (s *str) UnmarshalJSON(b []byte) error {
	if len(b) > 0 && b[0] == '"' {
		var v string
		if err := json.Unmarshal(b, &v); err != nil {
			return err
		}
		*s = str(v)
		return nil
	}
	if string(b) == "null" {
		*s = ""
		return nil
	}
	*s = str(strings.Trim(string(b), " "))
	return nil
}

type Point struct {
	Title str `json:"title"`
	Text  str `json:"text"`
}

type Topic struct {
	ID      str      `json:"id"`
	Title   str      `json:"title"`
	Section str      `json:"section"`
	Level   int      `json:"level"`
	Tags    []string `json:"tags"`
	Summary str      `json:"summary"`
	Diagram str      `json:"diagram"`
	Points  []Point  `json:"points"`
	Example str      `json:"example"`
	Tip     str      `json:"tip"`
	Related []string `json:"related"`
	subject *Subject
}

type Subject struct {
	Key    str               `json:"key"`
	Group  str               `json:"group"`
	Sub    str               `json:"sub"`
	Label  str               `json:"label"`
	Title  str               `json:"title"`
	Desc   str               `json:"desc"`
	Color  str               `json:"color"`
	Levels map[string]string `json:"levels"`
	Topics []*Topic          `json:"topics"`
}

type Question struct {
	Q   str      `json:"q"`
	O   []string `json:"o"`
	A   int      `json:"a"`
	E   str      `json:"e"`
	See str      `json:"see"`
}

type Mission struct {
	Name  str `json:"name"`
	Where str `json:"where"`
	Body  str `json:"body"`
}

type Mode struct {
	ID            str       `json:"id"`
	Label         str       `json:"label"`
	Short         str       `json:"short"`
	Body          str       `json:"body"`
	Icon          str       `json:"icon"`
	Unit          str       `json:"unit"`
	MissionsTitle str       `json:"missionsTitle"`
	Missions      []Mission `json:"missions"`
	Maps          []string  `json:"maps"`
}

type Store struct {
	Where str `json:"where"`
	Price str `json:"price"`
	Note  str `json:"note"`
}

type Game struct {
	Slug       str      `json:"slug"`
	Title      str      `json:"title"`
	Short      str      `json:"short"`
	Year       str      `json:"year"`
	YearShown  str      `json:"yearShown"`
	Released   str      `json:"released"`
	Studio     str      `json:"studio"`
	Series     str      `json:"series"`
	Era        str      `json:"era"`
	Platforms  str      `json:"platforms"`
	Tagline    str      `json:"tagline"`
	Intro      str      `json:"intro"`
	Essentials []string `json:"essentials"`
	Modes      []Mode   `json:"modes"`
	Stores     []Store  `json:"stores"`
}

func (g *Game) year() string {
	if g.YearShown != "" {
		return string(g.YearShown)
	}
	return string(g.Year)
}
func (g *Game) mode(id string) *Mode {
	for i := range g.Modes {
		if string(g.Modes[i].ID) == id {
			return &g.Modes[i]
		}
	}
	return nil
}

type MapCard struct {
	ID         str        `json:"id"`
	Game       str        `json:"game"`
	Name       str        `json:"name"`
	When       str        `json:"when"`
	Facts      [][]string `json:"facts"`
	Intro      str        `json:"intro"`
	Body       str        `json:"body"`
	QuestTitle str        `json:"questTitle"`
	Quest      str        `json:"quest"`
}

type Series struct {
	Label str `json:"label"`
	Color str `json:"color"`
	Desc  str `json:"desc"`
}

type Guide struct {
	Key      str                 `json:"key"`
	Name     str                 `json:"name"`
	Slug     str                 `json:"slug"`
	Prefix   str                 `json:"prefix"`
	URL      str                 `json:"url"`
	Lead     str                 `json:"lead"`
	Series   map[string]Series   `json:"series"`
	Glossary [][]string          `json:"glossary"`
	Games    []*Game             `json:"games"`
	Maps     map[string]*MapCard `json:"maps"`
}

func (g *Guide) game(slug string) *Game {
	for _, x := range g.Games {
		if string(x.Slug) == slug {
			return x
		}
	}
	return nil
}

// seriesOrder : les séries dans l'ordre où leurs jeux apparaissent
func (g *Guide) seriesOrder() []string {
	var out []string
	seen := map[string]bool{}
	for _, x := range g.Games {
		k := string(x.Series)
		if _, ok := g.Series[k]; ok && !seen[k] {
			seen[k] = true
			out = append(out, k)
		}
	}
	return out
}

type Content struct {
	V        int                    `json:"v"`
	Built    str                    `json:"built"`
	Hash     str                    `json:"hash"`
	Subjects []*Subject             `json:"subjects"`
	QCM      map[string][]*Question `json:"qcm"`
	Guides   []*Guide               `json:"guides"`
	topics   int
}

func parseContent(b []byte) (*Content, error) {
	var c Content
	if err := json.Unmarshal(b, &c); err != nil {
		return nil, err
	}
	for _, s := range c.Subjects {
		for _, t := range s.Topics {
			t.subject = s
		}
		c.topics += len(s.Topics)
	}
	return &c, nil
}

func (c *Content) subject(key string) *Subject {
	for _, s := range c.Subjects {
		if string(s.Key) == key {
			return s
		}
	}
	return nil
}
func (c *Content) topic(subject, id string) *Topic {
	if s := c.subject(subject); s != nil {
		for _, t := range s.Topics {
			if string(t.ID) == id {
				return t
			}
		}
	}
	return nil
}
func (c *Content) guide(key string) *Guide {
	for _, g := range c.Guides {
		if string(g.Key) == key || string(g.Prefix) == key {
			return g
		}
	}
	return nil
}
func (c *Content) questions() int {
	n := 0
	for _, q := range c.QCM {
		n += len(q)
	}
	return n
}
func (c *Content) games() int {
	n := 0
	for _, g := range c.Guides {
		n += len(g.Games)
	}
	return n
}

// couleur « #3b82f6 » → Color opaque
func hexColor(s string, def Color) Color {
	s = strings.TrimPrefix(strings.TrimSpace(s), "#")
	if len(s) == 3 {
		s = string([]byte{s[0], s[0], s[1], s[1], s[2], s[2]})
	}
	v, err := strconv.ParseUint(s, 16, 32)
	if err != nil || len(s) != 6 {
		return def
	}
	return Color(0xFF000000 | uint32(v))
}

// noIcon : « 🌐 Réseau » → « Réseau » (les émojis en couleur ne passent pas dans GDI+ ; la couleur de la matière les remplace)
func noIcon(s string) string {
	s = strings.TrimSpace(s)
	if i := strings.IndexByte(s, ' '); i > 0 {
		head := s[:i]
		letters := false
		for _, r := range head {
			if unicode.IsLetter(r) || unicode.IsDigit(r) {
				letters = true
				break
			}
		}
		if !letters {
			return strings.TrimSpace(s[i+1:])
		}
	}
	return s
}

// noEmoji : retire les émojis restants d'un texte (pictogrammes, drapeaux, sélecteurs de variante)
func noEmoji(s string) string {
	if !hasEmoji(s) {
		return s
	}
	var b strings.Builder
	for _, r := range s {
		if isEmoji(r) {
			continue
		}
		b.WriteRune(r)
	}
	return strings.Join(strings.Fields(b.String()), " ")
}
func isEmoji(r rune) bool {
	return r >= 0x1F000 && r <= 0x1FAFF || r >= 0x2600 && r <= 0x27BF || r == 0xFE0F || r == 0x200D || r >= 0x1F1E6 && r <= 0x1F1FF || r == 0x2B50 || r == 0x2B55 || r == 0x23F1 || r == 0x23F0 || r == 0x231B
}
func hasEmoji(s string) bool {
	for _, r := range s {
		if isEmoji(r) {
			return true
		}
	}
	return false
}

var groupNames = []struct{ key, sub, name, desc string }{
	{"tech", "", "Informatique", "Réseau, système, sécurité, programmation, matériel"},
	{"lycee", "", "Lycée", "Le tronc commun, de la seconde à la terminale"},
	{"lycee", "spe", "Spécialités du lycée", "Les enseignements de spécialité"},
	{"langues", "", "Langues", "Espagnol, allemand"},
	{"college", "", "Collège", "Du collège au brevet"},
	{"techno", "", "Bac technologique", "STMG, STI2D, ST2S, STL et les autres séries"},
	{"pro", "", "Bac professionnel", "Les matières des filières pro"},
	{"sup", "", "Supérieur", "Réussir après le bac"},
}
