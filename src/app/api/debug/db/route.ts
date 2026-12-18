import { sql } from "@/lib/server/db";

export const dynamic = "force-dynamic";

const instance = Math.random().toString(36).slice(2, 8);
let inFlight = 0;

/** Temporary connection diagnostics. Only available while ENABLE_DEV_BOTS=true. No secrets returned. */
export async function GET(req: Request) {
  const mode = new URL(req.url).searchParams.get("mode") ?? "plain";
  if (process.env.ENABLE_DEV_BOTS !== "true") return new Response("Not found", { status: 404 });
  const t0 = Date.now();
  inFlight++;
  const concurrent = inFlight;
  try {
    const timings: number[] = [];
    for (let i = 0; i < 5; i++) {
      const s = Date.now();
      if (mode === "tx" || mode === "lock") {
        await sql().begin(async (tx) => {
          if (mode === "lock") await tx`select pg_advisory_xact_lock(424242)`;
          await tx`select 1`;
          await tx`select 2`;
        });
        timings.push(Date.now() - s);
      }
      const s2 = Date.now();
      await sql()`select 1`;
      timings.push(Date.now() - s2);
    }
    return Response.json({ ok: true, instance, concurrent, region: process.env.VERCEL_REGION ?? null, timings, total: Date.now() - t0 });
  } catch (e) {
    const err = e as { message?: string; code?: string };
    return Response.json({ ok: false, instance, concurrent, region: process.env.VERCEL_REGION ?? null, error: err.message, code: err.code, total: Date.now() - t0 }, { status: 500 });
  } finally {
    inFlight--;
  }
}
