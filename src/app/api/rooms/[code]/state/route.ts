import { sql } from "@/lib/server/db";
import { GameError, buildPublicState } from "@/lib/server/engine";
import { handle, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Public room state (no secrets). */
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  return handle(async () => {
    const { code } = await params;
    const [room] = await sql()<{ id: string }[]>`select id from snowball.rooms where code = ${code.toUpperCase()}`;
    if (!room) throw new GameError("Room not found. Check the code?", 404);
    return json(await buildPublicState(room.id));
  });
}
