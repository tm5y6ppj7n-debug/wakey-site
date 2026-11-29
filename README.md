# Wakey : le site, l'appli Android et l'appli Windows

Code public de **[wakey-bot.fr](https://wakey-bot.fr)** (guides de jeux, cours, outils) et des applis qui l'affichent.
Il est publié pour que chacun puisse vérifier ce qu'il contient : rien de caché, rien qui collecte en douce.

| Dossier | Ce que c'est |
|---|---|
| `site/` | Le site tel qu'il est en ligne : pages HTML, styles, scripts, guides, cours. |
| `android/` | L'appli Android : elle affiche le contenu du site (`site/app`), hors ligne compris. |
| `windows/` | L'appli Windows (`Wakey.exe`) : ouvre wakey-bot.fr dans sa propre fenêtre avec Edge (ou Chrome). Une soixantaine de lignes de Go, rien d'autre. |

## Télécharger

Chaque version est dans les **[Releases](../../releases)** : `Wakey.exe` (Windows) et l'APK Android, avec leurs
empreintes SHA-256. Ils sont **construits par GitHub depuis ce code** (Actions → « Version ») : tu peux lire
exactement ce qu'ils font. L'appli Windows ne fait qu'ouvrir le site, qui se met à jour tout seul ; l'appli Android
se met à jour par le Play Store ou par une nouvelle release.

Vérifier un fichier sur Windows :

```
certutil -hashfile Wakey.exe SHA256
```

## Ce qui n'est pas ici

Le bot Discord Wakey et l'administration du serveur restent privés. Ce dépôt ne contient aucun secret : pas de clé,
pas de mot de passe, pas de jeton. La clé de signature de l'appli Android est gardée dans les secrets de GitHub
Actions, jamais dans le code.

Ce dépôt est mis à jour automatiquement à chaque mise à jour du site ou des applis.
