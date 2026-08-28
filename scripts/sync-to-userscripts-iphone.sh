#!/usr/bin/env bash
# Prepare / publish helpers for Sniffies Intent Bar (Mobile) on Tampermonkey.
#
# Canonical files:
#   sniffies-intent-bar.mobile.user.js
#   mobile/sniffies-intent-bar.mobile.user.js  (lean mobile/ mirror)
#
# Legacy install URL (still works; migrates via @downloadURL):
#   https://raw.githubusercontent.com/CMRNCHN/sniffies-ui/main/Sniffies-iPhone.user.js
#
# Preferred install / update URL:
#   https://raw.githubusercontent.com/CMRNCHN/sniffies-ui/main/sniffies-intent-bar.mobile.user.js
#
# Ship flow:
#   1. Edit sniffies-intent-bar.mobile.user.js and bump // @version
#   2. Run this script (refreshes mobile/ mirrors)
#   3. Commit, push to origin/main
#   4. Tampermonkey → check for updates, reload sniffies.com
#
# Env:
#   SNIFFIES_IPHONE_USERSCRIPT_DEST  — optional local copy path
#   SNIFFIES_IPHONE_SKIP_LOCAL_COPY=1
#
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/sniffies-intent-bar.mobile.user.js"
MOBILE_DIR="$ROOT/mobile"
RAW_URL="https://raw.githubusercontent.com/CMRNCHN/sniffies-ui/main/sniffies-intent-bar.mobile.user.js"
INSTALL_HELPER="https://www.tampermonkey.net/script_installation.php#url=${RAW_URL}"
LOCAL_DEST="${SNIFFIES_IPHONE_USERSCRIPT_DEST:-$HOME/Library/Application Support/Tampermonkey/scripts/Sniffies Intent Bar (Mobile).user.js}"

if [[ ! -f "$SRC" ]]; then
  echo "Missing source: $SRC" >&2
  exit 1
fi

mkdir -p "$MOBILE_DIR"

refresh_mobile_mirror() {
  local src="$1"
  local dest="$2"
  local name
  name="$(basename "$src")"
  python3 - "$src" "$dest" "$name" <<'PY'
import sys
from pathlib import Path
src, dest, name = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
text = src.read_text()
text = text.replace(
    f"https://raw.githubusercontent.com/CMRNCHN/sniffies-ui/main/{name}",
    f"https://raw.githubusercontent.com/CMRNCHN/sniffies-ui/main/mobile/{name}",
)
dest.write_text(text)
print(f"mobile/ mirror → {dest}")
PY
}

refresh_mobile_mirror "$SRC" "$MOBILE_DIR/sniffies-intent-bar.mobile.user.js"

DOCK_SRC="$ROOT/sniffies-dock.mobile.user.js"
if [[ -f "$DOCK_SRC" ]]; then
  refresh_mobile_mirror "$DOCK_SRC" "$MOBILE_DIR/sniffies-dock.mobile.user.js"
fi

VERSION="$(rg -n '^// @version' "$SRC" | head -1 | sed -E 's/.*@version[[:space:]]+//' || true)"
if ! rg -q '@updateURL' "$SRC" || ! rg -q '@downloadURL' "$SRC"; then
  echo "WARN: $SRC is missing @updateURL / @downloadURL" >&2
fi

if [[ "${SNIFFIES_IPHONE_SKIP_LOCAL_COPY:-}" != "1" ]]; then
  mkdir -p "$(dirname "$LOCAL_DEST")"
  cp "$SRC" "$LOCAL_DEST"
  echo "Local mirror → $LOCAL_DEST"
fi

echo "Source  → $SRC"
echo "Version → ${VERSION:-unknown}"
echo "Install → $RAW_URL"
echo "Helper  → $INSTALL_HELPER"
echo "Legacy Sniffies-iPhone.* stubs remain migration-only; do not develop them."
