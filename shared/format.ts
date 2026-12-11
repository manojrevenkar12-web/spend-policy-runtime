import type { Rule } from "@/src/policy/dsl";

export const pct = (x: number, d = 1) => `${(100 * x).toFixed(d)}%`;
export const eur = (cents: number) => `€${(cents / 100).toLocaleString("en-GB", { maximumFractionDigits: 2, minimumFractionDigits: cents % 100 ? 2 : 0 })}`;
export const eurWhole = (x: number) => `€${Math.round(x).toLocaleString("en-GB")}`;
export const words = (s: string) => s.replaceAll("_", " ");
const roles = (r: Rule) => (r.scope?.roles ? `only ${r.scope.roles.join(", ")}` : r.scope?.exceptRoles ? `not ${r.scope.exceptRoles.join(", ")}` : "everyone");

/** A rule in plain words, the way a finance person would check it against the clause. */
export function ruleText(r: Rule): string {
  switch (r.kind) {
    case "txn_limit": return `${words(r.category)} up to ${eur(r.maxCents)} per payment (${roles(r)})`;
    case "per_diem": return `${words(r.category)} per day: ${Object.entries(r.byCountry).map(([c, v]) => `${c} ${eur(v)}`).join(", ")}`;
    case "block_category": return `block ${r.categories.map(words).join(", ")} (${roles(r)})`;
    case "needs_approval": return `${words(r.category)} over ${eur(r.aboveCents)} needs an approved request (${roles(r)})`;
    case "receipt_required": return `receipt needed over ${eur(r.aboveCents)}`;
    case "weekdays_only": return `${words(r.category)} on weekdays only`;
  }
}

export const MISTAKE: Record<string, string> = {
  amount_misread: "amount misread", currency_ignored: "pounds read as euros", scope_dropped: "who it applies to was dropped",
  exception_missed: "exception missed", hallucinated_rule: "invented an extra rule",
};
