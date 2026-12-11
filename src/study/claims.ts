/** Claims as data, checked by code. A failed claim is reported, never rewritten. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export type Claim = { text: string; all: [string, string, number | string][] };
export type Checked = { name: string; text: string; held: boolean; parts: { lhs: number; op: string; rhs: number; ok: boolean }[] };

const OPS: Record<string, (a: number, b: number) => boolean> = { ">=": (a, b) => a >= b, "<=": (a, b) => a <= b, ">": (a, b) => a > b, "<": (a, b) => a < b, "==": (a, b) => a === b };

export function get(results: unknown, path: string): number {
  let x: unknown = results;
  for (const p of path.split(".")) x = Array.isArray(x) ? x[Number(p)] : (x as Record<string, unknown>)[p];
  if (typeof x !== "number") throw new Error(`${path} is not a number`);
  return x;
}

/** A number, a path, or "path * k" / "path + k" / "path - k". `len_seeds` is the number of seeds. */
export function value(results: { seeds: number[] }, expr: number | string): number {
  if (typeof expr === "number") return expr;
  const [left, op, right] = expr.split(" ");
  const term = (t: string) => (t === "len_seeds" ? results.seeds.length : /^[\d.]+$/.test(t) ? Number(t) : get(results, t));
  if (!op) return term(left!);
  const a = term(left!), b = term(right!);
  return op === "*" ? a * b : op === "+" ? a + b : a - b;
}

export function loadClaims(file = "configs/claims.json"): Record<string, Claim> {
  return JSON.parse(readFileSync(file, "utf8"));
}

export function check(results: { seeds: number[] }, claims = loadClaims()): Checked[] {
  return Object.entries(claims).map(([name, c]) => {
    const parts = c.all.map(([l, op, r]) => {
      const lhs = value(results, l), rhs = value(results, r);
      return { lhs: Math.round(lhs * 1e4) / 1e4, op, rhs: Math.round(rhs * 1e4) / 1e4, ok: OPS[op]!(lhs, rhs) };
    });
    return { name, text: c.text, held: parts.every((p) => p.ok), parts };
  });
}

export const digest = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 16);
