# Site vitrine Wakey

Pages : accueil (`index.html`), les guides de jeux (`guides/…`), toutes les fiches de cours (`cours/…`, dont les révisions de lycée par matière et par classe : `cours/seconde.html`, `cours/premiere.html`, `cours/terminale.html`), À propos, Contact, Confidentialité, Conditions,
`sitemap.xml`, `robots.txt`. Les pages de cours, le sitemap, `data.js`, `qcm.js` (les questions du QCM de l'accueil) et l'en-tête/pied de page de l'accueil sont
**générés** à partir du bot : ne les modifie pas à la main, ils seraient écrasés.

## Guides de jeux (`guides/…`)
`guides/index.html`, `guides/call-of-duty/index.html` (tous les jeux : un clic montre les modes), une page par jeu
(`guides/call-of-duty/<jeu>.html`), `guides/call-of-duty/zombies.html` (toutes les cartes Zombies) et `guides.js` (ce que trouve
la recherche Ctrl K) sont **générés** à partir de `src/guides/` : voir `src/guides/README.md` pour modifier ou ajouter un jeu.
Sur Discord, le salon 🎖️┃call-of-duty (catégorie 🧭 GUIDE) renvoie vers ces pages.

## L'accueil : « le voyage »
L'accueil est un voyage dans le système Wakey (`espace.js`, du WebGL écrit à la main, sans bibliothèque) :
- **le départ** (`<section class="launch">`) : la planète de départ, le soleil Wakey qui se lève derrière (le logo), et **le
  décollage automatique** (`VOL` dans `espace.js`) : dès que la page est chargée, lever de soleil, 3, 2, 1, mise à feu, tunnel
  d'hyperespace, puis arrivée devant la première escale. 7,5 secondes (`K` : toutes les heures de la séquence) ; pendant ce
  temps la page est masquée et le défilement tenu, seul le bouton du son répond. « Revoir le décollage » (`#launch`) le relance ;
- **une escale par section** : `<section … data-stop="La planète Savoir" data-body="savoir">` et, en tête, son repère
  `<p class="stop"><span class="stop-n">03</span><span class="stop-name">La planète Savoir</span></p>`. `data-body` choisit
  l'astre (voir `BODIES` et `viewOf` dans `espace.js`). Chaque escale commence par un grand vide : la caméra voyage pendant
  qu'il défile, puis reste devant l'astre tant qu'on lit la section ;
- **le trajet** (`#route`) liste les escales et suit le vaisseau ; **le son** (`#sound`) est synthétisé par le navigateur
  (aucun fichier) et coupé par défaut ; **le réticule** suit la souris (le vrai curseur reste affiché).

**Entrée et changement de page** (`WAKEY_WARP` en tête d'`espace.js`, styles `html.arrive`, `html.jump`, `html.leaving`) :
chaque page arrive en sortant de l'hyperespace (les étoiles freinent, le contenu se pose en sortant du flou). Un lien vers une
autre page du site lance le saut : le contenu file vers toi, les étoiles s'étirent, un éclair, et la page suivante arrive en
pleine vitesse (`sessionStorage` « wakey-saut »). La page visée est préchargée au survol du lien. Rien de tout ça avec
« réduire les animations », ni pour les liens externes, les ancres de la même page et les fichiers.
Sur l'accueil, c'est le décollage qui fait l'entrée. Il est décidé par le petit script en tête d'`index.html`, avant le premier
affichage (`html.decollage`, `window.WAKEY_DECOLLAGE`) : `long` à l'ouverture ou au rechargement, `court` (2,5 secondes, on est
déjà dans le tunnel) en venant d'une autre page du site, et rien pour un lien vers une partie de la page (`/#jeux`), un retour en
arrière, ou avec « réduire les animations » (le bouton devient alors « Lancer le voyage complet »). Garde-fous : sans WebGL la
page s'affiche normalement, le chargement est attendu 2,5 secondes au plus, et la page est toujours rendue au bout de 16 secondes.
Une seule horloge (`t`) règle la 3D (`fx(t)`) et les textes (animations WAAPI en pause, calées sur `t`). À la fin, l'événement
`wakey:pose` part (la démo du chat l'attend).

**Rendu en pleine définition** : l'image a la taille réelle de l'écran, et au moins 1920 pixels de long (Full HD) même sur un
petit écran ou un téléphone, 4K au plus. Le ciel lointain (Voie lactée, nébuleuses, galaxie) est calculé une seule fois dans un cubemap au chargement ; les
étoiles fines, les astres et le trou noir sont calculés à chaque pixel, puis un halo (bloom) entoure les lumières. Si la
carte graphique n'arrive pas à suivre, seul le fond (ciel, astres) est calculé plus petit (jusqu'à la moitié) puis reprécisé ;
les étoiles, les traits de vitesse et les effets restent à pleine définition, et le fond remonte dès que possible. La mesure ne se
fait que pendant qu'on dessine en continu (jamais au repos), et la valeur est gardée (`localStorage` « wakey-rs »).

**Le curseur** (souris seulement) : un point de lumière sous la souris, un anneau qui le suit et s'agrandit sur les liens et
les boutons (attiré vers leur centre), une traînée de poussière d'étoiles, une onde et des étincelles au clic. Le vrai curseur revient dans les champs de texte.

Sur les autres pages, `espace.js` dessine seulement le ciel (galaxie, nébuleuses, étoiles en 3D), qui glisse avec la lecture et
ne se redessine que quand on fait défiler. Sans WebGL, le ciel de secours en CSS (`body::before`, `body::after`) reste affiché.
Avec « réduire les animations » (réglage du système), rien ne bouge tout seul : la caméra suit seulement le défilement, sans
traînées d'étoiles. Pour tester ou filmer une position précise : ajouter `?film` à l'adresse (la boucle est arrêtée),
puis `__espace` dans la console : `__espace.VOL.seek(4.6); __espace.draw(performance.now())` montre le décollage à 4,6 secondes.

## L'identité : « le système Wakey »
L'espace profond (`#050314`), trois lumières : le **plasma** `#62e4ff` (liens, repères), la **nébuleuse** `#ff4fd8` (accents),
le **soleil Wakey** `#ffb224` (réservé aux actions). Chaque escale a sa teinte (`--tc`). Polices hébergées dans `fonts/` :
**Wakey Orbite** pour les titres (géométrique, d'après TeX Gyre Adventor, licence GUST, renommée comme la licence le demande)
et **Fira Sans** pour le texte (licence OFL). Le contenu est posé sur du verre sombre qui laisse deviner l'espace. Chaque
rubrique (`<body class="u-…">`, posé par `build-site.js`) a sa lumière : `u-cours` (orange de planète), `u-politique` (bleu),
`u-guides` (magenta de la nébuleuse), `u-nuit` (le reste).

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
