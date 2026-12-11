import { describe, expect, it } from "vitest";
import worldCfg from "../configs/world.json";
import { Authoriser } from "../src/runtime/authoriser";
import { handleClearing } from "../src/runtime/clearing";
import { MemoryStore } from "../src/runtime/memoryStore";
import { relayOnce } from "../src/runtime/outbox";
import { server } from "../src/runtime/server";
import { type AuthRequest } from "../src/runtime/types";
import { buildWorld } from "../src/sim/world";

const req = (authId: string, amountCents: number): AuthRequest => ({ authId, team: "t", month: "2026-12", amountCents, category: "meals", country: "DE", role: "employee", weekday: 1, preApproved: false });
const ok = (id: string) => [req(id, 4000), { authId: id, outcome: "approve" as const, reasons: [], receipt: false, policyVersion: "v" }] as [AuthRequest, never];

describe("budget reservation under a burst", () => {
  it("atomic: five €40 payments against €100 approve two", async () => {
    const s = new MemoryStore(); s.setBudget("t", "2026-12", 10000);
    const ds = await s.recordConcurrent(["a", "b", "c", "d", "e"].map(ok), "atomic");
    expect(ds.filter((d) => d.outcome === "approve")).toHaveLength(2);
    expect(s.approvedOverBudgetCents).toBe(0);
  });
  it("check-then-act: every one reads €100 free and all five are approved", async () => {
    const s = new MemoryStore(); s.setBudget("t", "2026-12", 10000);
    const ds = await s.recordConcurrent(["a", "b", "c", "d", "e"].map(ok), "check_then_act");
    expect(ds.filter((d) => d.outcome === "approve")).toHaveLength(5);
    expect(s.approvedOverBudgetCents).toBe(10000);
  });
});

describe("authoriser and events", () => {
  it("is idempotent per authorisation id", async () => {
    const s = new MemoryStore(); s.setBudget("t", "2026-12", 100000);
    const a = new Authoriser(s, () => ({ version: "v", rules: [] }));
    await a.decide(req("x", 1000));
    expect((await a.decide(req("x", 1000))).replayed).toBe(true);
    expect((await s.budget("t", "2026-12")).reservedCents).toBe(1000);
    expect(s.outbox).toHaveLength(1);
  });
  it("a clearing message is applied once however often it is delivered, and junk is refused", async () => {
    const s = new MemoryStore(); s.setBudget("t", "2026-12", 100000);
    await new Authoriser(s, () => ({ version: "v", rules: [] })).decide(req("y", 1000));
    const msg = JSON.stringify({ eventId: "e1", authId: "y", kind: "clear", cents: 1200 });
    expect(await handleClearing(s, msg)).toBe("applied");
    expect(await handleClearing(s, msg)).toBe("duplicate");
    expect(await handleClearing(s, "{not json")).toBe("invalid");
    expect(await handleClearing(s, JSON.stringify({ eventId: "e2", authId: "nope", kind: "reverse" }))).toBe("unknown_auth");
    expect((await s.budget("t", "2026-12")).reservedCents).toBe(1200);
  });
  it("the relay marks rows only after the publisher accepted them", async () => {
    const s = new MemoryStore(); s.setBudget("t", "2026-12", 100000);
    await new Authoriser(s, () => ({ version: "v", rules: [] })).decide(req("z", 1000));
    await expect(relayOnce(s, { send: async () => { throw new Error("down"); } })).rejects.toThrow();
    expect(await s.unpublished(10)).toHaveLength(1);
    expect(await relayOnce(s, { send: async () => {} })).toBe(1);
    expect(await s.unpublished(10)).toHaveLength(0);
  });
});

describe("HTTP", () => {
  it("validates the body and answers with the decision", async () => {
    const s = new MemoryStore(); s.setBudget("t", "2026-12", 100000);
    const srv = server(new Authoriser(s, () => ({ version: "v", rules: [{ id: "b", clause: "C6", kind: "block_category", categories: ["gambling"], scope: {} }] })));
    await new Promise<void>((r) => srv.listen(0, r));
    const port = (srv.address() as { port: number }).port;
    const post = (body: unknown) => fetch(`http://127.0.0.1:${port}/authorisations`, { method: "POST", body: JSON.stringify(body) });
    const bad = await post({ authId: "q" });
    expect(bad.status).toBe(400);
    const res = await post({ ...req("q1", 2000), category: "gambling" });
    expect(res.status).toBe(200);
    expect((await res.json()).reasons[0].clause).toBe("C6");
    srv.close();
  });
});

describe("simulated company", () => {
  it("is the same for the same seed and different for another", () => {
    const a = buildWorld(worldCfg as never, 11), b = buildWorld(worldCfg as never, 11), c = buildWorld(worldCfg as never, 12);
    expect(a.auths.map((x) => x.amountCents)).toEqual(b.auths.map((x) => x.amountCents));
    expect(a.auths.length).not.toBe(c.auths.length);
  });
  it("has bursts: several payments on one budget within the burst window", () => {
    const w = buildWorld(worldCfg as never, 11);
    const bursts = new Map<string, number[]>();
    for (const a of w.auths) if (a.burst) bursts.set(a.burst, [...(bursts.get(a.burst) ?? []), a.at]);
    expect(bursts.size).toBe(worldCfg.teams * worldCfg.bursts_per_team);
    for (const ats of bursts.values()) expect(Math.max(...ats) - Math.min(...ats)).toBeLessThanOrEqual(worldCfg.burst_window_ms);
  });
});
