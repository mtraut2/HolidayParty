import { sql } from "@/lib/server/db";
import { hashSecret } from "@/lib/server/auth";
import { GameError, buildMyState, buildPublicState, type PlayerRow, type RoomRow } from "@/lib/server/engine";
import { handle, json, playerTokenFrom } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/**
 * A player's private view: their role and (for Fort Crew) the Password, plus the
 * public state. Requires the player's own token. Also works as a heartbeat.
 */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return handle(async () => {
    const { code } = await params;
    const token = playerTokenFrom(req);
    if (!token) throw new GameError("Join the room first.", 401);
    const [room] = await sql()<RoomRow[]>`select * from snowball.rooms where code = ${code.toUpperCase()}`;
    if (!room) throw new GameError("Room not found. Check the code?", 404);
    const [player] = await sql()<PlayerRow[]>`
      update snowball.players set last_seen = now() where room_id = ${room.id} and token_hash = ${hashSecret(token)}
      returning *`;
    if (!player) throw new GameError("Join the room first.", 401);
    if (player.kicked) throw new GameError("The host removed you from this game.", 403);
    const [state, me] = await Promise.all([buildPublicState(room.id), buildMyState(room, player)]);
    return json({ state, me });
  });
}
