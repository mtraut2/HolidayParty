"use client";
import type { PublicState } from "@/lib/game/types";
import { Character } from "@/components/Character";
import type { HostActions } from "./HostApp";

export function PlayersDrawer({ state, actions, onClose }: { state: PublicState; actions: HostActions; onClose: () => void }) {
  const sorted = [...state.players].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="snow-card absolute bottom-20 left-1/2 z-50 flex max-h-[70vh] w-[min(720px,92vw)] -translate-x-1/2 flex-col p-5">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-2xl font-bold">Players ({state.players.length})</p>
        <button className="btn btn-secondary px-4 py-1" onClick={onClose}>
          Close
        </button>
      </div>
      <ul className="grid grid-cols-2 gap-2 overflow-y-auto">
        {sorted.map((p) => (
          <li key={p.id} className="flex items-center gap-2 rounded-2xl bg-ice/30 px-3 py-2">
            <Character id={p.id} hat={p.hat} scarf={p.scarf} size={32} />
            <span className="flex-1 truncate font-semibold">
              {p.name} {p.isBot && "🤖"}
            </span>
            <span className="text-sm text-ink/60">{p.sittingOut ? "next round" : p.online ? "online" : "offline 💤"}</span>
            <button
              className="rounded-full bg-berry/10 px-3 py-1 text-sm font-bold text-berry hover:bg-berry hover:text-white"
              disabled={actions.busy}
              onClick={() => confirm(`Remove ${p.name} from the game?`) && actions.run("kick", { playerId: p.id })}
            >
              Kick
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
