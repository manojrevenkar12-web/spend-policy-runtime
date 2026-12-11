/**
 * Keyed randomness: a draw is a pure function of its keys, never of call order.
 * Two designs that meet the same authorisation see the same luck and differ only in what they do with it.
 */
import { createHash } from "node:crypto";

export function u(...keys: (string | number)[]): number {
  const h = createHash("sha256").update(keys.join("|")).digest();
  return h.readUInt32BE(0) / 2 ** 32;
}
export const pick = <T>(xs: readonly T[], ...keys: (string | number)[]): T => xs[Math.floor(u(...keys) * xs.length)]!;
export const int = (lo: number, hi: number, ...keys: (string | number)[]) => lo + Math.floor(u(...keys) * (hi - lo + 1));
export function normal(...keys: (string | number)[]): number {
  const a = Math.max(u(...keys, "n1"), 1e-12), b = u(...keys, "n2");
  return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b);
}
export const lognormal = (median: number, sigma: number, ...keys: (string | number)[]) => median * Math.exp(sigma * normal(...keys));
