import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Keep MongoDB local to this container. Its working directory is disposable.
const dbPath = mkdtempSync(join(tmpdir(), "krikbuzz-"));
const db = spawn("mongod", [
  "--bind_ip", "127.0.0.1", "--port", "27017", "--dbpath", dbPath,
  "--wiredTigerCacheSizeGB", "0.25", "--quiet", "--nounixsocket",
  "--setParameter", "diagnosticDataCollectionEnabled=false",
], { stdio: "inherit", env: { PATH: process.env.PATH, HOME: dbPath } });
db.on("exit", (code, signal) => {
  console.error("Local database exited", code, signal);
  process.exit(1);
});
process.env.MONGO_URI = "mongodb://127.0.0.1:27017/krikbuzz_live?maxPoolSize=8";
process.env.KRIKBUZZ_SNAPSHOTS = "true";
await import("./index.js");
