/** The decision for one card payment against a policy. Pure: same rules and payment, same answer. */
import { type Category, type Country, inScope, type Role, type Rule } from "./dsl";

export type Payment = {
  amountCents: number; // in EUR at the authorisation's FX rate
  category: Category;
  country: Country;
  role: Role;
  weekday: number; // 0 = Monday … 6 = Sunday
  preApproved: boolean; // an approved spend request exists for this payment
};
export type Reason = { ruleId: string; clause: string; text: string };
export type Verdict = { outcome: "approve" | "decline"; receipt: boolean; reasons: Reason[] };

const eur = (c: number) => `€${(c / 100).toFixed(2)}`;

export function evaluate(rules: Rule[], p: Payment): Verdict {
  const reasons: Reason[] = [];
  let receipt = false;
  const decline = (r: Rule, text: string) => reasons.push({ ruleId: r.id, clause: r.clause, text });
  for (const r of rules) {
    if (!inScope(r, p.role)) continue;
    switch (r.kind) {
      case "block_category":
        if (r.categories.includes(p.category)) decline(r, `${p.category.replaceAll("_", " ")} is not allowed on company cards`);
        break;
      case "txn_limit":
        if (r.category === p.category && p.amountCents > r.maxCents) decline(r, `${eur(p.amountCents)} is over the ${eur(r.maxCents)} limit for ${p.category.replaceAll("_", " ")}`);
        break;
      case "per_diem": {
        const cap = r.byCountry[p.country];
        if (r.category === p.category && cap !== undefined && p.amountCents > cap) decline(r, `${eur(p.amountCents)} is over the ${eur(cap)} daily allowance in ${p.country}`);
        break;
      }
      case "needs_approval":
        if (r.category === p.category && p.amountCents > r.aboveCents && !p.preApproved) decline(r, `${p.category.replaceAll("_", " ")} over ${eur(r.aboveCents)} needs an approved request first`);
        break;
      case "weekdays_only":
        if (r.category === p.category && p.weekday >= 5) decline(r, `${p.category.replaceAll("_", " ")} is for weekdays only`);
        break;
      case "receipt_required":
        if (p.amountCents > r.aboveCents) receipt = true;
        break;
    }
  }
  return { outcome: reasons.length ? "decline" : "approve", receipt, reasons };
}
