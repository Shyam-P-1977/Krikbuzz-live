import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import authRoutes from "./routes/auth.js";
import matchRoutes from "./routes/matches.js";
import { attachWebSocketHub } from "./services/wsHub.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLIENT_DIST_DIR = path.resolve(__dirname, "../../client/dist");

export function createApp() {
  const app = express();
  const clientOrigin = process.env.CLIENT_ORIGIN || "http://localhost:5173";

  app.use(
    cors({
      origin: clientOrigin.split(",").map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json());

  app.get("/api/health", (_req, res) => {
    res.status(200).json({ status: "ok" });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/matches", matchRoutes);

  // Serve built React app from the same origin when client/dist exists
  const indexHtmlPath = path.join(CLIENT_DIST_DIR, "index.html");
  if (fs.existsSync(indexHtmlPath)) {
    app.use(express.static(CLIENT_DIST_DIR));
    app.get(/^(?!\/api(?:\/|$)|\/ws(?:\/|$)).*/, (_req, res) => {
      res.sendFile(indexHtmlPath);
    });
  }

  app.use((err, _req, res, _next) => {
    if (err?.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Invalid JSON payload" });
    }
    console.error("Unhandled error:", err);
    return res.status(500).json({ error: "Internal server error" });
  });

  return app;
}

export function createFullServer() {
  const app = createApp();
  const httpServer = http.createServer(app);
  const wsHub = attachWebSocketHub(httpServer);
  return { app, httpServer, wsHub };
}
