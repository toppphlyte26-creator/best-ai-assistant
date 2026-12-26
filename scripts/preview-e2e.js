import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

export function previewOrigin(value) {
  const url = new URL(value);
  assert.ok(url.protocol === 'https:' && url.hostname.endsWith('.vercel.app')
    && !url.username && !url.password && !url.port && url.pathname === '/'
    && !url.search && !url.hash,
  'Use an exact HTTPS Vercel deployment origin without credentials, paths or query parameters.');
  return url.origin;
}

export function verifyPreview(origin, deployment) {
  assert.equal(deployment.contextName, 'toppphlyte', 'Wrong Vercel team.');
  assert.equal(deployment.name, 'best-ai-assistant', 'Wrong Vercel project.');
  assert.equal(deployment.target, 'preview', 'Only Preview deployments may be tested.');
  assert.equal(deployment.readyState, 'READY', 'Preview is not READY.');
  assert.equal(origin, `https://${deployment.url}`, 'Use the immutable URL returned by vercel inspect, not an alias.');
}

export function allowedRequest(origin, url, method, signingIn) {
  const target = new URL(url);
  if (target.origin !== origin || ['GET', 'HEAD', 'OPTIONS'].includes(method)) return true;
  // Let the operator authenticate to Vercel protection in the local browser.
  if (target.pathname.startsWith('/.well-known/vercel/')) return true;
  return signingIn && target.pathname === '/api/login' && method === 'POST';
}

export async function guardContext(context, origin, signingIn = () => false) {
  await context.route('**/*', route => {
    const request = route.request();
    return allowedRequest(origin, request.url(), request.method(), signingIn())
      ? route.continue()
      : route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'Read-only E2E fixture: this action is not permitted.' }) });
  });
}

async function accountCheck(context, origin, expectedEmail) {
  const response = await context.request.get(`${origin}/api/account`, { maxRedirects: 0 });
  assert.equal(response.status(), 200, 'Authenticated account check failed; sign in again.');
  const account = await response.json();
  assert.ok(typeof account.email === 'string' && account.email.length > 0, 'Account identity missing.');
  if (expectedEmail !== undefined) assert.equal(account.email, expectedEmail, 'Fixture account changed.');
  return account.email;
}

export async function smoke(context, origin, expectedEmail) {
  // Use a new page without billing query parameters: opening billing=return can trigger writes.
  const page = await context.newPage();
  try {
    await page.goto(`${origin}/dashboard.html`, { waitUntil: 'domcontentloaded' });
    await page.locator('#workspace').waitFor({ state: 'visible', timeout: 30000 });
    assert.equal(await page.locator('#auth-panel').isVisible(), false, 'Sign-in panel still visible.');
    await accountCheck(context, origin, expectedEmail);
    const status = await context.request.get(`${origin}/api/status`, { maxRedirects: 0 });
    assert.equal(status.status(), 200, 'Readiness endpoint failed.');
    const readiness = await status.json();
    assert.equal(readiness.mode, 'sandbox', 'Preview must stay in sandbox mode.');
    assert.equal(readiness.accountReady, true, 'Account configuration missing.');
    // Report booleans only; never print account, lead data, cookies or response bodies.
    console.log(`PASS authenticated workspace; configuration flags: checkout=${readiness.checkoutReady === true}, AI=${readiness.aiReady === true}, email=${readiness.emailReady === true}`);
  } finally {
    await page.close();
  }
}

export async function run(origin) {
  // Inspect live deployment metadata before opening any application page.
  let deployment;
  try {
    deployment = JSON.parse(execFileSync('vercel', ['inspect', origin, '--scope', 'toppphlyte', '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  } catch {
    throw new Error('Could not inspect Preview. Install/authenticate Vercel CLI for toppphlyte and retry.');
  }
  verifyPreview(origin, deployment);
  const browser = await chromium.launch({ headless: false });
  try {
    // Fresh, memory-only contexts: no saved browser profile or storage-state file.
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
    let signingIn = true;
    await guardContext(context, origin, () => signingIn);
    const page = await context.newPage();
    console.log('Sign in to Vercel protection if prompted, then use an existing confirmed TEST account in this browser.');
    console.log('Do not use a customer account. Signup, profile, billing and email writes are blocked. You have five minutes.');
    await page.goto(`${origin}/dashboard.html`, { waitUntil: 'domcontentloaded' });
    await page.locator('#workspace').waitFor({ state: 'visible', timeout: 300000 });
    signingIn = false;
    const email = await accountCheck(context, origin);
    console.log('PASS real authenticated session established (identity not printed).');
    await smoke(context, origin, email);
    // Share the same short-lived session in memory only, including deployment protection cookies.
    const mobile = await browser.newContext({ storageState: await context.storageState(), viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await guardContext(mobile, origin);
    await smoke(mobile, origin, email);
    console.log('PASS desktop and mobile authenticated smoke checks. Payments, AI, leads and email delivery are NOT verified by this fixture.');
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    assert.equal(process.argv.length, 3, 'Usage: npm run e2e:preview -- https://EXACT-PREVIEW.vercel.app');
    await run(previewOrigin(process.argv[2]));
  } catch {
    // Avoid emitting URLs, provider responses, session material or private page details in CI logs.
    console.error('Preview E2E did not complete. Check the exact READY Preview URL, Vercel access, Chromium installation and confirmed test-account login. No payment success is claimed.');
    process.exitCode = 1;
  }
}
