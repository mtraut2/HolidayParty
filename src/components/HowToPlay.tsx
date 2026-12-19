"use client";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Character, type CharacterMood } from "@/components/Character";
import { MIN_PLAYERS, POINTS } from "@/lib/game/rules";
import { PHASE_DURATIONS } from "@/lib/game/types";

const secs = (ms: number | undefined) => `${Math.round((ms ?? 0) / 1000)}s`;

type Slide = { title: string; badge?: string; body: ReactNode };

function Guy({ id, hat, scarf, mood, label, size = 96 }: { id: string; hat: string; scarf: string; mood?: CharacterMood; label?: ReactNode; size?: number }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <Character id={id} hat={hat} scarf={scarf} mood={mood} size={size} />
      {label && <div className="text-center text-base font-bold md:text-xl">{label}</div>}
    </div>
  );
}

function Phone({ children, tone = "white" }: { children: ReactNode; tone?: "white" | "spy" }) {
  return (
    <div className={`w-40 rounded-[1.6rem] border-4 border-ink p-3 text-center shadow-[0_6px_0_#17324d33] md:w-52 ${tone === "spy" ? "bg-ink text-white" : "bg-white"}`}>
      <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-current opacity-30" />
      {children}
    </div>
  );
}

function Bubble({ children, color = "bg-white" }: { children: ReactNode; color?: string }) {
  return <span className={`rounded-2xl ${color} px-3 py-1 text-lg font-bold shadow-[0_4px_0_#17324d22] md:text-2xl`}>{children}</span>;
}

const Big = ({ children }: { children: ReactNode }) => <p className="text-lg font-medium leading-snug md:text-2xl xl:text-3xl">{children}</p>;

const SLIDES: Slide[] = [
  {
    title: "Snowball Fight",
    badge: "Welcome to the Fort",
    body: (
      <div className="flex flex-col items-center gap-4 md:gap-5">
        <div className="flex flex-wrap items-end justify-center gap-2">
          <Guy id="t-a" hat="#e63946" scarf="#fcbf49" mood="cheer" size={88} />
          <Guy id="t-b" hat="#2a9d8f" scarf="#f77f00" size={88} />
          <Guy id="t-c" hat="#7209b7" scarf="#2ec4b6" mood="spy" size={88} />
          <Guy id="t-d" hat="#4361ee" scarf="#ff477e" mood="cheer" size={88} />
        </div>
        <Big>Everyone in the Fort knows the secret <b>Password</b>… except the <b>Spies</b> hiding among you.</Big>
        <Big>Give clever hints, sniff out the bluffers, and splat the Spies with snowballs!</Big>
      </div>
    ),
  },
  {
    title: "Join on your phone",
    badge: "Step 1",
    body: (
      <div className="flex flex-col items-center gap-6 md:flex-row md:gap-12">
        <Phone>
          <p className="text-sm font-semibold uppercase tracking-widest opacity-60">Room code</p>
          <p className="text-4xl font-bold tracking-widest text-berry">ABCD</p>
          <p className="mt-2 rounded-xl bg-ice px-2 py-1 font-bold">Your name</p>
        </Phone>
        <div className="flex max-w-xl flex-col gap-4 text-left">
          <Big>📷 Scan the QR code on the big screen, or go to the web address and type the <b>room code</b>.</Big>
          <Big>✏️ Pick a name. You get your own snow buddy!</Big>
          <Big>👥 Need at least {MIN_PLAYERS} players. The more, the merrier.</Big>
        </div>
      </div>
    ),
  },
  {
    title: "The Password",
    badge: `Step 2 · ${secs(PHASE_DURATIONS.secret)}`,
    body: (
      <div className="flex flex-col items-center gap-4 md:gap-5">
        <div className="flex flex-wrap items-end justify-center gap-6 md:gap-12">
          <div className="flex items-end gap-3">
            <Phone>
              <p className="text-xs font-semibold uppercase tracking-widest opacity-60">The Password is</p>
              <p className="text-3xl font-bold text-berry">SLED</p>
              <p className="text-xs opacity-70">You're Fort Crew</p>
            </Phone>
            <Guy id="t-b" hat="#2a9d8f" scarf="#f77f00" label="Fort Crew 🏰" size={80} />
          </div>
          <div className="flex items-end gap-3">
            <Phone tone="spy">
              <p className="text-3xl">🕵️</p>
              <p className="text-xl font-bold">You're a Spy</p>
              <p className="text-xs opacity-80">Category: Winter Classics</p>
            </Phone>
            <Guy id="t-c" hat="#7209b7" scarf="#2ec4b6" mood="spy" label="Spy 🕵️" size={80} />
          </div>
        </div>
        <Big>Your phone secretly tells you your role. About <b>1 in 5</b> players is a Spy.</Big>
        <Big>The Password can be a few words, like <b>Mac and Cheese</b>. Spies only see the <b>category</b>. 🤫 Keep your screen to yourself!</Big>
      </div>
    ),
  },
  {
    title: "Code Words",
    badge: `Step 3 · ${secs(PHASE_DURATIONS.codewords)}`,
    body: (
      <div className="flex flex-col items-center gap-4 md:gap-5">
        <div className="flex flex-wrap items-end justify-center gap-4 md:gap-10">
          <Guy id="t-a" hat="#e63946" scarf="#fcbf49" label={<Bubble>Runners</Bubble>} />
          <Guy id="t-b" hat="#2a9d8f" scarf="#f77f00" label={<Bubble>Hill</Bubble>} />
          <Guy id="t-c" hat="#7209b7" scarf="#2ec4b6" mood="spy" label={<Bubble>Cold</Bubble>} />
          <Guy id="t-d" hat="#4361ee" scarf="#ff477e" label={<Bubble>Rosebud</Bubble>} />
        </div>
        <Big>Everyone types a hint that's just <b>ONE word</b>, even when the Password is longer. No hint costs <b>{POINTS.noCodeword}</b>, Spies included!</Big>
        <div className="grid max-w-4xl gap-3 text-left md:grid-cols-2">
          <div className="snow-card p-4">
            <p className="text-lg font-bold md:text-xl">🏰 Fort Crew</p>
            <p className="md:text-lg">Prove you know the Password, but don't make it too obvious or the Spies will figure it out. Using the Password itself costs <b>{POINTS.ruleBreak}</b>.</p>
          </div>
          <div className="snow-card p-4">
            <p className="text-lg font-bold md:text-xl">🕵️ Spies</p>
            <p className="md:text-lg">Bluff! Pick something that fits the category and blend in.</p>
          </div>
        </div>
      </div>
    ),
  },
  {
    title: "Reveal & Discussion",
    badge: `Step 4 · ${secs(PHASE_DURATIONS.discussion)}`,
    body: (
      <div className="flex flex-col items-center gap-4 md:gap-5">
        <div className="flex flex-wrap items-end justify-center gap-4 md:gap-10">
          <Guy id="t-a" hat="#e63946" scarf="#fcbf49" label={<Bubble>Runners</Bubble>} />
          <Guy id="t-b" hat="#2a9d8f" scarf="#f77f00" label={<Bubble>Hill</Bubble>} />
          <Guy id="t-c" hat="#7209b7" scarf="#2ec4b6" mood="worried" label={<Bubble color="bg-sun">Cold 🤔</Bubble>} />
          <Guy id="t-d" hat="#4361ee" scarf="#ff477e" label={<Bubble>Rosebud</Bubble>} />
        </div>
        <Big>All the Code Words appear on the big screen, then the Discussion timer starts.</Big>
        <Big>🗣️ Talk it out! Whose hint seems vague? Who's bluffing? Defend your own word.</Big>
      </div>
    ),
  },
  {
    title: "Load Your Snowball",
    badge: `Step 5 · ${secs(PHASE_DURATIONS.targeting)}`,
    body: (
      <div className="flex flex-col items-center gap-6 md:flex-row md:gap-12">
        <Phone>
          <p className="mb-2 font-bold">Who's a Spy?</p>
          <div className="grid grid-cols-2 gap-1 text-sm font-semibold">
            <span className="rounded-lg bg-ice py-1">Ana</span>
            <span className="rounded-lg bg-berry py-1 text-white">Ben ❄️</span>
            <span className="rounded-lg bg-ice py-1">Cy</span>
            <span className="rounded-lg bg-ice py-1">Dee</span>
          </div>
        </Phone>
        <div className="flex max-w-xl flex-col gap-4 text-left">
          <Big>❄️ On your phone, pick <b>one</b> player to throw your snowball at.</Big>
          <Big>🎯 Everyone can see who's aiming at whom! The players with the most snowballs are <b>splatted</b>, one for each Spy in the game.</Big>
        </div>
      </div>
    ),
  },
  {
    title: "Splat! & Last Chance",
    badge: `Step 6 · ${secs(PHASE_DURATIONS.last_throw)}`,
    body: (
      <div className="flex flex-col items-center gap-4 md:gap-5">
        <div className="flex items-end gap-6 md:gap-12">
          <Guy id="t-c" hat="#7209b7" scarf="#2ec4b6" mood="snowy" label="Splat! 🕵️ Spy caught" size={120} />
          <Guy id="t-a" hat="#e63946" scarf="#fcbf49" mood="cheer" label="Nice throw!" size={120} />
        </div>
        <Big>The big screen shows who got splatted, and whether they were really a Spy.</Big>
        <Big>🎯 <b>Last Chance:</b> a Spy who got splatted can still win back points by guessing the Password!</Big>
      </div>
    ),
  },
  {
    title: "Scoring",
    badge: "Points",
    body: (
      <div className="grid w-full max-w-4xl gap-4 text-left md:grid-cols-2">
        <div className="snow-card flex flex-col gap-2 p-5">
          <p className="text-2xl font-bold md:text-3xl">🏰 Fort Crew</p>
          <p className="text-lg md:text-2xl"><b className="text-pine">+{POINTS.hitSpy}</b> for throwing your snowball at a Spy</p>
          <p className="text-lg md:text-2xl"><b className="text-pine">+{POINTS.spyCaught}</b> for every Spy the Fort splats, even if you missed</p>
          <p className="text-lg md:text-2xl"><b className="text-berry">{POINTS.ruleBreak}</b> if your Code Word gives away the Password</p>
        </div>
        <div className="snow-card flex flex-col gap-2 p-5">
          <p className="text-2xl font-bold md:text-3xl">🕵️ Spies</p>
          <p className="text-lg md:text-2xl"><b className="text-pine">+{POINTS.survived}</b> for not getting splatted</p>
          <p className="text-lg md:text-2xl"><b className="text-pine">+{POINTS.guessed}</b> if you get splatted but guess the Password</p>
        </div>
        <p className="snow-card p-3 text-center text-lg font-medium md:col-span-2 md:text-2xl">
          🤐 <b>Everyone:</b> <b className="text-berry">{POINTS.noCodeword}</b> if you don't send a Code Word
        </p>
        <p className="text-center text-lg font-medium md:col-span-2 md:text-2xl">New roles every round, and everyone gets a fair shot at being a Spy. Highest score wins! 🏆</p>
      </div>
    ),
  },
  {
    title: "Quick tips",
    badge: "Ready?",
    body: (
      <div className="flex max-w-3xl flex-col gap-4 text-left">
        <Big>🤫 Keep your phone hidden. Your role is secret!</Big>
        <Big>☝️ Code Words are always ONE word, no spaces (even if the Password is "Mac and Cheese"). Always send one, or lose {-POINTS.noCodeword} points!</Big>
        <Big>🎅 Keep it clean, or you'll land on the naughty list.</Big>
        <Big>📱 Lost connection? Scan the QR code on the big screen. You'll pop right back in.</Big>
        <Big>⏱️ Watch the timer on the big screen. Snow falls faster when time is running out!</Big>
      </div>
    ),
  },
];

/** Full-screen "How to play" slideshow. Arrow keys / buttons to move, Esc to close. */
export function HowToPlay({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(0);
  const last = SLIDES.length - 1;
  const go = useCallback((d: number) => setI((n) => Math.min(last, Math.max(0, n + d))), [last]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") {
        e.preventDefault();
        go(1);
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        go(-1);
      } else if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, onClose]);

  // Rendered at the top of the page so nothing on the host screen can cover it.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  const slide = SLIDES[i];
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="How to play"
      className="fixed inset-0 z-[100] flex flex-col bg-gradient-to-b from-sky-top to-sky-bottom"
    >
      <div className="flex items-center justify-between px-4 py-3 md:px-8">
        <p className="font-bold text-white drop-shadow-[0_2px_0_#17324d55] md:text-xl">📖 How to play</p>
        <button className="btn btn-secondary px-4 py-2" onClick={onClose}>
          ✕ Close
        </button>
      </div>

      <div key={i} className="anim-fade-up flex min-h-0 flex-1 flex-col items-center gap-3 overflow-y-auto px-5 pb-4 text-center md:gap-5 md:px-12">
        {slide.badge && (
          <span className="rounded-full bg-white/80 px-4 py-1 text-sm font-bold uppercase tracking-widest text-ink/70 md:text-lg">{slide.badge}</span>
        )}
        <h2 className="text-4xl font-bold text-white drop-shadow-[0_3px_0_#17324d55] md:text-6xl">{slide.title}</h2>
        <div className="flex w-full flex-1 flex-col items-center justify-center gap-4">{slide.body}</div>
      </div>

      <div className="flex items-center justify-between gap-3 bg-white/70 px-4 py-3 backdrop-blur md:px-8">
        <button className="btn btn-secondary whitespace-nowrap px-4 py-2 md:px-5 md:text-xl" onClick={() => go(-1)} disabled={i === 0}>
          ◀ Back
        </button>
        <span className="font-bold text-ink/70 sm:hidden">{i + 1} / {SLIDES.length}</span>
        <div className="hidden gap-2 sm:flex" aria-label={`Slide ${i + 1} of ${SLIDES.length}`}>
          {SLIDES.map((s, n) => (
            <button
              key={s.title}
              aria-label={`Go to ${s.title}`}
              onClick={() => setI(n)}
              className={`h-3 rounded-full transition-all md:h-4 ${n === i ? "w-8 bg-berry md:w-10" : "w-3 bg-ink/25 md:w-4"}`}
            />
          ))}
        </div>
        {i < last ? (
          <button className="btn btn-primary whitespace-nowrap px-4 py-2 md:px-5 md:text-xl" onClick={() => go(1)}>
            Next ▶
          </button>
        ) : (
          <button className="btn btn-primary whitespace-nowrap px-4 py-2 md:px-5 md:text-xl" onClick={onClose}>
            Let's play! ❄️
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
