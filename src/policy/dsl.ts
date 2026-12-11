/**
 * The spend-rule language. Rules are data: a model may draft them, but only code evaluates them.
 * Money is integer euro cents. Every rule points back to the clause of the written policy it implements.
 */
import { z } from "zod";

export const CATEGORIES = ["meals", "client_entertainment", "hotel", "air", "ground_transport", "fuel", "software", "office_supplies",
  "training", "gambling", "cash_withdrawal", "alcohol_retail"] as const;
export const ROLES = ["employee", "engineer", "sales", "manager", "executive"] as const;
export const COUNTRIES = ["DE", "GB", "FR", "BG", "US", "ES"] as const;
export type Category = (typeof CATEGORIES)[number];
export type Role = (typeof ROLES)[number];
export type Country = (typeof COUNTRIES)[number];

const Scope = z.object({
  roles: z.array(z.enum(ROLES)).optional(), // only these roles; absent = everyone
  exceptRoles: z.array(z.enum(ROLES)).optional(), // everyone but these
});

const Base = { id: z.string(), clause: z.string(), scope: Scope.default({}) };

export const Rule = z.discriminatedUnion("kind", [
  z.object({ ...Base, kind: z.literal("txn_limit"), category: z.enum(CATEGORIES), maxCents: z.number().int().positive() }),
  z.object({ ...Base, kind: z.literal("per_diem"), category: z.enum(CATEGORIES), byCountry: z.record(z.string(), z.number().int().positive()) }),
  z.object({ ...Base, kind: z.literal("block_category"), categories: z.array(z.enum(CATEGORIES)).min(1) }),
  z.object({ ...Base, kind: z.literal("needs_approval"), category: z.enum(CATEGORIES), aboveCents: z.number().int().nonnegative() }),
  z.object({ ...Base, kind: z.literal("receipt_required"), aboveCents: z.number().int().nonnegative() }),
  z.object({ ...Base, kind: z.literal("weekdays_only"), category: z.enum(CATEGORIES) }),
]);
export type Rule = z.infer<typeof Rule>;
export const Policy = z.object({ version: z.string(), rules: z.array(Rule) });
export type Policy = z.infer<typeof Policy>;

export function inScope(rule: Rule, role: Role): boolean {
  const s = rule.scope ?? {};
  if (s.roles && !s.roles.includes(role)) return false;
  if (s.exceptRoles && s.exceptRoles.includes(role)) return false;
  return true;
}

/** Parse untrusted (model-drafted) rules. Anything that does not fit the schema is rejected, never coerced. */
export function parseRules(raw: unknown): { ok: Rule[]; rejected: { input: unknown; error: string }[] } {
  const ok: Rule[] = [], rejected: { input: unknown; error: string }[] = [];
  for (const r of Array.isArray(raw) ? raw : []) {
    const p = Rule.safeParse(r);
    if (p.success) ok.push(p.data);
    else rejected.push({ input: r, error: p.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
  }
  return { ok, rejected };
}
