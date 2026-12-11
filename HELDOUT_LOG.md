# Held-out log

The held-out companies (seeds 73–77) run once, after `results/LOCK.json` fixes the claims and the development results.

## Changes made at the development stage, before the lock

- The first payment simulation declined about 19% of payments under the true policy, which no real company tolerates. Typical
  amounts were lowered so about 7% are out of policy.
- The LLM-per-payment baseline first had a 300 ms window and timed out on almost every payment, which says nothing useful. The
  window was set to 1.5 s, closer to issuing platforms' authorisation webhooks.
- A replay-and-review gate was planned as the second check. Replay compares against the policy in force, and a mistake that
  matches the old hand-set limits changes nothing, so it cannot be caught that way. It was replaced by the two-draft cross-check;
  replay stays as the blast-radius report.
- With three companies per split there were too few drafting mistakes to say anything; both splits now have five.

## Held-out run (11 December 2026; lock: claims 1c509949b94624c3, dev 97bb299a3c06f317)

**10 of 11 claims held.**

### Failed: `atomic_reservation_never_overspends`

The claim had two parts:

- **Held:** the conditional `UPDATE` approved nothing beyond a budget (€0), as on the development companies.
- **Failed:** checking the budget in the application was predicted to approve at least €1,000 beyond budgets. On the held-out
  companies it approved €224.76.

How much a race costs depends on whether team bursts land when a budget is nearly used up. On the development companies they did
more often (€3,730); on these five, budgets were mostly either comfortably open or already exhausted by the time a burst came.
The race is real, as the PostgreSQL integration test shows deterministically. I overestimated how much it would cost per month
from one split of five companies. A bound tied to the number of bursts landing near an empty budget would have been the right claim.

### Held, with the held-out numbers

- Hand-set limits let through €18,444 of out-of-policy spend per company per month; the runtime let through €0.
- An LLM deciding each payment missed the 1.5 s window on 18.1% of payments and wrongly declined 5.5%.
- Drafting produced 16 mistakes across 5 policies; finance tests and repair left 7; the cross-check left 1 (an amount misread on a
  receipt threshold, which changes no approve/decline decision), at 120 labelled payments in total.
- The runtime wrongly declined no payment. Payment by payment it beat static limits by 5.4 points [5.1, 5.8], the LLM per payment
  by 7.5 [7.1, 8.0] and the unchecked drafts by 4.5 [4.2, 4.8].
- Without the outbox, 65 decision events were lost and 145 applied twice; with it, none.
- Leaked spend used up budgets: static limits declined 671 payments for an empty budget, the runtime 239.
