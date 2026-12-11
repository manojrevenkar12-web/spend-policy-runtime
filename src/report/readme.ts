/** README.md and docs/charts are generated from results/*.json. Edit docs/README.template.md, never README.md. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { check } from "../study/claims";
import { DESIGNS } from "../study/run";
import { hbars, steps } from "./charts";

const pct = (x: number, d = 1) => `${(100 * x).toFixed(d)}%`;
const eur = (x: number) => `€${Math.round(x).toLocaleString("en-GB")}`;
const pts = (x: number) => `${x >= 0 ? "+" : ""}${(100 * x).toFixed(1)} pts`;
const load = (s: string) => (existsSync(`results/${s}.json`) ? JSON.parse(readFileSync(`results/${s}.json`, "utf8")) : undefined);

export function write() {
  const dev = load("dev"), held = load("heldout"), r = held ?? dev, bench = load("bench");
  const which = held ? "held-out" : "development";
  const d = r.designs, c = r.compile, n = r.seeds.length;
  mkdirSync("docs/charts", { recursive: true });
  writeFileSync("docs/charts/leak.svg", hbars(DESIGNS.slice(0, 5).map((k) => [d[k].label, d[k].out_of_policy_eur_per_company_month, k === "runtime"]),
    `Out-of-policy spend approved, per company per month (${which} seeds)`, eur));
  writeFileSync("docs/charts/gates.svg", steps([["drafted", c.compiled_unchecked.drafted_errors], ["after finance tests", c.compiled_tests_only.residual_errors], ["after cross-check", c.runtime.residual_errors]],
    `Drafting mistakes left in ${n} policies after each gate`));
  writeFileSync("docs/charts/accuracy.svg", hbars(DESIGNS.slice(0, 5).map((k) => [d[k].label, d[k].decision_accuracy, k === "runtime"]),
    "Payments decided the way the written policy says", (v) => pct(v)));

  const rows = DESIGNS.map((k) => `| ${k === "runtime" ? `**${d[k].label}**` : d[k].label} | ${pct(d[k].decision_accuracy)} | ${eur(d[k].out_of_policy_eur_per_company_month)} | ${pct(d[k].false_decline_rate, 2)} | ${d[k].budget_declines} | ${eur(d[k].budget_overrun_eur)} | ${d[k].lost_events} / ${d[k].double_applied} | ${d[k].p99_ms.toLocaleString("en-GB")} ms | €${d[k].llm_eur_per_month.toFixed(2)} | ${d[k].person_touches_per_policy} |`).join("\n");
  const claimRows = check(dev).map((cd, i) => {
    const ch = held ? check(held)[i]! : undefined;
    const mark = (x?: { held: boolean }) => (!x ? "–" : x.held ? "held" : "**failed**");
    return `| \`${cd.name}\` | ${cd.text} | ${mark(cd)} | ${mark(ch)} |`;
  }).join("\n");
  const kinds = (k: string) => Object.entries(c[k].residual_by_kind as Record<string, number>).filter(([, v]) => v).map(([e, v]) => `${v} ${e.replaceAll("_", " ")}`).join(", ") || "none";
  const v: Record<string, string> = {
    which, seeds: r.seeds.join(", "), n: String(n), payments: r.payments.toLocaleString("en-GB"), clauses: String(r.clauses),
    rows, claim_rows: claimRows, claims_held: held ? `${check(held).filter((x) => x.held).length}/${check(held).length}` : "not run yet",
    static_leak: eur(d.static_limits.out_of_policy_eur_per_company_month), runtime_leak: eur(d.runtime.out_of_policy_eur_per_company_month),
    leak_share: pct(d.runtime.out_of_policy_eur / Math.max(d.static_limits.out_of_policy_eur, 1), 0),
    llm_timeouts: pct(d.llm_decides.timeout_rate, 0), llm_fd: pct(d.llm_decides.false_decline_rate), llm_acc: pct(d.llm_decides.decision_accuracy),
    runtime_acc: pct(d.runtime.decision_accuracy), static_acc: pct(d.static_limits.decision_accuracy), runtime_fd: pct(d.runtime.false_decline_rate, 2),
    drafted: String(c.compiled_unchecked.drafted_errors), after_tests: String(c.compiled_tests_only.residual_errors), after_cross: String(c.runtime.residual_errors),
    residual_kinds: kinds("runtime"), tests_written: String(c.runtime.tests_written), labels: String(c.runtime.person_labels),
    labels_per: (c.runtime.person_labels / n).toFixed(0), probes: c.runtime.probes.toLocaleString("en-GB"), disagreements: String(c.runtime.disagreements),
    unchecked_leak: eur(d.compiled_unchecked.out_of_policy_eur_per_company_month), unchecked_fd: pct(d.compiled_unchecked.false_decline_rate, 2),
    overrun: eur(d.runtime_check_then_act.budget_overrun_eur), lost: String(d.runtime_no_outbox.lost_events), doubled: String(d.runtime_no_outbox.double_applied),
    budget_static: String(d.static_limits.budget_declines), budget_runtime: String(d.runtime.budget_declines),
    p_static: `${pts(r.paired.runtime_vs_static.diff)} [${pts(r.paired.runtime_vs_static.ci[0])}, ${pts(r.paired.runtime_vs_static.ci[1])}]`,
    p_llm: `${pts(r.paired.runtime_vs_llm.diff)} [${pts(r.paired.runtime_vs_llm.ci[0])}, ${pts(r.paired.runtime_vs_llm.ci[1])}]`,
    p_unchecked: `${pts(r.paired.runtime_vs_unchecked.diff)} [${pts(r.paired.runtime_vs_unchecked.ci[0])}, ${pts(r.paired.runtime_vs_unchecked.ci[1])}]`,
    blast_payments: r.blast_radius.payments_changed.toLocaleString("en-GB"), blast_eur: eur(r.blast_radius.eur_changed),
    mem_p99: String(bench?.authoriser?.memory?.p99_ms ?? "–"), pg_p50: String(bench?.authoriser?.postgres_pglite?.p50_ms ?? "–"), pg_p99: String(bench?.authoriser?.postgres_pglite?.p99_ms ?? "–"),
  };
  let text = readFileSync("docs/README.template.md", "utf8");
  for (const [k, x] of Object.entries(v)) text = text.replaceAll(`{{${k}}}`, x);
  const left = text.match(/\{\{\w+\}\}/);
  if (left) throw new Error(`README template has an unfilled ${left[0]}`);
  writeFileSync("README.md", "<!-- Generated by `npm run study -- readme` from results/*.json and docs/README.template.md. Do not edit. -->\n" + text);
}
