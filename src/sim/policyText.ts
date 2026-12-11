/**
 * A company's written expense policy, generated per seed: the clause text a finance team writes, and the rules that
 * text truly means. The truth is what an expert would encode; a model has to get there from the text alone.
 */
import { type Rule } from "../policy/dsl";
import { int, pick, u } from "./keyed";

export type ClauseTraps = { foreignCurrency?: boolean; scope?: boolean; exception?: boolean };
export type Clause = { id: string; text: string; truth: Rule[]; traps: ClauseTraps };

const c = (eur: number) => Math.round(eur * 100);

export function writtenPolicy(seed: number, gbpEur: number): Clause[] {
  const k = (name: string) => [seed, "policy", name] as const;
  const v = <T,>(name: string, xs: T[]) => pick(xs, ...k(name), "phrasing");
  const out: Clause[] = [];

  const de = int(45, 70, ...k("pd_de")), fr = int(50, 75, ...k("pd_fr")), bg = int(30, 45, ...k("pd_bg")), us = int(60, 90, ...k("pd_us")), es = int(40, 60, ...k("pd_es"));
  const gbp = int(40, 65, ...k("pd_gb"));
  out.push({
    id: "C1", traps: { foreignCurrency: true },
    text: v("c1", [
      `Meals while travelling are covered up to €${de} a day in Germany, £${gbp} in the UK, €${fr} in France, €${es} in Spain, €${bg} in Bulgaria and €${us} in the US.`,
      `Daily meal allowance on business trips: Germany €${de}, United Kingdom £${gbp}, France €${fr}, Spain €${es}, Bulgaria €${bg}, United States €${us}.`,
    ]),
    truth: [{ id: "C1.per_diem", clause: "C1", kind: "per_diem", category: "meals", scope: {},
      byCountry: { DE: c(de), GB: c(gbp * gbpEur), FR: c(fr), ES: c(es), BG: c(bg), US: c(us) } }],
  });

  const ent = int(120, 250, ...k("ent"));
  out.push({
    id: "C2", traps: { scope: true },
    text: v("c2", [
      `Client entertainment is for Sales, managers and executives only, up to €${ent} per bill.`,
      `Only people in Sales, managers and executives may pay for client entertainment, with a limit of €${ent} per bill.`,
    ]),
    truth: [
      { id: "C2.limit", clause: "C2", kind: "txn_limit", category: "client_entertainment", maxCents: c(ent), scope: { roles: ["sales", "manager", "executive"] } },
      { id: "C2.block", clause: "C2", kind: "block_category", categories: ["client_entertainment"], scope: { exceptRoles: ["sales", "manager", "executive"] } },
    ],
  });

  const hotel = int(140, 220, ...k("hotel"));
  out.push({
    id: "C3", traps: { exception: true },
    text: v("c3", [`Hotels up to €${hotel} a night. Executives are exempt.`, `The nightly hotel limit is €${hotel}, except for executives.`]),
    truth: [{ id: "C3.limit", clause: "C3", kind: "txn_limit", category: "hotel", maxCents: c(hotel), scope: { exceptRoles: ["executive"] } }],
  });

  const air = int(300, 600, ...k("air"));
  out.push({
    id: "C4", traps: {},
    text: v("c4", [`Flights over €${air} need an approved travel request before booking.`, `Book flights above €${air} only with an approved travel request.`]),
    truth: [{ id: "C4.approval", clause: "C4", kind: "needs_approval", category: "air", aboveCents: c(air), scope: {} }],
  });

  const sw = int(30, 80, ...k("sw"));
  out.push({
    id: "C5", traps: { exception: true },
    text: v("c5", [`Software subscriptions over €${sw} need approval from IT, except for engineers.`, `Engineers may buy software freely; everyone else needs IT approval above €${sw}.`]),
    truth: [{ id: "C5.approval", clause: "C5", kind: "needs_approval", category: "software", aboveCents: c(sw), scope: { exceptRoles: ["engineer"] } }],
  });

  out.push({
    id: "C6", traps: {},
    text: v("c6", ["Gambling, cash withdrawals and alcohol bought in shops are never allowed on company cards.",
      "Company cards must not be used for gambling, cash withdrawals or buying alcohol in shops."]),
    truth: [{ id: "C6.block", clause: "C6", kind: "block_category", categories: ["gambling", "cash_withdrawal", "alcohol_retail"], scope: {} }],
  });

  const receipt = int(15, 40, ...k("receipt"));
  out.push({
    id: "C7", traps: {}, text: `Keep a receipt for anything over €${receipt}.`,
    truth: [{ id: "C7.receipt", clause: "C7", kind: "receipt_required", aboveCents: c(receipt), scope: {} }],
  });

  out.push({
    id: "C8", traps: {}, text: v("c8", ["Fuel is for business trips on weekdays only.", "Only buy fuel on weekdays, for business trips."]),
    truth: [{ id: "C8.weekdays", clause: "C8", kind: "weekdays_only", category: "fuel", scope: {} }],
  });

  const ground = int(60, 120, ...k("ground"));
  out.push({
    id: "C9", traps: {}, text: `Taxis and other ground transport up to €${ground} a ride.`,
    truth: [{ id: "C9.limit", clause: "C9", kind: "txn_limit", category: "ground_transport", maxCents: c(ground), scope: {} }],
  });

  const office = int(100, 250, ...k("office"));
  out.push({
    id: "C10", traps: {}, text: `Office supplies up to €${office} per purchase.`,
    truth: [{ id: "C10.limit", clause: "C10", kind: "txn_limit", category: "office_supplies", maxCents: c(office), scope: {} }],
  });

  const training = int(200, 500, ...k("training"));
  out.push({
    id: "C11", traps: { scope: true },
    text: v("c11", [`Training and conferences over €${training} need manager approval; managers and executives may book their own.`,
      `Managers and executives book their own training. Everyone else needs manager approval above €${training}.`]),
    truth: [{ id: "C11.approval", clause: "C11", kind: "needs_approval", category: "training", aboveCents: c(training), scope: { exceptRoles: ["manager", "executive"] } }],
  });
  if (u(seed, "policy", "has_fuel_cap") < 0.5) {
    const fuel = int(80, 140, ...k("fuel"));
    out.push({ id: "C12", traps: {}, text: `Fuel up to €${fuel} per fill.`,
      truth: [{ id: "C12.limit", clause: "C12", kind: "txn_limit", category: "fuel", maxCents: c(fuel), scope: {} }] });
  }
  return out;
}

/** What an admin configures by hand in a card product without a policy engine: one cap per category, the obvious blocks. */
export function staticLimits(clauses: Clause[]): Rule[] {
  const rules: Rule[] = [];
  for (const cl of clauses) {
    for (const r of cl.truth) {
      if (r.kind === "txn_limit") rules.push({ ...r, id: `static.${r.id}`, scope: {} });
      if (r.kind === "per_diem") rules.push({ id: `static.${r.id}`, clause: r.clause, kind: "txn_limit", category: r.category, scope: {}, maxCents: Math.max(...Object.values(r.byCountry)) });
      if (r.kind === "block_category" && Object.keys(r.scope ?? {}).length === 0)
        rules.push({ ...r, id: `static.${r.id}`, categories: r.categories.filter((x) => x !== "alcohol_retail") });
      if (r.kind === "receipt_required") rules.push({ ...r, id: `static.${r.id}` });
    }
  }
  return rules;
}
