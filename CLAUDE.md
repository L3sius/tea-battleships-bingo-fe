# Tea Battleships Bingo: frontend

Vue 3 + TypeScript + Vite site for **Battleships: Iced Tea**, the Tea clan's winter (Dec–Jan) Battleships event (v2). Two teams hide fleets on a board of any shape. Each task a team completes in game earns one bullet, and the team fires it at any enemy cell. One code per team: captains place ships with it before the start, then everyone fires with it.

## tea-skills

The clan's shared knowledge lives in the `tea-skills` plugin (`hballington12/tea-skills`, enabled in `.claude/settings.json`). Load the relevant skill before working on the matching area:

- `tea-skills:events`: read `references/battleships.md` before changing anything that touches the backend contract, secrecy rules or event flow. It records how v1 ran and what went wrong.
- `tea-skills:tile-design`: tile pools, difficulty and Dink detectability.
- `tea-skills:challenge-engine`: the backend ports Tweetea's Dink core; load it when task matching matters.
- `tea-skills:osrs-source`: item images, wiki data, Dink payload naming.

When this frontend changes in a way the skill should know about, update the Frontend section of `skills/events/references/battleships.md` in tea-skills (PR to Harry's repo).

## Backend

- `../tea-battleships-bingo-be`: Java 25 + Spring Boot + SQLite. Its `docs/api.md` is the contract; `src/api/types.ts` is hand-mirrored from it.
- Public `GET /rules`, `/state` and the SSE `/stream`; `/team/*` with `X-Team-Code`; `/admin/*` with `X-Admin-Code` (the `/admin` page, not in the nav).
- `src/composables/useGameData.ts` loads and streams the public game; `useSession.ts` holds the team and admin codes and the team's own `/team/me`; `useActivity.ts` polls the public `/feed` (filtered server-side by team and task progress) and `useTeamTasks.ts` loads any team's `/teams/{id}/tasks`. `src/utils/gameModel.ts` flattens `/state` into the shot and fleet shapes the components use.
- `VITE_API_BASE_URL` picks the backend. For local play, run the backend's `dev` profile (`.\gradlew.bat bootRun --args=--spring.profiles.active=dev`, codes `red`, `blue`, admin `admin`; on an empty database it seeds a game six hours in, or a fresh setup with `--battleships.dev-seed=setup`) and start Vite (`.env` points at `http://localhost:8080`; `.env.production` at the live API).
- Production: the site at `https://tea-osrs.com` and the API under `https://tea-osrs.com/api`, both on the clan droplet. Pushes to `master` deploy the site (README, "Deploying"); pushes to the backend's `master` deploy the API (its `deploy/README.md`). Players use the clan's fixed Dink URL, `https://api.tea-osrs.com/dink/config` (`VITE_DINK_CONFIG_URL`), which the droplet's Caddyfile routes to the running event.
- Task icons are wiki URLs in the backend's `config/challenges.json`; `npm run sync-item-images` mirrors them into `public/images/items/`.

## Look

Winter theme: cold palette in `src/assets/main.css` (a frost-silver accent `--color-primary` for anything actionable or selected, built from `--color-primary-rgb` so it changes in one place; `--color-gold` only for money (gold, gp); `--color-ice*` for decoration), the board drawn as moonlit ice floes on black water (each cell's floe is its `::before`/`::after`, clipped to `--floe-shape`; states change `--floe-body`/`--floe-tint`; a hit cracks and glows red, a miss sinks the floe and leaves ripples, wrecks sit on dark red floes), `Snowfall.vue` behind the page (CSS dot layers plus a few dozen spinning crystal flakes, both off with reduced motion; static snow drifts along the bottom edge, above the mobile tab bar on narrow screens), a rime frost crust on the top nav's bottom edge. Fonts (`main.css`): Cinzel (`--font-title`) only for the event name in the nav; Josefin Sans for headings (`--font-display`, always uppercased since Cinzel was caps-only), Josefin Sans for the section links and every control label, bold uppercase (`--font-menu`: nav, tabs, buttons, toggles, filter chips) and for numbers and stat labels (`--font-mono`, no longer monospaced; body sets tabular figures), Lexend for body text, JetBrains Mono (`--font-code`) only for codes and URLs people copy. The nav shows the name as icy Cinzel text ("Battleships · Iced Tea", stacked below 1600px, where `topNav.css` also tightens the bar's spacing so the links aren't clipped), not the raster `logo.png`, which now only serves as the apple-touch icon.

## Standing rules

- No fake or mock data in the real UI. If the backend doesn't expose something, omit the feature and flag it.
- Ship status shows only Afloat or Sunk, never hits on a live ship. Hit counts plus public shot coordinates reveal the remaining cells.
- Tasks, bullets and Dink activity are public for every team: counting the other side's bullets is fine. Only live ship positions stay private.
- New attack animations own their lead-up, then hand off to `AttackImpact.vue` for the reveal.

## Checks

- `npm test` runs Vitest over the pure logic in `src/**/__tests__/`. Add or update tests there for logic changes.
- `npm run build` runs `vue-tsc` (tests included) and the Vite build. Run both before reporting a change done.

## Git

- Never co-author git commits or PRs: no `Co-Authored-By` trailers in commit messages and no "Generated with" lines in PR descriptions.
