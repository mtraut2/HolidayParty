import { describe, expect, it } from "vitest";
import {
  POINTS,
  checkCodewordFormat,
  computeAwards,
  computeHits,
  guessMatches,
  normalize,
  pickSpies,
  suggestedRounds,
  revealsPassword,
  scoreRound,
  spyCount,
  tallyVotes,
  teamTotals,
} from "./rules";
import { isProfane } from "./profanity";

function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

describe("spy count and picking", () => {
  it("uses one Spy per 5 players, rounded down, minimum 1", () => {
    expect(spyCount(4)).toBe(1);
    expect(spyCount(5)).toBe(1);
    expect(spyCount(9)).toBe(1);
    expect(spyCount(10)).toBe(2);
    expect(spyCount(15)).toBe(3);
    expect(spyCount(20)).toBe(4);
    expect(spyCount(29)).toBe(5);
    expect(spyCount(30)).toBe(6);
  });

  it("picks the right number of distinct Spies from the participants", () => {
    const ids = Array.from({ length: 17 }, (_, i) => `p${i}`);
    for (let s = 1; s < 50; s++) {
      const spies = pickSpies(ids, seeded(s));
      expect(spies).toHaveLength(3);
      expect(new Set(spies).size).toBe(3);
      spies.forEach((id) => expect(ids).toContain(id));
    }
  });

  it("spreads Spy picks across players", () => {
    const ids = ["a", "b", "c", "d", "e"];
    const seen = new Set<string>();
    const rng = seeded(7);
    for (let i = 0; i < 200; i++) seen.add(pickSpies(ids, rng)[0]);
    expect(seen.size).toBe(5);
  });

  it("returns no Spies for an empty room", () => {
    expect(pickSpies([])).toEqual([]);
  });
});

describe("Code Word checks", () => {
  it("rejects empty and multi-word hints", () => {
    expect(checkCodewordFormat("   ").ok).toBe(false);
    expect(checkCodewordFormat("two words").ok).toBe(false);
    expect(checkCodewordFormat("!!!").ok).toBe(false);
    expect(checkCodewordFormat("a".repeat(30)).ok).toBe(false);
  });

  it("accepts and trims a single word", () => {
    expect(checkCodewordFormat("  crunchy ")).toEqual({ ok: true, value: "crunchy" });
    expect(checkCodewordFormat("ice-cold")).toEqual({ ok: true, value: "ice-cold" });
  });

  it("flags hints that are or contain the Password (ignoring case)", () => {
    expect(revealsPassword("Gingerbread", "Gingerbread")).toBe(true);
    expect(revealsPassword("GINGERBREAD", "Gingerbread")).toBe(true);
    expect(revealsPassword("gingerbreadman", "Gingerbread")).toBe(true);
    expect(revealsPassword("hotcocoa", "Hot Cocoa")).toBe(true);
  });

  it("flags 4+ letter pieces of the Password and words of multi-word Passwords", () => {
    expect(revealsPassword("ginger", "Gingerbread")).toBe(true);
    expect(revealsPassword("bread", "Gingerbread")).toBe(true);
    expect(revealsPassword("cocoa", "Hot Cocoa")).toBe(true);
    expect(revealsPassword("hot", "Hot Cocoa")).toBe(true);
    expect(revealsPassword("gin", "Gingerbread")).toBe(false);
  });

  it("checks alternates, but only exactly when the alternate is short", () => {
    expect(revealsPassword("snowplough", "Snowplow", ["snowplough"])).toBe(true);
    expect(revealsPassword("ski", "Skiing", ["ski"])).toBe(true);
    expect(revealsPassword("skin", "Skiing", ["ski"])).toBe(false);
  });

  it("leaves unrelated hints alone", () => {
    expect(revealsPassword("spicy", "Gingerbread")).toBe(false);
    expect(revealsPassword("warm", "Hot Cocoa")).toBe(false);
    expect(revealsPassword("cold", "Icicle")).toBe(false);
  });

  it("ignores filler words and category words in multi-word Passwords", () => {
    expect(revealsPassword("the", "Joy to the World")).toBe(false);
    expect(revealsPassword("to", "Joy to the World")).toBe(false);
    expect(revealsPassword("joy", "Joy to the World")).toBe(true);
    expect(revealsPassword("world", "Joy to the World")).toBe(true);
    const cat = "Christmas Songs & Movies";
    expect(revealsPassword("Christmas", "White Christmas", [], cat)).toBe(false);
    expect(revealsPassword("white", "White Christmas", [], cat)).toBe(true);
    expect(revealsPassword("whitechristmas", "White Christmas", [], cat)).toBe(true);
    // Without that category, "Christmas" still gives "White Christmas" away.
    expect(revealsPassword("Christmas", "White Christmas")).toBe(true);
  });
});

describe("guess matching", () => {
  it("ignores case, spaces and punctuation", () => {
    expect(guessMatches("gingerbread", "Gingerbread")).toBe(true);
    expect(guessMatches(" Ginger Bread! ", "Gingerbread")).toBe(true);
    expect(guessMatches("smores", "S'mores")).toBe(true);
    expect(guessMatches("Mac & Cheese", "Mac and Cheese", ["mac n cheese"])).toBe(false);
    expect(guessMatches("mac n' cheese", "Mac and Cheese", ["mac n cheese"])).toBe(true);
  });

  it("accepts listed alternates", () => {
    expect(guessMatches("hot chocolate", "Hot Cocoa", ["hot chocolate"])).toBe(true);
    expect(guessMatches("snow man", "Snowman", ["snow man"])).toBe(true);
  });

  it("rejects wrong and empty guesses", () => {
    expect(guessMatches("cookie", "Gingerbread")).toBe(false);
    expect(guessMatches("", "Gingerbread")).toBe(false);
    expect(guessMatches("!!", "Gingerbread")).toBe(false);
  });

  it("normalizes accents", () => {
    expect(normalize("Crème Brûlée")).toBe("cremebrulee");
  });
});

describe("targets and ties", () => {
  const votes = (pairs: [string, string][]) => tallyVotes(new Map(pairs));

  it("hits the N most-targeted players", () => {
    const c = votes([["a", "x"], ["b", "x"], ["c", "x"], ["d", "y"], ["e", "y"], ["f", "z"]]);
    expect(computeHits(c, 1)).toEqual(["x"]);
    expect(computeHits(c, 2).sort()).toEqual(["x", "y"]);
  });

  it("hits everyone tied at the cutoff", () => {
    const c = votes([["a", "x"], ["b", "x"], ["c", "y"], ["d", "z"], ["e", "w"]]);
    // N=2: x has 2, then y/z/w tie at 1 -> all hit
    expect(computeHits(c, 2).sort()).toEqual(["w", "x", "y", "z"]);
    const tie = votes([["a", "x"], ["b", "y"]]);
    expect(computeHits(tie, 1).sort()).toEqual(["x", "y"]);
  });

  it("never hits players with zero votes", () => {
    const c = votes([["a", "x"]]);
    expect(computeHits(c, 3)).toEqual(["x"]);
    expect(computeHits(new Map(), 2)).toEqual([]);
    expect(computeHits(new Map([["q", 0]]), 1)).toEqual([]);
  });
});

describe("scoring", () => {
  const participants = ["s1", "s2", "a", "b", "c", "d"];

  it("scores Fort Crew hits, Spy escapes, guesses and penalties", () => {
    const events = scoreRound({
      participantIds: participants,
      spyIds: ["s1", "s2"],
      votes: new Map([
        ["a", "s1"],
        ["b", "s1"],
        ["c", "d"],
        ["d", "s2"],
        ["s1", "a"],
        ["s2", "s1"], // a Spy targeting a Spy earns nothing
      ]),
      hitIds: ["s1"],
      correctGuessers: ["s1", "s2"],
      ruleBreakers: ["c", "s2"], // Spies are never penalized
    });
    const total = (id: string) => events.filter((e) => e.playerId === id).reduce((s, e) => s + e.points, 0);
    // One Spy splatted: every Fort Crew player also gets the team bonus.
    expect(total("a")).toBe(POINTS.hitSpy + POINTS.spyCaught);
    expect(total("b")).toBe(POINTS.hitSpy + POINTS.spyCaught);
    expect(total("d")).toBe(POINTS.hitSpy + POINTS.spyCaught);
    expect(total("c")).toBe(POINTS.ruleBreak + POINTS.spyCaught); // missed, but the Fort caught a Spy
    expect(total("s1")).toBe(POINTS.guessed); // caught, but cracked it
    expect(total("s2")).toBe(POINTS.survived); // slipped away: no Last Chance, so the guess doesn't count
    expect(events.find((e) => e.playerId === "s2" && e.reason === "rule_break")).toBeUndefined();
  });

  it("only penalizes a rule breaker once per round", () => {
    const events = scoreRound({
      participantIds: participants,
      spyIds: ["s1"],
      votes: new Map(),
      hitIds: [],
      correctGuessers: [],
      ruleBreakers: ["a", "a"],
    });
    expect(events.filter((e) => e.reason === "rule_break")).toHaveLength(1);
  });

  it("penalizes anyone in the round who didn't send a Code Word, Spy or not", () => {
    const events = scoreRound({
      participantIds: participants,
      spyIds: ["s1"],
      votes: new Map(),
      hitIds: [],
      correctGuessers: [],
      ruleBreakers: [],
      codewordSenders: participants.filter((id) => id !== "b" && id !== "s1"),
    });
    const skipped = events.filter((e) => e.reason === "no_codeword");
    expect(skipped.map((e) => [e.playerId, e.role, e.points])).toEqual([
      ["s1", "spy", POINTS.noCodeword],
      ["b", "crew", POINTS.noCodeword],
    ]);
    // Same penalty either way, so it never hints at a role.
    expect(POINTS.noCodeword).toBe(-100);
  });

  it("totals points by the role they were earned in", () => {
    const events = scoreRound({
      participantIds: participants,
      spyIds: ["s1"],
      votes: new Map([["a", "s1"]]),
      hitIds: [],
      correctGuessers: [],
      ruleBreakers: [],
    });
    expect(teamTotals(events)).toEqual({ crew: 100, spy: 100 });
  });
});

describe("fairness", () => {
  it("gives every Fort Crew player the team bonus for each Spy caught", () => {
    const events = scoreRound({
      participantIds: ["s1", "s2", "s3", "a", "b"],
      spyIds: ["s1", "s2", "s3"],
      votes: new Map(),
      hitIds: ["s1", "s3", "b"],
      correctGuessers: [],
      ruleBreakers: [],
    });
    const bonus = events.filter((e) => e.reason === "spy_caught");
    expect(bonus.map((e) => [e.playerId, e.points])).toEqual([
      ["a", 2 * POINTS.spyCaught],
      ["b", 2 * POINTS.spyCaught], // splatted by mistake, still on the team
    ]);
    expect(bonus.every((e) => e.role === "crew")).toBe(true);
  });

  it("slipping away is worth more than a Last Chance guess", () => {
    expect(POINTS.survived).toBeGreaterThan(POINTS.guessed);
  });

  it("spreads Spy turns: in a 15-player, 6-round game almost everyone is a Spy", () => {
    const ids = Array.from({ length: 15 }, (_, i) => `p${i}`);
    let never = 0;
    const games = 400;
    for (let g = 0; g < games; g++) {
      const turns = new Map<string, number>();
      for (let r = 0; r < 6; r++) for (const id of pickSpies(ids, Math.random, turns)) turns.set(id, (turns.get(id) ?? 0) + 1);
      never += ids.filter((id) => !turns.get(id)).length;
    }
    // Fully random picks leave ~26% of players without a Spy turn; weighted picks ~4%.
    expect(never / (games * 15)).toBeLessThan(0.08);
  });

  it("still picks the right number of distinct Spies", () => {
    const ids = Array.from({ length: 12 }, (_, i) => `p${i}`);
    const turns = new Map(ids.map((id, i) => [id, i % 3]));
    const spies = pickSpies(ids, Math.random, turns);
    expect(spies).toHaveLength(2);
    expect(new Set(spies).size).toBe(2);
  });

  it("suggests enough rounds for everyone to get a Spy turn", () => {
    expect(suggestedRounds(15)).toBe(6); // 3 Spies a round
    expect(suggestedRounds(14)).toBe(8); // 2 Spies a round
    expect(suggestedRounds(20)).toBe(6); // 4 Spies a round
    expect(suggestedRounds(4)).toBe(5);
    expect(suggestedRounds(40)).toBe(6);
    expect(suggestedRounds(9)).toBe(8); // capped at the 8-round maximum
  });
});

describe("awards", () => {
  it("finds each winner and skips Codebreaker when nobody guessed", () => {
    const rounds = [
      { spyIds: ["s"], votes: new Map([["a", "s"], ["b", "c"], ["c", "b"], ["s", "c"]]), correctGuessers: [] },
      { spyIds: ["a"], votes: new Map([["b", "a"], ["c", "b"], ["s", "b"], ["a", "s"]]), correctGuessers: [] },
    ];
    const events = [
      { playerId: "s", role: "spy" as const, reason: "survived" as const, points: 300 },
      { playerId: "a", role: "spy" as const, reason: "survived" as const, points: 300 },
      { playerId: "a", role: "spy" as const, reason: "guessed" as const, points: 200 },
    ];
    const awards = computeAwards(rounds, events);
    const byId = Object.fromEntries(awards.map((a) => [a.id, a]));
    expect(byId.master_spy.playerIds).toEqual(["a"]);
    expect(byId.sharpshooter.playerIds.sort()).toEqual(["a", "b"]);
    expect(byId.friendly_fire.playerIds.sort()).toEqual(["c"]); // c threw at b twice
    expect(byId.snow_angel.playerIds).toEqual(["b"]);
    expect(byId.codebreaker).toBeUndefined();
  });

  it("awards Codebreaker for the most correct guesses", () => {
    const awards = computeAwards(
      [
        { spyIds: ["s"], votes: new Map(), correctGuessers: ["s"] },
        { spyIds: ["s", "t"], votes: new Map(), correctGuessers: ["s", "t"] },
      ],
      [],
    );
    expect(awards.find((a) => a.id === "codebreaker")).toMatchObject({ playerIds: ["s"], value: 2 });
  });
});

describe("profanity filter", () => {
  it("blocks obvious profanity and allows wintry words", () => {
    expect(isProfane("shit")).toBe(true);
    expect(isProfane("sh1t")).toBe(true);
    expect(isProfane("snowballs")).toBe(false);
    expect(isProfane("Scunthorpe")).toBe(false);
    expect(isProfane("cocoa")).toBe(false);
  });
});
