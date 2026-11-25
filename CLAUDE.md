# Tea Battleships Bingo: frontend

Vue 3 + TypeScript + Vite site for the Tea clan Battleships bingo. Two teams share a 10x10 tile grid, and each completed tile fires one shot at the enemy's hidden fleet.

## tea-skills

The clan's shared knowledge lives in the `tea-skills` plugin (`hballington12/tea-skills`, enabled in `.claude/settings.json`). Load the relevant skill before working on the matching area:

- `tea-skills:events`: read `references/battleships.md` before changing anything that touches the backend contract, secrecy rules or event flow. It records how v1 ran and what went wrong.
- `tea-skills:tile-design`: tile pools, difficulty and Dink detectability.
- `tea-skills:challenge-engine`: only if the backend moves onto the Tweetea core.
- `tea-skills:osrs-source`: item images, wiki data, Dink payload naming.

When this frontend changes in a way the skill should know about, update the Frontend section of `skills/events/references/battleships.md` in tea-skills (PR to Harry's repo).

## Backend

- Repo `hballington12/discord-bot`, branch `battleships`, cloned at `../discord-bot`. Rust (axum, sqlx/SQLite, poise).
- REST `get*` endpoints plus SSE `/getActionStream` and `/getGameStream`; `POST /fire`. Types in `src/api/types.ts` are hand-mirrored from `src/api/*.rs` on that branch.
- `VITE_API_BASE_URL` picks the backend. `npm run mock` serves a local fake backend on :3999 for playing with the board.

## Standing rules

- No fake or mock data in the real UI. If the backend doesn't expose something, omit the feature and flag it.
- Ship status shows only Afloat or Sunk, never hits on a live ship. Hit counts plus public shot coordinates reveal the remaining cells.
- New attack animations own their lead-up, then hand off to `AttackImpact.vue` for the reveal.

## Checks

- `npm test` runs Vitest over the pure logic in `src/**/__tests__/`. Add or update tests there for logic changes.
- `npm run build` runs `vue-tsc` (tests included) and the Vite build. Run both before reporting a change done.
