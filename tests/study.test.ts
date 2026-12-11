import { describe, expect, it } from "vitest";
import { check } from "../src/study/claims";
import { runSeed } from "../src/study/run";

describe("study", () => {
  it("runs one company deterministically, and every design decides every payment", async () => {
    const [a, b] = [await runSeed(21), await runSeed(21)];
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    for (const d of Object.values(a.designs)) expect(d.correct).toHaveLength(a.payments);
  });
  it("a claim that misses is reported as failed", () => {
    const r = { seeds: [1], designs: { x: { y: 3 } } };
    const out = check(r, { bad: { text: "", all: [["designs.x.y", ">", 5]] }, good: { text: "", all: [["designs.x.y", "==", "designs.x.y * 1"]] } });
    expect(out.map((c) => c.held)).toEqual([false, true]);
  });
});
