/**
 * Against real PostgreSQL and Kafka. CI starts both as service containers and sets DATABASE_URL and KAFKA_BROKERS;
 * without them these tests are skipped (the PGlite tests cover the SQL locally).
 */
import { Kafka, logLevel } from "kafkajs";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Authoriser } from "../src/runtime/authoriser";
import { CLEARING_TOPIC, runClearingConsumer, type Outcome } from "../src/runtime/clearing";
import { fromPool } from "../src/runtime/db";
import { KafkaPublisher, relayOnce } from "../src/runtime/outbox";
import { migrate, PgStore } from "../src/runtime/pgStore";

const DB = process.env.DATABASE_URL, BROKERS = process.env.KAFKA_BROKERS;

describe.skipIf(!DB)("PostgreSQL: two payments in the same instant", () => {
  let pool: pg.Pool;
  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: DB, max: 30 });
    await migrate(fromPool(pool));
  });
  afterAll(() => pool.end());

  it("read-then-write loses an update; the conditional UPDATE does not", async () => {
    await pool.query(`INSERT INTO budgets (team_id, month, limit_cents) VALUES ('race', '2026-12', 10000) ON CONFLICT (team_id, month) DO UPDATE SET reserved_cents = 0, limit_cents = 10000`);
    const [a, b] = [await pool.connect(), await pool.connect()];
    try {
      // check-then-act, interleaved: both read 0 reserved, both decide 6,000 fits, both write.
      await a.query("BEGIN"); await b.query("BEGIN");
      const ra = await a.query(`SELECT reserved_cents FROM budgets WHERE team_id = 'race'`);
      const rb = await b.query(`SELECT reserved_cents FROM budgets WHERE team_id = 'race'`);
      expect(Number(ra.rows[0].reserved_cents) + 6000 <= 10000 && Number(rb.rows[0].reserved_cents) + 6000 <= 10000).toBe(true);
      await a.query(`UPDATE budgets SET reserved_cents = $1 WHERE team_id = 'race'`, [Number(ra.rows[0].reserved_cents) + 6000]);
      await a.query("COMMIT");
      await b.query(`UPDATE budgets SET reserved_cents = $1 WHERE team_id = 'race'`, [Number(rb.rows[0].reserved_cents) + 6000]);
      await b.query("COMMIT");
      // 12,000 approved against a 10,000 budget, and the books show only 6,000.
      expect(Number((await pool.query(`SELECT reserved_cents FROM budgets WHERE team_id = 'race'`)).rows[0].reserved_cents)).toBe(6000);

      // The conditional UPDATE, same interleaving: the second waits for the first, re-checks, and is refused.
      await pool.query(`UPDATE budgets SET reserved_cents = 0 WHERE team_id = 'race'`);
      const sql = `UPDATE budgets SET reserved_cents = reserved_cents + 6000 WHERE team_id = 'race' AND reserved_cents + 6000 <= limit_cents RETURNING reserved_cents`;
      await a.query("BEGIN"); await b.query("BEGIN");
      const ua = await a.query(sql);
      const ubPromise = b.query(sql); // blocks on a's row lock
      await a.query("COMMIT");
      const ub = await ubPromise;
      await b.query("COMMIT");
      expect(ua.rows.length).toBe(1);
      expect(ub.rows.length).toBe(0);
    } finally { a.release(); b.release(); }
  });

  it("40 simultaneous authorisations never reserve more than the budget", async () => {
    const store = new PgStore(fromPool(pool));
    await store.setBudget("burst", "2026-12", 10000);
    await pool.query(`UPDATE budgets SET reserved_cents = 0 WHERE team_id = 'burst'`);
    const auth = new Authoriser(store, () => ({ version: "v1", rules: [] }));
    const ds = await Promise.all(Array.from({ length: 40 }, (_, i) => auth.decide({ authId: `burst-${Date.now()}-${i}`, team: "burst", month: "2026-12",
      amountCents: 1500, category: "meals", country: "DE", role: "employee", weekday: 1, preApproved: false })));
    expect(ds.filter((d) => d.outcome === "approve").length).toBe(6);
    expect((await store.budget("burst", "2026-12")).reservedCents).toBe(9000);
  });
});

describe.skipIf(!DB || !BROKERS)("Kafka: decisions out, clearing in", () => {
  let pool: pg.Pool;
  const kafka = new Kafka({ clientId: "spend-policy-runtime-test", brokers: (BROKERS ?? "").split(","), logLevel: logLevel.NOTHING });
  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: DB });
    await migrate(fromPool(pool));
    const admin = kafka.admin();
    await admin.connect();
    await admin.createTopics({ topics: [{ topic: "card.authorisation.decided" }, { topic: CLEARING_TOPIC }], waitForLeaders: true });
    await admin.disconnect();
  });
  afterAll(() => pool.end());

  it("the relay publishes each decision with its event id; a redelivered clearing settles once", async () => {
    const store = new PgStore(fromPool(pool));
    const month = "2026-11", team = `kafka-${Date.now()}`;
    await store.setBudget(team, month, 50000);
    const auth = new Authoriser(store, () => ({ version: "v1", rules: [] }));
    const authId = `${team}-a1`;
    await auth.decide({ authId, team, month, amountCents: 4000, category: "meals", country: "DE", role: "employee", weekday: 1, preApproved: false });

    const pub = new KafkaPublisher(kafka);
    await pub.connect();
    while ((await relayOnce(store, pub)) > 0);
    await pub.disconnect();

    const seen: string[] = [];
    const reader = kafka.consumer({ groupId: `reader-${team}` });
    await reader.connect();
    await reader.subscribe({ topic: "card.authorisation.decided", fromBeginning: true });
    await reader.run({ eachMessage: async ({ message }) => { seen.push(message.headers?.["event-id"]?.toString() ?? ""); } });

    const results: Outcome[] = [];
    const consumer = await runClearingConsumer(kafka, store, `settle-${team}`, (o) => results.push(o));
    const producer = kafka.producer();
    await producer.connect();
    const ev = JSON.stringify({ eventId: `${authId}-clear`, authId, kind: "clear", cents: 4600 });
    await producer.send({ topic: CLEARING_TOPIC, messages: [{ key: team, value: ev }, { key: team, value: ev }] });
    await producer.disconnect();

    const until = Date.now() + 30000;
    while ((results.filter((r) => r !== "invalid" && r !== "unknown_auth").length < 2 || !seen.includes(`auth-${authId}`)) && Date.now() < until)
      await new Promise((r) => setTimeout(r, 200));
    await consumer.disconnect(); await reader.disconnect();

    expect(seen).toContain(`auth-${authId}`);
    expect(results.filter((r) => r === "applied").length).toBe(1);
    expect(results).toContain("duplicate");
    expect((await store.budget(team, month)).reservedCents).toBe(4600);
  }, 60000);
});
