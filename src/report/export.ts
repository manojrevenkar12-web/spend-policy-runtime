/** public/data/*.json for the console and the employee app: results, one company's policy pipeline, and sample decisions. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import worldCfg from "../../configs/world.json";
import modelCfg from "../../configs/models.json";
import { compile } from "../policy/compiler";
import { evaluate } from "../policy/evaluate";
import { check } from "../study/claims";
import { replayChanges } from "../study/run";
import { staticLimits, writtenPolicy } from "../sim/policyText";
import { buildWorld } from "../sim/world";

export async function write() {
  mkdirSync("public/data", { recursive: true });
  const results: Record<string, unknown> = {};
  for (const s of ["dev", "heldout"]) if (existsSync(`results/${s}.json`)) {
    const r = JSON.parse(readFileSync(`results/${s}.json`, "utf8"));
    results[s] = { ...r, claims: check(r) };
  }
  writeFileSync("public/data/results.json", JSON.stringify(results, null, 1) + "\n");

  // One company, end to end: the written clauses, what was drafted, what each gate did, and last month's blast radius.
  const seed = worldCfg.seeds.dev[0]!;
  const clauses = writtenPolicy(seed, worldCfg.gbp_eur);
  const rep = compile(clauses, { ...modelCfg.compiler, tests: modelCfg.finance_tests }, seed, { tests: true, crossCheck: true });
  const tested = compile(clauses, { ...modelCfg.compiler, tests: modelCfg.finance_tests }, seed, { tests: true, crossCheck: false });
  const prev = buildWorld(worldCfg as never, seed, "prev").auths;
  const stat = staticLimits(clauses);
  const blast = replayChanges(clauses, prev, stat, rep.rules);
  const policy = {
    company: `Company ${seed}`, version: `${seed}.1`,
    clauses: clauses.map((cl) => ({
      id: cl.id, text: cl.text,
      drafted: rep.drafts.find((d) => d.clause === cl.id)!.errors,
      afterTests: tested.residualByClause[cl.id] ?? [],
      afterCrossCheck: rep.residualByClause[cl.id] ?? [],
      rules: rep.rules.filter((r) => r.clause === cl.id),
      blast: Math.round((blast.get(cl.id) ?? 0) * 1e4) / 1e4,
    })),
    gates: { drafted: rep.drafts.reduce((s, d) => s + d.errors.length, 0), testsWritten: rep.testsWritten, testsFailedFirst: rep.testsFailedFirst,
      fixedByModel: rep.fixedByModel, fixedByPerson: rep.fixedByPerson, probes: rep.probes, disagreements: rep.disagreements, residual: rep.residualErrors.length },
  };
  writeFileSync("public/data/policy.json", JSON.stringify(policy, null, 1) + "\n");

  // Decisions an employee would see in the app: one person's month.
  const world = buildWorld(worldCfg as never, seed);
  const person = world.employees.find((e) => e.role === "engineer")!;
  const mine = world.auths.filter((a) => a.employee === person.id).slice(0, 12).map((a) => {
    const v = evaluate(rep.rules, a);
    return { id: a.id, at: a.at, category: a.category, country: a.country, amountCents: a.amountCents, outcome: v.outcome, receipt: v.receipt,
      reasons: v.reasons.map((r) => ({ ...r, clauseText: clauses.find((c) => c.id === r.clause)?.text ?? "" })) };
  });
  const declinedExample = world.auths.find((a) => a.role === "engineer" && evaluate(rep.rules, a).outcome === "decline")!;
  const v = evaluate(rep.rules, declinedExample);
  mine.unshift({ id: declinedExample.id, at: declinedExample.at, category: declinedExample.category, country: declinedExample.country, amountCents: declinedExample.amountCents,
    outcome: v.outcome, receipt: v.receipt, reasons: v.reasons.map((r) => ({ ...r, clauseText: clauses.find((c) => c.id === r.clause)?.text ?? "" })) });
  writeFileSync("public/data/employee.json", JSON.stringify({ name: "Mila", role: person.role, team: person.team, rules: rep.rules, payments: mine,
    clauses: clauses.map((c) => ({ id: c.id, text: c.text })) }, null, 1) + "\n");
}
