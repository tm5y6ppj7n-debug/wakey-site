# Wakey : le site et les applis Android, Windows, Linux et iPhone

<p align="center">
  <a href="https://discord.gg/xCFaXAQp8H"><img alt="Rejoindre le serveur Discord" src="https://img.shields.io/badge/Discord-Rejoindre%20le%20serveur-5865F2?style=for-the-badge&logo=discord&logoColor=white"></a>
  <a href="https://wakey-bot.fr"><img alt="Le site : wakey-bot.fr" src="https://img.shields.io/badge/Site-wakey--bot.fr-8B6CFF?style=for-the-badge&logo=googlechrome&logoColor=white"></a>
  <a href="../../releases/latest"><img alt="Télécharger la dernière version" src="https://img.shields.io/badge/T%C3%A9l%C3%A9charger-Windows%2C%20Linux%2C%20Android%20et%20iPhone-FF4FD8?style=for-the-badge&logo=github&logoColor=white"></a>
</p>

Code public de **[wakey-bot.fr](https://wakey-bot.fr)** (guides de jeux, cours, outils) et des applis qui l'affichent.
Il est publié pour que chacun puisse vérifier ce qu'il contient : rien de caché, rien qui collecte en douce.

| Dossier | Ce que c'est |
|---|---|
| `site/` | Le site tel qu'il est en ligne : pages HTML, styles, scripts, guides, cours. |
| `android/` | L'appli Android : elle affiche le contenu du site (`site/app` : cours, guides, QCM, politique), hors ligne compris. |
| `minecraft/` | Le plugin du chat de proximité Minecraft (Java : Paper, Spigot, Purpur, Geyser) et l'add-on Bedrock. Mode d'emploi : [wakey-bot.fr/minecraft](https://wakey-bot.fr/minecraft/). |
| `ios/` | L'appli iPhone / iPad : le site wakey-bot.fr dans une appli (les liens externes s'ouvrent dans Safari). |
| `windows/` | Les applis Windows (`Wakey.exe`) et Linux (`wakey`) : une appli native en Go qui affiche les cours, les guides de jeux, les QCM et la politique du site, hors ligne compris. Sous Windows, une fenêtre Win32 dessinée avec GDI+, sans dépendance ; sous Linux, une fenêtre X11 que l'appli dessine elle-même, programme statique (les bibliothèques Go utilisées, xgb et x/image, sont dans `windows/vendor/`). |

## Télécharger

Chaque version est dans les **[Releases](../../releases)** : `Wakey.exe` (Windows), l'appli Linux (paquet `.deb` et archive `.tar.gz`, PC 64 bits
Intel/AMD ou ARM), l'APK Android et l'IPA iPhone (non signée : à installer avec Sideloadly ou AltStore), avec leurs
empreintes SHA-256. Ils sont **construits par GitHub depuis ce code** (Actions → « Version ») : tu peux lire
exactement ce qu'ils font. L'appli Android se met à jour par le Play Store ou par une nouvelle release.

Sommaire : [Android](#installer-sur-android) · [iPhone / iPad](#installer-sur-iphone--ipad) · [Windows](#installer-sur-windows) · [Linux](#installer-sur-linux) · [Plugin Minecraft](#plugin-minecraft--le-chat-de-proximité)

## Installer sur Android

Il te faut un téléphone Android 8 ou plus récent. Compte 2 minutes.

![Installer l'APK sur Android en 3 étapes](docs/installation/android.svg)

1. **Télécharge l'APK.** Sur ton téléphone, ouvre la **[dernière release](../../releases/latest)**, descends jusqu'à
   « Assets » et touche `Wakey-android.apk` (ou `Wakey-android-test.apk` tant que l'appli n'est pas signée). Quand le
   téléchargement est fini, touche **Ouvrir** (ou ouvre le fichier depuis l'appli **Fichiers**, dossier
   *Téléchargements*).
2. **Autorise l'installation.** La première fois, Android bloque l'installation d'une appli qui ne vient pas du Play Store.
   Touche **Paramètres**, active **Autoriser cette source** pour l'appli qui ouvre le fichier (Chrome ou Fichiers),
   puis reviens en arrière.
3. **Installe.** Touche **Installer**. Si Google Play Protect affiche « appli non vérifiée » ou « bloquée », touche
   **Plus de détails**, puis **Installer quand même** : c'est normal pour une appli qui ne vient pas du Play Store, et
   tu peux vérifier son code ici même.

Ensuite, Wakey est dans tes applis. Tu peux désactiver « Autoriser cette source » pour Chrome si tu préfères.

> **Mise à jour :** installe simplement le nouvel APK par-dessus, tes favoris sont gardés. Si Android dit que
> « l'application n'est pas compatible » ou « en conflit », c'est que l'ancienne version a une autre signature (par
> exemple la version de test et celle du Play Store) : désinstalle-la d'abord, puis réinstalle.

## Installer sur iPhone / iPad

Tant que Wakey n'est pas sur l'App Store, l'IPA est **non signée** : c'est ton ordinateur qui la signe avec **ton**
identifiant Apple (un compte gratuit suffit) et l'installe sur ton iPhone par câble, avec **Sideloadly**.

Il te faut :

- un PC Windows (ou un Mac) et le câble de l'iPhone ;
- sur Windows : **iTunes** et **iCloud** téléchargés **sur le site d'Apple**, pas ceux du Microsoft Store (ils ne
  marchent pas avec Sideloadly). Sur Mac, rien à ajouter ;
- **Sideloadly** (gratuit) : [sideloadly.io](https://sideloadly.io) ;
- le fichier `Wakey-ios.ipa` de la **[dernière release](../../releases/latest)**, téléchargé sur l'ordinateur.

### Sur l'ordinateur

![Installer l'IPA avec Sideloadly](docs/installation/ios-pc.svg)

1. Branche l'iPhone en USB, déverrouille-le et touche **Se fier** quand il demande s'il doit faire confiance à cet
   ordinateur. Dans Sideloadly, ton iPhone apparaît dans la liste en haut.
2. Glisse `Wakey-ios.ipa` dans la grande zone de gauche.
3. Écris ton identifiant Apple dans le champ du compte.
4. Clique sur **Start**. Entre ton mot de passe Apple, puis le code à 6 chiffres qui s'affiche sur ton iPhone. Attends
   le message **Done** (une minute environ).

Ton identifiant et ton mot de passe ne servent qu'à demander à Apple le certificat de signature : Wakey ne les voit
jamais.

### Sur l'iPhone (la première fois seulement)

![Faire confiance à l'appli et activer le mode développeur](docs/installation/ios-iphone.svg)

5. Ouvre **Réglages → Général → VPN et gestion de l'appareil**, puis touche ton identifiant Apple sous « App de
   développeur ».
6. Touche **Faire confiance à « ton identifiant »**, puis **Se fier**.
7. Sur iOS 16 ou plus récent : **Réglages → Confidentialité et sécurité → Mode développeur**, active-le. L'iPhone
   redémarre ; au réveil, touche **Activer**.

Wakey est maintenant sur ton écran d'accueil.

> **Avec un identifiant Apple gratuit, l'appli fonctionne 7 jours.** Après, elle ne s'ouvre plus : rebranche l'iPhone
> et refais l'étape 4 avec la même IPA (sans supprimer l'appli). Apple limite aussi un compte gratuit à 3 applis
> installées de cette façon. Ces limites disparaîtront quand Wakey sera signée avec un compte Apple Developer
> (TestFlight ou App Store).

**Sur Mac**, tu peux aussi utiliser [AltStore](https://altstore.io), qui renouvelle l'appli tout seul en Wi-Fi.

## Installer sur Windows

L'appli Windows n'a rien à installer : lance `Wakey.exe`. Range-le d'abord où tu veux le garder (par exemple
`Documents\Wakey`) : au premier lancement, Wakey se met dans le **menu Démarrer**, et tu le retrouves ensuite en
tapant « Wakey » dans la **recherche Windows** (tu peux aussi l'épingler à la barre des tâches avec un clic droit). Si tu
déplaces `Wakey.exe`, relance-le une fois depuis son nouvel endroit : le raccourci suit. Elle garde le contenu sur le PC (`%APPDATA%\Wakey`) avec tes
favoris et tes records de QCM, et ne lit que trois adresses publiques : `wakey-bot.fr/app/version.json` (le contenu
a-t-il changé ?), `wakey-bot.fr/api/actualites` (les nouveautés de Wakey) et la dernière release de ce dépôt (une
nouvelle version ?). Elle propose alors de se mettre à jour :
le nouveau `Wakey.exe` n'est installé que si son empreinte SHA-256 correspond à celle de la release. Aucun compte,
aucune statistique, rien n'est envoyé.

Vérifier un fichier sur Windows :

```
certutil -hashfile Wakey.exe SHA256
```

## Installer sur Linux

La même appli que sous Windows : les cours, les guides de jeux, les QCM et la politique, lisibles hors ligne. Elle
marche sur les bureaux **X11 et Wayland** (grâce à XWayland, présent par défaut : KDE Plasma, GNOME, Xfce, Cinnamon,
MATE…), et il n'y a **rien d'autre à installer** : le programme contient tout (polices, logo, contenu). Prends les
fichiers `amd64` pour un PC Intel ou AMD, `arm64` pour un PC ARM.

**Debian, Ubuntu, Linux Mint, Pop!_OS…** : télécharge `Wakey-linux-amd64.deb` et ouvre-le (double-clic), ou dans un
terminal :

```
sudo apt install ./Wakey-linux-amd64.deb
```

Wakey est alors dans le **menu des applications**. Quand une nouvelle version sort, l'appli propose de se mettre à jour
et demande ton mot de passe (pkexec) pour installer le nouveau paquet. Désinstaller : `sudo apt remove wakey`.

**Toutes les distributions** : télécharge `Wakey-linux-amd64.tar.gz`, décompresse-la là où tu veux garder l'appli
(par exemple `~/Applications`), puis lance `wakey` (double-clic, ou `./wakey` dans un terminal). Au premier lancement,
Wakey s'ajoute au **menu des applications** (`~/.local/share/applications/wakey.desktop`) ; si tu déplaces le dossier,
relance-la une fois depuis son nouvel endroit. Les mises à jour remplacent le fichier `wakey` sur place.

Comme sous Windows, elle garde le contenu, tes favoris et tes records de QCM sur le PC (`~/.config/Wakey`), ne lit que
les trois mêmes adresses publiques, et une nouvelle version n'est installée que si son empreinte SHA-256 correspond à
celle de la release.

Vérifier les fichiers sur Linux (dans le dossier des téléchargements, avec `SHA256SUMS.txt`) :

```
sha256sum -c SHA256SUMS.txt --ignore-missing
```


## Plugin Minecraft : le chat de proximité

Les joueurs proches dans le jeu s'entendent sur Discord : Wakey les répartit dans des salons vocaux selon leur distance.

- `WakeyProximite.jar` : Paper, Spigot, Purpur 1.18+ (Java 17+). Les joueurs Bedrock qui passent par **Geyser** et
  Floodgate sont pris en charge.
- `WakeyProximite-Bedrock.mcpack` : serveur Bedrock dédié (pack de comportement, API bêta).

1. Active l'option dans le [tableau de bord](https://dashboard.wakey-bot.fr) (onglet **Minecraft**) et génère la clé.
2. Mets le plugin dans `plugins/`, redémarre, puis tape `wakey cle TA_CLÉ` dans la console.
3. Chaque joueur : `/minecraft lier` sur Discord, puis `/wakey lier CODE` en jeu, et il rejoint 🎧 Proximité Minecraft.

Le mode d'emploi complet (Bedrock dédié compris) : [wakey-bot.fr/minecraft](https://wakey-bot.fr/minecraft/).
Rien n'est enregistré côté Wakey : les positions servent seulement au calcul, et le lien joueur ↔ Discord reste sur le
serveur Minecraft (`plugins/WakeyProximite/liens.yml`).

## Wakey Playlists : un outil pour ton compte Spotify

[wakey-bot.fr/spotify](https://wakey-bot.fr/spotify/) : tes statistiques d'écoute, les doublons de tes playlists (avec
annulation), copier et fusionner des playlists, transférer d'un compte Spotify à un autre ou depuis Deezer, une liste de
titres ou un CSV, et tout sauvegarder en JSON ou CSV. Gratuit, sans publicité.

Tout se passe dans le navigateur (connexion OAuth PKCE, sans secret) : le jeton Spotify reste dans l'onglet et rien ne
passe par le serveur de Wakey. Le code est dans [`site/spotify/`](site/spotify/). Pendant le lancement, Spotify limite
l'appli à quelques comptes autorisés : la page propose de demander l'accès sur le Discord. Wakey Playlists n'est ni
affilié à Spotify ni approuvé par Spotify.

## La politique en France

[wakey-bot.fr/politique](https://wakey-bot.fr/politique/) présente les partis politiques français de façon neutre :
qui gouverne, l'Assemblée et le Sénat groupe par groupe, une fiche identique pour chaque parti (dirigeant, élus, aide
publique, candidat, programme, agenda), les programmes pour 2027 comparés thème par thème, les votes marquants, les
amendements par groupe, le dernier grand sondage et le calendrier jusqu'au second tour. Même grille pour tous, ordre
objectif (nombre d'élus ou ordre alphabétique), et chaque chiffre renvoie à sa source. Chaque parti a aussi sa propre page
(`wakey-bot.fr/politique/rn/`, `…/lfi/`, `…/lr/`…) : histoire, résultats électoraux, programme, votes et amendements de
son groupe, agenda. Page sans publicité, accessible depuis le menu du site (« Politique »). Les applis Windows,
Linux et Android ont aussi leur rubrique Politique (qui gouverne, actualité, calendrier, fiche et programme de chaque parti,
sondage, Assemblée), lisible hors ligne, et le cours d'EMC « La vie politique en France avant 2027 » en reprend
l'essentiel.

## L'identité visuelle

Le site et les applis partagent la même identité : **le système Wakey**, un voyage dans l'espace. Sur l'accueil du site,
une scène 3D (WebGL écrit à la main, dans `site/espace.js`) fait avancer une caméra d'un astre à l'autre au fil du
défilement : chaque partie du site est une escale (planète gazeuse, planète à anneaux, station, soleil Wakey, nébuleuse,
amas d'étoiles, lune de glace, trou noir). À l'ouverture, le décollage part tout seul (lever de
soleil, compte à rebours, tunnel d'hyperespace, environ 7 secondes), en Full HD au minimum. Les effets
sont complets et le son est activé par défaut (il part au premier geste, comme les navigateurs l'exigent) : un bouton coupe
le son, et un autre coupe les effets si l'appareil demande de réduire les animations. Les autres
pages sont sous le même ciel étoilé, chaque rubrique avec sa lumière. Les polices (Wakey Orbite, dérivée de TeX Gyre
Adventor sous licence GUST, et Fira Sans sous licence SIL Open Font License) sont **hébergées avec le site et les applis**
(`site/fonts/`, `windows/fonts/`, `android/…/res/font/`) : aucune requête vers Google Fonts. L'appli Linux embarque
aussi trois polices de secours renommées (`windows/fonts/extra/` : symboles et lettres grecques de DejaVu, chiffres
alignés de DejaVu Mono, emojis de Noto Emoji), avec leurs licences. Le son d'ambiance est
synthétisé par le navigateur : aucun fichier audio, rien n'est envoyé.

## Ce qui n'est pas ici

Le bot Discord Wakey et l'administration du serveur restent privés. Ce dépôt ne contient aucun secret : pas de clé,
pas de mot de passe, pas de jeton. La clé de signature de l'appli Android est gardée dans les secrets de GitHub
Actions, jamais dans le code.

Ce dépôt est mis à jour automatiquement à chaque mise à jour du site ou des applis.
