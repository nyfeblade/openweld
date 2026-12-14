#!/bin/zsh
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:$HOME/.local/node/bin:/opt/homebrew/bin:/usr/local/bin"
if ! command -v node >/dev/null; then
  echo "Install Node.js 22 or newer to serve a live scene. OpenWeld.html works offline."
  exit 1
fi
entry=agent.mjs
if [[ ! -f "$entry" ]]; then entry=dist/agent.mjs; fi
if [[ ! -f "$entry" ]]; then
  echo "Run npm ci and npm run build in this folder first."
  exit 1
fi
exec node "$entry" serve "$PWD/Workspace/scene.json" --open
