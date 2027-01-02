#!/usr/bin/env sh
set -eu

PLUGIN_ID="agy-powertools-mods-chat-images"
TARGET_DIR="${HOME}/.gemini/config/plugins/${PLUGIN_ID}"
SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"

if [ "${1:-}" = "--uninstall" ] || [ "${1:-}" = "uninstall" ]; then
  if [ -d "$TARGET_DIR" ]; then
    rm -rf "$TARGET_DIR"
    echo "Removed plugin directory: $TARGET_DIR"
  else
    echo "Plugin directory not found: $TARGET_DIR"
  fi
  exit 0
fi

mkdir -p "$TARGET_DIR"
for item in plugin.json README.md LICENSE assets sidecars; do
  if [ -e "${SCRIPT_DIR}/${item}" ]; then
    rm -rf "${TARGET_DIR:?}/${item}"
    cp -R "${SCRIPT_DIR}/${item}" "${TARGET_DIR}/"
  fi
done

echo "Installed ${PLUGIN_ID} to ${TARGET_DIR}"
echo "Restart Antigravity (or toggle the plugin in Customizations) if the sidecar is not yet active."
