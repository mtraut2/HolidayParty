import { randomRoomCode } from "@/lib/game/rules";
import { hashSecret, newPin, newToken } from "@/lib/server/auth";
import { sql } from "@/lib/server/db";
import { GameError, defaultSettings } from "@/lib/server/engine";
import { handle, json } from "@/lib/server/http";
import { loadPacks } from "@/lib/server/packs";

export const dynamic = "force-dynamic";

/** Create a room. Returns the room code, the host PIN and a host token. */
export async function POST() {
  return handle(async () => {
    const packs = await loadPacks();
    const hostToken = newToken();
    const pin = newPin();
    for (let attempt = 0; attempt < 20; attempt++) {
      const code = randomRoomCode();
      const rows = await sql()`
        insert into snowball.rooms (code, host_token_hashes, host_pin_hash, settings)
        values (${code}, ${[hashSecret(hostToken)]}, ${hashSecret(pin, code)}, ${sql().json(defaultSettings(packs))})
        on conflict (code) do nothing returning id`;
      if (rows.length) return json({ code, pin, hostToken });
    }
    throw new GameError("Couldn't find a free room code. Try again.", 503);
  });
}
