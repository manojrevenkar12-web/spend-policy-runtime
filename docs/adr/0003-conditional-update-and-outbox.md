# 3. Reserve budgets with a conditional UPDATE; publish through a transactional outbox

**Status:** accepted

**Context.** A team dinner paid by six cards lands within a second. Reading the remaining budget and writing it back from the
application lets every one of them through. Publishing a Kafka event after the commit loses it if the process dies in between,
and duplicates it if the process dies after the send but before the acknowledgement.

**Decision.** `UPDATE budgets SET reserved = reserved + $1 WHERE … AND reserved + $1 <= limit RETURNING …` decides the budget in
the database. The decision and its event row are written in the same transaction; a relay publishes rows and marks them, and every
consumer records processed event ids.

**Consequences.** At-least-once delivery with an exactly-once effect, and no overspend under concurrency. The integration test
reproduces the lost update on PostgreSQL 16 and shows the conditional update refusing it.
