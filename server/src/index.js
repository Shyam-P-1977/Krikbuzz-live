import "dotenv/config";
import { connectDB } from "./config/db.js";
import { createFullServer } from "./app.js";
import { realtimeBus } from "./services/pubsub.js";
import { matchSimulator } from "./services/simulator.js";

const PORT = Number(process.env.PORT) || 5000;

async function startServer() {
  try {
    await connectDB();
    await realtimeBus.init();
    await matchSimulator.ensureDemoMatch();

    const { httpServer, wsHub } = createFullServer();

    if (process.env.ENABLE_SIMULATOR !== "false") {
      // Trigger an initial ball quickly if fresh DB, then run every BALL_INTERVAL_MS
      await matchSimulator.stepDelivery("demo");
      matchSimulator.startLoop();
    }

    httpServer.listen(PORT, () => {
      console.log(`Server listening on http://localhost:${PORT}`);
    });

    const shutdown = async () => {
      matchSimulator.stopLoop();
      await wsHub.close();
      await realtimeBus.close();
      httpServer.close(() => process.exit(0));
    };

    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  } catch (err) {
    console.error("Failed to start server:", err.message);
    process.exit(1);
  }
}

startServer();
