"use client";
import { useJson } from "@/shared/useJson";
import { Empty, ErrorState, Loading } from "@/shared/ui/states";
import type { PolicyView } from "@/shared/types";
import { ClauseRow } from "./ClauseRow";
import styles from "./policy.module.css";

export function PolicyReview() {
  const data = useJson<PolicyView>("/data/policy.json");
  if (data.state === "loading") return <Loading lines={8} label="Loading the policy" />;
  if (data.state === "error") return <ErrorState title="The policy did not load" detail={`${data.message}. Run npm run study -- export.`} onRetry={data.retry} />;
  const p = data.data;
  if (!p.clauses.length) return <Empty title="No clauses yet" detail="Paste the written policy to draft rules from it." />;
  const g = p.gates;
  return (
    <section className={styles.section} aria-labelledby="policy-title">
      <div className={styles.head}>
        <h2 id="policy-title" className={styles.h2}>{p.company}, policy version {p.version}</h2>
        <dl className={styles.gates}>
          <div><dt>Mistakes drafted</dt><dd>{g.drafted}</dd></div>
          <div><dt>Finance tests</dt><dd>{g.testsWritten}, {g.testsFailedFirst} failed first</dd></div>
          <div><dt>Fixed by the model</dt><dd>{g.fixedByModel}</dd></div>
          <div><dt>Payments a person labelled</dt><dd>{g.disagreements} of {g.probes.toLocaleString("en-GB")} probes</dd></div>
          <div><dt>Mistakes that went live</dt><dd className={g.residual ? styles.bad : undefined}>{g.residual}</dd></div>
        </dl>
      </div>
      <div className={styles.cols} aria-hidden="true"><span>Written policy</span><span>Rules enforced at authorisation</span><span>Last month, decisions changed</span></div>
      <ol className={styles.list}>
        {p.clauses.map((c, i) => <ClauseRow key={c.id} clause={c} index={i} />)}
      </ol>
      <p className={styles.note}>Whether a mistake went live is known here because the policy is simulated with its true meaning. In production the same gates run, and the replay column is what an approver sees before activating.</p>
    </section>
  );
}
