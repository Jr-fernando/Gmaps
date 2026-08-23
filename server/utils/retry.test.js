import test from 'node:test';
import assert from 'node:assert/strict';
import { isTransientNetworkError, withTransientRetry } from './retry.js';

test('recognizes temporary network failures', () => {
  assert.equal(isTransientNetworkError(new TypeError('fetch failed')), true);
  assert.equal(isTransientNetworkError({ response: { status: 503 } }), true);
  assert.equal(isTransientNetworkError({ response: { status: 400 } }), false);
});

test('retries a temporary failure and returns the successful result', async () => {
  let calls = 0;
  const result = await withTransientRetry(async () => {
    calls += 1;
    if (calls < 2) throw new TypeError('fetch failed');
    return 'ok';
  }, { attempts: 2, baseDelayMs: 1, label: 'test' });

  assert.equal(result, 'ok');
  assert.equal(calls, 2);
});

test('does not retry permanent provider errors', async () => {
  let calls = 0;
  await assert.rejects(() => withTransientRetry(async () => {
    calls += 1;
    const error = new Error('invalid request');
    error.response = { status: 400 };
    throw error;
  }, { attempts: 3, baseDelayMs: 1 }), /invalid request/);
  assert.equal(calls, 1);
});
