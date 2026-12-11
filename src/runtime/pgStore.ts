/**
 * The Store on PostgreSQL. Works with node-postgres (pg.Pool) in production and with PGlite in tests: both are adapted
 * to `Db` below. The budget reservation is one conditional UPDATE, so two simultaneous payments cannot both pass.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { BUDGET_REASON } from "./authoriser";
import { type AuthRequest, type ClearingEvent, type Decision, type OutboxRow, type ReserveMode, type Store } from "./types";

export type Tx = { query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }> };
export type Db = Tx & { tx<T>(fn: (t: Tx) => Promise<T>): Promise<T> };

export async function migrate(db: Db, file = resolve(process.env.MIGRATIONS_DIR ?? "db/migrations", "001_init.sql")) {
  for (const stmt of readFileSync(file, "utf8").split(/;\s*$/m).map((s) => s.trim()).filter(Boolean)) await db.query(stmt);
}

type AuthRow = { auth_id: string; outcome: "approve" | "decline"; receipt: boolean; reasons: Decision["reasons"]; policy_version: string; reserved_cents: string | number };
const toDecision = (r: AuthRow): Decision => ({ authId: r.auth_id, outcome: r.outcome, receipt: r.receipt, reasons: r.reasons,
  policyVersion: r.policy_version, reservedCents: Number(r.reserved_cents), replayed: false });

export class PgStore implements Store {
  constructor(private db: Db) {}

  async setBudget(team: string, month: string, limitCents: number) {
    await this.db.query(`INSERT INTO budgets (team_id, month, limit_cents) VALUES ($1, $2, $3)
      ON CONFLICT (team_id, month) DO UPDATE SET limit_cents = EXCLUDED.limit_cents`, [team, month, limitCents]);
  }
  async budget(team: string, month: string) {
    const r = await this.db.query<{ limit_cents: string; reserved_cents: string }>(`SELECT limit_cents, reserved_cents FROM budgets WHERE team_id = $1 AND month = $2`, [team, month]);
    return { limitCents: Number(r.rows[0]!.limit_cents), reservedCents: Number(r.rows[0]!.reserved_cents) };
  }
  async findDecision(authId: string) {
    const r = await this.db.query<AuthRow>(`SELECT * FROM authorisations WHERE auth_id = $1`, [authId]);
    return r.rows[0] ? toDecision(r.rows[0]) : undefined;
  }

  async record(req: AuthRequest, d: Omit<Decision, "reservedCents" | "replayed">, mode: ReserveMode): Promise<Decision> {
    return this.db.tx(async (t) => {
      let reserved = false;
      if (d.outcome === "approve") {
        if (mode === "atomic") {
          const r = await t.query(`UPDATE budgets SET reserved_cents = reserved_cents + $1
            WHERE team_id = $2 AND month = $3 AND reserved_cents + $1 <= limit_cents RETURNING reserved_cents`, [req.amountCents, req.team, req.month]);
          reserved = r.rows.length === 1;
        } else {
          // The bug this repository exists to rule out: read, decide in the application, then write.
          const r = await t.query<{ limit_cents: string; reserved_cents: string }>(`SELECT limit_cents, reserved_cents FROM budgets WHERE team_id = $1 AND month = $2`, [req.team, req.month]);
          const row = r.rows[0]!;
          reserved = Number(row.reserved_cents) + req.amountCents <= Number(row.limit_cents);
          if (reserved) await t.query(`UPDATE budgets SET reserved_cents = $1 WHERE team_id = $2 AND month = $3`, [Number(row.reserved_cents) + req.amountCents, req.team, req.month]);
        }
      }
      const approve = d.outcome === "approve" && reserved;
      const reasons = d.outcome === "approve" && !reserved ? [BUDGET_REASON] : d.reasons;
      const ins = await t.query<AuthRow>(`INSERT INTO authorisations (auth_id, team_id, month, amount_cents, outcome, receipt, reasons, policy_version, reserved_cents)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (auth_id) DO NOTHING RETURNING *`,
        [req.authId, req.team, req.month, req.amountCents, approve ? "approve" : "decline", d.receipt, JSON.stringify(reasons), d.policyVersion, approve ? req.amountCents : 0]);
      if (!ins.rows[0]) throw new Error(`authorisation ${req.authId} was decided concurrently; retry to read the stored decision`);
      await t.query(`INSERT INTO outbox (event_id, topic, key, payload) VALUES ($1, 'card.authorisation.decided', $2, $3)`,
        [`auth-${req.authId}`, req.team, JSON.stringify({ authId: req.authId, team: req.team, outcome: approve ? "approve" : "decline", amountCents: req.amountCents, reasons, policyVersion: d.policyVersion })]);
      return toDecision(ins.rows[0]);
    });
  }

  async settle(consumer: string, e: ClearingEvent) {
    return this.db.tx(async (t) => {
      const fresh = await t.query(`INSERT INTO processed_events (consumer, event_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING event_id`, [consumer, e.eventId]);
      if (!fresh.rows.length) return "duplicate" as const;
      const a = await t.query<{ team_id: string; month: string; outcome: string; reserved_cents: string; settled: boolean }>(
        `SELECT team_id, month, outcome, reserved_cents, settled FROM authorisations WHERE auth_id = $1 FOR UPDATE`, [e.authId]);
      const row = a.rows[0];
      if (!row) { await t.query(`DELETE FROM processed_events WHERE consumer = $1 AND event_id = $2`, [consumer, e.eventId]); return "unknown_auth" as const; }
      if (row.outcome === "approve" && !row.settled) {
        const delta = (e.kind === "clear" ? e.cents : 0) - Number(row.reserved_cents);
        await t.query(`UPDATE budgets SET reserved_cents = reserved_cents + $1 WHERE team_id = $2 AND month = $3`, [delta, row.team_id, row.month]);
        await t.query(`UPDATE authorisations SET settled = true WHERE auth_id = $1`, [e.authId]);
      }
      return "applied" as const;
    });
  }

  async unpublished(limit: number): Promise<OutboxRow[]> {
    const r = await this.db.query<{ id: string; event_id: string; topic: string; key: string; payload: unknown }>(
      `SELECT id, event_id, topic, key, payload FROM outbox WHERE published_at IS NULL ORDER BY id LIMIT $1`, [limit]);
    return r.rows.map((x) => ({ id: Number(x.id), eventId: x.event_id, topic: x.topic, key: x.key, payload: x.payload }));
  }
  async markPublished(ids: number[]) {
    if (ids.length) await this.db.query(`UPDATE outbox SET published_at = now() WHERE id = ANY($1::bigint[])`, [ids]);
  }
}
