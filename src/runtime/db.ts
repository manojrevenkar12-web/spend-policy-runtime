/** Adapters from node-postgres and PGlite to the small `Db` interface the store uses. */
import type { Pool } from "pg";
import type { PGlite } from "@electric-sql/pglite";
import { type Db, type Tx } from "./pgStore";

export function fromPool(pool: Pool): Db {
  return {
    query: (sql, params) => pool.query(sql, params as unknown[]) as never,
    async tx(fn) {
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        const out = await fn({ query: (s, p) => c.query(s, p as unknown[]) as never });
        await c.query("COMMIT");
        return out;
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
    },
  };
}

export function fromPGlite(pg: PGlite): Db {
  return {
    query: (sql, params) => pg.query(sql, params as unknown[]) as never,
    tx: (fn) => pg.transaction((t) => fn({ query: (s, p) => t.query(s, p as unknown[]) as never } as Tx)),
  };
}
