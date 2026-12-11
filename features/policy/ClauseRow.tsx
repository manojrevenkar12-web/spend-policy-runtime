"use client";
import { motion, useReducedMotion } from "motion/react";
import { MISTAKE, pct, ruleText } from "@/shared/format";
import { motionTokens } from "@/shared/tokens";
import type { ClauseView } from "@/shared/types";
import { STATUS, statusOf } from "./status";
import styles from "./policy.module.css";

export function ClauseRow({ clause, index }: { clause: ClauseView; index: number }) {
  const reduce = useReducedMotion();
  const s = statusOf(clause);
  return (
    <li className={styles.row} data-status={s}>
      <div className={styles.clause}>
        <span className={styles.clauseId}>{clause.id}</span>
        <p>{clause.text}</p>
      </div>
      <div className={styles.rules}>
        <ul>
          {clause.rules.map((r) => <li key={r.id}>{ruleText(r)}</li>)}
        </ul>
        <motion.p className={styles.stamp} data-status={s}
          initial={reduce ? false : { opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }}
          transition={{ duration: motionTokens.standard, ease: motionTokens.easeOut, delay: reduce ? 0 : 0.2 + index * motionTokens.stampStagger }}>
          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d={STATUS[s].icon} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          {STATUS[s].label}{clause.drafted.length > 0 && `: ${clause.drafted.map((m) => MISTAKE[m] ?? m).join(", ")}`}
        </motion.p>
      </div>
      <div className={styles.blast} title="Share of last month's payments under this clause whose decision changes">
        <span className={styles.track}><span className={styles.fill} style={{ width: `${Math.min(clause.blast * 100, 100)}%` }} /></span>
        <span>{pct(clause.blast)}</span>
      </div>
    </li>
  );
}
