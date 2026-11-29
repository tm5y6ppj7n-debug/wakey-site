#!/usr/bin/env bash
# Fabrique « Wakey.exe » (Windows 64 bits), l'appli native du site : cours, guides de jeux et QCM, lisibles hors ligne.
# Go seul, aucune dépendance.   VERSION=AAAAMMJJhhmm bash windows/build.sh   →   windows/dist/Wakey.exe
# Le .exe embarque le contenu du site au moment de la construction (site/app/content.json) et le logo (site/logo.png).
# Construction reproductible (-trimpath -buildvcs=false, gzip -n) : même code + même Go + même VERSION = même .exe.
set -euo pipefail
cd "$(dirname "$0")"
VERSION="${VERSION:-$(date -u +%Y%m%d%H%M)}"
cp ../site/logo.png logo.png
gzip -9 -n -c ../site/app/content.json > content.json.gz
go run ./mkicon "${ICON:-../site/logo.png}" >/dev/null
go vet ./... >/dev/null
GOOS=windows GOARCH=amd64 go vet -unsafeptr=false ./... >/dev/null
mkdir -p dist
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -buildvcs=false -ldflags "-s -w -H windowsgui -X main.version=$VERSION" -o dist/Wakey.exe .
sha256sum dist/Wakey.exe
