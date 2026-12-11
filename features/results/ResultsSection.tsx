"use client";
import { useState } from "react";
import { eurWhole, pct } from "@/shared/format";
import { useJson } from "@/shared/useJson";
import { Empty, ErrorState, Loading } from "@/shared/ui/states";
import type { ResultsFile } from "@/shared/types";
import styles from "./results.module.css";

const POLICY = ["static_limits", "llm_decides", "compiled_unchecked", "compiled_tests_only", "runtime"];
const INFRA = ["runtime", "runtime_check_then_act", "runtime_no_outbox"];

export function ResultsSection() {
  const data = useJson<ResultsFile>("/data/results.json");
  const [choice, setChoice] = useState<"dev" | "heldout" | null>(null);
  if (data.state === "loading") return <Loading lines={8} label="Loading the results" />;
  if (data.state === "error") return <ErrorState title="The results did not load" detail={`${data.message}. Run npm run study -- export.`} onRetry={data.retry} />;
  const splits = (["heldout", "dev"] as const).filter((s) => data.data[s]);
  if (!splits.length) return <Empty title="No results yet" detail="Run npm run study -- run dev, then npm run study -- export." />;
  const split = choice && data.data[choice] ? choice : splits[0]!;
  const r = data.data[split]!;
  const d = r.designs;
  const held = r.claims.filter((c) => c.held).length;
  return (
    <section className={styles.section} aria-labelledby="results-title">
      <div className={styles.head}>
        <div>
          <h2 id="results-title" className={styles.h2}>{r.seeds.length} companies, {r.payments.toLocaleString("en-GB")} card payments</h2>
          <p className={styles.soft}>{split === "heldout" ? "Held-out companies, run once after the claims were locked." : "Development companies."} Every design decided the same payments.</p>
        </div>
        {splits.length > 1 && (
          <div className={styles.segmented} role="radiogroup" aria-label="Companies">
            {splits.map((s) => <button key={s} role="radio" aria-checked={split === s} className={split === s ? styles.on : undefined} onClick={() => setChoice(s)}>{s === "heldout" ? "Held-out" : "Development"}</button>)}
          </div>
        )}
      </div>
      <div className={styles.scroll}>
        <table className={styles.table}>
          <caption className={styles.caption}>Who decides, and how well</caption>
          <thead><tr><th>Design</th><th>Decided as the policy says</th><th>Out-of-policy spend approved, per company-month</th><th>Wrongly declined</th><th>LLM € per month</th></tr></thead>
          <tbody>
            {POLICY.map((k) => d[k] && (
              <tr key={k} className={k === "runtime" ? styles.lead : undefined}>
                <th scope="row">{d[k].label}</th><td>{pct(d[k].decision_accuracy)}</td>
                <td><span className={styles.meter}><span className={styles.track}><span className={styles.fill} style={{ width: `${Math.max(2, (d[k].out_of_policy_eur_per_company_month / Math.max(...POLICY.map((x) => d[x]?.out_of_policy_eur_per_company_month ?? 0), 1)) * 100)}%` }} /></span>{eurWhole(d[k].out_of_policy_eur_per_company_month)}</span></td>
                <td>{pct(d[k].false_decline_rate, 2)}</td><td>€{d[k].llm_eur_per_month.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={styles.scroll}>
        <table className={styles.table}>
          <caption className={styles.caption}>Same rules, different plumbing</caption>
          <thead><tr><th>Design</th><th>Approved beyond a budget</th><th>Decision events lost</th><th>Applied twice downstream</th></tr></thead>
          <tbody>
            {INFRA.map((k) => d[k] && (
              <tr key={k} className={k === "runtime" ? styles.lead : undefined}>
                <th scope="row">{d[k].label}</th><td className={d[k].budget_overrun_eur ? styles.bad : undefined}>{eurWhole(d[k].budget_overrun_eur)}</td>
                <td className={d[k].lost_events ? styles.bad : undefined}>{d[k].lost_events}</td><td className={d[k].double_applied ? styles.bad : undefined}>{d[k].double_applied}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <h3 className={styles.h3}>Claims written before the held-out run</h3>
        <p className={styles.soft}>{held} of {r.claims.length} held. A failed claim is reported as it is.</p>
        <ul className={styles.claims}>
          {r.claims.map((c) => (
            <li key={c.name} className={c.held ? styles.claimHeld : styles.claimFailed}>
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d={c.held ? "M3 8.5 6.5 12 13 4.5" : "M4 4l8 8M12 4l-8 8"} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
              <span><span className={styles.srOnly}>{c.held ? "Held: " : "Failed: "}</span>{c.text}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
