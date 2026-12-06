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
  // celui du site (site.config.json → data-client-id), ou le tien (Réglages) : Spotify limite chaque appli à 5 comptes,
  // utiliser ta propre appli te laisse l'utiliser même si celle de Wakey est complète.
  const clientId = () => (store.get('own-client-id', localStorage) || root.dataset.clientId || '').trim();

  /* ---------------- connexion (PKCE) ---------------- */
  const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  async function login() {
    const id = clientId();
    if (!id) { toast('Il manque l\'identifiant de l\'appli Spotify : voir « Réglages ».', 'bad'); show('reglages'); return; }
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
        const e = new Error(r.status === 403 ? `accès refusé par Spotify (403) : ${msg}. Ton compte est-il bien autorisé dans l'appli Spotify (voir « Réglages ») ?` : `${msg} (${r.status})`);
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
  async function addToPlaylist(id, uris, position) {
    let pos = position;
    for (const c of chunks(uris, 100)) {
      await api(`/playlists/${id}/items`, { method: 'POST', body: { uris: c, ...(pos !== undefined ? { position: pos } : {}) } });
      if (pos !== undefined) pos += c.length;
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
  async function saveToLibrary(uris) {
    for (const c of chunks(uris, 40)) {
      try { await api('/me/library', { method: 'PUT', query: { uris: c.join(',') }, body: { uris: c } }); }
      catch (e) { if (e.status === 404 || e.status === 400) await api('/me/tracks', { method: 'PUT', body: { ids: c.map(u => u.split(':').pop()) } }); else throw e; }
    }
  }

  /* ---------------- interface ---------------- */
  let ME = null;
  const TABS = [
    ['stats', 'Mes stats'], ['doublons', 'Doublons'], ['copier', 'Copier et fusionner'],
    ['transfert', 'Transferts'], ['sauvegarde', 'Sauvegarde'], ['offres', 'Gratuit et Plus'], ['reglages', 'Réglages'],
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
    catch (e) { if (e.auth) { logout(); toast('Ta session Spotify a expiré : reconnecte-toi.', 'bad'); } else toast(e.message || String(e), 'bad'); console.error(e); }
    finally { if (btn) { btn.disabled = false; delete btn.dataset.busy; btn.textContent = label; } status(''); }
  }
  function show(tab) { current = tab; history.replaceState(null, '', '#' + tab); render(); }

  function shell() {
    root.innerHTML = `
<div class="sp-bar">
  <div class="sp-who" id="sp-who"></div>
  <nav class="sp-tabs" role="tablist" aria-label="Fonctions">${TABS.map(([id, label]) =>
    `<button type="button" role="tab" data-tab="${id}" aria-selected="${id === current}">${label}</button>`).join('')}</nav>
</div>
<p class="sp-status" id="sp-status" role="status" hidden></p>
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
    const needsLogin = !['offres', 'reglages'].includes(current) && !ME;
    if (needsLogin) { panel.innerHTML = loginCard(); $('#sp-login2').addEventListener('click', e => busy(e.currentTarget, login)); return; }
    ({ stats: viewStats, doublons: viewDoublons, copier: viewCopier, transfert: viewTransfert, sauvegarde: viewSauvegarde, offres: viewOffres, reglages: viewReglages })[current](panel);
  }

  const loginCard = () => `
<div class="sp-card sp-center">
  <h2>Connecte ton compte Spotify</h2>
  <p>Pour voir tes statistiques, nettoyer tes playlists ou les transférer, Wakey Playlists a besoin de ton accord sur Spotify. Tu peux le retirer à tout moment dans les réglages de ton compte Spotify (« Applications »).</p>
  <button type="button" class="sp-btn sp-primary" id="sp-login2">Se connecter avec Spotify</button>
  <p class="sp-muted sm">${clientId() ? 'Spotify n\'autorise cet outil que pour une liste de comptes approuvés (5 au plus). Si la connexion échoue, voir « Réglages ».' : 'L\'outil n\'est pas encore relié à une appli Spotify : voir « Réglages ».'}</p>
</div>`;

  /* ---------------- Mes stats ---------------- */
  async function viewStats(panel) {
    const range = store.get('range', localStorage) || 'medium_term';
    panel.innerHTML = `
<div class="sp-head"><h2>Mes stats</h2>
  <div class="sp-seg" role="group" aria-label="Période">${[['short_term', '4 semaines'], ['medium_term', '6 mois'], ['long_term', 'Toujours']].map(([v, l]) =>
    `<button type="button" data-range="${v}" aria-pressed="${v === range}">${l}</button>`).join('')}</div></div>
<div class="sp-grid2"><div class="sp-card"><h3>Tes titres les plus écoutés</h3><ol class="sp-list" id="sp-top-t"><li class="sp-skel"></li></ol></div>
<div class="sp-card"><h3>Tes artistes</h3><ol class="sp-list" id="sp-top-a"><li class="sp-skel"></li></ol><h3 class="mt">Tes genres</h3><div class="sp-tags" id="sp-genres"></div></div></div>
<div class="sp-card"><h3>Écouté récemment</h3><p class="sp-muted sm" id="sp-recent-sum"></p><ol class="sp-list sp-cols" id="sp-recent"><li class="sp-skel"></li></ol></div>
<p class="sp-muted sm">Spotify ne donne pas le nombre total de minutes écoutées : ces classements sont ceux que Spotify calcule (comme pour ton « Wrapped »). Les données viennent de Spotify ; touche un titre pour l'ouvrir dans Spotify.</p>`;
    $$('[data-range]', panel).forEach(b => b.addEventListener('click', () => { store.set('range', b.dataset.range, localStorage); viewStats(panel); }));
    await busy(null, async () => {
      const [tt, ta, rec] = await Promise.all([
        api('/me/top/tracks', { query: { time_range: range, limit: 50 } }),
        api('/me/top/artists', { query: { time_range: range, limit: 30 } }),
        api('/me/player/recently-played', { query: { limit: 50 } }).catch(() => ({ items: [] })),
      ]);
      $('#sp-top-t', panel).innerHTML = (tt.items || []).map(t => trackLi(t)).join('') || '<li class="sp-muted">Pas encore assez d\'écoutes sur cette période.</li>';
      $('#sp-top-a', panel).innerHTML = (ta.items || []).slice(0, 20).map(a => `<li><a href="${esc(a.external_urls && a.external_urls.spotify)}" target="_blank" rel="noopener">${cover(a) ? `<img src="${esc(cover(a))}" alt="" loading="lazy" width="40" height="40">` : '<span class="sp-ph"></span>'}<span><b>${esc(a.name)}</b></span></a></li>`).join('') || '<li class="sp-muted">Rien sur cette période.</li>';
      const g = new Map(); (ta.items || []).forEach((a, i) => (a.genres || []).forEach(x => g.set(x, (g.get(x) || 0) + (30 - i))));
      const genres = [...g].sort((a, b) => b[1] - a[1]).slice(0, 14);
      $('#sp-genres', panel).innerHTML = genres.length ? genres.map(([x]) => `<span>${esc(x)}</span>`).join('') : '<span class="sp-muted">Spotify ne donne plus les genres pour cette appli.</span>';
      const items = rec.items || [];
      const ms = items.reduce((s, x) => s + ((x.track && x.track.duration_ms) || 0), 0);
      const arts = new Map(); items.forEach(x => { const a = firstArtist(x.track); arts.set(a, (arts.get(a) || 0) + 1); });
      const fav = [...arts].sort((a, b) => b[1] - a[1])[0];
      $('#sp-recent-sum', panel).textContent = items.length ? `${items.length} derniers titres, soit environ ${Math.round(ms / 60000)} minutes${fav ? `. Artiste le plus présent : ${fav[0]} (${fav[1]} fois)` : ''}.` : '';
      $('#sp-recent', panel).innerHTML = items.map(x => trackLi(x.track, new Date(x.played_at))).join('') || '<li class="sp-muted">Aucune écoute récente.</li>';
    });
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
  async function applyRemoval(id, items, removeIdx) {
    const final = items.filter(x => !removeIdx.has(x.i));
    const touched = new Set(items.filter(x => removeIdx.has(x.i)).map(x => x.uri));
    await removeAll(id, [...touched]);
    const back = [];
    final.forEach((x, pos) => { if (touched.has(x.uri)) back.push([pos, x.uri]); });
    for (const [pos, uri] of back) await addToPlaylist(id, [uri], pos);   // dans l'ordre croissant : chaque position est juste
    return final;
  }
  function viewDoublons(panel) {
    panel.innerHTML = `
<div class="sp-head"><h2>Enlever les doublons d'une playlist</h2></div>
<p class="sp-muted">Choisis une playlist : Wakey cherche les titres <b>présents plusieurs fois</b> (exactement le même titre) et ceux qui sont <b>probablement les mêmes</b> (même nom et même artiste, mais une autre version : single, album, remaster…). Tu choisis ce que tu enlèves ; le premier exemplaire de chaque titre est gardé à sa place.</p>
<div class="sp-card"><h3>1. La playlist</h3><div id="sp-dd-pick"><p class="sp-skel"></p></div></div>
<div class="sp-card" id="sp-dd-res" hidden></div>`;
    busy(null, () => playlistPicker($('#sp-dd-pick', panel), { onChange: ([p]) => p && analyse(p) }));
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
          status('Nettoyage en cours…');
          await applyRemoval(p.id, items, rm);
          cache.delete('playlists');
          res.innerHTML = `<h3>Terminé</h3><p class="sp-ok">✓ ${rm.size} titre(s) enlevé(s) de « ${esc(p.name)} ».</p><div class="sp-actions"><button type="button" class="sp-btn" id="sp-dd-undo">Annuler</button></div>`;
          $('#sp-dd-undo', res).addEventListener('click', ev => busy(ev.currentTarget, async () => { status('Retour en arrière…'); await replaceAll(p.id, before); res.innerHTML = '<p class="sp-ok">✓ La playlist est revenue comme avant.</p>'; }));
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
      for (const p of chosen) {
        status(`Lecture de « ${p.name} »…`);
        try { uris.push(...(await playlistItems(p.id)).map(trackOf).filter(t => t && t.uri && !t.is_local).map(t => t.uri)); }
        catch (err) { toast(`« ${p.name} » : ${err.message}`, 'bad'); }
      }
      const total = uris.length;
      if ($('#sp-cp-dedupe', panel).checked) uris = [...new Set(uris)];
      if ($('#sp-cp-shuffle', panel).checked) for (let i = uris.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [uris[i], uris[j]] = [uris[j], uris[i]]; }
      if (!uris.length) { toast('Ces playlists ne contiennent aucun titre lisible.', 'bad'); return; }
      status('Création de la playlist…');
      const pl = await createPlaylist(name, `Créée avec Wakey Playlists à partir de : ${chosen.map(p => p.name).join(', ')}`, $('#sp-cp-public', panel).checked);
      await addToPlaylist(pl.id, uris);
      cache.delete('playlists');
      $('#sp-cp-res', panel).innerHTML = `<p class="sp-ok">✓ « ${esc(name)} » créée avec ${uris.length} titres${total !== uris.length ? ` (${total - uris.length} doublons laissés de côté)` : ''}. <a href="${esc(pl.external_urls && pl.external_urls.spotify)}" target="_blank" rel="noopener">Ouvrir dans Spotify</a></p>`;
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
<p class="sp-muted sm">Le fichier contient tes playlists et tes titres likés (leurs liens Spotify), rien d'autre. Les deux comptes doivent être autorisés dans l'appli (voir « Réglages »).</p></div>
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
      let done = 0;
      for (const p of chosen) {
        status(`Création de « ${p.name} » (${++done}/${chosen.length})…`);
        const pl = await createPlaylist(p.name, p.description || 'Reprise avec Wakey Playlists', !!p.public);
        if (p.uris.length) await addToPlaylist(pl.id, p.uris);
      }
      if ($('#sp-im-liked', res) && $('#sp-im-liked', res).checked) { status('Ajout des titres likés…'); await saveToLibrary([...data.liked].reverse()); }
      cache.delete('playlists');
      $('#sp-im-out', res).innerHTML = `<p class="sp-ok">✓ Terminé : ${chosen.length} playlist(s)${$('#sp-im-liked', res) && $('#sp-im-liked', res).checked ? ` et ${fmtNum(data.liked.length)} titres likés` : ''} repris.</p>`;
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
      status('Création de la playlist…');
      const pl = await createPlaylist($('#sp-m-name', res).value.trim() || 'Import', 'Importée avec Wakey Playlists');
      await addToPlaylist(pl.id, uris);
      cache.delete('playlists');
      $('#sp-m-out', res).innerHTML = `<p class="sp-ok">✓ Playlist créée avec ${uris.length} titres. <a href="${esc(pl.external_urls && pl.external_urls.spotify)}" target="_blank" rel="noopener">Ouvrir dans Spotify</a></p>`;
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
<div class="sp-card sp-plan"><h3>Gratuit</h3><p class="sp-price">0 €</p><ul>${free.map(x => `<li>${esc(x)}</li>`).join('')}</ul><p class="sp-muted sm">Disponible maintenant, pour les comptes autorisés.</p></div>
<div class="sp-card sp-plan sp-soon"><h3>Plus <span class="sp-badge">Bientôt</span></h3><p class="sp-price">À venir</p><ul>${plus.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
<p class="sp-muted sm">Ces fonctions tourneraient sans toi, sur le serveur de Wakey. Spotify ne les autorise qu'aux applis qu'il a validées, et réserve cette validation aux entreprises qui ont déjà 250 000 utilisateurs par mois. Le Plus ouvrira si cette règle change ; rien n'est en vente pour l'instant.</p></div>
</div>`;
  }

  /* ---------------- Réglages ---------------- */
  function viewReglages(panel) {
    const own = store.get('own-client-id', localStorage) || '';
    panel.innerHTML = `
<div class="sp-head"><h2>Réglages</h2></div>
<div class="sp-card"><h3>Pourquoi la connexion peut être refusée</h3>
<p>Depuis 2026, Spotify ne laisse une appli comme celle-ci servir qu'à <b>5 comptes</b>, que son propriétaire ajoute un par un, et le propriétaire doit avoir <b>Spotify Premium</b>. ${root.dataset.clientId ? 'Si ton compte n\'est pas dans la liste de l\'appli de Wakey, demande-le sur le serveur Discord, ou utilise ta propre appli ci-dessous.' : 'L\'appli de Wakey n\'est pas encore configurée : utilise ta propre appli ci-dessous.'}</p></div>
<div class="sp-card"><h3>Utiliser ta propre appli Spotify (5 minutes, gratuit)</h3>
<ol class="sp-steps">
<li>Va sur <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener">developer.spotify.com/dashboard</a> avec ton compte Spotify (Premium) et accepte les conditions.</li>
<li>« Create app » : un nom (par exemple « Mes playlists »), une description, et dans <b>Redirect URIs</b> : <code class="sp-copy" tabindex="0">${esc(REDIRECT)}</code></li>
<li>Coche <b>Web API</b>, enregistre, puis copie le <b>Client ID</b> ici (pas le « Client secret », il n'est pas utile).</li>
<li>Pour d'autres comptes que le tien : « User Management », ajoute leur nom et leur e-mail Spotify (4 en plus du tien).</li></ol>
<label class="sp-field"><span>Client ID de ton appli</span><input id="sp-cid" value="${esc(own)}" placeholder="32 caractères" spellcheck="false" autocomplete="off"></label>
<div class="sp-actions"><button type="button" class="sp-btn sp-primary" id="sp-cid-save">Enregistrer</button>${own ? '<button type="button" class="sp-btn" id="sp-cid-del">Revenir à l\'appli de Wakey</button>' : ''}</div>
<p class="sp-muted sm">Le Client ID reste dans ce navigateur. Il n'a rien de secret : il dit seulement à Spotify quelle appli demande l'accès.</p></div>
<div class="sp-card"><h3>Tes données</h3><p>Wakey Playlists fonctionne entièrement dans ton navigateur : ton compte, tes playlists et tes statistiques vont directement de Spotify à ton écran. Le serveur de Wakey ne reçoit rien, et cette page n'a pas de publicité. Ton jeton de connexion est effacé quand tu fermes l'onglet ou cliques sur « Se déconnecter ». Pour retirer l'accès : Spotify → ton compte → <a href="https://www.spotify.com/account/apps/" target="_blank" rel="noopener">Applications</a>.</p></div>`;
    $('.sp-copy', panel).addEventListener('click', e => { navigator.clipboard && navigator.clipboard.writeText(REDIRECT).then(() => toast('Adresse copiée.')); e.preventDefault(); });
    $('#sp-cid-save', panel).addEventListener('click', () => {
      const v = $('#sp-cid', panel).value.trim();
      if (v && !/^[0-9a-f]{32}$/i.test(v)) { toast('Un Client ID fait 32 caractères (chiffres et lettres a à f).', 'bad'); return; }
      if (v) store.set('own-client-id', v, localStorage); else store.del('own-client-id', localStorage);
      store.del('token'); ME = null; toast(v ? 'Enregistré : connecte-toi avec ton appli.' : 'Retour à l\'appli de Wakey.'); render();
    });
    $('#sp-cid-del', panel) && $('#sp-cid-del', panel).addEventListener('click', () => { store.del('own-client-id', localStorage); store.del('token'); ME = null; render(); });
  }

  /* ---------------- démarrage ---------------- */
  async function start() {
    shell();
    try { await finishLogin(); } catch (e) { toast(e.message, 'bad'); }
    if (store.get('token')) {
      try { ME = await api('/me'); }
      catch (e) { store.del('token'); ME = null; toast(e.status === 403 ? 'Spotify refuse ce compte : il n\'est pas dans la liste des comptes autorisés de l\'appli (voir « Réglages »).' : `Connexion impossible : ${e.message}`, 'bad'); }
    }
    if (!TABS.some(([id]) => id === current)) current = 'stats';
    render();
  }
  window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (TABS.some(([id]) => id === h) && h !== current) { current = h; render(); } });
  start();
})();
