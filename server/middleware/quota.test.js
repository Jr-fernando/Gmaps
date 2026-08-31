import test from 'node:test';
import assert from 'node:assert/strict';
import { clampSearchLimit, getPlanLimits } from './quota.js';

test('enforces public plan result limits', () => {
  assert.equal(clampSearchLimit(100, 'free'), 20);
  assert.equal(clampSearchLimit(100, 'pro'), 100);
  assert.equal(clampSearchLimit(-5, 'free'), 1);
  assert.equal(clampSearchLimit(undefined, 'unknown'), 20);
  assert.equal(getPlanLimits('free').search, 5);
});
