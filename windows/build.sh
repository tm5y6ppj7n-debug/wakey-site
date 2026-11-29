#!/usr/bin/env bash
# Fabrique « Wakey.exe » (Windows 64 bits) : ouvre wakey-bot.fr comme une application. Go seul, aucune dépendance.
#   VERSION=AAAAMMJJhhmm bash windows/build.sh   →   windows/dist/Wakey.exe
# Construction reproductible (-trimpath -buildvcs=false) : même code + même Go + même VERSION = même .exe.
set -euo pipefail
cd "$(dirname "$0")"
VERSION="${VERSION:-$(date -u +%Y%m%d%H%M)}"
go run ./mkicon "${ICON:-../site/logo.png}" >/dev/null
mkdir -p dist
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -buildvcs=false -ldflags "-s -w -H windowsgui -X main.version=$VERSION" -o dist/Wakey.exe .
sha256sum dist/Wakey.exe
