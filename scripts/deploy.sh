#!/usr/bin/env bash
# Runs on the server as `fam`, called by /home/fam/bin/fam-deploy after git pull.
# Order: install -> build -> back up DB -> migrate -> reload -> health check.
# Never installs or upgrades packages outside package-lock.json.
set -eo pipefail
export NVM_DIR="$HOME/.nvm"
. "$NVM_DIR/nvm.sh"
cd "$HOME/fam"
nvm use --silent          # version from .nvmrc; must already be installed
set -u

APP_DIR="$HOME/fam"
DATA_DIR="$HOME/data"
PORT=3003
cd "$APP_DIR"

echo "== $(date -Is) deploying $(git rev-parse --short HEAD)"

# --include=dev: the build needs devDependencies. Never run `npm install <pkg>`
# or `npm audit fix` here.
npm ci --include=dev --no-audit --no-fund

# Cap build memory so a build can't starve WMS on the same VPS.
NODE_OPTIONS="--max-old-space-size=1024" npm run build

mkdir -p "$DATA_DIR/backups" "$DATA_DIR/uploads"
npm run --silent db:backup -- "$DATA_DIR/backups/pre-deploy-$(date +%F-%H%M%S).db"
npm run migrate

pm2 startOrReload ecosystem.config.cjs --update-env
pm2 save

curl -fsS --retry 10 --retry-delay 2 --retry-all-errors "http://127.0.0.1:${PORT}/api/health"
echo

if [ -n "$(git status --porcelain)" ]; then
  echo "WARNING: deploy changed tracked files:" >&2
  git status --porcelain >&2
  exit 1
fi
echo "== deploy ok"
