import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowedRequest, guardContext, previewOrigin, smoke, verifyPreview } from '../scripts/preview-e2e.js';

const origin = 'https://best-ai-assistant-fixture-toppphlyte.vercel.app';
const deployment = { contextName: 'toppphlyte', name: 'best-ai-assistant', target: 'preview', readyState: 'READY', url: origin.slice(8) };

test('preview target requires an HTTPS origin without secrets, path, port or query', () => {
  assert.equal(previewOrigin(origin + '/'), origin);
  for (const invalid of [origin + '/dashboard.html', origin + '?token=not-a-real-token', origin + '#fragment', 'http://example.vercel.app', 'https://user:password@example.vercel.app', 'https://example.com', 'https://example.vercel.app:444']) {
    assert.throws(() => previewOrigin(invalid));
  }
});

test('live deployment inspection rejects production, other teams/projects, unready previews and aliases', () => {
  verifyPreview(origin, deployment);
  for (const override of [{ target: 'production' }, { target: null }, { contextName: 'another-team' }, { name: 'another-project' }, { readyState: 'BUILDING' }, { url: 'another.vercel.app' }]) {
    assert.throws(() => verifyPreview(origin, { ...deployment, ...override }));
  }
});

test('fixture allows normal login only during interactive setup, blocks application writes', () => {
  assert.equal(allowedRequest(origin, origin + '/api/login', 'POST', true), true);
  assert.equal(allowedRequest(origin, origin + '/api/login', 'POST', false), false);
  for (const path of ['signup', 'business', 'checkout', 'paypal/create-subscription', 'payment-setup', 'billing-refresh', 'billing-cancel', 'test-email', 'delete-lead', 'retry-email', 'widget/chat']) {
    assert.equal(allowedRequest(origin, `${origin}/api/${path}`, 'POST', true), false, path);
  }
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) assert.equal(allowedRequest(origin, origin + '/api/account', method, true), false);
  for (const method of ['GET', 'HEAD', 'OPTIONS']) assert.equal(allowedRequest(origin, origin + '/api/account', method, false), true);
  assert.equal(allowedRequest(origin, origin + '/.well-known/vercel/example', 'POST', false), true);
  assert.equal(allowedRequest(origin, 'https://vercel.com/login', 'POST', true), true);
});

test('context routing enforces policy instead of sending blocked requests', async () => {
  let handler, continued = 0, denied = 0;
  await guardContext({ route: async (pattern, callback) => { assert.equal(pattern, '**/*'); handler = callback; } }, origin);
  for (const [path, method] of [['account', 'GET'], ['checkout', 'POST']]) {
    await handler({ request: () => ({ url: () => `${origin}/api/${path}`, method: () => method }), continue: () => { continued++; }, fulfill: response => { assert.equal(response.status, 403); denied++; } });
  }
  assert.equal(continued, 1); assert.equal(denied, 1);
});

function fixture({ accountStatus = 200, email = 'fixture@example.test', mode = 'sandbox', accountReady = true, authPanelVisible = false } = {}) {
  const requests = [], visited = [];
  let closed = false;
  const context = {
    newPage: async () => ({
      goto: async url => visited.push(url),
      locator: selector => ({ waitFor: async () => {}, isVisible: async () => selector === '#auth-panel' && authPanelVisible }),
      close: async () => { closed = true; }
    }),
    request: { get: async (url, options) => {
      assert.equal(options.maxRedirects, 0);
      requests.push(url);
      return { status: () => url.endsWith('/api/account') ? accountStatus : 200, json: async () => url.endsWith('/api/account') ? { email, business: null } : { mode, accountReady, checkoutReady: false, aiReady: true, emailReady: true } };
    } }
  };
  return { context, requests, visited, closed: () => closed };
}

test('authenticated fixture checks real-session endpoints without writes or private logs', async t => {
  const messages = []; t.mock.method(console, 'log', value => messages.push(value));
  const f = fixture();
  await smoke(f.context, origin, 'fixture@example.test');
  assert.deepEqual(f.visited, [origin + '/dashboard.html']);
  assert.deepEqual(f.requests, [origin + '/api/account', origin + '/api/status']);
  assert.equal(f.closed(), true);
  assert.ok(messages[0].includes('checkout=false'));
  assert.equal(messages.join('').includes('fixture@example.test'), false);
});

test('fixture fails closed on expired sessions, wrong identity, live mode, setup failure or visible sign-in', async () => {
  for (const options of [{ accountStatus: 401 }, { email: 'another@example.test' }, { mode: 'live' }, { accountReady: false }, { authPanelVisible: true }]) {
    const f = fixture(options);
    await assert.rejects(smoke(f.context, origin, 'fixture@example.test'));
    assert.equal(f.closed(), true);
  }
});
