import { randomOutfit } from "@/lib/game/rules";
import type { Settings } from "@/lib/game/types";
import { hashSecret, newToken } from "@/lib/server/auth";
import {
  GameError,
  addBots,
  addTime,
  advance,
  buildPublicState,
  devBotsAllowed,
  endGame,
  kickPlayer,
  pause,
  playAgain,
  removeCodeword,
  resume,
  startGame,
  updateSettings,
  withRoom,
} from "@/lib/server/engine";
import { handle, hostTokenFrom, json, readBody, requireHost } from "@/lib/server/http";

export const dynamic = "force-dynamic";

type Body = {
  action?: string;
  settings?: Partial<Settings>;
  playerId?: string;
  count?: number;
  phaseSeq?: number;
};

/** Host controls. Every action requires a host token. */
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return handle(async () => {
    const { code } = await params;
    const body = await readBody<Body>(req);
    const token = hostTokenFrom(req);
    const { state, roomId } = await withRoom(code, async (ctx) => {
      requireHost(ctx, token);
      // Ignore double-clicks on "Skip"/"Next": only act if the host saw the current phase.
      const stale = body.phaseSeq != null && body.phaseSeq !== ctx.room.phase_seq;
      switch (body.action) {
        case "check":
          return;
        case "settings":
          return updateSettings(ctx, body.settings ?? {});
        case "start":
          return startGame(ctx);
        case "pause":
          return pause(ctx);
        case "resume":
          return resume(ctx);
        case "addTime":
          return addTime(ctx, 15_000);
        case "skip":
        case "next":
          if (stale) return;
          if (ctx.room.phase === "lobby") return startGame(ctx);
          return advance(ctx);
        case "removeCodeword":
          return removeCodeword(ctx, String(body.playerId));
        case "kick":
          return kickPlayer(ctx, String(body.playerId));
        case "end":
          return endGame(ctx);
        case "playAgain":
          if (ctx.room.phase !== "game_over") throw new GameError("Finish the game first.");
          return playAgain(ctx);
        case "addBots": {
          if (!devBotsAllowed()) throw new GameError("Dev bots are turned off (set ENABLE_DEV_BOTS=true).", 403);
          const count = Math.min(30, Math.max(1, Number(body.count) || 1));
          const inProgress = ctx.room.phase !== "lobby" && ctx.room.phase !== "game_over";
          return addBots(ctx, count, async (name) => {
            const o = randomOutfit();
            await ctx.tx`
              insert into snowball.players (room_id, token_hash, name, name_key, hat_color, scarf_color, is_bot, active_from_round)
              values (${ctx.room.id}, ${hashSecret(newToken())}, ${name}, ${name.toLowerCase()}, ${o.hat}, ${o.scarf}, true,
                ${inProgress ? ctx.room.round_number + 1 : 1})`;
          });
        }
        default:
          throw new GameError("Unknown host action.");
      }
    });
    return json(state ?? (await buildPublicState(roomId)));
  });
}
