// End-to-end API check against a running server. Plays a short game through
// the real HTTP API and checks that secrets never leak.
// Usage: BASE_URL=http://localhost:3000 node scripts/e2e-api.mjs
import assert from "node:assert/strict";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
let passed = 0;
const ok = (msg) => {
  passed++;
  console.log(`  ✓ ${msg}`);
};

async function req(path, { method = "GET", body, headers = {} } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, raw: JSON.stringify(data) };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  console.log(`Testing ${BASE}`);
  // ---------------------------------------------------------------- room + lobby
  const created = await req("/api/rooms", { method: "POST" });
  assert.equal(created.status, 200);
  const { code, pin, hostToken } = created.data;
  assert.match(code, /^[A-Z]{4}$/);
  assert.match(pin, /^\d{6}$/);
  ok(`created room ${code}`);
  const R = `/api/rooms/${code}`;
  const host = (action, extra = {}) => req(`${R}/host`, { method: "POST", body: { action, ...extra }, headers: { "x-host-token": hostToken } });

  assert.equal((await req(`${R}/host`, { method: "POST", body: { action: "start" }, headers: { "x-host-token": "nope" } })).status, 403);
  ok("host actions need the host token");

  assert.equal((await req(`${R}/claim`, { method: "POST", body: { pin: "000000" === pin ? "111111" : "000000" } })).status, 403);
  const claimed = await req(`${R}/claim`, { method: "POST", body: { pin } });
  assert.equal(claimed.status, 200);
  assert.equal((await req(`${R}/host`, { method: "POST", body: { action: "check" }, headers: { "x-host-token": claimed.data.hostToken } })).status, 200);
  assert.equal((await host("check")).status, 200);
  ok("host PIN unlocks a second host screen, and the first keeps working");

  const names = ["Avery", "Blake", "Casey", "Devon", "Emery", "Finley"];
  const players = [];
  for (const name of names) {
    const r = await req(`${R}/join`, { method: "POST", body: { name } });
    assert.equal(r.status, 200, r.raw);
    players.push({ name, token: r.data.token, id: r.data.playerId });
  }
  ok(`${names.length} players joined`);

  assert.equal((await req(`${R}/join`, { method: "POST", body: { name: "avery" } })).status, 400);
  assert.equal((await req(`${R}/join`, { method: "POST", body: { name: "x".repeat(17) } })).status, 400);
  assert.equal((await req(`${R}/join`, { method: "POST", body: { name: "shithead" } })).status, 400);
  ok("duplicate, too-long and rude names are rejected");

  const rejoin = await req(`${R}/join`, { method: "POST", body: { name: "" }, headers: { "x-player-token": players[0].token } });
  assert.equal(rejoin.data.playerId, players[0].id);
  ok("a saved player token rejoins as the same player");

  await host("settings", { settings: { rounds: 3 } });
  const lobby = await req(`${R}/state`);
  assert.equal(lobby.data.settings.rounds, 3);
  assert.equal(lobby.data.players.length, 6);
  ok("host can change settings; lobby shows players");

  // ---------------------------------------------------------------- round 1
  const st = await host("start");
  assert.equal(st.status, 200, st.raw);
  assert.equal(st.data.phase, "secret");
  const mes = await Promise.all(players.map((p) => req(`${R}/me`, { headers: { "x-player-token": p.token } })));
  const spies = mes.filter((m) => m.data.me.role === "spy");
  const crew = mes.filter((m) => m.data.me.role === "crew");
  assert.equal(spies.length, 1);
  const password = crew[0].data.me.password;
  assert.ok(password);
  crew.forEach((m) => assert.equal(m.data.me.password, password));
  spies.forEach((m) => assert.equal(m.data.me.password, null));
  ok(`roles dealt: 1 Spy; Fort Crew all see the same Password`);

  const leakCheck = async (label) => {
    const pub = await req(`${R}/state`);
    const tick = await req(`${R}/tick`, { method: "POST" });
    const hostView = await host("check");
    for (const r of [pub, tick, hostView]) {
      // Players may type the Password as a Code Word (and are penalized), so ignore that list.
      const scrubbed = JSON.stringify({ ...r.data, round: r.data.round && { ...r.data.round, codewords: null } });
      assert.ok(!scrubbed.toLowerCase().includes(`"${password.toLowerCase()}"`), `Password leaked in public state (${label})`);
      assert.ok(!r.raw.includes('"role"'), `roles leaked (${label})`);
      if (!["splat", "last_throw", "round_results"].includes(r.data.phase)) assert.equal(r.data.round?.spyIds ?? null, null, `spyIds leaked (${label})`);
    }
    // A Spy's private view never includes the Password before the results.
    const spyMe = await req(`${R}/me`, { headers: { "x-player-token": players.find((p) => p.id === spies[0].data.me.id).token } });
    if (spyMe.data.state.phase !== "round_results") assert.equal(spyMe.data.me.password, null);
  };
  await leakCheck("secret");
  ok("no Password, roles or Spy list in public state, tick or host responses");

  assert.equal((await req(`${R}/me`)).status, 401);
  ok("/me requires a player token");

  const spyId = spies[0].data.me.id;
  const tokenOf = (id) => players.find((p) => p.id === id).token;
  const crewIds = crew.map((m) => m.data.me.id);
  const act = (id, type, value) => req(`${R}/action`, { method: "POST", body: { type, value }, headers: { "x-player-token": tokenOf(id) } });

  for (const p of players) await act(p.id, "ack");
  let s = (await req(`${R}/state`)).data;
  assert.equal(s.phase, "codewords");
  ok("phase moves on as soon as everyone taps Got it");

  assert.equal((await act(crewIds[0], "codeword", "two words")).status, 400);
  assert.equal((await act(crewIds[0], "codeword", "   ")).status, 400);
  const rude = await act(crewIds[0], "codeword", "shit");
  assert.equal(rude.status, 400);
  assert.match(rude.data.error, /naughty list/);
  ok("profane Code Words are rejected with the naughty-list message");
  ok("empty and multi-word Code Words are rejected");

  const ruleBreaker = crewIds[0];
  const warned = await act(ruleBreaker, "codeword", password.replace(/\s+/g, ""));
  assert.equal(warned.status, 409);
  assert.match(warned.data.error, /gives away the Password/);
  ok("Fort Crew get a private heads-up before sending a Password-revealing Code Word");
  const fx = (id, type, value) => req(`${R}/action`, { method: "POST", body: { type, value, force: true }, headers: { "x-player-token": tokenOf(id) } });
  assert.equal((await fx(ruleBreaker, "codeword", password.replace(/\s+/g, ""))).status, 200);
  ok("…and can send it anyway");
  await leakCheck("codewords");
  for (const id of crewIds.slice(1, -1)) assert.equal((await act(id, "codeword", `hint${id.slice(0, 3)}`.replace(/\d/g, "x"))).status, 200);
  const spyMatch = await act(spyId, "codeword", password.replace(/\s+/g, ""));
  assert.equal(spyMatch.status, 200);
  ok("a Spy typing the Password gets no warning (nothing to probe)");
  s = (await req(`${R}/state`)).data;
  assert.equal(s.phase, "codewords");
  assert.equal(s.round.codewords, null);
  ok("Code Words stay hidden until everyone is in");

  // Last player doesn't submit: host skips. They get 🤐.
  const silent = crewIds[crewIds.length - 1];
  s = (await host("next", { phaseSeq: s.phaseSeq })).data;
  assert.equal(s.phase, "reveal");
  assert.ok(s.phaseEndsAt - s.serverNow > 3_000 && s.phaseEndsAt - s.serverNow <= 6_000, "reveal moves on to Discussion by itself");
  assert.equal(s.round.codewords[silent], "🤐");
  assert.equal(s.round.codewords[ruleBreaker], password.replace(/\s+/g, ""));
  assert.equal(s.round.codewords[spyId], password.replace(/\s+/g, ""));
  ok("reveal: missing Code Word shows 🤐, a Password-revealing one shows as typed (no giveaway)");
  await leakCheck("reveal");

  const stale = await host("next", { phaseSeq: s.phaseSeq - 1 });
  assert.equal(stale.data.phase, "reveal");
  ok("a stale double-click on Next is ignored");

  s = (await host("removeCodeword", { playerId: spyId })).data;
  assert.equal(s.round.codewords[spyId], "❄️");
  ok("host can remove a Code Word");

  s = (await host("next", { phaseSeq: s.phaseSeq })).data;
  assert.equal(s.phase, "discussion");
  assert.ok(s.phaseEndsAt - s.serverNow > 70_000);
  s = (await host("pause")).data;
  assert.equal(s.phaseEndsAt, null);
  assert.ok(s.pausedRemainingMs > 70_000);
  s = (await host("addTime")).data;
  assert.ok(s.pausedRemainingMs > 85_000);
  s = (await host("resume")).data;
  assert.ok(s.phaseEndsAt - s.serverNow > 85_000);
  ok("pause, +15s and resume work on the server timer");

  s = (await host("next", { phaseSeq: s.phaseSeq })).data;
  assert.equal(s.phase, "targeting");
  assert.equal((await act(crewIds[0], "target", crewIds[0])).status, 400);
  ok("players can't target themselves");
  // Everyone but one crew member targets the Spy; the Spy targets crew[0].
  for (const id of crewIds) {
    const target = id === crewIds[1] ? crewIds[0] : spyId;
    assert.equal((await act(id, "target", target)).status, 200);
    const mid = (await req(`${R}/state`)).data;
    if (mid.phase === "targeting") assert.deepEqual(Object.keys(mid.round.splat ?? {}), []);
  }
  s = (await req(`${R}/state`)).data;
  assert.equal(s.round.thrownIds.length, crewIds.length);
  assert.equal(s.round.spyIds, null);
  assert.equal(Object.keys(s.round.aims).length, crewIds.length);
  assert.equal(s.round.aims[crewIds[1]], crewIds[0]);
  ok("targeting shows live aims and counts, but not the Spies");
  await act(spyId, "target", crewIds[0]);
  s = (await req(`${R}/state`)).data;
  assert.equal(s.phase, "splat");
  assert.deepEqual(s.round.splat.hits.map((h) => h.id), [spyId]);
  assert.equal(s.round.splat.hits[0].isSpy, true);
  assert.equal(Object.keys(s.round.splat.votes).length, players.length);
  ok("Splat! hits the most-targeted player; votes are revealed now");

  s = (await host("next", { phaseSeq: s.phaseSeq })).data;
  assert.equal(s.phase, "last_throw");
  assert.equal((await act(crewIds[0], "guess", password)).status, 400);
  assert.match((await act(spyId, "guess", "shit")).data.error, /naughty list/);
  assert.equal((await act(spyId, "guess", ` ${password.toUpperCase()}! `)).status, 200);
  s = (await req(`${R}/state`)).data;
  assert.equal(s.phase, "round_results");
  assert.equal(s.round.results.password, password);
  assert.equal(s.round.results.guesses[0].correct, true);
  const pts = s.round.results.points;
  assert.equal(pts[spyId], 50); // caught, but guessed (Last Chance)
  assert.equal(pts[ruleBreaker] ?? 0, 100 - 100 + 50); // hit the Spy, rule break, team bonus
  assert.equal(pts[crewIds[1]] ?? 0, 50); // missed, but the Fort caught the Spy
  assert.equal(pts[crewIds[2]], 150);
  assert.equal(pts[silent] ?? 0, 100 - 100 + 50); // hit the Spy, no Code Word, team bonus
  const silentMe = (await req(`${R}/me`, { headers: { "x-player-token": tokenOf(silent) } })).data.me;
  assert.ok(silentMe.roundPoints.some((e) => e.reason === "no_codeword" && e.points === -100));
  assert.ok(!silentMe.roundPoints.some((e) => e.reason === "rule_break"));
  ok("scores: +100 per Spy hit, +50 team bonus per caught Spy, +50 Last Chance guess, −100 rule break, −100 for no Code Word");

  // ---------------------------------------------------------------- late joiner + kick
  const late = await req(`${R}/join`, { method: "POST", body: { name: "Latecomer" } });
  assert.equal(late.status, 200);
  const lateMe = await req(`${R}/me`, { headers: { "x-player-token": late.data.token } });
  assert.equal(lateMe.data.state.players.find((p) => p.id === late.data.playerId).sittingOut, true);
  ok("a player joining mid-game sits out until the next round");

  await host("kick", { playerId: players[5].id });
  assert.equal((await req(`${R}/me`, { headers: { "x-player-token": players[5].token } })).status, 403);
  assert.equal((await req(`${R}/join`, { method: "POST", body: { name: "Again" }, headers: { "x-player-token": players[5].token } })).status, 403);
  ok("kicked players can't come back with the same token");

  // ---------------------------------------------------------------- round 2 with the timer
  s = (await host("next", { phaseSeq: s.phaseSeq })).data;
  assert.equal(s.phase, "secret");
  assert.equal(s.roundNumber, 2);
  assert.ok(s.round.participantIds.includes(late.data.playerId));
  assert.ok(!s.round.participantIds.includes(players[5].id));
  ok("round 2 includes the late joiner and not the kicked player");
  const pw2 = await Promise.all(
    [...players.slice(0, 5), { token: late.data.token }].map((p) => req(`${R}/me`, { headers: { "x-player-token": p.token } })),
  );
  const pw2Word = pw2.find((m) => m.data.me.role === "crew").data.me.password;
  assert.notEqual(pw2Word, password);
  ok("new Password each round");

  console.log("  … waiting 11s for the server timer to end the Password phase");
  await sleep(11_000);
  s = (await req(`${R}/tick`, { method: "POST" })).data;
  assert.equal(s.phase, "codewords");
  ok("server timer advances the phase on tick");

  // Speed through the rest. Nobody throws in round 2, so the Spy slips away:
  // Splat! goes straight to the results with no Last Chance.
  const round2Phases = [];
  for (let i = 0; i < 40 && s.phase !== "game_over"; i++) {
    s = (await host("next", { phaseSeq: s.phaseSeq })).data;
    if (s.roundNumber === 2) round2Phases.push(s.phase);
  }
  assert.ok(round2Phases.includes("splat"));
  assert.ok(!round2Phases.includes("last_throw"), `round 2 phases: ${round2Phases.join(", ")}`);
  assert.equal(round2Phases[round2Phases.indexOf("splat") + 1], "round_results");
  ok("Last Chance is skipped when no Spy got splatted");
  assert.equal(s.phase, "game_over");
  assert.equal(s.roundNumber, 3);
  assert.ok(s.final);
  assert.ok(["crew", "spy"].includes(s.final.winner));
  ok(`game over after 3 rounds; awards: ${s.final.awards.map((a) => a.title).join(", ")}`);

  s = (await host("playAgain")).data;
  assert.equal(s.phase, "lobby");
  assert.ok(s.players.every((p) => p.score === 0));
  assert.equal(s.gameNumber, 2);
  ok("Play again resets scores and returns to the lobby");

  // ---------------------------------------------------------------- bots
  const bots = await host("addBots", { count: 14 });
  assert.equal(bots.status, 200, bots.raw);
  assert.equal(bots.data.players.length, 6 + 14);
  s = (await host("start")).data;
  for (let i = 0; i < 60 && s.phase === "secret"; i++) {
    await sleep(300);
    s = (await req(`${R}/tick`, { method: "POST" })).data;
  }
  ok(`20-player game with bots running (phase: ${s.phase}, ${s.round.participantIds.length} players, ${s.round.spyCount} Spies)`);
  assert.equal(s.round.spyCount, 4);

  // ---------------------------------------------------------------- 30 phones at once
  const big = (await req("/api/rooms", { method: "POST" })).data;
  const B = `/api/rooms/${big.code}`;
  const joins = await Promise.all(
    Array.from({ length: 30 }, (_, i) => req(`${B}/join`, { method: "POST", body: { name: `Player ${i + 1}` } })),
  );
  assert.ok(joins.every((j) => j.status === 200), joins.map((j) => j.raw).join("\n"));
  const crowd = joins.map((j) => j.data);
  await req(`${B}/host`, { method: "POST", body: { action: "start" }, headers: { "x-host-token": big.hostToken } });
  const bact = (p, type, value) => req(`${B}/action`, { method: "POST", body: { type, value }, headers: { "x-player-token": p.token } });
  await Promise.all(crowd.map((p) => bact(p, "ack")));
  let bs = (await req(`${B}/state`)).data;
  assert.equal(bs.phase, "codewords");
  const cw = await Promise.all(crowd.map((p, i) => bact(p, "codeword", `word${"abcdefghijklmnopqrstuvwxyzABCD"[i]}`)));
  assert.ok(cw.every((r) => r.status === 200), cw.map((r) => r.raw).join("\n"));
  bs = (await req(`${B}/state`)).data;
  assert.equal(bs.phase, "reveal");
  assert.equal(Object.keys(bs.round.codewords).length, 30);
  assert.equal(bs.round.spyCount, 6);
  ok("30 phones joining, acking and sending Code Words at the same moment: no lost writes");

  console.log(`\nAll ${passed} checks passed.`);
}

main().catch((e) => {
  console.error("\n✗ FAILED:", e.message);
  process.exit(1);
});
