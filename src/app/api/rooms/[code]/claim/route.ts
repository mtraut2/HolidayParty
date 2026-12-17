import { hashSecret, newToken, safeEqual } from "@/lib/server/auth";
import { GameError, withRoom } from "@/lib/server/engine";
import { handle, json, readBody } from "@/lib/server/http";

export const dynamic = "force-dynamic";
const MAX_ATTEMPTS = 10;

/** Unlock host controls on another device with the 6-digit host PIN. */
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return handle(async () => {
    const { code } = await params;
    const { pin } = await readBody<{ pin?: string }>(req);
    const { value } = await withRoom(code, async (ctx) => {
      if (ctx.room.pin_attempts >= MAX_ATTEMPTS) throw new GameError("Too many wrong PINs. Create a new room.", 429);
      const ok = safeEqual(hashSecret(String(pin ?? "").trim(), ctx.room.code), ctx.room.host_pin_hash);
      if (!ok) {
        await ctx.tx`update snowball.rooms set pin_attempts = pin_attempts + 1 where id = ${ctx.room.id}`;
        return null;
      }
      // Issue an extra host token: the other host screens keep working.
      const hostToken = newToken();
      await ctx.tx`
        update snowball.rooms set host_token_hashes = (host_token_hashes || ${hashSecret(hostToken)}::text)[greatest(1, cardinality(host_token_hashes) - 8):],
          pin_attempts = 0
        where id = ${ctx.room.id}`;
      return hostToken;
    });
    if (!value) return json({ error: "Wrong PIN." }, 403);
    return json({ hostToken: value });
  });
}
