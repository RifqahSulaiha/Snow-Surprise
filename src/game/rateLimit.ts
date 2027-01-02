export interface RateLimiter {
  tryAcquire: () => boolean;
  retryAfterMs: () => number;
}

// Sliding window: at most `max` calls in any `windowMs` period.
export function createRateLimiter(
  max: number,
  windowMs: number,
  now: () => number = Date.now
): RateLimiter {
  let calls: number[] = [];
  const prune = () => {
    const t = now();
    calls = calls.filter((at) => t - at < windowMs);
    return t;
  };
  return {
    tryAcquire: () => {
      const t = prune();
      if (calls.length >= max) return false;
      calls.push(t);
      return true;
    },
    retryAfterMs: () => {
      const t = prune();
      return calls.length < max ? 0 : calls[0] + windowMs - t;
    },
  };
}

const MOVING_BROADCAST_MS = 120;
// Still players keep sending occasionally so late joiners can see them.
const IDLE_BROADCAST_MS = 1000;

export function shouldBroadcastState(
  last: { key: string; at: number } | null,
  key: string,
  now: number
): boolean {
  if (!last) return true;
  return now - last.at >= (key === last.key ? IDLE_BROADCAST_MS : MOVING_BROADCAST_MS);
}
