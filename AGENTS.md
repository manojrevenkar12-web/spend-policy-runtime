# AGENTS.md

spend-policy-runtime compiles a written expense policy into card rules, checks them, and enforces them at card authorisation.
TypeScript throughout: Node.js service, PostgreSQL, Kafka, a Next.js finance console and a React Native employee app.

## Fast feedback

```bash
npm test                          # ~30 s: unit, PGlite store, console, app
npx tsc --noEmit
npm run study -- run dev && npm run study -- claims dev
DATABASE_URL=postgres://… KAFKA_BROKERS=… npx vitest run tests/integration.test.ts
```

## Invariants

1. **A model drafts, code decides.** Model output only enters through `parseRules` (zod). The authoriser evaluates rules; no
   model call sits on the authorisation path.
2. **No rule goes live unchecked.** Activation needs passing finance tests, a cross-check, a blast-radius replay and an approver.
3. **Money is integer cents.** No floats in stored amounts, limits or reservations.
4. **One transaction per decision**: idempotency row, budget reservation and outbox event commit together or not at all.
5. **Budgets are reserved with one conditional `UPDATE`.** Never read a balance and write it back from the application.
6. **Consumers are idempotent by event id** (`processed_events`). Redelivery must change nothing.
7. **Designs share the luck.** Every simulated draw goes through `u(...keys)` in `src/sim/keyed.ts`, never `Math.random`.
8. **Settings live in `configs/`; README numbers and charts are generated** (`npm run study -- readme`); never edit them by hand.
9. **Held-out runs once,** behind `results/LOCK.json`. A failed claim is written up in `HELDOUT_LOG.md`, not edited away.
10. **Front end:** tokens only (`shared/tokens.ts`, `mobile/shared/theme.ts`); feature folders; loading, error and empty states
    for every data view; motion only where something changed, and reduced motion respected.

## Conventions

- Results JSON excludes wall-clock timings (they go to `results/bench.json`) so `reproduce` compares byte for byte.
- A new SQL change is a new numbered file in `db/migrations`; migrations are idempotent.
