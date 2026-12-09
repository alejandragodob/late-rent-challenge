# CLAUDE.md

Take-home product challenge for Rumli: a rent follow-up queue. Read `DECISIONS.md` before changing behaviour; it holds the reasoning the reviewers will ask about.

## Commands
- `npm test`: Vitest, domain logic + checks on the real data. Must stay green.
- `npm run dev`: the app on http://localhost:3000 (`npm run build && npm start` for production).
- `npx tsc --noEmit`: typecheck.

## Layout
- `src/domain/`: all business logic as plain functions, no framework or DB. Put new logic here, with tests.
- `src/db/`: Drizzle schema (libsql/SQLite). Stores human decisions only, never derived state.
- `src/server/state.ts`: loads data + decisions, builds the lists. `presence.ts`: live presence and draft locks, in memory.
- `src/app/`: pages (`/`, `/rent`, `/rent/late`, `/rent/late/[tenantId]`), server actions, UI in `_ui/`.
- `data/`: the JSON received with the challenge. Never edit it.

## Rules
- Never match a payment from the amount alone. Unsure → unmatched + suggestions.
- Balances and the queue are recomputed per request; don't cache or store them.
- Any decision change goes in `DECISIONS.md` in the same commit.
