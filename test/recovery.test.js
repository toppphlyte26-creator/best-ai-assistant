import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../lib/app.js';
const originalFetch = global.fetch, originalEnv = { ...process.env };
let calls, verifyStatus, updateStatus, recoverStatus, limitOK, verifyPayload;
const json = (value, status = 200) => Response.json(value, { status });
const request = (route, input, origin = 'https://app.example.test') => new Request(`https://app.example.test/api/${route}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', origin }, body: JSON.stringify(input)
});
const input = () => ({ email: 'user@example.test', code: '123456', password: 'new-password-placeholder' });
beforeEach(() => {
  Object.assign(process.env, { APP_URL: 'https://app.example.test', SUPABASE_URL: 'https://db.example.test', SUPABASE_PUBLISHABLE_KEY: 'public-placeholder', SUPABASE_SECRET_KEY: 'server-placeholder', PASSWORD_RECOVERY_ENABLED: 'true' });
  calls = []; verifyStatus = updateStatus = recoverStatus = 200; limitOK = true;
  verifyPayload = { access_token: 'recovery-session-placeholder', refresh_token: 'refresh-placeholder', user: { id: 'test-user' } };
  global.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), ...options, data: options.body ? JSON.parse(options.body) : undefined });
    if (String(url).includes('/rpc/consume_limit')) return json(limitOK);
    if (String(url).endsWith('/auth/v1/recover')) return json({}, recoverStatus);
    if (String(url).endsWith('/auth/v1/verify')) return json(verifyPayload, verifyStatus);
    if (String(url).endsWith('/auth/v1/user') && options.method === 'PUT') return json({ id: 'test-user' }, updateStatus);
    throw new Error('Unexpected test request');
  };
});
afterEach(() => { global.fetch = originalFetch; for (const key of Object.keys(process.env)) if (!(key in originalEnv)) delete process.env[key]; Object.assign(process.env, originalEnv); });
test('password recovery is disabled unless explicitly configured', async () => {
  delete process.env.PASSWORD_RECOVERY_ENABLED;
  for (const route of ['recovery-request', 'recovery-complete']) assert.equal((await handle(request(route, input()))).status, 503);
  assert.equal(calls.length, 0);
});
test('recovery writes reject foreign origins before making any provider request', async () => {
  for (const route of ['recovery-request', 'recovery-complete']) assert.equal((await handle(request(route, input(), 'https://other.example.test'))).status, 403);
  assert.equal(calls.length, 0);
});
test('request uses the recovery email API without revealing account existence', async () => {
  const r = await handle(request('recovery-request', { email: ' user@example.test ', redirect_to: 'https://other.example.test' }));
  assert.equal(r.status, 200);
  assert.deepEqual(calls.find(c => c.url.endsWith('/recover')).data, { email: 'user@example.test' });
  assert.match((await r.json()).message, /If an account exists/);
  assert.equal(r.headers.get('set-cookie'), null);
});
test('persistent rate limits prevent email sends and OTP attempts', async () => {
  limitOK = false;
  for (const route of ['recovery-request', 'recovery-complete']) assert.equal((await handle(request(route, input()))).status, 429);
  assert.ok(calls.every(c => c.url.includes('/rpc/consume_limit')));
});
test('only a verified recovery code authorizes a password change and tokens stay server-side', async () => {
  const value = input(); value.password = '  password-with-spaces  ';
  const r = await handle(request('recovery-complete', { ...value, user_id: 'other', type: 'signup', access_token: 'untrusted' }));
  assert.equal(r.status, 200);
  assert.deepEqual(calls.find(c => c.url.endsWith('/verify')).data, { email: value.email, token: value.code, type: 'recovery' });
  const update = calls.find(c => c.url.endsWith('/user'));
  assert.equal(update.method, 'PUT');
  assert.equal(update.headers.Authorization, 'Bearer recovery-session-placeholder');
  assert.equal(update.headers.apikey, 'public-placeholder');
  assert.deepEqual(update.data, { password: value.password });
  const response = await r.text();
  assert.doesNotMatch(response, /recovery-session-placeholder|refresh-placeholder|test-user/);
  assert.match(response, /Sign in again/);
  assert.match(r.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal(r.headers.get('cache-control'), 'no-store');
});
test('invalid or expired codes never update a password or leak provider errors', async () => {
  verifyStatus = 403;
  const r = await handle(request('recovery-complete', input()));
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /invalid or expired/i);
  assert.ok(!calls.some(c => c.url.endsWith('/user')));
});
test('malformed recovery provider responses cannot authorize a password change', async () => {
  for (const value of [null, {}, { access_token: '' }, { access_token: 42 }]) {
    calls = []; verifyPayload = value;
    assert.equal((await handle(request('recovery-complete', input()))).status, 502);
    assert.ok(!calls.some(c => c.url.endsWith('/user')));
  }
});
test('invalid inputs are rejected before consuming a code', async () => {
  for (const value of [{ ...input(), email: 'bad' }, { ...input(), code: 'abcdef' }, { ...input(), code: '1' }, { ...input(), password: 'short' }, { ...input(), password: 'x'.repeat(129) }]) {
    calls = [];
    assert.equal((await handle(request('recovery-complete', value))).status, 400);
    assert.ok(!calls.some(c => c.url.includes('/auth/v1/')));
  }
});
test('provider rate limits and outages are not reported as email or reset success', async () => {
  for (const status of [429, 500]) {
    recoverStatus = status;
    assert.equal((await handle(request('recovery-request', { email: input().email }))).status, status === 429 ? 429 : 503);
  }
  recoverStatus = 200; updateStatus = 500;
  const r = await handle(request('recovery-complete', input()));
  assert.equal(r.status, 503);
  assert.match((await r.json()).error, /unconfirmed/i);
});
test('a rejected new password does not falsely report a completed reset', async () => {
  updateStatus = 422;
  const r = await handle(request('recovery-complete', input()));
  assert.equal(r.status, 400);
  assert.equal(r.headers.get('set-cookie'), null);
  assert.match((await r.json()).error, /new recovery code/i);
});
