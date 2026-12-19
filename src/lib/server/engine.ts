import "server-only";
import {
  MIN_PLAYERS,
  POINTS,
  ROUNDS_DEFAULT,
  ROUNDS_MAX,
  ROUNDS_MIN,
  computeAwards,
  computeHits,
  guessMatches,
  pickSpies,
  revealsPassword,
  scoreRound,
  tallyVotes,
  teamTotals,
  type RoundRecord,
  type ScoreEvent,
  checkCodewordFormat,
  MAX_GUESS_LENGTH,
} from "@/lib/game/rules";
import { isProfane } from "@/lib/game/profanity";
import {
  NO_CODEWORD,
  ONLINE_WINDOW_MS,
  PHASE_DURATIONS,
  REMOVED_CODEWORD,
  splatDuration,
  type FinalResults,
  type MyState,
  type Phase,
  type PublicPlayer,
  type PublicRound,
  type PublicState,
  type Settings,
} from "@/lib/game/types";
import { broadcastState } from "./broadcast";
import { isTransient, resetSql, sql, type Tx } from "./db";
import { loadPacks, summarize, type WordPack } from "./packs";
import { mark } from "./timing";

// ---------------------------------------------------------------- rows

export type RoomRow = {
  id: string;
  code: string;
  host_token_hashes: string[];
  host_pin_hash: string;
  pin_attempts: number;
  settings: Settings;
  phase: Phase;
  phase_seq: number;
  phase_started_at: Date;
  phase_ends_at: Date | null;
  paused_remaining_ms: number | null;
  round_number: number;
  game_number: number;
  used_words: string[];
  dev_mode: boolean;
  version: number;
};

export type PlayerRow = {
  id: string;
  room_id: string;
  token_hash: string;
  name: string;
  name_key: string;
  hat_color: string;
  scarf_color: string;
  score: number;
  active_from_round: number;
  is_bot: boolean;
  kicked: boolean;
  last_seen: Date;
  joined_at: Date;
};

export type RoundRow = {
  id: string;
  room_id: string;
  game_number: number;
  round_number: number;
  pack_id: string;
  category: string;
  password: string;
  alternates: string[];
  participant_ids: string[];
  spy_ids: string[];
  hit_ids: string[] | null;
  scored: boolean;
};

export type SubmissionRow = {
  id: string;
  round_id: string;
  player_id: string;
  kind: "ack" | "codeword" | "target" | "guess";
  value: string;
  flagged: boolean;
  removed: boolean;
  correct: boolean | null;
};

export const NAUGHTY_LIST = "Whoa, that one puts you on the naughty list! ❄️ Try a different word.";

export class GameError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export function defaultSettings(packs: WordPack[]): Settings {
  return { rounds: ROUNDS_DEFAULT, packIds: packs.filter((p) => p.words.length > 0).map((p) => p.id), sound: true };
}

export function isOnline(p: Pick<PlayerRow, "is_bot" | "last_seen">, now = Date.now()): boolean {
  return p.is_bot || now - new Date(p.last_seen).getTime() < ONLINE_WINDOW_MS;
}

// ---------------------------------------------------------------- transactions

export type Ctx = { tx: Tx; room: RoomRow; changed: boolean };

/**
 * Runs `fn` with the room row locked (SELECT ... FOR UPDATE), so concurrent
 * phone requests can't race each other. If `fn` marks the context as changed,
 * the room version is bumped and the new public state is broadcast.
 */
export async function withRoom<T>(
  code: string,
  fn: (ctx: Ctx) => Promise<T>,
): Promise<{ value: T; state: PublicState | null; roomId: string }> {
  let roomId = "";
  let changed = false;
  const attempt = () => sql().begin(async (tx) => {
    changed = false;
    mark("begin");
    const [room] = await tx<RoomRow[]>`select * from snowball.rooms where code = ${code.toUpperCase()} for update`;
    mark("lock");
    if (!room) throw new GameError("Room not found. Check the code?", 404);
    roomId = room.id;
    const ctx: Ctx = { tx, room, changed: false };
    const out = await fn(ctx);
    if (ctx.changed) {
      await tx`update snowball.rooms set version = version + 1, updated_at = now() where id = ${room.id}`;
      changed = true;
    }
    mark("work");
    return out;
  });
  let result: unknown;
  try {
    result = await attempt();
  } catch (err) {
    // The transaction rolled back, so running it again is safe.
    if (!isTransient(err)) throw err;
    if ((err as { code?: string }).code?.startsWith("40") !== true) resetSql();
    await new Promise((r) => setTimeout(r, 50 + Math.random() * 150));
    mark("retry");
    result = await attempt();
  }
  mark("commit");
  let state: PublicState | null = null;
  if (changed) {
    state = await buildPublicState(roomId);
    mark("state");
    await broadcastState(state);
    mark("broadcast");
  }
  return { value: result as T, state, roomId };
}

async function setPhase(ctx: Ctx, phase: Phase, durationMs: number | null) {
  const endsAt = durationMs == null ? null : new Date(Date.now() + durationMs);
  const [room] = await ctx.tx<RoomRow[]>`
    update snowball.rooms set phase = ${phase}, phase_seq = phase_seq + 1, phase_started_at = now(),
      phase_ends_at = ${endsAt}, paused_remaining_ms = null
    where id = ${ctx.room.id} returning *`;
  ctx.room = room;
  ctx.changed = true;
}

/** Spies who got splatted this round: they get the Last Chance. */
function caughtSpies(round: RoundRow): string[] {
  const hits = round.hit_ids ?? [];
  return round.spy_ids.filter((id) => hits.includes(id));
}

async function currentRound(ctx: Ctx): Promise<RoundRow | null> {
  if (ctx.room.round_number < 1) return null;
  const [r] = await ctx.tx<RoundRow[]>`
    select * from snowball.rounds where room_id = ${ctx.room.id} and game_number = ${ctx.room.game_number}
      and round_number = ${ctx.room.round_number}`;
  return r ?? null;
}

async function roomPlayers(q: Tx | ReturnType<typeof sql>, roomId: string): Promise<PlayerRow[]> {
  return q<PlayerRow[]>`select * from snowball.players where room_id = ${roomId} and not kicked order by joined_at, id`;
}

// ---------------------------------------------------------------- round lifecycle

function chooseWord(packs: WordPack[], packIds: string[], used: string[]) {
  const selected = packs.filter((p) => packIds.includes(p.id) && p.words.length > 0);
  const pool = selected.length ? selected : packs.filter((p) => p.words.length > 0);
  if (pool.length === 0) throw new GameError("No words available. Add words to a pack on the admin page.");
  const usedSet = new Set(used);
  let options = pool.flatMap((p) => p.words.map((w) => ({ pack: p, word: w })));
  const fresh = options.filter((o) => !usedSet.has(`${o.pack.id}:${o.word.word}`));
  let resetUsed = false;
  if (fresh.length > 0) options = fresh;
  else resetUsed = true;
  const pick = options[Math.floor(Math.random() * options.length)];
  return { ...pick, resetUsed };
}

export async function startGame(ctx: Ctx) {
  if (ctx.room.phase !== "lobby") throw new GameError("The game has already started.");
  const players = await roomPlayers(ctx.tx, ctx.room.id);
  if (players.length < MIN_PLAYERS) throw new GameError(`You need at least ${MIN_PLAYERS} players to start.`);
  await ctx.tx`update snowball.players set active_from_round = 1, score = 0 where room_id = ${ctx.room.id}`;
  await startRound(ctx, 1);
}

async function startRound(ctx: Ctx, roundNumber: number) {
  const players = await roomPlayers(ctx.tx, ctx.room.id);
  const participants = players.filter((p) => p.active_from_round <= roundNumber);
  if (participants.length < 3) {
    await finishGame(ctx);
    return;
  }
  const packs = await loadPacks(ctx.tx);
  const { pack, word, resetUsed } = chooseWord(packs, ctx.room.settings.packIds, ctx.room.used_words);
  const key = `${pack.id}:${word.word}`;
  const used = resetUsed ? [key] : [...ctx.room.used_words, key];
  // Spy turns so far this game, so players who haven't been a Spy are more likely to be next.
  const past = await ctx.tx<{ spy_ids: string[] }[]>`
    select spy_ids from snowball.rounds where room_id = ${ctx.room.id} and game_number = ${ctx.room.game_number}`;
  const spyTurns = new Map<string, number>();
  for (const r of past) for (const id of r.spy_ids) spyTurns.set(id, (spyTurns.get(id) ?? 0) + 1);
  const spies = pickSpies(participants.map((p) => p.id), Math.random, spyTurns);

  await ctx.tx`
    insert into snowball.rounds (room_id, game_number, round_number, pack_id, category, password, alternates, participant_ids, spy_ids)
    values (${ctx.room.id}, ${ctx.room.game_number}, ${roundNumber}, ${pack.id}, ${pack.category}, ${word.word},
      ${ctx.tx.json(word.alternates ?? [])}, ${participants.map((p) => p.id)}, ${spies})
    on conflict (room_id, game_number, round_number) do nothing`;
  await ctx.tx`update snowball.rooms set round_number = ${roundNumber}, used_words = ${ctx.tx.json(used)} where id = ${ctx.room.id}`;
  ctx.room.round_number = roundNumber;
  ctx.room.used_words = used;
  await setPhase(ctx, "secret", PHASE_DURATIONS.secret!);
}

async function finishGame(ctx: Ctx) {
  await setPhase(ctx, "game_over", null);
}

/** Moves to the next phase. Safe to call from any phase. */
export async function advance(ctx: Ctx) {
  const phase = ctx.room.phase;
  const round = await currentRound(ctx);
  switch (phase) {
    case "lobby":
      return startGame(ctx);
    case "secret":
      return setPhase(ctx, "codewords", PHASE_DURATIONS.codewords!);
    case "codewords":
      return setPhase(ctx, "reveal", PHASE_DURATIONS.reveal!);
    case "reveal":
      return setPhase(ctx, "discussion", PHASE_DURATIONS.discussion!);
    case "discussion":
      return setPhase(ctx, "targeting", PHASE_DURATIONS.targeting!);
    case "targeting": {
      if (!round) return finishGame(ctx);
      const votes = await roundVotes(ctx.tx, round);
      const hits = computeHits(tallyVotes(votes), round.spy_ids.length);
      await ctx.tx`update snowball.rounds set hit_ids = ${hits} where id = ${round.id}`;
      const slipped = round.spy_ids.filter((id) => !hits.includes(id));
      return setPhase(ctx, "splat", splatDuration(hits.length, slipped.length));
    }
    case "splat": {
      // Last Chance: only Spies who got splatted guess the Password. No one caught? Straight to results.
      if (round && caughtSpies(round).length > 0) return setPhase(ctx, "last_throw", PHASE_DURATIONS.last_throw!);
      if (round) await scoreCurrentRound(ctx, round);
      return setPhase(ctx, "round_results", null);
    }
    case "last_throw": {
      if (round) await scoreCurrentRound(ctx, round);
      return setPhase(ctx, "round_results", null);
    }
    case "round_results": {
      if (ctx.room.round_number >= ctx.room.settings.rounds) return finishGame(ctx);
      return startRound(ctx, ctx.room.round_number + 1);
    }
    case "game_over":
      return;
  }
}

async function roundVotes(q: Tx | ReturnType<typeof sql>, round: RoundRow): Promise<Map<string, string>> {
  const rows = await q<SubmissionRow[]>`select * from snowball.submissions where round_id = ${round.id} and kind = 'target'`;
  const participants = new Set(round.participant_ids);
  return new Map(rows.filter((r) => participants.has(r.player_id)).map((r) => [r.player_id, r.value]));
}

async function scoreCurrentRound(ctx: Ctx, round: RoundRow) {
  if (round.scored) return;
  await ctx.tx`update snowball.rounds set scored = true where id = ${round.id}`;
  const subs = await ctx.tx<SubmissionRow[]>`select * from snowball.submissions where round_id = ${round.id}`;
  const votes = new Map(subs.filter((s) => s.kind === "target").map((s) => [s.player_id, s.value]));
  const correctGuessers = subs.filter((s) => s.kind === "guess" && s.correct).map((s) => s.player_id);
  const ruleBreakers = subs.filter((s) => s.kind === "codeword" && s.flagged).map((s) => s.player_id);
  const codewordSenders = subs.filter((s) => s.kind === "codeword").map((s) => s.player_id);
  const events = scoreRound({
    participantIds: round.participant_ids,
    spyIds: round.spy_ids,
    votes,
    hitIds: round.hit_ids ?? [],
    correctGuessers,
    ruleBreakers,
    codewordSenders,
  });
  for (const e of events) {
    await ctx.tx`
      insert into snowball.score_events (room_id, game_number, round_id, player_id, role, reason, points)
      values (${ctx.room.id}, ${ctx.room.game_number}, ${round.id}, ${e.playerId}, ${e.role}, ${e.reason}, ${e.points})`;
  }
  const totals = new Map<string, number>();
  for (const e of events) totals.set(e.playerId, (totals.get(e.playerId) ?? 0) + e.points);
  for (const [id, pts] of totals) await ctx.tx`update snowball.players set score = score + ${pts} where id = ${id}`;
}

/** Ends a phase early once every online player who needs to act has acted. */
export async function maybeAdvanceEarly(ctx: Ctx) {
  const kindByPhase: Partial<Record<Phase, SubmissionRow["kind"]>> = {
    secret: "ack",
    codewords: "codeword",
    targeting: "target",
    last_throw: "guess",
  };
  const kind = kindByPhase[ctx.room.phase];
  if (!kind || ctx.room.paused_remaining_ms != null) return;
  const round = await currentRound(ctx);
  if (!round) return;
  const players = await ctx.tx<PlayerRow[]>`
    select * from snowball.players where id = any(${round.participant_ids}) and not kicked`;
  const needed = players.filter(
    (p) => isOnline(p) && (kind !== "guess" || caughtSpies(round).includes(p.id)),
  );
  if (needed.length === 0) return;
  const done = await ctx.tx<{ player_id: string }[]>`
    select player_id from snowball.submissions where round_id = ${round.id} and kind = ${kind}`;
  const doneSet = new Set(done.map((d) => d.player_id));
  if (needed.every((p) => doneSet.has(p.id))) await advance(ctx);
}

/** Advances if the phase timer has run out. Also lets dev bots act. */
export async function tick(ctx: Ctx) {
  const r = ctx.room;
  if (r.dev_mode) await runBots(ctx);
  if (ctx.room.phase_seq !== r.phase_seq) return;
  if (r.paused_remaining_ms == null && r.phase_ends_at && new Date(r.phase_ends_at).getTime() <= Date.now()) {
    await advance(ctx);
  } else {
    await maybeAdvanceEarly(ctx);
  }
}

// ---------------------------------------------------------------- player actions

export async function submitAction(
  ctx: Ctx,
  player: PlayerRow,
  type: "ack" | "codeword" | "target" | "guess",
  rawValue: string,
  force = false,
): Promise<{ ok: true } | { ok: false; error: string; warning?: true }> {
  const round = await currentRound(ctx);
  const phaseFor = { ack: "secret", codeword: "codewords", target: "targeting", guess: "last_throw" } as const;
  if (!round || ctx.room.phase !== phaseFor[type])
    return { ok: false, error: "Too late. The game has moved on!" };
  if (!round.participant_ids.includes(player.id))
    return { ok: false, error: "You're sitting this round out. You'll play the next one!" };
  if (ctx.room.paused_remaining_ms != null) return { ok: false, error: "The game is paused." };

  const [existing] = await ctx.tx<SubmissionRow[]>`
    select * from snowball.submissions where round_id = ${round.id} and player_id = ${player.id} and kind = ${type}`;
  if (existing) return type === "ack" ? { ok: true } : { ok: false, error: "You've already sent that one." };

  const isSpy = round.spy_ids.includes(player.id);
  let value = "ok";
  let flagged = false;
  let correct: boolean | null = null;

  if (type === "codeword") {
    const check = checkCodewordFormat(rawValue);
    if (!check.ok) return check;
    if (isProfane(check.value)) return { ok: false, error: NAUGHTY_LIST };
    value = check.value;
    // Never blocked or hidden: either would tell everyone (and the player) that
    // the word was the Password. It's shown as typed, and a Fort Crew player
    // who gave the Password away quietly gets a penalty at the round results.
    flagged = revealsPassword(value, round.password, round.alternates, round.category);
    // Heads-up for Fort Crew only. A Spy's hint is never checked, so Spies get
    // the same response whatever they type and can't use this to probe.
    if (flagged && !isSpy && !force)
      return {
        ok: false,
        warning: true,
        error: `Heads up: "${value}" gives away the Password. Change it, or send it anyway for −${-POINTS.ruleBreak} points.`,
      };
  } else if (type === "target") {
    if (rawValue === player.id) return { ok: false, error: "You can't hit yourself!" };
    if (!round.participant_ids.includes(rawValue)) return { ok: false, error: "Pick someone who's playing this round." };
    value = rawValue;
  } else if (type === "guess") {
    if (!isSpy) return { ok: false, error: "Only caught Spies take the Last Chance." };
    if (!caughtSpies(round).includes(player.id)) return { ok: false, error: "You slipped away, so no Last Chance needed!" };
    value = rawValue.trim().slice(0, MAX_GUESS_LENGTH);
    if (!value) return { ok: false, error: "Type your guess first." };
    if (isProfane(value)) return { ok: false, error: NAUGHTY_LIST };
    correct = guessMatches(value, round.password, round.alternates);
  }

  await ctx.tx`
    insert into snowball.submissions (round_id, player_id, kind, value, flagged, correct)
    values (${round.id}, ${player.id}, ${type}, ${value}, ${flagged}, ${correct})
    on conflict do nothing`;
  ctx.changed = true;
  await maybeAdvanceEarly(ctx);
  return { ok: true };
}

// ---------------------------------------------------------------- host actions

export async function pause(ctx: Ctx) {
  const r = ctx.room;
  if (r.paused_remaining_ms != null || !r.phase_ends_at) return;
  const remaining = Math.max(0, new Date(r.phase_ends_at).getTime() - Date.now());
  await ctx.tx`update snowball.rooms set paused_remaining_ms = ${remaining}, phase_ends_at = null where id = ${r.id}`;
  ctx.changed = true;
}

export async function resume(ctx: Ctx) {
  const r = ctx.room;
  if (r.paused_remaining_ms == null) return;
  const endsAt = new Date(Date.now() + r.paused_remaining_ms);
  await ctx.tx`update snowball.rooms set paused_remaining_ms = null, phase_ends_at = ${endsAt} where id = ${r.id}`;
  ctx.changed = true;
}

export async function addTime(ctx: Ctx, ms: number) {
  const r = ctx.room;
  if (r.paused_remaining_ms != null) {
    await ctx.tx`update snowball.rooms set paused_remaining_ms = paused_remaining_ms + ${ms} where id = ${r.id}`;
  } else if (r.phase_ends_at) {
    const base = Math.max(Date.now(), new Date(r.phase_ends_at).getTime());
    await ctx.tx`update snowball.rooms set phase_ends_at = ${new Date(base + ms)} where id = ${r.id}`;
  } else return;
  ctx.changed = true;
}

export async function updateSettings(ctx: Ctx, input: Partial<Settings>) {
  const s = { ...ctx.room.settings };
  if (input.rounds != null) s.rounds = Math.min(ROUNDS_MAX, Math.max(ROUNDS_MIN, Math.round(Number(input.rounds)) || ROUNDS_DEFAULT));
  if (Array.isArray(input.packIds)) s.packIds = input.packIds.map(String).slice(0, 50);
  if (input.sound != null) s.sound = Boolean(input.sound);
  if (ctx.room.phase !== "lobby" && input.rounds != null) {
    // Mid-game: allow changing the number of rounds, but never below the current round.
    s.rounds = Math.max(s.rounds, ctx.room.round_number);
  }
  await ctx.tx`update snowball.rooms set settings = ${ctx.tx.json(s)} where id = ${ctx.room.id}`;
  ctx.room.settings = s;
  ctx.changed = true;
}

export async function removeCodeword(ctx: Ctx, playerId: string) {
  const round = await currentRound(ctx);
  if (!round) return;
  await ctx.tx`update snowball.submissions set removed = true where round_id = ${round.id} and player_id = ${playerId} and kind = 'codeword'`;
  ctx.changed = true;
}

export async function kickPlayer(ctx: Ctx, playerId: string) {
  await ctx.tx`update snowball.players set kicked = true where id = ${playerId} and room_id = ${ctx.room.id}`;
  ctx.changed = true;
  await maybeAdvanceEarly(ctx);
}

export async function endGame(ctx: Ctx) {
  if (ctx.room.phase === "lobby" || ctx.room.phase === "game_over") return;
  await finishGame(ctx);
}

export async function playAgain(ctx: Ctx) {
  await ctx.tx`update snowball.players set score = 0, active_from_round = 1 where room_id = ${ctx.room.id}`;
  await ctx.tx`update snowball.rooms set game_number = game_number + 1, round_number = 0 where id = ${ctx.room.id}`;
  ctx.room.game_number += 1;
  ctx.room.round_number = 0;
  await setPhase(ctx, "lobby", null);
}

// ---------------------------------------------------------------- dev bots

const BOT_NAMES = ["Frosty Bot", "Sleet Bot", "Flurry Bot", "Mitten Bot", "Slush Bot", "Icy Bot", "Drift Bot", "Puffin Bot", "Glacier Bot", "Pebble Bot", "Tundra Bot", "Cocoa Bot", "Parka Bot", "Hail Bot", "Breeze Bot", "Cinder Bot", "Maple Bot", "Juniper Bot", "Aspen Bot", "Willow Bot", "Birch Bot", "Pine Bot", "Cedar Bot", "Fern Bot", "Moss Bot", "Clover Bot", "Sage Bot", "Basil Bot", "Thyme Bot", "Mint Bot"];
const BOT_HINTS = ["cold", "white", "fluffy", "warm", "crunchy", "sweet", "winter", "frozen", "cozy", "fast", "round", "soft", "outside", "tasty", "slippery", "bright", "snowy", "wooden", "fuzzy", "steamy", "hilly", "loud", "quiet", "tall"];

export function devBotsAllowed(): boolean {
  return process.env.ENABLE_DEV_BOTS === "true" || process.env.NODE_ENV !== "production";
}

export async function addBots(ctx: Ctx, count: number, makePlayer: (name: string) => Promise<void>) {
  const existing = await roomPlayers(ctx.tx, ctx.room.id);
  const names = new Set(existing.map((p) => p.name_key));
  let added = 0;
  for (const name of BOT_NAMES) {
    if (added >= count) break;
    if (names.has(name.toLowerCase())) continue;
    await makePlayer(name);
    added++;
  }
  await ctx.tx`update snowball.rooms set dev_mode = true where id = ${ctx.room.id}`;
  ctx.room.dev_mode = true;
  ctx.changed = true;
}

async function runBots(ctx: Ctx) {
  const round = await currentRound(ctx);
  if (!round || ctx.room.paused_remaining_ms != null) return;
  const kind = ({ secret: "ack", codewords: "codeword", targeting: "target", last_throw: "guess" } as const)[
    ctx.room.phase as "secret" | "codewords" | "targeting" | "last_throw"
  ];
  if (!kind) return;
  const bots = await ctx.tx<PlayerRow[]>`
    select p.* from snowball.players p where p.room_id = ${ctx.room.id} and p.is_bot and not p.kicked
      and p.id = any(${round.participant_ids})
      and not exists (select 1 from snowball.submissions s where s.round_id = ${round.id} and s.player_id = p.id and s.kind = ${kind})`;
  const elapsed = Date.now() - new Date(ctx.room.phase_started_at).getTime();
  if (elapsed < 1500) return;
  const packs = kind === "guess" ? await loadPacks(ctx.tx) : [];
  for (const bot of bots) {
    if (Math.random() > 0.3) continue;
    const isSpy = round.spy_ids.includes(bot.id);
    let value = "ok";
    if (kind === "codeword") {
      // Now and then a Fort Crew bot gives the Password away, to exercise the penalty.
      value = !isSpy && Math.random() < 0.05 ? round.password.replace(/\s+/g, "") : BOT_HINTS[Math.floor(Math.random() * BOT_HINTS.length)];
    } else if (kind === "target") {
      const others = round.participant_ids.filter((id) => id !== bot.id);
      value = others[Math.floor(Math.random() * others.length)];
    } else if (kind === "guess") {
      if (!caughtSpies(round).includes(bot.id)) continue;
      const pack = packs.find((p) => p.id === round.pack_id);
      const words = pack?.words.map((w) => w.word) ?? [round.password];
      value = Math.random() < 0.3 ? round.password : words[Math.floor(Math.random() * words.length)];
    }
    const seq = ctx.room.phase_seq;
    await submitAction(ctx, bot, kind, value, true);
    if (ctx.room.phase_seq !== seq) break; // everyone done: the phase moved on
  }
}

// ---------------------------------------------------------------- views

function rankPlayers(players: { id: string; score: number }[]): Map<string, number> {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  const ranks = new Map<string, number>();
  sorted.forEach((p, i) => {
    const prev = sorted[i - 1];
    ranks.set(p.id, prev && prev.score === p.score ? ranks.get(prev.id)! : i + 1);
  });
  return ranks;
}

const AFTER_REVEAL: Phase[] = ["reveal", "discussion", "targeting", "splat", "last_throw", "round_results"];
const AFTER_TARGETING: Phase[] = ["targeting", "splat", "last_throw", "round_results"];
const AFTER_SPLAT: Phase[] = ["splat", "last_throw", "round_results"];

/** The state everyone may see. Contains NO roles and NO Password before the reveal. */
export async function buildPublicState(roomId: string): Promise<PublicState> {
  const q = sql();
  mark("s.start");
  const [room] = await q<RoomRow[]>`select * from snowball.rooms where id = ${roomId}`;
  mark("s.room");
  if (!room) throw new GameError("Room not found.", 404);
  const players = await roomPlayers(q, room.id);
  mark("s.players");
  const ranks = rankPlayers(players);
  const now = Date.now();

  let round: RoundRow | null = null;
  let subs: SubmissionRow[] = [];
  if (room.round_number > 0 && room.phase !== "lobby") {
    [round] = await q<RoundRow[]>`
      select * from snowball.rounds where room_id = ${room.id} and game_number = ${room.game_number} and round_number = ${room.round_number}`;
    mark("s.round");
    if (round) subs = await q<SubmissionRow[]>`select * from snowball.submissions where round_id = ${round.id}`;
    mark("s.subs");
  }

  const participants = new Set(round?.participant_ids ?? []);
  const inRoundPhase = round && room.phase !== "game_over";
  const publicPlayers: PublicPlayer[] = players.map((p) => ({
    id: p.id,
    name: p.name,
    hat: p.hat_color,
    scarf: p.scarf_color,
    score: p.score,
    rank: ranks.get(p.id) ?? players.length,
    online: isOnline(p, now),
    isBot: p.is_bot,
    sittingOut: room.phase !== "lobby" && room.phase !== "game_over" && (inRoundPhase ? !participants.has(p.id) : p.active_from_round > room.round_number),
  }));

  let publicRound: PublicRound | null = null;
  if (round && inRoundPhase) {
    const by = (kind: SubmissionRow["kind"]) => subs.filter((s) => s.kind === kind && participants.has(s.player_id));
    const codewordSubs = by("codeword");
    const targets = by("target");
    const guesses = by("guess");
    const phase = room.phase;

    let codewords: Record<string, string> | null = null;
    if (AFTER_REVEAL.includes(phase)) {
      codewords = {};
      for (const id of round.participant_ids) {
        const s = codewordSubs.find((c) => c.player_id === id);
        // Only a host removal shows ❄️. Password-revealing words show as typed.
        codewords[id] = !s ? NO_CODEWORD : s.removed ? REMOVED_CODEWORD : s.value;
      }
    }

    let targetCounts: Record<string, number> | null = null;
    if (AFTER_TARGETING.includes(phase)) {
      targetCounts = {};
      for (const t of targets) targetCounts[t.value] = (targetCounts[t.value] ?? 0) + 1;
    }

    let splat: PublicRound["splat"] = null;
    if (AFTER_SPLAT.includes(phase)) {
      const hitIds = round.hit_ids ?? [];
      splat = {
        hits: hitIds.map((id) => ({ id, isSpy: round!.spy_ids.includes(id), votes: targetCounts?.[id] ?? 0 })),
        slippedIds: round.spy_ids.filter((id) => !hitIds.includes(id)),
        votes: Object.fromEntries(targets.map((t) => [t.player_id, t.value])),
      };
    }

    let results: PublicRound["results"] = null;
    if (phase === "round_results") {
      const events = await q<{ player_id: string; points: number }[]>`
        select player_id, points from snowball.score_events where round_id = ${round.id}`;
      const points: Record<string, number> = {};
      for (const e of events) points[e.player_id] = (points[e.player_id] ?? 0) + e.points;
      results = {
        password: round.password,
        guesses: round.spy_ids.map((id) => {
          const g = guesses.find((s) => s.player_id === id);
          return { id, caught: (round!.hit_ids ?? []).includes(id), guess: g?.value ?? null, correct: Boolean(g?.correct) };
        }),
        points,
        allCaught: round.spy_ids.every((id) => (round!.hit_ids ?? []).includes(id)),
      };
    }

    publicRound = {
      number: round.round_number,
      category: round.category,
      participantIds: round.participant_ids,
      spyCount: round.spy_ids.length,
      ackedIds: by("ack").map((s) => s.player_id),
      submittedIds: codewordSubs.map((s) => s.player_id),
      codewords,
      thrownIds: targets.map((s) => s.player_id),
      targetCounts,
      aims: AFTER_TARGETING.includes(phase) ? Object.fromEntries(targets.map((t) => [t.player_id, t.value])) : null,
      splat,
      spyIds: AFTER_SPLAT.includes(phase) ? round.spy_ids : null,
      guessedIds: guesses.map((s) => s.player_id),
      results,
    };
  }

  let final: FinalResults | null = null;
  if (room.phase === "game_over") final = await buildFinal(room);

  const packs = room.phase === "lobby" ? summarize(await loadPacks(q)) : [];

  return {
    roomId: room.id,
    code: room.code,
    version: room.version,
    serverNow: now,
    phase: room.phase,
    phaseSeq: room.phase_seq,
    phaseEndsAt: room.phase_ends_at ? new Date(room.phase_ends_at).getTime() : null,
    pausedRemainingMs: room.paused_remaining_ms,
    roundNumber: room.round_number,
    gameNumber: room.game_number,
    settings: room.settings,
    devMode: room.dev_mode,
    players: publicPlayers,
    round: publicRound,
    final,
    packs,
  };
}

async function buildFinal(room: RoomRow): Promise<FinalResults> {
  const q = sql();
  const rounds = await q<RoundRow[]>`
    select * from snowball.rounds where room_id = ${room.id} and game_number = ${room.game_number} order by round_number`;
  const ids = rounds.map((r) => r.id);
  const subs = ids.length
    ? await q<SubmissionRow[]>`select * from snowball.submissions where round_id = any(${ids}) and kind in ('target', 'guess')`
    : [];
  const eventRows = await q<{ player_id: string; role: "crew" | "spy"; reason: string; points: number }[]>`
    select player_id, role, reason, points from snowball.score_events where room_id = ${room.id} and game_number = ${room.game_number}`;
  // Only finished (scored) rounds count toward awards.
  const records: RoundRecord[] = rounds
    .filter((r) => r.scored)
    .map((r) => ({
      spyIds: r.spy_ids,
      votes: new Map(subs.filter((s) => s.round_id === r.id && s.kind === "target").map((s) => [s.player_id, s.value])),
      correctGuessers: subs.filter((s) => s.round_id === r.id && s.kind === "guess" && s.correct).map((s) => s.player_id),
    }));
  const events: ScoreEvent[] = eventRows.map((e) => ({
    playerId: e.player_id,
    role: e.role,
    reason: e.reason as ScoreEvent["reason"],
    points: e.points,
  }));
  const kicked = new Set(
    (await q<{ id: string }[]>`select id from snowball.players where room_id = ${room.id} and kicked`).map((r) => r.id),
  );
  const awards = computeAwards(records, events)
    .map((a) => ({ ...a, playerIds: a.playerIds.filter((id) => !kicked.has(id)) }))
    .filter((a) => a.playerIds.length > 0);
  const teams = teamTotals(events);
  return { awards, teams, winner: teams.crew > teams.spy ? "crew" : "spy" };
}

/** Private view for one player: their own role and (for Fort Crew) the Password. */
export async function buildMyState(room: RoomRow, player: PlayerRow): Promise<MyState> {
  const q = sql();
  const players = await roomPlayers(q, room.id);
  const ranks = rankPlayers(players);
  const me: MyState = {
    id: player.id,
    name: player.name,
    hat: player.hat_color,
    scarf: player.scarf_color,
    score: player.score,
    rank: ranks.get(player.id) ?? players.length,
    role: null,
    password: null,
    category: null,
    acked: false,
    codeword: null,
    target: null,
    guess: null,
    roundPoints: null,
  };
  if (room.phase === "lobby" || room.phase === "game_over" || room.round_number < 1) return me;
  const [round] = await q<RoundRow[]>`
    select * from snowball.rounds where room_id = ${room.id} and game_number = ${room.game_number} and round_number = ${room.round_number}`;
  if (!round) return me;
  if (!round.participant_ids.includes(player.id)) {
    me.role = "sitout";
    return me;
  }
  const isSpy = round.spy_ids.includes(player.id);
  me.role = isSpy ? "spy" : "crew";
  me.category = round.category;
  me.password = isSpy ? null : round.password;
  const subs = await q<SubmissionRow[]>`select * from snowball.submissions where round_id = ${round.id} and player_id = ${player.id}`;
  for (const s of subs) {
    if (s.kind === "ack") me.acked = true;
    if (s.kind === "codeword") me.codeword = s.value;
    if (s.kind === "target") me.target = s.value;
    if (s.kind === "guess") me.guess = s.value;
  }
  if (room.phase === "round_results") {
    me.roundPoints = await q<{ reason: string; points: number }[]>`
      select reason, points from snowball.score_events where round_id = ${round.id} and player_id = ${player.id}`;
    me.password = round.password;
  }
  return me;
}

export { POINTS };
