import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { preflightArguments, runPreflight, preflightMain } from '../scripts/preflight.js';
import { SALES_PLANS } from '../lib/plans.js';
import { isolatedServerEnvironment } from '../scripts/public-e2e.js';

const origin = 'https://preview.example.test';
function fixture(mode = 'sandbox') {
  const health = { ok: true, service: 'BEST AI HELPER', readyForTraffic: false,
    billingConfig: { modeValid: true, configurationPresent: true, checkoutEnabled: false, missingVariables: [], providerTransactionsVerified: false },
    configStatus: { accountConfigured: true, aiConfigured: true, emailConfigured: true } };
  const status = { mode, accountReady: true, aiReady: true, emailReady: true, recoveryReady: false,
    plans: Object.entries(SALES_PLANS).map(([key,p]) => ({ key, monthly: p.monthly, setup: p.setup, ...(p.firstMonth === undefined ? {} : { firstMonth: p.firstMonth }) })) };
  const calls = [];
  const request = async (url, opts) => {
    calls.push({ url, opts });
    const path = new URL(url).pathname;
    return Response.json(path === '/api/health' ? health : path === '/api/status' ? status : { error: 'Please sign in.' },
      { status: ['/api/account', '/api/owner/leads'].includes(path) ? 401 : 200 });
  };
  return { health, status, calls, request };
}

test('preflight accepts only exact origins and an explicit valid expected mode', () => {
  assert.deepEqual(preflightArguments([origin, 'sandbox']), { origin, mode: 'sandbox' });
  assert.equal(preflightArguments(['http://127.0.0.1:1234', 'sandbox']).origin, 'http://127.0.0.1:1234');
  for (const args of [[], [origin], [origin,'production'], [origin,'live','extra'],
    ['http://remote.example.test','sandbox'], [origin+'/dashboard.html','sandbox'],
    [origin+'?key=private-placeholder','sandbox'], [origin+'#fragment','sandbox'],
    ['https://user:private-placeholder@example.test','sandbox']]) assert.throws(() => preflightArguments(args));
});

for (const mode of ['sandbox', 'live']) test(`healthy ${mode} configuration is not represented as sales readiness`, async () => {
  const f = fixture(mode);
  const report = await runPreflight(origin, mode, f.request);
  assert.equal(report.result, 'passed');
  assert.equal(report.providerTransactionsVerified, false);
  assert.equal(report.salesReady, false);
  assert.equal(report.checkoutEnabled, false);
  assert.equal(report.recoveryConfigured, false);
  assert.equal(f.calls.length, 4);
  for (const {url,opts} of f.calls) {
    assert.equal(new URL(url).origin, origin);
    assert.equal(opts.method, 'GET'); assert.equal(opts.redirect, 'manual');
    assert.equal(opts.credentials, 'omit'); assert.deepEqual(opts.headers, { Accept: 'application/json' });
    assert.equal(opts.body, undefined);
  }
});

test('expected mode mismatch, invalid payment mode and configuration gaps fail closed', async () => {
  const f = fixture();
  assert.equal((await runPreflight(origin, 'live', f.request)).result, 'failed');
  f.health.billingConfig.modeValid = false;
  assert.equal((await runPreflight(origin, 'sandbox', f.request)).result, 'failed');
  f.health.billingConfig.modeValid = true; f.health.configStatus.emailConfigured = false;
  f.health.billingConfig.missingVariables.push('PAYPAL_CLIENT_SECRET');
  const report = await runPreflight(origin, 'sandbox', f.request);
  assert.equal(report.result, 'failed');
  assert.equal(report.checks.find(c=>c.name==='email configuration present').passed, false);
  assert.equal(report.checks.find(c=>c.name==='payment configuration present').passed, false);
});

test('incorrect price and duplicate plan keys fail preflight', async () => {
  const f = fixture();
  f.status.plans[0].monthly = 1;
  assert.equal((await runPreflight(origin,'sandbox',f.request)).result, 'failed');
  f.status.plans = Array(4).fill(f.status.plans[1]);
  assert.equal((await runPreflight(origin,'sandbox',f.request)).result, 'failed');
});

test('signed-out private data access returning 200 is a failing boundary check; raw data never printed', async () => {
  const f = fixture(), privateValue = 'private-customer-placeholder';
  const report = await runPreflight(origin, 'sandbox', async (url,opts) => url.endsWith('/api/account')
    ? Response.json({ email: privateValue }) : f.request(url,opts));
  assert.equal(report.result, 'failed'); assert.ok(!JSON.stringify(report).includes(privateValue));
});

for (const kind of ['redirect','html','null','oversize','network']) test(`preflight fails safely for ${kind} without echoing untrusted values`, async () => {
  const marker = 'private-response-placeholder';
  const request = async () => {
    if (kind === 'redirect') return new Response(null,{status:302,headers:{location:'https://external.example.test/?secret='+marker}});
    if (kind === 'html') return new Response(marker,{headers:{'content-type':'text/html'}});
    if (kind === 'null') return Response.json(null);
    if (kind === 'oversize') return Response.json({ data: marker.repeat(10000) });
    throw new Error(marker);
  };
  const report = await runPreflight(origin, 'sandbox', request);
  assert.equal(report.result, 'failed'); assert.ok(!JSON.stringify(report).includes(marker));
});

test('CLI produces exit status 0 only for passing checks; invalid targets never reach fetch or output secrets', async () => {
  const f = fixture(); const output=[];
  assert.equal(await preflightMain([origin,'sandbox'],s=>output.push(s),f.request),0);
  assert.equal(await preflightMain([origin,'live'],s=>output.push(s),f.request),1);
  let called = false;
  assert.equal(await preflightMain(['https://user:private-placeholder@example.test','sandbox'],s=>output.push(s),async()=>{called=true;}),1);
  assert.equal(called,false); assert.ok(!output.join('').includes('private-placeholder'));
});

test('real isolated local handler is reachable but unconfigured services cannot pass preflight', async () => {
  const child = fork(new URL('../scripts/e2e-server.js', import.meta.url), [], {
    env: isolatedServerEnvironment(), execArgv: [], stdio: ['ignore','ignore','ignore','ipc']
  });
  try {
    const [message] = await once(child, 'message', { signal: AbortSignal.timeout(10000) });
    const report = await runPreflight('http://127.0.0.1:'+message.port,'sandbox');
    assert.equal(report.result,'failed');
    for (const name of ['health endpoint','status endpoint','account requires sign-in','owner inquiries require sign-in'])
      assert.equal(report.checks.find(c=>c.name===name).passed,true);
    assert.equal(report.checks.find(c=>c.name==='payment configuration present').passed,false);
    assert.equal(report.salesReady,false);
  } finally {
    if (child.exitCode===null) { const exited=once(child,'exit'); child.kill(); await exited; }
  }
});
