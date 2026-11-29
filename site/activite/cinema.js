/*
 * Cinéma de l'Activité (côté navigateur) : une vidéo regardée ensemble, synchronisée par le serveur (src/activity/cinema.js).
 * Le compte autorisé pilote (choix de la vidéo, lecture, pause, avance) ; les autres regardent. Chacun règle son propre volume.
 */
(() => {
  "use strict";
  let W, ui, esc, sock = null, st = null, offset = 0, back = null, closedByUs = false, video = null, wantSound = true, pending = false;
  const fmt = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0"); };
  const size = n => (n > 1e9 ? (n / 1e9).toFixed(1) + " Go" : Math.round(n / 1e6) + " Mo");

  function connect(session) {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${location.host}${W.API}/ws?sid=${encodeURIComponent(session.sid)}&i=${encodeURIComponent(W.instance)}&jeu=cinema`);
    sock = ws;
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } onMsg(m); };
    ws.onclose = ev => {
      if (sock !== ws || closedByUs) return;
      sock = null;
      if (ev.code === 4003) return closed(st ? "La séance est terminée : l'organisateur est parti." : "Aucune séance n'est ouverte dans ce salon vocal.");
      if (ev.code === 4001) return closed("La salle est pleine.");
      setTimeout(() => connect(session), 1500);
    };
  }
  const send = m => { if (sock && sock.readyState === 1) sock.send(JSON.stringify(m)); };

  function closed(text) {
    ui.innerHTML = `<div class="screen center"><h2>🎬 Cinéma</h2><p class="help">${esc(text)}</p><button class="go" data-act="menu">Retour au menu</button></div>`;
    ui.querySelector('[data-act="menu"]').onclick = leave;
  }
  function leave() { closedByUs = true; try { sock && sock.close(); } catch { /* déjà fermée */ } sock = null; if (video) { video.pause(); video.removeAttribute("src"); video.load(); } video = null; back && back(); }

  function onMsg(m) {
    if (m.t === "closed") { closedByUs = true; return closed(st ? "La séance est terminée : l'organisateur est parti." : "Aucune séance n'est ouverte dans ce salon vocal."); }
    if (m.t === "full") { closedByUs = true; return closed("La salle est pleine."); }
    if (m.t !== "state") return;
    offset = m.now - Date.now();
    const srcChanged = !st || (st.video && st.video.src) !== (m.video && m.video.src);
    const listChanged = !st || JSON.stringify(st.files || null) !== JSON.stringify(m.files || null) || st.pilot !== m.pilot;
    st = m;
    if (srcChanged || listChanged || !video) render(); else { renderInfo(); }
    sync();
  }
  const target = () => (st ? st.pos + (st.playing ? (Date.now() + offset - st.now) / 1000 : 0) : 0);

  /* aligne la vidéo locale sur la séance : écart de plus de 0,7 s → on recale */
  function sync() {
    if (!video || !st || !st.video) return;
    const t = target();
    if (Number.isFinite(video.duration) && t > video.duration) return;
    if (Math.abs(video.currentTime - t) > 0.7) { try { video.currentTime = t; } catch { /* pas encore prête */ } }
    if (st.playing && video.paused) {
      video.muted = !wantSound;
      video.play().catch(() => { video.muted = true; video.play().catch(() => {}); showUnmute(); });
    } else if (!st.playing && !video.paused) video.pause();
  }
  function showUnmute() { const b = document.getElementById("unmute"); if (b) b.hidden = false; }

  function render() {
    const v = st.video;
    ui.innerHTML = `<div class="screen cine ${st.pilot ? "pilot" : ""}">
      <header class="qz-head"><button class="back" data-act="menu" aria-label="Retour au menu">←</button><h1>🎬 Cinéma</h1><span class="cine-who" id="who"></span></header>
      <div class="cine-body">
        <div class="cine-stage">
          ${v ? `<video id="vid" playsinline preload="auto" src="${esc(W.API + "/" + v.src)}">${v.subs ? `<track kind="subtitles" srclang="fr" label="Français" src="${esc(W.API + "/" + v.subs)}" default>` : ""}</video>
            <button class="go unmute" id="unmute" hidden>🔊 Activer le son</button>`
          : `<div class="cine-empty"><p>${st.pilot ? "Choisis une vidéo dans la liste pour lancer la séance." : "L'organisateur choisit une vidéo…"}</p></div>`}
        </div>
        ${st.pilot ? pilotPanel() : ""}
      </div>
      ${v ? `<div class="cine-ctrl">
        ${st.pilot ? `<button class="go sm" id="pp">${st.playing ? "⏸ Pause" : "▶ Lecture"}</button><button class="ghost sm" data-skip="-10">−10 s</button><button class="ghost sm" data-skip="30">+30 s</button>` : `<span class="muted">Lecture pilotée par l'organisateur</span>`}
        <input type="range" id="seek" min="0" max="1000" value="0" ${st.pilot ? "" : "disabled"} aria-label="Position">
        <span id="clock">0:00</span>
        <input type="range" id="vol" min="0" max="1" step="0.05" value="${W.store.get("cine-vol", "1")}" aria-label="Volume">
        <button class="ghost sm" id="fs" aria-label="Plein écran">⛶</button>
      </div>` : ""}
    </div>`;
    ui.querySelector('[data-act="menu"]').onclick = leave;
    video = document.getElementById("vid");
    if (video) {
      video.volume = Number(W.store.get("cine-vol", "1")) || 1;
      video.addEventListener("loadedmetadata", sync);
      video.addEventListener("timeupdate", renderClock);
      const vol = document.getElementById("vol");
      vol.oninput = () => { video.volume = Number(vol.value); W.store.set("cine-vol", vol.value); };
      document.getElementById("unmute").onclick = e => { wantSound = true; video.muted = false; e.currentTarget.hidden = true; };
      document.getElementById("fs").onclick = () => { const s = ui.querySelector(".cine-stage"); try { const p = document.fullscreenElement ? document.exitFullscreen() : s.requestFullscreen(); if (p && p.catch) p.catch(() => {}); } catch { /* plein écran indisponible */ } };
      if (st.pilot) {
        document.getElementById("pp").onclick = () => send({ t: st.playing ? "pause" : "play", pos: video.currentTime });
        ui.querySelectorAll("[data-skip]").forEach(b => b.onclick = () => send({ t: "seek", pos: Math.max(0, target() + Number(b.dataset.skip)) }));
        const seek = document.getElementById("seek");
        seek.oninput = () => { pending = true; };
        seek.onchange = () => { pending = false; if (Number.isFinite(video.duration)) send({ t: "seek", pos: video.duration * seek.value / 1000 }); };
      }
    }
    if (st.pilot) {
      ui.querySelectorAll("[data-file]").forEach(b => b.onclick = () => send({ t: "load", file: b.dataset.file }));
      const ej = ui.querySelector('[data-act="eject"]'); if (ej) ej.onclick = () => send({ t: "eject" });
    }
    renderInfo();
  }
  function pilotPanel() {
    const files = st.files || [];
    return `<aside class="cine-list">
      <h2>Tes vidéos</h2>
      ${files.length ? `<ul>${files.map(f => `<li><button data-file="${esc(f.name)}" class="${st.video && st.video.title === f.title ? "on" : ""}"><b>${esc(f.title)}</b><span>${size(f.size)}${f.subs ? " · sous-titres" : ""}</span></button></li>`).join("")}</ul>`
        : `<p class="muted">Aucune vidéo pour l'instant. Dépose des fichiers .mp4 ou .webm dans le dossier <code>data/cinema</code> du bot (et un .vtt du même nom pour les sous-titres).</p>`}
      ${st.video ? `<button class="ghost sm" data-act="eject">Arrêter la vidéo</button>` : ""}
      <details class="cine-note"><summary>Et Netflix, Prime Video ?</summary><p>Ils ne peuvent pas s'afficher dans une Activité Discord : leurs pages refusent d'être intégrées dans une autre application et leurs vidéos sont protégées contre la copie (DRM). Pour eux, utilise le partage d'écran de Discord, ou leur fonction officielle de visionnage à plusieurs quand elle existe.</p></details>
    </aside>`;
  }
  function renderInfo() {
    const who = document.getElementById("who");
    if (who && st) who.textContent = `${st.viewers.length} dans la salle`;
    const pp = document.getElementById("pp"); if (pp) pp.textContent = st.playing ? "⏸ Pause" : "▶ Lecture";
  }
  function renderClock() {
    if (!video) return;
    const c = document.getElementById("clock"), seek = document.getElementById("seek");
    if (c) c.textContent = `${fmt(video.currentTime)} / ${fmt(video.duration)}`;
    if (seek && !pending && Number.isFinite(video.duration) && video.duration > 0) seek.value = Math.round(video.currentTime / video.duration * 1000);
  }
  setInterval(() => { if (video && st && st.playing) sync(); }, 2000);

  window.WakeyCinema = {
    start(session, onBack) {
      W = window.Wakey; ui = W.ui; esc = W.esc; back = onBack; closedByUs = false; st = null; video = null;
      document.body.dataset.jeu = "cinema";
      ui.innerHTML = '<div class="screen center"><div class="spin" aria-hidden="true"></div><p>Ouverture de la salle…</p></div>';
      connect(session);
    },
  };
})();
