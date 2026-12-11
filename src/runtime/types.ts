import { type Payment, type Reason } from "../policy/evaluate";

export type AuthRequest = Payment & { authId: string; team: string; month: string };
export type Decision = {
  authId: string; outcome: "approve" | "decline"; receipt: boolean; reasons: Reason[];
  policyVersion: string; reservedCents: number; replayed: boolean;
};
export type ClearingEvent = { eventId: string; authId: string } & ({ kind: "clear"; cents: number } | { kind: "reverse" });
export type OutboxRow = { id: number; eventId: string; topic: string; key: string; payload: unknown };
export type ReserveMode = "atomic" | "check_then_act";

/** What the authoriser needs from storage. PostgreSQL in production; memory for the study and unit tests. */
export interface Store {
  findDecision(authId: string): Promise<Decision | undefined>;
  /** In one transaction: reserve budget (if approving), record the decision, and write its outbox event. */
  record(req: AuthRequest, d: Omit<Decision, "reservedCents" | "replayed">, mode: ReserveMode): Promise<Decision>;
  settle(consumer: string, e: ClearingEvent): Promise<"applied" | "duplicate" | "unknown_auth">;
  unpublished(limit: number): Promise<OutboxRow[]>;
  markPublished(ids: number[]): Promise<void>;
  budget(team: string, month: string): Promise<{ limitCents: number; reservedCents: number }>;
}
