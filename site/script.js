/* ============ CONFIGURATION : modifie ces valeurs ============ */
const CONFIG = {
  botName: "Wakey",
  clientId: "1566121444931403966",                      // Developer Portal > General Information > Application ID
  permissions: "1099800112214",                              // permissions utiles à Wakey (8 = Administrateur si tu préfères)
  supportInvite: "https://discord.gg/4rT26VksAr",   // lien d'invitation PERMANENT de ton serveur de support
  stats: { servers: 1, users: 100, commands: 61, topics: 288 },// valeurs de secours si l'API est injoignable
  statsApi: "/api/stats"                                    // ex : "https://api.ton-domaine.fr/stats"
};
/* =============================================================== */

const BASE = new URL(".", document.currentScript ? document.currentScript.src : location.href).href;
const VQ = document.currentScript ? new URL(document.currentScript.src).search : "";   // ?v=… posé par le générateur : les fichiers chargés plus tard (data.js, qcm.js) suivent la même version   // racine du site, quelle que soit la page
const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => [...c.querySelectorAll(s)];

const inviteUrl = `https://discord.com/oauth2/authorize?client_id=${CONFIG.clientId}&permissions=${CONFIG.permissions}&scope=bot%20applications.commands`;
$$("[data-invite]").forEach(a => { a.href = inviteUrl; a.target = "_blank"; a.rel = "noopener"; });
$$("[data-support]").forEach(a => { a.href = CONFIG.supportInvite; a.target = "_blank"; a.rel = "noopener"; });
$$("[data-bot-name]").forEach(e => e.textContent = CONFIG.botName);
if ($("#year")) $("#year").textContent = new Date().getFullYear();

const nav = $("#nav");
addEventListener("scroll", () => nav.classList.toggle("scrolled", scrollY > 30), { passive: true });
if ($("#burger")) {
  $("#burger").onclick = () => $("#links").classList.toggle("open");
  $$("#links a").forEach(a => a.addEventListener("click", () => $("#links").classList.remove("open")));
}

/* ============ Données générées par scripts/export-site-data.js (data.js) ============ */
const D = window.WAKEY_DATA || null;
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
/* Recherche : chaque mot saisi doit être le DÉBUT d'un mot du texte (« osi » ne trouve pas « composition »). fields = [[texte, poids], ...] */
function rank(fields, q) {
  const f = fields.map(([t, w]) => [norm(t).split(" "), w]);
  let total = 0;
  for (const word of q.split(" ")) {
    const best = Math.max(0, ...f.map(([words, w]) => (words.some(x => x.startsWith(word)) ? w : 0)));
    if (!best) return 0;
    total += best;
  }
  return total;
}
const bestFirst = list => list.map((x, i) => [x, i]).sort((a, b) => b[0][0] - a[0][0] || a[1] - b[1]).map(([x]) => x.slice(1));
const lvl = (c, l) => (c.levels && c.levels[l]) || "🟢 Débutant";   // « Débutant… » pour la tech, « Seconde / Première / Terminale » au lycée (défini par matière dans data.js)
const GROUP_TITLES = { lycee: "🎓 Révisions de lycée", langues: "🗣️ Langues", pro: "🧰 Métiers", tech: "💻 Informatique" };

/* Construit des éléments sans innerHTML : tout le texte est inséré comme texte (pas d'injection possible) */
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c);
  return e;
}
/* Mini-Markdown des fiches : **gras** et `code` */
function md(text) {
  return String(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/).filter(Boolean).map(p =>
    p.startsWith("**") ? h("b", { text: p.slice(2, -2) }) : p.startsWith("`") ? h("code", { text: p.slice(1, -1) }) : p);
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* repli ci-dessous */ }
  const t = h("textarea", { style: "position:fixed;opacity:0" }); t.value = text; document.body.append(t); t.select();
  let ok = false; try { ok = document.execCommand("copy"); } catch { /* ignoré */ }
  t.remove(); return ok;
}
const copyButton = text => h("button", { class: "copy", type: "button", onclick: async e => {
  const b = e.currentTarget, ok = await copyText(text); b.textContent = ok ? "Copié ✓" : "Ctrl+C"; setTimeout(() => (b.textContent = "Copier"), 1600);
} }, "Copier");

if (D) $$("[data-fill]").forEach(e => { if (D[e.dataset.fill] != null) e.textContent = D[e.dataset.fill]; });

/* ---------- Commandes : groupe > catégorie, recherche, badges de permission ---------- */
function initCommands() {
  const box = $("#cmdList"), tabs = $("#tabs"), groupsEl = $("#groups"), search = $("#cmdSearch"), info = $("#cmdInfo");
  if (!box) return;
  if (!D) { box.textContent = "La liste n'a pas pu être chargée. Tapez /help dans Discord pour voir les commandes."; return; }
  let gi = 0, ci = 0, q = "";

  const argsText = a => a.split(" ").filter(Boolean).map(t => (t.endsWith("?") ? `[${t.slice(0, -1)}]` : `<${t}>`)).join(" ");
  const tip = c => [c.perm && `Permission requise pour vous : ${c.perm}`, c.bot && `Permission requise pour Wakey : ${c.bot}`].filter(Boolean).join(" · ") || null;
  const row = (c, i, catLabel) => h("div", { class: "cmd", style: `animation-delay:${Math.min(i, 12) * 35}ms`, title: tip(c) },
    h("code", { text: c.name }),
    h("div", { class: "cmd-body" },
      h("span", { text: c.desc }),
      c.args && h("small", { class: "args", text: argsText(c.args) }),
      (c.perm || c.voice || catLabel) && h("div", { class: "pills" },
        c.perm && h("span", { class: "pill perm", text: `🔒 ${c.perm}` }),
        c.voice && h("span", { class: "pill", text: "🔊 Salon vocal" }),
        catLabel && h("span", { class: "pill cat", text: catLabel }))));

  function render() {
    const searching = q !== "", g = D.groups[gi];
    groupsEl.classList.toggle("hidden", searching); tabs.classList.toggle("hidden", searching);
    groupsEl.replaceChildren(...D.groups.map((x, i) => h("button", { class: "tab" + (i === gi ? " active" : ""), type: "button",
      onclick: () => { gi = i; ci = 0; render(); } }, x.label)));
    tabs.replaceChildren(...g.categories.map((c, i) => h("button", { class: "tab" + (i === ci ? " active" : ""), type: "button",
      onclick: () => { ci = i; render(); } }, `${c.label} · ${c.commands.length}`)));

    if (searching) {
      const found = bestFirst(D.groups.flatMap(gr => gr.categories.flatMap(c => c.commands
        .map(x => [rank([[x.name, 3], [x.desc, 2], [x.args, 1], [x.perm, 1]], q), x, c.label]).filter(r => r[0] > 0))));
      info.textContent = found.length ? `${found.length} résultat${found.length > 1 ? "s" : ""}` : "Aucune commande ne correspond.";
      box.replaceChildren(...found.map(([x, label], i) => row(x, i, label)));
    } else {
      info.textContent = g.desc;
      box.replaceChildren(...g.categories[ci].commands.map((x, i) => row(x, i)));
    }
  }
  search.addEventListener("input", () => { q = norm(search.value); render(); });
  render();
}
initCommands();

/* ---------- Cours : matière > chapitre > sujet, recherche, fiche ---------- */
function initCourses() {
  const subjects = $("#subjects"), list = $("#courseList"), detail = $("#courseDetail"), search = $("#courseSearch"), info = $("#courseInfo");
  if (!subjects) return;
  if (!D) { list.textContent = "Les cours n'ont pas pu être chargés. Tapez /apprendre dans Discord."; return; }
  const first = D.courses.find(c => c.group === "lycee") || D.courses[0];
  let cat = first, sel = first.sections[0].topics[0].id, q = "";
  const topicsOf = c => c.sections.flatMap(s => s.topics);
  const find = (c, id) => topicsOf(c).find(t => t.id === id);

  const chip = (c, t, withSubject) => h("button", { class: "chip" + (c === cat && t.id === sel ? " active" : ""), type: "button", style: `--sc:${c.color}`,
    onclick: () => { cat = c; sel = t.id; render(); if (innerWidth <= 900) detail.scrollIntoView({ behavior: "smooth", block: "nearest" }); } },
    withSubject ? `${c.label.split(" ")[0]} ` : "", `${lvl(c, t.level).split(" ")[0]} ${t.title}`);

  function renderDetail() {
    const t = find(cat, sel);
    if (!t) { detail.replaceChildren(); return; }
    const command = `/${cat.id} sujet:${t.id}`;
    detail.replaceChildren(h("aside", { class: "detail", style: `--sc:${cat.color}` },
      h("span", { class: "lvl", text: `${cat.label} · ${lvl(cat, t.level)}` }),
      h("h3", { text: t.title }),
      h("p", {}, md(t.summary)),
      t.tags.length > 0 && h("div", { class: "tags" }, t.tags.slice(0, 6).map(x => h("span", { text: x }))),
      h("div", { class: "cmdline" }, h("code", { text: command }), copyButton(command)),
      t.url && h("p", {}, h("a", { class: "btn primary", href: t.url }, "📖 Lire la fiche complète")),
      h("p", { class: "sm muted", text: "Dans Discord, la fiche complète s'affiche avec les points clés, un exemple, un « à retenir » et des boutons vers les sujets liés." })));
  }

  function render() {
    const subjectBtn = c => h("button", { class: "subject" + (c === cat && !q ? " active" : ""), type: "button", style: `--sc:${c.color}`,
      onclick: () => { cat = c; sel = topicsOf(c)[0].id; q = ""; search.value = ""; render(); } },
      h("span", { class: "s-top", text: c.label.split(" ")[0] }), h("b", { text: c.label.replace(/^\S+\s/, "") }), h("small", { text: `${c.count} sujets · /${c.id}` }));
    subjects.replaceChildren(...["lycee", "langues", "pro", "tech"].flatMap(g => {
      const cs = D.courses.filter(c => (c.group || "tech") === g);
      return cs.length ? [h("h3", { class: "subj-group", text: `${GROUP_TITLES[g]} · ${cs.reduce((n, c) => n + c.count, 0)} fiches` }), ...cs.map(subjectBtn)] : [];
    }));

    if (q) {
      const found = bestFirst(D.courses.flatMap(c => topicsOf(c)
        .map(t => [rank([[t.title, 4], [t.id, 4], [t.tags.join(" "), 3], [t.summary, 1]], q), c, t]).filter(r => r[0] > 0)));
      info.textContent = found.length ? `${found.length} résultat${found.length > 1 ? "s" : ""} dans toutes les matières` : "";
      if (found.length && !found.some(([c, t]) => c === cat && t.id === sel)) { cat = found[0][0]; sel = found[0][1].id; }
      list.replaceChildren(found.length ? h("div", { class: "chips" }, found.map(([c, t]) => chip(c, t, true))) : h("p", { class: "empty", text: "Aucun sujet ne correspond. Essayez un autre mot-clé (dérivée, mole, Kant, osi, git…)." }));
      if (!found.length) detail.replaceChildren(); else renderDetail();
      return;
    }
    info.textContent = "";
    const levels = [...new Set(topicsOf(cat).map(t => t.level))].sort();
    list.replaceChildren(
      h("div", { class: "course-head" }, h("span", { text: cat.desc }),
        h("div", { class: "cmdline" }, h("code", { text: `/${cat.id}` }), copyButton(`/${cat.id}`), h("span", { class: "sm", text: levels.map(l => lvl(cat, l)).join("  ") }), cat.url && h("a", { class: "sm", href: cat.url, style: "text-decoration:underline" }, "Page de la matière →"))),
      ...cat.sections.flatMap(s => [h("h4", { text: `${s.name} (${s.topics.length})` }), h("div", { class: "chips" }, s.topics.map(t => chip(cat, t, false)))]));
    renderDetail();
  }
  search.addEventListener("input", () => { q = norm(search.value); render(); });
  render();
}
initCourses();

/* Statistiques en direct */
function animateCount(el, to) {
  const t0 = performance.now(), dur = 1600;
  (function step(t) {
    const p = Math.min((t - t0) / dur, 1), v = Math.floor(to * (1 - Math.pow(1 - p, 3)));
    el.textContent = v.toLocaleString("fr-FR") + (p === 1 && to >= 1000 ? "+" : "");
    if (p < 1) requestAnimationFrame(step);
  })(t0);
}
/* Une seule requête à l'API du bot : elle sert aux statistiques ET à la photo de profil (toujours celle du bot sur Discord). */
const avatarImgs = $$("img[data-bot-avatar]");
const botInfo = CONFIG.statsApi && ($(".mini-stats") || avatarImgs.length)
  ? fetch(CONFIG.statsApi, { cache: "no-store" }).then(r => { if (!r.ok) throw 0; return r.json(); })
  : Promise.resolve(null);
botInfo.catch(() => {});                                 // l'erreur est gérée plus bas (statut « indisponible »), pas de bruit dans la console

/* Photo de profil : on n'accepte que les images du CDN de Discord, et on ne remplace l'image du site qu'une fois la nouvelle bien chargée. */
const AVATAR_OK = /^https:\/\/cdn\.discordapp\.com\/(avatars|embed\/avatars)\//;
function setAvatar(url) {
  if (!avatarImgs.length || typeof url !== "string" || !AVATAR_OK.test(url)) return;
  const im = new Image();
  im.onload = () => avatarImgs.forEach(a => { a.src = url; });
  im.src = url;
}
try { setAvatar(localStorage.getItem("wakey.avatar")); } catch {}           // dernière photo connue : pas de clignotement au chargement
botInfo.then(i => {
  if (!i || !i.avatar) return;
  setAvatar(i.avatar);
  try { if (AVATAR_OK.test(i.avatar)) localStorage.setItem("wakey.avatar", i.avatar); } catch {}
}).catch(() => {});

async function initStats() {
  if (!$(".mini-stats")) return;
  let s = CONFIG.stats, online = true;
  if (CONFIG.statsApi) {
    try { s = { ...s, ...(await botInfo) }; }
    catch { online = false; }
  }
  if (D) { s = { ...s, commands: D.commandCount, topics: D.topicCount }; }   // la liste affichée fait foi (la commande cachée /admin n'est pas comptée)
  const badge = $(".badge");
  if (CONFIG.statsApi && !online) { badge.classList.add("off"); $("#statusText").textContent = "Statut indisponible"; }
  const obs = new IntersectionObserver(es => { if (es[0].isIntersecting) { $$("[data-count]").forEach(el => animateCount(el, s[el.dataset.count])); obs.disconnect(); } });
  obs.observe($(".mini-stats"));
}
initStats();

/* Pages de matière : filtre par niveau / classe (les fiches restent toutes dans le HTML : sans JavaScript, tout s'affiche) */
(function () {
  const bar = $("#levelFilter");
  if (!bar) return;
  const cards = $$(".topic-card[data-level]"), secs = $$("section[data-sec]"), btns = $$("[data-level]", bar);
  function apply(level) {
    btns.forEach(b => { const on = b.dataset.level === level; b.classList.toggle("active", on); b.setAttribute("aria-pressed", String(on)); });
    cards.forEach(c => { c.hidden = level !== "all" && c.dataset.level !== level; });
    secs.forEach(s => { const n = $$(".topic-card:not([hidden])", s).length; s.hidden = n === 0; const el = $("[data-sec-count]", s); if (el) el.textContent = `(${n})`; });
  }
  btns.forEach(b => b.addEventListener("click", () => {
    apply(b.dataset.level);
    try { history.replaceState(null, "", b.dataset.level === "all" ? location.pathname : `#niveau-${b.dataset.level}`); } catch { /* ignoré */ }
  }));
  const m = /^#niveau-(\d)$/.exec(location.hash);
  apply(m && btns.some(b => b.dataset.level === m[1]) ? m[1] : "all");
})();

/* Pages de cours : la fiche courante est centrée dans la liste latérale */
(function () {
  const toc = $(".side .toc"), cur = toc && $("[aria-current]", toc);
  if (cur) toc.scrollTop = cur.offsetTop - toc.clientHeight / 2 + cur.clientHeight / 2;
})();

/* Barre de progression, bouton « retour en haut », copie du code */
(function () {
  const bar = $("#progress"), top = $("#toTop");
  const onScroll = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    if (bar) bar.style.width = (max > 0 ? Math.min(100, scrollY / max * 100) : 0) + "%";
    if (top) top.classList.toggle("show", scrollY > 700);
  };
  addEventListener("scroll", onScroll, { passive: true }); onScroll();
  if (top) top.onclick = () => scrollTo({ top: 0, behavior: "smooth" });
  $$(".prose pre").forEach(pre => {
    const code = pre.textContent;
    pre.append(h("button", { class: "copy-code", type: "button", "aria-label": "Copier le code", onclick: async e => {
      const b = e.currentTarget; b.textContent = (await copyText(code)) ? "Copié ✓" : "Ctrl+C"; setTimeout(() => (b.textContent = "Copier"), 1500);
    } }, "Copier"));
  });
})();


/* ============================================================================================================
 *  Nouveautés d'interface : démo de chat, visite des modules, QCM jouable, recherche rapide, suivi de lecture
 * ============================================================================================================ */
const REDUCED = window.WAKEY_CALME ? window.WAKEY_CALME.reduced : matchMedia("(prefers-reduced-motion: reduce)").matches;
const pause = ms => new Promise(r => setTimeout(r, REDUCED ? 0 : ms));
const pick = a => a[Math.floor(Math.random() * a.length)];
const shuffled = a => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
const plainText = s => String(s || "").replace(/\*\*|`/g, "");
/* Charge un fichier de données (data.js, qcm.js) une seule fois, depuis n'importe quelle page. */
const loading = {};
const loadData = (file, key) => window[key] ? Promise.resolve(window[key])
  : (loading[file] ||= new Promise((res, rej) => { const s = document.createElement("script"); s.src = BASE + file + VQ; s.onload = () => res(window[key]); s.onerror = () => { delete loading[file]; rej(new Error(file)); }; document.head.append(s); }));
function toast(text) {
  $$(".toast").forEach(t => t.remove());
  const t = h("div", { class: "toast", role: "status", text }); document.body.append(t); setTimeout(() => t.remove(), 2200);
}

/* ---------- Démo : une fenêtre Discord où l'on clique de vraies commandes ---------- */
(function () {
  const feed = $("#feed"), composer = $("#composer"), typing = $("#typing"), chips = $$("#chips [data-demo]");
  if (!feed) return;
  const PLACEHOLDER = composer.textContent, USERS = [["Alex", "a1"], ["Marie", "a2"], ["Léa", "a1"], ["Sam", "a2"]];
  let who = 0, busy = false, touched = false;
  const two = n => String(n).padStart(2, "0"), clock = () => { const d = new Date(); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
  const avatar = () => { const i = $("img[data-bot-avatar]"); return i ? i.src : "bot-avatar.png"; };
  const add = el => { feed.append(el); while (feed.children.length > 16) feed.firstElementChild.remove(); feed.scrollTop = feed.scrollHeight; return el; };
  const userMsg = (name, cls, text) => h("div", { class: "msg" }, h("div", { class: `av ${cls}`, text: name[0] }), h("div", {}, h("b", { text: name }), h("small", { text: clock() }), h("p", { class: "slash", text })));
  const botMsg = (...content) => h("div", { class: "msg" }, h("div", { class: "av bot" }, h("img", { src: avatar(), alt: "", width: 40, height: 40 })),
    h("div", {}, h("b", { class: "botn", text: CONFIG.botName }), " ", h("span", { class: "tag", text: "BOT" }), ...content));
  const embed = (kind, title, ...rest) => h("div", { class: `embed ${kind}`.trim() }, h("b", { text: title }), ...rest);
  const setTyping = on => typing.replaceChildren(...(on ? [h("i", {}, h("span"), h("span"), h("span")), `${CONFIG.botName} est en train d'écrire…`] : []));

  const scenes = {
    backup: { cmd: "/backup create", reply: () => embed("ok", "💾 Backup créé", h("p", {}, "backupID : ", h("code", { text: "WK-" + Math.random().toString(16).slice(2, 8).toUpperCase() })), h("p", { class: "sm", text: "12 rôles · 6 catégories · 24 salons + configuration" })) },
    rank: { cmd: "/rank", reply: name => { const lvl = 4 + Math.floor(Math.random() * 15), pct = 25 + Math.floor(Math.random() * 65);
      return embed("", `Niveau de ${name}`, h("p", {}, "Niveau ", h("em", { text: String(lvl) }), " · Rang ", h("em", { text: "#" + (1 + Math.floor(Math.random() * 9)) })), h("div", { class: "xp" }, h("i", { style: `width:${pct}%` }))); } },
    ping: { cmd: "/ping", reply: () => embed("", "🏓 Pong !", h("p", { class: "sm", text: `Latence : ${28 + Math.floor(Math.random() * 40)} ms` })) },
    osi: { cmd: "/reseau sujet:osi", reply: () => {
      const cat = D && D.courses.find(c => c.id === "reseau"), t = cat && cat.sections.flatMap(s => s.topics).find(x => x.id === "osi");
      const title = t ? t.title : "Le modèle OSI (7 couches)", sum = t ? plainText(t.summary) : "Le modèle OSI découpe la communication réseau en 7 couches.";
      return embed("learn", title, h("p", { class: "sm", text: cat && t ? `${cat.label} · ${lvl(cat, t.level)}` : "🌐 Réseau · 🟢 Débutant" }), h("p", { text: sum.length > 150 ? sum.slice(0, 147) + "…" : sum }),
        h("div", { class: "btnrow" }, h("a", { class: "dbtn blurple", href: t ? t.url : "cours/reseau/osi.html" }, "📖 Lire la fiche complète"))); } },
    qcm: { cmd: "/qcm", reply: async () => {
      let Q; try { Q = await loadData("qcm.js", "WAKEY_QCM"); } catch { return embed("warn", "🧪 QCM", h("p", { class: "sm", text: "Les questions n'ont pas pu être chargées." })); }
      const q = pick(Q.q), order = shuffled([0, 1, 2, 3]), L = ["A", "B", "C", "D"], cat = Q.cats[q.c];
      const holder = h("div", { class: "btnrow" }), box = embed("", `🧪 QCM · ${cat.label}`, h("p", { text: q.q }), ...order.map((oi, k) => h("p", { class: "sm", text: `${L[k]}. ${q.o[oi]}` })), holder);
      order.forEach((oi, k) => holder.append(h("button", { class: "dbtn blurple", type: "button", onclick: () => {
        $$("button", holder).forEach((b, j) => { b.disabled = true; b.classList.toggle("right", order[j] === q.a); b.classList.toggle("wrong", j === k && oi !== q.a); });
        const good = oi === q.a;
        add(botMsg(embed(good ? "ok" : "warn", good ? "✅ Bonne réponse !" : `❌ Raté : c'était la ${L[order.indexOf(q.a)]}`, h("p", { class: "sm", text: q.e }), h("p", { class: "sm", text: "Visible par toi seul" }))));
      } }, L[k]))); return box; } },
  };

  async function run(key) {
    if (busy) return; busy = true; chips.forEach(c => (c.disabled = true));
    const sc = scenes[key], [name, cls] = USERS[who++ % USERS.length];
    composer.classList.add("has"); composer.textContent = "";
    for (const ch of sc.cmd) { composer.textContent += ch; await pause(24); }
    await pause(260);
    composer.classList.remove("has"); composer.textContent = PLACEHOLDER;
    add(userMsg(name, cls, sc.cmd)); setTyping(true); await pause(700);
    const content = await sc.reply(name); setTyping(false); add(botMsg(content));
    busy = false; chips.forEach(c => (c.disabled = false));
  }
  chips.forEach(c => c.addEventListener("click", () => { touched = true; run(c.dataset.demo); }));
  feed.scrollTop = feed.scrollHeight;
  // une commande se joue seule, pour montrer comment ça marche (une fois arrivé, si la page s'ouvre sur le décollage)
  const seule = ms => setTimeout(() => { if (!touched && !document.hidden) run("osi"); }, ms);
  if (!REDUCED) { if (window.WAKEY_VOL) addEventListener("wakey:pose", () => seule(700), { once: true }); else seule(2600); }
})();

/* ---------- Visite des modules ---------- */
(function () {
  const root = $("#tour"); if (!root) return;
  const panels = $$(".tour-panel", root), list = $("#tourList");
  const tabs = panels.map((p, i) => {
    const [ico, name, sub] = p.dataset.tour.split("|");
    p.setAttribute("role", "tabpanel"); p.setAttribute("aria-labelledby", `tt-${i}`);
    return h("button", { class: "tour-tab", type: "button", role: "tab", id: `tt-${i}`, "aria-controls": p.id, "aria-selected": "false", tabindex: "-1", onclick: () => select(i) },
      h("span", { class: "i", text: ico }), h("span", {}, h("b", { text: name }), h("small", { text: sub })));
  });
  list.replaceChildren(...tabs);
  function select(i, focus) {
    tabs.forEach((t, k) => { t.setAttribute("aria-selected", String(k === i)); t.tabIndex = k === i ? 0 : -1; panels[k].hidden = k !== i; });
    if (focus) tabs[i].focus();
    if (innerWidth <= 1000 && focus !== undefined) tabs[i].scrollIntoView({ block: "nearest", inline: "center" });
  }
  list.addEventListener("keydown", e => {
    const focused = tabs.indexOf(document.activeElement), cur = focused >= 0 ? focused : tabs.findIndex(t => t.getAttribute("aria-selected") === "true"), n = tabs.length;
    const next = { ArrowDown: (cur + 1) % n, ArrowRight: (cur + 1) % n, ArrowUp: (cur + n - 1) % n, ArrowLeft: (cur + n - 1) % n, Home: 0, End: n - 1 }[e.key];
    if (next != null) { e.preventDefault(); select(next, true); }
  });
  select(0);

  /* petites interactions dans les maquettes */
  const roleOut = $("#roleOut");
  $$("#roleDemo [data-role]").forEach(b => b.addEventListener("click", () => {
    const on = b.getAttribute("aria-pressed") !== "true"; b.setAttribute("aria-pressed", String(on)); b.classList.toggle("on", on);
    roleOut.textContent = on ? `↳ Rôle « ${b.dataset.role} » ajouté. Vous voyez maintenant ses salons.` : `↳ Rôle « ${b.dataset.role} » retiré.`;
  }));

  const opts = $$("#pollDemo .opt"), votes = [5, 3, 2]; let mine = -1;
  const drawPoll = () => {
    const total = votes.reduce((a, b) => a + b, 0) + (mine >= 0 ? 1 : 0);
    opts.forEach((o, k) => { const n = votes[k] + (k === mine ? 1 : 0), pct = Math.round(n / total * 100); $("i", o).style.width = pct + "%"; $(".pct", o).textContent = `${pct} %`; o.classList.toggle("voted", k === mine); });
    $("#pollOut").textContent = mine >= 0 ? `Vote enregistré : ${total} votes. Cliquez une autre option pour changer.` : "Cliquez pour voter : les résultats se mettent à jour.";
  };
  opts.forEach((o, k) => o.addEventListener("click", () => { mine = k; drawPoll(); })); if (opts.length) drawPoll();

  const out = $("#gameOut"), title = $("#gameTitle");
  const say = (t, text) => { title.textContent = t; out.textContent = text; };
  const BALL = ["Oui, sans aucun doute.", "Plutôt oui.", "Les signes disent oui.", "Redemande plus tard.", "Mieux vaut ne pas te le dire.", "Peu probable.", "Ma réponse est non."];
  if ($("#ball")) {
    $("#ball").addEventListener("click", () => say("🎱 La boule magique répond", pick(BALL)));
    $("#coin").addEventListener("click", () => say("🪙 Pile ou face", Math.random() < .5 ? "Pile !" : "Face !"));
    $("#dice").addEventListener("click", async () => { for (let k = 0; k < 6; k++) { say("🎲 Le dé roule…", String(1 + Math.floor(Math.random() * 6))); await pause(70); } say("🎲 Le dé s'arrête sur", String(1 + Math.floor(Math.random() * 6))); });
  }

  /* « Selon vos permissions » : construit avec la vraie liste des commandes */
  const set = $("#permSet"), plist = $("#permList"), pcount = $("#permCount");
  if (set && D) {
    const all = D.groups.flatMap(g => g.categories.flatMap(c => c.commands)), byName = Object.fromEntries(all.map(c => [c.name, c]));
    const MOD = new Set(["Bannir des membres", "Expulser des membres", "Exclure temporairement des membres", "Gérer les messages", "Gérer les salons"]);
    const SHOW = { member: ["/help", "/rank", "/play", "/qcm", "/apprendre"], mod: ["/ban", "/kick", "/mute", "/clear", "/lock"], admin: ["/config view", "/backup create", "/ticket setup", "/rolebutton"] };
    const allowed = { member: c => !c.perm, mod: c => !c.perm || MOD.has(c.perm), admin: () => true };
    const draw = who => {
      const names = who === "member" ? SHOW.member : who === "mod" ? [...SHOW.member, ...SHOW.mod] : [...SHOW.member, ...SHOW.mod, ...SHOW.admin];
      plist.replaceChildren(...names.filter(n => byName[n]).map((n, i) => h("div", { class: "cmdrow", style: `animation-delay:${i * 25}ms`, title: byName[n].desc }, h("code", { text: n }), byName[n].perm && h("span", { class: "lock", text: `🔒 ${byName[n].perm}` }))));
      const n = all.filter(allowed[who]).length;
      pcount.textContent = who === "member" ? `Un membre voit ${n} commandes sur ${all.length} (sous-commandes comprises).` : who === "mod" ? `Un modérateur en voit ${n} : celles de tous, plus la modération.` : `Un administrateur voit les ${n} : configuration, backups et tickets compris.`;
    };
    $$("[data-p]", set).forEach(b => b.addEventListener("click", () => { $$("[data-p]", set).forEach(x => x.classList.toggle("active", x === b)); draw(b.dataset.p); }));
    draw("member");
  }
})();

/* ---------- QCM jouable ---------- */
(function () {
  const card = $("#qcmCard"), subj = $("#qcmSubjects"); if (!card) return;
  const L = ["A", "B", "C", "D"], recent = [];
  let Q = null, cat = -1, cur = null, answered = false, st = { ok: 0, n: 0, streak: 0 };

  function chips() {
    subj.replaceChildren(h("button", { class: "chip" + (cat < 0 ? " active" : ""), type: "button", onclick: () => { cat = -1; chips(); next(); } }, "🎲 Toutes les matières"),
      ...Q.cats.map((c, i) => h("button", { class: "chip" + (cat === i ? " active" : ""), type: "button", style: `--sc:${c.color}`, onclick: () => { cat = i; chips(); next(); } }, c.label)));
  }
  function next() {
    const pool = Q.q.map((q, i) => [q, i]).filter(([q, i]) => (cat < 0 || q.c === cat) && !recent.includes(i));
    const [q, i] = pick(pool.length ? pool : Q.q.map((q, i) => [q, i]).filter(([q]) => cat < 0 || q.c === cat));
    recent.push(i); if (recent.length > 12) recent.shift();
    cur = { q, order: shuffled(q.o.map((_, k) => k)) }; answered = false; draw();
  }
  function draw(picked) {
    const { q, order } = cur, c = Q.cats[q.c], good = picked != null && order[picked] === q.a;
    card.style.setProperty("--sc", c.color);
    card.replaceChildren(...[
      h("div", { class: "qcm-top" }, h("span", { text: c.label }), h("span", { class: "sc" }, h("span", { text: `✓ ${st.ok}/${st.n}` }), st.streak > 1 && h("span", { text: `🔥 ${st.streak} d'affilée` }))),
      h("p", { class: "qcm-q", text: q.q }),
      h("div", { class: "qcm-opts" }, order.map((oi, k) => h("button", { type: "button", disabled: answered || null, class: "qopt" + (answered ? (oi === q.a ? " right" : k === picked ? " wrong" : " dim") : ""), onclick: () => answer(k) },
        h("span", { class: "l", text: L[k] }), h("span", { text: q.o[oi] })))),
      answered && h("div", { class: "qcm-fb" + (good ? "" : " bad") }, h("b", { text: good ? "Bonne réponse !" : `Raté : la bonne réponse est la ${L[order.indexOf(q.a)]}.` }), h("p", { text: q.e })),
      h("div", { class: "qcm-actions" }, answered && h("button", { class: "btn primary", type: "button", id: "qNext", onclick: next }, "Question suivante"),
        answered && q.u && h("a", { class: "btn ghost", href: q.u }, "Réviser la fiche"))].filter(Boolean));
    const nb = $("#qNext"); if (nb) nb.focus({ preventScroll: true });
  }
  function answer(k) {
    if (answered) return; answered = true; st.n++;
    if (cur.order[k] === cur.q.a) { st.ok++; st.streak++; } else st.streak = 0;
    draw(k);
  }
  addEventListener("keydown", e => {                     // A B C D ou 1 2 3 4 quand le QCM est à l'écran
    if (!Q || answered || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
    const r = card.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return;
    const k = "abcd1234".indexOf(e.key.toLowerCase()); if (k >= 0 && k % 4 < cur.order.length) answer(k % 4);
  });
  async function start() {
    try { Q = await loadData("qcm.js", "WAKEY_QCM"); } catch { card.replaceChildren(h("p", { class: "muted", text: "Les questions n'ont pas pu être chargées. Tapez /qcm dans Discord." })); return; }
    chips(); next();
  }
  const io = new IntersectionObserver(es => { if (es[0].isIntersecting) { io.disconnect(); start(); } }, { rootMargin: "500px" });
  io.observe(card);
})();

/* ---------- Recherche rapide : Ctrl K (ou /) sur toutes les pages ---------- */
(function () {
  let root = null, input, listEl, items = [], sel = 0, last = null, index = null;
  const home = hash => (location.protocol === "file:" ? "index.html" : "") + hash;
  const PAGES = [["Cours", "cours/", "Toutes les matières et toutes les fiches"], ["Guides de jeux", "guides/call-of-duty/", "Call of Duty : tous les jeux, leurs modes, les cartes Zombies et leurs secrets"], ["Fonctionnalités", home("#features"), "Les huit modules de Wakey"], ["Soirée jeux", home("#jeux"), "Rôles de jeux et vocaux à la demande"], ["QCM", home("#qcm"), "S'entraîner en ligne"],
    ["Commandes", home("#commands"), "La liste complète des slash commands"], ["Backups", home("#backups"), "Sauvegarder et restaurer un serveur"], ["FAQ", home("#faq"), "Questions fréquentes"], ["Contact", "contact.html", "Écrire à l'équipe"]];

  async function buildIndex() {
    const data = await loadData("data.js", "WAKEY_DATA");
    index = {
      courses: data.courses.flatMap(c => c.sections.flatMap(s => s.topics.map(t => ({ kind: "cours", title: t.title, sub: c.label, desc: plainText(t.summary), url: BASE + t.url, f: [[t.title, 4], [t.id, 4], [t.tags.join(" "), 3], [c.label, 1], [plainText(t.summary), 1]] })))),
      commands: data.groups.flatMap(g => g.categories.flatMap(c => c.commands.map(x => ({ kind: "commande", title: x.name, desc: x.desc, perm: x.perm, f: [[x.name, 3], [x.desc, 2], [x.args, 1]] })))),
      guides: [],
    };
    try { index.guides = (await loadData("guides.js", "WAKEY_GUIDES")).map(x => ({ kind: "guide", title: x.t, sub: x.s, desc: x.d, url: BASE + x.u, f: [[x.t, 4], [x.k, 2], [x.s, 1], [x.d, 1]] })); } catch { /* les guides restent introuvables, le reste fonctionne */ }
  }
  function compute(q) {
    const nq = norm(q);
    if (!nq) return [{ g: "Aller à" }, ...PAGES.map(([t, u, d]) => ({ kind: "page", title: t, desc: d, url: BASE + u })), { g: "Essayez" }, ...["dérivée", "osi", "ban", "mole", "subnet"].map(x => ({ kind: "essai", title: x, desc: "Lancer cette recherche", q: x }))];
    const out = [], pages = PAGES.filter(([t, , d]) => rank([[t, 3], [d, 1]], nq)).map(([t, u, d]) => ({ kind: "page", title: t, desc: d, url: BASE + u }));
    if (pages.length) out.push({ g: "Pages" }, ...pages.slice(0, 4));
    if (index) {
      const by = list => list.map(x => [rank(x.f, nq), x]).filter(r => r[0] > 0).sort((a, b) => b[0] - a[0]).map(r => r[1]);
      const co = by(index.courses), cm = by(index.commands), gu = by(index.guides);
      if (co.length) out.push({ g: `Cours (${co.length})` }, ...co.slice(0, 7));
      if (gu.length) out.push({ g: `Guides de jeux (${gu.length})` }, ...gu.slice(0, 6));
      if (cm.length) out.push({ g: `Commandes (${cm.length})` }, ...cm.slice(0, 5));
    }
    return out;
  }
  function render() {
    const rows = compute(input.value); items = rows.filter(r => !r.g); sel = Math.min(sel, Math.max(0, items.length - 1));
    if (!items.length) { listEl.replaceChildren(h("p", { class: "pal-empty", text: index ? "Rien ne correspond. Essayez un autre mot : dérivée, mole, osi, git, ban…" : "Chargement de la liste…" })); return; }
    let n = 0;
    listEl.replaceChildren(...rows.map(r => {
      if (r.g) return h("div", { class: "pal-group", text: r.g });
      const i = n++;
      return h("button", { type: "button", role: "option", tabindex: "-1", "aria-selected": String(i === sel), class: "pal-item", "data-i": i, onclick: () => go(r), onmousemove: () => { if (sel !== i) { sel = i; mark(); } } },
        r.kind === "commande" ? h("code", { text: r.title }) : h("span", { class: "t", text: r.title }),
        h("span", { class: "d", text: r.kind === "cours" || r.kind === "guide" ? `${r.sub} · ${r.desc}` : r.desc }),
        h("span", { class: "k", text: r.kind === "cours" || r.kind === "guide" ? "ouvrir" : r.kind === "commande" ? (r.perm ? "🔒 copier" : "copier") : r.kind === "essai" ? "chercher" : "aller" }));
    }));
  }
  function mark() { $$(".pal-item", listEl).forEach(b => { const on = +b.dataset.i === sel; b.setAttribute("aria-selected", String(on)); if (on) b.scrollIntoView({ block: "nearest" }); }); }
  async function go(r) {
    if (r.kind === "essai") { input.value = r.q; sel = 0; render(); input.focus(); return; }
    if (r.kind === "commande") { close(); toast((await copyText(r.title)) ? `${r.title} copiée : collez-la dans Discord` : `Commande : ${r.title}`); return; }
    close(); location.href = r.url;
  }
  function open() {
    if (root) return; last = document.activeElement;
    input = h("input", { type: "search", placeholder: "Chercher un cours, une commande, une page…", "aria-label": "Rechercher", autocomplete: "off", spellcheck: "false", role: "combobox", "aria-expanded": "true", "aria-controls": "palList" });
    listEl = h("div", { class: "pal-list", id: "palList", role: "listbox" });
    root = h("div", { class: "pal-back", onmousedown: e => { if (e.target === root) close(); } },
      h("div", { class: "pal", role: "dialog", "aria-modal": "true", "aria-label": "Recherche rapide" }, input, listEl,
        h("div", { class: "pal-foot" }, h("span", {}, h("kbd", { text: "↑" }), " ", h("kbd", { text: "↓" }), " choisir"), h("span", {}, h("kbd", { text: "Entrée" }), " ouvrir ou copier"), h("span", {}, h("kbd", { text: "Échap" }), " fermer"))));
    document.body.append(root); document.body.style.overflow = "hidden"; input.focus(); sel = 0; render();
    input.addEventListener("input", () => { sel = 0; render(); });
    input.addEventListener("keydown", e => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (items.length) { sel = (sel + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length; mark(); } }
      else if (e.key === "Enter") { e.preventDefault(); if (items[sel]) go(items[sel]); }
      else if (e.key === "Tab") e.preventDefault();
    });
    (index ? Promise.resolve() : buildIndex()).then(render).catch(() => { listEl.replaceChildren(h("p", { class: "pal-empty", text: "La liste n'a pas pu être chargée. Vérifiez votre connexion." })); });
  }
  function close() { if (!root) return; root.remove(); root = null; document.body.style.overflow = ""; if (last && last.focus) last.focus(); }
  addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); root ? close() : open(); }
    else if (e.key === "Escape" && root) close();
    else if (e.key === "/" && !root && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && !document.activeElement.isContentEditable) { e.preventDefault(); open(); }
  });
  $$("[data-palette]").forEach(b => b.addEventListener("click", () => { $("#links") && $("#links").classList.remove("open"); open(); }));
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  if (isMac) $$("[data-palette] kbd").forEach(k => (k.textContent = "⌘ K"));
})();

/* ---------- Fiches : le chapitre en cours est surligné dans « Dans cette fiche » ---------- */
(function () {
  const links = $$(".toc2:not(.g-toc) a[href^='#']"); if (!links.length) return;
  const by = new Map(links.map(a => [a.hash.slice(1), a])), seen = new Set(), secs = [...by.keys()].map(id => document.getElementById(id)).filter(Boolean);
  const mark = () => { const top = secs.find(s => seen.has(s.id)) || null; links.forEach(a => a.removeAttribute("aria-current")); if (top) by.get(top.id).setAttribute("aria-current", "true"); };
  const io = new IntersectionObserver(es => { es.forEach(e => (e.isIntersecting ? seen.add(e.target.id) : seen.delete(e.target.id))); mark(); }, { rootMargin: "-90px 0px -55% 0px" });
  secs.forEach(s => io.observe(s));
})();

/* ---------- Guides de jeux : la liste des jeux (recherche, filtres, ordre) et le sommaire qui suit la lecture ---------- */
(function () {
  const list = $("#libList"); if (!list) return;
  const items = $$(".ci", list), input = $("#libSearch"), count = $("#libCount"), empty = $("#libEmpty");
  const zBtn = $("#libZ"), orderBtn = $("#libOrder"), chips = $$(".lib-filters [data-s]");
  let series = "all", onlyZ = false;
  function apply() {
    const words = norm(input.value).split(" ").filter(Boolean); let n = 0;
    for (const li of items) {
      const hay = li.dataset.q.split(" ");
      const ok = (series === "all" || li.dataset.series === series) && (!onlyZ || li.dataset.z === "1") && words.every(w => hay.some(x => x.startsWith(w)));
      li.hidden = !ok; if (ok) n++;
    }
    count.textContent = `${n} jeu${n > 1 ? "x" : ""}`; empty.hidden = n > 0;
    const shown = items.filter(li => !li.hidden);
    if (words.length && shown.length === 1) $("details", shown[0]).open = true;
  }
  input.addEventListener("input", apply);
  chips.forEach(b => b.addEventListener("click", () => { series = b.dataset.s; chips.forEach(x => x.classList.toggle("active", x === b)); apply(); }));
  if (zBtn) zBtn.addEventListener("click", () => { onlyZ = !onlyZ; zBtn.setAttribute("aria-pressed", String(onlyZ)); apply(); });
  orderBtn.addEventListener("click", () => {
    const old = orderBtn.getAttribute("aria-pressed") === "true";
    orderBtn.setAttribute("aria-pressed", String(!old)); orderBtn.textContent = old ? "Du plus ancien" : "Du plus récent";
    list.append(...items.slice().sort((a, b) => (old ? b.dataset.i - a.dataset.i : a.dataset.i - b.dataset.i)));
    items.splice(0, items.length, ...$$(".ci", list));
  });
  /* guides/call-of-duty/#black-ops-2 ouvre directement ce jeu */
  const openHash = () => { const li = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1))); if (li && li.classList.contains("ci")) { $("details", li).open = true; li.scrollIntoView({ block: "center" }); } };
  addEventListener("hashchange", openHash); openHash();
  apply();
})();
(function () {
  const tocs = $$(".g-toc"); if (!tocs.length) return;
  const links = tocs.flatMap(t => $$("a[href^='#']", t));
  const ids = [...new Set(links.map(a => a.hash.slice(1)))], targets = ids.map(id => document.getElementById(id)).filter(Boolean);
  tocs.forEach(t => t.classList.add("spy"));
  let ticking = false;
  function mark() {
    ticking = false;
    let cur = null;
    for (const el of targets) { if (el.getBoundingClientRect().top < 150) cur = el; else break; }
    for (const a of links) {
      const on = !!cur && a.hash === "#" + cur.id;
      if (on) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
    }
    for (const t of tocs) for (const li of t.children) li.classList.toggle("open", !!cur && (li.firstElementChild.hash === "#" + cur.id || !!$(`a[href="#${CSS.escape(cur.id)}"]`, li)));
    const side = $(".g-side"), active = side && $("a[aria-current]", side);
    if (active && side.scrollHeight > side.clientHeight) { const r = active.getBoundingClientRect(), b = side.getBoundingClientRect(); if (r.top < b.top + 40 || r.bottom > b.bottom - 20) side.scrollTop += r.top - b.top - b.height / 3; }
  }
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(mark); } }, { passive: true });
  addEventListener("resize", mark);
  /* sommaire mobile : on le referme PUIS on va au chapitre (sinon la page remonte de la hauteur du sommaire) */
  $$(".g-toc-m a").forEach(a => a.addEventListener("click", e => {
    const d = a.closest("details"), t = document.getElementById(a.hash.slice(1)); if (!t) return;
    e.preventDefault(); if (d) d.open = false;
    t.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "start" });
    history.pushState(null, "", a.hash);
  }));
  mark();
})();

/* ============================================================================================================
 *  L'accueil : la fenêtre de démonstration, la soirée jeux, les actualités. Le voyage dans l'espace est dans espace.js.
 * ============================================================================================================ */
const FINE = matchMedia("(hover: hover) and (pointer: fine)").matches;

/* ---------- Le voyage dans l'espace (scène 3D, trajet, son, réticule) : voir espace.js ---------- */

/* ---------- Fenêtre de démonstration : elle s'incline un peu vers la souris ---------- */
(function () {
  const hv = $("#heroVisual"), win = $("#play"); if (!hv || !win || !FINE || REDUCED) return;
  hv.addEventListener("pointermove", e => {
    const r = hv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    win.style.setProperty("--ry", `${((x - .5) * 7).toFixed(2)}deg`); win.style.setProperty("--rx", `${((.5 - y) * 5).toFixed(2)}deg`);
    win.style.setProperty("--gx", `${(x * 100).toFixed(1)}%`); win.style.setProperty("--gy", `${(y * 100).toFixed(1)}%`);
  });
  hv.addEventListener("pointerleave", () => { win.style.setProperty("--ry", "0deg"); win.style.setProperty("--rx", "0deg"); });
})();

/* ---------- Le fil de la journée défile en boucle (copie invisible pour les lecteurs d'écran) ---------- */
(function () {
  const tr = $("#tickerTrack"); if (!tr || REDUCED) return;
  [...tr.children].forEach(li => { const c = li.cloneNode(true); c.setAttribute("aria-hidden", "true"); tr.append(c); });
})();

/* ---------- 18:00 : soirée jeux. Un rôle par jeu fait apparaître sa catégorie ; « ➕ Créer un vocal » crée votre salon ---------- */
(function () {
  const grid = $("#gameGrid"), cats = $("#gameCats"); if (!grid || !cats) return;
  const out = $("#vcOut"), friend = $("#vcFriend"), kick = $("#vcKick"), leave = $("#vcLeave"), empty = $("#vcEmpty");
  const FRIENDS = ["Léa", "Sam", "Noah", "Inès"], blocks = new Map(), btns = $$(".game", grid), order = btns.map(b => b.dataset.game);
  let room = null, people = [], banned = new Set(), busy = false;
  const say = t => { out.textContent = t; };
  const person = n => h("li", {}, h("span", { class: "vc-av", text: n[0] }), h("span", { text: n }));
  const nextFriend = () => FRIENDS.find(n => !people.includes(n) && !banned.has(n));
  const controls = () => { friend.disabled = !room || busy || !nextFriend(); kick.disabled = !room || busy || people.length < 2; leave.disabled = !room || busy; };
  const drawRoom = () => { if (room) room.list.replaceChildren(...people.map(person)); controls(); };

  function openRoom(game) {
    if (busy) return;
    if (room) { say(room.game === game ? "↳ Vous avez déjà votre salon : Wakey vous y renvoie au lieu d'en créer un autre." : "↳ Un salon à la fois : Wakey vous renvoie dans celui que vous avez déjà."); return; }
    const list = h("ul", { class: "vc-people" });
    people = ["Alex (vous)"]; banned = new Set();
    room = { game, list, el: h("div", { class: "vc-temp" }, h("div", { class: "vc-row on" }, h("span", { class: "vc-i", text: "🔊" }), h("span", { text: "Salon de Alex" }), h("span", { class: "vc-own", text: "à vous" })), list) };
    blocks.get(game).temps.append(room.el); drawRoom();
    say("↳ Salon créé, et vous y êtes déplacé. Roue dentée : renommer, limiter les places.");
  }
  function toggle(b, on) {
    const { game, emoji, name } = b.dataset;
    b.setAttribute("aria-pressed", String(on));
    if (on && !blocks.has(game)) {
      const temps = h("div", { class: "vc-temps" });
      const el = h("div", { class: "vc-block", "data-g": game },
        h("div", { class: "vc-cat", text: `⌄ ${emoji} ${name.toUpperCase()}` }),
        h("div", { class: "vc-row" }, h("span", { class: "vc-i", text: "#" }), h("span", { text: `${emoji}┃${game}` })),
        h("button", { class: "vc-row vc-hub", type: "button", onclick: () => openRoom(game) }, h("span", { class: "vc-i", text: "🔊" }), h("span", { text: "➕ Créer un vocal" }), h("span", { class: "vc-own vc-mute", text: "🔇 on n'y parle pas" })),
        temps);
      const after = [...blocks.keys()].filter(k => order.indexOf(k) > order.indexOf(game)).sort((x, y) => order.indexOf(x) - order.indexOf(y))[0];
      cats.insertBefore(el, after ? blocks.get(after).el : null);
      blocks.set(game, { el, temps });
      say(`↳ Rôle ${emoji} ${name} ajouté : sa catégorie apparaît, avec son salon et « ➕ Créer un vocal ».`);
    } else if (!on && blocks.has(game)) {
      const bl = blocks.get(game); blocks.delete(game);
      if (room && room.game === game) { room = null; people = []; say("↳ Rôle retiré : la catégorie disparaît, et votre salon avec."); }
      else say(`↳ Rôle ${emoji} ${name} retiré : sa catégorie disparaît.`);
      bl.el.classList.add("leaving"); setTimeout(() => bl.el.remove(), REDUCED ? 0 : 240);
    }
    empty.hidden = blocks.size > 0; controls();
  }
  btns.forEach(b => b.addEventListener("click", () => { if (!busy) toggle(b, b.getAttribute("aria-pressed") !== "true"); }));
  friend.addEventListener("click", () => {
    if (!room || busy) return; const n = nextFriend(); if (!n) return;
    people.push(n); drawRoom(); say(`↳ ${n} vous rejoint. Personne d'autre n'a besoin de créer de salon.`);
  });
  kick.addEventListener("click", () => {
    if (!room || busy || people.length < 2) return;
    const n = people.pop(); banned.add(n); drawRoom(); say(`↳ 👢 ${n} est déconnecté et ne peut plus revenir dans votre salon. Seul le créateur peut faire ça.`);
  });
  leave.addEventListener("click", async () => {
    if (!room || busy) return; busy = true; controls();
    while (people.length) { people.pop(); drawRoom(); say(people.length ? `↳ Encore ${people.length} personne${people.length > 1 ? "s" : ""} : le salon reste.` : "↳ Plus personne : Wakey supprime le salon."); await pause(380); }
    room.el.classList.add("gone"); await pause(320); room.el.remove(); room = null; busy = false; controls();
    say("↳ Salon supprimé tout seul. Recliquez sur « ➕ Créer un vocal » pour recommencer.");
  });
  ["minecraft", "valorant"].forEach(g => { const b = btns.find(x => x.dataset.game === g); if (b) toggle(b, true); });   // deux jeux déjà choisis : la démo n'est jamais vide
  say("↳ Cliquez sur « ➕ Créer un vocal » dans une catégorie.");
})();


/* ---------- Actualités : serveur Discord en direct et dernières nouveautés (API du bot : /api/actualites) ---------- */
(() => {
  const sec = document.getElementById("actualites");
  if (!sec || !CONFIG.statsApi) return;
  const url = CONFIG.statsApi.replace(/stats$/, "actualites");
  const fr = n => (typeof n === "number" && n > 0 ? n.toLocaleString("fr-FR") : "…");
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const load = () => fetch(url, { cache: "no-store" }).then(r => { if (!r.ok) throw 0; return r.json(); }).then(v => {
    document.getElementById("nlMembers").textContent = fr(v.discord && v.discord.members);
    document.getElementById("nlOnline").textContent = fr(v.discord && v.discord.online);
    document.getElementById("nlServers").textContent = fr(v.bot && v.bot.servers);
    const list = document.getElementById("newsList");
    list.innerHTML = (v.news || []).slice(0, 4).map((n, i) => {
      const d = n.date ? new Date(n.date).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "";
      const tag = n.url ? "a" : "div", href = n.url && /^https:\/\//.test(n.url) ? ` href="${esc(n.url)}"` : "";
      return `<${tag} class="news-card n${i % 4}"${href}><span class="nc-date">${esc(d)}</span><h3>${esc(n.title)}</h3><p>${esc(n.text)}</p></${tag}>`;
    }).join("") || '<p class="muted">Pas encore d\'annonce.</p>';
  }).catch(() => {});
  load();
  setInterval(() => { if (!document.hidden) load(); }, 120000);
})();
