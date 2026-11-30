# fam: deployment plan

Status: **plan only, nothing on the server has been changed.** Written 2026-11-28.

fam is the family meal planner (recipes, weekly dinner and snack plan, shared grocery list).
It runs on the existing Hetzner VPS next to WMS and TRT, as its own Linux user, its own PM2
process, its own SQLite database and its own Caddy site block. It must never touch WMS or TRT.

## 1. Architecture

```
Phone / browser
      │ https://fam.blackrabbit.no   (DNS: A record only → 204.168.208.216)
      ▼
Caddy (root, :80/:443, automatic TLS)  ── existing blocks: wms → :3001, trt → :3002 (untouched)
      │ appended block: fam.blackrabbit.no → reverse_proxy 127.0.0.1:3003
      ▼
PM2 "fam" (user fam, Node via nvm in /home/fam/.nvm)  ── listens on 127.0.0.1:3003 only
      │
      ├─ /home/fam/fam            git checkout (read-only deploy key), clean `git status`
      ├─ /home/fam/fam/.env       secrets, chmod 600, gitignored
      ├─ /home/fam/data/fam.db    SQLite, owned by fam, outside the checkout
      ├─ /home/fam/data/uploads   recipe photos / screenshots
      ├─ /home/fam/data/backups   pre-deploy and nightly DB copies
      └─ /home/fam/logs           PM2 and deploy logs

GitHub push to main
  → Actions job "test": npm ci, npm test, npm run build  (on the GitHub runner)
  → Actions job "deploy": ssh fam@204.168.208.216 with the actions key
       authorized_keys forces /home/fam/bin/fam-deploy (nothing else can run with that key)
       → git fetch + ff-only merge → scripts/deploy.sh:
         npm ci → build → DB backup → migrate → pm2 startOrReload → pm2 save → health check
  → Actions checks https://fam.blackrabbit.no/api/health
```

| Item | Value |
| --- | --- |
| Linux user | `fam` (no sudo, password locked, home 750) |
| App directory | `/home/fam/fam` |
| Data directory | `/home/fam/data` (outside the git checkout, see decision D3) |
| Port | 3003 on 127.0.0.1 (confirmed free 2026-11-30) |
| PM2 name | `fam`, `max_memory_restart: 400M` |
| Node | 24.21.0 via nvm (`.nvmrc`), same as TRT |
| Framework (proposed) | Next.js (TypeScript) + SQLite via Node's built-in `node:sqlite` (no native npm modules, so no compiler on the server) |
| Login | Required. Accounts created by an admin (`npm run user:add`), password login (scrypt), random session tokens stored hashed in SQLite, 10 failed attempts per 15 min locks that email |
| GitHub secrets | `FAM_SSH_HOST`, `FAM_SSH_KEY`, `FAM_SSH_FINGERPRINT` |

### Decisions where I deviate from, or add to, the TRT pattern

- **D1. Tests run on the GitHub runner, not on the server.** Your sequence had tests on the
  server. Running a test suite on the box that hosts the business-critical WMS spends its CPU and
  RAM for no gain: the same commit is tested on the runner before the deploy job may start.
  The server still runs `npm ci`, `build` and a health check, so a bad build stops before reload.
- **D2. The actions key can only deploy.** Its `authorized_keys` line has a forced command
  (`/home/fam/bin/fam-deploy`) plus `no-pty,no-port-forwarding,...`. If the GitHub secret ever
  leaks, the key can trigger a deploy of what is already on GitHub, and nothing else.
- **D3. The database lives in `/home/fam/data`, not inside the checkout.** It is still fam's own
  directory and never shared. Keeping it outside the git tree means no git command, `npm ci` or
  accidental `git clean` can ever touch it. Say if you want it inside `/home/fam/fam/data` instead.
- **D4. Host key check without a third-party action.** The workflow uses plain `ssh` and compares
  the scanned host key against `FAM_SSH_FINGERPRINT`, so no `appleboy/ssh-action` is needed.
  The secret may hold the whole `ssh-keygen -lf` line; the workflow keeps only `SHA256:...`.
- **D5. `npm ci --include=dev` on the server.** If `NODE_ENV=production` is ever exported in the
  shell, plain `npm ci` silently skips devDependencies and the build fails. NODE_ENV is set for the
  running app in `ecosystem.config.cjs` and `.env`, never in `.bashrc`.
- **D6. Build memory is capped** (`--max-old-space-size=1024`). A Next.js build can spike over
  1 GB; on a small VPS that could push WMS into swap or the OOM killer. Needs your `free -h`.
- **D7. A DB backup is taken before every migration**, and nightly by cron.

### Known trade-off

`next build` writes into `.next` while the old process is still serving from it, so a deploy can
cause a few seconds of errors, and a failed build on the server leaves the app down until the next
good deploy. For a family app that is acceptable. The cleaner fix (build on the runner, ship the
artifact) breaks the "git pull on the server" pattern, so I have not done it.

## 2. Manual steps, by who runs them

Do them in this order. Nothing here restarts WMS or TRT or reboots the server.

### A. Omar, read-only checks (send me the output)

Run as root:

```bash
ss -ltnp
pm2 list
su - trt -c 'export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"; node -v; pm2 list'
free -h; nproc; df -h /
ufw status verbose
caddy version
grep -riE '^(AllowUsers|AllowGroups|PasswordAuthentication|PubkeyAuthentication|PermitRootLogin)' /etc/ssh/sshd_config /etc/ssh/sshd_config.d/ 2>/dev/null
ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

What I look for: port 3003 free; Node version TRT uses; RAM for D6; that the firewall only opens
22/80/443; and whether `AllowUsers` exists (if it does, `fam` must be added to it before Actions can
log in, which means an sshd reload: tell me before doing that).

### B. Omar, at Domeneshop

1. Add `fam` as an **A record** → `204.168.208.216`. No AAAA record.
2. Check from any machine: `dig +short fam.blackrabbit.no A` shows the IP and
   `dig +short fam.blackrabbit.no AAAA` shows nothing.

### C. Omar, on GitHub

3. Done: private repo `omarthor/fam` holds the minimal app (login page, `/api/health`) and these deploy files.
4. Settings → Environments → create `production`.

### D. Root on the server: create the user

```bash
adduser --disabled-password --gecos "" fam
passwd -l fam
chmod 750 /home/fam
# verify isolation (both must say Permission denied):
su - fam -c 'ls /root; ls /home/trt'
```

### E. As fam (`su - fam` from root)

```bash
# 5. Node + PM2 inside fam's home. Check https://github.com/nvm-sh/nvm for the current nvm version tag.
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"
nvm install 24.21.0   # same as TRT and .nvmrc
npm install -g pm2
nvm ls            # note the exact version, e.g. v24.x.y, for step 13

# 6. Directories
mkdir -p ~/data/uploads ~/data/backups ~/logs ~/bin
chmod 700 ~/data

# 7. Read-only GitHub deploy key (server pulls from GitHub)
mkdir -p ~/.ssh && chmod 700 ~/.ssh
ssh-keygen -t ed25519 -f ~/.ssh/github_deploy -N "" -C "fam-server-deploy"
cat >> ~/.ssh/config <<'CFG'
Host github.com
  HostName github.com
  User git
  IdentityFile ~/.ssh/github_deploy
  IdentitiesOnly yes
CFG
chmod 600 ~/.ssh/config
cat ~/.ssh/github_deploy.pub
```

8. **Omar on GitHub:** repo → Settings → Deploy keys → Add, paste that `.pub`, leave
   "Allow write access" **off**.

```bash
# 9. Test and clone (accept GitHub's key only if it matches the fingerprint GitHub publishes:
#    https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints)
ssh -T git@github.com          # expect "successfully authenticated ... does not provide shell access"
git clone git@github.com:omarthor/fam.git ~/fam

# 10. Secrets
cp ~/fam/.env.example ~/fam/.env
chmod 600 ~/fam/.env
nano ~/fam/.env                # defaults are fine for now; no secrets needed until photo import

# 11. Deploy wrapper (outside the repo, installed once)
install -m 700 ~/fam/deploy/fam-deploy ~/bin/fam-deploy

# 12. Actions key (GitHub Actions → server), forced to the deploy wrapper only
ssh-keygen -t ed25519 -f ~/actions_key -N "" -C "github-actions-fam"
printf 'command="/home/fam/bin/fam-deploy",no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty %s\n' \
  "$(cat ~/actions_key.pub)" >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
cat ~/actions_key              # copy the whole private key for step 15
```

```bash
# 13. First deploy by hand, then save the PM2 list
~/bin/fam-deploy
pm2 list                       # fam online, port 3003
curl -fsS http://127.0.0.1:3003/api/health
pm2 save
# Create the first login (prompts for a password, min 10 characters, not echoed):
cd ~/fam && npm run user:add -- you@example.com "Omar" admin
pm2 startup systemd -u fam --hp /home/fam
# ^ prints a line starting with "sudo env PATH=$PATH:/home/fam/.nvm/versions/node/v24.x.y/bin ..."
#   Copy that exact line (with the real version) for step 14.
```

### F. Root on the server

```bash
# 14. Boot persistence for fam's PM2 only: run the exact line printed in step 13, without "sudo".
systemctl is-enabled pm2-fam    # expect: enabled

# 15b. After step 15 below is done, delete the private actions key from the server:
shred -u /home/fam/actions_key /home/fam/actions_key.pub

# 16. Caddy: append only, back up, diff, validate, reload
cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak.$(date +%F)
cat /home/fam/fam/deploy/Caddyfile.fam >> /etc/caddy/Caddyfile
diff -u /etc/caddy/Caddyfile.bak.$(date +%F) /etc/caddy/Caddyfile   # must show only the fam block added
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
#   A "not formatted" warning is fine. Do NOT run caddy fmt --overwrite.
systemctl reload caddy
curl -I https://fam.blackrabbit.no                  # 200 (or 502 if the app is not running yet)
curl -I https://wms.blackrabbit.no; curl -I https://trt.blackrabbit.no   # still fine
```

### G. Omar on GitHub: secrets

15. Repo → Settings → Environments → `production` → add secrets:
    - `FAM_SSH_HOST` = `204.168.208.216`
    - `FAM_SSH_KEY` = the private key from step 12, including the BEGIN/END lines
    - `FAM_SSH_FINGERPRINT` = output of `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` (step A)

    Then do step 15b, and trigger the workflow (Actions → Deploy fam → Run workflow).

### H. As fam: nightly backup

```bash
crontab -e
# add:
15 3 * * * cd ~/fam && . ~/.nvm/nvm.sh && npm run --silent db:backup -- ~/data/backups/nightly-$(date +\%F).db && find ~/data/backups -name '*.db' -mtime +14 -delete
```

Backups on the same disk do not survive losing the VPS. See open question Q6.

### I. Verification

- `pm2 list` as root, as trt and as fam: everything online, restart counters not climbing.
- `git -C /home/fam/fam status` as fam: clean.
- A push to main deploys without anyone logging in.
- Reboot survival: `pm2-fam` is enabled, but a real reboot test also restarts WMS. Only do it in a
  window you choose for WMS (Q7).

## 3. Files in the repo

| File | Purpose |
| --- | --- |
| `.github/workflows/deploy.yml` | Test + build on runner, then SSH deploy as fam, then public health check |
| `deploy/fam-deploy` | Wrapper installed at `/home/fam/bin/fam-deploy`; lock, clean-tree check, ff-only pull |
| `scripts/deploy.sh` | npm ci → build → DB backup → migrate → PM2 reload → health check |
| `ecosystem.config.cjs` | PM2 process `fam`, 127.0.0.1:3003, `max_memory_restart: 400M` |
| `deploy/Caddyfile.fam` | The one block to append to `/etc/caddy/Caddyfile` |
| `.env.example` | Every env var, no values |
| `.gitignore` | `.env`, databases, `data/`, `logs/`, build output |
| `.nvmrc` | Node major version |

The app itself must provide: `npm test`, `npm run build`, `npm run migrate`,
`npm run db:backup -- <file>` and `GET /api/health`. These come with the minimal skeleton.

## 4. Order of work

1. You: steps A to C. Me: push the minimal skeleton (login + health) once the repo exists.
2. You: steps D to H. First deploy goes live with only a login page.
3. Then features are built and arrive through the workflow.

## 5. Step A results (2026-11-30)

| Check | Result | Consequence for fam |
| --- | --- | --- |
| Ports | 3001 (WMS, 0.0.0.0), 3002 (TRT, 127.0.0.1), 2019 (Caddy admin), 22, 80, 443 | 3003 is free |
| Node | TRT runs v24.21.0 | `.nvmrc` pinned to 24.21.0 |
| RAM / CPU | 3.7 GiB total, about 3.1 GiB available, **no swap**, 2 CPUs | 1 GB build cap (D6) is fine; see S2 |
| Disk | 38 GB, 29 GB free | Fine |
| sshd | No `AllowUsers`/`AllowGroups` | `fam` can log in with its key; no sshd change needed |
| Caddy | v2.11.2 | Fine |
| Host key | `SHA256:XjVLshkTcL7WxZXSrQk6AwEad0omZmOxEcOdH5qqixg` (ED25519) | Value for `FAM_SSH_FINGERPRINT` |
| PM2 | `wms-api` 0 restarts; `trt` **32 restarts** | See S4 |

### Server findings outside fam's scope (your call, none are needed for fam)

- **S1. WMS is reachable directly on port 3001.** It listens on 0.0.0.0 and ufw is inactive, so
  `http://204.168.208.216:3001` bypasses Caddy and TLS, unless a Hetzner Cloud Firewall blocks it.
  Check from outside: `curl -m 5 http://204.168.208.216:3001`. Fix options: a Hetzner Cloud Firewall
  allowing only 22/80/443 (no risk of locking yourself out from inside the server), or WMS listening
  on 127.0.0.1. Either one touches WMS's exposure, so plan it separately.
- **S2. No swap.** A memory spike (fam build, TRT, WMS) has nothing to fall back on, and the OOM killer
  may pick WMS. A 2 GB swap file is a common, low-risk safety net.
- **S3. Root login with password is enabled** (`PermitRootLogin yes`, `PasswordAuthentication yes`).
  Bots try this constantly. Once you're sure your key login works, set `PasswordAuthentication no`
  (and `PermitRootLogin prohibit-password`). Keep a second session open while you test it.
- **S4. TRT has restarted 32 times.** Could be old deploys, or a crash loop. Run `pm2 list` as trt
  twice a few minutes apart: if the counter grows, check `pm2 logs trt --lines 100`.
- **S5. "System restart required".** Pending kernel/library updates. Pick a WMS maintenance window;
  that reboot can double as fam's reboot-survival test (Q7).

## 6. Open questions

- **Q4.** Data in `/home/fam/data` (D3) OK?
- **Q6.** Off-server backups: are Hetzner backups/snapshots on, or should I add a copy to Hetzner Storage Box or similar?
- **Q7.** When can a reboot test happen, given WMS restarts too? (Can be combined with S5.)
- **Q8.** Login: password only to start (no email server needed), or magic links by email (needs SMTP)?
