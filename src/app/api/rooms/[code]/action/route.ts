import { submitAction, withRoom } from "@/lib/server/engine";
import { handle, json, playerTokenFrom, readBody, requirePlayer } from "@/lib/server/http";

export const dynamic = "force-dynamic";
const TYPES = ["ack", "codeword", "target", "guess"] as const;

/** A player's move: ack the Password, send a Code Word, throw at a target, or guess. */
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return handle(async () => {
    const { code } = await params;
    const body = await readBody<{ type?: string; value?: string; force?: boolean }>(req);
    const type = TYPES.find((t) => t === body.type);
    if (!type) return json({ error: "Unknown action." }, 400);
    const token = playerTokenFrom(req);
    const { value } = await withRoom(code, async (ctx) => {
      const player = await requirePlayer(ctx, token);
      await ctx.tx`update snowball.players set last_seen = now() where id = ${player.id}`;
      return submitAction(ctx, player, type, String(body.value ?? "").slice(0, 200), body.force === true);
    });
    return json(value, value.ok ? 200 : "warning" in value ? 409 : 400);
  });
}
