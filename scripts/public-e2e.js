import assert from 'node:assert/strict';
import { fork, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { previewOrigin, verifyPreview } from './preview-e2e.js';

const artifactDirectory = fileURLToPath(new URL('../test-results/public-e2e/', import.meta.url));
export function publicRequestAllowed(origin, url, method) {
  return new URL(url).origin === origin && ['GET', 'HEAD', 'OPTIONS'].includes(method);
}
export function isolatedServerEnvironment(source = process.env) {
  // No database, AI, payment, email, Vercel or inherited Node loader credentials.
  return Object.fromEntries(['PATH', 'HOME', 'TMPDIR', 'TEMP', 'SystemRoot'].filter(key => source[key]).map(key => [key, source[key]]));
}
async function visibleText(page, selector, text) {
  await page.locator(selector).filter({ hasText: text }).waitFor({ state: 'visible' });
}
export async function publicSmoke(page, origin, stage = () => {}) {
  async function open(path) {
    const response = await page.goto(origin + path, { waitUntil: 'networkidle' });
    assert.equal(response.status(), 200, 'Public page did not return HTTP 200.');
    assert.equal(new URL(page.url()).origin, origin, 'Unexpected page redirect.');
  }
  stage('landing and scripted simulator');
  await open('/');
  await visibleText(page, 'h1', 'Never Lose Another');
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.evaluate(() => document.fonts.check('16px Inter')), true, 'Local font unavailable.');
  assert.equal(await page.locator('button[data-plan]').count(), 4);
  await visibleText(page, '#launch-status', 'Preview only');
  await page.locator('#bizName').fill('Fictional E2E Business');
  await page.locator('#bizHours').fill('Mon-Fri 9 AM-5 PM');
  await page.locator('#bizPricing').fill('Contact this fictional business for a quote.');
  await page.getByRole('button', { name: 'Update Demo With My Info' }).click();
  await visibleText(page, '#configStatusMsg', 'No business profile was saved.');
  await visibleText(page, '#chatHeaderBizName', 'Fictional E2E Business');
  await page.locator('[data-scenario="zip-hours"]').click();
  await visibleText(page, '#chatMessages', 'Mon-Fri 9 AM-5 PM');
  await page.locator('[data-scenario="pricing"]').click();
  await visibleText(page, '#chatMessages', 'This is not a real quote.');
  await page.locator('[data-scenario="lead"]').click();
  await visibleText(page, '#leadFeedContent', 'FICTIONAL SAMPLE — NOT SAVED OR DELIVERED');
  assert.equal(await page.locator('#copyLeadBtn').isEnabled(), true);
  await page.locator('[data-scenario="emergency"]').click();
  await visibleText(page, '#chatMessages', 'contact local emergency services from safety');
  await page.locator('#resetChatBtn').click();
  assert.equal(await page.locator('#chatMessages p').count(), 1);
  assert.equal(await page.locator('#copyLeadBtn').isDisabled(), true);
  await page.locator('#chatInput').fill('What are your hours?');
  await page.locator('#sendChatBtn').click();
  await visibleText(page, '#chatMessages', 'Mon-Fri 9 AM-5 PM');
  stage('ROI calculations');
  await page.locator('#missedLeadsSlider').fill('20');
  await page.locator('#avgJobSlider').fill('500');
  await page.locator('#closeRateSlider').fill('50');
  await visibleText(page, '#monthlyRecoveryOutput', '$5,000');
  await visibleText(page, '#annualRecoveryOutput', '$60,000');
  stage('four plans and signed-out account gate');
  for (const plan of ['founding', 'starter', 'growth', 'enterprise']) {
    await open('/');
    await page.locator(`[data-plan="${plan}"]`).click();
    await page.waitForURL(origin + '/dashboard.html?plan=' + plan);
    await page.waitForLoadState('networkidle');
    await page.locator('#auth-panel').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#workspace').isVisible(), false, 'Private workspace visible signed out.');
    assert.equal(await page.locator('#billing-reference').textContent(), '', 'Billing reference must be cleared while signed out.');
    assert.equal(await page.locator('#plan').inputValue(), plan);
    assert.equal(await page.locator('#subscribe').isDisabled(), true);
  }
  await open('/');
  await page.locator('#onboardPlan').selectOption('founding');
  await page.getByRole('button', { name: 'Continue to Secure Setup' }).click();
  await page.waitForURL(origin + '/dashboard.html?plan=founding');
  stage('recovery and support navigation');
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  await page.waitForURL(origin + '/recovery.html');
  // The clean local server is deliberately unconfigured. On a real Preview,
  // accept either configured state, without requesting an email or consuming OTPs.
  await page.locator('#recovery-status').filter({ hasText: /not configured yet|Email-code recovery is enabled/ }).waitFor();
  const recovery = await page.request.get(origin + '/api/status', { maxRedirects: 0 });
  assert.equal(recovery.status(), 200);
  const status = await recovery.json();
  assert.equal(status.mode, 'sandbox', 'Refusing a live-billing target.');
  assert.equal(await page.locator('#request-code').isDisabled(), status.recoveryReady !== true);
  assert.equal(await page.locator('#reset-password').isDisabled(), status.recoveryReady !== true);
  await page.getByRole('link', { name: 'Support & limits', exact: true }).click();
  await page.waitForURL(origin + '/support.html');
  await visibleText(page, 'h1', 'Support & usage limits');
  await visibleText(page, 'main', '500 AI requests');
  await visibleText(page, 'main', 'not a currency-denominated spending cap');
  await page.getByRole('link', { name: 'Privacy', exact: true }).click();
  await page.waitForURL(origin + '/privacy.html');
  await visibleText(page, 'h1', 'Privacy & service limitations');
  stage('private API and browser storage boundaries');
  for (const path of ['/api/account', '/api/owner/leads']) {
    const response = await page.request.get(origin + path, { maxRedirects: 0 });
    assert.equal(response.status(), 401, 'Signed-out private API must require authentication.');
  }
  assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0, 'Unexpected persistent browser data.');
  // Horizontal overflow check on public help at each viewport; no private screenshots.
  await open('/support.html');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'Public page overflows viewport.');
}
async function startLocal() {
  const child = fork(fileURLToPath(new URL('./e2e-server.js', import.meta.url)), [], {
    env: isolatedServerEnvironment(), execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc']
  });
  try {
    const port = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Local server startup timed out.')), 10000);
      child.once('message', message => { clearTimeout(timer); resolve(message.port); });
      child.once('exit', () => { clearTimeout(timer); reject(new Error('Local server exited before startup.')); });
      child.once('error', () => { clearTimeout(timer); reject(new Error('Local server could not start.')); });
    });
    assert.ok(Number.isInteger(port) && port > 0 && port < 65536);
    return { origin: `http://127.0.0.1:${port}`, child };
  } catch (error) { child.kill(); throw error; }
}
export function parseArguments(args) {
  if (!args.length) return null;
  assert.equal(args.length, 2, 'Use no arguments for local testing, or --preview followed by an exact preview origin.');
  assert.equal(args[0], '--preview');
  return previewOrigin(args[1]);
}
export async function runPublic(preview = null) {
  const report = { suite: 'public-browser-smoke', result: 'failed', viewportsPassed: [],
    providerTransactionsVerified: false, salesReady: false, stage: 'target setup' };
  await rm(artifactDirectory, { recursive: true, force: true });
  await mkdir(artifactDirectory, { recursive: true });
  await writeFile(artifactDirectory + 'report.json', JSON.stringify(report, null, 2) + '\n');
  let server, browser;
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    if (browser) void browser.close().catch(() => {});
    server?.kill();
  }, 150000);
  try {
    let origin = preview;
    if (preview) {
      const deployment = JSON.parse(execFileSync('vercel', ['inspect', preview, '--scope', 'toppphlyte', '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
      verifyPreview(preview, deployment);
    } else {
      const local = await startLocal(); server = local.child; origin = local.origin;
    }
    report.stage = 'browser launch';
    browser = await chromium.launch({ headless: true });
    for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
      report.stage = `public checks ${viewport.width}x${viewport.height}`;
      const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
      let blocked = 0, failedAssets = 0, pageErrors = 0;
      await context.route('**/*', route => {
        const request = route.request();
        if (publicRequestAllowed(origin, request.url(), request.method())) return route.continue();
        blocked++; return route.abort('blockedbyclient');
      });
      const page = await context.newPage();
      page.setDefaultTimeout(10000); page.setDefaultNavigationTimeout(20000);
      page.on('pageerror', () => { pageErrors++; });
      page.on('response', response => {
        const path = new URL(response.url()).pathname;
        if (!path.startsWith('/api/') && response.status() >= 400) failedAssets++;
      });
      await publicSmoke(page, origin, stage => { report.stage = `${viewport.width}x${viewport.height}: ${stage}`; });
      assert.equal(blocked, 0, 'Unexpected write or external network request attempted.');
      assert.equal(failedAssets, 0, 'A public page or asset failed to load.');
      assert.equal(pageErrors, 0, 'Browser JavaScript error.');
      await mkdir(artifactDirectory, { recursive: true });
      await page.screenshot({ path: artifactDirectory + `public-${viewport.width}.png` });
      report.viewportsPassed.push(`${viewport.width}x${viewport.height}`);
      await context.close();
      console.log(`PASS public browser flow at ${viewport.width}x${viewport.height}`);
    }
    assert.equal(timedOut, false, 'Public suite exceeded its time budget.');
    report.result = 'passed'; report.stage = 'complete';
    return report;
  } finally {
    clearTimeout(timeout);
    await browser?.close();
    if (server && server.exitCode === null) { const exited = once(server, 'exit'); server.kill(); await exited; }
    await mkdir(artifactDirectory, { recursive: true });
    await writeFile(artifactDirectory + 'report.json', JSON.stringify(report, null, 2) + '\n');
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    let target;
    try { target = parseArguments(process.argv.slice(2)); } catch {
      await rm(artifactDirectory, { recursive: true, force: true });
      await mkdir(artifactDirectory, { recursive: true });
      await writeFile(artifactDirectory + 'report.json', JSON.stringify({ suite: 'public-browser-smoke', result: 'failed', stage: 'argument validation', providerTransactionsVerified: false, salesReady: false }, null, 2) + '\n');
      throw new Error('Invalid public E2E arguments.');
    }
    await runPublic(target);
    console.log('Public smoke passed. Authenticated workspace, real payments, AI, saved inquiries, email delivery and sales approval are NOT verified.');
  } catch {
    // No provider response bodies, cookies, identities, full URLs or secrets in CI logs.
    console.error('Public E2E failed. See the stage in test-results/public-e2e/report.json. Check Chromium installation, assets and target access.');
    process.exitCode = 1;
  }
}
