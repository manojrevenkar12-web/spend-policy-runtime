# SKILLS.md

## Add a rule kind
1. Add it to the discriminated union in `src/policy/dsl.ts` and to `evaluate` in `src/policy/evaluate.ts`.
2. Teach `financeTests` and `probes` (`src/policy/compiler.ts`) its edges, and `ruleText` (`shared/format.ts`) its words.
3. Add a test that the true rules pass and a drafted mistake of that kind is caught.

## Add a clause to the simulated policy
Add it in `src/sim/policyText.ts` with its text variants, its true rules and its traps; add the category to `src/sim/world.ts`
if new. Rerun dev, regenerate the README, and say in the commit which numbers moved.

## Change the schema
New file `db/migrations/00N_*.sql`; keep `PgStore` and `MemoryStore` behaviour the same; run the PGlite tests and the integration
tests against PostgreSQL.

## Run the held-out companies (once)
Claims final and dev committed, then `npm run study -- lock`, commit the lock, `npm run study -- run heldout`, `claims heldout`,
`readme`, `export`. Write every failed claim into `HELDOUT_LOG.md`.

## Refresh screenshots
`npm run study -- export && npx next build && npx next start -p 3200`, then
`CHROME=/usr/bin/google-chrome python scripts/screenshots.py http://localhost:3200`.

## Run the employee app on a phone
`cd mobile && npm install && npx expo start`. Set `EXPO_PUBLIC_API_URL` to the service, or it uses the study's demo data.
