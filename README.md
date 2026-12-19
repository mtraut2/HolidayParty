# ❄️ Snowball Fight

A party game for 4–40 players. One shared **host screen** (a TV, or shared in a Teams/Zoom call) runs the game, and everyone joins on their phone with a room code or QR code.

The team is holed up in a snow fort, but a few **Spies** from the rival fort have snuck in. Everyone except the Spies knows the secret **Password**. Each round, players give one-word Code Words, talk it out, then throw a snowball at whoever they think is a Spy. Splat!

## How a round works

| Phase | Time | What happens |
| --- | --- | --- |
| The Password | 10s | Phones privately show the Password, or "You're a Spy 🕵️". Tap **Got it**. |
| Code Words | 40s | Everyone types a hint of exactly **one word** (the Password itself can be several words, like "Mac and Cheese"). No answer = 🤐 and −100. |
| Reveal | 6s | All Code Words appear as speech bubbles, then Discussion starts by itself (the host can skip ahead). |
| Discussion | 75s | Talk it out. |
| Load Your Snowball | 30s | Everyone picks one target. The big screen draws live arcs showing who is aiming at whom. |
| Splat! | auto | The N most-targeted players get hit (N = number of Spies; ties all get hit). |
| The Last Chance | 20s | Spies who got splatted guess the Password to win back points. Skipped if no Spy was hit. |
| Round Results | host | The Password, the guesses, points and the leaderboard. Host presses **Next round**. |

**Fair Spy turns:** Spies are random, but players who have been a Spy less often this game are much more likely to be picked, and the lobby suggests a round count (players ÷ Spies per round, +1, up to 8) so nearly everyone gets a turn. Points are balanced so a Spy round is worth about the same as a Fort Crew round.

**Scoring:** Fort Crew +100 for targeting a Spy, plus +50 each for every Spy splatted (team bonus, even if your throw missed) · Spies +100 for not getting hit, +50 for guessing the Password after getting hit (Last Chance) · Fort Crew −100 (once per round) if their Code Word gives the Password away · Everyone (Spy or not) −100 for not sending a Code Word. Anyone can type any one-word Code Word: nothing is blocked or hidden, since either would reveal who knows the Password. Rule breakers just lose points at the round results. Profanity is the only thing rejected, with a "naughty list" message.

There is one Spy per 5 players (minimum 1), and a new Password and new Spies every round. Players who join mid-game sit out until the next round.

---

## Setup

You need: a free [Supabase](https://supabase.com) project, a free [Vercel](https://vercel.com) account, and Node 20+.

### 1. Create the Supabase project

1. In Supabase, click **New project** (pick a region close to where you'll play, and save the database password), or use a project you already have. All of the game's tables go in their own `snowball` schema, so they never touch the tables of anything else in that project.
2. Create the tables: open **SQL Editor → New query**, paste in all of [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) and click **Run**.
3. Create the game's own database login: in a new query, paste [`supabase/migrations/0002_app_user.sql`](supabase/migrations/0002_app_user.sql) and click **Run**. The result shows a password for the `snowball_app` login, **once**. Copy it. This login can only use the game's tables, so you never need (or share) the project's main database password. That matters if another app uses the same project.
4. Check that Realtime allows public channels: **Project Settings → Realtime**, make sure "Allow public access" is **on** (it's on by default). The game only broadcasts public information; see [Security](#security).

### 2. Environment variables

Copy `.env.example` to `.env.local` and fill it in:

| Variable | Where to find it | Secret? |
| --- | --- | --- |
| `DATABASE_URL` | Supabase → **Connect** (top bar) → **Transaction pooler** connection string (port **6543**). Change the user `postgres.<project-ref>` to `snowball_app.<project-ref>`, and replace `[YOUR-PASSWORD]` with the `snowball_app` password. | 🔒 yes |
| `NEXT_PUBLIC_SUPABASE_URL` | Project Settings → API → Project URL | public |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project Settings → API → `anon` `public` key | public |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API → `service_role` key | 🔒 **server only** |
| `ADMIN_PASSWORD` | Make one up. It unlocks `/admin` for editing word packs. | 🔒 yes |
| `ENABLE_DEV_BOTS` | `true` lets `?dev=1` add bot players in production. Leave `false` for the real party. | — |

Never add `NEXT_PUBLIC_` to the service-role key or the database URL.

### 3. Run it locally

```bash
npm install
npm run dev
```

Open <http://localhost:3000/host> on your computer and <http://localhost:3000> on your phone. Your phone has to be able to reach your computer: use your computer's LAN IP, e.g. `http://192.168.1.20:3000`.

> No Supabase yet? Any Postgres works for the game itself. Point `DATABASE_URL` at a local database (`postgresql://postgres:postgres@localhost:5432/snowball`) and run `npm run db:migrate`. Without the Supabase Realtime variables, screens fall back to polling every couple of seconds.

### 4. Deploy to Vercel

1. Push this repository to GitHub.
2. In Vercel, click **Add New → Project** and import the repository. The framework is detected as Next.js; keep the defaults.
3. Under **Environment Variables**, add every variable from step 2.
4. Click **Deploy**.
5. Recommended: in the Vercel project, go to **Settings → Functions → Function Region** and pick the region closest to your Supabase project. Every game action talks to the database, so this keeps the game snappy.

Share your `https://<project>.vercel.app` link. Players can type the room code at the home page or scan the QR code on the host screen.

---

## Running the party

- **Host:** open `/host` on the computer connected to the TV (or that you're sharing in the call), then click **Create a room**. The lobby shows the room code, the QR code, the join link and a 6-digit **host PIN**.
- **Host controls** sit in the bottom toolbar: Start, Pause/Resume, +15s, Skip / Next, End game, 👥 Players (kick someone) and sound on/off. To remove an inappropriate Code Word, click its speech bubble.
- **Hosting from a second device:** open `/host/<CODE>` and enter the host PIN.
- **The host can play too:** the host screen never shows the Password or who the Spies are. Join on your phone like everyone else.
- **Settings** (lobby → ⚙️ Game settings): rounds (3–8), which word packs to use, and sound.
- **Dropped phones** rejoin automatically on refresh (the player token is saved in the browser). Players who are offline keep their seat, but the game never waits for them.
- **Play again** keeps the same players and resets scores.

### Editing word packs

Go to `/admin` (there's a link in the lobby settings) and enter `ADMIN_PASSWORD`. Each pack has a name, a category (which everyone sees, Spies included) and a list of words, one per line. Accepted alternate answers go after a `|`:

```
Hot Cocoa | hot chocolate, cocoa
Team Offsite
```

Changes apply to new rounds immediately. **Export JSON** downloads your packs. The defaults live in [`src/data/word-packs.json`](src/data/word-packs.json) and are loaded into the database the first time the game runs. **Reset to defaults** reloads them from that file.

### Testing solo with bots

Open `/host?dev=1`, create a room, and use the 🤖 panel to add bots (e.g. +19 for a 20-player game). Bots tap Got it, send random Code Words, throw snowballs and guess at random. Join on your phone to play alongside them. Bots are always allowed in `npm run dev`; in production they need `ENABLE_DEV_BOTS=true`.

---

## Development

```bash
npm test            # unit tests: Spies, Code Words, targets and ties, guesses, scoring, awards
npm run typecheck
npm run lint
BASE_URL=http://localhost:3000 node scripts/e2e-api.mjs   # plays a full game through the real API
```

The end-to-end script needs a running server (`npm run build && ENABLE_DEV_BOTS=true npm start`). It checks every rule above and simulates 30 phones acting at once. Along the way it also checks that the Password, roles and Spies never show up in any public response.

### How it fits together

```
src/
  app/api/rooms/...       Route handlers: create, join, me, action, tick, host, claim, state
  app/api/admin/packs     Word pack admin API
  lib/game/rules.ts       Pure game rules (unit tested)
  lib/server/engine.ts    Server game engine: phases, timers, scoring, views
  lib/client/sync.ts      Realtime + polling sync, server clock offset
  components/host/        Host screen: lobby, fort scene, phases, toolbar, sounds
  components/player/      Phone screens
supabase/migrations/      SQL schema
```

- **The server is in charge.** Clients only send actions (join, Code Word, target, guess, host commands). The server picks the Spies and the Password, checks timers and does all scoring.
- **Timers** are server-side `phase_ends_at` timestamps. Vercel has no long-running process, so any screen can call `POST /tick`. The server advances the phase only if *its* clock says time is up, inside a transaction that locks the room's row, so the call is safe to repeat. The host screen ticks every 1.5s; phones tick as a backup if the host screen goes away. A phase also ends as soon as every online player has acted.
- **Sync:** after each change, the server broadcasts the public room state on a Supabase Realtime channel. Phones also poll `/me`, which doubles as an "I'm online" heartbeat and returns that player's private role and Password.

### Security

- Every table has row-level security turned on with **no policies**, and all privileges are revoked from `anon` and `authenticated`. Browsers can't read any table directly, even with the anon key.
- Only the server touches the database (through `DATABASE_URL`). The service-role key is used only on the server, to send Realtime broadcasts.
- Realtime broadcasts and `GET /state` carry only public information: the Code Words after the reveal, snowball counts and who is aiming at whom during targeting (votes carry no role information), and who the Spies were only from the Splat! on. The Password is public only at Round Results.
- A player's role and Password come only from `GET /me`, which checks that player's own token. Tokens and the host PIN are stored hashed. Wrong PIN attempts are capped at 10 per room.
- Display names, Code Words and Last Chance guesses go through a profanity filter ([obscenity](https://github.com/jo3-l/obscenity)). The host can also remove any Code Word.

### Sounds and art

All characters, the fort and the flag are original SVG drawings. Sounds are synthesized in the browser with the Web Audio API, so there are no audio files to license. Animations are switched off for players with `prefers-reduced-motion`.
