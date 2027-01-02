import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRateLimiter, shouldBroadcastState } from '../src/game/rateLimit';

test('allows calls up to the limit, then reports the wait', () => {
  let now = 1000;
  const limiter = createRateLimiter(2, 10_000, () => now);
  assert.equal(limiter.tryAcquire(), true);
  now += 4000;
  assert.equal(limiter.tryAcquire(), true);
  assert.equal(limiter.tryAcquire(), false);
  assert.equal(limiter.retryAfterMs(), 6000);
});

test('allows calls again as old ones leave the window', () => {
  let now = 0;
  const limiter = createRateLimiter(1, 10_000, () => now);
  limiter.tryAcquire();
  now = 9_999;
  assert.equal(limiter.tryAcquire(), false);
  now = 10_000;
  assert.equal(limiter.tryAcquire(), true);
});

test('a moving player broadcasts at most every 120ms', () => {
  assert.equal(shouldBroadcastState({ key: 'a', at: 0 }, 'b', 119), false);
  assert.equal(shouldBroadcastState({ key: 'a', at: 0 }, 'b', 120), true);
});

test('a still player broadcasts only once a second', () => {
  assert.equal(shouldBroadcastState({ key: 'a', at: 0 }, 'a', 999), false);
  assert.equal(shouldBroadcastState({ key: 'a', at: 0 }, 'a', 1000), true);
  assert.equal(shouldBroadcastState(null, 'a', 0), true);
});
