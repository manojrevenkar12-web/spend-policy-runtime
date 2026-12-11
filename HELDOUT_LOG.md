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

## Held-out run

Not run yet.
