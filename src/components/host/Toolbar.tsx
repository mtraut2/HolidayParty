"use client";
import { useState } from "react";
import type { PublicState } from "@/lib/game/types";
import type { HostActions } from "./HostApp";
import { toggleMusic, useMusicOn } from "./music";
import { PlayersDrawer } from "./PlayersDrawer";
import { toggleGrouping, useGroupingOn } from "./seating";

const NEXT_LABEL: Partial<Record<PublicState["phase"], string>> = {
  reveal: "Start discussion ▶",
  round_results: "Next round ▶",
  splat: "Skip ⏭",
};

export function Toolbar({ state, actions, canStart }: { state: PublicState; actions: HostActions; canStart: boolean }) {
  const { run, busy } = actions;
  const [showPlayers, setShowPlayers] = useState(false);
  const musicOn = useMusicOn();
  const groupOn = useGroupingOn();
  const timed = state.phaseEndsAt != null || state.pausedRemainingMs != null;
  const paused = state.pausedRemainingMs != null;
  const lastRound = state.roundNumber >= state.settings.rounds;
  let nextLabel = NEXT_LABEL[state.phase] ?? "Skip ⏭";
  if (state.phase === "round_results" && lastRound) nextLabel = "Final results 🏆";

  return (
    <nav className="z-40 flex items-center justify-center gap-2 bg-white/70 px-4 py-2 backdrop-blur" aria-label="Host controls">
      {state.phase === "lobby" && (
        <button className="btn btn-primary px-8 text-xl" disabled={busy || !canStart} onClick={() => run("start")}>
          Start game ❄️
        </button>
      )}
      {state.phase === "game_over" && (
        <button className="btn btn-primary px-8 text-xl" disabled={busy} onClick={() => run("playAgain")}>
          Play again 🔁
        </button>
      )}
      {state.phase !== "lobby" && state.phase !== "game_over" && (
        <>
          {timed && (
            <button className="btn btn-secondary px-4 py-2" disabled={busy} onClick={() => run(paused ? "resume" : "pause")}>
              {paused ? "▶ Resume" : "⏸ Pause"}
            </button>
          )}
          {timed && (
            <button className="btn btn-secondary px-4 py-2" disabled={busy} onClick={() => run("addTime")}>
              +15s
            </button>
          )}
          <button
            className={`btn px-5 py-2 ${state.phaseEndsAt == null && !paused ? "btn-primary text-lg" : "btn-secondary"}`}
            disabled={busy}
            onClick={() => run("next", { phaseSeq: state.phaseSeq })}
          >
            {nextLabel}
          </button>
          <button
            className="btn btn-secondary px-4 py-2 text-berry"
            disabled={busy}
            onClick={() => confirm("End the game now and go to the final results?") && run("end")}
          >
            End game
          </button>
        </>
      )}
      <button className="btn btn-secondary px-4 py-2" onClick={() => setShowPlayers((s) => !s)}>
        👥 {state.players.length}
      </button>
      {showPlayers && <PlayersDrawer state={state} actions={actions} onClose={() => setShowPlayers(false)} />}
      <button
        className="btn btn-secondary px-4 py-2"
        disabled={busy}
        onClick={() => run("settings", { settings: { sound: !state.settings.sound } })}
        aria-label={state.settings.sound ? "Mute sounds" : "Turn sounds on"}
      >
        {state.settings.sound ? "🔊" : "🔇"}
      </button>
      <button
        className={`btn btn-secondary px-4 py-2 ${musicOn && state.settings.sound ? "" : "opacity-50"}`}
        onClick={toggleMusic}
        aria-label={musicOn ? "Turn music off" : "Turn music on"}
        title={musicOn ? "Music on" : "Music off"}
      >
        🎵
      </button>
      <button
        className={`btn btn-secondary px-4 py-2 ${groupOn ? "" : "opacity-50"}`}
        onClick={toggleGrouping}
        aria-label={groupOn ? "Stop moving players next to their targets" : "Move players next to their targets"}
        title={groupOn ? "Players move next to their targets" : "Players stay in place"}
      >
        🔀
      </button>
    </nav>
  );
}
