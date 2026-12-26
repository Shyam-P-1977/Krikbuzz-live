import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import cricket from "./api/cricket.js";

function localFeed(server) {
  server.middlewares.use("/api/cricket", cricket);
}

export default defineConfig({
  plugins: [
    react(),
    {
      name: "cricket-feed",
      configureServer: localFeed,
      configurePreviewServer: localFeed,
    },
  ],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:5000",
        changeOrigin: true,
      },
      "/ws": {
        target: "ws://localhost:5000",
        ws: true,
      },
    },
  },
});
