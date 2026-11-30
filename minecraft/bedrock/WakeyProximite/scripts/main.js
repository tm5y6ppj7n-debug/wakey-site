/*
 * Wakey Proximité pour Bedrock Dedicated Server (BDS) : le chat de proximité Minecraft sur Discord.
 *
 * Toutes les secondes, l'add-on envoie au bot Wakey la position des joueurs qui ont lié leur compte Discord (monde,
 * x, y, z et identifiant Discord, rien d'autre) ; Wakey met dans le même salon vocal ceux qui sont proches.
 *
 * Réglages (sur le serveur Bedrock, pas dans le monde) :
 *   config/6f0b9c3e-4a51-4d7e-9a8e-2c1d7b5e3f10/secrets.json   { "cle": "wk_…" }       la clé du tableau de bord Wakey
 *   config/default/permissions.json                            autoriser @minecraft/server-net et @minecraft/server-admin
 * Le monde doit avoir l'option expérimentale « API bêta » activée (server-net est en bêta chez Mojang).
 *
 * Vie privée : les liens « joueur ↔ compte Discord » sont gardés dans le monde (propriété « wakey:liens »), pas chez
 * Wakey. Wakey ne garde ni les positions ni les pseudos et n'écrit rien dans un journal.
 *
 * Commandes des joueurs : /wakey:lier CODE, /wakey:delier, /wakey:statut
 */
import { world, system, CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus } from '@minecraft/server';
import { http, HttpRequest, HttpHeader, HttpRequestMethod } from '@minecraft/server-net';
import { secrets, variables } from '@minecraft/server-admin';

const ADDRESS = (() => { try { return variables.get('adresse') || 'https://wakey-bot.fr/api/mc/sync'; } catch { return 'https://wakey-bot.fr/api/mc/sync'; } })();
const PROP = 'wakey:liens';
const PREFIX = '§3[Wakey]§r ';

let links = {};                 // identifiant du joueur → identifiant Discord
const pending = new Map();      // code → identifiant du joueur
const near = new Map();
let busy = false, lastOk = 0, lastError = null, radius = 0, lobby = null, warned = false;

function loadLinks() {
  try { const raw = world.getDynamicProperty(PROP); links = raw ? JSON.parse(String(raw)) : {}; } catch { links = {}; }
}
function saveLinks() {
  try { world.setDynamicProperty(PROP, JSON.stringify(links)); } catch (e) { console.warn(`[Wakey] liens non enregistrés : ${e}`); }
}
const playerById = id => world.getAllPlayers().find(p => p.id === id);
const key = () => { try { return secrets.get('cle'); } catch { return undefined; } };

function fail(why) {
  lastError = why;
  if (!warned) { warned = true; console.warn(`[Wakey] Chat de proximité : ${why}`); }
}

function tick() {
  const k = key();
  if (!k || busy) return;
  busy = true;
  const players = [];
  for (const p of world.getAllPlayers()) {
    const d = links[p.id];
    if (!d) continue;
    const l = p.location;
    players.push({ d, w: p.dimension.id, x: Math.round(l.x * 10) / 10, y: Math.round(l.y * 10) / 10, z: Math.round(l.z * 10) / 10 });
  }
  const body = { players, platform: 'bedrock-bds' };
  if (pending.size) { body.redeem = [...pending].map(([code, player]) => ({ code, player })); pending.clear(); }
  const req = new HttpRequest(ADDRESS);
  req.method = HttpRequestMethod.Post;
  req.body = JSON.stringify(body);
  req.timeout = 10;
  req.headers = [new HttpHeader('Content-Type', 'application/json'), new HttpHeader('Authorization', k)];
  http.request(req).then(res => {
    busy = false;
    if (res.status === 429) return;
    let o = {};
    try { o = JSON.parse(res.body); } catch { return fail(`réponse illisible (HTTP ${res.status})`); }
    if (res.status !== 200) return fail(o.error || `HTTP ${res.status}`);
    lastOk = Date.now(); lastError = null; warned = false;
    handle(o);
  }).catch(e => { busy = false; fail(`Wakey injoignable (${e})`); });
}

function handle(o) {
  radius = o.radius || radius;
  lobby = o.lobby || null;
  let changed = false;
  for (const l of o.linked || []) {
    const p = playerById(l.player);
    if (l.discord) {
      links[l.player] = l.discord; changed = true;
      p?.sendMessage(`${PREFIX}§aCompte lié à ${l.name} sur Discord.§7 Rejoins le salon vocal ${lobby ? `« ${lobby} »` : 'de proximité'} : tu entendras les joueurs à moins de ${radius} blocs.`);
    } else if (l.error) p?.sendMessage(`${PREFIX}§c${l.error}`);
  }
  for (const d of o.unlink || []) {
    for (const [pid, id] of Object.entries(links)) if (id === d) { delete links[pid]; changed = true; playerById(pid)?.sendMessage(`${PREFIX}Ton compte Discord a été délié.`); }
  }
  if (changed) saveLinks();
  const n = o.near || {};
  for (const p of world.getAllPlayers()) {
    const d = links[p.id];
    if (!d || !(d in n)) { near.delete(p.id); continue; }
    const c = n[d];
    if (near.get(p.id) !== c) {
      near.set(p.id, c);
      p.onScreenDisplay.setActionBar(c === 0 ? '§b🔇 Personne à portée de voix' : `§b🔊 Tu entends ${c} joueur${c > 1 ? 's' : ''}`);
    }
  }
}

/* ---------- commandes : /wakey:lier CODE, /wakey:delier, /wakey:statut ---------- */
system.beforeEvents.startup.subscribe(({ customCommandRegistry: reg }) => {
  const ok = message => ({ status: CustomCommandStatus.Success, message });
  const ko = message => ({ status: CustomCommandStatus.Failure, message });
  reg.registerCommand({ name: 'wakey:lier', description: 'Lier ton compte Discord (code donné par /minecraft lier sur Discord)', permissionLevel: CommandPermissionLevel.Any,
    mandatoryParameters: [{ type: CustomCommandParamType.String, name: 'code' }] }, (origin, code) => {
    const p = origin.sourceEntity;
    if (!p || p.typeId !== 'minecraft:player') return ko('Commande pour les joueurs.');
    if (!/^[A-Za-z0-9]{6}$/.test(String(code))) return ko('Sur Discord, tape /minecraft lier : Wakey te donne un code de 6 caractères.');
    if (!key()) return ko('Le serveur n\'est pas encore relié à Wakey (clé manquante).');
    pending.set(String(code).toUpperCase(), p.id);
    return ok('Vérification du code…');
  });
  reg.registerCommand({ name: 'wakey:delier', description: 'Délier ton compte Discord', permissionLevel: CommandPermissionLevel.Any }, origin => {
    const p = origin.sourceEntity;
    if (!p || p.typeId !== 'minecraft:player') return ko('Commande pour les joueurs.');
    if (!links[p.id]) return ok('Ton compte n\'est lié à aucun compte Discord.');
    system.run(() => { delete links[p.id]; saveLinks(); });
    return ok('Ton compte Discord est délié de ce serveur.');
  });
  reg.registerCommand({ name: 'wakey:statut', description: 'Le serveur est-il relié à Wakey ?', permissionLevel: CommandPermissionLevel.Any }, origin => {
    const on = Date.now() - lastOk < 15000;
    const p = origin.sourceEntity;
    const mine = p && p.typeId === 'minecraft:player' ? (links[p.id] ? ' Ton compte est lié.' : ' Ton compte n\'est pas lié : /minecraft lier sur Discord, puis /wakey:lier CODE ici.') : '';
    return ok(on ? `Relié à Wakey. Distance de la voix : ${radius} blocs${lobby ? `, salon « ${lobby} »` : ''}.${mine}` : `Pas relié à Wakey${lastError ? ` : ${lastError}` : key() ? '.' : ' (clé manquante).'}${mine}`);
  });
});

world.afterEvents.worldLoad.subscribe(() => {
  loadLinks();
  if (!key()) console.warn('[Wakey] Pas encore de clé : mets-la dans config/6f0b9c3e-4a51-4d7e-9a8e-2c1d7b5e3f10/secrets.json (voir wakey-bot.fr/minecraft).');
  system.runInterval(tick, 20);
});
