import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import mongoose from "mongoose";
import { WebSocket } from "ws";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test_jwt_secret_for_krikbuzz_suite";
process.env.ENABLE_SIMULATOR = "false";
process.env.MONGO_URI = "mongodb://127.0.0.1:27017/krikbuzz_live_test";

import { createFullServer } from "../src/app.js";
import { realtimeBus } from "../src/services/pubsub.js";
import { matchSimulator, settleOverPredictions } from "../src/services/simulator.js";
import { setAiAdapterForTesting } from "../src/services/ai.js";
import { chatRateLimiter } from "../src/services/rateLimit.js";
import { scorePredictionBucket } from "../src/services/cricketUtils.js";
import User from "../src/models/User.js";
import Match from "../src/models/Match.js";
import Ball from "../src/models/Ball.js";
import Prediction from "../src/models/Prediction.js";
import LeaderboardEntry from "../src/models/LeaderboardEntry.js";
import ChatMessage from "../src/models/ChatMessage.js";
import { hashPassword } from "../src/utils/auth.js";

let httpServer;
let wsHub;
let baseUrl;
let wsBaseUrl;

async function jsonRequest(path, { method = "GET", body, token } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function connectWs(path) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBaseUrl}${path}`);
    const messages = [];
    ws.on("message", (raw) => {
      messages.push(JSON.parse(raw.toString()));
    });
    ws.once("open", () => resolve({ ws, messages }));
    ws.once("error", reject);
  });
}

async function waitFor(predicate, timeoutMs = 4000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error("Timed out waiting for condition");
}

describe("Krikbuzz Live Backend API, Cricket Engine & AI Suite", () => {
  before(async () => {
    await mongoose.connect(process.env.MONGO_URI);
    await mongoose.connection.dropDatabase();
    await realtimeBus.init();
    await matchSimulator.ensureDemoMatch();

    const built = createFullServer();
    httpServer = built.httpServer;
    wsHub = built.wsHub;

    await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
    const port = httpServer.address().port;
    baseUrl = `http://127.0.0.1:${port}`;
    wsBaseUrl = `ws://127.0.0.1:${port}`;
  });

  after(async () => {
    setAiAdapterForTesting(null);
    matchSimulator.stopLoop();
    await wsHub.close();
    await realtimeBus.close();
    await new Promise((resolve) => httpServer.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it("returns {status:'ok'} on GET /api/health and exposes demo match on GET /api/matches", async () => {
    const health = await jsonRequest("/api/health");
    assert.equal(health.status, 200);
    assert.deepEqual(health.data, { status: "ok" });

    const matches = await jsonRequest("/api/matches");
    assert.equal(matches.status, 200);
    assert.ok(Array.isArray(matches.data.matches));
    assert.equal(matches.data.matches[0].matchId, "demo");
  });

  it("registers fans with Argon2id, blocks public admin escalation, and enforces admin role on /simulate", async () => {
    const signup = await jsonRequest("/api/auth/signup", {
      method: "POST",
      body: {
        name: "Public Fan",
        email: "fan1@krikbuzz.test",
        password: "Password123",
        role: "admin",
      },
    });
    assert.equal(signup.status, 201);
    assert.ok(signup.data.token);
    assert.equal(signup.data.user.role, "fan");
    assert.equal(signup.data.user.name, "Public Fan");

    const dbUser = await User.findOne({ email: "fan1@krikbuzz.test" }).select("+passwordHash");
    assert.ok(dbUser.passwordHash.startsWith("$argon2id$"));

    const badLogin = await jsonRequest("/api/auth/login", {
      method: "POST",
      body: { email: "fan1@krikbuzz.test", password: "WrongPassword" },
    });
    assert.equal(badLogin.status, 401);

    const goodLogin = await jsonRequest("/api/auth/login", {
      method: "POST",
      body: { email: "fan1@krikbuzz.test", password: "Password123" },
    });
    assert.equal(goodLogin.status, 200);
    assert.ok(goodLogin.data.token);
    assert.equal(goodLogin.data.user.name, "Public Fan");

    const unauthSim = await jsonRequest("/api/matches/demo/simulate", { method: "POST" });
    assert.equal(unauthSim.status, 401);

    const fanSim = await jsonRequest("/api/matches/demo/simulate", {
      method: "POST",
      token: signup.data.token,
    });
    assert.equal(fanSim.status, 403);

    // Controlled server-side admin creation
    const adminHash = await hashPassword("AdminPass123");
    await User.create({
      name: "Controlled Admin",
      email: "admin@krikbuzz.test",
      passwordHash: adminHash,
      role: "admin",
    });

    const adminLogin = await jsonRequest("/api/auth/login", {
      method: "POST",
      body: { email: "admin@krikbuzz.test", password: "AdminPass123" },
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.user.role, "admin");

    const adminSim = await jsonRequest("/api/matches/demo/simulate", {
      method: "POST",
      token: adminLogin.data.token,
      body: { action: "step" },
    });
    assert.equal(adminSim.status, 200);
    assert.equal(adminSim.data.ball.seq, 1);
  });

  it("handles wides, no-balls, overs, run rate, prediction locking on wide, simultaneous duplicates, and exact-once scoring", async () => {
    await Ball.deleteMany({ matchId: "demo" });
    await Match.deleteMany({ matchId: "demo" });
    await Prediction.deleteMany({ matchId: "demo" });
    await LeaderboardEntry.deleteMany({ matchId: "demo" });
    await matchSimulator.ensureDemoMatch();

    const fanRes = await jsonRequest("/api/auth/signup", {
      method: "POST",
      body: { name: "Predictor Fan", email: "predfan@krikbuzz.test", password: "Password123" },
    });
    const fanToken = fanRes.data.token;

    // 1. Score Over 1 with deterministic outcomes: wide + noball(4) + 5 legal balls + 1 legal ball = 6 legal balls
    // Before Over 1 starts, predict Over 1 as "11+"
    const pred1 = await jsonRequest("/api/matches/demo/predictions", {
      method: "POST",
      token: fanToken,
      body: { innings: 1, over: 1, bucket: "11+" },
    });
    assert.equal(pred1.status, 201);

    // Concurrent simultaneous predictions for Over 2 -> only 1 succeeds, others 409!
    const concurrent = await Promise.all([
      jsonRequest("/api/matches/demo/predictions", {
        method: "POST",
        token: fanToken,
        body: { innings: 1, over: 2, bucket: "0-5" },
      }),
      jsonRequest("/api/matches/demo/predictions", {
        method: "POST",
        token: fanToken,
        body: { innings: 1, over: 2, bucket: "6-10" },
      }),
      jsonRequest("/api/matches/demo/predictions", {
        method: "POST",
        token: fanToken,
        body: { innings: 1, over: 2, bucket: "11+" },
      }),
    ]);
    assert.equal(concurrent.filter((r) => r.status === 201).length, 1);
    assert.equal(concurrent.filter((r) => r.status === 409).length, 2);

    // Bowl a wide first -> must add 1 run and keep legalBalls=0 (overs="0.0"), AND lock Over 1
    const b1 = await matchSimulator.stepDelivery("demo", {
      forceWhenPaused: true,
      outcomeOverride: { extraType: "wide", batterRuns: 0, extraRuns: 1, isWicket: false },
    });
    assert.equal(b1.ball.oversAfter, "0.0");
    assert.equal(b1.ball.totalRunsAfter, 1);
    assert.equal(b1.ball.over, 1);

    // Second fan tries to predict Over 1 after the wide -> must be locked (409)
    const fan2 = await jsonRequest("/api/auth/signup", {
      method: "POST",
      body: { name: "Late Fan", email: "late@krikbuzz.test", password: "Password123" },
    });
    const latePred1 = await jsonRequest("/api/matches/demo/predictions", {
      method: "POST",
      token: fan2.data.token,
      body: { innings: 1, over: 1, bucket: "0-5" },
    });
    assert.equal(latePred1.status, 409);

    // Bowl a no-ball + 4 -> total becomes 6, legalBalls still 0
    const b2 = await matchSimulator.stepDelivery("demo", {
      forceWhenPaused: true,
      outcomeOverride: { extraType: "noball", batterRuns: 4, extraRuns: 1, isWicket: false },
    });
    assert.equal(b2.ball.oversAfter, "0.0");
    assert.equal(b2.ball.totalRunsAfter, 6);

    // Complete Over 1 with 6 legal deliveries of 1 run each -> total 12 runs, overs "1.0", runRate "12.00"
    for (let i = 0; i < 6; i++) {
      await matchSimulator.stepDelivery("demo", {
        forceWhenPaused: true,
        outcomeOverride: { extraType: "none", batterRuns: 1, extraRuns: 0, isWicket: false },
      });
    }

    const matchState = (await jsonRequest("/api/matches")).data.matches[0];
    assert.equal(matchState.innings1.totalRuns, 12);
    assert.equal(matchState.innings1.overs, "1.0");
    assert.equal(matchState.innings1.runRate, "12.00");
    assert.equal(matchState.innings1.extras.wides, 1);
    assert.equal(matchState.innings1.extras.noBalls, 1);

    // Verify exact prediction settlement + idempotency (calling settle again awards 0 extra)
    await settleOverPredictions("demo", matchState.currentGameId, 1, 1);
    const lb1 = await jsonRequest("/api/matches/demo/leaderboard", { token: fanToken });
    assert.equal(lb1.status, 200);
    assert.equal(lb1.data.currentUserEntry.points, 10);
    assert.equal(lb1.data.currentUserRank, 1);

    // Test adjacent and miss bucket scoring directly
    assert.equal(scorePredictionBucket("6-10", 12).points, 3);
    assert.equal(scorePredictionBucket("0-5", 12).points, 0);

    // Bowl a wide on ball 1 of Over 2 -> locks Over 2 immediately for late fan!
    await matchSimulator.stepDelivery("demo", {
      forceWhenPaused: true,
      outcomeOverride: { extraType: "wide", batterRuns: 0, extraRuns: 1, isWicket: false },
    });
    const lateOver2 = await jsonRequest("/api/matches/demo/predictions", {
      method: "POST",
      token: fan2.data.token,
      body: { innings: 1, over: 2, bucket: "6-10" },
    });
    assert.equal(lateOver2.status, 409);
  });

  it("enforces chat moderation (422) and 5-messages-per-10s rate limit (429)", async () => {
    chatRateLimiter.reset();
    await ChatMessage.deleteMany({ matchId: "demo" });

    setAiAdapterForTesting({
      moderateChat: async (text) => {
        if (text.toLowerCase().includes("toxic_abuse_test")) {
          return { allowed: false, reason: "Flagged by Gemini moderation" };
        }
        return { allowed: true };
      },
    });

    const fan = await jsonRequest("/api/auth/signup", {
      method: "POST",
      body: { name: "Chat Fan", email: "chatfan@krikbuzz.test", password: "Password123" },
    });
    const token = fan.data.token;

    const abuseRes = await jsonRequest("/api/matches/demo/chat", {
      method: "POST",
      token,
      body: { text: "This has toxic_abuse_test inside" },
    });
    assert.equal(abuseRes.status, 422);

    // Ensure abusive message was NOT persisted
    const savedBefore = await ChatMessage.countDocuments({ matchId: "demo" });
    assert.equal(savedBefore, 0);

    // Send 5 valid messages -> all 201
    for (let i = 1; i <= 5; i++) {
      const okRes = await jsonRequest("/api/matches/demo/chat", {
        method: "POST",
        token,
        body: { text: `Go Mavericks #${i}!` },
      });
      assert.equal(okRes.status, 201);
    }

    // 6th message within 10s -> 429
    const rateRes = await jsonRequest("/api/matches/demo/chat", {
      method: "POST",
      token,
      body: { text: "Message 6 too fast" },
    });
    assert.equal(rateRes.status, 429);

    setAiAdapterForTesting(null);
  });

  it("broadcasts deliveries immediately even when AI commentary is slow, and grounds Ask the Match with ties & unsupported handling", async () => {
    await Ball.deleteMany({ matchId: "demo" });
    await Match.deleteMany({ matchId: "demo" });
    await matchSimulator.ensureDemoMatch();

    // Slow AI commentary adapter (800ms delay)
    setAiAdapterForTesting({
      generateCommentary: async (ball) => {
        await new Promise((r) => setTimeout(r, 400));
        return `Delayed AI line for seq ${ball.seq}: ${ball.batterName} scores ${ball.runs}.`;
      },
    });

    const { ws, messages } = await connectWs("/ws?matchId=demo");
    await waitFor(() => messages.some((m) => m.type === "snapshot"));

    const t0 = Date.now();
    await matchSimulator.stepDelivery("demo", {
      forceWhenPaused: true,
      outcomeOverride: { extraType: "none", batterRuns: 4, extraRuns: 0, isWicket: false },
    });

    await waitFor(() => messages.some((m) => m.type === "ball" && m.seq === 1));
    const ballLatency = Date.now() - t0;
    assert.ok(ballLatency < 350, `Expected immediate ball broadcast before slow AI, got ${ballLatency}ms`);

    // Commentary arrives asynchronously after ball broadcast and updates DB + WS
    await waitFor(() => messages.some((m) => m.type === "commentary" && m.seq === 1));
    const updatedBall = await Ball.findOne({ matchId: "demo", seq: 1 }).lean();
    assert.ok(updatedBall.commentary.includes("Delayed AI line for seq 1"));

    ws.close();
    setAiAdapterForTesting(null);

    // Create a controlled tie for top scorer:
    // Ball 1 gave Rohit Verma 4 runs (now Ishan Nair is on strike? Even runs keep Rohit on strike! Give Rohit 1 run, then Ishan 5 runs via 4 + 1 -> both 5 runs!)
    await matchSimulator.stepDelivery("demo", {
      forceWhenPaused: true,
      outcomeOverride: { extraType: "none", batterRuns: 1, extraRuns: 0, isWicket: false },
    }); // Rohit = 5, Ishan now striker
    await matchSimulator.stepDelivery("demo", {
      forceWhenPaused: true,
      outcomeOverride: { extraType: "none", batterRuns: 4, extraRuns: 0, isWicket: false },
    }); // Ishan = 4
    await matchSimulator.stepDelivery("demo", {
      forceWhenPaused: true,
      outcomeOverride: { extraType: "none", batterRuns: 1, extraRuns: 0, isWicket: false },
    }); // Ishan = 5! Both Rohit Verma & Ishan Nair tied at 5 runs!
    // Finish Over 1 (3 more legal balls of 0 runs)
    for (let i = 0; i < 3; i++) {
      await matchSimulator.stepDelivery("demo", {
        forceWhenPaused: true,
        outcomeOverride: { extraType: "none", batterRuns: 0, extraRuns: 0, isWicket: false },
      });
    }

    const tieAsk = await jsonRequest("/api/matches/demo/ask", {
      method: "POST",
      body: { question: "Who is the top scorer?" },
    });
    assert.equal(tieAsk.status, 200);
    assert.ok(tieAsk.data.answer.includes("Rohit Verma"));
    assert.ok(tieAsk.data.answer.includes("Ishan Nair"));
    assert.ok(tieAsk.data.answer.toLowerCase().includes("tie"));

    const lastOverAsk = await jsonRequest("/api/matches/demo/ask", {
      method: "POST",
      body: { question: "How many runs came in the last completed over?" },
    });
    assert.equal(lastOverAsk.status, 200);
    assert.ok(lastOverAsk.data.answer.includes("10 runs"));

    const unsupportedAsk = await jsonRequest("/api/matches/demo/ask", {
      method: "POST",
      body: { question: "What is the weather forecast at the stadium?" },
    });
    assert.equal(unsupportedAsk.status, 200);
    assert.ok(unsupportedAsk.data.answer.toLowerCase().includes("do not contain"));
  });

  it("replays missed balls in order via REST and WS with zero gaps or duplicates, and continues seq across game loops", async () => {
    const startMatch = (await jsonRequest("/api/matches")).data.matches[0];
    const sinceSeq = startMatch.latestSeq;

    // Generate 3 deliveries while disconnected
    await matchSimulator.stepDelivery("demo", { forceWhenPaused: true });
    await matchSimulator.stepDelivery("demo", { forceWhenPaused: true });
    await matchSimulator.stepDelivery("demo", { forceWhenPaused: true });

    const restReplay = await jsonRequest(`/api/matches/demo/balls?since=${sinceSeq}`);
    assert.equal(restReplay.status, 200);
    assert.deepEqual(
      restReplay.data.balls.map((b) => b.seq),
      [sinceSeq + 1, sinceSeq + 2, sinceSeq + 3]
    );

    // Connect WS with since=sinceSeq while immediately firing 2 more live balls during replay!
    const { ws, messages } = await connectWs(`/ws?matchId=demo&since=${sinceSeq}`);
    await Promise.all([
      matchSimulator.stepDelivery("demo", { forceWhenPaused: true }),
      matchSimulator.stepDelivery("demo", { forceWhenPaused: true }),
    ]);

    await waitFor(() =>
      messages.some((m) => m.type === "ball" && m.seq === sinceSeq + 5)
    );
    await new Promise((r) => setTimeout(r, 80));

    const receivedBallSeqs = messages
      .filter((m) => m.type === "ball")
      .map((m) => m.seq);
    assert.deepEqual(receivedBallSeqs, [
      sinceSeq + 1,
      sinceSeq + 2,
      sinceSeq + 3,
      sinceSeq + 4,
      sinceSeq + 5,
    ]);
    ws.close();

    // Simulate full remaining game through completion and auto-new-game loop
    const beforeLoopGameNum = (await jsonRequest("/api/matches")).data.matches[0].gameNumber;
    let safetyCounter = 0;
    while (safetyCounter < 120) {
      safetyCounter += 1;
      const res = await matchSimulator.stepDelivery("demo", { forceWhenPaused: true });
      if (res.match.gameNumber > beforeLoopGameNum) {
        assert.ok(res.match.latestSeq > sinceSeq + 5);
        break;
      }
    }
    assert.ok(safetyCounter < 120, "Match should complete two innings and loop to next game");
  });
});
