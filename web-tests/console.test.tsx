import { render, screen, within } from "@testing-library/react";
import { vi } from "vitest";
import { ClauseRow } from "@/features/policy/ClauseRow";
import { ResultsSection } from "@/features/results/ResultsSection";
import { PolicyReview } from "@/features/policy/PolicyReview";
import { ruleText } from "@/shared/format";

test("a clause shows its rules in words and who caught its mistake", () => {
  render(<ol><ClauseRow index={0} clause={{ id: "C2", text: "Client entertainment for Sales only, up to €162.", drafted: ["scope_dropped"], afterTests: ["scope_dropped"], afterCrossCheck: [],
    rules: [{ id: "C2.limit", clause: "C2", kind: "txn_limit", category: "client_entertainment", maxCents: 16200, scope: { roles: ["sales"] } }], blast: 0.12 }} /></ol>);
  expect(screen.getByText("client entertainment up to €162 per payment (only sales)")).toBeTruthy();
  expect(screen.getByText(/Mistake caught by the cross-check: who it applies to was dropped/)).toBeTruthy();
  expect(screen.getByText("12.0%")).toBeTruthy();
});

test("rule text covers every rule kind", () => {
  expect(ruleText({ id: "a", clause: "C1", kind: "per_diem", category: "meals", scope: {}, byCountry: { DE: 6100 } })).toBe("meals per day: DE €61");
  expect(ruleText({ id: "b", clause: "C8", kind: "weekdays_only", category: "fuel", scope: {} })).toBe("fuel on weekdays only");
});

test("policy and results show an error with retry, then an empty state", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404 }));
  render(<PolicyReview />);
  const alert = await screen.findByRole("alert");
  expect(within(alert).getByText("The policy did not load")).toBeTruthy();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));
  render(<ResultsSection />);
  expect(await screen.findByText("No results yet")).toBeTruthy();
  vi.unstubAllGlobals();
});
