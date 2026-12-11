/**
 * The Store in memory, with the same semantics as PostgreSQL for one request at a time.
 * `recordConcurrent` replays a group of simultaneous requests: "atomic" is the conditional UPDATE, "check_then_act" is
 * read-balance-then-write with every read landing before any write, the worst interleaving a race allows.
 */
import { BUDGET_REASON } from "./authoriser";
import { type AuthRequest, type ClearingEvent, type Decision, type OutboxRow, type ReserveMode, type Store } from "./types";

type Row = Decision & { team: string; month: string; amountCents: number; settled: boolean };

export class MemoryStore implements Store {
  budgets = new Map<string, { limitCents: number; reservedCents: number }>();
  auths = new Map<string, Row>();
  outbox: (OutboxRow & { published: boolean })[] = [];
  processed = new Set<string>();
  /** Money approved beyond a budget at the moment of authorisation: what a race lets through. */
  approvedOverBudgetCents = 0;
  private seq = 0;

  setBudget(team: string, month: string, limitCents: number) { this.budgets.set(`${team}|${month}`, { limitCents, reservedCents: 0 }); }
  async budget(team: string, month: string) { return { ...this.budgets.get(`${team}|${month}`)! }; }
  async findDecision(authId: string) {
    const r = this.auths.get(authId);
    return r ? { authId: r.authId, outcome: r.outcome, receipt: r.receipt, reasons: r.reasons, policyVersion: r.policyVersion, reservedCents: r.reservedCents, replayed: false } : undefined;
  }

  private write(req: AuthRequest, d: Omit<Decision, "reservedCents" | "replayed">, reserved: boolean): Decision {
    const b = this.budgets.get(`${req.team}|${req.month}`)!;
    const approve = d.outcome === "approve" && reserved;
    if (approve) {
      const room = Math.max(0, b.limitCents - b.reservedCents);
      this.approvedOverBudgetCents += Math.max(0, req.amountCents - room);
      b.reservedCents += req.amountCents;
    }
    const out: Decision = { ...d, outcome: approve ? "approve" : "decline", reasons: d.outcome === "approve" && !reserved ? [BUDGET_REASON] : d.reasons,
      reservedCents: approve ? req.amountCents : 0, replayed: false };
    this.auths.set(req.authId, { ...out, team: req.team, month: req.month, amountCents: req.amountCents, settled: false });
    this.outbox.push({ id: ++this.seq, eventId: `auth-${req.authId}`, topic: "card.authorisation.decided", key: req.team, published: false,
      payload: { authId: req.authId, team: req.team, outcome: out.outcome, amountCents: req.amountCents, reasons: out.reasons, policyVersion: out.policyVersion } });
    return out;
  }

  async record(req: AuthRequest, d: Omit<Decision, "reservedCents" | "replayed">, mode: ReserveMode) {
    return (await this.recordConcurrent([[req, d]], mode))[0]!;
  }

  async recordConcurrent(group: [AuthRequest, Omit<Decision, "reservedCents" | "replayed">][], mode: ReserveMode): Promise<Decision[]> {
    if (mode === "atomic") {
      return group.map(([req, d]) => {
        const b = this.budgets.get(`${req.team}|${req.month}`)!;
        return this.write(req, d, b.reservedCents + req.amountCents <= b.limitCents);
      });
    }
    // check_then_act: everyone reads the balance first, then everyone writes.
    const seen = group.map(([req]) => { const b = this.budgets.get(`${req.team}|${req.month}`)!; return b.limitCents - b.reservedCents; });
    return group.map(([req, d], i) => this.write(req, d, req.amountCents <= seen[i]!));
  }

  async settle(consumer: string, e: ClearingEvent) {
    const key = `${consumer}|${e.eventId}`;
    if (this.processed.has(key)) return "duplicate" as const;
    const a = this.auths.get(e.authId);
    if (!a) return "unknown_auth" as const;
    this.processed.add(key);
    if (a.outcome === "approve" && !a.settled) {
      const b = this.budgets.get(`${a.team}|${a.month}`)!;
      b.reservedCents += (e.kind === "clear" ? e.cents : 0) - a.reservedCents;
      a.settled = true;
    }
    return "applied" as const;
  }

  async unpublished(limit: number) { return this.outbox.filter((o) => !o.published).slice(0, limit); }
  async markPublished(ids: number[]) { for (const o of this.outbox) if (ids.includes(o.id)) o.published = true; }
}
