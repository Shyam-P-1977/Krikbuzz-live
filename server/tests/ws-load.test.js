import assert from "node:assert/strict";
import mongoose from "mongoose";
import { WebSocket } from "ws";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test_jwt_secret_for_load";
process.env.ENABLE_SIMULATOR = "false";
process.env.MONGO_URI = "mongodb://127.0.0.1:27017/krikbuzz_live_load_test";

import { createFullServer } from "../src/app.js";
import { realtimeBus } from "../src/services/pubsub.js";
import { matchSimulator } from "../src/services/simulator.js";
import { setAiAdapterForTesting } from "../src/services/ai.js";

const CLIENT_COUNT = 50;
const DELIVERY_COUNT = 15;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function openClient(url, onEvent) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.on("message", (raw) => {
      onEvent(JSON.parse(raw.toString()));
    });
    ws.once("open", () => resolve(ws));
    ws.once("error", reject);
  });
}

async function runLoadTest() {
  setAiAdapterForTesting({
    generateCommentary: async (ball) => `Fast line for seq ${ball.seq}`,
  });

  await mongoose.connect(process.env.MONGO_URI);
  await mongoose.connection.dropDatabase();
  await realtimeBus.init();
  const initialMatch = await matchSimulator.ensureDemoMatch();
  const startSeq = initialMatch.latestSeq;

  const { httpServer, wsHub } = createFullServer();
  await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const port = httpServer.address().port;
  const wsUrl = `ws://127.0.0.1:${port}/ws?matchId=demo`;

  const clientRecords = Array.from({ length: CLIENT_COUNT }, (_, idx) => ({
    id: idx,
    ws: null,
    ready: false,
    ballSeqs: [],
    latenciesMs: [],
  }));

  const publishTimeBySeq = new Map();

  function attachHandler(rec) {
    return (msg) => {
      const receivedAt = Date.now();
      if (msg.type === "snapshot") {
        rec.ready = true;
      } else if (msg.type === "ball" && typeof msg.seq === "number") {
        rec.ballSeqs.push(msg.seq);
        const sentAt = publishTimeBySeq.get(msg.seq);
        if (sentAt !== undefined) {
          rec.latenciesMs.push(receivedAt - sentAt);
        }
      }
    };
  }

  // 1. Connect 50 simultaneous WebSocket clients
  await Promise.all(
    clientRecords.map(async (rec) => {
      rec.ws = await openClient(wsUrl, attachHandler(rec));
    })
  );

  // Wait until all 50 clients received initial snapshot
  const snapDeadline = Date.now() + 8000;
  while (clientRecords.some((r) => !r.ready)) {
    if (Date.now() > snapDeadline) {
      throw new Error("Timed out waiting for all 50 clients to receive snapshots");
    }
    await sleep(20);
  }

  // 2. Broadcast 15 deliveries while disconnecting & reconnecting client #0 mid-stream
  let reconnectPromise = null;
  let reconnectedAtSeq = null;

  for (let i = 1; i <= DELIVERY_COUNT; i++) {
    const expectedSeq = startSeq + i;
    publishTimeBySeq.set(expectedSeq, Date.now());
    await matchSimulator.stepDelivery("demo", { forceWhenPaused: true });

    if (i === 5) {
      // Disconnect client #0 cleanly after delivery #5 and capture its true last received seq on close
      const target = clientRecords[0];
      await new Promise((resolve) => {
        target.ws.once("close", resolve);
        target.ws.close();
      });
      reconnectedAtSeq =
        target.ballSeqs.length > 0
          ? target.ballSeqs[target.ballSeqs.length - 1]
          : startSeq;
    }

    if (i === 9) {
      // Reconnect client #0 with ?since=<lastSeq> WHILE deliveries #10..#15 are still arriving
      const target = clientRecords[0];
      reconnectPromise = openClient(
        `${wsUrl}&since=${reconnectedAtSeq}`,
        attachHandler(target)
      ).then((newWs) => {
        target.ws = newWs;
      });
    }

    await sleep(40);
  }

  if (reconnectPromise) {
    await reconnectPromise;
  }

  // Wait up to 3s for all 50 clients to receive all 15 seq numbers
  const expectedSeqs = Array.from(
    { length: DELIVERY_COUNT },
    (_, i) => startSeq + i + 1
  );

  const deliveryDeadline = Date.now() + 4000;
  while (
    clientRecords.some((r) => r.ballSeqs.length < DELIVERY_COUNT) &&
    Date.now() < deliveryDeadline
  ) {
    await sleep(25);
  }

  // 3. Assert 0 missing balls and 0 duplicate balls across all 50 clients
  let totalMissing = 0;
  let totalDuplicates = 0;
  const allLatencies = [];

  for (const rec of clientRecords) {
    const seen = new Set();
    for (const s of rec.ballSeqs) {
      if (seen.has(s)) {
        totalDuplicates += 1;
      }
      seen.add(s);
    }

    for (const expected of expectedSeqs) {
      if (!seen.has(expected)) {
        totalMissing += 1;
      }
    }

    // Also skip replayed seqs from latency calculation for client #0 if they arrived after reconnect
    if (rec.id !== 0) {
      allLatencies.push(...rec.latenciesMs);
    }
  }

  allLatencies.sort((a, b) => a - b);
  const minLatency = allLatencies[0] ?? 0;
  const maxLatency = allLatencies[allLatencies.length - 1] ?? 0;
  const avgLatency =
    allLatencies.length > 0
      ? Number(
          (allLatencies.reduce((s, v) => s + v, 0) / allLatencies.length).toFixed(2)
        )
      : 0;
  const p95Index = Math.max(0, Math.floor(allLatencies.length * 0.95) - 1);
  const p95Latency = allLatencies[p95Index] ?? 0;

  console.log("=== 50-Client WebSocket Load & Reconnect Results ===");
  console.log(`Clients connected: ${CLIENT_COUNT}`);
  console.log(`Deliveries broadcast: ${DELIVERY_COUNT}`);
  console.log(`Reconnected client #0 from seq=${reconnectedAtSeq} mid-stream`);
  console.log(`Missing balls across all 50 clients: ${totalMissing}`);
  console.log(`Duplicate balls across all 50 clients: ${totalDuplicates}`);
  console.log(
    `Delivery latency (49 steady clients, ${allLatencies.length} samples): min=${minLatency}ms avg=${avgLatency}ms p95=${p95Latency}ms max=${maxLatency}ms`
  );

  assert.equal(totalMissing, 0, "Zero missing balls across all 50 clients");
  assert.equal(totalDuplicates, 0, "Zero duplicate balls across all 50 clients");
  assert.ok(maxLatency < 1000, `Expected delivery latency < 1000ms, got ${maxLatency}ms`);

  for (const rec of clientRecords) {
    rec.ws?.close();
  }
  setAiAdapterForTesting(null);
  await wsHub.close();
  await realtimeBus.close();
  await new Promise((resolve) => httpServer.close(resolve));
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}

runLoadTest().catch((err) => {
  console.error("50-client WS load test failed:", err);
  process.exit(1);
});
