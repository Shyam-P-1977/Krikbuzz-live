import "dotenv/config";
import { connectDB } from "./config/db.js";
import { createFullServer } from "./app.js";
import { realtimeBus } from "./services/pubsub.js";
import { matchSimulator } from "./services/simulator.js";

const PORT = Number(process.env.PORT) || 5000;

async function startServer() {
  try {
    await connectDB();
    const backups = process.env.KRIKBUZZ_SNAPSHOTS === "true"
      ? await import("./services/snapshots.js") : null;
    const restored = await backups?.restoreSnapshot();
    await realtimeBus.init();
    await matchSimulator.ensureDemoMatch();

    const { httpServer, wsHub } = createFullServer();

    if (process.env.ENABLE_SIMULATOR !== "false") {
      // Trigger an initial ball quickly if fresh DB, then run every BALL_INTERVAL_MS
      await matchSimulator.stepDelivery("demo");
      matchSimulator.startLoop();
    }

    let backupTimer;
    if (backups) {
      if (!restored) void backups.saveSnapshot();
      backupTimer = setInterval(backups.saveSnapshot, 60 * 60 * 1000);
    }
    httpServer.listen(PORT, "0.0.0.0", () => {
      console.log(`Server listening on http://localhost:${PORT}`);
    });

    const shutdown = async () => {
      clearInterval(backupTimer);
      matchSimulator.stopLoop();
      const closed = new Promise(resolve => httpServer.close(resolve));
      await Promise.all([wsHub.close(), closed]);
      await backups?.saveSnapshot();
      await realtimeBus.close();
      process.exit(0);
    };

    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  } catch (err) {
    console.error("Failed to start server:", err.message);
    process.exit(1);
  }
}

startServer();
