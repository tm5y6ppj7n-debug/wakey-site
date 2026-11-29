// Texte enrichi des cours et des guides (le même mini-format que le site et l'appli Android) :
// en ligne **gras**, *italique*, `code`, [lien](cible) ; en blocs ### titres, listes, « terme :: explication »,
// encadrés (> note, >+ astuce, >! attention) et blocs repliés (?? titre … ??).
package main

import (
	"regexp"
	"strings"
	"unicode"
)

type style int

const (
	sPlain style = iota
	sBold
	sItalic
	sCode
	sLink
)

type span struct {
	text string
	st   style
	link string
}

func isWord(r byte) bool {
	return r == '_' || r >= '0' && r <= '9' || r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= 0x80
}

// inline : découpe un texte en morceaux de style
func inline(s string) []span {
	var out []span
	var cur strings.Builder
	flush := func() {
		if cur.Len() > 0 {
			out = append(out, span{text: cur.String()})
			cur.Reset()
		}
	}
	for i := 0; i < len(s); {
		c := s[i]
		switch {
		case c == '`':
			if j := strings.IndexByte(s[i+1:], '`'); j > 0 {
				flush()
				out = append(out, span{text: s[i+1 : i+1+j], st: sCode})
				i += j + 2
				continue
			}
		case c == '*' && i+1 < len(s) && s[i+1] == '*':
			if j := strings.Index(s[i+2:], "**"); j > 0 && !strings.Contains(s[i+2:i+2+j], "*") {
				flush()
				out = append(out, span{text: s[i+2 : i+2+j], st: sBold})
				i += j + 4
				continue
			}
		case c == '*' && (i == 0 || !isWord(s[i-1]) && s[i-1] != '*'):
			if j := strings.IndexByte(s[i+1:], '*'); j > 0 {
				body := s[i+1 : i+1+j]
				if !strings.Contains(body, "\n") && (i+2+j >= len(s) || s[i+2+j] != '*') {
					flush()
					out = append(out, span{text: body, st: sItalic})
					i += j + 2
					continue
				}
			}
		case c == '[':
			if j := strings.Index(s[i:], "]("); j > 1 {
				if k := strings.IndexByte(s[i+j+2:], ')'); k > 0 {
					target := s[i+j+2 : i+j+2+k]
					if !strings.ContainsAny(target, " \t\n") && !strings.Contains(s[i+1:i+j], "]") {
						flush()
						out = append(out, span{text: s[i+1 : i+j], st: sLink, link: target})
						i += j + 3 + k
						continue
					}
				}
			}
		}
		cur.WriteByte(c)
		i++
	}
	flush()
	return out
}

var linkRe = regexp.MustCompile(`\[([^\]]+)\]\([^)]+\)`)

// plain : le texte sans balises (titres, aperçus d'une ligne, recherche)
func plain(s string) string {
	s = linkRe.ReplaceAllString(s, "$1")
	s = strings.NewReplacer("**", "", "`", "").Replace(s)
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		if s[i] == '*' && (i == 0 || !isWord(s[i-1])) || s[i] == '*' && (i+1 >= len(s) || !isWord(s[i+1])) {
			continue
		}
		b.WriteByte(s[i])
	}
	return strings.Join(strings.Fields(b.String()), " ")
}

/* ---------- blocs ---------- */

type blockKind int

const (
	bPara blockKind = iota
	bHead
	bItems
	bDefs
	bCallout
	bSpoiler
)

type item struct {
	text  string
	depth int
}

type block struct {
	kind    blockKind
	text    string // paragraphe, titre, encadré, titre du bloc replié
	level   int    // titre : 3 ou 4
	items   []item
	ordered bool
	defs    [][2]string
	call    string // note, tip, warn
	sub     []block
}

var (
	reUl     = regexp.MustCompile(`^\s*- `)
	reOl     = regexp.MustCompile(`^\s*\d+\. `)
	reIndent = regexp.MustCompile(`^\s{2,}`)
	reDefNot = regexp.MustCompile(`^\s*(- |\d+\. |>|#|\?\?)`)
	reCall   = regexp.MustCompile(`^>[+!]?( |$)`)
	reHead   = regexp.MustCompile(`^####? `)
	reSpoil  = regexp.MustCompile(`^\?\? \S`)
	reMark   = regexp.MustCompile(`^(- |\d+\. )`)
	reCallPf = regexp.MustCompile(`^>[+!]?\s?`)
)

func isUl(l string) bool  { return reUl.MatchString(l) }
func isOl(l string) bool  { return reOl.MatchString(l) }
func isDef(l string) bool { return strings.Contains(l, " :: ") && !reDefNot.MatchString(l) }
func starts(l string) bool {
	return isUl(l) || isOl(l) || isDef(l) || reCall.MatchString(l) || reHead.MatchString(l) || reSpoil.MatchString(l)
}

func parseBlocks(src string) []block {
	lines := strings.Split(strings.ReplaceAll(src, "\r", ""), "\n")
	var out []block
	for i := 0; i < len(lines); {
		l := lines[i]
		switch {
		case strings.TrimSpace(l) == "" || strings.TrimSpace(l) == "@cartes":
			i++
		case reHead.MatchString(l):
			lv := 3
			if strings.HasPrefix(l, "####") {
				lv = 4
			}
			out = append(out, block{kind: bHead, text: strings.TrimSpace(strings.TrimLeft(l, "#")), level: lv})
			i++
		case reSpoil.MatchString(l):
			title := strings.TrimSpace(strings.TrimPrefix(l, "??"))
			var body []string
			i++
			for i < len(lines) && strings.TrimSpace(lines[i]) != "??" {
				body = append(body, lines[i])
				i++
			}
			i++
			out = append(out, block{kind: bSpoiler, text: title, sub: parseBlocks(strings.Join(body, "\n"))})
		case reCall.MatchString(l):
			kind := "note"
			if strings.HasPrefix(l, ">+") {
				kind = "tip"
			} else if strings.HasPrefix(l, ">!") {
				kind = "warn"
			}
			var parts []string
			for i < len(lines) && reCall.MatchString(lines[i]) && strings.HasPrefix(lines[i], ">+") == (kind == "tip") && strings.HasPrefix(lines[i], ">!") == (kind == "warn") {
				parts = append(parts, reCallPf.ReplaceAllString(lines[i], ""))
				i++
			}
			out = append(out, block{kind: bCallout, call: kind, text: strings.Join(parts, "\n")})
		case isUl(l) || isOl(l):
			ordered := isOl(l) && !reIndent.MatchString(l)
			var items []item
			same := func(x string) bool {
				if reIndent.MatchString(x) {
					return true
				}
				if ordered {
					return isOl(x)
				}
				return isUl(x)
			}
			for i < len(lines) {
				x := lines[i]
				listLine := (isUl(x) || isOl(x)) && same(x)
				cont := strings.TrimSpace(x) != "" && !starts(x) && len(items) > 0 && strings.HasPrefix(x, "  ")
				if !listLine && !cont {
					break
				}
				if !isUl(x) && !isOl(x) {
					items[len(items)-1].text += " " + strings.TrimSpace(x)
				} else {
					d := 0
					if reIndent.MatchString(x) {
						d = 1
					}
					items = append(items, item{reMark.ReplaceAllString(strings.TrimSpace(x), ""), d})
				}
				i++
			}
			out = append(out, block{kind: bItems, items: items, ordered: ordered})
		case isDef(l):
			var defs [][2]string
			for i < len(lines) && isDef(lines[i]) {
				p := strings.SplitN(lines[i], " :: ", 2)
				defs = append(defs, [2]string{strings.TrimSpace(p[0]), strings.TrimSpace(p[1])})
				i++
			}
			out = append(out, block{kind: bDefs, defs: defs})
		default:
			var parts []string
			for i < len(lines) && strings.TrimSpace(lines[i]) != "" && !starts(lines[i]) && strings.TrimSpace(lines[i]) != "@cartes" {
				parts = append(parts, strings.TrimSpace(lines[i]))
				i++
			}
			out = append(out, block{kind: bPara, text: strings.Join(parts, " ")})
		}
	}
	return out
}

// words : texte → mots (les espaces restent collés au mot qui précède)
func words(s string) []string {
	var out []string
	start := 0
	inSpace := false
	for i, r := range s {
		sp := unicode.IsSpace(r) && r != 0xA0 && r != 0x202F
		if !sp && inSpace {
			out = append(out, s[start:i])
			start = i
		}
		inSpace = sp
	}
	if start < len(s) {
		out = append(out, s[start:])
	}
	return out
}
