import test from 'node:test';
import assert from 'node:assert/strict';
import { clearSessionCookies, getSessionCookies, parseCookies, setSessionCookies } from './cookies.js';

test('parses encoded cookies without losing equals signs', () => {
  assert.deepEqual(parseCookies('a=one%3Dtwo; leadmap_access=token'), { a: 'one=two', leadmap_access: 'token' });
});

test('writes HttpOnly session cookies and clears legacy access', () => {
  const headers = {};
  const res = { setHeader: (key, value) => { headers[key] = value; } };
  setSessionCookies(res, { access_token: 'access', refresh_token: 'refresh', expires_in: 120 });
  assert.equal(headers['Set-Cookie'].length, 2);
  assert.match(headers['Set-Cookie'][0], /HttpOnly/);
  assert.deepEqual(getSessionCookies({ headers: { cookie: 'leadmap_access=access; leadmap_refresh=refresh' } }), { accessToken: 'access', refreshToken: 'refresh', sessionToken: '' });
  clearSessionCookies(res);
  assert.equal(headers['Set-Cookie'].length, 4);
  assert.ok(headers['Set-Cookie'].every((value) => value.includes('Max-Age=0')));
});
