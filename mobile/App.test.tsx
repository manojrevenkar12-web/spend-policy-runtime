import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "./App";
import { PaymentsScreen } from "./features/payments/PaymentsScreen";
import type { EmployeeData } from "./shared/types";

const me: EmployeeData = {
  name: "Mila", role: "engineer", team: "team-1",
  clauses: [{ id: "C9", text: "Taxis and other ground transport up to €97 a ride." }, { id: "C7", text: "Keep a receipt for anything over €35." }],
  rules: [
    { id: "C9.limit", clause: "C9", kind: "txn_limit", category: "ground_transport", maxCents: 9700, scope: {} },
    { id: "C7.receipt", clause: "C7", kind: "receipt_required", aboveCents: 3500, scope: {} },
  ],
  payments: [
    { id: "p1", at: 0, category: "ground_transport", country: "DE", amountCents: 12000, outcome: "decline", receipt: true,
      reasons: [{ ruleId: "C9.limit", clause: "C9", text: "€120.00 is over the €97.00 limit for ground transport", clauseText: "Taxis and other ground transport up to €97 a ride." }] },
    { id: "p2", at: 1, category: "meals", country: "DE", amountCents: 4000, outcome: "approve", receipt: true, reasons: [] },
  ],
};

test("shows a skeleton, then answers 'can I spend this?' with the policy's own words", async () => {
  render(<App load={async () => me} />);
  expect(screen.getByLabelText("Loading your card rules")).toBeTruthy();
  await waitFor(() => expect(screen.getByText("Can I spend this?")).toBeTruthy());
  fireEvent.click(screen.getByText("Ground transport"));
  fireEvent.change(screen.getByLabelText("Amount in euros"), { target: { value: "120" } });
  expect(screen.getByText("No, this would be declined")).toBeTruthy();
  expect(screen.getByText("“Taxis and other ground transport up to €97 a ride.”")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Amount in euros"), { target: { value: "40" } });
  expect(screen.getByText("Yes, this is within policy")).toBeTruthy();
  expect(screen.getByText(/Keep the receipt/)).toBeTruthy();
});

test("asks for a usable amount instead of guessing", async () => {
  render(<App load={async () => me} />);
  await waitFor(() => screen.getByText("Can I spend this?"));
  fireEvent.change(screen.getByLabelText("Amount in euros"), { target: { value: "abc" } });
  expect(screen.getByText("Enter an amount, for example 42.50.")).toBeTruthy();
});

test("an error offers a retry that loads again", async () => {
  let calls = 0;
  const load = async () => { calls++; if (calls === 1) throw new Error("offline"); return me; };
  render(<App load={load} />);
  await waitFor(() => expect(screen.getByText("Your card rules did not load")).toBeTruthy());
  fireEvent.click(screen.getByText("Try again"));
  await waitFor(() => expect(screen.getByText("Can I spend this?")).toBeTruthy());
});

test("payments explain declines and flag missing receipts; an empty list says what to expect", () => {
  const { unmount } = render(<PaymentsScreen payments={me.payments} />);
  expect(screen.getByText(/Declined: €120.00 is over/)).toBeTruthy();
  expect(screen.getByText("Receipt needed")).toBeTruthy();
  unmount();
  render(<PaymentsScreen payments={[]} />);
  expect(screen.getByText("No card payments yet")).toBeTruthy();
});
