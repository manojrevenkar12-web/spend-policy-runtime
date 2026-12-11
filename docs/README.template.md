# spend-policy-runtime

**A written expense policy in, card rules out that were tested before they decide a single payment, and an authoriser that
enforces them in real time without overspending a budget or losing an event.**

Finance teams write their spend policy in sentences: "Client entertainment is for Sales, managers and executives only, up to
€162 per bill." Card products enforce numbers someone typed into a settings page. The gap between the two is where money leaks,
and where an AI agent that "acts within policy" can only be as good as the rules it is given. This repository closes that gap in
Payhawk's stack: Node.js and TypeScript, PostgreSQL, Kafka, React, React Native, Docker and Kubernetes on Google Cloud.

1. **Compile the policy.** A model drafts typed rules from each clause. A schema rejects anything malformed. The finance team's
   own examples run against the whole drafted policy; failing clauses go back to the model with the failing examples, then to a
   person. A second, independent draft is compared with the first on thousands of probe payments at every edge either draft drew;
   a person labels only the payments where the two disagree.
2. **Show the blast radius.** Last month's payments are replayed under the new rules, clause by clause, before anyone activates it.
3. **Authorise in real time.** One HTTP call per card authorisation: idempotent by authorisation id, rules evaluated in memory,
   the team budget reserved with one conditional `UPDATE`, and the decision plus its Kafka event written in one transaction
   (transactional outbox). Clearing and reversals come back over Kafka and settle the reservation exactly once.
4. **Explain every decline** in the policy's own words: in the finance console and in the employee's app, before they pay.

Everything below is generated from `results/*.json` by `npm run study -- readme`. Numbers are from the **{{which}} companies**
(seeds {{seeds}}: {{n}} simulated companies, {{payments}} card payments, {{clauses}} policy clauses). The claims were written and
locked before the held-out companies were run, once.

## Results

![Out-of-policy spend](docs/charts/leak.svg)

| Design | Decided as the policy says | Out-of-policy spend approved per company-month | Wrongly declined | Budget declines | Approved beyond a budget | Events lost / applied twice | p99 decision | LLM € per company-month | Person touches per policy |
|---|---|---|---|---|---|---|---|---|---|
{{rows}}

- **Hand-set limits leak {{static_leak}} per company per month.** One cap per category cannot say "Sales only", "executives exempt",
  "with an approved request", "weekdays only" or a UK allowance written in pounds. The runtime lets through {{runtime_leak}}, {{leak_share}} of that.
- **An LLM deciding every payment is the wrong shape for the problem.** It misses the 1.5-second authorisation window on
  {{llm_timeouts}} of payments (the processor then stands in and approves), and wrongly declines {{llm_fd}}. It decides as the policy
  says {{llm_acc}} of the time, against {{runtime_acc}} for compiled, checked rules. The model's value is in drafting, once per policy.
- **Leaked spend eats budgets.** Static limits decline {{budget_static}} payments for an empty budget; the runtime {{budget_runtime}}.
- **Paired, payment by payment** (95% bootstrap intervals): runtime vs static limits {{p_static}}; vs an LLM deciding each payment
  {{p_llm}}; vs the same drafts activated unchecked {{p_unchecked}}.

### What each gate caught

![Gates](docs/charts/gates.svg)

Across {{n}} policies the model drafted {{drafted}} mistakes. The finance team's {{tests_written}} examples and the model's repair
left {{after_tests}}. The cross-check left {{after_cross}} ({{residual_kinds}}), at {{labels}} payments labelled by a person in total,
about {{labels_per}} per policy, out of {{probes}} probes. A mistake both drafts make the same way is invisible to the cross-check;
that is what is left. Activated unchecked, the drafts let through {{unchecked_leak}} per company-month and wrongly declined
{{unchecked_fd}} of payments.

### Plumbing: same rules, different failure modes

- **Budget reservation.** Checking the balance in the application and then writing it approved {{overrun}} beyond budgets during
  team bursts (a team dinner paid by six cards in one second). The conditional `UPDATE` approved nothing beyond a budget. The
  integration test shows the same race on real PostgreSQL: two transactions both read €0 reserved, both approve €60 against €100,
  and the books show €60.
- **Events.** Publishing straight after the commit lost {{lost}} decision events and delivered {{doubled}} twice under injected
  crashes. With the outbox, a crash leaves the row for the next relay run and a re-send carries the same event id, so consumers
  apply it once.
- **Latency, measured** (`results/bench.json`): the decision in memory p99 {{mem_p99}} ms; with PostgreSQL (PGlite, in process)
  p50 {{pg_p50}} ms, p99 {{pg_p99}} ms.
- **Blast radius.** Activating the runtime policy changes {{blast_payments}} of last month's decisions, {{blast_eur}} of spend:
  the number an approver sees per clause before switching it on.

![Accuracy](docs/charts/accuracy.svg)

## Claims

Locked by hash in `results/LOCK.json` before the held-out run. Held-out: **{{claims_held}}**. A failed claim stays failed; see
[HELDOUT_LOG.md](HELDOUT_LOG.md).

| Claim | Statement | Dev | Held-out |
|---|---|---|---|
{{claim_rows}}

## The console and the employee app

The finance console shows each written clause next to the rules it became, which gate caught a drafting mistake, and how much of
last month would change. The employee app (React Native) answers "can I spend this?" with the same rules the authoriser runs, and
explains a decline by quoting the clause.

![Policy review](docs/screens/policy-review.png)
![Results](docs/screens/results.png)

<p><img src="docs/screens/employee-check.png" width="300" alt="Employee app: a payment that would be declined, with the clause quoted"> <img src="docs/screens/employee-payments.png" width="300" alt="Employee app: recent payments with declines explained"></p>

## How it works

```
written policy ──► model drafts rules ──► schema ──► finance tests ──► repair (model) ──► person
                                                        │
                    second independent draft ──► probes on every edge ──► disagreements ──► person labels ──► fix
                                                        │
                         replay last month (blast radius) ──► approver activates version
                                                        │
card authorisation ──► POST /authorisations ──► idempotency ──► rules (in memory) ──► conditional UPDATE on budget
                                                        │                                   │
                                         decision + outbox row, one transaction ──► relay ──► Kafka card.authorisation.decided
                                                                                                        │
Kafka card.clearing ──► consumer (dedupe by event id) ──► settle reservation ◄──────────────────────────┘
```

| Path | What |
|---|---|
| `src/policy` | rule language (zod), evaluator, compiler: drafts, finance tests, repair, cross-check probes |
| `src/runtime` | authoriser, PostgreSQL store (`pg` and PGlite), memory store, outbox relay, Kafka publisher and clearing consumer, HTTP server, service entry |
| `db/migrations` | budgets, policies, authorisations, outbox, processed events |
| `src/sim` | simulated companies: written policies with their true meaning, employees, budgets, a month of payments with team bursts |
| `src/study` | designs, paired bootstrap, claims, lock, measured latency |
| `app/`, `features/`, `shared/` | Next.js finance console |
| `mobile/` | React Native employee app (Expo); previewed at `/employee` through react-native-web |
| `deploy/helm` | Helm chart for GKE: authoriser deployment, HPA, PodDisruptionBudget, Cloud SQL proxy sidecar |

## What is real and what is simulated

- **Real:** the rule language, evaluator, compiler gates, probe generation, authoriser, SQL, outbox relay, Kafka producer and
  consumer, HTTP API, the statistics, the console and the app. PostgreSQL behaviour is tested on PGlite locally and on PostgreSQL 16
  in CI; Kafka on a real broker in CI.
- **Simulated:** the companies, their payments and policies, the model's drafting mistakes (configured rates of five kinds, in
  `configs/models.json`), the LLM-per-payment baseline's latency and errors, crash points, and the database latency used in the
  study's p99 column. The measured latency is in `results/bench.json`.
- **Not covered:** card scheme messages (ISO 8583) and the issuing processor's own stand-in rules, FX beyond a fixed GBP rate and
  clearing drift, multi-currency budgets, and policies whose clauses depend on each other. The probe cross-check cannot see a
  mistake that both drafts share.

## Run it

```bash
npm ci
npm test                        # unit, store (PGlite), console and app tests
npm run study -- run dev        # the study on the development companies (a few seconds)
npm run study -- claims dev
npm run study -- reproduce dev  # rerun and compare byte for byte
npm run study -- readme         # regenerate this file and the charts
npm run study -- export && npm run build && npm start   # console at :3000, employee app at :3000/employee
DATABASE_URL=postgres://… KAFKA_BROKERS=localhost:9092 npm run serve   # the authoriser service
```

Integration tests run when `DATABASE_URL` (and `KAFKA_BROKERS`) are set; CI starts both as service containers.
The held-out companies run once: `npm run study -- lock`, then `npm run study -- run heldout`.
