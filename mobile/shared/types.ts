import type { Category, Country, Role, Rule } from "../../src/policy/dsl";

export type Reason = { ruleId: string; clause: string; text: string; clauseText: string };
export type PaymentView = { id: string; at: number; category: Category; country: Country; amountCents: number; outcome: "approve" | "decline"; receipt: boolean; reasons: Reason[] };
export type EmployeeData = { name: string; role: Role; team: string; rules: Rule[]; payments: PaymentView[]; clauses: { id: string; text: string }[] };
