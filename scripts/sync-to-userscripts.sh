#!/usr/bin/env bash
# Sync repo Mac Intent Bar → Userscripts install path (real file; no symlink).
# Canonical Tampermonkey file: sniffies-intent-bar.mac.user.js
# (@updateURL → GitHub raw on main). For mobile, see sniffies-intent-bar.mobile.user.js
# and scripts/sync-to-userscripts-iphone.sh (legacy helper name).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/sniffies-intent-bar.mac.user.js"
# Keep legacy Sniffies.js mirror for older hooks
LEGACY="$ROOT/Sniffies.js"
DEST="${SNIFFIES_USERSCRIPT_DEST:-$HOME/Library/Safari/Userscripts/Sniffies Intent Bar (Mac).user.js}"

if [[ ! -f "$SRC" ]]; then
  echo "Missing source: $SRC" >&2
  exit 1
fi

mkdir -p "$(dirname "$DEST")"
cp "$SRC" "$DEST"
cp "$SRC" "$LEGACY"
echo "Synced → $DEST"
echo "Legacy mirror → $LEGACY"
