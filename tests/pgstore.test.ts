import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { Authoriser } from "../src/runtime/authoriser";
import { fromPGlite } from "../src/runtime/db";
import { relayOnce, type Publisher } from "../src/runtime/outbox";
import { migrate, PgStore } from "../src/runtime/pgStore";
import { type AuthRequest } from "../src/runtime/types";
import { type Rule } from "../src/policy/dsl";

const rules: Rule[] = [
  { id: "C9.limit", clause: "C9", kind: "txn_limit", category: "ground_transport", maxCents: 9700, scope: {} },
  { id: "C6.block", clause: "C6", kind: "block_category", categories: ["gambling"], scope: {} },
];
const req = (authId: string, amountCents: number, extra: Partial<AuthRequest> = {}): AuthRequest => ({
  authId, team: "team-1", month: "2026-12", amountCents, category: "ground_transport", country: "DE", role: "employee", weekday: 1, preApproved: false, ...extra,
});

describe("PostgreSQL store (PGlite)", () => {
  let store: PgStore, auth: Authoriser;
  beforeEach(async () => {
    const db = fromPGlite(new PGlite());
    await migrate(db);
    store = new PgStore(db);
    await store.setBudget("team-1", "2026-12", 20000);
    auth = new Authoriser(store, () => ({ version: "v1", rules }));
  });

  it("approves within policy and reserves the budget", async () => {
    const d = await auth.decide(req("a1", 5000));
    expect(d.outcome).toBe("approve");
    expect(await store.budget("team-1", "2026-12")).toEqual({ limitCents: 20000, reservedCents: 5000 });
  });

  it("declines over the limit with the clause that says so, and reserves nothing", async () => {
    const d = await auth.decide(req("a2", 12000));
    expect(d.outcome).toBe("decline");
    expect(d.reasons[0]!.clause).toBe("C9");
    expect((await store.budget("team-1", "2026-12")).reservedCents).toBe(0);
  });

  it("declines when the budget is used up, naming the budget", async () => {
    await auth.decide(req("a3", 9000));
    await auth.decide(req("a4", 9000));
    const d = await auth.decide(req("a5", 9000));
    expect(d.outcome).toBe("decline");
    expect(d.reasons[0]!.ruleId).toBe("budget");
  });

  it("a retried authorisation returns the stored decision and reserves once", async () => {
    await auth.decide(req("a6", 4000));
    const again = await auth.decide(req("a6", 4000));
    expect(again.replayed).toBe(true);
    expect((await store.budget("team-1", "2026-12")).reservedCents).toBe(4000);
  });

  it("clearing settles the reservation to the cleared amount, once", async () => {
    await auth.decide(req("a7", 4000));
    expect(await store.settle("budget", { eventId: "c1", authId: "a7", kind: "clear", cents: 4600 })).toBe("applied");
    expect(await store.settle("budget", { eventId: "c1", authId: "a7", kind: "clear", cents: 4600 })).toBe("duplicate");
    expect((await store.budget("team-1", "2026-12")).reservedCents).toBe(4600);
  });

  it("a reversal releases the reservation", async () => {
    await auth.decide(req("a8", 4000));
    await store.settle("budget", { eventId: "r1", authId: "a8", kind: "reverse" });
    expect((await store.budget("team-1", "2026-12")).reservedCents).toBe(0);
  });

  it("every decision has an outbox event; the relay publishes each once and marks it", async () => {
    await auth.decide(req("a9", 1000));
    await auth.decide(req("a10", 1000, { category: "gambling" }));
    const sent: string[] = [];
    const pub: Publisher = { send: async (_t, ms) => { sent.push(...ms.map((m) => m.headers["event-id"]!)); } };
    expect(await relayOnce(store, pub)).toBe(2);
    expect(await relayOnce(store, pub)).toBe(0);
    expect(sent).toEqual(["auth-a9", "auth-a10"]);
  });

  it("if publishing fails, nothing is marked and the next run sends it again", async () => {
    await auth.decide(req("a11", 1000));
    const failing: Publisher = { send: async () => { throw new Error("broker down"); } };
    await expect(relayOnce(store, failing)).rejects.toThrow("broker down");
    expect((await store.unpublished(10)).length).toBe(1);
  });
});
