import { buildPublicState, tick, withRoom } from "@/lib/server/engine";
import { handle, json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/**
 * Advances the game if the phase timer has expired. Any screen may call this:
 * the server decides, using its own clock, and the change is idempotent.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  return handle(async () => {
    const { code } = await params;
    const { state, roomId } = await withRoom(code, (ctx) => tick(ctx));
    return json(state ?? (await buildPublicState(roomId)));
  });
}
