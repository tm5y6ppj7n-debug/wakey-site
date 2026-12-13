# Site vitrine Wakey

Pages : accueil (`index.html`), les guides de jeux (`guides/…`), toutes les fiches de cours (`cours/…`, dont les révisions de lycée par matière et par classe : `cours/seconde.html`, `cours/premiere.html`, `cours/terminale.html`), À propos, Contact, Confidentialité, Conditions,
`sitemap.xml`, `robots.txt`. Les pages de cours, le sitemap, `data.js`, `qcm.js` (les questions du QCM de l'accueil) et l'en-tête/pied de page de l'accueil sont
**générés** à partir du bot : ne les modifie pas à la main, ils seraient écrasés.

## Guides de jeux (`guides/…`)
`guides/index.html`, `guides/call-of-duty/index.html` (tous les jeux : un clic montre les modes), une page par jeu
(`guides/call-of-duty/<jeu>.html`), `guides/call-of-duty/zombies.html` (toutes les cartes Zombies) et `guides.js` (ce que trouve
la recherche Ctrl K) sont **générés** à partir de `src/guides/` : voir `src/guides/README.md` pour modifier ou ajouter un jeu.
Sur Discord, le salon 🎖️┃call-of-duty (catégorie 🧭 GUIDE) renvoie vers ces pages.

## L'accueil : « une journée avec Wakey »
L'accueil raconte une journée de serveur, de 07:00 (le réveil) à minuit. Chaque section porte son heure :
`<section … data-time="18:00" data-label="Soirée jeux">`. En faisant défiler la page :
- la **scène 3D** (`<canvas id="sky">`, un shader WebGL dans `script.js`) passe de l'aube à la nuit : le soleil du logo se lève
  sur la courbe d'une planète, traverse le ciel et se couche ; le soir, les villes de la planète s'allument, puis les étoiles et la
  lune. Sans WebGL, le ciel de secours en CSS (`body::before`) reste affiché ;
- l'**horloge de la journée** (dans la barre du haut) affiche l'heure du moment, et son menu permet de sauter d'un moment à l'autre.

Pour ajouter un moment : une nouvelle `<section>` avec `data-time` (dans l'ordre de la journée) et un `<p class="clock-tag">`
(voir les autres sections). Les heures s'écrivent en Anton, très haut (`<time class="seg" data-seg>`, du vrai texte).

## L'identité : « lever de soleil »
Palette du logo (minuit `#1b0b3a`, aurore `#ff4f6d`, soleil `#ffb224`, horizon `#c62bff`), polices hébergées dans `fonts/`
(licence OFL) : **Anton** pour les grands titres et les heures, **Fira Sans** pour le texte. Chaque rubrique a son univers
(`<body class="u-…">`, posé par `build-site.js`) : `u-cours` (cahier Seyès, titres en Bitter, code au tableau noir),
`u-politique` (lumière de midi, rangées de l'hémicycle, titres en Gelasio), `u-guides` (la veillée), `u-nuit` (le reste).
Avec « réduire les animations » (réglage du système), rien ne bouge tout seul : le ciel suit seulement le défilement.

## Réglages à faire
1. `script.js` (bloc CONFIG en haut) : clientId, supportInvite, statsApi.
2. `site.config.json` :
   - `contactEmail` : une adresse e-mail de contact (très recommandé pour AdSense, affichée sur la page Contact).
   - `adsenseClient` : ton identifiant éditeur AdSense (`ca-pub-1234567890123456`), à renseigner APRÈS avoir
     demandé la validation du site (voir ci-dessous).
   - `siteUrl` : l'adresse du site (https://wakey-bot.fr).

## Regénérer le site (après un ajout de sujet de cours, un changement de réglage…)
Sur le serveur :

    cd ~/wakey-bot
    node scripts/build-site.js ~/wakey-site
    sudo cp -r ~/wakey-site/. /var/www/wakey-site/

Ajouter un sujet : `src/education/data/<matière>.js` dans le bot (voir les exemples), puis
`node scripts/check-education.js`, redémarrer le bot et relancer la commande ci-dessus.

## AdSense, dans l'ordre
1. Mets le site en ligne, vérifie dans Google Search Console que `https://wakey-bot.fr/sitemap.xml` est lu.
2. Renseigne `contactEmail`, regénère, publie.
3. Dans AdSense : « Sites » → ajoute `wakey-bot.fr` → copie ton identifiant `ca-pub-…` → mets-le dans
   `site.config.json` → regénère → publie → clique « Demander un examen » dans AdSense.
   Le script AdSense est alors ajouté dans le `<head>` de toutes les pages, et `ads.txt` est créé à la racine.
4. Dans AdSense → « Confidentialité et messages », active le message de consentement pour l'EEE, le Royaume-Uni et la Suisse.

## Photo de profil du bot
La photo affichée sur l'accueil (carte de profil et avatar dans l'aperçu de chat) est **toujours celle du bot sur Discord** :
le site la lit dans l'API du bot (`/api/stats`, champ `avatar`). Si tu changes l'avatar du bot, le site suit tout seul
(au plus tard au prochain chargement de la page).

`bot-avatar.png` n'est qu'une **image de secours** (affichée si l'API est injoignable ou JavaScript désactivé).
Mets-y la même photo, en carré, 256 px ou plus.

## Adresses propres
Les liens n'affichent plus `index.html` (`/cours/`, `/cours/reseau/`). Pour rediriger aussi les anciennes adresses, ajoute dans le
bloc du site du Caddyfile :

    @idx path_regexp idx ^(.*/)index\.html$
    redir @idx {re.idx.1} 301

## Logo
`logo.png` (512 px, rond) sert au site, aux icônes d'onglet (`favicon-*.png`, `apple-touch-icon.png`) et à l'image de
partage (`og-image.png`). Pour le changer, remplace ces fichiers en gardant les mêmes noms.

## Test en local
Ouvre `index.html` dans le navigateur : tout fonctionne sans serveur (sauf les statistiques en direct).
