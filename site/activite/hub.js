/*
 * Le menu de l'Activité Wakey : une seule connexion à Discord, puis on choisit FPS Wakey (activite.js)
 * ou le quiz « Debout les neurones ! » (quiz.js).
 */
(() => {
  "use strict";
  const W = window.Wakey;
  if (!W) return;
  const { ui, esc } = W;
  let session = null;

  function menu() {
    ui.innerHTML = `<div class="screen hub">
      <header class="hub-head"><h1>Wakey</h1><p>Salut ${esc(session.user.name)} ! Choisis à quoi jouer avec ton salon vocal : tout le monde ici peut te rejoindre.</p></header>
      <div class="games">
        <button class="game fps" data-go="fps"><span class="gi">🎯</span><b>FPS Wakey</b><span>Le jeu de tir 5 contre 5 : 4 modes, 3 cartes, 4 classes. Des bots complètent les équipes.</span><em>Jouer</em></button>
        <button class="game quiz" data-go="quiz"><span class="gi">⏰</span><b>Debout les neurones !</b><span>Le quiz à plusieurs : jeux vidéo ou révisions, 10 questions, 15 secondes chacune. Le plus rapide gagne plus.</span><em>Jouer</em></button>
      </div>
      <p class="hub-foot">Sur téléphone comme sur ordinateur. Pour changer de jeu, relance l'Activité.</p>
    </div>`;
    ui.querySelectorAll("[data-go]").forEach(b => b.onclick = () => { W.audio(); go(b.dataset.go); });
  }

  function go(what) {
    if (what === "fps") return W.startFPS(session);
    if (what === "quiz") return window.WakeyQuiz.start(session, menu);
  }

  (async () => {
    try {
      session = await W.login();
      if (!W.instance) throw { show: "outside" };
      menu();
    } catch (e) { W.show(e && e.show ? e.show : "error"); }
  })();
})();
