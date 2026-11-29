/*
 * Le menu de l'Activité Wakey : une seule connexion à Discord, puis on choisit :
 *   FPS Wakey (activite.js), le quiz « Debout les neurones ! » (quiz.js), et le Cinéma (cinema.js), réservé à un compte :
 *   la carte du Cinéma n'apparaît que pour lui, ou pour les autres quand il a ouvert une séance dans ce salon vocal.
 *   (Le serveur vérifie tout de son côté : afficher la carte ne donne aucun droit.)
 */
(() => {
  "use strict";
  const W = window.Wakey;
  if (!W) return;
  const { ui, esc } = W;
  let session = null;

  async function etat() {
    try {
      const r = await fetch(W.API + "/etat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sid: session.sid, i: W.instance }) });
      return r.ok ? r.json() : {};
    } catch { return {}; }
  }

  async function menu() {
    const st = await etat();
    const cinemaCard = session.cinema
      ? `<button class="game cine" data-go="cinema"><span class="gi">🎬</span><b>Cinéma</b><span>Regarde une vidéo avec ton salon vocal, synchronisée pour tout le monde. Réservé à ton compte.</span><em>Ouvrir une séance</em></button>`
      : st.cinema ? `<button class="game cine" data-go="cinema"><span class="gi">🎬</span><b>Cinéma</b><span>Une séance est ouverte dans ce salon vocal : installe-toi, la lecture est pilotée par l'organisateur.</span><em>Rejoindre la séance</em></button>` : "";
    ui.innerHTML = `<div class="screen hub">
      <header class="hub-head"><h1>Wakey</h1><p>Salut ${esc(session.user.name)} ! Choisis à quoi jouer avec ton salon vocal : tout le monde ici peut te rejoindre.</p></header>
      <div class="games">
        <button class="game fps" data-go="fps"><span class="gi">🎯</span><b>FPS Wakey</b><span>Le jeu de tir 5 contre 5 : 4 modes, 3 cartes, 4 classes. Des bots complètent les équipes.</span><em>Jouer</em></button>
        <button class="game quiz" data-go="quiz"><span class="gi">⏰</span><b>Debout les neurones !</b><span>Le quiz à plusieurs : jeux vidéo ou révisions, 10 questions, 15 secondes chacune. Le plus rapide gagne plus.</span><em>Jouer</em></button>
        ${cinemaCard}
      </div>
      <p class="hub-foot">Sur téléphone comme sur ordinateur. Pour changer de jeu, relance l'Activité.</p>
    </div>`;
    ui.querySelectorAll("[data-go]").forEach(b => b.onclick = () => { W.audio(); go(b.dataset.go); });
  }

  function go(what) {
    if (what === "fps") return W.startFPS(session);
    if (what === "quiz") return window.WakeyQuiz.start(session, menu);
    if (what === "cinema") return window.WakeyCinema.start(session, menu);
  }

  (async () => {
    try {
      session = await W.login();
      if (!W.instance) throw { show: "outside" };
      menu();
    } catch (e) { W.show(e && e.show ? e.show : "error"); }
  })();
})();
