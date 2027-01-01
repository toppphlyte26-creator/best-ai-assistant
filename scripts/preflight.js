// Read-only, signed-out configuration smoke. Never a payment/launch certification.
import { pathToFileURL } from 'node:url';
import { SALES_PLANS } from '../lib/plans.js';

export function preflightArguments(args) {
  if (args.length !== 2 || !['sandbox', 'live'].includes(args[1]))
    throw new Error('Use: npm run preflight -- <exact-origin> <sandbox|live>');
  let url;
  try { url = new URL(args[0]); } catch { throw new Error('Use an exact HTTPS origin without credentials, path, query or fragment.'); }
  const loopback = url.protocol === 'http:' && ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname);
  if ((!loopback && url.protocol !== 'https:') || url.username || url.password
    || url.pathname !== '/' || url.search || url.hash)
    throw new Error('Use an exact HTTPS origin without credentials, path, query or fragment.');
  return { origin: url.origin, mode: args[1] };
}

async function publicRead(origin, path, request) {
  const response = await request(origin + path, {
    method: 'GET', redirect: 'manual', credentials: 'omit',
    headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000)
  });
  // Never follow protection or application redirects, or echo their contents/URLs.
  if (response.status >= 300 && response.status < 400) throw new Error('Unexpected redirect.');
  if (response.status !== 200 && response.status !== 401) throw new Error('Unexpected HTTP status.');
  if (!/^application\/json(?:;|$)/i.test(response.headers.get('content-type') || '')) throw new Error('Expected JSON.');
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Missing response body.');
  const chunks = []; let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 65536) throw new Error('Response too large.');
      chunks.push(value);
    }
  } catch (error) { await reader.cancel().catch(() => {}); throw error; }
  const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Expected JSON object.');
  return { status: response.status, data };
}

export async function runPreflight(origin, mode, request = fetch) {
  // Validate even for programmatic callers before performing any request.
  ({ origin, mode } = preflightArguments([origin, mode]));
  const checks = [];
  const add = (name, pass) => checks.push({ name, passed: pass === true });
  let health, status;
  for (const [path, name] of [['/api/health', 'health endpoint'], ['/api/status', 'status endpoint'],
    ['/api/account', 'account requires sign-in'], ['/api/owner/leads', 'owner inquiries require sign-in']]) {
    try {
      const result = await publicRead(origin, path, request);
      if (path === '/api/health') {
        add(name, result.status === 200 && result.data.ok === true && result.data.service === 'BEST AI HELPER');
        if (result.status === 200) health = result.data;
      } else if (path === '/api/status') {
        add(name, result.status === 200); if (result.status === 200) status = result.data;
      } else add(name, result.status === 401);
    } catch { add(name, false); } // Never include response bodies, headers or exception values.
  }
  add('expected payment mode', status?.mode === mode && health?.billingConfig?.modeValid === true);
  add('account configuration present', health?.configStatus?.accountConfigured === true && status?.accountReady === true);
  add('AI configuration present', health?.configStatus?.aiConfigured === true && status?.aiReady === true);
  add('email configuration present', health?.configStatus?.emailConfigured === true && status?.emailReady === true);
  add('payment configuration present', health?.billingConfig?.configurationPresent === true
    && Array.isArray(health?.billingConfig?.missingVariables) && health.billingConfig.missingVariables.length === 0);
  const plans = status?.plans;
  add('advertised four-plan prices', Array.isArray(plans) && plans.length === Object.keys(SALES_PLANS).length
    && new Set(plans.map(p => p?.key)).size === plans.length
    && Object.entries(SALES_PLANS).every(([key, expected]) => plans.some(p => p?.key === key
      && p.monthly === expected.monthly && p.setup === expected.setup && p.firstMonth === expected.firstMonth)));
  const passed = checks.every(c => c.passed);
  return {
    suite: 'signed-out-read-only-preflight', result: passed ? 'passed' : 'failed', mode, checks,
    checkoutEnabled: typeof health?.billingConfig?.checkoutEnabled === 'boolean' ? health.billingConfig.checkoutEnabled : null,
    recoveryConfigured: typeof status?.recoveryReady === 'boolean' ? status.recoveryReady : null,
    providerTransactionsVerified: false, salesReady: false,
    limitations: 'GET-only configuration and signed-out boundary checks. No provider authentication, database schema/RLS, tenant isolation, payment, signed webhook, audit write, AI reply, inquiry/email delivery, cancellation, refund or recovery acceptance was performed. Checkout need not be enabled for this check to pass.'
  };
}

export async function preflightMain(args, output = console.log, request = fetch) {
  try {
    const { origin, mode } = preflightArguments(args);
    const report = await runPreflight(origin, mode, request);
    output(JSON.stringify(report, null, 2));
    return report.result === 'passed' ? 0 : 1;
  } catch {
    output(JSON.stringify({ result: 'failed', salesReady: false, providerTransactionsVerified: false,
      message: 'Use: npm run preflight -- <exact-origin> <sandbox|live>. Target must be an HTTPS origin (HTTP loopback allowed locally), without credentials, path, query or fragment.' }));
    return 1;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  process.exitCode = await preflightMain(process.argv.slice(2));
