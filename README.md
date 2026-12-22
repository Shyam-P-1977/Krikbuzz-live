# Krikbuzz Live

## Quick start

Install Node.js 22 and run MongoDB locally on port 27017. From the extracted project directory run

```sh
npm run setup
npm start
```

Open [Krikbuzz](http://localhost:5000). Setup installs the dependencies, builds the client and creates server/.env with a random signing secret if absent. To use Atlas, set MONGO_URI in that file before starting. No Gemini key is required for local commentary, moderation or match questions.

## Explore the project

Open the [live match centre](http://localhost:5000/#/match/demo) to follow the five-over simulation. The header theme button follows your system preference on first visit and stores a manual choice in `krikbuzz_theme`. Stadium sound and vibration start off. Enable them on the match page for sixes and wickets on supported devices. The countdown assumes the default two-second simulator interval.

### Live broadcast

- The partnership counts team runs including extras and legal balls since the last wicket in the current innings. The win estimate compares projected runs with a baseline of 1.75 runs per legal ball or the chase target. Wickets reduce projected scoring and the split becomes more decisive as balls run out. This is an illustrative heuristic. No betting or external prediction data is used.
- Predictions earn 10 points for an exact bucket and 3 for an adjacent one. Streaks count consecutive exact settled picks across games. Earn badges for an exact call, three exact calls in a row or a correct 11+ call. The leaderboard includes `fanStats` for the signed-in fan. Settlements trigger a reward across tabs.
- Read the live poll with `GET /api/matches/:id/poll`. A signed-in fan can submit `{gameId, team}` once per game via `POST /api/matches/:id/poll` using MUM or BLR. The public WebSocket `poll` event carries match and game IDs, totals and team counts. Individual votes stay private.
- Ask shows the latest wicket or highest-scoring over, the highest scoring of overs four and five, and clickable batting, bowling and over figures from recorded deliveries. Optional Gemini support chooses between factual commentary lines or identifies a question topic. All score facts come from the server.
- After building, run `npm run test:broadcast` from the project root. This additional test uses two Chrome sessions and a separate temporary localhost MongoDB database.

- Open the T5 simulation for live commentary, scores, over-by-over charts, predictions, chat and match questions. The server streams a simulated game. There is no external live score feed.
- Open Results for 25 international scorecards with interactive delivery replays. Press Replay, scrub through deliveries, change the speed or jump to the chase. Rankings are calculated from this archive.
- Use Search or Ctrl+K to find teams, players, stories and matches. Bookmarks are saved in this browser. Scheduled fixtures include calendar downloads.
- The selected schedule and stories are a December 2026 snapshot. Edit client/src/data/archive.js and stories.js to update them. Read [ASSETS.md](ASSETS.md) for data sources and image credits.
- Run `npm test` for API and WebSocket checks, `npm run test:ui` for the isolated Chrome test with local MongoDB, and `npm run test:portal` against the running app on port 5000.

A mobile-first, real-time full-stack cricket match centre built with **React + Vite**, **Node.js + Express**, **MongoDB + Mongoose**, **WebSockets (`ws`)**, **Argon2id + JWT**, and the **Gemini API**.

## Key Features
- **Live Match Centre (`demo`)**: Shared server-side 5-over T5 match simulator generating a delivery every 2 seconds (even with zero connected clients), handling wides, no-balls, wickets, overs, run rate, chases, match results, and automatic game loops with continuous integer `seq` and per-game `gameId`.
- **Lossless Reconnect Replay**: `WS /ws?matchId=demo&since=<seq>` replays missed deliveries in order from MongoDB while buffering new live deliveries until replay finishes, preventing gaps and duplicates.
- **Over Predictions & Live Leaderboard**: Predict `"0-5"`, `"6-10"`, or `"11+"` runs for upcoming overs; locks on the very first delivery (including wides/no-balls); enforces one prediction per `(fan, game, innings, over)` atomically; awards `10` / `3` / `0` points exactly once and updates ranks live.
- **Moderated Fan Chat**: `5 messages / 10 seconds` rate limit (`HTTP 429`), Gemini-powered abuse moderation before saving/broadcasting (`HTTP 422`), preserved input drafts while scores update, and `"Jump to latest"` when scrolled up.
- **Grounded AI (`Ask the Match` & Async Commentary)**: Non-blocking one-line AI commentary attached to each `seq` when ready; `Ask the Match` computes batter totals (including ties) and over runs from saved MongoDB `Ball` records and refuses unsupported out-of-scope questions.
- **Bonus Enhancements**: 3 data-backed innings summary highlights, offline PWA scorecard (`manifest.webmanifest` + `sw.js` + cached last-known score), voice input on Ask (`SpeechRecognition`), opt-in wicket alerts, and optional `REDIS_URL` pub/sub for multi-instance deployment.

---

## Windows Command Prompt (`cmd`) Setup & Run Guide

### 1. Install Dependencies
```bat
cd /d "%USERPROFILE%\Desktop\krikbuzz\server"
npm install

cd /d "%USERPROFILE%\Desktop\krikbuzz\client"
npm install
```

### 2. Configure Environment Variables
Copy `server\.env.example` to `server\.env` and fill in your real values:
```bat
cd /d "%USERPROFILE%\Desktop\krikbuzz\server"
if not exist .env copy .env.example .env
```
Edit `server\.env`:
- `MONGO_URI` — local MongoDB (`mongodb://127.0.0.1:27017/krikbuzz_live`) or your MongoDB Atlas connection string
- `JWT_SECRET` — long random string
- `GEMINI_API_KEY` — optional Gemini key (server only)
- `REDIS_URL` — optional Redis URI for 2+ instance pub/sub

### 3. Create an Admin Account (Controlled Server-Side CLI)
Public `/api/auth/signup` always assigns the `fan` role. To create an admin safely:
```bat
cd /d "%USERPROFILE%\Desktop\krikbuzz\server"
npm run create-admin -- admin@krikbuzz.local StrongPass123 "Krikbuzz Admin"
```
To elevate an existing user to admin, append `--promote`.

### 4. Start in Development Mode
**Command Prompt 1 (Backend API + WS on port 5000):**
```bat
cd /d "%USERPROFILE%\Desktop\krikbuzz\server"
npm run dev
```
**Command Prompt 2 (React + Vite on port 5173):**
```bat
cd /d "%USERPROFILE%\Desktop\krikbuzz\client"
npm run dev
```
Open `http://localhost:5173` on desktop or phone.

### 5. Single-Origin Production Build & Run (Host / Atlas Ready)
Serve the React build, REST API (`/api/*`), and WebSocket (`/ws`) from one Node server:
```bat
cd /d "%USERPROFILE%\Desktop\krikbuzz\client"
npm run build

cd /d "%USERPROFILE%\Desktop\krikbuzz\server"
npm start
```
Then open `http://localhost:5000`.

### 6. Two-Instance Deployment with Redis Pub/Sub
Run two Express instances behind a load balancer pointing to the same MongoDB Atlas database and `REDIS_URL`:
- **Instance 1 (Simulator + API + WS):** `PORT=5001 ENABLE_SIMULATOR=true REDIS_URL=redis://127.0.0.1:6379 npm start`
- **Instance 2 (API + WS):** `PORT=5002 ENABLE_SIMULATOR=false REDIS_URL=redis://127.0.0.1:6379 npm start`

---

## Automated Tests (Windows CMD)
```bat
cd /d "%USERPROFILE%\Desktop\krikbuzz\server"
npm test
npm run test:load
```
And for the headless Chrome mobile/desktop UI verification (requires built `client/dist`):
```bat
cd /d "%USERPROFILE%\Desktop\krikbuzz\client"
node tests/mobile-ui.mjs
```

---

## Architecture Notes

### Reconnect Replay & Gap/Duplicate Prevention
1. Every delivery is persisted to MongoDB (`Ball` collection) with a monotonically increasing integer `seq` (`1, 2, 3, ...`) for `matchId` before it is broadcast.
2. `seq` never resets across server restarts or new game loops; each new game receives a distinct `gameId` (`demo-g1`, `demo-g2`, ...).
3. When a client disconnects and reconnects via `WS /ws?matchId=demo&since=<lastSeq>`, the server immediately sets `clientState.replaying = true` and queues any live `realtimeBus` events into `clientState.buffer`.
4. Meanwhile, MongoDB returns all missed balls with `seq > since` in ascending `seq` order. Once those are sent, the server synchronously drains `clientState.buffer`, skipping any event with `seq <= lastSentSeq`, and transitions `replaying = false`.
5. The React client also tracks `lastSeqRef` and deduplicates by `seq`, guaranteeing zero gaps and zero duplicates.

### AI Grounding & Non-Blocking Commentary
- **Ball Commentary** runs after persistence and broadcast of each delivery. The simulator invokes `generateBallCommentary(ball)` asynchronously with the recorded delivery. Once a line is selected, it updates `Ball.commentary` and broadcasts `{ type: "commentary", seq, commentary }` without delaying the next delivery.
- **Ask the Match:** `computeMatchStatsFromBalls()` aggregates batter totals, top scorers (including exact ties), bowler figures, and per-over totals directly from MongoDB `Ball` records. Out-of-scope queries (weather, umpires, external history) are refused cleanly, and top-scorer tie answers always include every tied batter and run total.

### Likely Bottlenecks at 100,000 Concurrent Fans
1. **Single-process Socket Fanout & Event Loop Saturation:** Holding 100,000 concurrent WebSockets on one Node process exceeds typical OS file-descriptor limits and memory/CPU budgets. *Mitigation:* Horizontally scale stateless WS gateway nodes with `REDIS_URL` pub/sub (`ENABLE_SIMULATOR=true` on one worker only) and serialize payloads once per room.
2. **Reconnect "Thundering Herd" Against MongoDB:** If 100,000 mobile fans reconnect simultaneously after a network blip, 100k concurrent `Ball.find({ seq: { $gt } })` queries will overwhelm MongoDB. *Mitigation:* Cache the trailing N deliveries in Redis / in-process ring buffers so reconnect replays hit memory instead of MongoDB, and apply jittered exponential backoff on clients.
3. **Leaderboard Sorting & Mass Over Settlement:** Settling tens of thousands of `Prediction` docs and sorting 100k `LeaderboardEntry` docs at every over end creates write/sort contention. *Mitigation:* Use chunked async settlement workers and store live rankings in Redis Sorted Sets (`ZINCRBY` / `ZREVRANGE`) with cached top-N leaderboard snapshots.
4. **Chat Amplification & External LLM Moderation Quotas:** Broadcasting every chat message to 100,000 sockets (`O(N)` fanout) and calling Gemini per message hits API RPM/TPM limits. *Mitigation:* Pre-filter with fast local/edge classifiers, micro-batch chat broadcasts (e.g., 200ms frames), and shard chat into regional/match rooms.
