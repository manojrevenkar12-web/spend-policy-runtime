/** Decide one card authorisation: idempotent, policy first, then the budget, then one transaction for decision + event. */
import { evaluate } from "../policy/evaluate";
import { type Rule } from "../policy/dsl";
import { type AuthRequest, type Decision, type ReserveMode, type Store } from "./types";

export type ActivePolicy = { version: string; rules: Rule[] };

export class Authoriser {
  constructor(private store: Store, private policy: () => ActivePolicy, private mode: ReserveMode = "atomic") {}

  async decide(req: AuthRequest): Promise<Decision> {
    const seen = await this.store.findDecision(req.authId);
    if (seen) return { ...seen, replayed: true };
    const p = this.policy();
    const v = evaluate(p.rules, req);
    return this.store.record(req, { authId: req.authId, outcome: v.outcome, receipt: v.receipt, reasons: v.reasons, policyVersion: p.version }, this.mode);
  }
}

export const BUDGET_REASON = { ruleId: "budget", clause: "budget", text: "the team's monthly card budget is used up" };
