"use client";
import { useEffect, useMemo, useState } from "react";
import { ApiError, api } from "@/lib/client/api";
import { storage } from "@/lib/client/storage";
import { useCountdown, usePlayerSync } from "@/lib/client/sync";
import { PHASE_LABELS, type MyState, type PublicPlayer, type PublicState } from "@/lib/game/types";
import { MAX_CODEWORD_LENGTH, POINTS } from "@/lib/game/rules";
import { Character } from "@/components/Character";
import { JoinForm } from "@/components/JoinForm";
import { Timer } from "@/components/Timer";

export function PlayerApp({ code }: { code: string }) {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => setToken(storage.playerToken(code)), [code]);

  if (token === undefined) return <Shell><p className="text-center">Loading…</p></Shell>;
  if (!token)
    return (
      <Shell>
        <h1 className="mb-4 text-center text-4xl font-bold text-white drop-shadow-[0_3px_0_#17324d55]">Join the Fort</h1>
        <div className="snow-card p-6">
          <JoinForm initialCode={code} onJoined={(c) => setToken(storage.playerToken(c))} />
        </div>
      </Shell>
    );
  return <Game code={code} token={token} onLeave={() => { storage.setPlayerToken(code, null); setToken(null); }} />;
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-4 py-6">{children}</main>;
}

function Game({ code, token, onLeave }: { code: string; token: string; onLeave: () => void }) {
  const { state, me, offset, error, refresh } = usePlayerSync(code, token);
  const { msLeft } = useCountdown(state, offset);

  useEffect(() => {
    if (error?.status === 401 || error?.status === 404) onLeave();
  }, [error, onLeave]);

  if (error?.status === 403)
    return (
      <Shell>
        <div className="snow-card p-6 text-center">
          <p className="text-2xl font-bold">You've left the Fort</p>
          <p className="mt-2">{error.message}</p>
        </div>
      </Shell>
    );
  if (!state || !me) return <Shell><p className="text-center text-lg">{error?.message ?? "Finding the Fort…"}</p></Shell>;

  const paused = state.pausedRemainingMs != null;
  const showTimer = msLeft != null && ["secret", "codewords", "discussion", "targeting", "last_throw"].includes(state.phase);

  return (
    <Shell>
      <header className="flex items-center gap-3">
        <Character id={me.id} hat={me.hat} scarf={me.scarf} size={44} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-bold leading-tight">{me.name}</p>
          <p className="text-sm text-ink/70">
            {me.score} pts{state.phase !== "lobby" && ` · #${me.rank}`} · Room {state.code}
          </p>
        </div>
        {showTimer && <Timer msLeft={msLeft} paused={paused} />}
      </header>
      {state.phase !== "lobby" && state.phase !== "game_over" && (
        <p className="text-center text-sm font-semibold uppercase tracking-widest text-ink/60">
          Round {state.roundNumber} of {state.settings.rounds} · {PHASE_LABELS[state.phase]}
        </p>
      )}
      {paused && <p className="rounded-xl bg-ink px-4 py-2 text-center font-semibold text-white">The host paused the game</p>}
      {error && <p className="text-center text-sm text-ink/60">{error.message}</p>}
      <PhaseView state={state} me={me} code={code} token={token} refresh={refresh} />
    </Shell>
  );
}

type ViewProps = { state: PublicState; me: MyState; code: string; token: string; refresh: () => Promise<void> };

function PhaseView(props: ViewProps) {
  const { state, me } = props;
  if (state.phase === "lobby") return <Waiting me={me} />;
  if (state.phase === "game_over") return <GameOver {...props} />;
  if (me.role === "sitout" || me.role === null)
    return (
      <Card>
        <p className="text-5xl">🧤</p>
        <p className="text-2xl font-bold">You're in!</p>
        <p>A round is already underway. You'll jump in next round. Watch the big screen!</p>
      </Card>
    );
  switch (state.phase) {
    case "secret":
      return <Secret {...props} />;
    case "codewords":
      return <CodewordInput {...props} />;
    case "reveal":
    case "discussion":
      return <CodewordList {...props} />;
    case "targeting":
      return <TargetPicker {...props} />;
    case "splat":
      return (
        <Card>
          <p className="text-6xl">💥</p>
          <p className="text-3xl font-bold">Splat!</p>
          <p>Eyes on the big screen…</p>
        </Card>
      );
    case "last_throw":
      return <LastThrow {...props} />;
    case "round_results":
      return <RoundResults {...props} />;
  }
}

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`snow-card anim-fade-up flex flex-col items-center gap-3 p-6 text-center ${className}`}>{children}</div>;
}

function Waiting({ me }: { me: MyState }) {
  return (
    <Card>
      <div className="anim-bob">
        <Character id={me.id} hat={me.hat} scarf={me.scarf} size={140} mood="cheer" />
      </div>
      <p className="text-2xl font-bold">You're in the Fort!</p>
      <p className="text-ink/70">Waiting for the host to start…</p>
    </Card>
  );
}

function useSend(code: string, token: string, refresh: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  async function send(type: string, value = "", force = false) {
    setBusy(true);
    setError(null);
    setWarning(null);
    try {
      await api.action(code, token, type, value, force);
      await refresh();
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setWarning(e.message);
      else setError(e instanceof Error ? e.message : "Couldn't send. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { send, busy, error, warning, clearWarning: () => setWarning(null) };
}

function Secret({ me, code, token, refresh }: ViewProps) {
  const [open, setOpen] = useState(false);
  const { send, busy } = useSend(code, token, refresh);
  const isSpy = me.role === "spy";
  if (me.acked)
    return (
      <Card>
        <p className="text-5xl">{isSpy ? "🕵️" : "🤫"}</p>
        <p className="text-xl font-bold">Got it. Keep it secret!</p>
        <p className="text-ink/70">Waiting for everyone else…</p>
      </Card>
    );
  return (
    <div className="flex flex-col items-center gap-4">
      <p className="text-center text-lg">
        Category: <span className="font-bold">{me.category}</span>
      </p>
      {!open ? (
        <button
          className="snow-card flex aspect-[4/3] w-full flex-col items-center justify-center gap-3 bg-[#fff8e7] p-6"
          onClick={() => setOpen(true)}
        >
          <span className="text-6xl">✉️</span>
          <span className="text-xl font-bold">Tap to open your secret note</span>
          <span className="text-sm text-ink/60">Hide your screen!</span>
        </button>
      ) : isSpy ? (
        <div className="anim-unfold flex w-full flex-col items-center gap-2 rounded-[1.75rem] bg-[#d62828] p-6 text-white shadow-[0_6px_0_#8b1a1a]">
          <Character id={me.id} hat={me.hat} scarf={me.scarf} mood="spy" size={110} />
          <p className="text-3xl font-bold">You're a Spy 🕵️</p>
          <p>You don't know the Password. Blend in, and work out what it is!</p>
        </div>
      ) : (
        <div className="anim-unfold flex w-full flex-col items-center gap-2 rounded-[1.75rem] bg-[#fff8e7] p-6 shadow-[0_6px_0_#e9d9b0]">
          <p className="text-sm font-semibold uppercase tracking-widest text-ink/60">The Password is</p>
          <p className="text-center text-4xl font-bold text-berry">{me.password}</p>
          <p className="text-sm text-ink/70">You're Fort Crew. Find the Spies!</p>
        </div>
      )}
      <button className="btn btn-primary w-full text-xl" disabled={!open || busy} onClick={() => send("ack")}>
        Got it 👍
      </button>
    </div>
  );
}

function RoleReminder({ me }: { me: MyState }) {
  return me.role === "spy" ? (
    <p className="rounded-xl bg-[#d62828] px-4 py-2 text-center font-semibold text-white">
      🕵️ You're a Spy · Category: {me.category}
    </p>
  ) : (
    <p className="rounded-xl bg-[#fff8e7] px-4 py-2 text-center font-semibold">
      🤫 Password: <span className="text-berry">{me.password}</span>
    </p>
  );
}

function CodewordInput({ me, code, token, refresh }: ViewProps) {
  const [value, setValue] = useState("");
  const { send, busy, error, warning, clearWarning } = useSend(code, token, refresh);
  if (me.codeword)
    return (
      <>
        <RoleReminder me={me} />
        <Card>
          <p className="text-sm font-semibold uppercase tracking-widest text-ink/60">Your Code Word</p>
          <p className="text-4xl font-bold">{me.codeword}</p>
          <p className="text-ink/70">Locked in! Waiting for the others…</p>
        </Card>
      </>
    );
  return (
    <>
      <RoleReminder me={me} />
      <form
        className="snow-card flex flex-col gap-3 p-6"
        onSubmit={(e) => {
          e.preventDefault();
          void send("codeword", value);
        }}
      >
        <label className="text-center text-xl font-bold" htmlFor="codeword">
          Type a ONE-word hint
        </label>
        <p className="-mt-2 text-center text-sm font-semibold">Just one word, even if the Password is more than one.</p>
        <p className="text-center text-sm text-ink/70">
          {me.role === "spy"
            ? "Guess something that fits the category without giving yourself away."
            : `Prove you know the Password, without giving it away to the Spies. Using the Password (or part of it) costs ${100} points.`}
        </p>
        <p className="text-center text-sm font-semibold text-berry">No Code Word before time runs out = −{-POINTS.noCodeword} points.</p>
        <input
          id="codeword"
          className={`field text-center text-2xl ${error ? "anim-shake border-berry" : ""}`}
          value={value}
          onChange={(e) => {
            setValue(e.target.value.slice(0, MAX_CODEWORD_LENGTH));
            clearWarning();
          }}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
        />
        {error && <p className="text-center font-semibold text-berry">{error}</p>}
        {warning ? (
          <div className="anim-fade-up flex flex-col gap-2 rounded-2xl bg-sun/30 p-3">
            <p className="text-center font-semibold">⚠️ {warning}</p>
            <div className="flex gap-2">
              <button type="button" className="btn btn-secondary flex-1 whitespace-nowrap px-3" onClick={clearWarning}>
                Change it
              </button>
              <button type="button" className="btn btn-ember flex-1 whitespace-nowrap px-3" disabled={busy} onClick={() => send("codeword", value, true)}>
                Send it (−100)
              </button>
            </div>
          </div>
        ) : (
          <button className="btn btn-primary text-xl" disabled={busy || !value.trim()}>
            Send Code Word
          </button>
        )}
      </form>
    </>
  );
}

function playerMap(state: PublicState) {
  return new Map(state.players.map((p) => [p.id, p]));
}

function CodewordList({ state, me }: ViewProps) {
  const players = playerMap(state);
  const words = state.round?.codewords ?? {};
  return (
    <>
      <RoleReminder me={me} />
      <div className="snow-card p-4">
        <p className="mb-3 text-center text-lg font-bold">
          {state.phase === "reveal" ? "The Code Words are in!" : "Talk it out: who's the Spy?"}
        </p>
        <ul className="flex flex-col gap-2">
          {state.round?.participantIds.map((id) => {
            const p = players.get(id);
            if (!p) return null;
            return (
              <li key={id} className={`flex items-center gap-3 rounded-2xl px-3 py-2 ${id === me.id ? "bg-sun/30" : "bg-ice/30"}`}>
                <Character id={p.id} hat={p.hat} scarf={p.scarf} size={32} />
                <span className="flex-1 truncate font-semibold">{p.name}</span>
                <span className="text-lg font-bold">{words[id] ?? "…"}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}

function TargetPicker({ state, me, code, token, refresh }: ViewProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const { send, busy, error } = useSend(code, token, refresh);
  const players = playerMap(state);
  const words = state.round?.codewords ?? {};
  const options = useMemo(
    () => (state.round?.participantIds ?? []).filter((id) => id !== me.id).map((id) => players.get(id)).filter(Boolean) as PublicPlayer[],
    [state.round?.participantIds, me.id, players],
  );
  if (me.target) {
    const t = players.get(me.target);
    return (
      <Card>
        <p className="text-6xl">☄️</p>
        <p className="text-2xl font-bold">Snowball loaded!</p>
        <p>
          You're aiming at <span className="font-bold">{t?.name ?? "someone"}</span>. Wait for the Splat!
        </p>
      </Card>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-center text-xl font-bold">Who's a Spy? Pick your target.</p>
      <div className={`grid gap-2 ${options.length > 8 ? "grid-cols-3" : "grid-cols-2"}`}>
        {options.map((p) => (
          <button
            key={p.id}
            onClick={() => setSelected(p.id)}
            className={`flex flex-col items-center rounded-2xl bg-white px-1 py-2 shadow-[0_4px_0_#dbeaf5] transition ${
              selected === p.id ? "scale-[1.04] bg-[#ffe9e9] outline-4 outline-berry" : ""
            }`}
          >
            <Character id={p.id} hat={p.hat} scarf={p.scarf} size={options.length > 8 ? 40 : 52} mood={selected === p.id ? "worried" : "normal"} />
            <span className="w-full truncate text-sm font-bold">{p.name}</span>
            <span className="w-full truncate text-xs text-ink/70">“{words[p.id] ?? "?"}”</span>
          </button>
        ))}
      </div>
      {error && <p className="text-center font-semibold text-berry">{error}</p>}
      <div className="sticky bottom-0 -mx-4 bg-gradient-to-t from-white via-white/90 to-transparent px-4 pb-4 pt-6">
        <button
          className="btn btn-primary w-full text-2xl"
          disabled={!selected || busy}
          onClick={() => selected && send("target", selected)}
        >
          {selected ? `Throw at ${players.get(selected)?.name} ☄️` : "Pick a target"}
        </button>
      </div>
    </div>
  );
}

function LastThrow({ state, me, code, token, refresh }: ViewProps) {
  const [value, setValue] = useState("");
  const { send, busy, error } = useSend(code, token, refresh);
  const caught = (state.round?.splat?.hits ?? []).some((h) => h.id === me.id);
  if (me.role !== "spy" || !caught)
    return (
      <Card>
        <p className="text-6xl">{me.role === "spy" ? "😎" : "🕵️"}</p>
        <p className="text-2xl font-bold">{me.role === "spy" ? `You slipped away! +${POINTS.survived}` : "Last Chance!"}</p>
        <p className="text-ink/70">The caught Spies get one shot at the Password to win back points.</p>
      </Card>
    );
  if (me.guess)
    return (
      <Card>
        <p className="text-sm font-semibold uppercase tracking-widest text-ink/60">Your guess</p>
        <p className="text-3xl font-bold">{me.guess}</p>
        <p className="text-ink/70">Fingers crossed…</p>
      </Card>
    );
  return (
    <form
      className="snow-card flex flex-col gap-3 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        void send("guess", value);
      }}
    >
      <p className="text-center text-2xl font-bold">Splat! Your Last Chance 🎯</p>
      <p className="text-center text-ink/70">Guess the Password to win back {POINTS.guessed} points.</p>
      <p className="text-center">
        What's the Password? Category: <span className="font-bold">{state.round?.category}</span>
      </p>
      <input className="field text-center text-2xl" value={value} onChange={(e) => setValue(e.target.value.slice(0, 40))} autoFocus autoComplete="off" />
      <p className="text-center text-sm text-ink/70">It could be one word or a few. Capitals and spaces don't matter.</p>
      {error && <p className="text-center font-semibold text-berry">{error}</p>}
      <button className="btn btn-primary text-xl" disabled={busy || !value.trim()}>
        Throw my guess
      </button>
    </form>
  );
}

const REASONS: Record<string, string> = {
  hit_spy: "Hit a Spy",
  spy_caught: "The Fort splatted a Spy",
  survived: "Slipped away",
  guessed: "Cracked the Password",
  rule_break: "Code Word gave away the Password",
  no_codeword: "Didn't send a Code Word",
};

function RoundResults({ me }: ViewProps) {
  const total = (me.roundPoints ?? []).reduce((s, e) => s + e.points, 0);
  return (
    <Card>
      <p className="text-sm font-semibold uppercase tracking-widest text-ink/60">The Password was</p>
      <p className="text-3xl font-bold text-berry">{me.password}</p>
      <p className="text-lg">You were {me.role === "spy" ? "a Spy 🕵️" : "Fort Crew 🏰"}</p>
      <ul className="w-full">
        {(me.roundPoints ?? []).map((e, i) => (
          <li key={i} className="flex justify-between border-b border-ice py-1">
            <span>{REASONS[e.reason] ?? e.reason}</span>
            <span className={`font-bold ${e.points < 0 ? "text-berry" : "text-pine"}`}>
              {e.points > 0 ? "+" : ""}
              {e.points}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-4xl font-bold">
        {total > 0 ? "+" : ""}
        {total} this round
      </p>
      <p className="text-xl">
        Total {me.score} · Rank #{me.rank}
      </p>
    </Card>
  );
}

function GameOver({ state, me }: ViewProps) {
  return (
    <Card>
      <Character id={me.id} hat={me.hat} scarf={me.scarf} size={120} mood={me.rank === 1 ? "cheer" : "normal"} />
      <p className="text-3xl font-bold">{me.rank === 1 ? "You won! 🏆" : "Game over!"}</p>
      <p className="text-xl">
        {me.score} points · #{me.rank} of {state.players.length}
      </p>
      <p className="text-ink/70">Check the big screen for the awards!</p>
    </Card>
  );
}
