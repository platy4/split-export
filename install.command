#!/bin/bash
# Split Export installer for Premiere Pro (macOS). Double-click it, or in Terminal:
#   bash install.command
set -e
src="$(cd "$(dirname "$0")" && pwd)/splitexport"
dest="$HOME/Library/Application Support/Adobe/CEP/extensions/splitexport"

printf '\nSplit Export - installing the Premiere Pro panel\n\n'

# 1. Copy the panel (an update keeps your preset and folder choice in settings.json)
if [ ! -f "$src/CSXS/manifest.xml" ]; then
  echo "Can't find the 'splitexport' folder next to this script. Unzip the whole download first."
  exit 1
fi
if [ -L "$dest" ]; then
  echo "$dest is a link to a development copy; leaving it alone."
  exit 1
fi
mkdir -p "$dest"
cp -R "$src/" "$dest/"
# files from a browser download are flagged as quarantined; clear the flag on the installed copy
xattr -dr com.apple.quarantine "$dest" 2>/dev/null || true
echo "[ok] Panel copied to $dest"

# 2. Let Premiere load a panel that isn't signed by Adobe (per-user setting, every CEP version)
for v in 9 10 11 12 13; do
  defaults write "com.adobe.CSXS.$v" PlayerDebugMode 1
done
echo "[ok] Premiere allowed to load the panel (PlayerDebugMode)"

printf '\nDone. Quit and reopen Premiere Pro, then in its menu bar open:  Window > Extensions > Split Export\n\n'
