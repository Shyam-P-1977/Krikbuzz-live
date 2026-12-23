const WINDOW_MS = 10_000;
const MAX_MESSAGES = 5;

class SlidingWindowRateLimiter {
  constructor(windowMs = WINDOW_MS, maxMessages = MAX_MESSAGES) {
    this.windowMs = windowMs;
    this.maxMessages = maxMessages;
    this.buckets = new Map();
  }

  _prune(userKey, now) {
    const cutoff = now - this.windowMs;
    const timestamps = this.buckets.get(userKey) || [];
    const active = timestamps.filter((ts) => ts > cutoff);
    if (active.length === 0) {
      this.buckets.delete(userKey);
    } else {
      this.buckets.set(userKey, active);
    }
    return active;
  }

  canSend(userId, now = Date.now()) {
    const active = this._prune(String(userId), now);
    if (active.length >= this.maxMessages) {
      const oldest = active[0];
      const retryAfterSec = Math.max(
        1,
        Math.ceil((oldest + this.windowMs - now) / 1000)
      );
      return { allowed: false, retryAfterSec };
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  tryConsume(userId, now = Date.now()) {
    const key = String(userId);
    const active = this._prune(key, now);
    if (active.length >= this.maxMessages) {
      const oldest = active[0];
      const retryAfterSec = Math.max(
        1,
        Math.ceil((oldest + this.windowMs - now) / 1000)
      );
      return { allowed: false, retryAfterSec };
    }
    active.push(now);
    this.buckets.set(key, active);
    return { allowed: true, retryAfterSec: 0 };
  }

  reset() {
    this.buckets.clear();
  }
}

export const chatRateLimiter = new SlidingWindowRateLimiter();
export const verifyRateLimiter = new SlidingWindowRateLimiter(10_000, 12);
