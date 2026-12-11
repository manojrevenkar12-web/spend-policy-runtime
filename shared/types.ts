import type { Rule } from "@/src/policy/dsl";

export type ClauseView = { id: string; text: string; drafted: string[]; afterTests: string[]; afterCrossCheck: string[]; rules: Rule[]; blast: number };
export type PolicyView = { company: string; version: string; clauses: ClauseView[];
  gates: { drafted: number; testsWritten: number; testsFailedFirst: number; fixedByModel: number; fixedByPerson: number; probes: number; disagreements: number; residual: number } };
export type DesignRow = { label: string; decision_accuracy: number; out_of_policy_eur_per_company_month: number; false_decline_rate: number; budget_declines: number;
  budget_overrun_eur: number; lost_events: number; double_applied: number; p99_ms: number; llm_eur_per_month: number; person_touches_per_policy: number };
export type Claim = { name: string; text: string; held: boolean };
export type Results = { seeds: number[]; payments: number; designs: Record<string, DesignRow>; claims: Claim[] };
export type ResultsFile = { dev?: Results; heldout?: Results };
