"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { PublicState } from "@/lib/game/types";

let client: SupabaseClient | null | undefined;

function getClient(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  client = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
  return client;
}

/**
 * Listens for public state broadcasts for a room. Returns an unsubscribe
 * function. `onStatus(true)` once the socket is connected.
 */
export function subscribeRoom(
  roomId: string,
  onState: (s: PublicState) => void,
  onStatus: (connected: boolean) => void,
): () => void {
  const sb = getClient();
  if (!sb) {
    onStatus(false);
    return () => {};
  }
  const channel = sb
    .channel(`snowball-${roomId}`, { config: { broadcast: { self: false } } })
    .on("broadcast", { event: "state" }, (msg) => onState(msg.payload as PublicState))
    .subscribe((status) => onStatus(status === "SUBSCRIBED"));
  return () => {
    onStatus(false);
    void sb.removeChannel(channel);
  };
}
