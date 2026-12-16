#!/bin/sh
# Met à jour l'app installée après une modification du code :
# build → fermeture propre de l'app → copie de la base → nouvelle version dans /Applications → icône du Dock retirée puis remise.
# Les données (~/Library/Application Support/Feur AntiDetect : profils, proxys, dossiers Chrome) ne sont jamais modifiées ni supprimées.
# Usage : sh scripts/install-mac.sh
set -eu
cd "$(dirname "$0")/.."

APP="/Applications/Feur AntiDetect.app"
BIN="$APP/Contents/MacOS/Feur AntiDetect"
NEW="dist/mac-arm64/Feur AntiDetect.app"
DATA="$HOME/Library/Application Support/Feur AntiDetect"
PB=/usr/libexec/PlistBuddy
OLD=$(mktemp -d)

npm run build
npx electron-builder --mac --dir --arm64
codesign --verify --deep "$NEW"

# 1. Fermeture propre : SIGTERM = « Quitter » (robots arrêtés, fenêtres Chrome fermées, base enregistrée).
running=0
if pgrep -f "^$BIN" >/dev/null; then
  running=1
  pkill -TERM -f "^$BIN"
  n=0
  while pgrep -f "^$BIN" >/dev/null; do
    n=$((n + 1))
    if [ "$n" -gt 40 ]; then echo "Feur AntiDetect ne se ferme pas : mise à jour annulée, rien n'a changé." >&2; exit 1; fi
    sleep 0.5
  done
fi

# 2. Copie de la base avant de changer de version.
if [ -d "$DATA/data" ]; then
  mkdir -p "$DATA/backups"
  ditto "$DATA/data" "$DATA/backups/$(date +%Y%m%d-%H%M%S)"
fi

# 3. Nouvelle version ; l'ancienne part dans un dossier temporaire (retour arrière possible).
if [ -d "$APP" ]; then mv "$APP" "$OLD/"; fi
ditto "$NEW" "$APP"

# 4. Dock : retire l'icône de l'app puis la remet au même endroit (à la fin si elle n'y était pas).
defaults export com.apple.dock "$OLD/dock.plist"
i=0; at=""; hits=""
while "$PB" -c "Print :persistent-apps:${i}" "$OLD/dock.plist" >/dev/null 2>&1; do
  case "$("$PB" -c "Print :persistent-apps:${i}:tile-data:file-data:_CFURLString" "$OLD/dock.plist" 2>/dev/null || true)" in
    *Feur*AntiDetect.app*) hits="${i} ${hits}"; at="${at:-$i}" ;;
  esac
  i=$((i + 1))
done
for j in $hits; do "$PB" -c "Delete :persistent-apps:${j}" "$OLD/dock.plist"; done
at="${at:-$i}"
"$PB" -c "Add :persistent-apps:${at} dict" \
  -c "Add :persistent-apps:${at}:tile-data dict" \
  -c "Add :persistent-apps:${at}:tile-data:file-data dict" \
  -c "Add :persistent-apps:${at}:tile-data:file-data:_CFURLString string $APP" \
  -c "Add :persistent-apps:${at}:tile-data:file-data:_CFURLStringType integer 0" \
  -c "Add :persistent-apps:${at}:tile-type string file-tile" "$OLD/dock.plist"
defaults import com.apple.dock "$OLD/dock.plist"
killall Dock

# 5. Relance en arrière-plan si l'app tournait (macOS ignore parfois le premier « open » juste après la fermeture).
if [ "$running" = 1 ]; then
  n=0
  until pgrep -f "^$BIN" >/dev/null; do
    n=$((n + 1))
    if [ "$n" -gt 3 ]; then echo "Relance impossible : ouvre Feur AntiDetect depuis le Dock." >&2; break; fi
    open -g "$APP"
    sleep 3
  done
fi
echo "Feur AntiDetect est à jour. Ancienne version : $OLD"
