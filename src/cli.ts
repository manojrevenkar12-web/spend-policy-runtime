/**
 * npx vite-node src/bin.ts <command>
 *   run dev|heldout     run the study, write results/<split>.json; timings go to results/bench.json
 *   reproduce dev       rerun and fail if anything differs from the committed file
 *   claims dev|heldout  check the claims
 *   lock                hash the claims and the dev results; required before the held-out run
 *   readme | export     regenerate README.md + docs/charts, or public/data for the console
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { bench } from "./study/bench";
import { check, digest } from "./study/claims";
import { runSplit } from "./study/run";

const RES = "results";
const strip = (r: Record<string, unknown>) => { const { seconds: _s, ...rest } = r; return rest; };

export async function main(argv: string[]): Promise<number> {
  const [cmd, arg] = argv;
  mkdirSync(RES, { recursive: true });
  if (cmd === "run" && (arg === "dev" || arg === "heldout")) {
    if (arg === "heldout") {
      if (!existsSync(`${RES}/LOCK.json`)) { console.log("Held-out needs results/LOCK.json: run `lock` once the claims are final."); return 2; }
      const lock = JSON.parse(readFileSync(`${RES}/LOCK.json`, "utf8"));
      if (lock.claims !== digest("configs/claims.json") || lock.dev !== digest(`${RES}/dev.json`)) { console.log("Claims or dev results changed since the lock."); return 2; }
      if (existsSync(`${RES}/heldout.json`)) { console.log("results/heldout.json exists. The held-out seeds run once."); return 2; }
    }
    const r = await runSplit(arg);
    writeFileSync(`${RES}/${arg}.json`, JSON.stringify(strip(r), null, 1) + "\n");
    const b = existsSync(`${RES}/bench.json`) ? JSON.parse(readFileSync(`${RES}/bench.json`, "utf8")) : {};
    b[arg] = { seconds: r.seconds, payments: r.payments };
    b.authoriser = await bench();
    writeFileSync(`${RES}/bench.json`, JSON.stringify(b, null, 1) + "\n");
    console.log(`${arg}: ${r.payments} payments in ${r.seconds} s`);
    return 0;
  }
  if (cmd === "reproduce" && arg) {
    const fresh = JSON.stringify(strip(await runSplit(arg as "dev")), null, 1) + "\n";
    const same = fresh === readFileSync(`${RES}/${arg}.json`, "utf8");
    console.log(same ? "reproduced exactly" : "results differ from the committed file");
    return same ? 0 : 1;
  }
  if (cmd === "claims" && arg) {
    const res = check(JSON.parse(readFileSync(`${RES}/${arg}.json`, "utf8")));
    for (const c of res) console.log(`${c.held ? "HELD  " : "FAILED"} ${c.name}: ${c.parts.map((p) => `${p.lhs} ${p.op} ${p.rhs}`).join("; ")}`);
    console.log(`${res.filter((c) => c.held).length}/${res.length} held`);
    return res.every((c) => c.held) || arg === "heldout" ? 0 : 1;
  }
  if (cmd === "lock") {
    const lock = { claims: digest("configs/claims.json"), dev: digest(`${RES}/dev.json`) };
    writeFileSync(`${RES}/LOCK.json`, JSON.stringify(lock, null, 1) + "\n");
    console.log(lock);
    return 0;
  }
  if (cmd === "readme") { (await import("./report/readme")).write(); return 0; }
  if (cmd === "export") { await (await import("./report/export")).write(); return 0; }
  console.log("commands: run dev|heldout, reproduce dev, claims dev|heldout, lock, readme, export");
  return 1;
}
