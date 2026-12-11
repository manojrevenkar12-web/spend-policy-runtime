/**
 * HTTP entry point for card authorisations (POST /authorisations) and a health check. Node's own http module, so the
 * hot path has no framework between the socket and the decision.
 */
import { createServer, type IncomingMessage } from "node:http";
import { z } from "zod";
import { CATEGORIES, COUNTRIES, ROLES } from "../policy/dsl";
import { type Authoriser } from "./authoriser";

const Body = z.object({
  authId: z.string().min(1), team: z.string(), month: z.string().regex(/^\d{4}-\d{2}$/), amountCents: z.number().int().positive(),
  category: z.enum(CATEGORIES), country: z.enum(COUNTRIES), role: z.enum(ROLES), weekday: z.number().int().min(0).max(6), preApproved: z.boolean(),
});

const read = (req: IncomingMessage) => new Promise<string>((ok, bad) => { let s = ""; req.on("data", (c) => (s += c)); req.on("end", () => ok(s)); req.on("error", bad); });

export function server(auth: Authoriser) {
  return createServer(async (req, res) => {
    const json = (code: number, body: unknown) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
    if (req.method === "GET" && req.url === "/healthz") return json(200, { ok: true });
    if (req.method !== "POST" || req.url !== "/authorisations") return json(404, { error: "not found" });
    let parsed;
    try { parsed = Body.safeParse(JSON.parse(await read(req))); } catch { return json(400, { error: "body is not JSON" }); }
    if (!parsed.success) return json(400, { error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
    try { json(200, await auth.decide(parsed.data)); } catch (e) { json(503, { error: (e as Error).message }); }
  });
}
