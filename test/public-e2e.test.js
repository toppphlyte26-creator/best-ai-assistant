import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { fork } from 'node:child_process';
import { publicRequestAllowed, isolatedServerEnvironment, parseArguments, publicSmoke } from '../scripts/public-e2e.js';
import { localRequestAllowed } from '../scripts/e2e-server.js';
const origin = 'https://test-preview.vercel.app';
test('public browser requests stay on the exact target and never perform writes', () => {
  for (const method of ['GET', 'HEAD', 'OPTIONS']) assert.equal(publicRequestAllowed(origin, origin + '/api/status', method), true);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) assert.equal(publicRequestAllowed(origin, origin + '/api/login', method), false);
  assert.equal(publicRequestAllowed(origin, 'https://external.example.test/', 'GET'), false);
  assert.equal(publicRequestAllowed(origin, origin + '.other.example.test/', 'GET'), false);
});
test('server child never receives provider credentials or inherited Node hooks', () => {
  assert.deepEqual(isolatedServerEnvironment({ PATH: '/bin', HOME: '/tmp', APP_URL: 'private', SUPABASE_SECRET_KEY: 'placeholder', VERCEL_TOKEN: 'placeholder', PAYPAL_CLIENT_SECRET: 'placeholder', NODE_OPTIONS: '--require=unexpected', CHECKOUT_ENABLED: 'true' }), { PATH: '/bin', HOME: '/tmp' });
});
test('local server independently denies writes and non-allowlisted API reads', () => {
  for (const route of ['/api/status', '/api/health', '/api/account', '/api/owner/leads', '/', '/style.css']) assert.equal(localRequestAllowed(route, 'GET'), true);
  for (const route of ['/api/widget', '/api/billing-refresh', '/api/checkout', '/api?route=checkout']) assert.equal(localRequestAllowed(route, 'GET'), false);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) assert.equal(localRequestAllowed('/api/status', method), false);
});
test('public runner accepts only local defaults or an exact explicit preview origin', () => {
  assert.equal(parseArguments([]), null);
  assert.equal(parseArguments(['--preview', origin]), origin);
  for (const args of [['--preview'], ['https://example.com'], ['--production', origin], ['--preview', origin, 'extra'], ['--preview', origin + '/dashboard.html'], ['--preview', origin + '?secret=placeholder']]) assert.throws(() => parseArguments(args));
});
test('isolated local server starts without config and denies provider-capable requests', async () => {
  const child = fork(new URL('../scripts/e2e-server.js', import.meta.url), [], { env: isolatedServerEnvironment(), execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
  try {
    const [message] = await once(child, 'message', { signal: AbortSignal.timeout(10000) });
    const base = 'http://127.0.0.1:' + message.port;
    const status = await fetch(base + '/api/status');
    const data = await status.json();
    for (const key of ['accountReady', 'checkoutReady', 'emailReady', 'aiReady', 'recoveryReady']) assert.equal(data[key], false, key);
    assert.equal(data.mode, 'sandbox');
    assert.equal((await fetch(base + '/api/account')).status, 401);
    assert.equal((await fetch(base + '/api/checkout', { method: 'POST' })).status, 403);
    assert.equal((await fetch(base + '/api/widget?business=placeholder')).status, 403);
    const landing = await fetch(base + '/');
    assert.equal(landing.status, 200);
    assert.match(landing.headers.get('content-security-policy'), /script-src 'self'/);
    assert.match(await landing.text(), /Scripted demo/);
    assert.equal((await fetch(base + '/missing-file')).status, 404);
  } finally {
    if (child.exitCode === null) { const exited = once(child, 'exit'); child.kill(); await exited; }
  }
});

test('browser smoke rejects a protected or failed page instead of counting a login screen as success', async () => {
  const page = { goto: async () => ({ status: () => 403 }) };
  await assert.rejects(publicSmoke(page, origin), /Public page did not return HTTP 200/);
});
test('test server refuses inherited provider configuration even if the launcher is bypassed', async () => {
  const child = fork(new URL('../scripts/e2e-server.js', import.meta.url), [], { env: { ...isolatedServerEnvironment(), SUPABASE_SECRET_KEY: 'test-placeholder' }, execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
  const [code] = await once(child, 'exit', { signal: AbortSignal.timeout(10000) });
  assert.equal(code, 1);
});
