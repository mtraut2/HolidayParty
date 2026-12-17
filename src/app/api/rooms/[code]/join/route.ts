import { MAX_NAME_LENGTH, cleanName, randomOutfit } from "@/lib/game/rules";
import { isProfane } from "@/lib/game/profanity";
import { hashSecret, newToken } from "@/lib/server/auth";
import { GameError, withRoom, type PlayerRow } from "@/lib/server/engine";
import { handle, json, playerTokenFrom, readBody } from "@/lib/server/http";

export const dynamic = "force-dynamic";
const MAX_PLAYERS = 40;

/** Join (or rejoin, with an existing player token) a room. */
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return handle(async () => {
    const { code } = await params;
    const body = await readBody<{ name?: string }>(req);
    const existingToken = playerTokenFrom(req);
    const { value } = await withRoom(code, async (ctx) => {
      if (existingToken) {
        const [p] = await ctx.tx<PlayerRow[]>`
          select * from snowball.players where room_id = ${ctx.room.id} and token_hash = ${hashSecret(existingToken)}`;
        if (p?.kicked) throw new GameError("The host removed you from this game.", 403);
        if (p) {
          await ctx.tx`update snowball.players set last_seen = now() where id = ${p.id}`;
          ctx.changed = true;
          return { token: existingToken, playerId: p.id };
        }
      }
      const name = cleanName(String(body.name ?? ""));
      if (!name) throw new GameError("Pick a display name.");
      if (name.length > MAX_NAME_LENGTH) throw new GameError(`Names can be up to ${MAX_NAME_LENGTH} characters.`);
      if (isProfane(name)) throw new GameError("That name puts you on the naughty list! ❄️ Try another one.");
      const [{ n }] = await ctx.tx<{ n: number }[]>`
        select count(*)::int as n from snowball.players where room_id = ${ctx.room.id} and not kicked`;
      if (n >= MAX_PLAYERS) throw new GameError("The Fort is full!");
      const [clash] = await ctx.tx`
        select 1 from snowball.players where room_id = ${ctx.room.id} and name_key = ${name.toLowerCase()} and not kicked`;
      if (clash) throw new GameError("Someone in the Fort already has that name.");
      const inProgress = ctx.room.phase !== "lobby" && ctx.room.phase !== "game_over";
      const activeFrom = inProgress ? ctx.room.round_number + 1 : 1;
      const token = newToken();
      const outfit = randomOutfit();
      const [p] = await ctx.tx<{ id: string }[]>`
        insert into snowball.players (room_id, token_hash, name, name_key, hat_color, scarf_color, active_from_round)
        values (${ctx.room.id}, ${hashSecret(token)}, ${name}, ${name.toLowerCase()}, ${outfit.hat}, ${outfit.scarf}, ${activeFrom})
        returning id`;
      ctx.changed = true;
      return { token, playerId: p.id };
    });
    return json(value);
  });
}
