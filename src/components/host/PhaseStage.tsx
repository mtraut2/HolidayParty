"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { NO_CODEWORD, REMOVED_CODEWORD, SPLAT_TIMING, splatDuration, type PublicPlayer, type PublicState } from "@/lib/game/types";
import { Character } from "@/components/Character";
import { POINTS } from "@/lib/game/rules";
import { FortScene, type Slot } from "./FortScene";
import { useGroupingOn } from "./seating";
import type { HostActions } from "./HostApp";
import { play } from "./sound";

type Props = { state: PublicState; actions: HostActions; offset: number; msLeft: number | null };

export function PhaseStage(props: Props) {
  const { state } = props;
  if (state.phase === "game_over") return <GameOver {...props} />;
  if (state.phase === "round_results") return <RoundResults {...props} />;
  return <RoundScene {...props} />;
}

// ------------------------------------------------------------------ helpers

function Banner({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-4 z-30 flex flex-col items-center text-center">
      <p key={title} className="anim-fade-up text-6xl font-bold text-white drop-shadow-[0_4px_0_#17324d66]">
        {title}
      </p>
      {sub && <p className="mt-2 rounded-full bg-white/85 px-6 py-1 text-2xl font-semibold shadow">{sub}</p>}
    </div>
  );
}

function Bubble({ text, onRemove, delay = 0 }: { text: string; onRemove?: () => void; delay?: number }) {
  const empty = text === NO_CODEWORD || text === REMOVED_CODEWORD;
  return (
    <span
      className="anim-bubble relative mb-1 max-w-[12rem] truncate rounded-2xl bg-white px-3 py-1 text-xl font-bold shadow-[0_3px_0_#dbeaf5]"
      style={{ animationDelay: `${delay}ms` }}
      onClick={(e) => {
        if (!onRemove || empty) return;
        e.stopPropagation();
        onRemove();
      }}
      title={onRemove && !empty ? "Click to remove this Code Word" : undefined}
    >
      {text}
      <span className="absolute -bottom-2 left-1/2 h-0 w-0 -translate-x-1/2 border-x-8 border-t-8 border-x-transparent border-t-white" />
    </span>
  );
}

function Pile({ count }: { count: number }) {
  if (count <= 0) return null;
  const balls = Math.min(count, 6);
  return (
    <div className="relative flex w-full flex-wrap-reverse justify-center" aria-label={`${count} snowballs`}>
      {Array.from({ length: balls }, (_, i) => (
        <span key={i} className="anim-pile relative -mx-1 inline-block h-8 w-8" style={{ animationDelay: `${i * 30}ms` }}>
          <span className="snowball-bold inset-0" />
        </span>
      ))}
      <span
        key={count}
        className="anim-pop-in absolute -right-4 -top-5 flex h-10 min-w-10 items-center justify-center rounded-full bg-berry px-2 text-xl font-bold text-white shadow-[0_3px_0_#17324d44]"
      >
        {count}
      </span>
    </div>
  );
}

function Barrage({ seed }: { seed: string }) {
  // 6 snowballs flying in from off-screen, then a burst.
  const balls = useMemo(
    () =>
      Array.from({ length: 6 }, (_, i) => {
        const angle = (i / 6) * Math.PI * 2 + seed.length;
        return { fx: `${Math.cos(angle) * 70}vw`, fy: `${-Math.abs(Math.sin(angle)) * 60 - 20}vh`, delay: i * 110 };
      }),
    [seed],
  );
  return (
    <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
      {balls.map((b, i) => (
        <span
          key={i}
          className="snowball anim-fly h-8 w-8"
          style={{ ["--fx" as string]: b.fx, ["--fy" as string]: b.fy, animationDelay: `${b.delay}ms`, top: `${30 + (i % 3) * 15}%` }}
        />
      ))}
      <span className="anim-burst absolute h-40 w-40 rounded-full bg-white/90" style={{ animationDelay: "650ms" }} />
    </div>
  );
}

function useNow(intervalMs = 200) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

function participants(state: PublicState): PublicPlayer[] {
  const ids = new Set(state.round?.participantIds ?? []);
  return state.players.filter((p) => ids.has(p.id));
}

// ------------------------------------------------------------------ round phases

function RoundScene({ state, actions, offset }: Props) {
  const round = state.round!;
  const players = participants(state);
  const sitting = state.players.filter((p) => p.sittingOut);
  const now = useNow();
  const n = round.participantIds.length;
  // From targeting on, players stand next to whoever they aim at (and stay there through the splat).
  const grouping = useGroupingOn();
  const seating = grouping && (state.phase === "targeting" || state.phase === "splat" || state.phase === "last_throw") ? (round.aims ?? null) : null;

  let banner: { title: string; sub?: string } = { title: "" };
  let slot: (p: PublicPlayer) => Slot = () => ({});
  let extra: React.ReactNode = null;
  let aims: Record<string, string> | null = null;

  switch (state.phase) {
    case "secret": {
      const acked = new Set(round.ackedIds);
      banner = { title: "Check your phone 🤫", sub: `${round.spyCount} ${round.spyCount > 1 ? "Spies are" : "Spy is"} hiding in the Fort…` };
      slot = (p) => ({ above: acked.has(p.id) ? <span className="text-3xl">👍</span> : undefined });
      break;
    }
    case "codewords": {
      const done = new Set(round.submittedIds);
      banner = { title: "Type your Code Word!", sub: `${done.size} of ${n} Code Words in` };
      slot = (p) => ({
        above: done.has(p.id) ? <span className="anim-bubble rounded-2xl bg-white px-3 text-2xl shadow">💬</span> : <span className="text-2xl opacity-50">✏️</span>,
      });
      break;
    }
    case "reveal":
    case "discussion": {
      const words = round.codewords ?? {};
      banner =
        state.phase === "reveal"
          ? { title: "The Code Words are in!", sub: "Who sounds suspicious?" }
          : { title: "Talk it out! 🗣️", sub: "Who doesn't know the Password?" };
      slot = (p) => ({
        above: (
          <Bubble
            text={words[p.id] ?? NO_CODEWORD}
            delay={state.phase === "reveal" ? players.indexOf(p) * 60 : 0}
            onRemove={() => {
              if (confirm(`Remove ${p.name}'s Code Word "${words[p.id]}"?`)) void actions.run("removeCodeword", { playerId: p.id });
            }}
          />
        ),
      });
      break;
    }
    case "targeting": {
      const thrown = new Set(round.thrownIds);
      const counts = round.targetCounts ?? {};
      const words = round.codewords ?? {};
      banner = { title: "Load your snowball! ☄️", sub: `${thrown.size} of ${n} thrown` };
      aims = round.aims;
      slot = (p) => ({
        above: <Bubble text={words[p.id] ?? NO_CODEWORD} />,
        below: <Pile count={counts[p.id] ?? 0} />,
      });
      break;
    }
    case "splat": {
      const r = splatSequence(state, offset, now);
      banner = r.banner;
      slot = r.slot;
      extra = r.extra;
      break;
    }
    case "last_throw": {
      const spies = new Set(round.spyIds ?? []);
      const guessed = new Set(round.guessedIds);
      const hit = new Set(round.splat?.hits.map((h) => h.id));
      const caught = [...spies].filter((id) => hit.has(id));
      banner = { title: "Last Chance 🎯", sub: `Caught Spies are guessing the Password… ${guessed.size} of ${caught.length} guessed` };
      slot = (p) =>
        spies.has(p.id) && hit.has(p.id)
          ? { mood: "snowy", above: guessed.has(p.id) ? <span className="text-3xl">🎯</span> : <span className="text-3xl">🤔</span> }
          : spies.has(p.id)
            ? { mood: "spy", above: <span className="text-3xl">😎</span> }
            : { mood: hit.has(p.id) ? "snowy" : "normal", dim: true };
      break;
    }
  }

  return (
    <FortScene players={players} slot={slot} aims={aims} seating={seating}>
      <Banner title={banner.title} sub={banner.sub} />
      {extra}
      {sitting.length > 0 && (
        <p className="absolute bottom-[10vh] right-4 z-30 rounded-full bg-white/80 px-4 py-1 text-sm font-semibold">
          Joining next round: {sitting.map((p) => p.name).join(", ")}
        </p>
      )}
    </FortScene>
  );
}

function splatSequence(state: PublicState, offset: number, now: number) {
  const round = state.round!;
  const splat = round.splat!;
  const hits = splat.hits;
  const slipped = new Set(splat.slippedIds);
  const duration = splatDuration(hits.length, splat.slippedIds.length);
  const serverNow = now + offset;
  const start =
    state.pausedRemainingMs != null
      ? serverNow - (duration - state.pausedRemainingMs)
      : (state.phaseEndsAt ?? serverNow) - duration;
  const t = serverNow - start;
  const step = Math.floor((t - SPLAT_TIMING.intro) / SPLAT_TIMING.perHit); // index of the hit in progress
  const inStep = t - SPLAT_TIMING.intro - step * SPLAT_TIMING.perHit;
  const slippedPhase = t >= SPLAT_TIMING.intro + hits.length * SPLAT_TIMING.perHit;
  const counts = round.targetCounts ?? {};

  const revealed = new Map<string, boolean>(); // id -> isSpy
  hits.forEach((h, i) => {
    if (i < step || (i === step && inStep > 900)) revealed.set(h.id, h.isSpy);
  });
  const current = step >= 0 && step < hits.length ? hits[step] : null;
  const playersById = new Map(state.players.map((p) => [p.id, p]));

  let banner: { title: string; sub?: string };
  if (t < SPLAT_TIMING.intro) banner = { title: "Splat! ☄️", sub: hits.length ? "Snowballs away…" : "Nobody threw a snowball!" };
  else if (current) {
    const p = playersById.get(current.id);
    const shown = revealed.has(current.id);
    banner = {
      title: shown ? (current.isSpy ? "Splatted! 🕵️" : "Friendly fire! ❄️") : `${p?.name ?? "?"}…`,
      sub: `${current.votes} snowball${current.votes === 1 ? "" : "s"}`,
    };
  } else if (slipped.size > 0)
    banner = { title: "Slipped away! 🏃", sub: `${slipped.size} ${slipped.size > 1 ? "Spies" : "Spy"} escaped the barrage` };
  else banner = { title: "All Spies caught! 🎉", sub: "The Fort Crew cheers!" };

  const slot = (p: PublicPlayer): Slot => {
    if (revealed.has(p.id)) {
      const isSpy = revealed.get(p.id)!;
      return {
        mood: isSpy ? "spy" : "snowy",
        above: (
          <span className={`anim-bubble whitespace-nowrap rounded-full px-3 py-1 text-lg font-bold text-white shadow ${isSpy ? "bg-[#d62828]" : "bg-ink"}`}>
            {isSpy ? "Splatted!" : "Friendly fire!"}
          </span>
        ),
        className: current?.id === p.id ? "anim-shake" : undefined,
      };
    }
    if (current?.id === p.id) return { mood: "worried", overlay: <Barrage seed={p.id} />, below: <Pile count={counts[p.id] ?? 0} /> };
    if (slippedPhase && slipped.has(p.id))
      return {
        mood: "spy",
        above: <span className="anim-bubble whitespace-nowrap rounded-full bg-ember px-3 py-1 text-lg font-bold text-white shadow">Slipped away!</span>,
      };
    if (slippedPhase && slipped.size === 0) return { mood: "cheer", className: "anim-cheer", overlay: <TossedSnowballs /> };
    return { below: <Pile count={counts[p.id] ?? 0} /> };
  };

  const extra = (
    <>
      <SplatSounds step={step} inStep={inStep} hits={hits.length} slippedPhase={slippedPhase} anySlipped={slipped.size > 0} />
      {slippedPhase && slipped.size > 0 && <RivalFlag />}
    </>
  );
  return { banner, slot, extra };
}

function SplatSounds({ step, inStep, hits, slippedPhase, anySlipped }: { step: number; inStep: number; hits: number; slippedPhase: boolean; anySlipped: boolean }) {
  const played = useRef(new Set<string>());
  useEffect(() => {
    const once = (key: string, fn: () => void) => {
      if (played.current.has(key)) return;
      played.current.add(key);
      fn();
    };
    if (step >= 0 && step < hits) {
      once(`w${step}`, () => play("whoosh"));
      if (inStep > 600) once(`s${step}`, () => play("splat"));
    }
    if (slippedPhase) once("end", () => play(anySlipped ? "boo" : "cheer"));
  }, [step, inStep, hits, slippedPhase, anySlipped]);
  return null;
}

function TossedSnowballs() {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-center">
      <span className="snowball anim-toss h-6 w-6" style={{ animationDelay: `${Math.random() * 600}ms` }} />
    </div>
  );
}

export function RivalFlag() {
  return (
    <div className="pointer-events-none absolute bottom-[6vh] left-0 z-30 h-44 w-28 overflow-hidden">
      <div className="anim-flag absolute bottom-0 left-0 flex h-full flex-col items-start">
        <svg viewBox="0 0 80 110" className="h-full" aria-label="Rival flag">
          <rect x="6" y="4" width="5" height="106" rx="2" fill="#6b4f3a" />
          <path d="M11 8 C30 2 45 16 74 8 L74 48 C45 56 30 42 11 48 Z" fill="#d62828" style={{ animation: "wave-flag 1.2s ease-in-out infinite", transformOrigin: "11px 28px" }} />
          <circle cx="42" cy="28" r="9" fill="white" />
          <path d="M36 26 l4 2 M48 26 l-4 2" stroke="#17324d" strokeWidth="2" strokeLinecap="round" />
          <circle cx="39" cy="31" r="1.4" fill="#17324d" />
          <circle cx="45" cy="31" r="1.4" fill="#17324d" />
        </svg>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ round results

function RoundResults({ state }: Props) {
  const round = state.round!;
  const results = round.results!;
  const [step, setStep] = useState(0);
  useEffect(() => {
    setStep(0);
    const a = setTimeout(() => setStep(1), 7000);
    const b = setTimeout(() => setStep(2), 14000);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [state.phaseSeq]);
  const byId = new Map(state.players.map((p) => [p.id, p]));

  return (
    <div className="relative flex h-full flex-col items-center gap-6 overflow-y-auto px-10 pb-6 pt-2">
      <div className="flex gap-2">
        {["The Password", "Points", "Leaderboard"].map((label, i) => (
          <button key={label} onClick={() => setStep(i)} className={`rounded-full px-4 py-1 font-semibold ${step === i ? "bg-ink text-white" : "bg-white/70"}`}>
            {label}
          </button>
        ))}
      </div>
      {step === 0 && (
        <div className="anim-fade-up flex w-full max-w-5xl flex-col items-center gap-6">
          <p className="text-3xl font-semibold text-ink/80">The Password was</p>
          <p className="anim-trophy rounded-3xl bg-[#fff8e7] px-12 py-4 text-7xl font-bold text-berry shadow-[0_8px_0_#e9d9b0]">{results.password}</p>
          <div className="flex flex-wrap justify-center gap-6">
            {results.guesses.map((g, i) => {
              const p = byId.get(g.id);
              if (!p) return null;
              return (
                <div key={g.id} className="snow-card anim-pop-in flex w-56 flex-col items-center gap-2 p-4" style={{ animationDelay: `${300 + i * 400}ms` }}>
                  <Character id={p.id} hat={p.hat} scarf={p.scarf} mood="spy" size={80} />
                  <p className="text-xl font-bold">{p.name}</p>
                  {g.caught ? (
                    <>
                      <p className={`text-2xl font-bold ${g.correct ? "text-pine" : "text-ink/50 line-through"}`}>{g.guess ?? "(no guess)"}</p>
                      <p className="text-lg">{g.correct ? `✅ Cracked it! +${POINTS.guessed}` : "❌"}</p>
                    </>
                  ) : (
                    <p className="text-lg font-semibold">😎 Slipped away! +{POINTS.survived}</p>
                  )}
                </div>
              );
            })}
          </div>
          {results.allCaught ? (
            <p className="text-3xl font-bold text-pine">Every Spy got splatted! 🎉</p>
          ) : (
            <p className="text-3xl font-bold text-berry">Some Spies slipped away… 🚩</p>
          )}
        </div>
      )}
      {step === 1 && <RoundPoints state={state} />}
      {step === 2 && <Leaderboard players={state.players} title="Leaderboard" />}
    </div>
  );
}

function RoundPoints({ state }: { state: PublicState }) {
  const results = state.round!.results!;
  const spies = new Set(state.round!.spyIds ?? []);
  const rows = state.players
    .filter((p) => state.round!.participantIds.includes(p.id))
    .map((p) => ({ p, pts: results.points[p.id] ?? 0 }))
    .sort((a, b) => b.pts - a.pts);
  return (
    <div className="anim-fade-up w-full max-w-6xl">
      <p className="mb-4 text-center text-5xl font-bold text-white drop-shadow-[0_3px_0_#17324d66]">Points this round</p>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
        {rows.map(({ p, pts }, i) => (
          <div key={p.id} className="snow-card anim-pop-in flex items-center gap-3 p-3" style={{ animationDelay: `${i * 50}ms` }}>
            <Character id={p.id} hat={p.hat} scarf={p.scarf} size={48} mood={spies.has(p.id) ? "spy" : "normal"} />
            <span className="flex-1 truncate text-lg font-bold">{p.name}</span>
            <span className={`text-2xl font-bold ${pts > 0 ? "text-pine" : pts < 0 ? "text-berry" : "text-ink/40"}`}>
              {pts > 0 ? "+" : ""}
              {pts}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Leaderboard({ players, title }: { players: PublicPlayer[]; title: string }) {
  const sorted = [...players].sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
  const medals = ["🥇", "🥈", "🥉"];
  return (
    <div className="anim-fade-up w-full max-w-4xl">
      <p className="mb-4 text-center text-5xl font-bold text-white drop-shadow-[0_3px_0_#17324d66]">{title}</p>
      <ol className="columns-2 gap-4">
        {sorted.map((p, i) => (
          <li key={p.id} className="snow-card anim-fade-up mb-3 flex break-inside-avoid items-center gap-3 px-4 py-2" style={{ animationDelay: `${i * 40}ms` }}>
            <span className="w-10 text-center text-2xl font-bold">{medals[p.rank - 1] ?? `#${p.rank}`}</span>
            <Character id={p.id} hat={p.hat} scarf={p.scarf} size={40} />
            <span className="flex-1 truncate text-xl font-bold">{p.name}</span>
            <span className="text-2xl font-bold tabular-nums">{p.score}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

// ------------------------------------------------------------------ game over

const AWARD_ICONS: Record<string, string> = {
  master_spy: "🕵️",
  sharpshooter: "🎯",
  friendly_fire: "🙈",
  snow_angel: "😇",
  codebreaker: "🔓",
};
const AWARD_MS = 4500;

function GameOver({ state }: Props) {
  const final = state.final!;
  const awards = final.awards;
  const [step, setStep] = useState(0); // 0..awards.length-1 awards, then finale, then leaderboard
  const finaleStep = awards.length;
  const boardStep = awards.length + 1;
  useEffect(() => {
    setStep(0);
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (let i = 1; i <= boardStep; i++) timers.push(setTimeout(() => setStep(i), i * AWARD_MS + (i === boardStep ? 2500 : 0)));
    return () => timers.forEach(clearTimeout);
  }, [state.phaseSeq, boardStep]);
  useEffect(() => {
    if (step < awards.length) play("fanfare");
    if (step === finaleStep) play(final.winner === "crew" ? "cheer" : "boo");
  }, [step, awards.length, finaleStep, final.winner]);

  const byId = new Map(state.players.map((p) => [p.id, p]));
  return (
    <div className="relative flex h-full flex-col items-center overflow-y-auto px-8 pb-6">
      <div className="mb-2 flex gap-2">
        <button className="rounded-full bg-white/70 px-4 py-1 font-semibold" onClick={() => setStep(0)}>
          Replay awards
        </button>
        <button className="rounded-full bg-white/70 px-4 py-1 font-semibold" onClick={() => setStep(boardStep)}>
          Final leaderboard
        </button>
      </div>
      {step < awards.length && (
        <div key={step} className="flex flex-1 flex-col items-center justify-center gap-4">
          <p className="anim-fade-up text-3xl font-semibold uppercase tracking-widest text-ink/70">And the award for…</p>
          <p className="anim-trophy text-9xl">{AWARD_ICONS[awards[step].id] ?? "🏆"}</p>
          <p className="anim-fade-up text-7xl font-bold text-white drop-shadow-[0_4px_0_#17324d66]">{awards[step].title}</p>
          <p className="text-2xl text-ink/80">{awards[step].blurb}</p>
          <div className="flex flex-wrap justify-center gap-6">
            {awards[step].playerIds.map((id, i) => {
              const p = byId.get(id);
              if (!p) return null;
              return (
                <div key={id} className="anim-pop-in flex flex-col items-center" style={{ animationDelay: `${600 + i * 200}ms` }}>
                  <div className="anim-cheer">
                    <Character id={p.id} hat={p.hat} scarf={p.scarf} size={150} mood={awards[step].id === "master_spy" ? "spy" : awards[step].id === "friendly_fire" ? "worried" : "cheer"} />
                  </div>
                  <p className="rounded-full bg-white px-5 py-1 text-3xl font-bold shadow">{p.name}</p>
                </div>
              );
            })}
          </div>
          <p className="text-xl font-semibold text-ink/70">
            {awards[step].id === "master_spy" ? `${awards[step].value} Spy points` : `${awards[step].value} time${awards[step].value === 1 ? "" : "s"}`}
          </p>
        </div>
      )}
      {step === finaleStep && <Finale state={state} />}
      {step >= boardStep && <Leaderboard players={state.players} title="Final leaderboard 🏆" />}
    </div>
  );
}

function Finale({ state }: { state: PublicState }) {
  const final = state.final!;
  const crewWins = final.winner === "crew";
  const players = state.players.slice(0, 30);
  return (
    <div className="absolute inset-0 overflow-hidden">
      <div className="absolute inset-x-0 top-10 z-30 text-center">
        <p className="anim-trophy text-7xl font-bold text-white drop-shadow-[0_4px_0_#17324d66]">
          {crewWins ? "The Fort Crew wins! 🏰" : "The Spies win! 🕵️"}
        </p>
        <p className="mt-3 inline-block rounded-full bg-white/90 px-6 py-2 text-3xl font-semibold shadow">
          Fort Crew {final.teams.crew} · Spies {final.teams.spy}
        </p>
      </div>
      {crewWins ? (
        <FortScene
          players={players}
          reserveTop={220}
          slot={(p) => ({
            mood: "cheer",
            className: "anim-charge",
            delayMs: (players.indexOf(p) % 6) * 380,
            above: <span className="text-3xl">{players.indexOf(p) % 2 ? "📣" : "❄️"}</span>,
          })}
        />
      ) : (
        <>
          <FortScene players={players} reserveTop={220} slot={() => ({ mood: "worried", dim: true })} />
          <div className="absolute inset-x-0 bottom-[3vh] z-30 flex justify-around px-8">
            {Array.from({ length: 7 }, (_, i) => (
              <div key={i} className="anim-overrun" style={{ animationDelay: `${i * 160}ms` }}>
                <div className="anim-cheer" style={{ animationDelay: `${i * 90}ms` }}>
                  <Character id={`rival-${i}`} hat="#d62828" scarf="#1d1d1d" mood="spy" size={130} />
                </div>
              </div>
            ))}
          </div>
          <RivalFlag />
        </>
      )}
    </div>
  );
}
