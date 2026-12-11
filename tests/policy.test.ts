import { describe, expect, it } from "vitest";
import modelCfg from "../configs/models.json";
import { compile, draftPolicy, financeTests, probes, runTests, withErrors } from "../src/policy/compiler";
import { parseRules, type Rule } from "../src/policy/dsl";
import { evaluate, type Payment } from "../src/policy/evaluate";
import { staticLimits, writtenPolicy } from "../src/sim/policyText";

const base: Payment = { amountCents: 3000, category: "meals", country: "DE", role: "employee", weekday: 1, preApproved: false };
const clauses = writtenPolicy(11, 1.17);
const truth = clauses.flatMap((c) => c.truth);
const cfg = { ...modelCfg.compiler, tests: modelCfg.finance_tests };

describe("rule language", () => {
  it("rejects model output that does not fit the schema instead of guessing", () => {
    const { ok, rejected } = parseRules([
      { id: "a", clause: "C9", kind: "txn_limit", category: "ground_transport", maxCents: 9700 },
      { id: "b", clause: "C9", kind: "txn_limit", category: "taxis", maxCents: 9700 },
      { id: "c", clause: "C9", kind: "txn_limit", category: "ground_transport", maxCents: "97 euros" },
    ]);
    expect(ok.map((r) => r.id)).toEqual(["a"]);
    expect(rejected).toHaveLength(2);
  });
});

describe("evaluate", () => {
  it("explains a decline with the clause that caused it", () => {
    const v = evaluate(truth, { ...base, category: "gambling" });
    expect(v.outcome).toBe("decline");
    expect(v.reasons[0]!.clause).toBe("C6");
  });
  it("applies scope: client entertainment for sales, blocked for engineers", () => {
    expect(evaluate(truth, { ...base, category: "client_entertainment", role: "sales", amountCents: 9000 }).outcome).toBe("approve");
    expect(evaluate(truth, { ...base, category: "client_entertainment", role: "engineer", amountCents: 9000 }).outcome).toBe("decline");
  });
  it("converts the UK allowance from pounds", () => {
    const pd = truth.find((r) => r.kind === "per_diem")!;
    if (pd.kind !== "per_diem") throw new Error();
    expect(pd.byCountry.GB).toBeGreaterThan(pd.byCountry.DE! * 0.6);
    const text = clauses[0]!.text, gbp = Number(text.match(/£(\d+)/)![1]);
    expect(pd.byCountry.GB).toBe(Math.round(gbp * 1.17 * 100));
  });
  it("needs an approved request above a threshold, and lets it through once approved", () => {
    const air = truth.find((r) => r.kind === "needs_approval" && r.category === "air")! as Extract<Rule, { kind: "needs_approval" }>;
    const p = { ...base, category: "air" as const, amountCents: air.aboveCents + 100 };
    expect(evaluate(truth, p).outcome).toBe("decline");
    expect(evaluate(truth, { ...p, preApproved: true }).outcome).toBe("approve");
  });
  it("flags receipts without declining", () => {
    const v = evaluate(truth, { ...base, amountCents: 4500, category: "office_supplies" });
    expect(v.outcome).toBe("approve");
    expect(v.receipt).toBe(true);
  });
});

describe("static limits", () => {
  it("cannot express roles, approvals, weekdays or country allowances", () => {
    const s = staticLimits(clauses);
    expect(s.every((r) => Object.keys(r.scope ?? {}).length === 0)).toBe(true);
    expect(s.some((r) => r.kind === "needs_approval" || r.kind === "weekdays_only" || r.kind === "per_diem")).toBe(false);
  });
});

describe("compiler", () => {
  it("the true rules pass every finance test", () => {
    expect(runTests(truth, financeTests(clauses, cfg.tests, 11)).failing).toHaveLength(0);
  });
  it("a dropped scope is caught by the finance tests when they include an out-of-scope example", () => {
    const c2 = clauses.find((c) => c.id === "C2")!;
    const broken = [...truth.filter((r) => r.clause !== "C2"), ...withErrors(c2, ["scope_dropped"], 11)];
    const t = financeTests(clauses, { ...cfg.tests, out_of_scope_example: 1 }, 11);
    expect(runTests(broken, t).failingClauses.has("C2")).toBe(true);
  });
  it("misreading pounds as euros declines a UK dinner that the policy allows", () => {
    const c1 = clauses.find((c) => c.id === "C1")!;
    const broken = [...truth.filter((r) => r.clause !== "C1"), ...withErrors(c1, ["currency_ignored"], 11)];
    const pd = truth.find((r) => r.kind === "per_diem") as Extract<Rule, { kind: "per_diem" }>;
    const dinner = { ...base, country: "GB" as const, amountCents: pd.byCountry.GB! - 100 };
    expect(evaluate(truth, dinner).outcome).toBe("approve");
    expect(evaluate(broken, dinner).outcome).toBe("decline");
  });
  it("probes sit on both sides of every threshold", () => {
    const limit = truth.find((r) => r.kind === "txn_limit" && r.category === "ground_transport") as Extract<Rule, { kind: "txn_limit" }>;
    const ps = probes([limit]).map((p) => p.amountCents);
    expect(ps).toContain(limit.maxCents - 100);
    expect(ps).toContain(limit.maxCents + 100);
  });
  it("gates never leave more mistakes than drafting alone, on every seed", () => {
    for (const seed of [11, 12, 13, 14, 15, 21, 22, 23]) {
      const cl = writtenPolicy(seed, 1.17);
      const none = compile(cl, cfg, seed, { tests: false, crossCheck: false }).residualErrors.length;
      const tests = compile(cl, cfg, seed, { tests: true, crossCheck: false }).residualErrors.length;
      const both = compile(cl, cfg, seed, { tests: true, crossCheck: true }).residualErrors.length;
      expect(tests).toBeLessThanOrEqual(none);
      expect(both).toBeLessThanOrEqual(tests);
    }
  });
  it("drafting is deterministic for a seed", () => {
    expect(draftPolicy(clauses, cfg, 11)).toEqual(draftPolicy(clauses, cfg, 11));
  });
});
