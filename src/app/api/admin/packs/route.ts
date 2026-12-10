import { checkAdminPassword } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { handle, json, readBody } from "@/lib/server/http";
import { DEFAULT_PACKS, loadPacks, validatePacks, writePacks } from "@/lib/server/packs";

export const dynamic = "force-dynamic";

function authorized(req: Request): Response | null {
  if (!process.env.ADMIN_PASSWORD)
    return json({ error: "Set ADMIN_PASSWORD in your environment to use the admin page." }, 503);
  if (!checkAdminPassword(req.headers.get("x-admin-password"))) return json({ error: "Wrong admin password." }, 403);
  return null;
}

export async function GET(req: Request) {
  return handle(async () => authorized(req) ?? json({ packs: await loadPacks() }));
}

/** Replace all word packs. Body: { packs: [...] } or { reset: true } to restore the JSON file. */
export async function PUT(req: Request) {
  return handle(async () => {
    const denied = authorized(req);
    if (denied) return denied;
    const body = await readBody<{ reset?: boolean }>(req);
    const packs = body.reset ? DEFAULT_PACKS : validatePacks(body);
    if (typeof packs === "string") return json({ error: packs }, 400);
    await sql().begin((tx) => writePacks(tx, packs));
    return json({ packs: await loadPacks() });
  });
}
