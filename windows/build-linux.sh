#!/usr/bin/env bash
# Fabrique l'appli Wakey pour Linux, la même que Wakey.exe : cours, guides de jeux, QCM et politique, lisibles hors ligne.
#   VERSION=AAAAMMJJhhmm bash windows/build-linux.sh   →   windows/dist/Wakey-linux-{amd64,arm64}.{tar.gz,deb}
# Go seul : les bibliothèques (fenêtre X11 : xgb ; dessin du texte : x/image) sont dans vendor/, et le programme est statique
# (rien à installer). Archive et paquet reproductibles (dates fixées par VERSION, gzip -n, propriétaire root).
set -euo pipefail
cd "$(dirname "$0")"
VERSION="${VERSION:-$(date -u +%Y%m%d%H%M)}"
cp ../site/logo.png logo.png
gzip -9 -n -c ../site/app/content.json > content.json.gz
go vet ./... >/dev/null
mkdir -p dist
EPOCH=$(date -u -d "${VERSION:0:4}-${VERSION:4:2}-${VERSION:6:2} ${VERSION:8:2}:${VERSION:10:2}" +%s 2>/dev/null || date -u +%s)
export SOURCE_DATE_EPOCH=$EPOCH

# les licences de ce que contient le programme
LIC=$(mktemp)
{
  echo "Wakey pour Linux contient :"
  echo
  echo "- les polices Fira Sans (licence SIL OFL 1.1) et Wakey Orbite (licence GUST) : ci-dessous ;"
  echo "- Wakey Symboles et Wakey Mono (DejaVu, licence Bitstream Vera) et Wakey Emoji (Noto Emoji, OFL 1.1) : ci-dessous ;"
  echo "- les bibliothèques Go github.com/jezek/xgb, golang.org/x/image et golang.org/x/text (licences BSD) : ci-dessous."
  for f in fonts/*.txt fonts/extra/LICENCE.txt fonts/extra/OFL-NotoEmoji.txt vendor/github.com/jezek/xgb/LICENSE vendor/golang.org/x/image/LICENSE vendor/golang.org/x/text/LICENSE; do
    [ -f "$f" ] || continue
    echo; echo "==================== $f ===================="; echo; cat "$f"
  done
} > "$LIC"

for ARCH in amd64 arm64; do
  W=$(mktemp -d)
  GOOS=linux GOARCH=$ARCH CGO_ENABLED=0 go build -trimpath -buildvcs=false -ldflags "-s -w -X main.version=$VERSION" -o "$W/wakey" .

  # archive : wakey/wakey (le programme), LISEZMOI.txt, LICENCES.txt
  mkdir -p "$W/tar/wakey"
  cp "$W/wakey" "$W/tar/wakey/wakey"
  cp linux/LISEZMOI.txt "$W/tar/wakey/LISEZMOI.txt"
  cp "$LIC" "$W/tar/wakey/LICENCES.txt"
  chmod 755 "$W/tar/wakey/wakey"; chmod 644 "$W/tar/wakey/LISEZMOI.txt" "$W/tar/wakey/LICENCES.txt"
  tar --sort=name --mtime="@$EPOCH" --owner=0 --group=0 --numeric-owner -C "$W/tar" -cf - wakey | gzip -9 -n > "dist/Wakey-linux-$ARCH.tar.gz"

  # paquet .deb : /usr/bin/wakey, l'entrée du menu, l'icône
  P="$W/deb"
  install -Dm755 "$W/wakey" "$P/usr/bin/wakey"
  install -Dm644 linux/wakey.desktop "$P/usr/share/applications/wakey.desktop"
  install -Dm644 logo.png "$P/usr/share/icons/hicolor/512x512/apps/wakey.png"
  install -Dm644 "$LIC" "$P/usr/share/doc/wakey/copyright"
  mkdir -p "$P/DEBIAN"
  cat > "$P/DEBIAN/control" <<CTRL
Package: wakey
Version: $VERSION
Architecture: $ARCH
Maintainer: Wakey <support@wakey-bot.fr>
Installed-Size: $(du -sk "$P/usr" | cut -f1)
Recommends: xdg-utils
Section: education
Priority: optional
Homepage: https://wakey-bot.fr
Description: cours, guides de jeux et QCM de wakey-bot.fr, hors ligne
 L'appli Wakey : les cours du collège au supérieur, les guides de jeux,
 les QCM et la politique en France, lisibles sans connexion et mis à jour
 tout seuls. Fenêtre X11 (Wayland via XWayland), aucune dépendance.
CTRL
  find "$P" -exec touch -h -d "@$EPOCH" {} +
  dpkg-deb --root-owner-group -Zxz --build "$P" "dist/Wakey-linux-$ARCH.deb" >/dev/null
  rm -rf "$W"
done
rm -f "$LIC"
(cd dist && sha256sum Wakey-linux-*)
