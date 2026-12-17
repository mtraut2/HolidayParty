import "server-only";
import { NextResponse } from "next/server";
import { hashSecret, safeEqual } from "./auth";
import { GameError, type Ctx, type PlayerRow } from "./engine";

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof GameError) return json({ error: err.message }, err.status);
    console.error(err);
    return json({ error: "Something went wrong. Try again." }, 500);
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
