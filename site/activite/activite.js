/*
 * FPS Wakey : le FPS 5 contre 5 de l'Activité Discord (choisi dans le menu de hub.js, avec le quiz et le cinéma). Cette page s'ouvre dans un salon vocal, pour tous les participants.
 * 1. Poignée de main avec Discord (le protocole du SDK officiel, en quelques lignes : messages postMessage avec le client Discord).
 * 2. Connexion : Discord donne un code, le bot l'échange et ouvre une session de jeu.
 * 3. Partie : une WebSocket avec le bot (src/activity/fps.js), qui fait autorité. Ici : l'affichage (lancer de rayons, comme les FPS
 *    des années 90), la prédiction de ses propres déplacements, l'interpolation des autres joueurs, les commandes clavier-souris et tactiles.
 * Hors de Discord, la page explique comment la lancer (ou, en essai local, ?dev=Pseudo).
 */
(() => {
  "use strict";
  const qs = new URLSearchParams(location.search);
  const inDiscord = qs.has("frame_id");
  const API = inDiscord ? "/.proxy/api/activite" : "/api/activite";
  const instance = qs.get("instance_id") || (qs.get("dev") ? "essai-local" : null);
  const ui = document.getElementById("ui");
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const store = { get(k, d) { try { const v = localStorage.getItem("ws-" + k); return v === null ? d : v; } catch { return d; } }, set(k, v) { try { localStorage.setItem("ws-" + k, v); } catch { /* indisponible */ } } };

  /* ---------- Discord : la poignée de main et les commandes (même protocole que @discord/embedded-app-sdk) ---------- */
  const ORIGINS = new Set([location.origin, "https://discord.com", "https://discordapp.com", "https://ptb.discord.com", "https://ptb.discordapp.com", "https://canary.discord.com", "https://canary.discordapp.com", "null"]);
  const rpc = { target: window.parent.opener || window.parent, origin: document.referrer || "*", pending: new Map(), onReady: null };
  window.addEventListener("message", e => {
    if (!ORIGINS.has(e.origin) || !Array.isArray(e.data)) return;
    const [op, d] = e.data;
    if (op !== 1 || !d) return;
    if (d.cmd === "DISPATCH") { if (d.evt === "READY" && rpc.onReady) rpc.onReady(d.data); return; }
    const p = d.nonce && rpc.pending.get(d.nonce);
    if (!p) return;
    rpc.pending.delete(d.nonce);
    d.evt === "ERROR" ? p.reject(d.data) : p.resolve(d.data);
  });
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
  const command = (cmd, args) => new Promise((resolve, reject) => { const nonce = uid(); rpc.pending.set(nonce, { resolve, reject }); rpc.target.postMessage([1, { cmd, args, nonce }], rpc.origin); });

  async function login() {
    if (!inDiscord) {
      const dev = qs.get("dev");
      if (!dev) throw { show: "outside" };
      const r = await fetch(API + "/token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dev }) });
      if (!r.ok) throw { show: "outside" };
      return r.json();
    }
    const { clientId } = await (await fetch(API + "/config")).json();
    const ready = new Promise(res => { rpc.onReady = res; });
    const hs = { v: 1, encoding: "json", client_id: clientId, frame_id: qs.get("frame_id") };
    const mobile = parseInt((qs.get("mobile_app_version") || "").split(".")[0], 10);
    if (!(mobile < 250)) hs.sdk_version = "2.5.0";
    rpc.target.postMessage([0, hs], rpc.origin);
    await ready;
    const { code } = await command("AUTHORIZE", { client_id: clientId, response_type: "code", state: "", prompt: "none", scope: ["identify"] });
    const r = await fetch(API + "/token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
    if (!r.ok) throw new Error("token");
    const s = await r.json();
    command("AUTHENTICATE", { access_token: s.access_token }).catch(() => {});
    return s;
  }

  /* ---------- sons synthétisés (aucun fichier) ---------- */
  let muted = store.get("muted", "0") === "1", actx = null, noiseBuf = null;
  const audio = () => { if (!actx) { const A = window.AudioContext || window.webkitAudioContext; if (A) actx = new A(); } if (actx && actx.state === "suspended") actx.resume(); return actx; };
  function noise(c) { if (noiseBuf) return noiseBuf; noiseBuf = c.createBuffer(1, c.sampleRate * 0.5, c.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return noiseBuf; }
  function shot(kind, vol = 0.25) {
    if (muted) return; const c = audio(); if (!c) return;
    const t = c.currentTime, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = noise(c);
    const cfg = { fusil: [1400, 0.12], smg: [1900, 0.08], pompe: [700, 0.3], sniper: [900, 0.45], pistolet: [1600, 0.1] }[kind] || [1400, 0.12];
    f.type = "lowpass"; f.frequency.setValueAtTime(cfg[0] * 2, t); f.frequency.exponentialRampToValueAtTime(cfg[0] / 3, t + cfg[1]);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + cfg[1]);
    src.connect(f).connect(g).connect(c.destination); src.start(t); src.stop(t + cfg[1] + 0.05);
  }
  function tone(freq, dur = 0.1, type = "square", vol = 0.05, at = 0) {
    if (muted) return; const c = audio(); if (!c) return;
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
    o.type = type; o.frequency.setValueAtTime(freq, t); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  const SFX = { hit: () => tone(1800, 0.04, "square", 0.04), kill: () => { tone(880, 0.08, "triangle", 0.08); tone(1320, 0.14, "triangle", 0.08, 0.07); },
    hurt: () => tone(140, 0.15, "sawtooth", 0.08), beep: () => tone(660, 0.12, "square", 0.05), go: () => tone(990, 0.3, "square", 0.06),
    reload: () => { tone(300, 0.05, "square", 0.04); tone(420, 0.05, "square", 0.04, 0.12); }, flag: () => [523, 784].forEach((f, k) => tone(f, 0.15, "triangle", 0.07, k * 0.1)),
    win: () => [523, 659, 784, 1047].forEach((f, k) => tone(f, 0.18, "triangle", 0.08, k * 0.12)), lose: () => [392, 330, 262].forEach((f, k) => tone(f, 0.22, "triangle", 0.07, k * 0.15)) };
  const buzz = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch { /* pas de vibreur */ } };

  /* ---------- état ---------- */
  const S = {
    sid: null, me: null, sock: null, hello: null, roster: null, phase: "lobby", snaps: [], score: [0, 0], tm: 0, round: 0, zones: null, flags: null,
    L: { x: 0, y: 0, a: 0, life: 0, alive: false, hp: 100, ammo: [0, 0], slot: 0, cls: "assaut", reloadAt: 0, kick: 0, flash: 0, bob: 0, moving: false },
    feed: [], hitmark: 0, killmark: 0, hurtDir: [], sparks: [], board: false, deadBy: null, spotted: new Map(), lastSnapAt: 0, seq: { c: 0, r: 0 }, sendAt: 0,
    sens: parseFloat(store.get("sens", "1")) || 1, wantClass: store.get("cls", "assaut"),
  };
  if (qs.has("debug")) window.__S = S;                // essais : état visible dans la console
  const map = () => S.hello && S.hello.maps.find(m => m.id === (S.roster ? S.roster.settings.map : "entrepot"));
  const player = id => S.roster && S.roster.players.find(p => p.id === id);
  const teamOf = id => (player(id) || {}).team;
  const myTeam = () => teamOf(S.me);
  const W_IDS = ["fusil", "smg", "pompe", "sniper", "pistolet"];

  /* la carte en grille (0 = sol, 1..3 = mur), comme sur le serveur (src/activity/maps.js) */
  let grid = null, gridMap = null;
  function loadGrid() {
    const m = map(); if (!m || gridMap === m.id) return;
    gridMap = m.id; grid = { w: m.w, h: m.h, c: new Uint8Array(m.w * m.h) };
    m.rows.forEach((row, y) => [...row].forEach((ch, x) => { grid.c[y * m.w + x] = { "#": 1, "%": 2, "&": 3 }[ch] || 0; }));
  }
  const wall = (x, y) => { const cx = Math.floor(x), cy = Math.floor(y); return cx < 0 || cy < 0 || cx >= grid.w || cy >= grid.h || grid.c[cy * grid.w + cx] > 0; };
  const R = () => (S.hello ? S.hello.radius : 0.25);
  const blocked = (x, y) => { const r = R(); return wall(x - r, y - r) || wall(x + r, y - r) || wall(x - r, y + r) || wall(x + r, y + r); };
  function tryMove(x, y, nx, ny) { if (!blocked(nx, y)) x = nx; if (!blocked(x, ny)) y = ny; return [x, y]; }
  /* lancer de rayon (DDA) : distance, côté touché (0 vertical, 1 horizontal), type de mur, position sur le mur */
  const RAY = { d: 0, side: 0, type: 0, u: 0 };
  function ray(x, y, a, max = 64) {
    const dx = Math.cos(a) || 1e-9, dy = Math.sin(a) || 1e-9;
    let cx = Math.floor(x), cy = Math.floor(y);
    const ddx = Math.abs(1 / dx), ddy = Math.abs(1 / dy), stepX = dx < 0 ? -1 : 1, stepY = dy < 0 ? -1 : 1;
    let sx = dx < 0 ? (x - cx) * ddx : (cx + 1 - x) * ddx, sy = dy < 0 ? (y - cy) * ddy : (cy + 1 - y) * ddy;
    for (let n = 0; n < 256; n++) {
      let d, side;
      if (sx < sy) { d = sx; sx += ddx; cx += stepX; side = 0; } else { d = sy; sy += ddy; cy += stepY; side = 1; }
      if (d > max) break;
      const out = cx < 0 || cy < 0 || cx >= grid.w || cy >= grid.h;
      const t = out ? 1 : grid.c[cy * grid.w + cx];
      if (t) { RAY.d = d; RAY.side = side; RAY.type = t; const h = side === 0 ? y + d * dy : x + d * dx; RAY.u = h - Math.floor(h); return RAY; }
    }
    RAY.d = max; RAY.side = 0; RAY.type = 0; RAY.u = 0; return RAY;
  }

  /* ---------- textures et personnages, dessinés une fois ---------- */
  function tex(draw) { const c = document.createElement("canvas"); c.width = 64; c.height = 64; const g = c.getContext("2d"); draw(g); return c; }
  const rnd = (a, b) => a + Math.random() * (b - a);
  const TEX = {
    1: tex(g => { g.fillStyle = "#6d7179"; g.fillRect(0, 0, 64, 64); for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? "0,0,0" : "255,255,255"},${rnd(.03, .09)})`; g.fillRect(rnd(0, 64), rnd(0, 64), 2, 2); } g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(0, 31, 64, 2); g.fillRect(31, 0, 2, 31); g.fillStyle = "rgba(255,194,61,.8)"; for (let x = -64; x < 64; x += 12) { g.save(); g.beginPath(); g.rect(0, 54, 64, 8); g.clip(); g.translate(x, 54); g.fillRect(0, 0, 6, 8); g.restore(); } }),
    2: tex(g => { g.fillStyle = "#5a2a22"; g.fillRect(0, 0, 64, 64); for (let r = 0; r < 8; r++) for (let k = -1; k < 5; k++) { const x = k * 16 + (r % 2 ? 8 : 0); g.fillStyle = `hsl(${rnd(5, 15)},${rnd(45, 60)}%,${rnd(30, 40)}%)`; g.fillRect(x + 1, r * 8 + 1, 14, 6); } }),
    3: tex(g => { g.fillStyle = "#8a6232"; g.fillRect(0, 0, 64, 64); g.strokeStyle = "#5a3d1c"; g.lineWidth = 4; g.strokeRect(3, 3, 58, 58); g.beginPath(); g.moveTo(6, 6); g.lineTo(58, 58); g.moveTo(58, 6); g.lineTo(6, 58); g.stroke(); for (let y = 12; y < 64; y += 13) { g.fillStyle = "rgba(0,0,0,.15)"; g.fillRect(0, y, 64, 1); } }),
  };
  function soldier(team) {
    const c = document.createElement("canvas"); c.width = 48; c.height = 96; const g = c.getContext("2d");
    const main = team === "blue" ? "#3d8bff" : "#ff4b3e", dark = team === "blue" ? "#1d4fa8" : "#a8221a";
    g.fillStyle = "#23262e"; g.fillRect(14, 62, 8, 32); g.fillRect(26, 62, 8, 32);                 // jambes
    g.fillStyle = "#111"; g.fillRect(12, 90, 11, 6); g.fillRect(25, 90, 11, 6);                     // bottes
    g.fillStyle = main; g.fillRect(10, 30, 28, 34); g.fillStyle = dark; g.fillRect(10, 52, 28, 6);  // torse, ceinture
    g.fillStyle = "#2e3440"; g.fillRect(14, 34, 20, 14);                                          // gilet
    g.fillStyle = main; g.fillRect(4, 32, 7, 24); g.fillRect(37, 32, 7, 24);                       // bras
    g.fillStyle = "#d9a679"; g.fillRect(16, 12, 16, 18);                                          // visage
    g.fillStyle = dark; g.fillRect(13, 6, 22, 9); g.fillRect(13, 6, 4, 16); g.fillRect(31, 6, 4, 16); // casque
    g.fillStyle = "#151515"; g.fillRect(18, 18, 12, 4);                                           // lunettes
    g.fillStyle = "#1b1b1b"; g.fillRect(8, 44, 32, 6);                                            // arme
    return c;
  }
  const SPR = { blue: soldier("blue"), red: soldier("red") };
  /* versions assombries par le brouillard (6 niveaux), pour ne pas voiler le fond autour du personnage */
  const FOGGED = { blue: [], red: [] };
  function fogged(team, lvl) {
    if (!lvl) return SPR[team];
    if (!FOGGED[team][lvl]) { const c = document.createElement("canvas"); c.width = 48; c.height = 96; const g = c.getContext("2d"); g.drawImage(SPR[team], 0, 0); g.globalCompositeOperation = "source-atop"; g.fillStyle = `rgba(10,14,22,${lvl / 8})`; g.fillRect(0, 0, 48, 96); FOGGED[team][lvl] = c; }
    return FOGGED[team][lvl];
  }

  /* ---------- toiles ---------- */
  const view = document.getElementById("view"), vg = view.getContext("2d", { alpha: false });
  const hud = document.getElementById("hud"), hg = hud.getContext("2d");
  let VW = 480, VH = 270, HW = 0, HH = 0, DPR = 1, zbuf = new Float32Array(VW);
  const FOV = 1.2, TAN = Math.tan(FOV / 2);
  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    HW = Math.round(innerWidth * DPR); HH = Math.round(innerHeight * DPR); hud.width = HW; hud.height = HH;
    const target = innerWidth > 1000 ? 640 : innerWidth > 600 ? 520 : 400;
    VW = target; VH = Math.max(180, Math.round(target * innerHeight / Math.max(1, innerWidth)));
    view.width = VW; view.height = VH; zbuf = new Float32Array(VW); vg.imageSmoothingEnabled = false;
  }
  addEventListener("resize", resize); resize();

  /* ---------- réseau ---------- */
  function connect() {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${proto}//${location.host}${API}/ws?sid=${encodeURIComponent(S.sid)}&i=${encodeURIComponent(instance)}&jeu=fps`;
    const ws = new WebSocket(url); S.sock = ws;
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } onMsg(m); };
    ws.onclose = ev => { if (S.sock !== ws) return; S.sock = null; if (ev.code === 4001) return show("full"); if (ev.code === 4000) return; setTimeout(connect, 1500); if (S.phase !== "lobby") toast("Connexion perdue, reconnexion…"); };
  }
  const send = m => { if (S.sock && S.sock.readyState === 1) S.sock.send(JSON.stringify(m)); };

  function onMsg(m) {
    const now = performance.now();
    switch (m.t) {
      case "hello": S.hello = m; S.me = m.you; if (S.wantClass) send({ t: "cls", cls: S.wantClass }); break;
      case "roster": {
        const before = S.phase; S.roster = m; S.phase = m.phase; loadGrid();
        if (m.phase !== before) onPhase(before, m.phase);
        renderUI(); break;
      }
      case "spawn": Object.assign(S.L, { x: m.x, y: m.y, a: m.a, life: m.life, alive: true, hp: 100, ammo: m.ammo, slot: 0, cls: m.cls, reloadAt: 0 }); S.deadBy = null; renderUI(); break;
      case "pos": S.L.x = m.x; S.L.y = m.y; break;
      case "me": S.L.hp = m.hp; S.L.ammo = m.ammo; S.L.reloadAt = m.rl > 0 ? now + m.rl * 1000 : 0; break;
      case "hit": S.hitmark = now; SFX.hit(); if (m.k) { S.killmark = now; SFX.kill(); buzz(30); } break;
      case "hurt": S.hurtDir.push({ a: m.a, at: now }); SFX.hurt(); buzz(40); break;
      case "s": onSnap(m, now); break;
      case "full": show("full"); break;
      default:
    }
  }
  function onPhase(before, now) {
    if (now === "countdown") { SFX.beep(); }
    if (now === "play") { SFX.go(); }
    if (now === "end") { const w = S.roster.winner; (w === myTeam() ? SFX.win : SFX.lose)(); releaseLock(); }
    if (now === "lobby") { S.L.alive = false; releaseLock(); }
  }
  function onSnap(m, now) {
    const snap = { at: now, p: new Map() };
    for (const r of m.p) snap.p.set(r[0], { x: r[1], y: r[2], a: r[3], hp: r[4], f: r[5], w: r[6] });
    S.snaps.push(snap); if (S.snaps.length > 6) S.snaps.shift();
    S.score = m.sc; S.tm = m.tm; S.round = m.rd; S.zones = m.z || null; S.flags = m.f || null;
    if (m.ph !== S.phase && S.roster) { const b = S.phase; S.phase = m.ph; onPhase(b, m.ph); }
    if (m.ph === "countdown" && S.lastBeep !== m.tm) { S.lastBeep = m.tm; if (m.tm > 0) SFX.beep(); }
    for (const [id, x2, y2, hit] of m.sh) {
      if (id !== S.me) { const p = snap.p.get(id); if (p) { const w = W_IDS[p.w] || "fusil"; const d = Math.hypot(p.x - S.L.x, p.y - S.L.y); if (!S.shotSfx || now - S.shotSfx > 40) { shot(w, Math.max(0.03, 0.22 - d * 0.012)); S.shotSfx = now; } S.spotted.set(id, now); } }
      S.sparks.push({ x: x2, y: y2, at: now, hit });
    }
    if (S.sparks.length > 60) S.sparks.splice(0, S.sparks.length - 60);
    const me = snap.p.get(S.me);
    if (me && !(me.f & 1) && S.L.alive) { S.L.alive = false; S.L.hp = 0; fireHeld.on = false; releaseLock(); renderUI(); }
    for (const ev of m.ev) {
      if (ev.e === "kill") {
        const k = ev.k ? player(ev.k) : null, v = player(ev.v);
        S.feed.unshift({ at: now, k, v, w: W_IDS[ev.w] }); if (S.feed.length > 5) S.feed.pop();
        if (ev.v === S.me) { S.deadBy = k ? k.name : null; S.deadAt = now; renderUI(); }
      }
      if (ev.e === "flag") { SFX.flag(); const who = ev.p ? player(ev.p) : null; toast({ take: `${who ? who.name : "?"} a pris le drapeau ${ev.t === "blue" ? "bleu" : "rouge"}`, drop: `Drapeau ${ev.t === "blue" ? "bleu" : "rouge"} lâché`, back: `Drapeau ${ev.t === "blue" ? "bleu" : "rouge"} rapporté`, cap: `${who ? who.name : "?"} a capturé le drapeau !` }[ev.s]); }
      if (ev.e === "zone") toast(`Zone ${ev.z} prise par les ${ev.t === "blue" ? "Bleus" : "Rouges"}`);
      if (ev.e === "roundEnd") toast(ev.w === "draw" ? "Manche nulle" : `Manche pour les ${ev.w === "blue" ? "Bleus" : "Rouges"}`, 3500);
    }
    S.lastSnapAt = now;
    renderHUDText();
  }

  /* ---------- commandes ---------- */
  const keys = new Set();
  const touchMove = { x: 0, y: 0 }, fireHeld = { on: false };
  let locked = false, lockFailed = false, edgeX = 0;
  addEventListener("keydown", e => {
    if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    keys.add(e.code);
    if (e.code === "Tab") { e.preventDefault(); S.board = true; renderUI(); }
    if (e.code === "KeyR") { S.seq.r++; SFX.reload(); }
    if (e.code === "Digit1") S.L.slot = 0;
    if (e.code === "Digit2") S.L.slot = 1;
    if (e.code === "KeyX") S.L.slot = 1 - S.L.slot;
    if (e.code === "Space" && !e.repeat) firePress(true);
    if (e.code === "KeyM") { muted = !muted; store.set("muted", muted ? "1" : "0"); renderUI(); }
  });
  addEventListener("keyup", e => { keys.delete(e.code); if (e.code === "Tab") { S.board = false; renderUI(); } if (e.code === "Space") firePress(false); });
  addEventListener("blur", () => { keys.clear(); firePress(false); });
  const playing = () => S.phase === "play" || S.phase === "countdown";
  function firePress(on) {
    if (on && (!playing() || !S.L.alive)) return;
    fireHeld.on = on;
    if (on) { S.seq.c++; audio(); }
  }
  view.addEventListener("mousedown", e => {
    audio();
    if (!playing() || !S.L.alive) return;
    if (!locked && !lockFailed && view.requestPointerLock) {
      try { const p = view.requestPointerLock(); if (p && p.catch) p.catch(() => { lockFailed = true; }); } catch { lockFailed = true; }
      setTimeout(() => { if (!locked) lockFailed = true; }, 600);
      if (!lockFailed) return;
    }
    if (e.button === 0) firePress(true);
  });
  addEventListener("mouseup", e => { if (e.button === 0) firePress(false); });
  document.addEventListener("pointerlockchange", () => { locked = document.pointerLockElement === view; if (!locked) firePress(false); renderUI(); });
  document.addEventListener("pointerlockerror", () => { lockFailed = true; renderUI(); });
  addEventListener("mousemove", e => {
    if (locked) { S.L.a += e.movementX * 0.0026 * S.sens; return; }
    if (lockFailed && playing()) { const f = e.clientX / innerWidth; edgeX = f < 0.3 ? (f - 0.3) / 0.3 : f > 0.7 ? (f - 0.7) / 0.3 : 0; }
  });
  addEventListener("wheel", () => { if (playing()) S.L.slot = 1 - S.L.slot; }, { passive: true });
  function releaseLock() { if (document.exitPointerLock && locked) document.exitPointerLock(); }

  /* tactile : joystick à gauche, glisser pour viser à droite, gros bouton de tir (on peut viser en glissant dessus) */
  const isTouch = matchMedia("(pointer:coarse)").matches || "ontouchstart" in window;
  const touchEl = document.getElementById("touch"), stick = document.getElementById("stick"), knob = stick.querySelector(".knob");
  let stickId = null, lookId = null, lookX = 0;
  stick.addEventListener("touchstart", e => { const t = e.changedTouches[0]; stickId = t.identifier; e.preventDefault(); upd(t); }, { passive: false });
  function upd(t) { const r = stick.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let dx = (t.clientX - cx) / (r.width / 2), dy = (t.clientY - cy) / (r.height / 2); const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } touchMove.x = dx; touchMove.y = dy; knob.style.transform = `translate(${dx * 40}px,${dy * 40}px)`; }
  addEventListener("touchmove", e => {
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) upd(t);
      if (t.identifier === lookId) { S.L.a += (t.clientX - lookX) * 0.008 * S.sens; lookX = t.clientX; }
    }
  }, { passive: true });
  addEventListener("touchend", e => { for (const t of e.changedTouches) { if (t.identifier === stickId) { stickId = null; touchMove.x = touchMove.y = 0; knob.style.transform = ""; } if (t.identifier === lookId) { lookId = null; if (S.lookFire) { firePress(false); S.lookFire = false; } } } });
  view.addEventListener("touchstart", e => { audio(); for (const t of e.changedTouches) if (t.clientX > innerWidth * 0.4 && lookId === null) { lookId = t.identifier; lookX = t.clientX; } }, { passive: true });
  const tfire = document.getElementById("tfire");
  tfire.addEventListener("touchstart", e => { e.preventDefault(); const t = e.changedTouches[0]; lookId = t.identifier; lookX = t.clientX; S.lookFire = true; firePress(true); }, { passive: false });
  document.getElementById("treload").addEventListener("touchstart", e => { e.preventDefault(); S.seq.r++; SFX.reload(); }, { passive: false });
  document.getElementById("tswap").addEventListener("touchstart", e => { e.preventDefault(); S.L.slot = 1 - S.L.slot; }, { passive: false });
  document.getElementById("tboard").addEventListener("touchstart", e => { e.preventDefault(); S.board = !S.board; renderUI(); }, { passive: false });

  /* ---------- simulation locale (prédiction) et envoi des commandes ---------- */
  function stepLocal(dt, now) {
    const L = S.L;
    if (!grid || !L.alive || S.phase !== "play" && S.phase !== "countdown") { L.moving = false; return; }
    const turn = (keys.has("ArrowLeft") ? -1 : 0) + (keys.has("ArrowRight") ? 1 : 0) + (keys.has("KeyE") && !keys.has("KeyQ") ? 0 : 0);
    L.a += turn * 2.6 * dt * S.sens + edgeX * 2.4 * dt * S.sens;
    let fwd = 0, side = 0;
    if (keys.has("KeyW") || keys.has("KeyZ") || keys.has("ArrowUp")) fwd += 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) fwd -= 1;
    if (keys.has("KeyA") || keys.has("KeyQ")) side -= 1;
    if (keys.has("KeyD")) side += 1;
    fwd += -touchMove.y; side += touchMove.x;
    const len = Math.hypot(fwd, side);
    if (len > 0.05 && S.phase === "play") {
      const cls = S.hello.classes.find(c => c.id === L.cls) || { speed: 3.2 };
      const carrying = S.snaps.length && ((S.snaps[S.snaps.length - 1].p.get(S.me) || {}).f & 8);
      const sp = cls.speed * (carrying ? 0.8 : 1) * Math.min(1, len) / Math.max(1, len);
      const c = Math.cos(L.a), s = Math.sin(L.a);
      const vx = (c * fwd - s * side) * sp, vy = (s * fwd + c * side) * sp;
      [L.x, L.y] = tryMove(L.x, L.y, L.x + vx * dt, L.y + vy * dt);
      L.moving = true; L.bob += dt * 9;
    } else L.moving = false;
    if (L.a > Math.PI) L.a -= 2 * Math.PI; if (L.a < -Math.PI) L.a += 2 * Math.PI;
    /* retour visuel immédiat du tir (le serveur décide des dégâts) */
    const wid = L.slot === 1 ? "pistolet" : (S.hello.classes.find(c => c.id === L.cls) || {}).primary || "fusil";
    const w = S.hello.weapons.find(x => x.id === wid);
    const canShoot = S.phase === "play" && (!L.reloadAt || now > L.reloadAt) && (L.ammo[L.slot] || 0) > 0;
    if (w && canShoot && now >= (L.nextShot || 0) && (w.auto ? fireHeld.on : S.seq.c !== L.firedC)) {
      L.firedC = S.seq.c; L.nextShot = now + w.every * 1000; L.kick = 1; L.flash = now; shot(wid, 0.3); L.ammo[L.slot] = Math.max(0, L.ammo[L.slot] - 1);
    }
    if (!w || !w.auto) L.firedC = S.seq.c;
    if (now - S.sendAt > 33) {
      S.sendAt = now;
      send({ t: "in", x: +L.x.toFixed(3), y: +L.y.toFixed(3), a: +L.a.toFixed(3), f: fireHeld.on, c: S.seq.c, r: S.seq.r, w: L.slot, l: L.life });
    }
  }

  /* ---------- rendu 3D ---------- */
  function interp(now) {
    const out = new Map(); if (!S.snaps.length) return out;
    const t = now - 110;
    let a = S.snaps[0], b = S.snaps[S.snaps.length - 1];
    for (let i = S.snaps.length - 1; i > 0; i--) if (S.snaps[i - 1].at <= t) { a = S.snaps[i - 1]; b = S.snaps[i]; break; }
    const k = b.at === a.at ? 1 : Math.max(0, Math.min(1, (t - a.at) / (b.at - a.at)));
    for (const [id, pb] of b.p) {
      const pa = a.p.get(id) || pb;
      let da = pb.a - pa.a; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
      out.set(id, { x: pa.x + (pb.x - pa.x) * k, y: pa.y + (pb.y - pa.y) * k, a: pa.a + da * k, hp: pb.hp, f: pb.f, w: pb.w });
    }
    return out;
  }
  function draw3D(now, others) {
    const m = map(), L = S.L;
    const sky = vg.createLinearGradient(0, 0, 0, VH / 2); sky.addColorStop(0, m.sky[0]); sky.addColorStop(1, m.sky[1]);
    vg.fillStyle = sky; vg.fillRect(0, 0, VW, VH / 2);
    const fl = vg.createLinearGradient(0, VH / 2, 0, VH); fl.addColorStop(0, m.floor[1]); fl.addColorStop(1, m.floor[0]);
    vg.fillStyle = fl; vg.fillRect(0, VH / 2, VW, VH / 2);
    const bob = L.moving ? Math.sin(L.bob) * VH * 0.008 : 0, horizon = VH / 2 + bob;
    for (let x = 0; x < VW; x++) {
      const off = ((x + 0.5) / VW - 0.5) * 2 * TAN, ra = L.a + Math.atan(off);
      const r = ray(L.x, L.y, ra), perp = Math.max(0.05, r.d * Math.cos(ra - L.a));
      zbuf[x] = perp;
      const h = VH / perp, top = horizon - h / 2;
      vg.drawImage(TEX[r.type] || TEX[1], Math.min(63, Math.floor(r.u * 64)), 0, 1, 64, x, top, 1, h);
      const fog = Math.min(0.82, perp / 22) + (r.side ? 0.14 : 0);
      if (fog > 0.02) { vg.fillStyle = `rgba(10,14,22,${fog})`; vg.fillRect(x, top, 1, h); }
    }
    /* objets : joueurs, zones, drapeaux, impacts ; du plus loin au plus proche */
    const sprites = [];
    for (const [id, p] of others) { if (id === S.me || !(p.f & 1)) continue; const t = teamOf(id); if (!t) continue; sprites.push({ kind: "p", id, x: p.x, y: p.y, team: t, f: p.f }); }
    if (S.zones && m.zones) m.zones.forEach((z, i) => sprites.push({ kind: "z", x: z.x, y: z.y, z: S.zones[i], label: z.id }));
    if (S.flags) ["blue", "red"].forEach((t, i) => { const f = S.flags[i]; if (f[0] !== 1) sprites.push({ kind: "f", x: f[1], y: f[2], team: t }); });
    for (const s of S.sparks) if (now - s.at < 160) sprites.push({ kind: "s", x: s.x, y: s.y, hit: s.hit, age: (now - s.at) / 160 });
    for (const s of sprites) s.d = Math.hypot(s.x - L.x, s.y - L.y);
    sprites.sort((a, b) => b.d - a.d);
    S.tags = [];
    for (const s of sprites) {
      let rel = Math.atan2(s.y - L.y, s.x - L.x) - L.a; while (rel > Math.PI) rel -= 2 * Math.PI; while (rel < -Math.PI) rel += 2 * Math.PI;
      if (Math.abs(rel) > FOV / 2 + 0.4) continue;
      const perp = s.d * Math.cos(rel); if (perp < 0.2) continue;
      const sx = (0.5 + Math.tan(rel) / TAN / 2) * VW, size = VH / perp;
      if (s.kind === "p") {
        const img = fogged(s.team, Math.min(5, Math.round(Math.min(0.7, perp / 26) * 8))), h = size * 0.95, w = h / 2, top = horizon + size / 2 - h;
        const x0 = Math.floor(sx - w / 2);
        for (let x = Math.max(0, x0); x < Math.min(VW, x0 + w); x++) {
          if (zbuf[x] < perp) continue;
          const u = Math.floor((x - x0) / w * img.width);
          vg.drawImage(img, u, 0, 1, img.height, x, top, 1, h);
        }
        if (s.f & 2) { vg.fillStyle = "rgba(255,220,120,.9)"; const fx = Math.round(sx + w * 0.3); if (fx >= 0 && fx < VW && zbuf[fx] >= perp) vg.fillRect(fx - size * 0.05, top + h * 0.45, size * 0.1, size * 0.1); }
        const ci = Math.max(0, Math.min(VW - 1, Math.round(sx)));
        if (zbuf[ci] >= perp - 0.1) S.tags.push({ id: s.id, x: sx, y: top, team: s.team, d: s.d, carrier: s.f & 8 });
      } else if (s.kind === "z") {
        const col = s.z && s.z[0] === 1 ? "61,139,255" : s.z && s.z[0] === 2 ? "255,75,62" : "255,194,61";
        const h = size * 2.2, w = size * 0.9, top = horizon + size / 2 - h, x0 = Math.floor(sx - w / 2);
        for (let x = Math.max(0, x0); x < Math.min(VW, x0 + w); x++) { if (zbuf[x] < perp) continue; const e = 1 - Math.abs((x - sx) / (w / 2)); vg.fillStyle = `rgba(${col},${0.08 + 0.22 * e})`; vg.fillRect(x, top, 1, h); }
        const zc = Math.max(0, Math.min(VW - 1, Math.round(sx))); if (zbuf[zc] >= perp) S.tags.push({ zone: s.label, x: sx, y: top + h * 0.35, col, d: s.d });
      } else if (s.kind === "f") {
        const h = size * 0.9, top = horizon + size / 2 - h, x0 = Math.round(sx);
        if (x0 >= 0 && x0 < VW && zbuf[x0] >= perp) {
          vg.fillStyle = "#ddd"; vg.fillRect(x0, top, Math.max(1, size * 0.03), h);
          vg.fillStyle = s.team === "blue" ? "#3d8bff" : "#ff4b3e"; vg.fillRect(x0, top, size * 0.35, size * 0.22);
          S.tags.push({ flag: s.team, x: sx, y: top, d: s.d });
        }
      } else if (s.kind === "s") {
        const x0 = Math.round(sx), r = Math.max(1, size * 0.06 * (1 - s.age));
        if (x0 >= 0 && x0 < VW && zbuf[x0] >= perp - 0.05) { vg.fillStyle = s.hit ? "rgba(255,80,60,.9)" : "rgba(255,230,160,.85)"; vg.fillRect(x0 - r, horizon - r, r * 2, r * 2); }
      }
    }
  }

  /* ---------- interface dessinée (pleine résolution) ---------- */
  function drawHUD(now, others) {
    hg.clearRect(0, 0, HW, HH);
    const L = S.L, k = HW / VW, u = Math.min(HW, HH) / 100;
    if (!(S.phase === "play" || S.phase === "countdown") || !grid) return;
    /* noms au-dessus des têtes : coéquipiers toujours, ennemis porteurs du drapeau */
    hg.textAlign = "center"; hg.font = `700 ${Math.round(1.9 * u)}px "WS UI",sans-serif`;
    for (const t of S.tags || []) {
      if (t.zone) { hg.font = `900 ${Math.round(Math.max(2.2, 5 - t.d * 0.15) * u)}px "WS Display",sans-serif`; hg.fillStyle = `rgb(${t.col})`; hg.fillText(t.zone, t.x * k, t.y * k); hg.font = `700 ${Math.round(1.9 * u)}px "WS UI",sans-serif`; continue; }
      if (t.flag) { hg.fillStyle = "#fff"; hg.fillText("⚑", t.x * k, t.y * k - u); continue; }
      const p = player(t.id); if (!p) continue;
      const mine = t.team === myTeam();
      if (!mine && !t.carrier) continue;
      hg.fillStyle = mine ? "#bcd6ff" : "#ffb3ab";
      hg.fillText((t.carrier ? "⚑ " : "") + p.name, t.x * k, t.y * k - u);
    }
    /* mini-carte */
    const ms = Math.round(Math.min(HW, HH) * 0.24), cell = ms / Math.max(grid.w, grid.h), ox = Math.round(12 * DPR), oy = Math.round(HH * 0.16);
    hg.fillStyle = "rgba(10,14,22,.7)"; hg.fillRect(ox - 4, oy - 4, grid.w * cell + 8, grid.h * cell + 8);
    hg.fillStyle = "rgba(200,210,230,.55)";
    for (let y = 0; y < grid.h; y++) for (let x = 0; x < grid.w; x++) if (grid.c[y * grid.w + x]) hg.fillRect(ox + x * cell, oy + y * cell, Math.ceil(cell), Math.ceil(cell));
    const m = map();
    if (S.zones && m.zones) m.zones.forEach((z, i) => { hg.fillStyle = S.zones[i][0] === 1 ? "#3d8bff" : S.zones[i][0] === 2 ? "#ff4b3e" : "#ffc23d"; hg.font = `900 ${Math.round(cell * 2.2)}px "WS Display",sans-serif`; hg.fillText(z.id, ox + z.x * cell, oy + z.y * cell + cell * 0.8); });
    if (S.flags) ["blue", "red"].forEach((t, i) => { hg.fillStyle = t === "blue" ? "#3d8bff" : "#ff4b3e"; const f = S.flags[i]; hg.fillRect(ox + f[1] * cell - cell, oy + f[2] * cell - cell, cell * 2, cell * 2); });
    for (const [id, p] of others) {
      if (id === S.me || !(p.f & 1)) continue;
      const t = teamOf(id), mine = t === myTeam();
      if (!mine && !(now - (S.spotted.get(id) || -1e9) < 2000) && !(p.f & 8)) continue;
      hg.fillStyle = t === "blue" ? "#6aa8ff" : "#ff7a6e"; hg.beginPath(); hg.arc(ox + p.x * cell, oy + p.y * cell, cell * 0.8, 0, 6.3); hg.fill();
    }
    hg.fillStyle = "#ffc23d"; hg.save(); hg.translate(ox + L.x * cell, oy + L.y * cell); hg.rotate(L.a); hg.beginPath(); hg.moveTo(cell * 1.6, 0); hg.lineTo(-cell, cell); hg.lineTo(-cell, -cell); hg.closePath(); hg.fill(); hg.restore();
    if (!L.alive) return;
    /* arme en main */
    const wid = L.slot === 1 ? "pistolet" : (S.hello.classes.find(c => c.id === L.cls) || {}).primary || "fusil";
    L.kick = Math.max(0, L.kick - 0.12);
    const bx = HW * 0.62 + (L.moving ? Math.sin(L.bob) * u * 1.2 : 0), by = HH + (L.moving ? Math.abs(Math.cos(L.bob)) * u * 1.4 : 0) + L.kick * u * 3;
    const len = { fusil: 30, smg: 22, pompe: 28, sniper: 40, pistolet: 14 }[wid] * u, thick = { fusil: 5, smg: 5, pompe: 6.5, sniper: 4.5, pistolet: 4 }[wid] * u;
    hg.save(); hg.translate(bx, by); hg.rotate(-0.42 - L.kick * 0.08);
    hg.fillStyle = "#2a2d33"; hg.fillRect(-thick * 0.2, -len, thick, len);
    hg.fillStyle = "#3b3f47"; hg.fillRect(-thick * 0.45, -len * 0.45, thick * 1.5, len * 0.45);
    if (wid === "sniper") { hg.fillStyle = "#111"; hg.fillRect(-thick * 0.9, -len * 0.7, thick * 0.7, len * 0.3); }
    if (wid === "pompe") { hg.fillStyle = "#6b4a2a"; hg.fillRect(-thick * 0.35, -len * 0.75, thick * 1.2, len * 0.18); }
    hg.fillStyle = "#c9956b"; hg.fillRect(-thick * 0.7, -len * 0.35, thick * 1.1, thick * 1.4);
    if (now - L.flash < 60) { hg.fillStyle = "rgba(255,210,110,.95)"; hg.beginPath(); hg.arc(thick * 0.3, -len - thick, thick * 1.4, 0, 6.3); hg.fill(); }
    hg.restore();
    /* viseur et marqueur de touche */
    const cx = HW / 2, cy = HH / 2, gap = (L.moving ? 1.6 : 1) * u * 0.9, ln = u * 1.4;
    hg.strokeStyle = "rgba(255,255,255,.92)"; hg.lineWidth = Math.max(1.5, u * 0.22);
    hg.beginPath(); hg.moveTo(cx - gap - ln, cy); hg.lineTo(cx - gap, cy); hg.moveTo(cx + gap, cy); hg.lineTo(cx + gap + ln, cy); hg.moveTo(cx, cy - gap - ln); hg.lineTo(cx, cy - gap); hg.moveTo(cx, cy + gap); hg.lineTo(cx, cy + gap + ln); hg.stroke();
    if (now - S.hitmark < 180) { hg.strokeStyle = now - S.killmark < 300 ? "#ff4b3e" : "#fff"; hg.lineWidth = u * 0.35; const a = u * 1.2, b = u * 2.4; hg.beginPath(); for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { hg.moveTo(cx + sx * a, cy + sy * a); hg.lineTo(cx + sx * b, cy + sy * b); } hg.stroke(); }
    /* direction des dégâts reçus */
    S.hurtDir = S.hurtDir.filter(h => now - h.at < 900);
    for (const h of S.hurtDir) { const rel = h.a - L.a, r = Math.min(HW, HH) * 0.22; hg.strokeStyle = `rgba(255,60,50,${0.8 * (1 - (now - h.at) / 900)})`; hg.lineWidth = u * 1.1; hg.beginPath(); hg.arc(cx, cy, r, rel - Math.PI / 2 - 0.35, rel - Math.PI / 2 + 0.35); hg.stroke(); }
    if (L.hp < 35 && L.alive) { const g = hg.createRadialGradient(cx, cy, Math.min(HW, HH) * 0.3, cx, cy, Math.max(HW, HH) * 0.7); g.addColorStop(0, "rgba(255,0,0,0)"); g.addColorStop(1, `rgba(160,0,0,${0.45 * (1 - L.hp / 35)})`); hg.fillStyle = g; hg.fillRect(0, 0, HW, HH); }
  }

  /* ---------- panneaux HTML ---------- */
  let toastTimer = null;
  function toast(text, ms = 2200) { const el = document.getElementById("toast"); if (!el) return; el.textContent = text; el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, ms); }
  const teamName = t => (t === "blue" ? "Bleus" : "Rouges");
  function minimap(m) {
    const c = document.createElement("canvas"); c.width = m.w; c.height = m.h; const g = c.getContext("2d");
    m.rows.forEach((row, y) => [...row].forEach((ch, x) => { g.fillStyle = { "#": "#9aa3b2", "%": "#b0584a", "&": "#a07a44", b: "#2c5fb8", r: "#b8332c", X: "#3d8bff", Y: "#ff4b3e", A: "#ffc23d", B: "#ffc23d", C: "#ffc23d" }[ch] || "#1b2230"; g.fillRect(x, y, 1, 1); }));
    return c.toDataURL();
  }
  const thumbs = {};
  function lobbyHTML() {
    const H = S.hello, Rr = S.roster, set = Rr.settings, me = player(S.me);
    const slots = t => {
      const hs = Rr.players.filter(p => p.team === t && !p.bot);
      const rows = hs.map(p => `<div class="slot ${p.id === S.me ? "me" : ""}">${esc(p.name)}<span class="cls">${esc((H.classes.find(c => c.id === p.cls) || {}).name || "")}</span></div>`);
      for (let i = hs.length; i < 5; i++) rows.push('<div class="slot bot">🤖 Bot (complète l\'équipe)</div>');
      return rows.join("");
    };
    const team = t => `<div class="team ${t}"><h3>${t === "blue" ? "🔵" : "🔴"} ${teamName(t)}</h3>${slots(t)}${me && me.team !== t ? `<button class="join" data-team="${t}">Rejoindre les ${teamName(t)}</button>` : ""}</div>`;
    for (const m of H.maps) if (!thumbs[m.id]) thumbs[m.id] = minimap(m);
    return `<div class="screen"><div class="brand"><h1>FPS <span>Wakey</span></h1><span class="sub">5 contre 5 · les places vides sont prises par des bots</span><span class="sp"></span><button class="iconbtn" data-act="mute" aria-label="${muted ? "Activer le son" : "Couper le son"}">${muted ? "🔇" : "🔊"}</button></div>
      <div class="lobby">
        <div>
          <div class="card"><h2>LES ÉQUIPES</h2><div class="teams">${team("blue")}${team("red")}</div></div>
          <div class="card" style="margin-top:16px"><h2>TA CLASSE</h2><div class="opts classes">${H.classes.map(c => `<button class="opt ${me && me.cls === c.id ? "on" : ""}" data-cls="${c.id}"><b>${esc(c.name)}</b><small>${esc(c.desc)}</small></button>`).join("")}</div>
            <div class="row"><label for="sens">Sensibilité de visée</label><input id="sens" type="range" min="0.3" max="2.5" step="0.1" value="${S.sens}"></div></div>
        </div>
        <div>
          <div class="card"><h2>MODE DE JEU</h2><div class="opts modes">${H.modes.map(m => `<button class="opt ${set.mode === m.id ? "on" : ""}" data-mode="${m.id}"><b>${esc(m.name)}</b><small>${esc(m.desc)}</small></button>`).join("")}</div></div>
          <div class="card" style="margin-top:16px"><h2>CARTE</h2><div class="opts maps">${H.maps.map(m => `<button class="opt ${set.map === m.id ? "on" : ""}" data-map="${m.id}"><img src="${thumbs[m.id]}" alt="" style="width:100%;aspect-ratio:${m.w}/${m.h};image-rendering:pixelated;border-radius:6px"><b>${esc(m.name)}</b><small>${esc(m.desc)}</small></button>`).join("")}</div>
            <div class="row"><label>Bots</label><div class="seg" style="flex:1">${H.diffs.map(d => `<button class="${set.diff === d.id ? "on" : ""}" data-diff="${d.id}">${esc(d.name)}</button>`).join("")}</div></div></div>
          <button class="go" data-act="start">LANCER LA PARTIE</button>
          <p class="help">${isTouch ? "Joystick à gauche pour bouger, glisse à droite pour viser, gros bouton pour tirer (tu peux viser en glissant dessus)." : "<kbd>Z</kbd><kbd>Q</kbd><kbd>S</kbd><kbd>D</kbd> ou <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> : bouger · souris : viser (clique dans le jeu pour la capturer) · clic : tirer · <kbd>R</kbd> : recharger · <kbd>1</kbd> <kbd>2</kbd> ou molette : changer d'arme · <kbd>Tab</kbd> : scores · <kbd>M</kbd> : son"}</p>
        </div>
      </div></div>`;
  }
  function boardHTML(final) {
    const Rr = S.roster, mvp = [...Rr.players].sort((a, b) => b.pts - a.pts)[0];
    const tbl = t => `<div class="${t}"><h3>${teamName(t)} · ${S.score[t === "blue" ? 0 : 1]}</h3><table><tr><th>Joueur</th><th>Classe</th><th class="n">É</th><th class="n">M</th><th class="n">Points</th></tr>${Rr.players.filter(p => p.team === t).sort((a, b) => b.pts - a.pts).map(p => `<tr class="${p.id === S.me ? "me" : ""}"><td>${esc(p.name)}${final && mvp && p.id === mvp.id ? " ⭐" : ""}</td><td>${esc((S.hello.classes.find(c => c.id === p.cls) || {}).name || "")}</td><td class="n">${p.k}</td><td class="n">${p.d}</td><td class="n">${p.pts}</td></tr>`).join("")}</table></div>`;
    const w = Rr.winner;
    return `<div class="board">${final ? `<div class="endbanner ${w}">${w === "draw" ? "Égalité !" : `Victoire des ${teamName(w)} !`}</div>` : ""}${tbl("blue")}${tbl("red")}${final ? `<p class="help" style="grid-column:1/-1;text-align:center">Retour au salon dans quelques secondes. ${mvp ? `Meilleur joueur : <b>${esc(mvp.name)}</b> ⭐` : ""}</p>` : `<button class="close" data-act="board">Fermer</button>`}</div>`;
  }
  function renderUI() {
    if (!S.hello || !S.roster) return;
    touchEl.hidden = !(isTouch && (S.phase === "play" || S.phase === "countdown") && S.L.alive);
    if (S.phase === "lobby") { ui.innerHTML = lobbyHTML(); bindLobby(); return; }
    if (S.phase === "end") { ui.innerHTML = boardHTML(true) + '<div id="toast" class="locktip" hidden></div>'; return; }
    const mode = S.hello.modes.find(m => m.id === S.roster.settings.mode);
    let html = `<div class="hudtop"><div class="score"><span class="b" id="sb">${S.score[0]}</span><span class="t" id="tm"></span><span class="r" id="sr">${S.score[1]}</span></div><div class="obj" id="obj">${esc(mode.short)} · objectif ${mode.limit}</div></div>
      <div class="feed" id="feed"></div>
      <div class="vitals"><span class="hp" id="hpn">100</span><div class="hpbar" id="hpb"><i style="width:100%"></i></div></div>
      <div class="ammo"><b id="am">0</b><span id="amx"> / 0</span><span class="wn" id="wn"></span><span class="rl" id="rl"></span></div>
      <div id="toast" class="locktip" hidden></div>`;
    if (S.phase === "countdown") html += `<div class="big"><b id="cd">3</b><p>${esc(mode.name)}${S.round > 1 ? ` · manche ${S.round}` : ""}</p></div>`;
    if (S.phase === "between") html += `<div class="big"><b>Manche ${S.round}</b><p>La suite arrive…</p></div>`;
    if (!S.L.alive && S.phase === "play") html += `<div class="dead"><h2>${S.deadBy ? `Éliminé par ${esc(S.deadBy)}` : "Éliminé"}</h2><p id="respawn">${S.roster.settings.mode === "elim" ? "Attends la prochaine manche…" : "Réapparition dans quelques secondes…"}</p>
      <div class="opts classes">${S.hello.classes.map(c => `<button class="opt ${S.wantClass === c.id ? "on" : ""}" data-cls="${c.id}"><b>${esc(c.name)}</b></button>`).join("")}</div></div>`;
    else if (S.phase === "play" && !isTouch && !locked && !lockFailed) html += `<div class="locktip">Clique dans le jeu pour viser à la souris</div>`;
    else if (S.phase === "play" && !isTouch && lockFailed) html += `<div class="locktip" id="edgetip">Vise en approchant la souris des bords, ou avec <kbd>←</kbd> <kbd>→</kbd></div>`;
    if (S.board) html += boardHTML(false);
    ui.innerHTML = html;
    ui.querySelectorAll("[data-cls]").forEach(b => b.onclick = () => { S.wantClass = b.dataset.cls; store.set("cls", S.wantClass); send({ t: "cls", cls: S.wantClass }); renderUI(); });
    const close = ui.querySelector('[data-act="board"]'); if (close) close.onclick = () => { S.board = false; renderUI(); };
    const et = document.getElementById("edgetip"); if (et) setTimeout(() => { et.hidden = true; }, 5000);
    renderHUDText();
  }
  function bindLobby() {
    ui.querySelectorAll("[data-team]").forEach(b => b.onclick = () => send({ t: "team", team: b.dataset.team }));
    ui.querySelectorAll("[data-cls]").forEach(b => b.onclick = () => { S.wantClass = b.dataset.cls; store.set("cls", S.wantClass); send({ t: "cls", cls: b.dataset.cls }); });
    ui.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => send({ t: "set", mode: b.dataset.mode }));
    ui.querySelectorAll("[data-map]").forEach(b => b.onclick = () => send({ t: "set", map: b.dataset.map }));
    ui.querySelectorAll("[data-diff]").forEach(b => b.onclick = () => send({ t: "set", diff: b.dataset.diff }));
    const go = ui.querySelector('[data-act="start"]'); if (go) go.onclick = () => { audio(); send({ t: "start" }); };
    const mu = ui.querySelector('[data-act="mute"]'); if (mu) mu.onclick = () => { muted = !muted; store.set("muted", muted ? "1" : "0"); renderUI(); };
    const sens = document.getElementById("sens"); if (sens) sens.oninput = () => { S.sens = parseFloat(sens.value) || 1; store.set("sens", String(S.sens)); };
  }
  const fmt = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  function renderHUDText() {
    const $ = id => document.getElementById(id);
    if (!$("sb")) return;
    $("sb").textContent = S.score[0]; $("sr").textContent = S.score[1];
    $("tm").textContent = S.phase === "play" ? fmt(S.tm) : S.phase === "countdown" ? "…" : "";
    if ($("cd")) $("cd").textContent = S.tm > 0 ? S.tm : "GO";
    const mode = S.roster && S.roster.settings.mode, obj = $("obj");
    if (obj && mode === "dom" && S.zones) obj.innerHTML = S.zones.map((z, i) => `<span class="zone ${z[0] ? "b" + z[0] : ""}">${"ABC"[i]}<i style="width:${Math.abs(z[1])}%"></i></span>`).join("") + ` <span>objectif ${S.hello.modes.find(m => m.id === "dom").limit}</span>`;
    if (obj && mode === "ctf" && S.flags) obj.innerHTML = ["blue", "red"].map((t, i) => `<span style="color:${t === "blue" ? "#9cc4ff" : "#ffaba4"}">⚑ ${["à la base", "volé !", "à terre"][S.flags[i][0]]}</span>`).join(" · ");
    if (obj && mode === "elim") obj.textContent = `Manche ${S.round} · ${S.score[0]} – ${S.score[1]} · 5 pour gagner`;
    const L = S.L, hp = Math.max(0, Math.round(L.hp));
    $("hpn").textContent = hp; $("hpb").querySelector("i").style.width = hp + "%"; $("hpb").classList.toggle("low", hp < 35);
    const wid = L.slot === 1 ? "pistolet" : ((S.hello.classes.find(c => c.id === L.cls) || {}).primary || "fusil"), w = S.hello.weapons.find(x => x.id === wid);
    $("am").textContent = L.ammo[L.slot] ?? 0; $("amx").textContent = ` / ${w ? w.mag : 0}`; $("wn").textContent = w ? w.name : "";
    const now = performance.now(); $("rl").textContent = L.reloadAt && L.reloadAt > now ? "Rechargement…" : (L.ammo[L.slot] === 0 ? "R pour recharger" : "");
    const feed = $("feed");
    if (feed) feed.innerHTML = S.feed.filter(f => now - f.at < 6000).map(f => `<div class="${f.k && f.k.id === S.me || f.v && f.v.id === S.me ? "me" : ""}">${f.k ? `<span class="${f.k.team === "blue" ? "bl" : "rd"}">${esc(f.k.name)}</span> ` : ""}${{ fusil: "▬", smg: "≡", pompe: "◖", sniper: "⌖", pistolet: "┐" }[f.w] || "✖"} <span class="${f.v && f.v.team === "blue" ? "bl" : "rd"}">${esc(f.v ? f.v.name : "?")}</span></div>`).join("");
  }

  /* ---------- boucle d'affichage ---------- */
  let last = performance.now(), hudTextAt = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (S.hello && S.roster && grid && S.phase !== "lobby") {
      stepLocal(dt, now);
      const others = interp(now);
      if (S.phase === "play" || S.phase === "countdown" || S.phase === "between") {
        if (!S.L.alive) { const me = others.get(S.me); if (me) { S.L.x = me.x; S.L.y = me.y; } }
        draw3D(now, others); drawHUD(now, others);
      } else { hg.clearRect(0, 0, HW, HH); }
      if (now - hudTextAt > 150) { hudTextAt = now; renderHUDText(); }
    } else { hg.clearRect(0, 0, HW, HH); }
    requestAnimationFrame(frame);
  }

  /* ---------- écrans d'erreur ---------- */
  function show(kind) {
    const T = {
      outside: ["Lance l'Activité Wakey depuis Discord", "Rejoins un salon vocal, clique sur l'icône de fusée (Activités) et choisis Wakey. Tout le salon peut jouer ensemble, 5 contre 5."],
      full: ["La partie est complète", "12 joueurs au maximum par salon vocal. Réessaie un peu plus tard."],
      error: ["Connexion impossible", "Ferme l'Activité et relance-la. Si ça continue, le bot est peut-être en cours de mise à jour."],
    }[kind] || ["Oups", ""];
    ui.innerHTML = `<div class="screen center"><div class="brand"><h1>FPS <span>Wakey</span></h1></div><h2>${esc(T[0])}</h2><p class="help" style="max-width:520px">${esc(T[1])}</p></div>`;
  }

  /* le menu (hub.js) se connecte une fois, puis lance le jeu choisi */
  let fpsStarted = false;
  window.Wakey = {
    login, API, instance, inDiscord, esc, ui, show, audio, tone, store,
    openLink(url) { if (inDiscord) command("OPEN_EXTERNAL_LINK", { url }).catch(() => {}); else window.open(url, "_blank", "noopener"); },
    startFPS(session) { if (fpsStarted) return; fpsStarted = true; document.body.dataset.jeu = "fps"; S.sid = session.sid; ui.innerHTML = '<div class="screen center"><div class="spin" aria-hidden="true"></div><p>Connexion à la partie…</p></div>'; connect(); requestAnimationFrame(frame); },
  };
})();
