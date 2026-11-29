/*
 * « Debout les neurones ! » : le quiz de l'Activité (côté navigateur). Le serveur (src/activity/quiz.js) fait autorité :
 * il choisit les questions, compte le temps et ne donne la bonne réponse qu'au moment de la révéler.
 */
(() => {
  "use strict";
  const COLORS = ["a", "b", "c", "d"], SHAPES = ["▲", "◆", "●", "■"];
  let W, ui, esc, sock = null, hello = null, st = null, raf = 0, recvAt = 0, back = null, closedByUs = false, lastPhase = "", lastK = -1;

  function connect(session) {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${location.host}${W.API}/ws?sid=${encodeURIComponent(session.sid)}&i=${encodeURIComponent(W.instance)}&jeu=quiz`);
    sock = ws;
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } onMsg(m); };
    ws.onclose = ev => { if (sock !== ws || closedByUs) return; sock = null; if (ev.code === 4001) return W.show("full"); setTimeout(() => connect(session), 1500); };
  }
  const send = m => { if (sock && sock.readyState === 1) sock.send(JSON.stringify(m)); };

  function onMsg(m) {
    if (m.t === "hello") { hello = m; return; }
    if (m.t === "full") return W.show("full");
    if (m.t !== "state") return;
    st = m; recvAt = performance.now();
    if (m.phase !== lastPhase || m.k !== lastK) sound(m);
    lastPhase = m.phase; lastK = m.k;
    render();
  }
  function sound(m) {
    if (m.phase === "question") W.tone(660, 0.12, "triangle", 0.06);
    if (m.phase === "reveal" && m.q) {
      const ok = m.q.mine === m.q.correct;
      if (ok) [784, 1047].forEach((f, k) => W.tone(f, 0.14, "triangle", 0.07, k * 0.09)); else W.tone(196, 0.25, "sawtooth", 0.05);
    }
    if (m.phase === "end") [523, 659, 784, 1047].forEach((f, k) => W.tone(f, 0.18, "triangle", 0.08, k * 0.12));
  }

  const isHost = () => st && st.host === st.you;
  const themeOf = id => (hello && hello.themes.find(t => t.id === id)) || { label: "Tous les jeux", icon: "🎲" };
  const plural = (n, a, b) => `${n} ${n > 1 ? b : a}`;

  function lobby() {
    const groups = {};
    for (const t of hello.themes) (groups[t.group] = groups[t.group] || []).push(t);
    const th = themeOf(st.theme);
    return `<div class="screen qz">
      <header class="qz-head"><button class="back" data-act="menu" aria-label="Retour au menu">←</button><h1>Debout les neurones !</h1></header>
      <div class="qz-lobby">
        <section class="qz-themes">
          <h2>${isHost() ? "Choisis le thème" : "Thème choisi par l'hôte"}</h2>
          ${Object.entries(groups).map(([g, list]) => `<h3>${esc(g)}</h3><div class="chips">${list.map(t => `<button class="chip ${t.id === st.theme ? "on" : ""}" data-theme="${esc(t.id)}" ${isHost() ? "" : "disabled"}>${esc(t.icon)} ${esc(t.label)}</button>`).join("")}</div>`).join("")}
        </section>
        <aside class="qz-side">
          <div class="qz-pick"><span class="gi">${esc(th.icon)}</span><b>${esc(th.label)}</b><span>${hello.n} questions · ${Math.round(hello.answerMs / 1000)} s chacune</span></div>
          <h2>Joueurs (${st.players.length})</h2>
          <ul class="qz-players">${st.players.map(p => `<li>${esc(p.name)}${p.host ? ' <span class="tag">hôte</span>' : ""}${p.id === st.you ? ' <span class="tag me">toi</span>' : ""}</li>`).join("")}</ul>
          ${isHost() ? `<button class="go" data-act="start">Lancer la partie</button>` : `<p class="wait">L'hôte lance la partie quand tout le monde est là.</p>`}
        </aside>
      </div></div>`;
  }

  function question() {
    const q = st.q, reveal = st.phase === "reveal", answered = st.players.filter(p => p.answered).length;
    const me = st.players.find(p => p.id === st.you);
    let banner = "";
    if (reveal) {
      const ok = q.mine === q.correct, gained = me ? me.gained : 0;
      banner = `<div class="qz-banner ${ok ? "ok" : "ko"}">${q.mine === null ? "Pas de réponse" : ok ? `Bonne réponse ! +${gained}` : "Raté"}</div>`;
    }
    return `<div class="screen qz play">
      <header class="qz-bar"><span class="qz-n">Question ${st.k + 1} / ${st.n}</span><span class="qz-tag">${esc(q.tag || "")}</span><span class="qz-count">${reveal ? "" : `${answered} / ${st.players.filter(p => p.online).length} ont répondu`}</span></header>
      <div class="qz-timer"><i id="qzt"></i></div>
      <h2 class="qz-q">${esc(q.text)}</h2>
      <div class="qz-answers">${q.choices.map((c, i) => {
        const cls = [COLORS[i], q.mine === i ? "mine" : "", reveal && i === q.correct ? "right" : "", reveal && i !== q.correct ? "dim" : ""].join(" ");
        return `<button class="ans ${cls}" data-ans="${i}" ${q.mine !== null || reveal ? "disabled" : ""}><span class="sh">${SHAPES[i]}</span><span class="tx">${esc(c)}</span>${reveal ? `<span class="ct">${q.counts[i]}</span>` : ""}</button>`;
      }).join("")}</div>
      ${banner}
      ${reveal && q.explain ? `<p class="qz-explain">${esc(q.explain)}</p>` : ""}
      ${reveal ? `<ol class="qz-top">${st.players.slice(0, 5).map(p => `<li class="${p.id === st.you ? "me" : ""}"><b>${esc(p.name)}</b><span>${p.score}${p.gained ? ` <em>+${p.gained}</em>` : ""}</span></li>`).join("")}</ol>` : ""}
      ${!reveal && q.mine !== null ? `<p class="wait">Réponse enregistrée. On attend les autres…</p>` : ""}
    </div>`;
  }

  function end() {
    const p = st.players, podium = [p[1], p[0], p[2]];
    return `<div class="screen qz end">
      <header class="qz-head"><button class="back" data-act="menu" aria-label="Retour au menu">←</button><h1>Résultats</h1></header>
      <div class="podium">${podium.map((x, k) => x ? `<div class="pod p${[2, 1, 3][k]}"><b>${esc(x.name)}</b><span>${x.score} pts</span><i>${[2, 1, 3][k]}</i></div>` : "<div></div>").join("")}</div>
      ${p.length > 3 ? `<ol class="qz-rest" start="4">${p.slice(3).map(x => `<li class="${x.id === st.you ? "me" : ""}"><b>${esc(x.name)}</b><span>${x.score}</span></li>`).join("")}</ol>` : ""}
      <div class="qz-actions">${isHost() ? `<button class="go" data-act="start">Rejouer (même thème)</button><button class="ghost" data-act="lobby">Changer de thème</button>` : `<p class="wait">L'hôte peut relancer une partie.</p>`}</div>
    </div>`;
  }

  function render() {
    if (!st || !hello) return;
    ui.innerHTML = st.phase === "lobby" ? lobby() : st.phase === "end" ? end() : st.q ? question() : lobby();
    ui.querySelectorAll("[data-theme]").forEach(b => b.onclick = () => send({ t: "theme", theme: b.dataset.theme }));
    ui.querySelectorAll("[data-ans]").forEach(b => b.onclick = () => { send({ t: "answer", i: Number(b.dataset.ans) }); W.tone(880, 0.05, "square", 0.04); b.classList.add("mine"); ui.querySelectorAll("[data-ans]").forEach(x => { x.disabled = true; }); });
    const act = (a, fn) => { const b = ui.querySelector(`[data-act="${a}"]`); if (b) b.onclick = fn; };
    act("start", () => send({ t: "start" }));
    act("lobby", () => send({ t: "lobby" }));
    act("menu", () => { closedByUs = true; try { sock.close(); } catch { /* déjà fermée */ } sock = null; cancelAnimationFrame(raf); back && back(); });
    tick();
  }
  /* la barre de temps : animée ici à partir du temps restant donné par le serveur */
  function tick() {
    cancelAnimationFrame(raf);
    const bar = document.getElementById("qzt");
    if (!bar || !st) return;
    const total = st.phase === "reveal" ? 5000 : hello.answerMs;
    const loop = () => {
      const left = Math.max(0, st.left - (performance.now() - recvAt));
      bar.style.transform = `scaleX(${left / total})`;
      bar.classList.toggle("low", st.phase === "question" && left < 4000);
      if (left > 0) raf = requestAnimationFrame(loop);
    };
    loop();
  }

  window.WakeyQuiz = {
    start(session, onBack) {
      W = window.Wakey; ui = W.ui; esc = W.esc; back = onBack; closedByUs = false; st = null; hello = null;
      document.body.dataset.jeu = "quiz";
      ui.innerHTML = '<div class="screen center"><div class="spin" aria-hidden="true"></div><p>Ouverture du quiz…</p></div>';
      connect(session);
    },
  };
})();
