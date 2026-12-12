# Battleships: Iced Tea (frontend)

The website for the Tea clan's winter Battleships event. Two teams hide fleets; every task a team completes in OSRS (tracked by the Dink plugin) earns a bullet to fire at the enemy's waters. Vue 3, TypeScript and Vite. The backend is [`tea-battleships-bingo-be`](https://github.com/L3sius/tea-battleships-bingo-be); its `docs/api.md` is the contract, mirrored by hand in `src/api/types.ts`.

Live at https://tea-osrs.com, with the API at https://tea-osrs.com/api.

## Pages

- `/`: the board, both fleets, and the feed (Live Feed, Battles, Tasks).
- `/port-sarim`: the power-up shop.
- `/rules` and `/stats`.
- `/admin`: running the event with the admin code. Not in the nav.
- `/feed`: the feed alone, for a pop-out window or a stream overlay.

## Running it locally

```powershell
npm install
npm run dev
```

`.env` points `npm run dev` at the backend's dev profile on `http://localhost:8080`. Start it from the backend repo:

```powershell
.\gradlew.bat bootRun --args=--spring.profiles.active=dev
```

Team codes `red` and `blue`, admin code `admin`. On an empty database it seeds a game six hours in; add `--battleships.dev-seed=setup` for a fresh setup. On Windows, start Vite from PowerShell with a `C:\` path: from Git Bash it loads modules twice and the app breaks in odd ways.

## Checks

```sh
npm test        # Vitest over the pure logic in src/**/__tests__/
npm run build   # vue-tsc (tests included), then the Vite build
```

## Item icons

Task icons are wiki URLs in the backend's `config/challenges.json`. `npm run sync-item-images` mirrors them into `public/images/items/`, so the site doesn't hotlink the wiki.

## Deploying

Every push to `master` deploys: GitHub Actions (`.github/workflows/deploy.yml`) tests, type-checks and builds with `.env.production`, then streams `dist/` to the clan droplet. The droplet keeps each release in `/srv/battleships/releases/` and serves the one `/srv/battleships/site` links to. Caddy (`deploy/battleships.caddy`) serves the site at `tea-osrs.com` and proxies `/api/*` to the backend on the same machine. The backend deploys the same way from its own repo, on every push to its `master` (its `deploy/README.md`).

The CI key can only run `battleships-release` on the droplet (`deploy/battleships-release.sh`):

```sh
ssh -i ~/.ssh/battleships-deploy battleships-deploy@161.35.173.209 status     # live and kept releases
ssh -i ~/.ssh/battleships-deploy battleships-deploy@161.35.173.209 rollback   # back to the previous; again to undo
```

### First time

The setup script logs in as root with `~/.ssh/tea_hub_deploy`, the key tea-hub deploys with (`BATTLESHIPS_KEY` picks another). Harry (`hballington12`) adds root keys.

1. Make the CI key: `ssh-keygen -t ed25519 -N '' -C battleships-deploy -f ~/.ssh/battleships-deploy`.
2. In the GitHub repo's Actions secrets, set `DEPLOY_SSH_KEY` to the private key and `DEPLOY_KNOWN_HOSTS` to `ssh-keyscan 161.35.173.209`.
3. `bash deploy/setup-droplet.sh`: the deploy user and the release command. Caddy is left alone while no release exists.
4. Run the Deploy workflow (push to `master`, or run it by hand from the Actions tab).
5. `bash deploy/setup-droplet.sh` again: now it swaps Tweetea's Caddy block for `battleships.caddy` and reloads Caddy. `tea-osrs.com` serves this site from then on. Tweetea's files stay in `/srv/tweetea`.
