import "server-only";
import type { PublicState } from "@/lib/game/types";

export function channelName(roomId: string): string {
  return `snowball-${roomId}`;
}

/**
 * Sends the PUBLIC room state to every screen over Supabase Realtime.
 * Only PublicState goes out here: never roles or Passwords.
 * If Supabase isn't configured (local dev), screens fall back to polling.
 */
export async function broadcastState(state: PublicState): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/realtime/v1/api/broadcast`, {
      method: "POST",
      // Legacy service_role keys are JWTs and also go in Authorization;
      // newer sb_secret_ keys go in the apikey header only.
      headers: {
        "Content-Type": "application/json",
        apikey: key,
        ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}),
      },
      body: JSON.stringify({
        messages: [{ topic: channelName(state.roomId), event: "state", payload: state, private: false }],
      }),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) console.warn("Realtime broadcast failed", res.status, await res.text().catch(() => ""));
  } catch (err) {
    console.warn("Realtime broadcast error", err);
  }
}
