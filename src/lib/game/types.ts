// Shapes shared by the server and the browser. Nothing secret lives in
// PublicState: it is broadcast to everyone in the room.

export type Phase =
  | "lobby"
  | "secret"
  | "codewords"
  | "reveal"
  | "discussion"
  | "targeting"
  | "splat"
  | "last_throw"
  | "round_results"
  | "game_over";

export const PHASE_LABELS: Record<Phase, string> = {
  lobby: "The Fort",
  secret: "The Password",
  codewords: "Code Words",
  reveal: "Reveal",
  discussion: "Discussion",
  targeting: "Load Your Snowball",
  splat: "Splat!",
  last_throw: "The Last Chance",
  round_results: "Round Results",
  game_over: "Game Over",
};

/** Timed phases (ms). Phases not listed here wait for the host. */
export const PHASE_DURATIONS: Partial<Record<Phase, number>> = {
  secret: 10_000,
  codewords: 40_000,
  reveal: 6_000, // Code Words pop up, then Discussion starts by itself
  discussion: 75_000,
  targeting: 30_000,
  last_throw: 20_000,
};

export const SPLAT_TIMING = { intro: 2500, perHit: 3500, slipped: 3500, outro: 2000 };
export function splatDuration(hits: number, slipped: number): number {
  return SPLAT_TIMING.intro + hits * SPLAT_TIMING.perHit + (slipped > 0 ? SPLAT_TIMING.slipped : 0) + SPLAT_TIMING.outro;
}

export const NO_CODEWORD = "🤐";
export const REMOVED_CODEWORD = "❄️";
export const ONLINE_WINDOW_MS = 20_000;

export type Settings = { rounds: number; packIds: string[]; sound: boolean };

export type PublicPlayer = {
  id: string;
  name: string;
  hat: string;
  scarf: string;
  score: number;
  rank: number;
  online: boolean;
  isBot: boolean;
  sittingOut: boolean; // joined mid-game, plays from next round
};

export type PackSummary = { id: string; name: string; category: string; count: number };

export type SplatHit = { id: string; isSpy: boolean; votes: number };

export type PublicRound = {
  number: number;
  category: string;
  participantIds: string[];
  spyCount: number;
  ackedIds: string[];
  submittedIds: string[]; // Code Words submitted (values hidden until reveal)
  codewords: Record<string, string> | null; // from reveal onward
  thrownIds: string[]; // players who have picked a target
  targetCounts: Record<string, number> | null; // snowballs per target, from targeting onward
  aims: Record<string, string> | null; // thrower -> target, live from targeting onward (no roles in it)
  splat: { hits: SplatHit[]; slippedIds: string[]; votes: Record<string, string> } | null;
  spyIds: string[] | null; // from splat onward
  guessedIds: string[]; // caught Spies who submitted a Last Chance guess
  results: {
    password: string;
    guesses: { id: string; caught: boolean; guess: string | null; correct: boolean }[];
    points: Record<string, number>;
    allCaught: boolean;
  } | null;
};

export type FinalResults = {
  awards: { id: string; title: string; blurb: string; playerIds: string[]; value: number }[];
  teams: { crew: number; spy: number };
  winner: "crew" | "spy";
};

export type PublicState = {
  roomId: string;
  code: string;
  version: number;
  serverNow: number;
  phase: Phase;
  phaseSeq: number;
  phaseEndsAt: number | null;
  pausedRemainingMs: number | null;
  roundNumber: number;
  gameNumber: number;
  settings: Settings;
  devMode: boolean;
  players: PublicPlayer[];
  round: PublicRound | null;
  final: FinalResults | null;
  packs: PackSummary[];
};

export type MyState = {
  id: string;
  name: string;
  hat: string;
  scarf: string;
  score: number;
  rank: number;
  role: "crew" | "spy" | "sitout" | null; // null = no round in progress
  password: string | null; // only for Fort Crew, only during the round
  category: string | null;
  acked: boolean;
  codeword: string | null;
  target: string | null;
  guess: string | null;
  roundPoints: { reason: string; points: number }[] | null;
};

export type MeResponse = { state: PublicState; me: MyState };
