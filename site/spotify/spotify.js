/* Wakey Playlists : un outil pour ton compte Spotify, entièrement dans ton navigateur.
 *
 * Connexion par OAuth « PKCE » (sans secret) : le jeton d'accès reste dans l'onglet (sessionStorage) et ne passe JAMAIS
 * par le serveur de Wakey. Toutes les requêtes partent directement de ton navigateur vers api.spotify.com.
 *
 * Fonctions : statistiques d'écoute, doublons d'une playlist (avec annulation), copie et fusion de playlists,
 * transfert d'un compte Spotify à un autre (par un fichier), import depuis Deezer ou une liste de titres (texte, CSV),
 * sauvegarde complète en JSON ou CSV.
 *
 * API Web Spotify depuis février 2026 : /playlists/{id}/items (et plus /tracks), champ « item » (et plus « track »),
 * bibliothèque par PUT /me/library (URI), recherche limitée à 10 résultats. On lit les deux noms de champ par sécurité.
 */
(() => {
  'use strict';

  const API = 'https://api.spotify.com/v1';
  const AUTH = 'https://accounts.spotify.com';
  const SCOPES = ['user-read-private', 'user-top-read', 'user-read-recently-played', 'user-library-read', 'user-library-modify',
    'playlist-read-private', 'playlist-read-collaborative', 'playlist-modify-private', 'playlist-modify-public'].join(' ');
  const REDIRECT = location.origin + location.pathname;          // https://wakey-bot.fr/spotify/
  const root = document.getElementById('sp-app');
  if (!root) return;

  /* ---------------- petits outils ---------------- */
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const store = {
    get: (k, area = sessionStorage) => { try { return JSON.parse(area.getItem('wkp-' + k)); } catch { return null; } },
    set: (k, v, area = sessionStorage) => { try { area.setItem('wkp-' + k, JSON.stringify(v)); } catch { /* navigation privée */ } },
    del: (k, area = sessionStorage) => { try { area.removeItem('wkp-' + k); } catch { /* rien */ } },
  };
  const chunks = (a, n) => { const out = []; for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out; };
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\s*[([].*?(feat|ft\.|with|remaster|version|live|edit|mix).*?[)\]]/g, '')
    .replace(/\s+-\s+(remaster|live|radio edit|single version|\d{4} remaster).*$/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
  const fmtDur = ms => { const m = Math.floor(ms / 60000), s = Math.floor(ms / 1000) % 60; return `${m}:${String(s).padStart(2, '0')}`; };
  const fmtNum = n => new Intl.NumberFormat('fr-FR').format(n);
  const download = (name, text, type = 'application/json') => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  const csvCell = v => /[",\n;]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? '');
  const today = () => new Date().toISOString().slice(0, 10);

  /* le titre d'un élément de playlist, quel que soit le nom du champ (« item » depuis 2026, « track » avant) */
  const trackOf = it => (it && (it.item || it.track)) || null;
  const firstArtist = t => (t && t.artists && t.artists[0] && t.artists[0].name) || '';
  const artistsOf = t => (t && t.artists ? t.artists.map(a => a.name).join(', ') : '');
  const cover = (t, size = 64) => {
    const imgs = (t && (t.album ? t.album.images : t.images)) || [];
    const img = imgs.slice().sort((a, b) => Math.abs((a.width || size) - size) - Math.abs((b.width || size) - size))[0];
    return img ? img.url : '';
  };

  /* ---------------- réglages : l'identifiant d'appli Spotify ---------------- */
  // l'appli Spotify de Wakey (site.config.json → data-client-id). Rien à régler pour le visiteur.
  const clientId = () => (root.dataset.clientId || '').trim();
  const SUPPORT = 'https://discord.gg/4rT26VksAr';   // serveur de support (le même que data-support du site)

  /* ---------------- connexion (PKCE) ---------------- */
  const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  async function login() {
    const id = clientId();
    if (!id) { toast('Wakey Playlists ouvre très bientôt : reviens dans quelques jours.', 'bad'); return; }
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    const state = b64url(crypto.getRandomValues(new Uint8Array(16)));
    store.set('pkce', { verifier, state, client: id });
    const q = new URLSearchParams({ response_type: 'code', client_id: id, scope: SCOPES, redirect_uri: REDIRECT,
      code_challenge_method: 'S256', code_challenge: challenge, state, show_dialog: 'true' });
    location.assign(`${AUTH}/authorize?${q}`);
  }
  async function tokenRequest(body) {
    const r = await fetch(`${AUTH}/api/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error_description || j.error || `connexion refusée (${r.status})`);
    const tok = { access: j.access_token, refresh: j.refresh_token || (store.get('token') || {}).refresh, until: Date.now() + (j.expires_in - 60) * 1000, client: body.client_id };
    store.set('token', tok);
    return tok;
  }
  async function finishLogin() {
    const p = new URLSearchParams(location.search);
    if (!p.has('code') && !p.has('error')) return false;
    history.replaceState(null, '', location.pathname);                // le code ne reste pas dans l'adresse
    const saved = store.get('pkce'); store.del('pkce');
    if (p.get('error')) { toast(p.get('error') === 'access_denied' ? 'Connexion annulée.' : `Spotify a refusé : ${p.get('error')}`, 'bad'); return false; }
    if (!saved || saved.state !== p.get('state')) { toast('Connexion expirée ou invalide : recommence.', 'bad'); return false; }
    await tokenRequest({ grant_type: 'authorization_code', code: p.get('code'), redirect_uri: REDIRECT, client_id: saved.client, code_verifier: saved.verifier });
    return true;
  }
  async function token() {
    let t = store.get('token');
    if (!t) throw Object.assign(new Error('non connecté'), { auth: true });
    if (Date.now() > t.until) {
      if (!t.refresh) { store.del('token'); throw Object.assign(new Error('session expirée'), { auth: true }); }
      t = await tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: t.client });
    }
    return t.access;
  }
  function logout() { store.del('token'); ME = null; cache.clear(); render(); toast('Déconnecté. Ton jeton est effacé de cet onglet.'); }

  /* ---------------- appels à l'API ---------------- */
  const cache = new Map();
  async function api(path, { method = 'GET', body, query } = {}) {
    const url = new URL(path.startsWith('http') ? path : API + path);
    if (query) for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null) url.searchParams.set(k, v);
    for (let attempt = 0; attempt < 6; attempt++) {
      const r = await fetch(url, { method, headers: { Authorization: `Bearer ${await token()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
      if (r.status === 429) {                                           // trop de requêtes : on attend ce que Spotify demande
        const wait = Math.min(30, Number(r.headers.get('Retry-After')) || 2 ** attempt);
        status(`Spotify demande de ralentir : reprise dans ${wait} s…`); await sleep(wait * 1000); continue;
      }
      if (r.status === 401 && attempt === 0) { const t = store.get('token'); if (t) { t.until = 0; store.set('token', t); } continue; }
      if (r.status === 204) return null;
      const j = await r.json().catch(() => null);
      if (!r.ok) {
        const msg = (j && j.error && (j.error.message || j.error)) || r.statusText;
        const e = new Error(r.status === 403 ? `Spotify refuse l'accès (403) : ${msg}. Ton compte n'est peut-être pas encore autorisé : demande l'accès sur le serveur Discord de Wakey.` : `${msg} (${r.status})`);
        e.status = r.status; throw e;
      }
      return j;
    }
    throw new Error('Spotify ne répond plus (trop de requêtes) : réessaie dans une minute.');
  }
  async function all(path, query = {}, max = 10000) {             // toutes les pages d'une liste
    const out = []; let next = null, first = true;
    while ((first || next) && out.length < max) {
      const j = first ? await api(path, { query: { limit: 50, ...query } }) : await api(next);
      first = false;
      const page = j.items ? j : (j.playlists || j.tracks || j.artists || j);
      out.push(...(page.items || []));
      next = page.next;
      if (out.length > 200) status(`${fmtNum(out.length)} éléments lus…`);
    }
    return out;
  }
  const playlists = async () => cache.get('playlists') || cache.set('playlists', await all('/me/playlists')).get('playlists');
  async function playlistItems(id) {
    try { return await all(`/playlists/${id}/items`, { additional_types: 'track,episode' }); }
    catch (e) { if (e.status === 404 || e.status === 403) return await all(`/playlists/${id}/tracks`); throw e; }   // anciennes applis
  }
  async function addToPlaylist(id, uris, position, onDone) {
    let pos = position, n = 0;
    for (const c of chunks(uris, 100)) {
      await api(`/playlists/${id}/items`, { method: 'POST', body: { uris: c, ...(pos !== undefined ? { position: pos } : {}) } });
      if (pos !== undefined) pos += c.length;
      n += c.length; if (onDone) onDone(n, uris.length);
    }
  }
  async function removeAll(id, uris) {                             // enlève TOUTES les occurrences de ces titres
    for (const c of chunks(uris, 100)) await api(`/playlists/${id}/items`, { method: 'DELETE', body: { items: c.map(uri => ({ uri })) } });
  }
  async function replaceAll(id, uris) {                            // la playlist devient exactement cette liste
    await api(`/playlists/${id}/items`, { method: 'PUT', body: { uris: uris.slice(0, 100) } });
    if (uris.length > 100) await addToPlaylist(id, uris.slice(100));
  }
  const createPlaylist = (name, description = '', isPublic = false) =>
    api('/me/playlists', { method: 'POST', body: { name: name.slice(0, 100), description: description.slice(0, 300), public: isPublic } });
  async function saveToLibrary(uris, onDone) {
    let n = 0;
    for (const c of chunks(uris, 40)) {
      n += c.length; if (onDone) onDone(n, uris.length);
      try { await api('/me/library', { method: 'PUT', query: { uris: c.join(',') }, body: { uris: c } }); }
      catch (e) { if (e.status === 404 || e.status === 400) await api('/me/tracks', { method: 'PUT', body: { ids: c.map(u => u.split(':').pop()) } }); else throw e; }
    }
  }

  /* ---------------- interface ---------------- */
  let ME = null;
  const TABS = [
    ['stats', 'Mes stats'], ['doublons', 'Doublons'], ['copier', 'Copier et fusionner'],
    ['transfert', 'Transferts'], ['sauvegarde', 'Sauvegarde'], ['offres', 'Gratuit et Plus'],
  ];
  let current = (location.hash || '').slice(1) || 'stats';

  function toast(msg, kind = '') {
    const t = document.createElement('div'); t.className = `sp-toast ${kind}`; t.setAttribute('role', 'status'); t.textContent = msg;
    $('#sp-toasts').appendChild(t); setTimeout(() => t.classList.add('out'), 5200); setTimeout(() => t.remove(), 5800);
  }
  function status(msg) { const s = $('#sp-status'); if (s) { s.textContent = msg || ''; s.hidden = !msg; } }
  async function busy(btn, fn) {
    const label = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.dataset.busy = '1'; }
    try { return await fn(); }
    catch (e) { if (e.auth) { logout(); toast('Ta session Spotify a expiré : reconnecte-toi.', 'bad'); } else { toast(e.message || String(e), 'bad'); job.fail(e.message || String(e)); } console.error(e); }
    finally { if (btn) { btn.disabled = false; delete btn.dataset.busy; btn.textContent = label; } status(''); }
  }
  /* Suivi d'une modification : barre de progression pendant le travail, puis un bandeau « Terminé » qui reste affiché,
     un message, le titre de l'onglet qui l'annonce si tu es ailleurs, et la page qui se recharge avec les données à jour. */
  let jobTitle = '', titleBefore = document.title, running = false;
  const job = {
    start(title) {
      jobTitle = title; running = true; const el = $('#sp-job'); el.hidden = false; el.className = 'sp-job run';
      el.innerHTML = `<b>${esc(title)}</b><div class="sp-progress"><i style="width:0"></i></div><small id="sp-job-step">Préparation…</small>`;
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    },
    step(done, total, text) {
      const el = $('#sp-job'); if (!el || el.hidden) return;
      const bar = $('.sp-progress i', el), st = $('#sp-job-step', el);
      if (bar && total) bar.style.width = `${Math.min(100, Math.round((done / total) * 100))}%`;
      if (st) st.textContent = `${text || ''}${total ? ` (${done} / ${total})` : ''}`;
    },
    finish(msg, { link, linkText = 'Ouvrir dans Spotify', undo } = {}) {
      running = false; const el = $('#sp-job'); el.className = 'sp-job ok';
      el.innerHTML = `<b>✓ Terminé : ${esc(jobTitle)}</b><p>${esc(msg)}</p><div class="sp-actions">${link ? `<a class="sp-btn" href="${esc(link)}" target="_blank" rel="noopener">${esc(linkText)}</a>` : ''}${undo ? '<button type="button" class="sp-btn" id="sp-job-undo">Annuler</button>' : ''}<button type="button" class="sp-link" id="sp-job-close">Fermer</button></div><small>${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} · la page a été mise à jour</small>`;
      $('#sp-job-close', el).addEventListener('click', () => { el.hidden = true; });
      if (undo) $('#sp-job-undo', el).addEventListener('click', e => busy(e.currentTarget, async () => { job.start(`Annulation : ${jobTitle.toLowerCase()}`); await undo(); job.finish('Tout est revenu comme avant.'); refresh(); }));
      toast(`✓ ${jobTitle} : terminé`);
      if (document.hidden) { titleBefore = document.title; document.title = `✓ Terminé · ${titleBefore}`; }
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    },
    fail(msg) { const el = $('#sp-job'); if (!running || !el) return; running = false; el.className = 'sp-job bad'; el.innerHTML = `<b>✗ Pas terminé : ${esc(jobTitle)}</b><p>${esc(msg)}</p><p class="sm">Ce qui a déjà été fait reste fait ; tu peux relancer.</p>`; },
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && document.title.startsWith('✓ Terminé · ')) document.title = titleBefore; });
  /* après une modification : on oublie ce qu'on avait lu, et la vue en cours se recharge avec les données de Spotify */
  function refresh() { cache.clear(); render(); }

  function show(tab) { current = tab; history.replaceState(null, '', '#' + tab); render(); }

  function shell() {
    root.innerHTML = `
<div class="sp-bar">
  <div class="sp-who" id="sp-who"></div>
  <nav class="sp-tabs" role="tablist" aria-label="Fonctions">${TABS.map(([id, label]) =>
    `<button type="button" role="tab" data-tab="${id}" aria-selected="${id === current}">${label}</button>`).join('')}</nav>
</div>
<p class="sp-status" id="sp-status" role="status" hidden></p>
<div class="sp-job" id="sp-job" hidden></div>
<section class="sp-panel" id="sp-panel" role="tabpanel"></section>
<div class="sp-toasts" id="sp-toasts" aria-live="polite"></div>`;
    $$('[data-tab]', root).forEach(b => b.addEventListener('click', () => show(b.dataset.tab)));
  }

  function render() {
    if (!$('#sp-panel')) shell();
    $$('[data-tab]', root).forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === current)));
    const who = $('#sp-who');
    who.innerHTML = ME
      ? `${ME.images && ME.images[0] ? `<img src="${esc(ME.images[0].url)}" alt="" width="32" height="32">` : ''}<span>Connecté : <b>${esc(ME.display_name || ME.id)}</b></span><button type="button" class="sp-link" id="sp-logout">Se déconnecter</button>`
      : `<button type="button" class="sp-btn sp-primary" id="sp-login">Se connecter avec Spotify</button><span class="sp-muted">Rien ne passe par Wakey : tout reste dans ton navigateur.</span>`;
    $('#sp-login') && $('#sp-login').addEventListener('click', e => busy(e.currentTarget, login));
    $('#sp-logout') && $('#sp-logout').addEventListener('click', logout);
    const panel = $('#sp-panel');
    const needsLogin = current !== 'offres' && !ME;
    if (needsLogin) { panel.innerHTML = loginCard(); $('#sp-login2').addEventListener('click', e => busy(e.currentTarget, login)); return; }
    ({ stats: viewStats, doublons: viewDoublons, copier: viewCopier, transfert: viewTransfert, sauvegarde: viewSauvegarde, offres: viewOffres })[current](panel);
  }

  const loginCard = () => `
<div class="sp-card sp-center">
  <h2>Connecte ton compte Spotify</h2>
  <p>Pour voir tes statistiques, nettoyer tes playlists ou les transférer, Wakey Playlists a besoin de ton accord sur Spotify. Tu peux le retirer à tout moment dans les réglages de ton compte Spotify (« Applications »).</p>
  <button type="button" class="sp-btn sp-primary" id="sp-login2">Se connecter avec Spotify</button>
  ${DENIED ? deniedCard() : `<p class="sp-muted sm">${clientId() ? 'Il te faut un compte Spotify (gratuit ou Premium). Tu peux retirer l\'accès à tout moment.' : 'Wakey Playlists ouvre très bientôt.'}</p>`}
</div>`;

  /* ---------------- Mes stats ---------------- */
  // Tout ce que l'API de Spotify laisse voir à une appli comme celle-ci : classements (4 semaines, 6 mois, toujours),
  // 50 dernières écoutes, titres likés (avec leur date), playlists. Les calculs sont faits ici, dans le navigateur.
  const RANGES = [['short_term', '4 semaines'], ['medium_term', '6 mois'], ['long_term', 'Depuis toujours']];
  const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const DAYS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
  const yearOf = t => { const d = t && t.album && t.album.release_date; return d ? Number(d.slice(0, 4)) : null; };
  const hours = ms => ms / 3600000;
  const fmtH = ms => { const h = Math.floor(hours(ms)), m = Math.round((ms % 3600000) / 60000); return h ? `${fmtNum(h)} h ${String(m).padStart(2, '0')}` : `${m} min`; };
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const countBy = (list, key) => { const m = new Map(); for (const x of list) { const k = key(x); if (k !== null && k !== undefined && k !== '') m.set(k, (m.get(k) || 0) + 1); } return m; };
  const topOf = (m, n = 10) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n);
  /* barres horizontales (classements) et colonnes (répartitions) en HTML, lisibles sans graphique */
  const hbars = (rows, fmt = v => fmtNum(v)) => { const max = Math.max(1, ...rows.map(r => r[1])); return `<ul class="sp-hbars">${rows.map(([l, v, sub]) => `<li><span class="l" title="${esc(l)}">${esc(l)}${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="b"><i style="width:${Math.max(2, Math.round((v / max) * 100))}%"></i></span><span class="v">${esc(fmt(v))}</span></li>`).join('')}</ul>`; };
  const cols = (rows, fmt = v => fmtNum(v)) => { const max = Math.max(1, ...rows.map(r => r[1])); return `<div class="sp-cols-chart" role="img" aria-label="${esc(rows.map(([l, v]) => `${l} : ${fmt(v)}`).join(', '))}">${rows.map(([l, v]) => `<div class="c" title="${esc(`${l} : ${fmt(v)}`)}"><span class="v">${v ? esc(fmt(v)) : ''}</span><i style="height:${Math.round((v / max) * 100)}%"></i><span class="l">${esc(l)}</span></div>`).join('')}</div>`; };
  const tile = (value, label, sub = '') => `<div class="sp-tile"><b>${value}</b><span>${esc(label)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;

  async function loadStats(force = false) {
    if (!force && cache.has('stats')) return cache.get('stats');
    status('Lecture de tes classements…');
    const top = {};
    for (const [r] of RANGES) {
      const [t1, t2, a1, a2] = await Promise.all([
        api('/me/top/tracks', { query: { time_range: r, limit: 50 } }), api('/me/top/tracks', { query: { time_range: r, limit: 50, offset: 49 } }).catch(() => ({ items: [] })),
        api('/me/top/artists', { query: { time_range: r, limit: 50 } }), api('/me/top/artists', { query: { time_range: r, limit: 50, offset: 49 } }).catch(() => ({ items: [] })),
      ]);
      const uniq = (a, b) => [...a, ...b.filter(x => !a.some(y => y.id === x.id))];
      top[r] = { tracks: uniq(t1.items || [], t2.items || []), artists: uniq(a1.items || [], a2.items || []) };
    }
    status('Lecture de tes dernières écoutes…');
    const recent = ((await api('/me/player/recently-played', { query: { limit: 50 } }).catch(() => ({ items: [] }))).items || []).filter(x => x.track);
    status('Lecture de tes titres likés…');
    const liked = (await all('/me/tracks', {}, 20000)).map(x => ({ t: x.track || x.item, at: x.added_at })).filter(x => x.t);
    const pls = await playlists();
    const data = { top, recent, liked, pls, at: new Date() };
    cache.set('stats', data);
    return data;
  }

  async function viewStats(panel) {
    const range = store.get('range', localStorage) || 'medium_term';
    panel.innerHTML = `
<div class="sp-head"><h2>Mes stats</h2><div class="sp-actions sp-tight"><button type="button" class="sp-btn" id="sp-st-refresh">Actualiser</button></div></div>
<p class="sp-muted sm" id="sp-st-when">Chargement de tes données Spotify…</p>
<div class="sp-tiles" id="sp-st-tiles">${'<div class="sp-tile sp-skel"></div>'.repeat(6)}</div>
<div class="sp-card"><div class="sp-head"><h3>Tes classements</h3><div class="sp-seg" role="group" aria-label="Période">${RANGES.map(([v, l]) => `<button type="button" data-range="${v}" aria-pressed="${v === range}">${l}</button>`).join('')}</div></div>
<div class="sp-grid2"><div><h4>Titres</h4><ol class="sp-list" id="sp-top-t"><li class="sp-skel"></li></ol><button type="button" class="sp-link sm" id="sp-top-more" hidden>Voir le top 100</button></div>
<div><h4>Artistes</h4><ol class="sp-list" id="sp-top-a"><li class="sp-skel"></li></ol></div></div>
<div class="sp-grid2"><div><h4>Ce top en chiffres</h4><div id="sp-top-facts"></div></div><div><h4>Tes genres</h4><div id="sp-genres"></div></div></div></div>
<div class="sp-card"><h3>Ce qui change dans tes goûts</h3><div class="sp-grid3" id="sp-trend"></div></div>
<div class="sp-grid2"><div class="sp-card"><h3>Tes titres likés, année par année</h3><div id="sp-likes-y"></div><h4>Les 12 derniers mois</h4><div id="sp-likes-m"></div></div>
<div class="sp-card"><h3>Tes époques</h3><p class="sp-muted sm">L'année de sortie des titres que tu aimes.</p><div id="sp-decades"></div><div id="sp-era-facts" class="sp-facts"></div></div></div>
<div class="sp-grid2"><div class="sp-card"><h3>Les artistes que tu likes le plus</h3><div id="sp-like-art"></div></div>
<div class="sp-card"><h3>Les albums que tu likes le plus</h3><div id="sp-like-alb"></div></div></div>
<div class="sp-card"><h3>Tes habitudes d'écoute</h3><p class="sp-muted sm" id="sp-habits-sum"></p><div class="sp-grid2"><div><h4>Selon l'heure</h4><div id="sp-hours"></div></div><div><h4>Selon le jour</h4><div id="sp-days"></div></div></div>
<h4>Tes 50 dernières écoutes</h4><ol class="sp-list sp-cols" id="sp-recent"><li class="sp-skel"></li></ol></div>
<div class="sp-card"><h3>Tes playlists</h3><div id="sp-pl-stats"></div></div>
<p class="sp-muted sm">Spotify ne donne pas le nombre total de minutes écoutées ni ton historique complet : les classements sont ceux que Spotify calcule (comme pour ton « Wrapped »), les habitudes portent sur tes 50 dernières écoutes, et le reste vient de tes titres likés et de tes playlists. Touche un titre pour l'ouvrir dans Spotify.</p>`;
    $$('[data-range]', panel).forEach(b => b.addEventListener('click', () => { store.set('range', b.dataset.range, localStorage); viewStats(panel); }));
    $('#sp-st-refresh', panel).addEventListener('click', e => busy(e.currentTarget, async () => { cache.delete('stats'); cache.delete('playlists'); await fill(true); toast('✓ Stats actualisées.'); }));
    const fill = async force => {
      const d = await loadStats(force);
      if (!panel.isConnected) return;
      $('#sp-st-when', panel).textContent = `Données lues le ${d.at.toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}.`;
      const T = d.top[range];
      /* --- chiffres clés --- */
      const likedMs = d.liked.reduce((s, x) => s + (x.t.duration_ms || 0), 0);
      const likedArtists = new Set(d.liked.flatMap(x => (x.t.artists || []).map(a => a.id || a.name)));
      const mine = d.pls.filter(p => p.owner && p.owner.id === ME.id);
      const plTracks = mine.reduce((s, p) => s + (((p.items || p.tracks) || {}).total || 0), 0);
      const first = d.liked.length ? d.liked[d.liked.length - 1].at : null;
      $('#sp-st-tiles', panel).innerHTML = [
        tile(fmtNum(d.liked.length), 'titres likés', first ? `depuis le ${new Date(first).toLocaleDateString('fr-FR', { dateStyle: 'long' })}` : ''),
        tile(fmtH(likedMs), 'de musique likée', hours(likedMs) >= 24 ? `${(hours(likedMs) / 24).toFixed(1).replace('.', ',')} jours sans pause` : 'bout à bout'),
        tile(fmtNum(likedArtists.size), 'artistes différents', 'dans tes titres likés'),
        tile(fmtNum(mine.length), 'playlists à toi', `${fmtNum(d.pls.length - mine.length)} suivies`),
        tile(fmtNum(plTracks), 'titres dans tes playlists'),
        tile(T.artists[0] ? esc(T.artists[0].name) : '–', 'ton artiste n°1', RANGES.find(r => r[0] === range)[1]),
      ].join('');
      /* --- classements --- */
      const top100 = store.get('top100') === true;
      $('#sp-top-t', panel).innerHTML = T.tracks.slice(0, top100 ? 100 : 25).map(t => trackLi(t)).join('') || '<li class="sp-muted">Pas encore assez d\'écoutes sur cette période.</li>';
      const more = $('#sp-top-more', panel); more.hidden = T.tracks.length <= 25; more.textContent = top100 ? 'Revenir au top 25' : `Voir le top ${T.tracks.length}`;
      more.onclick = () => { store.set('top100', !top100); fill(); };
      $('#sp-top-a', panel).innerHTML = T.artists.slice(0, 25).map(a => `<li><a href="${esc(a.external_urls && a.external_urls.spotify)}" target="_blank" rel="noopener">${cover(a) ? `<img src="${esc(cover(a))}" alt="" loading="lazy" width="40" height="40">` : '<span class="sp-ph"></span>'}<span><b>${esc(a.name)}</b><small>${esc((a.genres || []).slice(0, 2).join(', '))}</small></span></a></li>`).join('') || '<li class="sp-muted">Rien sur cette période.</li>';
      const tt = T.tracks, n = tt.length || 1;
      const avg = tt.reduce((s, t) => s + (t.duration_ms || 0), 0) / n;
      const years = tt.map(yearOf).filter(Boolean);
      const artInTop = countBy(tt, firstArtist);
      const pop = tt.filter(t => typeof t.popularity === 'number');
      const facts = [
        ['Durée moyenne d\'un titre', fmtDur(avg)],
        ['Titres explicites', `${pct(tt.filter(t => t.explicit).length, tt.length)} %`],
        ['Année de sortie moyenne', years.length ? String(Math.round(years.reduce((a, b) => a + b, 0) / years.length)) : '–'],
        ['Artistes différents dans ce top', `${artInTop.size} pour ${tt.length} titres`],
        ['Artiste le plus présent', topOf(artInTop, 1)[0] ? `${topOf(artInTop, 1)[0][0]} (${topOf(artInTop, 1)[0][1]} titres)` : '–'],
        ...(pop.length ? [['Popularité moyenne (0 à 100)', String(Math.round(pop.reduce((s, t) => s + t.popularity, 0) / pop.length))]] : []),
      ];
      $('#sp-top-facts', panel).innerHTML = `<dl class="sp-facts">${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
      const g = new Map(); T.artists.forEach((a, i) => (a.genres || []).forEach(x => g.set(x, (g.get(x) || 0) + (T.artists.length - i))));
      $('#sp-genres', panel).innerHTML = g.size ? hbars(topOf(g, 10), () => '') : '<p class="sp-muted sm">Spotify ne donne plus les genres des artistes aux applis comme celle-ci.</p>';
      /* --- tendances : entre 4 semaines et depuis toujours --- */
      const ids = r => new Set(d.top[r].artists.map(a => a.id));
      const S = d.top.short_term.artists, L = ids('long_term'), M = ids('medium_term');
      const rising = S.filter(a => !L.has(a.id)).slice(0, 8);
      const faithful = S.filter(a => L.has(a.id) && M.has(a.id)).slice(0, 8);
      const Sids = ids('short_term');
      const fading = d.top.long_term.artists.filter(a => !Sids.has(a.id)).slice(0, 8);
      const names = l => (l.length ? `<ul class="sp-names">${l.map(a => `<li>${esc(a.name)}</li>`).join('')}</ul>` : '<p class="sp-muted sm">Personne.</p>');
      $('#sp-trend', panel).innerHTML = `<div><h4>🔥 En ce moment</h4><p class="sp-muted sm">Dans ton top des 4 dernières semaines, pas dans celui de toujours.</p>${names(rising)}</div>
<div><h4>💎 Toujours là</h4><p class="sp-muted sm">Dans tes trois classements.</p>${names(faithful)}</div>
<div><h4>🕰️ Un peu oubliés</h4><p class="sp-muted sm">Dans ton top de toujours, plus dans celui des 4 semaines.</p>${names(fading)}</div>`;
      /* --- likes dans le temps --- */
      const byYear = countBy(d.liked, x => x.at && x.at.slice(0, 4));
      const ys = [...byYear.keys()].sort();
      $('#sp-likes-y', panel).innerHTML = ys.length ? cols(ys.map(y => [y, byYear.get(y)])) : '<p class="sp-muted sm">Aucun titre liké.</p>';
      const now = new Date(), months = [];
      for (let i = 11; i >= 0; i--) { const dt = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push([`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`, MONTHS[dt.getMonth()]]); }
      const byMonth = countBy(d.liked, x => x.at && x.at.slice(0, 7));
      $('#sp-likes-m', panel).innerHTML = cols(months.map(([k, l]) => [l, byMonth.get(k) || 0]));
      /* --- époques --- */
      const ly = d.liked.map(x => yearOf(x.t)).filter(y => y && y > 1900);
      const dec = countBy(ly, y => `${Math.floor(y / 10) * 10}`);
      const decs = [...dec.keys()].sort();
      $('#sp-decades', panel).innerHTML = decs.length ? cols(decs.map(k => [`${k.slice(2)}'s`.replace(/^0/, '0'), dec.get(k)])) : '<p class="sp-muted sm">Pas de date de sortie.</p>';
      const byY = topOf(countBy(ly, y => y), 1)[0];
      const oldest = d.liked.filter(x => yearOf(x.t)).sort((a, b) => yearOf(a.t) - yearOf(b.t))[0];
      $('#sp-era-facts', panel).innerHTML = ly.length ? `<dl class="sp-facts"><dt>Ton année préférée</dt><dd>${byY[0]} (${byY[1]} titres)</dd>
<dt>Âge moyen de tes titres</dt><dd>${Math.round(new Date().getFullYear() - ly.reduce((a, b) => a + b, 0) / ly.length)} ans</dd>
<dt>Sortis cette année</dt><dd>${pct(ly.filter(y => y === new Date().getFullYear()).length, ly.length)} %</dd>
${oldest ? `<dt>Ton titre le plus ancien</dt><dd>${esc(oldest.t.name)} (${esc(firstArtist(oldest.t))}, ${yearOf(oldest.t)})</dd>` : ''}</dl>` : '';
      /* --- artistes et albums likés --- */
      const la = new Map(); d.liked.forEach(x => (x.t.artists || []).forEach(a => la.set(a.name, (la.get(a.name) || 0) + 1)));
      $('#sp-like-art', panel).innerHTML = la.size ? hbars(topOf(la, 12), v => `${v} titres`) : '<p class="sp-muted sm">Aucun titre liké.</p>';
      const alb = new Map(); d.liked.forEach(x => { const a = x.t.album; if (a && a.album_type !== 'single') { const k = `${a.name}§${firstArtist(x.t)}`; alb.set(k, (alb.get(k) || 0) + 1); } });
      $('#sp-like-alb', panel).innerHTML = alb.size ? hbars(topOf(alb, 10).filter(([, v]) => v > 1).map(([k, v]) => [k.split('§')[0], v, k.split('§')[1]]), v => `${v} titres`) || '<p class="sp-muted sm">Aucun album avec plusieurs titres likés.</p>' : '<p class="sp-muted sm">Aucun album.</p>';
      /* --- habitudes (50 dernières écoutes) --- */
      const R = d.recent;
      if (R.length) {
        const ms = R.reduce((s, x) => s + (x.track.duration_ms || 0), 0);
        const span = (new Date(R[0].played_at) - new Date(R[R.length - 1].played_at)) || 1;
        const perDay = ms / Math.max(1, span / 86400000);
        const hrs = countBy(R, x => new Date(x.played_at).getHours());
        const dys = countBy(R, x => (new Date(x.played_at).getDay() + 6) % 7);
        const ctx = countBy(R, x => (x.context && x.context.type) || 'autre');
        const peak = topOf(hrs, 1)[0];
        const ctxName = { playlist: 'des playlists', album: 'des albums', artist: 'des pages d\'artiste', collection: 'tes titres likés', autre: 'ailleurs (radio, recherche…)' };
        const fromLikes = R.filter(x => d.liked.some(l => l.t.id === x.track.id)).length;
        $('#sp-habits-sum', panel).textContent = `${R.length} écoutes entre le ${new Date(R[R.length - 1].played_at).toLocaleDateString('fr-FR')} et le ${new Date(R[0].played_at).toLocaleDateString('fr-FR')}, soit ${fmtH(ms)} de musique (environ ${fmtH(perDay)} par jour sur cette période). Heure préférée : ${peak[0]} h. ${pct(fromLikes, R.length)} % de titres que tu as likés. Écoutés surtout depuis ${ctxName[topOf(ctx, 1)[0][0]] || topOf(ctx, 1)[0][0]}.`;
        $('#sp-hours', panel).innerHTML = cols([...Array(24)].map((_, h) => [`${h}`, hrs.get(h) || 0]));
        $('#sp-days', panel).innerHTML = cols(DAYS.map((l, i) => [l, dys.get(i) || 0]));
      } else $('#sp-habits-sum', panel).textContent = 'Aucune écoute récente.';
      $('#sp-recent', panel).innerHTML = R.map(x => trackLi(x.track, new Date(x.played_at))).join('') || '<li class="sp-muted">Aucune écoute récente.</li>';
      /* --- playlists --- */
      const sized = mine.map(p => [p.name, ((p.items || p.tracks) || {}).total || 0]).sort((a, b) => b[1] - a[1]);
      $('#sp-pl-stats', panel).innerHTML = sized.length ? `<dl class="sp-facts"><dt>Playlists à toi</dt><dd>${mine.length} (${mine.filter(p => p.public).length} publiques, ${mine.filter(p => p.collaborative).length} collaboratives)</dd>
<dt>Playlists suivies</dt><dd>${d.pls.length - mine.length}</dd><dt>Taille moyenne</dt><dd>${Math.round(plTracks / mine.length)} titres</dd>
<dt>Playlists vides</dt><dd>${sized.filter(s => !s[1]).length}</dd></dl><h4>Les plus grandes</h4>${hbars(sized.slice(0, 10), v => `${fmtNum(v)} titres`)}` : '<p class="sp-muted sm">Aucune playlist à toi.</p>';
    };
    await busy(null, () => fill(false));
  }
  const trackLi = (t, when) => t ? `<li><a href="${esc(t.external_urls && t.external_urls.spotify)}" target="_blank" rel="noopener">${cover(t) ? `<img src="${esc(cover(t))}" alt="" loading="lazy" width="40" height="40">` : '<span class="sp-ph"></span>'}<span><b>${esc(t.name)}</b><small>${esc(artistsOf(t))}${when ? ` · ${when.toLocaleString('fr-FR', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}</small></span></a></li>` : '';

  /* sélecteur de playlists (celles que tu possèdes, sauf si others) */
  async function playlistPicker(el, { multiple = false, owned = true, onChange } = {}) {
    const list = (await playlists()).filter(p => p && (!owned || (p.owner && ME && p.owner.id === ME.id) || p.collaborative));
    const count = p => (p.items && p.items.total) ?? (p.tracks && p.tracks.total) ?? '?';
    el.innerHTML = list.length ? `<div class="sp-picks">${list.map(p => `
<label class="sp-pick"><input type="${multiple ? 'checkbox' : 'radio'}" name="pl-${el.id}" value="${esc(p.id)}">
${cover(p) ? `<img src="${esc(cover(p))}" alt="" loading="lazy" width="44" height="44">` : '<span class="sp-ph"></span>'}
<span><b>${esc(p.name)}</b><small>${count(p)} titres${p.collaborative ? ' · collaborative' : ''}</small></span></label>`).join('')}</div>` : '<p class="sp-muted">Aucune playlist à toi pour l\'instant.</p>';
    $$('input', el).forEach(i => i.addEventListener('change', () => onChange && onChange($$('input:checked', el).map(x => list.find(p => p.id === x.value)))));
    return list;
  }

  /* ---------------- Doublons ---------------- */
  function findDuplicates(items) {
    // items : [{ i, uri, name, artist, ms, local }] dans l'ordre de la playlist
    const groups = [];
    const byUri = new Map(), byKey = new Map();
    for (const x of items) {
      if (x.local || !x.uri) continue;                               // fichiers locaux : on n'y touche pas
      (byUri.get(x.uri) || byUri.set(x.uri, []).get(x.uri)).push(x);
      const k = norm(x.name) + '|' + norm(x.artist);
      (byKey.get(k) || byKey.set(k, []).get(k)).push(x);
    }
    const seen = new Set();
    for (const g of byUri.values()) if (g.length > 1) { groups.push({ kind: 'exact', list: g }); g.forEach(x => seen.add(x.i)); }
    for (const g of byKey.values()) {
      const firsts = g.filter((x, idx) => g.findIndex(y => y.uri === x.uri) === idx);   // une version par lien
      if (firsts.length > 1) groups.push({ kind: 'probable', list: firsts });            // même titre et artiste, versions différentes
    }
    return groups;
  }
  /* applique : garde l'ordre, retire les positions choisies. Seuls les titres touchés sont retirés puis remis à leur place. */
  async function applyRemoval(id, items, removeIdx, onStep = () => {}) {
    const final = items.filter(x => !removeIdx.has(x.i));
    const touched = new Set(items.filter(x => removeIdx.has(x.i)).map(x => x.uri));
    const back = [];
    final.forEach((x, pos) => { if (touched.has(x.uri)) back.push([pos, x.uri]); });
    const total = 1 + back.length;
    onStep(0, total, 'Retrait des titres en double');
    await removeAll(id, [...touched]);
    let k = 1; onStep(k, total, 'Remise en place des titres gardés');
    for (const [pos, uri] of back) { await addToPlaylist(id, [uri], pos); onStep(++k, total, 'Remise en place des titres gardés'); }   // ordre croissant : chaque position est juste
    return final;
  }
  let reopen = null;      // après un nettoyage : la même playlist est rechargée et réanalysée
  function viewDoublons(panel) {
    panel.innerHTML = `
<div class="sp-head"><h2>Enlever les doublons d'une playlist</h2></div>
<p class="sp-muted">Choisis une playlist : Wakey cherche les titres <b>présents plusieurs fois</b> (exactement le même titre) et ceux qui sont <b>probablement les mêmes</b> (même nom et même artiste, mais une autre version : single, album, remaster…). Tu choisis ce que tu enlèves ; le premier exemplaire de chaque titre est gardé à sa place.</p>
<div class="sp-card"><h3>1. La playlist</h3><div id="sp-dd-pick"><p class="sp-skel"></p></div></div>
<div class="sp-card" id="sp-dd-res" hidden></div>`;
    busy(null, async () => {
      const list = await playlistPicker($('#sp-dd-pick', panel), { onChange: ([p]) => p && analyse(p) });
      if (reopen) { const id = reopen; reopen = null; const inp = $(`input[value="${CSS.escape(id)}"]`, panel); const p = list.find(x => x.id === id); if (inp && p) { inp.checked = true; analyse(p); } }
    });
    async function analyse(p) {
      const res = $('#sp-dd-res', panel); res.hidden = false; res.innerHTML = '<p class="sp-skel"></p>';
      await busy(null, async () => {
        status(`Lecture de « ${p.name} »…`);
        const raw = await playlistItems(p.id);
        const items = raw.map((it, i) => { const t = trackOf(it); return t ? { i, uri: t.uri, name: t.name, artist: firstArtist(t), artists: artistsOf(t), ms: t.duration_ms, local: t.is_local || it.is_local, img: cover(t, 40), url: t.external_urls && t.external_urls.spotify } : { i, local: true }; });
        const groups = findDuplicates(items);
        const exact = groups.filter(g => g.kind === 'exact'), prob = groups.filter(g => g.kind === 'probable');
        if (!groups.length) { res.innerHTML = `<h3>2. Résultat</h3><p class="sp-ok">✓ Aucun doublon dans « ${esc(p.name)} » (${items.length} titres).</p>`; return; }
        const row = (x, checked, first) => `<label class="sp-row${first ? ' keep' : ''}"><input type="checkbox" data-i="${x.i}"${checked ? ' checked' : ''}${first ? ' disabled' : ''}>
          ${x.img ? `<img src="${esc(x.img)}" alt="" width="36" height="36" loading="lazy">` : '<span class="sp-ph"></span>'}
          <span><b>${esc(x.name)}</b><small>${esc(x.artists)} · ${fmtDur(x.ms || 0)} · position ${x.i + 1}${first ? ' · <em>gardé</em>' : ''}</small></span></label>`;
        res.innerHTML = `<h3>2. ${exact.length + prob.length} groupe(s) trouvés dans « ${esc(p.name)} »</h3>
${exact.length ? `<h4>Doublons exacts (${exact.reduce((s, g) => s + g.list.length - 1, 0)} en trop)</h4>${exact.map(g => `<div class="sp-group">${g.list.map((x, k) => row(x, k > 0, k === 0)).join('')}</div>`).join('')}` : ''}
${prob.length ? `<h4>Probablement les mêmes (versions différentes) : à toi de voir</h4>${prob.map(g => `<div class="sp-group">${g.list.map((x, k) => row(x, false, k === 0)).join('')}</div>`).join('')}` : ''}
<div class="sp-actions"><button type="button" class="sp-btn sp-primary" id="sp-dd-go">Enlever la sélection</button>
<button type="button" class="sp-btn" id="sp-dd-backup">Télécharger une copie de sauvegarde</button></div>
<p class="sp-muted sm">Les titres touchés sont retirés puis remis à leur place : leur date d'ajout devient celle d'aujourd'hui. Un bouton « Annuler » apparaît après.</p>`;
        const backup = () => download(`playlist-${p.name.replace(/[^\w-]+/g, '_')}-${today()}.json`, JSON.stringify({ app: 'Wakey Playlists', type: 'playlist', name: p.name, id: p.id, savedAt: new Date().toISOString(), uris: items.filter(x => x.uri && !x.local).map(x => x.uri) }, null, 1));
        $('#sp-dd-backup', res).addEventListener('click', backup);
        $('#sp-dd-go', res).addEventListener('click', e => busy(e.currentTarget, async () => {
          const rm = new Set($$('input[data-i]:checked', res).map(x => Number(x.dataset.i)));
          if (!rm.size) { toast('Coche d\'abord les titres à enlever.'); return; }
          if (!confirm(`Enlever ${rm.size} titre(s) de « ${p.name} » ?`)) return;
          const before = items.filter(x => x.uri && !x.local).map(x => x.uri);
          job.start(`Doublons de « ${p.name} »`);
          await applyRemoval(p.id, items, rm, (d, t, txt) => job.step(d, t, txt));
          job.finish(`${rm.size} titre(s) enlevé(s) de « ${p.name} », qui compte maintenant ${items.length - rm.size} titres.`, { link: p.external_urls && p.external_urls.spotify, undo: () => replaceAll(p.id, before) });
          reopen = p.id; refresh();
        }));
      });
    }
  }

  /* ---------------- Copier et fusionner ---------------- */
  function viewCopier(panel) {
    panel.innerHTML = `
<div class="sp-head"><h2>Copier ou fusionner des playlists</h2></div>
<p class="sp-muted">Choisis une ou plusieurs playlists (même celles des autres que tu suis) : Wakey crée une nouvelle playlist avec tous leurs titres, dans l'ordre.</p>
<div class="sp-card"><h3>1. Les playlists</h3><div id="sp-cp-pick"><p class="sp-skel"></p></div></div>
<div class="sp-card"><h3>2. La nouvelle playlist</h3>
<label class="sp-field"><span>Nom</span><input id="sp-cp-name" maxlength="100" placeholder="Ma fusion"></label>
<label class="sp-check"><input type="checkbox" id="sp-cp-dedupe" checked> Sans doublons</label>
<label class="sp-check"><input type="checkbox" id="sp-cp-shuffle"> Mélanger l'ordre</label>
<label class="sp-check"><input type="checkbox" id="sp-cp-public"> Publique</label>
<div class="sp-actions"><button type="button" class="sp-btn sp-primary" id="sp-cp-go">Créer la playlist</button></div><div id="sp-cp-res"></div></div>`;
    let chosen = [];
    busy(null, () => playlistPicker($('#sp-cp-pick', panel), { multiple: true, owned: false, onChange: l => {
      chosen = l; const n = $('#sp-cp-name', panel);
      if (!n.dataset.touched) n.value = l.length === 1 ? `${l[0].name} (copie)` : l.length ? l.map(p => p.name).slice(0, 3).join(' + ') : '';
    } }));
    $('#sp-cp-name', panel).addEventListener('input', e => { e.target.dataset.touched = '1'; });
    $('#sp-cp-go', panel).addEventListener('click', e => busy(e.currentTarget, async () => {
      if (!chosen.length) { toast('Choisis au moins une playlist.'); return; }
      const name = $('#sp-cp-name', panel).value.trim() || 'Nouvelle playlist';
      let uris = [];
      job.start(`Création de « ${name} »`);
      for (const [k, p] of chosen.entries()) {
        job.step(k, chosen.length, `Lecture de « ${p.name} »`);
        try { uris.push(...(await playlistItems(p.id)).map(trackOf).filter(t => t && t.uri && !t.is_local).map(t => t.uri)); }
        catch (err) { toast(`« ${p.name} » : ${err.message}`, 'bad'); }
      }
      const total = uris.length;
      if ($('#sp-cp-dedupe', panel).checked) uris = [...new Set(uris)];
      if ($('#sp-cp-shuffle', panel).checked) for (let i = uris.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [uris[i], uris[j]] = [uris[j], uris[i]]; }
      if (!uris.length) { toast('Ces playlists ne contiennent aucun titre lisible.', 'bad'); return; }
      const pl = await createPlaylist(name, `Créée avec Wakey Playlists à partir de : ${chosen.map(p => p.name).join(', ')}`, $('#sp-cp-public', panel).checked);
      await addToPlaylist(pl.id, uris, undefined, (d, t) => job.step(d, t, 'Ajout des titres'));
      job.finish(`« ${name} » est créée avec ${uris.length} titres${total !== uris.length ? ` (${total - uris.length} doublons laissés de côté)` : ''}.`, { link: pl.external_urls && pl.external_urls.spotify });
      refresh();
    }));
  }

  /* ---------------- Transferts ---------------- */
  function viewTransfert(panel) {
    panel.innerHTML = `
<div class="sp-head"><h2>Transferts</h2></div>
<div class="sp-grid2">
<div class="sp-card"><h3>D'un compte Spotify à un autre</h3>
<ol class="sp-steps"><li>Connecté avec l'<b>ancien</b> compte, télécharge son fichier de transfert.</li><li>Déconnecte-toi, connecte le <b>nouveau</b> compte.</li><li>Ouvre le fichier ici : choisis ce que tu reprends.</li></ol>
<div class="sp-actions"><button type="button" class="sp-btn" id="sp-tr-export">1. Télécharger le fichier de transfert</button>
<label class="sp-btn sp-file">3. Ouvrir un fichier de transfert<input type="file" id="sp-tr-file" accept=".json,application/json" hidden></label></div>
<p class="sp-muted sm">Le fichier contient tes playlists et tes titres likés (leurs liens Spotify), rien d'autre. Les deux comptes doivent pouvoir se connecter à Wakey Playlists.</p></div>
<div class="sp-card"><h3>Depuis une autre plateforme</h3>
<p>Colle un lien de playlist <b>Deezer</b> publique, ou une liste de titres (une ligne « Artiste - Titre »), ou ouvre un fichier <b>CSV</b> (export d'Apple Music, YouTube Music, Deezer, Exportify…).</p>
<label class="sp-field"><span>Lien Deezer ou liste de titres</span><textarea id="sp-im-text" rows="5" placeholder="https://www.deezer.com/fr/playlist/1234567890&#10;ou&#10;Daft Punk - One More Time&#10;Aya Nakamura - Djadja"></textarea></label>
<div class="sp-actions"><button type="button" class="sp-btn sp-primary" id="sp-im-go">Chercher les titres sur Spotify</button>
<label class="sp-btn sp-file">Ouvrir un CSV<input type="file" id="sp-im-csv" accept=".csv,.txt,text/csv,text/plain" hidden></label></div>
<p class="sp-muted sm">YouTube et Apple Music ne donnent pas leurs playlists sans compte : copie la liste des titres, ou exporte-la en CSV.</p></div>
</div>
<div class="sp-card" id="sp-tr-res" hidden></div>`;
    $('#sp-tr-export', panel).addEventListener('click', e => busy(e.currentTarget, async () => download(`transfert-spotify-${ME.id}-${today()}.json`, JSON.stringify(await exportAccount(), null, 1))));
    $('#sp-tr-file', panel).addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) busy(null, async () => importFile(JSON.parse(await f.text()), $('#sp-tr-res', panel))); });
    $('#sp-im-go', panel).addEventListener('click', e => busy(e.currentTarget, async () => matchList(await parseSource($('#sp-im-text', panel).value), $('#sp-tr-res', panel))));
    $('#sp-im-csv', panel).addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) busy(null, async () => matchList(parseCsv(await f.text(), f.name), $('#sp-tr-res', panel))); });
  }
  async function exportAccount({ withFollowed = true } = {}) {
    status('Lecture de tes titres likés…');
    const liked = (await all('/me/tracks')).map(x => x.track || x.item).filter(Boolean);
    const pls = [];
    for (const p of await playlists()) {
      const mine = p.owner && p.owner.id === ME.id;
      if (!mine && !withFollowed) continue;
      status(`Lecture de « ${p.name} »…`);
      let tracks = [];
      try { tracks = (await playlistItems(p.id)).map(trackOf).filter(t => t && t.uri && !t.is_local); } catch { /* playlist d'un autre : contenu non donné par Spotify */ }
      pls.push({ name: p.name, description: p.description || '', public: !!p.public, mine, id: p.id, owner: p.owner && p.owner.display_name, uris: tracks.map(t => t.uri), titles: tracks.map(t => `${firstArtist(t)} - ${t.name}`) });
    }
    return { app: 'Wakey Playlists', type: 'compte', version: 1, from: ME.id, exportedAt: new Date().toISOString(),
      liked: liked.map(t => t.uri), likedTitles: liked.map(t => `${firstArtist(t)} - ${t.name}`), playlists: pls };
  }
  async function importFile(data, res) {
    res.hidden = false;
    if (!data || data.app !== 'Wakey Playlists') { res.innerHTML = '<p class="sp-bad">Ce fichier ne vient pas de Wakey Playlists.</p>'; return; }
    if (data.type === 'playlist') data = { ...data, liked: [], playlists: [{ name: data.name, uris: data.uris, mine: true }] };
    const pls = data.playlists || [];
    res.innerHTML = `<h3>Reprendre sur le compte « ${esc(ME.display_name || ME.id)} »</h3>
${data.from === ME.id ? '<p class="sp-warn">Attention : c\'est le même compte que celui du fichier. Tout serait en double.</p>' : ''}
${(data.liked || []).length ? `<label class="sp-check"><input type="checkbox" id="sp-im-liked" checked> Les ${fmtNum(data.liked.length)} titres likés</label>` : ''}
<div class="sp-picks">${pls.map((p, i) => `<label class="sp-pick"><input type="checkbox" data-p="${i}"${p.mine !== false ? ' checked' : ''}><span class="sp-ph"></span><span><b>${esc(p.name)}</b><small>${p.uris.length} titres${p.mine === false ? ` · de ${esc(p.owner || 'quelqu\'un d\'autre')} (copie)` : ''}</small></span></label>`).join('')}</div>
<div class="sp-actions"><button type="button" class="sp-btn sp-primary" id="sp-im-apply">Reprendre la sélection</button></div><div id="sp-im-out"></div>`;
    $('#sp-im-apply', res).addEventListener('click', e => busy(e.currentTarget, async () => {
      const chosen = $$('input[data-p]:checked', res).map(x => pls[Number(x.dataset.p)]);
      const withLiked = !!($('#sp-im-liked', res) && $('#sp-im-liked', res).checked);
      const total = chosen.reduce((s2, p) => s2 + p.uris.length + 1, 0) + (withLiked ? data.liked.length : 0);
      let done = 0;
      job.start(`Transfert vers « ${ME.display_name || ME.id} »`);
      for (const p of chosen) {
        job.step(done, total, `Création de « ${p.name} »`);
        const pl = await createPlaylist(p.name, p.description || 'Reprise avec Wakey Playlists', !!p.public); done++;
        if (p.uris.length) { const base = done; await addToPlaylist(pl.id, p.uris, undefined, d => job.step(base + d, total, `« ${p.name} »`)); done += p.uris.length; }
      }
      if (withLiked) { const base = done; await saveToLibrary([...data.liked].reverse(), d => job.step(base + d, total, 'Titres likés')); }
      job.finish(`${chosen.length} playlist(s)${withLiked ? ` et ${fmtNum(data.liked.length)} titres likés` : ''} repris sur ce compte.`, { link: 'https://open.spotify.com/collection/playlists', linkText: 'Voir mes playlists dans Spotify' });
      refresh();
    }));
  }

  /* une liste de titres à chercher : [{ artist, title, uri?, ms? }] */
  async function parseSource(text) {
    const t = text.trim();
    if (!t) throw new Error('Colle un lien Deezer ou une liste de titres.');
    const dz = t.match(/deezer\.com\/(?:[a-z]{2}\/)?playlist\/(\d+)/i) || t.match(/^(\d{6,})$/);
    if (dz) return { name: null, list: await deezerPlaylist(dz[1]) };
    if (/link\.deezer\.com|deezer\.page\.link/i.test(t)) throw new Error('Ce lien Deezer court ne donne pas l\'adresse de la playlist : ouvre-le, puis copie l\'adresse complète (deezer.com/…/playlist/…).');
    if (/spotify\.com\/playlist/i.test(t)) throw new Error('C\'est déjà une playlist Spotify : utilise « Copier et fusionner ».');
    return { name: null, list: t.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(splitLine) };
  }
  const splitLine = l => {
    const m = l.replace(/^\d+[.)]\s*/, '').split(/\s+[-–—]\s+|\t/);
    return m.length >= 2 ? { artist: m[0].trim(), title: m.slice(1).join(' - ').trim() } : { artist: '', title: l.trim() };
  };
  /* Deezer : son API publique répond en JSONP (sans clé, sans compte) */
  function jsonp(url) {
    return new Promise((resolve, reject) => {
      const cb = 'wkdz' + Math.random().toString(36).slice(2);
      const s = document.createElement('script');
      const done = () => { delete window[cb]; s.remove(); clearTimeout(timer); };
      const timer = setTimeout(() => { done(); reject(new Error('Deezer ne répond pas')); }, 15000);
      window[cb] = j => { done(); resolve(j); };
      s.src = `${url}${url.includes('?') ? '&' : '?'}output=jsonp&callback=${cb}`;
      s.onerror = () => { done(); reject(new Error('Deezer injoignable')); };
      document.head.appendChild(s);
    });
  }
  async function deezerPlaylist(id) {
    status('Lecture de la playlist Deezer…');
    const info = await jsonp(`https://api.deezer.com/playlist/${id}`);
    if (info.error) throw new Error(`Deezer : ${info.error.message || 'playlist introuvable ou privée'}`);
    const list = [];
    for (let index = 0; index < 5000; index += 100) {
      const page = await jsonp(`https://api.deezer.com/playlist/${id}/tracks?index=${index}&limit=100`);
      (page.data || []).forEach(x => list.push({ artist: x.artist && x.artist.name, title: x.title, ms: (x.duration || 0) * 1000, album: x.album && x.album.title }));
      if (!page.next) break;
    }
    list.name = info.title;
    return list;
  }
  function parseCsv(text, filename) {
    const rows = []; let row = [], cell = '', q = false;
    const sep = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
      else if (c === '"') q = true; else if (c === sep) { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (c !== '\r') cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    const head = (rows[0] || []).map(h => norm(h));
    const col = (...names) => head.findIndex(h => names.some(n => h === n || h.includes(n)));
    const cUri = col('track uri', 'spotify uri', 'uri'), cTitle = col('track name', 'title', 'titre', 'name', 'song'), cArtist = col('artist name s', 'artist name', 'artist', 'artiste'), cAlbum = col('album');
    const hasHead = cTitle >= 0 || cUri >= 0;
    const list = (hasHead ? rows.slice(1) : rows).filter(r => r.some(Boolean)).map(r => hasHead
      ? { uri: cUri >= 0 && /^spotify:track:/.test(r[cUri]) ? r[cUri] : undefined, title: r[cTitle] || '', artist: (r[cArtist] || '').split(/[,;]/)[0], album: cAlbum >= 0 ? r[cAlbum] : '' }
      : splitLine(r.join(' - ')));
    return { name: filename.replace(/\.(csv|txt)$/i, ''), list };
  }
  async function searchTrack(x) {
    if (x.uri) return { t: { uri: x.uri, name: x.title, artists: [{ name: x.artist }] }, score: 1 };
    const q = x.artist ? `track:${x.title.replace(/[:"]/g, ' ')} artist:${x.artist.replace(/[:"]/g, ' ')}` : x.title;
    let j = await api('/search', { query: { q, type: 'track', limit: 10 } });
    let found = (j.tracks && j.tracks.items) || [];
    if (!found.length && x.artist) { j = await api('/search', { query: { q: `${x.artist} ${x.title}`, type: 'track', limit: 10 } }); found = (j.tracks && j.tracks.items) || []; }
    let best = null, bestScore = 0;
    for (const t of found) {
      let s = 0;
      const nt = norm(t.name), nx = norm(x.title);
      s += nt === nx ? 0.55 : (nt.includes(nx) || nx.includes(nt)) ? 0.35 : 0;
      if (x.artist) s += t.artists.some(a => norm(a.name) === norm(x.artist)) ? 0.35 : t.artists.some(a => norm(a.name).includes(norm(x.artist)) || norm(x.artist).includes(norm(a.name))) ? 0.2 : 0; else s += 0.2;
      if (x.ms) s += Math.abs(t.duration_ms - x.ms) < 4000 ? 0.1 : Math.abs(t.duration_ms - x.ms) < 15000 ? 0.05 : -0.05;
      if (s > bestScore) { best = t; bestScore = s; }
    }
    return { t: best, score: bestScore };
  }
  async function matchList(src, res) {
    const list = src.list.filter(x => x.title || x.uri);
    if (!list.length) throw new Error('Aucun titre reconnu.');
    if (list.length > 2000) throw new Error('Plus de 2 000 titres : découpe la liste en plusieurs morceaux.');
    res.hidden = false; res.innerHTML = `<h3>Recherche sur Spotify</h3><div class="sp-progress"><i style="width:0"></i></div><p class="sp-muted sm" id="sp-m-n">0 / ${list.length}</p>`;
    const out = [];
    for (let i = 0; i < list.length; i++) {
      try { out.push({ x: list[i], ...(await searchTrack(list[i])) }); } catch (e) { if (e.auth) throw e; out.push({ x: list[i], t: null, score: 0 }); }
      $('.sp-progress i', res).style.width = `${Math.round(((i + 1) / list.length) * 100)}%`; $('#sp-m-n', res).textContent = `${i + 1} / ${list.length}`;
    }
    const ok = out.filter(r => r.t && r.score >= 0.6).length, doubt = out.filter(r => r.t && r.score < 0.6).length, miss = out.filter(r => !r.t).length;
    res.innerHTML = `<h3>${ok} trouvés, ${doubt} incertains, ${miss} introuvables</h3>
<label class="sp-field"><span>Nom de la nouvelle playlist</span><input id="sp-m-name" maxlength="100" value="${esc(src.name || src.list.name || 'Import ' + today())}"></label>
<div class="sp-matches">${out.map((r, i) => `<label class="sp-row ${!r.t ? 'miss' : r.score < 0.6 ? 'doubt' : ''}"><input type="checkbox" data-m="${i}"${r.t && r.score >= 0.6 ? ' checked' : ''}${r.t ? '' : ' disabled'}>
<span class="sp-src">${esc(r.x.artist ? `${r.x.artist} - ${r.x.title}` : r.x.title)}</span><span class="sp-arrow">→</span>
<span>${r.t ? `<b>${esc(r.t.name)}</b><small>${esc(artistsOf(r.t))}${r.score < 0.6 ? ' · à vérifier' : ''}</small>` : '<small>introuvable sur Spotify</small>'}</span></label>`).join('')}</div>
<div class="sp-actions"><button type="button" class="sp-btn sp-primary" id="sp-m-go">Créer la playlist</button>
<button type="button" class="sp-btn" id="sp-m-miss"${miss ? '' : ' hidden'}>Télécharger la liste des introuvables</button></div><div id="sp-m-out"></div>`;
    $('#sp-m-miss', res).addEventListener('click', () => download(`introuvables-${today()}.txt`, out.filter(r => !r.t).map(r => `${r.x.artist} - ${r.x.title}`).join('\n'), 'text/plain'));
    $('#sp-m-go', res).addEventListener('click', e => busy(e.currentTarget, async () => {
      const uris = [...new Set($$('input[data-m]:checked', res).map(x => out[Number(x.dataset.m)].t.uri))];
      if (!uris.length) { toast('Aucun titre coché.'); return; }
      const name = $('#sp-m-name', res).value.trim() || 'Import';
      job.start(`Import de « ${name} »`);
      const pl = await createPlaylist(name, 'Importée avec Wakey Playlists');
      await addToPlaylist(pl.id, uris, undefined, (d, t) => job.step(d, t, 'Ajout des titres'));
      job.finish(`« ${name} » est créée avec ${uris.length} titres${miss ? ` (${miss} introuvable(s) sur Spotify)` : ''}.`, { link: pl.external_urls && pl.external_urls.spotify });
      refresh();
    }));
  }

  /* ---------------- Sauvegarde ---------------- */
  function viewSauvegarde(panel) {
    panel.innerHTML = `
<div class="sp-head"><h2>Sauvegarder mon compte</h2></div>
<div class="sp-card"><p>Télécharge toutes tes playlists et tes titres likés. Le fichier <b>JSON</b> se réimporte ici (onglet Transferts) ; le <b>CSV</b> s'ouvre dans Excel, Google Sheets ou LibreOffice.</p>
<label class="sp-check"><input type="checkbox" id="sp-bk-followed" checked> Inclure les playlists des autres que je suis</label>
<div class="sp-actions"><button type="button" class="sp-btn sp-primary" id="sp-bk-json">Télécharger en JSON</button><button type="button" class="sp-btn" id="sp-bk-csv">Télécharger en CSV</button></div>
<p class="sp-muted sm" id="sp-bk-sum"></p></div>`;
    const go = fmt => e => busy(e.currentTarget, async () => {
      const data = await exportAccount({ withFollowed: $('#sp-bk-followed', panel).checked });
      if (fmt === 'json') download(`sauvegarde-spotify-${ME.id}-${today()}.json`, JSON.stringify(data, null, 1));
      else {
        const lines = [['Playlist', 'Position', 'Artiste - Titre', 'URI Spotify'].map(csvCell).join(',')];
        data.liked.forEach((u, i) => lines.push(['Titres likés', i + 1, data.likedTitles[i], u].map(csvCell).join(',')));
        data.playlists.forEach(p => p.uris.forEach((u, i) => lines.push([p.name, i + 1, p.titles[i], u].map(csvCell).join(','))));
        download(`sauvegarde-spotify-${ME.id}-${today()}.csv`, '﻿' + lines.join('\n'), 'text/csv');
      }
      $('#sp-bk-sum', panel).textContent = `Sauvegardé : ${data.playlists.length} playlists et ${fmtNum(data.liked.length)} titres likés.`;
    });
    $('#sp-bk-json', panel).addEventListener('click', go('json'));
    $('#sp-bk-csv', panel).addEventListener('click', go('csv'));
  }

  /* ---------------- Gratuit et Plus ---------------- */
  function viewOffres(panel) {
    const free = ['Tes statistiques (titres, artistes, écoutes récentes)', 'Doublons d\'une playlist, avec annulation', 'Copier, fusionner et mélanger des playlists', 'Transfert d\'un compte Spotify à un autre', 'Import depuis Deezer, une liste de titres ou un CSV', 'Sauvegarde complète en JSON et en CSV'];
    const plus = ['Sauvegarde automatique chaque semaine', 'Nettoyage automatique des doublons', 'Historique de tes stats mois par mois', 'Playlists intelligentes mises à jour toutes seules', 'Transferts sans limite de taille'];
    panel.innerHTML = `
<div class="sp-head"><h2>Gratuit et Plus</h2></div>
<div class="sp-grid2 sp-plans">
<div class="sp-card sp-plan"><h3>Gratuit</h3><p class="sp-price">0 €</p><ul>${free.map(x => `<li>${esc(x)}</li>`).join('')}</ul><p class="sp-muted sm">Disponible maintenant.</p></div>
<div class="sp-card sp-plan sp-soon"><h3>Plus <span class="sp-badge">Bientôt</span></h3><p class="sp-price">À venir</p><ul>${plus.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
<p class="sp-muted sm">Ces fonctions tourneraient sans toi, sur le serveur de Wakey. Spotify ne les autorise qu'aux applis qu'il a validées, et réserve cette validation aux entreprises qui ont déjà 250 000 utilisateurs par mois. Le Plus ouvrira si cette règle change ; rien n'est en vente pour l'instant.</p></div>
</div>`;
  }

  /* Spotify n'ouvre une appli non validée qu'aux comptes que son propriétaire a ajoutés : un refus (403) le dit clairement */
  let DENIED = false;
  const deniedCard = () => `<div class="sp-denied"><b>Ton compte Spotify n'a pas encore accès.</b>
<p>Spotify ne laisse les nouvelles applis comme celle-ci s'ouvrir qu'aux comptes ajoutés un par un par leur créateur. Demande l'accès sur le serveur Discord de Wakey, en donnant l'adresse e-mail de ton compte Spotify (en message privé au staff) : tu pourras te connecter dès qu'il est ajouté.</p>
<a class="sp-btn" href="${SUPPORT}" data-support target="_blank" rel="noopener">Demander l'accès sur Discord</a></div>`;

  /* ---------------- démarrage ---------------- */
  async function start() {
    shell();
    try { await finishLogin(); } catch (e) { toast(e.message, 'bad'); }
    if (store.get('token')) {
      try { ME = await api('/me'); }
      catch (e) { store.del('token'); ME = null; DENIED = e.status === 403; if (!DENIED) toast(`Connexion impossible : ${e.message}`, 'bad'); }
    }
    if (!TABS.some(([id]) => id === current)) current = 'stats';
    render();
  }
  window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (TABS.some(([id]) => id === h) && h !== current) { current = h; render(); } });
  start();
})();
