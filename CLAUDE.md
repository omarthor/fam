# CLAUDE.md: fam (family meal planner)

Family meal planner web app: recipes, weekly dinner + snack plan scaled to who is home, shared
grocery list with voting and cross-off. Live at https://fam.blackrabbit.no.
Full server setup and steps: `docs/PLAN.md`.

## Server facts

- Hetzner VPS 204.168.208.216 (Ubuntu, hostname black-rabbit-wms). Shared with:
  - **WMS** (production, business-critical): root, /root/black-rabbit-wms, port 3001, PM2 `wms-api`
  - **TRT**: user trt, /home/trt/trt, port 3002, PM2 `trt`
- fam: user `fam`, app `/home/fam/fam`, data `/home/fam/data`, port 3003 on 127.0.0.1, PM2 `fam`.
- Caddy is the only public entry point and handles TLS. DNS is at Domeneshop (A record only, no AAAA).
- Node via nvm in fam's home; PM2 installed in fam's nvm.

## Hard rules

1. Never touch WMS or TRT: their files, processes, ports, databases or Caddy blocks. Never restart
   their processes or reboot the server as part of fam work.
2. Never change anything on the server without Omar's explicit go-ahead. Write the commands; he runs them.
3. Caddy: only APPEND a site block. Back up `/etc/caddy/Caddyfile` first, `diff` against the backup,
   `caddy validate`, then `systemctl reload caddy`. Never `caddy fmt --overwrite`, never edit other blocks.
4. Never run `npm install <pkg>`, `npm update` or `npm audit fix [--force]` on the server.
   Dependency changes are made locally, tested, committed and arrive by deploy.
5. Deploys must not modify tracked files on the server (no `npm version` etc.). `git status` stays clean.
6. Deploy only through the GitHub Actions workflow, SSH as `fam`, never as root.
7. nvm does not load in non-interactive shells. Every script run over SSH or cron must
   `export NVM_DIR="$HOME/.nvm" && . "$NVM_DIR/nvm.sh"` before node/npm/pm2.
8. App listens on 127.0.0.1 only. Login is required for every page except `/api/health` and the login page.
9. fam has its own SQLite database in `/home/fam/data`. Never share a database with WMS or TRT.
10. Secrets only in `/home/fam/fam/.env` (chmod 600, gitignored). Keep `.env.example` complete, values empty.
    GitHub secrets use the `FAM_` prefix only.
11. Never set `NODE_ENV=production` in fam's shell profile: it makes `npm ci` skip devDependencies.
12. Every migration must be safe to run on a live DB; deploy backs up the DB first. Never edit an applied migration.
13. No npm packages with native code (node-gyp). The server has no compiler (`make`), and npm 11
    builds any package that ships a `binding.gyp`. SQLite comes from Node's built-in `node:sqlite`.
    Check `hasInstallScript` in package-lock.json before adding a dependency.

## Scripts the deploy relies on

`npm test`, `npm run build`, `npm run migrate`, `npm run db:backup -- <file>`, and `GET /api/health`
returning 200. Don't rename or remove them without updating `scripts/deploy.sh` and the workflow.

## After setup or server changes, verify

`pm2 list` as root, trt and fam: all online, restart counters not climbing. `curl -I` on wms, trt and fam.
