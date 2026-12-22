import { EventEmitter } from "node:events";
import crypto from "node:crypto";
import Redis from "ioredis";

const CHANNEL = "krikbuzz:realtime";

class RealtimeBus extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(0);
    this.instanceId = crypto.randomUUID();
    this.pub = null;
    this.sub = null;
    this.redisEnabled = false;
  }

  async init() {
    const redisUrl = process.env.REDIS_URL;
    if (!redisUrl) {
      return { mode: "local" };
    }

    try {
      this.pub = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 2 });
      this.sub = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 2 });
      await this.pub.connect();
      await this.sub.connect();
      await this.sub.subscribe(CHANNEL);

      this.sub.on("message", (_channel, raw) => {
        try {
          const envelope = JSON.parse(raw);
          // Avoid double-emitting events published by this same instance
          if (envelope.origin === this.instanceId) {
            return;
          }
          this.emit("event", envelope.payload);
        } catch (err) {
          console.error("Redis pubsub parse error:", err.message);
        }
      });

      this.redisEnabled = true;
      console.log("Redis pub/sub connected for multi-instance broadcast");
      return { mode: "redis" };
    } catch (err) {
      console.warn("Redis unavailable, falling back to local pub/sub:", err.message);
      await this.close();
      return { mode: "local" };
    }
  }

  async publish(payload) {
    // Always deliver locally immediately for minimum latency
    this.emit("event", payload);

    if (this.redisEnabled && this.pub) {
      try {
        await this.pub.publish(
          CHANNEL,
          JSON.stringify({
            origin: this.instanceId,
            payload,
          })
        );
      } catch (err) {
        console.error("Redis publish failed:", err.message);
      }
    }
  }

  async close() {
    this.redisEnabled = false;
    if (this.sub) {
      await this.sub.quit().catch(() => {});
      this.sub = null;
    }
    if (this.pub) {
      await this.pub.quit().catch(() => {});
      this.pub = null;
    }
  }
}

export const realtimeBus = new RealtimeBus();
