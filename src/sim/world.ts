/** A company for one seed: people, teams and budgets, and a month of card payments, including team bursts. */
import { type Category, type Country, type Role, ROLES } from "../policy/dsl";
import { int, lognormal, pick, u } from "./keyed";

export type Employee = { id: string; role: Role; team: string; home: Country };
export type Auth = {
  id: string; at: number; // ms since month start
  employee: string; team: string; role: Role;
  category: Category; country: Country; weekday: number; amountCents: number; preApproved: boolean;
  burst?: string; // payments in the same burst hit the same budget within the burst window
  clearing: { kind: "clear"; cents: number } | { kind: "reverse" };
};
export type World = { seed: number; employees: Employee[]; teams: string[]; budgets: Record<string, number>; auths: Auth[] };

// Typical spend per category (median EUR, spread) and who buys it.
const CAT: Record<Category, { median: number; sigma: number }> = {
  meals: { median: 21, sigma: 0.45 }, client_entertainment: { median: 95, sigma: 0.4 }, hotel: { median: 112, sigma: 0.25 },
  air: { median: 260, sigma: 0.45 }, ground_transport: { median: 24, sigma: 0.55 }, fuel: { median: 62, sigma: 0.3 },
  software: { median: 22, sigma: 0.7 }, office_supplies: { median: 42, sigma: 0.6 }, training: { median: 280, sigma: 0.5 },
  gambling: { median: 40, sigma: 0.6 }, cash_withdrawal: { median: 100, sigma: 0.4 }, alcohol_retail: { median: 45, sigma: 0.5 },
};
const MIX: Record<Role, [Category, number][]> = {
  employee: [["meals", 5], ["ground_transport", 2], ["office_supplies", 2], ["software", 1], ["training", 0.5], ["hotel", 1], ["air", 0.6], ["fuel", 1], ["client_entertainment", 0.3]],
  engineer: [["meals", 4], ["software", 3], ["ground_transport", 1], ["training", 0.8], ["hotel", 0.8], ["air", 0.5], ["office_supplies", 1], ["client_entertainment", 0.2]],
  sales: [["meals", 5], ["client_entertainment", 3], ["hotel", 2.5], ["air", 1.5], ["ground_transport", 3], ["fuel", 2], ["software", 0.4]],
  manager: [["meals", 4], ["client_entertainment", 1.5], ["hotel", 1.5], ["air", 1], ["training", 0.8], ["software", 0.8], ["ground_transport", 1.5]],
  executive: [["meals", 3], ["client_entertainment", 2], ["hotel", 2], ["air", 2], ["ground_transport", 2]],
};
const ABROAD: Country[] = ["GB", "FR", "ES", "BG", "US"];

type Cfg = {
  employees: number; teams: number; days: number; role_mix: Record<Role, number>; payments_per_employee: { median: number; sigma: number };
  trip_share: number; team_budget_cover: number; bursts_per_team: number; burst_size: [number, number]; burst_window_ms: number;
  pre_approval_rate: number; out_of_bounds_rate: number;
  clearing: { tip_categories: string[]; tip_max: number; fx_drift: number; reversal_rate: number };
};

function weighted<T>(xs: [T, number][], ...k: (string | number)[]): T {
  const total = xs.reduce((s, [, w]) => s + w, 0);
  let r = u(...k) * total;
  for (const [x, w] of xs) if ((r -= w) < 0) return x;
  return xs[xs.length - 1]![0];
}

export function buildWorld(cfg: Cfg, seed: number, month = "this"): World {
  const teams = Array.from({ length: cfg.teams }, (_, i) => `team-${i + 1}`);
  const employees: Employee[] = Array.from({ length: cfg.employees }, (_, i) => ({
    id: `e${i + 1}`, team: pick(teams, seed, "team", i),
    role: weighted(ROLES.map((r) => [r, cfg.role_mix[r]] as [Role, number]), seed, "role", i), home: "DE" as Country,
  }));
  const auths: Auth[] = [];
  const dayMs = 86_400_000, monthMs = cfg.days * dayMs;
  const mk = (id: string, e: Employee, cat: Category, at: number, country: Country, amountEur: number, burst?: string): Auth => {
    const k = [seed, month, id];
    const tip = cfg.clearing.tip_categories.includes(cat) ? u(...k, "tip") * cfg.clearing.tip_max : 0;
    const drift = (u(...k, "fx") * 2 - 1) * (country === "DE" ? 0 : cfg.clearing.fx_drift);
    const cents = Math.max(100, Math.round(amountEur * 100));
    return {
      id: `${month}-${seed}-${id}`, at, employee: e.id, team: e.team, role: e.role, category: cat, country,
      weekday: Math.floor(at / dayMs) % 7, amountCents: cents, preApproved: u(...k, "pre") < cfg.pre_approval_rate, burst,
      clearing: u(...k, "rev") < cfg.clearing.reversal_rate ? { kind: "reverse" } : { kind: "clear", cents: Math.round(cents * (1 + tip + drift)) },
    };
  };
  for (const e of employees) {
    const n = Math.max(1, Math.round(lognormal(cfg.payments_per_employee.median, cfg.payments_per_employee.sigma, seed, month, "n", e.id)));
    const onTrip = u(seed, month, "trip", e.id) < cfg.trip_share;
    const tripCountry = pick(ABROAD, seed, month, "tripc", e.id);
    for (let j = 0; j < n; j++) {
      const k = [seed, month, e.id, j];
      let cat = weighted(MIX[e.role], ...k, "cat");
      if (u(...k, "oob") < cfg.out_of_bounds_rate) cat = pick(["gambling", "cash_withdrawal", "alcohol_retail"] as Category[], ...k, "oobc");
      const at = Math.floor(u(...k, "at") * monthMs);
      const travel = ["hotel", "meals", "ground_transport", "client_entertainment"].includes(cat) && onTrip && u(...k, "abroad") < 0.6;
      const country = travel ? tripCountry : "DE";
      auths.push(mk(`${e.id}-${j}`, e, cat, at, country, lognormal(CAT[cat].median, CAT[cat].sigma, ...k, "amt")));
    }
  }
  // Team bursts near month end: a team dinner, an offsite, a conference block booking. Same budget, same second.
  for (const t of teams) {
    const members = employees.filter((e) => e.team === t);
    for (let b = 0; b < cfg.bursts_per_team && members.length; b++) {
      const k = [seed, month, "burst", t, b];
      const start = Math.floor((0.75 + 0.24 * u(...k, "at")) * monthMs);
      const cat = pick(["meals", "hotel", "training", "client_entertainment"] as Category[], ...k, "cat");
      const size = int(cfg.burst_size[0], cfg.burst_size[1], ...k, "size");
      for (let j = 0; j < size; j++) {
        const e = members[Math.floor(u(...k, "who", j) * members.length)]!;
        auths.push(mk(`burst-${t}-${b}-${j}`, e, cat, start + Math.floor(u(...k, "dt", j) * cfg.burst_window_ms), "DE",
          lognormal(CAT[cat].median, CAT[cat].sigma * 0.5, ...k, "amt", j), `${t}-${b}`));
      }
    }
  }
  auths.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  // Budgets: a share of what each team would spend in a typical month, so some teams run out.
  const budgets: Record<string, number> = {};
  for (const t of teams) {
    const expected = auths.filter((a) => a.team === t).reduce((s, a) => s + a.amountCents, 0);
    budgets[t] = Math.round(expected * cfg.team_budget_cover * (0.85 + 0.3 * u(seed, month, "budget", t)));
  }
  return { seed, employees, teams, budgets, auths };
}
