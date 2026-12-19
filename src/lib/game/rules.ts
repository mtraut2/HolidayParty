// Pure game rules. No database, no I/O: everything here is unit-tested.

export type Rng = () => number;

export const MIN_PLAYERS = 4;
export const MAX_NAME_LENGTH = 16;
export const MAX_CODEWORD_LENGTH = 24;
export const MAX_GUESS_LENGTH = 40;
export const ROUNDS_MIN = 3;
export const ROUNDS_MAX = 8;
export const ROUNDS_DEFAULT = 5;

export const POINTS = {
  hitSpy: 100,
  survived: 100, // Spy who slips away
  guessed: 50, // caught Spy whose Last Chance guess is right
  spyCaught: 50, // every Fort Crew player, for each Spy who gets splatted
  ruleBreak: -100,
  noCodeword: -100,
} as const;

/** One Spy per 5 players, rounded down, minimum 1. */
export function spyCount(players: number): number {
  return Math.max(1, Math.floor(players / 5));
}

export function shuffle<T>(items: readonly T[], rng: Rng = Math.random): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Picks the round's Spies at random, but players who have been a Spy less often
 * this game are much more likely to be picked (weight 1 / (1 + turns)^3), so
 * nearly everyone gets a turn. Still random, so it's never a giveaway.
 */
export function pickSpies<T>(participants: readonly T[], rng: Rng = Math.random, spyTurns?: ReadonlyMap<T, number>): T[] {
  const pool = shuffle(participants, rng);
  const picked: T[] = [];
  const n = participants.length === 0 ? 0 : spyCount(participants.length);
  while (picked.length < n && pool.length > 0) {
    const weights = pool.map((p) => 1 / (1 + (spyTurns?.get(p) ?? 0)) ** 3);
    let r = rng() * weights.reduce((a, b) => a + b, 0);
    let i = 0;
    while (i < pool.length - 1 && r >= weights[i]) r -= weights[i++];
    picked.push(pool.splice(i, 1)[0]);
  }
  return picked;
}

/** Rounds needed so that (almost) everyone gets a turn as a Spy: one more than players ÷ Spies. */
export function suggestedRounds(players: number): number {
  if (players < 1) return ROUNDS_DEFAULT;
  return Math.min(ROUNDS_MAX, Math.max(ROUNDS_MIN, Math.ceil(players / spyCount(players)) + 1));
}

/** Lower-case and strip everything that isn't a letter or digit. */
export function normalize(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

export type CodewordFormatResult = { ok: true; value: string } | { ok: false; error: string };

/** Format checks that apply to everyone (Spies included). */
export function checkCodewordFormat(raw: string): CodewordFormatResult {
  const value = raw.trim();
  if (!value) return { ok: false, error: "Type a Code Word first." };
  if (/\s/.test(value)) return { ok: false, error: "Just one word, no spaces." };
  if (value.length > MAX_CODEWORD_LENGTH)
    return { ok: false, error: `Keep it under ${MAX_CODEWORD_LENGTH} letters.` };
  if (!normalize(value)) return { ok: false, error: "Use at least one letter or number." };
  return { ok: true, value };
}

/** Little words that never count as giving a multi-word Password away ("the" in "Joy to the World"). */
const FILLER_WORDS = new Set(["a", "an", "the", "of", "on", "in", "to", "is", "it", "its", "and", "n", "for", "at", "by", "with", "i", "you", "my", "all"]);

/**
 * Does this Code Word give the Password away?
 * - it contains the Password or an alternate ("gingerbreadman"),
 * - it is a 4+ letter piece of the Password ("ginger", "bread"), or
 * - it equals any word of a multi-word Password ("cocoa" for "Hot Cocoa").
 * Filler words ("the") and words from the category name ("Christmas" in the
 * "Christmas Songs & Movies" category) only count as an exact match.
 */
export function revealsPassword(hint: string, password: string, alternates: readonly string[] = [], category = ""): boolean {
  const h = normalize(hint);
  if (!h) return false;
  const categoryWords = new Set(category.split(/[\s\-_&/]+/).map(normalize).filter(Boolean));
  const looseAllowed = FILLER_WORDS.has(h) || categoryWords.has(h);
  const forms = [password, ...alternates];
  for (const [i, form] of forms.entries()) {
    const f = normalize(form);
    if (!f) continue;
    if (h === f) return true;
    if (looseAllowed) continue;
    // Short alternates ("ski", "pjs") only count as an exact match, so that
    // innocent words like "skin" are not flagged.
    if ((i === 0 || f.length >= 4) && h.includes(f)) return true;
    if (h.length >= 4 && f.includes(h)) return true;
    const parts = form.split(/[\s\-_]+/).map(normalize).filter(Boolean);
    if (parts.length > 1 && parts.includes(h)) return true;
  }
  return false;
}

/** A Last Chance guess matches the Password or one of its alternates. */
export function guessMatches(guess: string, password: string, alternates: readonly string[] = []): boolean {
  const g = normalize(guess);
  if (!g) return false;
  return [password, ...alternates].some((w) => normalize(w) === g);
}

export function tallyVotes(votes: ReadonlyMap<string, string> | Record<string, string>): Map<string, number> {
  const entries = votes instanceof Map ? [...votes.entries()] : Object.entries(votes);
  const counts = new Map<string, number>();
  for (const [, target] of entries) counts.set(target, (counts.get(target) ?? 0) + 1);
  return counts;
}

/**
 * The N most-targeted players get hit. Ties at the cutoff are all hit.
 * Players with zero votes are never hit.
 */
export function computeHits(counts: ReadonlyMap<string, number>, n: number): string[] {
  const ranked = [...counts.entries()].filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]);
  if (ranked.length === 0 || n <= 0) return [];
  if (ranked.length <= n) return ranked.map(([id]) => id);
  const cutoff = ranked[n - 1][1];
  return ranked.filter(([, c]) => c >= cutoff).map(([id]) => id);
}

export type Role = "crew" | "spy";
export type ScoreReason = "hit_spy" | "spy_caught" | "survived" | "guessed" | "rule_break" | "no_codeword";
export type ScoreEvent = { playerId: string; role: Role; reason: ScoreReason; points: number };

export type RoundOutcomeInput = {
  participantIds: readonly string[];
  spyIds: readonly string[];
  votes: ReadonlyMap<string, string>; // voter -> target
  hitIds: readonly string[];
  correctGuessers: readonly string[]; // caught Spies whose Last Chance guess matched
  ruleBreakers: readonly string[]; // Fort Crew whose Code Word revealed the Password
  codewordSenders?: readonly string[]; // players who sent a Code Word (anyone else in the round is penalized)
};

export function scoreRound(input: RoundOutcomeInput): ScoreEvent[] {
  const spies = new Set(input.spyIds);
  const hit = new Set(input.hitIds);
  const participants = new Set(input.participantIds);
  const events: ScoreEvent[] = [];

  for (const [voter, target] of input.votes) {
    if (!participants.has(voter) || spies.has(voter)) continue;
    if (spies.has(target)) events.push({ playerId: voter, role: "crew", reason: "hit_spy", points: POINTS.hitSpy });
  }
  // Team bonus: every Fort Crew player gains for each Spy splatted, even if their own throw missed.
  const caught = input.spyIds.filter((id) => hit.has(id)).length;
  if (caught > 0) {
    for (const id of input.participantIds) {
      if (!spies.has(id)) events.push({ playerId: id, role: "crew", reason: "spy_caught", points: POINTS.spyCaught * caught });
    }
  }
  for (const spy of input.spyIds) {
    if (!hit.has(spy)) events.push({ playerId: spy, role: "spy", reason: "survived", points: POINTS.survived });
  }
  const guessers = new Set(input.correctGuessers);
  for (const spy of input.spyIds) {
    // Last Chance: only a Spy who got splatted can win points back by guessing.
    if (guessers.has(spy) && hit.has(spy)) events.push({ playerId: spy, role: "spy", reason: "guessed", points: POINTS.guessed });
  }
  for (const id of new Set(input.ruleBreakers)) {
    if (spies.has(id) || !participants.has(id)) continue;
    events.push({ playerId: id, role: "crew", reason: "rule_break", points: POINTS.ruleBreak });
  }
  // Skipping the Code Word costs the same for Spies and Fort Crew, so it gives no role away.
  if (input.codewordSenders) {
    const sent = new Set(input.codewordSenders);
    for (const id of input.participantIds) {
      if (sent.has(id)) continue;
      events.push({ playerId: id, role: spies.has(id) ? "spy" : "crew", reason: "no_codeword", points: POINTS.noCodeword });
    }
  }
  return events;
}

// ---------------------------------------------------------------- awards

export type RoundRecord = {
  spyIds: readonly string[];
  votes: ReadonlyMap<string, string>;
  correctGuessers: readonly string[];
};

export type Award = {
  id: "master_spy" | "sharpshooter" | "friendly_fire" | "snow_angel" | "codebreaker";
  title: string;
  blurb: string;
  playerIds: string[];
  value: number;
};

function topOf(counts: Map<string, number>): { ids: string[]; value: number } {
  let best = 0;
  for (const v of counts.values()) best = Math.max(best, v);
  if (best <= 0) return { ids: [], value: 0 };
  return { ids: [...counts.entries()].filter(([, v]) => v === best).map(([id]) => id), value: best };
}

function bump(m: Map<string, number>, id: string, by = 1) {
  m.set(id, (m.get(id) ?? 0) + by);
}

export function computeAwards(rounds: readonly RoundRecord[], events: readonly ScoreEvent[]): Award[] {
  const spyPoints = new Map<string, number>();
  for (const e of events) if (e.role === "spy") bump(spyPoints, e.playerId, e.points);

  const correct = new Map<string, number>();
  const wrong = new Map<string, number>();
  const targetedAsCrew = new Map<string, number>();
  const codebreaks = new Map<string, number>();

  for (const r of rounds) {
    const spies = new Set(r.spyIds);
    for (const [voter, target] of r.votes) {
      if (spies.has(target)) {
        if (!spies.has(voter)) bump(correct, voter);
      } else {
        if (!spies.has(voter)) bump(wrong, voter); // a Spy hitting the Crew isn't friendly fire
        bump(targetedAsCrew, target);
      }
    }
    for (const g of r.correctGuessers) bump(codebreaks, g);
  }

  const awards: Award[] = [];
  const add = (id: Award["id"], title: string, blurb: string, counts: Map<string, number>) => {
    const t = topOf(counts);
    if (t.ids.length) awards.push({ id, title, blurb, playerIds: t.ids, value: t.value });
  };
  add("master_spy", "Master Spy", "Most points as a Spy", spyPoints);
  add("sharpshooter", "Sharpshooter", "Most Spies targeted", correct);
  add("friendly_fire", "Friendly Fire", "Most snowballs at teammates", wrong);
  add("snow_angel", "Snow Angel", "Most targeted while innocent", targetedAsCrew);
  add("codebreaker", "Codebreaker", "Most Passwords cracked", codebreaks);
  return awards;
}

export function teamTotals(events: readonly ScoreEvent[]): { crew: number; spy: number } {
  let crew = 0;
  let spy = 0;
  for (const e of events) {
    if (e.role === "crew") crew += e.points;
    else spy += e.points;
  }
  return { crew, spy };
}

// ---------------------------------------------------------------- misc

const ROOM_CODE_ALPHABET = "BCDFGHJKLMNPQRSTVWXZ"; // no vowels: no accidental words
export function randomRoomCode(rng: Rng = Math.random): string {
  let s = "";
  for (let i = 0; i < 4; i++) s += ROOM_CODE_ALPHABET[Math.floor(rng() * ROOM_CODE_ALPHABET.length)];
  return s;
}

export function cleanName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

export const HAT_COLORS = ["#e63946", "#f77f00", "#fcbf49", "#2a9d8f", "#4361ee", "#7209b7", "#ef476f", "#06d6a0", "#118ab2", "#8d5524", "#ff6b6b", "#3a86ff"];
export const SCARF_COLORS = ["#d62828", "#f4a261", "#e9c46a", "#264653", "#3f37c9", "#b5179e", "#ff9f1c", "#2ec4b6", "#023e8a", "#6a994e", "#9d4edd", "#ff477e"];

export function randomOutfit(rng: Rng = Math.random): { hat: string; scarf: string } {
  const hat = HAT_COLORS[Math.floor(rng() * HAT_COLORS.length)];
  let scarf = SCARF_COLORS[Math.floor(rng() * SCARF_COLORS.length)];
  if (scarf === hat) scarf = SCARF_COLORS[(SCARF_COLORS.indexOf(scarf) + 1) % SCARF_COLORS.length];
  return { hat, scarf };
}
