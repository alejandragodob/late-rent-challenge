# CLAUDE.md

Take-home product challenge for Rumli: a rent follow-up queue. Read `DECISIONS.md` before changing behaviour; it holds the reasoning the reviewers will ask about.

## Commands
- `npm test`: Vitest, domain logic + checks on the real data. Must stay green.
- `npm run build && npm start`: the app on http://localhost:3000.
- `npx tsc --noEmit`: typecheck.

## Layout
- `src/domain/`: all business logic as plain functions, no framework or DB. Put new logic here, with tests.
- `src/db/`: Drizzle schema (libsql/SQLite). Stores human decisions only, never derived state.
- `src/server/state.ts`: loads data + decisions, builds the queue.
- `src/app/`: one page + server actions.
- `data/`: the JSON received with the challenge. Never edit it.

## Rules
- Never match a payment from the amount alone. Unsure → unmatched + suggestions.
- Balances and the queue are recomputed per request; don't cache or store them.
- Any decision change goes in `DECISIONS.md` in the same commit.
