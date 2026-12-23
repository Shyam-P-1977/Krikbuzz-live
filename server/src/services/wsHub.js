import { WebSocket, WebSocketServer } from "ws";
import Ball from "../models/Ball.js";
import Match from "../models/Match.js";
import { buildMatchSnapshot } from "./cricketUtils.js";
import { realtimeBus } from "./pubsub.js";

/**
 * Attach WebSocket server at /ws supporting ?matchId=<id>&since=<seq>
 * with lossless replay + buffered handoff to live broadcasts.
 */
export function attachWebSocketHub(httpServer) {
  const wss = new WebSocketServer({
    server: httpServer,
    path: "/ws",
  });

  const clients = new Set();

  function sendJson(ws, payload) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function broadcastEvent(event) {
    const serialized = JSON.stringify(event);
    for (const clientState of clients) {
      if (clientState.matchId !== event.matchId) continue;
      if (clientState.ws.readyState !== WebSocket.OPEN) continue;

      if (clientState.replaying) {
        clientState.buffer.push(event);
        continue;
      }

      if (event.type === "ball" && typeof event.seq === "number") {
        if (event.seq <= clientState.lastSentSeq) {
          continue;
        }
        clientState.lastSentSeq = event.seq;
      }

      clientState.ws.send(serialized);
    }
  }

  const onBusEvent = (event) => {
    broadcastEvent(event);
  };
  realtimeBus.on("event", onBusEvent);

  wss.on("connection", async (ws, req) => {
    let matchId = "demo";
    let sinceParam = null;

    try {
      const parsedUrl = new URL(req.url || "/ws", "http://localhost");
      matchId = parsedUrl.searchParams.get("matchId") || "demo";
      const rawSince = parsedUrl.searchParams.get("since");
      if (rawSince !== null && rawSince !== "") {
        const num = Number(rawSince);
        if (Number.isInteger(num) && num >= 0) {
          sinceParam = num;
        }
      }
    } catch {
      matchId = "demo";
    }

    const clientState = {
      ws,
      matchId,
      replaying: true,
      buffer: [],
      lastSentSeq: sinceParam ?? 0,
      isAlive: true,
    };

    clients.add(clientState);

    ws.on("pong", () => {
      clientState.isAlive = true;
    });

    ws.on("close", () => {
      clients.delete(clientState);
    });

    ws.on("error", () => {
      clients.delete(clientState);
    });

    try {
      const match = matchId === "demo" ? await Match.findOne({ matchId }).lean() : null;
      if (!match) {
        sendJson(ws, { type: "error", error: `Match "${matchId}" not found` });
        clientState.replaying = false;
        return;
      }

      if (sinceParam !== null) {
        // Reconnect mode: fetch missed balls and latest match state, then replay in ascending seq order
        const [missedBalls, currentGameBalls, latestMatch] = await Promise.all([
          Ball.find({ matchId, seq: { $gt: sinceParam } }).sort({ seq: 1 }).lean(),
          Ball.find({ matchId, gameId: match.currentGameId }).sort({ seq: 1 }).lean(),
          Match.findOne({ matchId }).lean(),
        ]);

        for (const ball of missedBalls) {
          if (ws.readyState !== WebSocket.OPEN) break;
          if (ball.seq > clientState.lastSentSeq) {
            sendJson(ws, {
              type: "ball",
              seq: ball.seq,
              ball,
            });
            clientState.lastSentSeq = ball.seq;
          }
        }

        const snapshot = buildMatchSnapshot(latestMatch || match, currentGameBalls);

        // Drain events that arrived while DB replay was running without gaps or duplicates
        while (clientState.buffer.length > 0) {
          const evt = clientState.buffer.shift();
          if (evt.type === "ball" && typeof evt.seq === "number") {
            if (evt.seq <= clientState.lastSentSeq) {
              continue;
            }
            clientState.lastSentSeq = evt.seq;
          }
          sendJson(ws, evt);
        }

        clientState.replaying = false;
        sendJson(ws, {
          type: "replay_complete",
          matchId,
          lastSeq: clientState.lastSentSeq,
          match: snapshot,
        });
      } else {
        // Fresh connect mode: send current game snapshot & balls immediately
        const currentGameBalls = await Ball.find({
          matchId,
          gameId: match.currentGameId,
        })
          .sort({ seq: 1 })
          .lean();

        const snapshot = buildMatchSnapshot(match, currentGameBalls);
        clientState.lastSentSeq = Math.max(
          clientState.lastSentSeq,
          snapshot.latestSeq || 0
        );

        sendJson(ws, {
          type: "snapshot",
          match: snapshot,
          balls: currentGameBalls,
          latestSeq: clientState.lastSentSeq,
        });

        while (clientState.buffer.length > 0) {
          const evt = clientState.buffer.shift();
          if (evt.type === "ball" && typeof evt.seq === "number") {
            if (evt.seq <= clientState.lastSentSeq) {
              continue;
            }
            clientState.lastSentSeq = evt.seq;
          }
          sendJson(ws, evt);
        }

        clientState.replaying = false;
      }
    } catch (err) {
      console.error("WebSocket init/replay error:", err.message);
      clientState.replaying = false;
      sendJson(ws, { type: "error", error: "Failed to initialize match stream" });
    }
  });

  const heartbeatInterval = setInterval(() => {
    for (const clientState of clients) {
      if (!clientState.isAlive) {
        clients.delete(clientState);
        clientState.ws.terminate();
        continue;
      }
      clientState.isAlive = false;
      if (clientState.ws.readyState === WebSocket.OPEN) {
        clientState.ws.ping();
      }
    }
  }, 25000);

  return {
    wss,
    getClientCount: () => clients.size,
    close: async () => {
      clearInterval(heartbeatInterval);
      realtimeBus.off("event", onBusEvent);
      for (const clientState of clients) {
        clientState.ws.close();
      }
      clients.clear();
      await new Promise((resolve) => wss.close(() => resolve()));
    },
  };
}
