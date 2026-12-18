"use client";
import type { MeResponse, PublicState } from "@/lib/game/types";

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

const TIMEOUT_MS = 12000;

async function once<T>(path: string, init: RequestInit & { headers?: Record<string, string> }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ApiError("Connection hiccup. Try again.", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status);
  return data as T;
}

/** One quiet retry for network failures and "server busy" answers. */
async function call<T>(path: string, init: RequestInit & { headers?: Record<string, string> } = {}): Promise<T> {
  try {
    return await once<T>(path, init);
  } catch (err) {
    if (!(err instanceof ApiError) || (err.status !== 0 && err.status < 500)) throw err;
    await new Promise((r) => setTimeout(r, 300 + Math.random() * 700));
    return once<T>(path, init);
  }
}

const room = (code: string) => `/api/rooms/${encodeURIComponent(code.toUpperCase())}`;

export const api = {
  createRoom: () => call<{ code: string; pin: string; hostToken: string }>("/api/rooms", { method: "POST" }),
  state: (code: string) => call<PublicState>(`${room(code)}/state`),
  tick: (code: string) => call<PublicState>(`${room(code)}/tick`, { method: "POST" }),
  join: (code: string, name: string, token?: string | null) =>
    call<{ token: string; playerId: string }>(`${room(code)}/join`, {
      method: "POST",
      body: JSON.stringify({ name }),
      headers: token ? { "x-player-token": token } : {},
    }),
  me: (code: string, token: string) => call<MeResponse>(`${room(code)}/me`, { headers: { "x-player-token": token } }),
  action: (code: string, token: string, type: string, value = "", force = false) =>
    call<{ ok: boolean; error?: string }>(`${room(code)}/action`, {
      method: "POST",
      body: JSON.stringify({ type, value, force }),
      headers: { "x-player-token": token },
    }),
  host: (code: string, hostToken: string, body: Record<string, unknown>) =>
    call<PublicState>(`${room(code)}/host`, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "x-host-token": hostToken },
    }),
  claim: (code: string, pin: string) =>
    call<{ hostToken: string }>(`${room(code)}/claim`, { method: "POST", body: JSON.stringify({ pin }) }),
};
