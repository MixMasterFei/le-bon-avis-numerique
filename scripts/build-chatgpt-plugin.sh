#!/usr/bin/env bash
# Builds the ZIP uploaded at platform.openai.com → Plugins (« Upload new or
# existing plugin »). plugin.json and mcp.json must sit at the ZIP root.
# Usage: bash scripts/build-chatgpt-plugin.sh   → dist/totem-avise-chatgpt.zip
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p dist
rm -f dist/totem-avise-chatgpt.zip
(cd integrations/chatgpt && zip -qr -X ../../dist/totem-avise-chatgpt.zip plugin.json mcp.json assets)
unzip -l dist/totem-avise-chatgpt.zip
