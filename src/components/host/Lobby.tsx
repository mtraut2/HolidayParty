"use client";
import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import { HowToPlay } from "@/components/HowToPlay";
import { MIN_PLAYERS, ROUNDS_MAX, ROUNDS_MIN, suggestedRounds } from "@/lib/game/rules";
import type { PublicState } from "@/lib/game/types";
import { storage } from "@/lib/client/storage";
import { FortScene } from "./FortScene";
import type { HostActions } from "./HostApp";

export function Lobby({ state, actions, dev }: { state: PublicState; actions: HostActions; dev: boolean }) {
  const [qr, setQr] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  const [pin, setPin] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const joinUrl = `${origin}/play/${state.code}`;

  useEffect(() => {
    setOrigin(window.location.origin);
    setPin(storage.hostPin(state.code));
  }, [state.code]);
  useEffect(() => {
    if (!origin) return;
    QRCode.toDataURL(joinUrl, { margin: 1, width: 360, color: { dark: "#17324d", light: "#ffffff" } })
      .then(setQr)
      .catch(() => setQr(null));
  }, [joinUrl, origin]);

  const needed = Math.max(0, MIN_PLAYERS - state.players.length);
  const players = useMemo(() => state.players, [state.players]);

  return (
    <div className="grid h-full grid-cols-[minmax(320px,26%)_1fr]">
      <aside className="z-30 flex flex-col gap-4 overflow-y-auto p-6">
        <h1 className="text-4xl font-bold text-white drop-shadow-[0_3px_0_#17324d55]">Snowball Fight</h1>
        <div className="snow-card flex flex-col items-center gap-3 p-5 text-center">
          <p className="text-lg font-semibold">Join on your phone</p>
          {qr && <img src={qr} alt={`QR code for ${joinUrl}`} className="w-full max-w-[240px] rounded-xl" />}
          <p className="text-lg break-all">
            {origin.replace(/^https?:\/\//, "")}
            <span className="font-bold">/play/{state.code}</span>
          </p>
          <p className="text-sm uppercase tracking-widest text-ink/60">Room code</p>
          <p className="text-7xl font-bold tracking-[0.15em] text-berry">{state.code}</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowHelp(true)}>
          📖 How to play
        </button>
        {showHelp && <HowToPlay onClose={() => setShowHelp(false)} />}
        <button className="btn btn-secondary" onClick={() => setShowSettings((s) => !s)}>
          ⚙️ {showSettings ? "Hide settings" : "Game settings"}
        </button>
        {showSettings && <Settings state={state} actions={actions} />}
        <RoundsTip state={state} actions={actions} />
        {dev && <DevPanel actions={actions} />}
        {pin && (
          <p className="text-center text-sm text-ink/70">
            Host PIN <span className="font-bold tracking-widest">{pin}</span>: use it to open the host controls on another device.
          </p>
        )}
      </aside>
      <section className="relative">
        <FortScene players={players} popIn slot={(p) => ({
          above: p.isBot ? <span className="text-sm">🤖</span> : undefined,
          onClick: () => {
            if (confirm(`Remove ${p.name} from the game?`)) void actions.run("kick", { playerId: p.id });
          },
        })}>
          <div className="pointer-events-none absolute inset-x-0 top-8 z-30 text-center">
            <p className="text-5xl font-bold text-white drop-shadow-[0_3px_0_#17324d66]">
              {state.players.length === 0 ? "The Fort is empty…" : `${state.players.length} in the Fort`}
            </p>
            <p className="mt-2 text-2xl font-semibold text-ink/80">
              {needed > 0 ? `Waiting for ${needed} more player${needed === 1 ? "" : "s"}…` : "Press Start when everyone's in!"}
            </p>
          </div>
        </FortScene>
      </section>
    </div>
  );
}

/** Suggests enough rounds that (almost) everyone gets a turn as a Spy. */
function RoundsTip({ state, actions }: { state: PublicState; actions: HostActions }) {
  const n = state.players.length;
  if (n < MIN_PLAYERS) return null;
  const best = suggestedRounds(n);
  if (state.settings.rounds === best) return null;
  return (
    <div className="snow-card flex flex-col gap-2 p-4 text-center">
      <p className="font-semibold">
        💡 With {n} players, {best} rounds gives nearly everyone a turn as a Spy.
      </p>
      <button className="btn btn-secondary py-2" disabled={actions.busy} onClick={() => actions.run("settings", { settings: { rounds: best } })}>
        Play {best} rounds
      </button>
    </div>
  );
}

function Settings({ state, actions }: { state: PublicState; actions: HostActions }) {
  const s = state.settings;
  const save = (patch: Partial<typeof s>) => actions.run("settings", { settings: patch });
  return (
    <div className="snow-card flex flex-col gap-4 p-5">
      <label className="flex items-center justify-between gap-3 font-semibold">
        Rounds
        <select
          className="field w-24 py-1"
          value={s.rounds}
          onChange={(e) => save({ rounds: Number(e.target.value) })}
        >
          {Array.from({ length: ROUNDS_MAX - ROUNDS_MIN + 1 }, (_, i) => ROUNDS_MIN + i).map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold">Word packs</legend>
        {state.packs.map((p) => {
          const on = s.packIds.includes(p.id);
          return (
            <label key={p.id} className={`flex items-center gap-2 ${p.count === 0 ? "opacity-50" : ""}`}>
              <input
                type="checkbox"
                className="h-5 w-5 accent-berry"
                checked={on}
                disabled={p.count === 0}
                onChange={() => save({ packIds: on ? s.packIds.filter((id) => id !== p.id) : [...s.packIds, p.id] })}
              />
              <span className="flex-1">{p.name}</span>
              <span className="text-sm text-ink/60">{p.count} words</span>
            </label>
          );
        })}
        <a href="/admin" target="_blank" className="text-sm font-semibold text-ember underline">
          ✏️ Edit word packs
        </a>
      </fieldset>
      <label className="flex items-center justify-between font-semibold">
        Sound
        <input type="checkbox" className="h-6 w-6 accent-berry" checked={s.sound} onChange={() => save({ sound: !s.sound })} />
      </label>
    </div>
  );
}

function DevPanel({ actions }: { actions: HostActions }) {
  return (
    <div className="snow-card flex flex-col gap-2 border-4 border-dashed border-sun p-4">
      <p className="font-bold">🤖 Dev mode: add bots</p>
      <div className="flex flex-wrap gap-2">
        {[3, 5, 10, 19].map((n) => (
          <button key={n} className="btn btn-secondary px-4 py-2" disabled={actions.busy} onClick={() => actions.run("addBots", { count: n })}>
            +{n}
          </button>
        ))}
      </div>
      <p className="text-xs text-ink/60">Bots answer, target and guess at random.</p>
    </div>
  );
}
