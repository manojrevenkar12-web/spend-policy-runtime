/**
 * From written policy to active rules.
 *
 *   draft     a model reads each clause and drafts rules (simulated here, with the mistakes models make on such text)
 *   schema    rules that do not parse are rejected
 *   tests     the finance team's labelled examples run against the whole drafted policy
 *   repair    failing clauses go back to the model with the failing examples, up to N rounds
 *   person    clauses still failing are fixed by a person
 *   replay    last month's spend is replayed; clauses whose decisions change a lot are flagged for review
 *   activate  only after all of the above, with a version and an approver
 */
import { type Payment, evaluate } from "./evaluate";
import { parseRules, type Rule } from "./dsl";
import { type Clause } from "../sim/policyText";
import { u } from "../sim/keyed";

export type ErrorKind = "amount_misread" | "currency_ignored" | "scope_dropped" | "exception_missed" | "hallucinated_rule";
export type Draft = { clause: string; rules: Rule[]; errors: ErrorKind[] };
export type PolicyTest = { clause: string; name: string; payment: Payment; expect: "approve" | "decline" };

type CompilerCfg = { error_rates: Record<ErrorKind, number>; repair_fix_rate: number; repair_rounds: number };
type TestCfg = { per_clause_boundary: number; out_of_scope_example: number; foreign_currency_example: number };

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

/** Apply a set of mistakes to a clause's true rules: what the draft would look like with those mistakes. */
export function withErrors(cl: Clause, errors: ErrorKind[], seed: number): Rule[] {
  let rules = clone(cl.truth);
  for (const e of errors) {
    if (e === "amount_misread") {
      const r = rules.find((x) => x.kind === "txn_limit" || x.kind === "needs_approval" || x.kind === "receipt_required");
      const factor = u(seed, cl.id, "misread") < 0.5 ? 10 : 0.1;
      if (r?.kind === "txn_limit") r.maxCents = Math.max(1, Math.round(r.maxCents * factor));
      if (r?.kind === "needs_approval" || r?.kind === "receipt_required") r.aboveCents = Math.round(r.aboveCents * factor);
      const pd = rules.find((x) => x.kind === "per_diem");
      if (!r && pd?.kind === "per_diem") pd.byCountry.DE = Math.round(pd.byCountry.DE! * factor);
    }
    if (e === "currency_ignored") {
      // £55 read as €55: the UK cap ends up ~15% too low.
      const pd = rules.find((x) => x.kind === "per_diem");
      if (pd?.kind === "per_diem" && pd.byCountry.GB) pd.byCountry.GB = Math.round(pd.byCountry.GB / 1.17);
    }
    if (e === "scope_dropped") {
      // "for Sales, managers and executives only" lost: the limit applies to everyone and nobody is blocked.
      rules = rules.filter((r) => !(r.kind === "block_category" && r.scope?.exceptRoles));
      for (const r of rules) r.scope = {};
    }
    if (e === "exception_missed") for (const r of rules) r.scope = {};
    if (e === "hallucinated_rule") {
      rules.push({ id: `${cl.id}.extra`, clause: cl.id, kind: "needs_approval", category: "software", aboveCents: 0, scope: {} });
    }
  }
  return rules;
}

function draftErrors(cl: Clause, cfg: CompilerCfg, seed: number, extraKey: string): ErrorKind[] {
  const r = cfg.error_rates, e: ErrorKind[] = [];
  const amounts = cl.truth.some((x) => x.kind === "txn_limit" || x.kind === "needs_approval" || x.kind === "receipt_required" || x.kind === "per_diem");
  if (amounts && u(seed, cl.id, extraKey, "amount") < r.amount_misread) e.push("amount_misread");
  if (cl.traps.foreignCurrency && u(seed, cl.id, extraKey, "ccy") < r.currency_ignored) e.push("currency_ignored");
  if (cl.traps.scope && u(seed, cl.id, extraKey, "scope") < r.scope_dropped) e.push("scope_dropped");
  if (cl.traps.exception && u(seed, cl.id, extraKey, "exc") < r.exception_missed) e.push("exception_missed");
  return e;
}

export function draftPolicy(clauses: Clause[], cfg: CompilerCfg, seed: number): Draft[] {
  const drafts = clauses.map((cl) => ({ clause: cl.id, errors: draftErrors(cl, cfg, seed, "draft"), rules: [] as Rule[] }));
  if (u(seed, "hallucination") < cfg.error_rates.hallucinated_rule) {
    const host = drafts[Math.floor(u(seed, "hallucination", "host") * drafts.length)]!;
    host.errors.push("hallucinated_rule");
  }
  for (const d of drafts) {
    const cl = clauses.find((c) => c.id === d.clause)!;
    // The model returns JSON; parseRules is the same gate a live model's output goes through.
    d.rules = parseRules(JSON.parse(JSON.stringify(withErrors(cl, d.errors, seed)))).ok;
  }
  return drafts;
}

const base: Omit<Payment, "amountCents" | "category"> = { country: "DE", role: "employee", weekday: 1, preApproved: false };

/** The examples a finance team writes for each clause: boundaries always, other cases only sometimes. */
export function financeTests(clauses: Clause[], cfg: TestCfg, seed: number): PolicyTest[] {
  const tests: PolicyTest[] = [];
  const truthAll = clauses.flatMap((c) => c.truth);
  const add = (clause: string, name: string, payment: Payment) =>
    tests.push({ clause, name, payment, expect: evaluate(truthAll, payment).outcome });
  for (const cl of clauses) {
    const sometimes = (what: string, p: number) => u(seed, "tests", cl.id, what) < p;
    for (const r of cl.truth) {
      const inRole = r.scope?.roles?.[0] ?? (r.scope?.exceptRoles?.includes("employee") ? "engineer" : "employee");
      const outRole = r.scope?.roles ? "engineer" : r.scope?.exceptRoles?.[0];
      if (r.kind === "txn_limit") {
        add(cl.id, "just under the limit", { ...base, role: inRole, category: r.category, amountCents: r.maxCents - 100 });
        add(cl.id, "just over the limit", { ...base, role: inRole, category: r.category, amountCents: r.maxCents + 100 });
        if (outRole && sometimes("scope", cfg.out_of_scope_example))
          add(cl.id, `over the limit as ${outRole}`, { ...base, role: outRole, category: r.category, amountCents: r.maxCents + 100 });
      }
      if (r.kind === "per_diem") {
        add(cl.id, "home allowance, under", { ...base, category: r.category, amountCents: r.byCountry.DE! - 100 });
        add(cl.id, "home allowance, over", { ...base, category: r.category, amountCents: r.byCountry.DE! + 100 });
        if (sometimes("ccy", cfg.foreign_currency_example))
          add(cl.id, "UK allowance, just under", { ...base, country: "GB", category: r.category, amountCents: r.byCountry.GB! - 100 });
      }
      if (r.kind === "needs_approval") {
        add(cl.id, "over the threshold, no request", { ...base, role: inRole, category: r.category, amountCents: r.aboveCents + 100 });
        add(cl.id, "over the threshold, approved", { ...base, role: inRole, category: r.category, amountCents: r.aboveCents + 100, preApproved: true });
        add(cl.id, "under the threshold", { ...base, role: inRole, category: r.category, amountCents: Math.max(r.aboveCents - 100, 100) });
        if (outRole && sometimes("scope", cfg.out_of_scope_example))
          add(cl.id, `over the threshold as ${outRole}`, { ...base, role: outRole, category: r.category, amountCents: r.aboveCents + 100 });
      }
      if (r.kind === "block_category" && !r.scope?.exceptRoles)
        for (const cat of r.categories) add(cl.id, `${cat} is blocked`, { ...base, category: cat, amountCents: 2000 });
      if (r.kind === "block_category" && r.scope?.exceptRoles && sometimes("scope", cfg.out_of_scope_example))
        add(cl.id, `${r.categories[0]} as employee`, { ...base, category: r.categories[0]!, amountCents: 3000 });
      if (r.kind === "weekdays_only") {
        add(cl.id, "on a Saturday", { ...base, category: r.category, weekday: 5, amountCents: 3000 });
        add(cl.id, "on a Tuesday", { ...base, category: r.category, weekday: 1, amountCents: 3000 });
      }
    }
  }
  return tests;
}

export type TestRun = { failing: PolicyTest[]; failingClauses: Set<string> };

export function runTests(rules: Rule[], tests: PolicyTest[]): TestRun {
  const failing = tests.filter((t) => evaluate(rules, t.payment).outcome !== t.expect);
  const failingClauses = new Set<string>();
  for (const t of failing) {
    failingClauses.add(t.clause);
    for (const r of evaluate(rules, t.payment).reasons) failingClauses.add(r.clause); // a rule that wrongly declines is also to blame
  }
  return { failing, failingClauses };
}

export type CompileReport = {
  drafts: Draft[]; rules: Rule[]; testsWritten: number; testsFailedFirst: number; repairRounds: number;
  fixedByModel: number; fixedByPerson: number; probes: number; disagreements: number; caughtByCrossCheck: number;
  residualErrors: ErrorKind[]; residualByClause: Record<string, ErrorKind[]>; personLabels: number;
};

const ROLES_ALL = ["employee", "engineer", "sales", "manager", "executive"] as const;

/** Payments that sit on every edge either draft drew: both sides of each threshold, every role, every country, approved or not. */
export function probes(rules: Rule[]): Payment[] {
  const out: Payment[] = [];
  const edge = (cents: number) => [Math.max(100, cents - 100), cents + 100];
  for (const r of rules) {
    const cats = "category" in r ? [r.category] : "categories" in r ? r.categories : [];
    const amounts = r.kind === "txn_limit" ? edge(r.maxCents) : r.kind === "needs_approval" || r.kind === "receipt_required" ? edge(r.aboveCents)
      : r.kind === "per_diem" ? Object.values(r.byCountry).flatMap(edge) : [3000];
    const countries = r.kind === "per_diem" ? Object.keys(r.byCountry) : ["DE"];
    for (const category of cats) for (const role of ROLES_ALL) for (const amountCents of amounts) for (const country of countries)
      for (const preApproved of r.kind === "needs_approval" ? [false, true] : [false])
        for (const weekday of r.kind === "weekdays_only" ? [1, 5] : [1])
          out.push({ category, role, amountCents, country: country as Payment["country"], preApproved, weekday });
  }
  return out;
}

/**
 * Compile with gates on or off (the study's ablations).
 *  tests       the finance team's examples, model repair, then a person for what still fails
 *  crossCheck  a second, independent draft; wherever the two drafts decide a probe payment differently, a person labels
 *              that one payment, and the clause that got it wrong is redrafted. Mistakes both drafts share go unnoticed.
 */
export function compile(clauses: Clause[], cfg: CompilerCfg & { tests: TestCfg }, seed: number, gates: { tests: boolean; crossCheck: boolean }): CompileReport {
  const drafts = draftPolicy(clauses, cfg, seed);
  const tests = financeTests(clauses, cfg.tests, seed);
  const truthAll = clauses.flatMap((c) => c.truth);
  const errs = new Map(drafts.map((d) => [d.clause, [...d.errors]]));
  const build = (m = errs) => clauses.flatMap((cl) => withErrors(cl, m.get(cl.id)!, seed));
  let fixedByModel = 0, fixedByPerson = 0, rounds = 0, personLabels = 0, nProbes = 0, disagreements = 0, caught = 0;
  const first = runTests(build(), tests);
  if (gates.tests) {
    let run = first;
    for (let round = 1; round <= cfg.repair_rounds && run.failingClauses.size; round++) {
      rounds = round;
      for (const id of run.failingClauses) {
        const before = errs.get(id)!;
        const after = before.filter((e) => u(seed, "repair", id, e, round) >= cfg.repair_fix_rate);
        fixedByModel += before.length - after.length;
        errs.set(id, after);
      }
      run = runTests(build(), tests);
    }
    for (const id of run.failingClauses) {
      fixedByPerson += errs.get(id)!.length;
      errs.set(id, []);
    }
  }
  if (gates.crossCheck) {
    const second = draftPolicy(clauses, cfg, seed + 100_000).map((d) => [d.clause, d.errors] as const);
    const errsB = new Map(second.map(([c, e]) => [c, [...e]]));
    const a = build(), b = build(errsB);
    const ps = probes([...a, ...b]);
    nProbes = ps.length;
    const toFix = new Set<string>();
    const seenKey = new Set<string>();
    for (const p of ps) {
      const va = evaluate(a, p), vb = evaluate(b, p);
      if (va.outcome === vb.outcome) continue;
      const key = JSON.stringify(p);
      if (seenKey.has(key)) continue;
      seenKey.add(key);
      disagreements++;
      personLabels++;
      const truth = evaluate(truthAll, p).outcome;
      if (va.outcome !== truth) for (const r of [...va.reasons, ...vb.reasons]) toFix.add(r.clause);
    }
    for (const id of toFix) {
      const n = errs.get(id)?.length ?? 0;
      if (n) { caught += n; fixedByPerson += n; errs.set(id, []); }
    }
  }
  return {
    drafts, rules: build(), testsWritten: tests.length, testsFailedFirst: first.failing.length, repairRounds: rounds,
    fixedByModel, fixedByPerson, probes: nProbes, disagreements, caughtByCrossCheck: caught,
    residualErrors: [...errs.values()].flat(), residualByClause: Object.fromEntries(errs), personLabels,
  };
}
