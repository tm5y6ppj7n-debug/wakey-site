// La politique en France : les mêmes données que wakey-bot.fr/politique/ et l'appli Android
// (présentation neutre : même grille pour chaque parti, faits datés et sourcés, partis par nombre de députés).
package main

import (
	"strconv"
	"strings"
)

// jourFr : « 2026-12-13 » → « 13 décembre 2026 »
func jourFr(iso string) string {
	p := strings.Split(iso, "-")
	if len(p) != 3 {
		return iso
	}
	m, err1 := strconv.Atoi(p[1])
	d, err2 := strconv.Atoi(p[2])
	if err1 != nil || err2 != nil || m < 1 || m > 12 {
		return iso
	}
	day := itoa(d)
	if d == 1 {
		day = "1er"
	}
	return day + " " + frMonths[m-1] + " " + p[0]
}

func pct(s string) string {
	v, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return s
	}
	return strings.Replace(strconv.FormatFloat(v, 'f', -1, 64), ".", ",", 1) + " %"
}

func (a *App) today() string { return a.now().Format("2006-01-02") }

func (a *App) pagePolitique(d *Doc) {
	p := a.data.Politique
	d.H1("La politique en France")
	if p == nil {
		d.Empty("Ces données arrivent avec la prochaine mise à jour du contenu.")
		return
	}
	d.Lead("Les partis, leurs programmes pour 2027, l'Assemblée et le calendrier de la présidentielle. Présentation neutre : la même grille pour chaque parti, des faits datés. Données au " + jourFr(string(p.Maj)) + ".")
	d.Gap(18)
	d.Buttons(btnItem{icOpen, "Tout voir sur le site (votes, amendements, sources)", btnLine, func() { a.host.OpenURL(string(p.URL)) }})

	d.H2("Qui gouverne")
	facts := [][2]string{
		{"Président", cell(p.President, 0) + ", depuis " + cell(p.President, 1) + ". " + cell(p.President, 2)},
		{"Premier ministre", cell(p.Premier, 0) + ", depuis le " + cell(p.Premier, 1) + " (gouvernement " + cell(p.Premier, 2) + ")"},
	}
	for _, s := range p.Soutiens {
		facts = append(facts, [2]string{cell(s, 0), cell(s, 1)})
	}
	d.Facts(facts)

	if len(p.Actu) > 0 {
		d.H2("Les dernières nouvelles")
		var f [][2]string
		for _, x := range p.Actu {
			f = append(f, [2]string{cell(x, 0), cell(x, 1)})
		}
		d.Facts(f)
	}

	now := a.today()
	var cal [][2]string
	for _, x := range p.Calendrier {
		if cell(x, 0) >= now {
			cal = append(cal, [2]string{jourFr(cell(x, 0)), "**" + cell(x, 2) + "** · " + cell(x, 1)})
		}
	}
	if len(cal) > 0 {
		d.H2("À venir")
		d.Facts(cal)
	}

	d.H2("Les partis, par nombre de députés")
	for _, x := range p.Partis {
		id := string(x.ID)
		d.Row(Row{Title: string(x.Nom), Sub: string(x.Famille) + " · " + string(x.Candidat), Badge: string(x.Sigle), BadgeCol: th.Violet, Mark: th.Violet},
			func() { a.Go(route{page: "parti", a: id}) })
	}

	if len(p.Sondage.Lignes) > 0 {
		d.H2("Sondage de référence")
		d.Lead(string(p.Sondage.Titre))
		d.Gap(10)
		var f [][2]string
		for _, l := range p.Sondage.Lignes {
			v := pct(cell(l, 1))
			if cell(l, 1) != cell(l, 2) {
				v = pct(cell(l, 1)) + " à " + pct(cell(l, 2))
			}
			f = append(f, [2]string{cell(l, 0), v})
		}
		d.Facts(f)
		d.Gap(8)
		d.Rich(string(p.Sondage.Note), a.f(14), th.Muted)
		if p.Sondage.Dernier != "" {
			d.Gap(8)
			d.Rich(string(p.Sondage.Dernier), a.f(14), th.Muted)
		}
	}

	d.H2("Assemblée nationale : " + itoa(p.Assemblee.Total) + " députés, majorité à " + itoa(p.Assemblee.Majorite))
	var g [][2]string
	for _, x := range p.Assemblee.Groupes {
		g = append(g, [2]string{cell(x, 0) + " · " + cell(x, 2), "**" + cell(x, 1) + "** : " + cell(x, 3)})
	}
	d.Facts(g)
	if p.Censures != "" {
		d.Gap(10)
		d.Rich(string(p.Censures), a.f(14.5), th.Body)
	}

	if len(p.Autres) > 0 {
		d.H2("Les autres candidats déclarés")
		var names []string
		for _, x := range p.Autres {
			names = append(names, cell(x, 0)+" ("+cell(x, 1)+")")
		}
		d.Rich(strings.Join(names, " · "), a.f(14.5), th.Body)
	}
}

func (a *App) pageParti(d *Doc, id string) {
	x := a.data.Politique.parti(id)
	if x == nil {
		d.Empty("Ce parti n'est plus dans les données.")
		return
	}
	d.H1(string(x.Nom))
	d.Lead(string(x.Sigle) + " · " + string(x.Famille))
	d.Gap(18)
	d.Box("Présidentielle 2027", th.Violet, func() {
		cand := string(x.Candidat)
		if x.Statut != "" {
			cand += " : " + string(x.Statut)
		}
		d.Rich("**"+cand+"**", a.f(15.5), th.Text)
		if x.Sondage != "" {
			d.Gap(4)
			d.Rich("Intentions de vote : "+string(x.Sondage), a.f(14.5), th.Body)
		}
		if x.Note != "" {
			d.Gap(8)
			d.Rich(string(x.Note), a.f(14), th.Muted)
		}
	})

	d.H2("En bref")
	var f [][2]string
	for _, kv := range [][2]string{
		{"Dirigeant", string(x.Dirigeant)}, {"Fondé en", string(x.Fonde)}, {"Députés rattachés", string(x.Deputes)},
		{"Groupe à l'Assemblée", string(x.GroupeAN)}, {"Sénateurs rattachés", string(x.Senateurs)}, {"Au Sénat", string(x.Senat)},
		{"Aide publique 2026", string(x.Aide)},
	} {
		if kv[1] != "" {
			f = append(f, kv)
		}
	}
	d.Facts(f)

	if len(x.Prog) > 0 || x.ProgNote != "" {
		d.H2("Programme 2027 (mesures annoncées)")
		if x.ProgNote != "" {
			d.Rich(string(x.ProgNote), a.f(14), th.Muted)
			d.Gap(10)
		}
		for _, t := range x.Prog {
			items := t.Items
			d.Box(noIcon(t.Theme), th.Cyan, func() {
				for i, m := range items {
					if i > 0 {
						d.Gap(4)
					}
					d.bullet("•", 0, m, a.f(14.5))
				}
			})
			d.Gap(10)
		}
	}

	if len(x.Histoire) > 0 {
		d.H2("Histoire")
		var h [][2]string
		for _, e := range x.Histoire {
			h = append(h, [2]string{cell(e, 0), cell(e, 1)})
		}
		d.Facts(h)
	}
	if len(x.Resultats) > 0 {
		d.H2("Résultats")
		var r [][2]string
		for _, e := range x.Resultats {
			r = append(r, [2]string{cell(e, 0), cell(e, 1)})
		}
		d.Facts(r)
	}

	now := a.today()
	var ag [][2]string
	for _, e := range x.Agenda {
		if cell(e, 0) >= now {
			what := cell(e, 1)
			if w := cell(e, 2); w != "" {
				what += " · " + w
			}
			ag = append(ag, [2]string{jourFr(cell(e, 0)), what})
		}
	}
	if len(ag) > 0 {
		d.H2("Agenda")
		d.Facts(ag)
	}
	d.Gap(22)
	url := string(x.URL)
	d.Buttons(btnItem{icOpen, "Sa page complète sur le site", btnLine, func() { a.host.OpenURL(url) }})
}
