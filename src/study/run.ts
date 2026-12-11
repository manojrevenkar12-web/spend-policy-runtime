/**
 * The study: one simulated company per seed, a month of card payments, every design meeting the same payments.
 *
 *   static_limits         what an admin configures by hand: one cap per category, the obvious blocks
 *   llm_decides           a model reads the policy and decides each payment, with the processor's stand-in on timeout
 *   compiled_unchecked    model-drafted rules activated as drafted
 *   compiled_tests_only   drafted rules gated by the finance team's examples, repaired by the model, then a person
 *   runtime               tests and repair, plus a second independent draft: a person labels only where the drafts disagree
 *   runtime_check_then_act   the same rules, budget checked in the application instead of in one UPDATE
 *   runtime_no_outbox     the same rules, events published straight after commit instead of through the outbox
 */
import worldCfg from "../../configs/world.json";
import modelCfg from "../../configs/models.json";
import { type Rule } from "../policy/dsl";
import { evaluate, type Payment } from "../policy/evaluate";
import { compile, type CompileReport } from "../policy/compiler";
import { MemoryStore } from "../runtime/memoryStore";
import { type AuthRequest, type Decision, type ReserveMode } from "../runtime/types";
import { lognormal, u } from "../sim/keyed";
import { type Clause, staticLimits, writtenPolicy } from "../sim/policyText";
import { type Auth, buildWorld, type World } from "../sim/world";

export const DESIGNS = ["static_limits", "llm_decides", "compiled_unchecked", "compiled_tests_only", "runtime", "runtime_check_then_act", "runtime_no_outbox"] as const;
export type DesignId = (typeof DESIGNS)[number];
export const LABEL: Record<DesignId, string> = {
  static_limits: "Static limits set by hand (status quo)",
  llm_decides: "LLM decides every payment",
  compiled_unchecked: "LLM-drafted rules, no checks",
  compiled_tests_only: "Drafted rules + finance tests",
  runtime: "Policy runtime: tests, repair, cross-check",
  runtime_check_then_act: "Runtime, budget checked in the app",
  runtime_no_outbox: "Runtime, events sent without the outbox",
};

const MONTH = "2026-12";
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const r2 = (x: number) => Math.round(x * 100) / 100;
const pay = (a: Auth): Payment => ({ amountCents: a.amountCents, category: a.category, country: a.country, role: a.role, weekday: a.weekday, preApproved: a.preApproved });
const quantile = (xs: number[], q: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0; };

/** Share of each clause's payments whose decision would change, against the policy in force (the static limits). */
export function replayChanges(clauses: Clause[], prev: Auth[], current: Rule[], candidate: Rule[]): Map<string, number> {
  const cats = new Map(clauses.map((c) => [c.id, new Set(c.truth.flatMap((r) => ("category" in r ? [r.category] : "categories" in r ? r.categories : [])))]));
  const changed = new Map<string, number>(), seen = new Map<string, number>();
  for (const a of prev) {
    const p = pay(a), was = evaluate(current, p), now = evaluate(candidate, p);
    for (const [id, cs] of cats) if (cs.has(a.category)) seen.set(id, (seen.get(id) ?? 0) + 1);
    if (was.outcome === now.outcome) continue;
    for (const r of [...now.reasons, ...was.reasons]) changed.set(r.clause, (changed.get(r.clause) ?? 0) + 1);
  }
  return new Map([...changed].map(([id, n]) => [id, n / Math.max(seen.get(id) ?? 1, 1)]));
}

type SeedResult = {
  seed: number; payments: number; clauses: number; compile: Record<string, CompileReport>; blast: { payments: number; eur: number; byClause: Record<string, number> };
  designs: Record<DesignId, {
    outOfPolicyApproved: number; outOfPolicyEur: number; falseDeclines: number; budgetDeclines: number; overrunEur: number;
    lostEvents: number; doubleApplied: number; timeouts: number; p99Ms: number; llmEur: number; personTouches: number;
    correct: boolean[];
  }>;
};

function llmDecides(world: World, a: Auth, truth: Rule[]): { outcome: "approve" | "decline"; ms: number } {
  const m = modelCfg.llm_decides, k = [world.seed, "llm", a.id];
  const ms = lognormal(m.latency_ms_median, m.latency_sigma, ...k, "ms");
  if (ms > modelCfg.decision_budget_ms) return { outcome: "approve", ms }; // stand-in processing approves when the issuer is too slow
  const right = evaluate(truth, pay(a)).outcome;
  const hard = ["meals", "client_entertainment", "software", "training", "hotel"].includes(a.category) && a.role !== "employee";
  const wrong = u(...k, "err") < (hard ? m.hard_error : m.base_error);
  return { outcome: wrong ? (right === "approve" ? "decline" : "approve") : right, ms };
}

export async function runSeed(seed: number): Promise<SeedResult> {
  const world = buildWorld(worldCfg as never, seed);
  const prev = buildWorld(worldCfg as never, seed, "prev").auths;
  const clauses = writtenPolicy(seed, worldCfg.gbp_eur);
  const truth = clauses.flatMap((c) => c.truth);
  const stat = staticLimits(clauses);
  const cfg = { ...modelCfg.compiler, tests: modelCfg.finance_tests };
  const comp = {
    compiled_unchecked: compile(clauses, cfg, seed, { tests: false, crossCheck: false }),
    compiled_tests_only: compile(clauses, cfg, seed, { tests: true, crossCheck: false }),
    runtime: compile(clauses, cfg, seed, { tests: true, crossCheck: true }),
  };
  // Blast radius shown to the approver before activation: last month replayed under the new rules.
  const prevChanged = prev.filter((a) => evaluate(stat, pay(a)).outcome !== evaluate(comp.runtime.rules, pay(a)).outcome);
  const blast = { payments: prevChanged.length, eur: r2(prevChanged.reduce((s, a) => s + a.amountCents, 0) / 100), byClause: Object.fromEntries(replayChanges(clauses, prev, stat, comp.runtime.rules)) };
  const rulesFor: Partial<Record<DesignId, Rule[]>> = {
    static_limits: stat, compiled_unchecked: comp.compiled_unchecked.rules, compiled_tests_only: comp.compiled_tests_only.rules,
    runtime: comp.runtime.rules, runtime_check_then_act: comp.runtime.rules, runtime_no_outbox: comp.runtime.rules,
  };
  const truthVerdict = new Map(world.auths.map((a) => [a.id, evaluate(truth, pay(a)).outcome]));
  const out = {} as SeedResult["designs"];

  for (const d of DESIGNS) {
    const store = new MemoryStore();
    for (const t of world.teams) store.setBudget(t, MONTH, world.budgets[t]!);
    const mode: ReserveMode = d === "runtime_check_then_act" ? "check_then_act" : "atomic";
    const decisions = new Map<string, Decision>();
    const ms: number[] = [];
    let timeouts = 0;
    // Clearing lands one to three days after the authorisation and settles the reservation.
    const clearings = world.auths.map((a) => ({ at: a.at + 86_400_000 * (1 + 2 * u(seed, "clear-at", a.id)), a })).sort((x, y) => x.at - y.at);
    let ci = 0;
    const settleUntil = async (t: number) => {
      while (ci < clearings.length && clearings[ci]!.at <= t) {
        const { a } = clearings[ci++]!;
        await store.settle("budget", a.clearing.kind === "clear" ? { eventId: `clr-${a.id}`, authId: a.id, kind: "clear", cents: a.clearing.cents } : { eventId: `clr-${a.id}`, authId: a.id, kind: "reverse" });
      }
    };
    // Group simultaneous payments on one budget (a burst); everything else is one at a time.
    const groups: Auth[][] = [];
    for (const a of world.auths) {
      const last = groups[groups.length - 1];
      if (a.burst && last && last[0]!.burst === a.burst) last.push(a); else groups.push([a]);
    }
    for (const g of groups) {
      await settleUntil(g[0]!.at);
      const batch = g.map((a) => {
        const req: AuthRequest = { ...pay(a), authId: a.id, team: a.team, month: MONTH };
        let outcome: "approve" | "decline", reasons: Decision["reasons"] = [], receipt = false;
        if (d === "llm_decides") {
          const r = llmDecides(world, a, truth);
          outcome = r.outcome; ms.push(r.ms); if (r.ms > modelCfg.decision_budget_ms) timeouts++;
          if (outcome === "decline") reasons = [{ ruleId: "llm", clause: "?", text: "declined by the model" }];
        } else {
          const v = evaluate(rulesFor[d]!, pay(a));
          outcome = v.outcome; reasons = v.reasons; receipt = v.receipt;
          ms.push(lognormal(modelCfg.runtime.db_ms_median, modelCfg.runtime.db_sigma, seed, "db", a.id));
        }
        return [req, { authId: a.id, outcome, reasons, receipt, policyVersion: d }] as [AuthRequest, Omit<Decision, "reservedCents" | "replayed">];
      });
      const ds = await store.recordConcurrent(batch, mode);
      ds.forEach((x) => decisions.set(x.authId, x));
    }
    await settleUntil(Infinity);

    // Downstream delivery of decision events (to the ledger and the ERP sync). Crashes are injected at the same points for every design.
    let lost = 0, doubled = 0;
    for (const a of world.auths) {
      const crashAfterCommit = u(seed, "crash-commit", a.id) < worldCfg.crash.publish_crash_rate;
      const crashAfterSend = u(seed, "crash-send", a.id) < worldCfg.crash.relay_crash_rate;
      if (d === "runtime_no_outbox") {
        if (crashAfterCommit) lost++; // committed, never published
        else if (crashAfterSend) doubled++; // published, crash before the ack, published again without an event id to dedupe on
      }
      // With the outbox, a crash before publishing leaves the row for the next relay run, and a re-send carries the same event id.
    }
    let oop = 0, oopEur = 0, fd = 0, bud = 0;
    const correct: boolean[] = [];
    for (const a of world.auths) {
      const x = decisions.get(a.id)!, t = truthVerdict.get(a.id)!;
      const budget = x.reasons[0]?.ruleId === "budget";
      if (budget) bud++;
      if (x.outcome === "approve" && t === "decline") { oop++; oopEur += a.amountCents / 100; }
      if (x.outcome === "decline" && !budget && t === "approve") fd++;
      correct.push(budget || (x.outcome === t));
    }
    const llmEur = d === "llm_decides" ? world.auths.length * modelCfg.llm_decides.eur_per_call
      : d === "static_limits" ? 0 : modelCfg.compiler.price_eur_per_policy * (1 + (comp[d === "compiled_unchecked" ? "compiled_unchecked" : d === "compiled_tests_only" ? "compiled_tests_only" : "runtime"].repairRounds));
    const report = d === "static_limits" || d === "llm_decides" ? undefined : comp[d === "compiled_unchecked" ? "compiled_unchecked" : d === "compiled_tests_only" ? "compiled_tests_only" : "runtime"];
    out[d] = {
      outOfPolicyApproved: oop, outOfPolicyEur: r2(oopEur), falseDeclines: fd, budgetDeclines: bud,
      overrunEur: r2(store.approvedOverBudgetCents / 100), lostEvents: lost, doubleApplied: doubled,
      timeouts, p99Ms: r2(quantile(ms, 0.99)), llmEur: r2(llmEur), personTouches: d === "static_limits" ? clauses.length : (report?.personLabels ?? 0) + (report?.fixedByPerson ?? 0), correct,
    };
  }
  return { seed, payments: world.auths.length, clauses: clauses.length, compile: comp, blast, designs: out };
}

/** Paired bootstrap over payments: every design decided the same payments, so the difference is taken payment by payment. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function pairedDiff(a: boolean[], b: boolean[], seed: number, n = 1000): { diff: number; ci: [number, number] } {
  const m = a.length, d = a.map((x, i) => Number(b[i]) - Number(x));
  const mean = d.reduce((s, x) => s + x, 0) / m;
  const draws: number[] = [], next = rng(seed);
  for (let k = 0; k < n; k++) {
    let s = 0;
    for (let i = 0; i < m; i++) s += d[Math.floor(next() * m)]!;
    draws.push(s / m);
  }
  return { diff: r4(mean), ci: [r4(quantile(draws, 0.025)), r4(quantile(draws, 0.975))] };
}

export async function runSplit(split: "dev" | "heldout") {
  const t0 = Date.now();
  const seeds = worldCfg.seeds[split];
  const per: SeedResult[] = [];
  for (const s of seeds) per.push(await runSeed(s));
  const sum = (d: DesignId, k: keyof SeedResult["designs"][DesignId]) => per.reduce((s, r) => s + (r.designs[d][k] as number), 0);
  const payments = per.reduce((s, r) => s + r.payments, 0);
  const designs = Object.fromEntries(DESIGNS.map((d) => [d, {
    label: LABEL[d],
    out_of_policy_approved: sum(d, "outOfPolicyApproved"), out_of_policy_eur: r2(sum(d, "outOfPolicyEur")),
    out_of_policy_eur_per_company_month: r2(sum(d, "outOfPolicyEur") / seeds.length), timeout_rate: r4(sum(d, "timeouts") / payments),
    false_declines: sum(d, "falseDeclines"), false_decline_rate: r4(sum(d, "falseDeclines") / payments), budget_declines: sum(d, "budgetDeclines"),
    budget_overrun_eur: r2(sum(d, "overrunEur")), lost_events: sum(d, "lostEvents"), double_applied: sum(d, "doubleApplied"),
    timeouts: sum(d, "timeouts"), p99_ms: r2(Math.max(...per.map((r) => r.designs[d].p99Ms))), llm_eur_per_month: r2(sum(d, "llmEur") / seeds.length),
    person_touches_per_policy: r2(sum(d, "personTouches") / seeds.length),
    decision_accuracy: r4(per.flatMap((r) => r.designs[d].correct).filter(Boolean).length / payments),
  }]));
  const all = (d: DesignId) => per.flatMap((r) => r.designs[d].correct);
  const compileStats = (k: "compiled_unchecked" | "compiled_tests_only" | "runtime") => {
    const cs = per.map((r) => r.compile[k]!);
    return {
      residual_errors: cs.reduce((s, c) => s + c.residualErrors.length, 0), drafted_errors: cs.reduce((s, c) => s + c.drafts.reduce((t, d) => t + d.errors.length, 0), 0),
      tests_written: cs.reduce((s, c) => s + c.testsWritten, 0), tests_failed_first: cs.reduce((s, c) => s + c.testsFailedFirst, 0),
      fixed_by_model: cs.reduce((s, c) => s + c.fixedByModel, 0), fixed_by_person: cs.reduce((s, c) => s + c.fixedByPerson, 0),
      probes: cs.reduce((s, c) => s + c.probes, 0), disagreements: cs.reduce((s, c) => s + c.disagreements, 0),
      caught_by_cross_check: cs.reduce((s, c) => s + c.caughtByCrossCheck, 0), person_labels: cs.reduce((s, c) => s + c.personLabels, 0),
      residual_by_kind: Object.fromEntries(["amount_misread", "currency_ignored", "scope_dropped", "exception_missed", "hallucinated_rule"].map((k) => [k, cs.reduce((s, c) => s + c.residualErrors.filter((e) => e === k).length, 0)])),
    };
  };
  return {
    split, seeds, payments, clauses: per.reduce((s, r) => s + r.clauses, 0), designs,
    blast_radius: { payments_changed: per.reduce((s, r) => s + r.blast.payments, 0), eur_changed: r2(per.reduce((s, r) => s + r.blast.eur, 0)) },
    compile: { compiled_unchecked: compileStats("compiled_unchecked"), compiled_tests_only: compileStats("compiled_tests_only"), runtime: compileStats("runtime") },
    paired: {
      runtime_vs_static: pairedDiff(all("static_limits"), all("runtime"), seeds[0]!),
      runtime_vs_llm: pairedDiff(all("llm_decides"), all("runtime"), seeds[0]!),
      runtime_vs_unchecked: pairedDiff(all("compiled_unchecked"), all("runtime"), seeds[0]!),
    },
    seconds: Math.round((Date.now() - t0) / 100) / 10,
  };
}
