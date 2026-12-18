import "server-only";
import { NextResponse } from "next/server";
import { hashSecret, safeEqual } from "./auth";
import { isTransient, poolStats, resetSql } from "./db";
import { runTimed, serverTiming } from "./timing";
import { GameError, type Ctx, type PlayerRow } from "./engine";

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

const REQUEST_DEADLINE_MS = 9000;

class DeadlineError extends Error {}

export async function handle(fn: () => Promise<Response>): Promise<Response> {
  const { marks, result } = runTimed(() => handleInner(fn));
  const res = await result;
  const st = poolStats();
  res.headers.set("Server-Timing", serverTiming(marks) + (st ? `, pool;desc="${st.connections}c ${st.opening}o ${st.idle}i ${st.leased}l ${st.waiting}w"` : ""));
  return res;
}

async function handleInner(fn: () => Promise<Response>): Promise<Response> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new DeadlineError()), REQUEST_DEADLINE_MS);
    });
    return await Promise.race([fn(), deadline]);
  } catch (err) {
    if (err instanceof GameError) return json({ error: err.message }, err.status);
    if (err instanceof DeadlineError) {
      // Something (most likely a stale database connection) is stuck: start fresh.
      const pool = poolStats();
      console.error("Request deadline exceeded; resetting database connections.", pool);
      resetSql();
      return json({ error: "The snow fort is busy. Try again.", pool }, 503);
    }
    console.error(err);
    const code = (err as { code?: string } | null)?.code;
    if (isTransient(err)) resetSql();
    return json({ error: "Something went wrong. Try again.", ...(code ? { code } : {}) }, 500);
  } finally {
    clearTimeout(timer);
  }
}

export async function readBody<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    return {} as T;
  }
}

export function hostTokenFrom(req: Request): string | null {
  return req.headers.get("x-host-token");
}

export function playerTokenFrom(req: Request): string | null {
  return req.headers.get("x-player-token");
}

export function requireHost(ctx: Ctx, token: string | null) {
  const h = token ? hashSecret(token) : "";
  if (!token || !ctx.room.host_token_hashes.some((x) => safeEqual(x, h)))
    throw new GameError("Host controls are locked. Enter the host PIN.", 403);
}

export async function requirePlayer(ctx: Ctx, token: string | null): Promise<PlayerRow> {
  if (!token) throw new GameError("Join the room first.", 401);
  const [p] = await ctx.tx<PlayerRow[]>`
    select * from snowball.players where room_id = ${ctx.room.id} and token_hash = ${hashSecret(token)}`;
  if (!p) throw new GameError("Join the room first.", 401);
  if (p.kicked) throw new GameError("The host removed you from this game.", 403);
  return p;
}
