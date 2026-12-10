#!/bin/bash
# Removes the Split Export panel from Premiere Pro (macOS).
d="$HOME/Library/Application Support/Adobe/CEP/extensions/splitexport"
if [ -L "$d" ]; then
  rm "$d"
  echo "Split Export removed. Restart Premiere Pro."
elif [ -d "$d" ]; then
  rm -rf "$d"
  echo "Split Export removed. Restart Premiere Pro."
else
  echo "Split Export is not installed."
fi
