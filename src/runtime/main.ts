/**
 * The service: HTTP authorisations, the outbox relay and the clearing consumer in one process.
 *   DATABASE_URL    PostgreSQL (Cloud SQL in GKE)       KAFKA_BROKERS   comma-separated brokers
 *   PORT            HTTP port (8080)                    RELAY_MS        outbox poll interval (200)
 */
import { Kafka } from "kafkajs";
import pg from "pg";
import { Policy } from "../policy/dsl";
import { Authoriser, type ActivePolicy } from "./authoriser";
import { runClearingConsumer } from "./clearing";
import { fromPool } from "./db";
import { KafkaPublisher, relayOnce } from "./outbox";
import { migrate, PgStore } from "./pgStore";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: Number(process.env.PG_POOL ?? 20) });
const db = fromPool(pool);
await migrate(db);
const store = new PgStore(db);

let active: ActivePolicy = { version: "none", rules: [] };
async function loadPolicy() {
  const r = await pool.query(`SELECT version, rules FROM policies ORDER BY activated_at DESC LIMIT 1`);
  if (r.rows[0]) active = Policy.parse({ version: r.rows[0].version, rules: r.rows[0].rules });
}
await loadPolicy();
setInterval(() => void loadPolicy().catch((e) => console.error("policy reload failed", e)), 10_000);

// Authorisations do not wait for Kafka: decisions land in the outbox and the relay catches up when the broker is back.
const { server } = await import("./server");
server(new Authoriser(store, () => active)).listen(Number(process.env.PORT ?? 8080), () => console.log("authoriser listening"));

const kafka = new Kafka({ clientId: "spend-policy-runtime", brokers: (process.env.KAFKA_BROKERS ?? "localhost:9092").split(",") });
const publisher = new KafkaPublisher(kafka);
async function startStreaming() {
  try {
    await publisher.connect();
    await runClearingConsumer(kafka, store);
  } catch (e) {
    console.error("kafka unavailable, retrying in 5 s", (e as Error).message);
    setTimeout(() => void startStreaming(), 5000);
    return;
  }
  const relay = async () => { try { while ((await relayOnce(store, publisher)) > 0); } catch (e) { console.error("relay", e); } setTimeout(relay, Number(process.env.RELAY_MS ?? 200)); };
  void relay();
}
void startStreaming();
