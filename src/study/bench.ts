/** Measured, not modelled: decision latency of the authoriser on the memory store and on PostgreSQL (PGlite). */
import { PGlite } from "@electric-sql/pglite";
import { performance } from "node:perf_hooks";
import { Authoriser } from "../runtime/authoriser";
import { fromPGlite } from "../runtime/db";
import { MemoryStore } from "../runtime/memoryStore";
import { migrate, PgStore } from "../runtime/pgStore";
import { type Store } from "../runtime/types";
import { writtenPolicy } from "../sim/policyText";

const q = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.floor(p * (xs.length - 1))]!;

async function time(store: Store & { setBudget(t: string, m: string, c: number): unknown }, n: number) {
  await store.setBudget("bench", "2026-12", 1e12);
  const rules = writtenPolicy(11, 1.17).flatMap((c) => c.truth);
  const auth = new Authoriser(store, () => ({ version: "bench", rules }));
  const ms: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = performance.now();
    await auth.decide({ authId: `b${i}`, team: "bench", month: "2026-12", amountCents: 2000 + (i % 50) * 100, category: "meals", country: "DE", role: "sales", weekday: 2, preApproved: false });
    ms.push(performance.now() - t);
  }
  return { n, p50_ms: Math.round(q(ms, 0.5) * 1000) / 1000, p99_ms: Math.round(q(ms, 0.99) * 1000) / 1000 };
}

export async function bench() {
  const db = fromPGlite(new PGlite());
  await migrate(db);
  return { memory: await time(new MemoryStore(), 5000), postgres_pglite: await time(new PgStore(db), 1000) };
}
