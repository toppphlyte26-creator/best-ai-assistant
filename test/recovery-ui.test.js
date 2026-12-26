import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, existsSync } from 'node:fs';
import { parseHTML } from 'linkedom';
const html = readFileSync(new URL('../public/recovery.html', import.meta.url), 'utf8');
const script = readFileSync(new URL('../public/recovery.js', import.meta.url), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));
async function page({ enabled = true, action } = {}) {
  const { document } = parseHTML(html), calls = [], handlers = new Map();
  for (const node of document.querySelectorAll('form')) node.addEventListener = (type, fn) => handlers.set(node.id, fn);
  vm.runInNewContext(script, { document, fetch: async (url, options) => {
    calls.push({ url, options });
    if (url === '/api/status') return { ok: true, json: async () => ({ recoveryReady: enabled }) };
    return action ? action(url, options) : { ok: true, json: async () => ({ message: 'If an account exists, check your email.' }) };
  }});
  await settle();
  return { $: id => document.getElementById(id), calls, submit: id => handlers.get(id)({ preventDefault() {} }) };
}
test('unconfigured recovery is honest, disabled, and never sends a recovery email', async () => {
  const p = await page({ enabled: false });
  assert.equal(p.$('request-code').disabled, true);
  assert.equal(p.$('reset-password').disabled, true);
  assert.match(p.$('recovery-status').textContent, /not configured yet/);
  await p.submit('request-recovery');
  assert.equal(p.calls.length, 1);
});
test('requesting a recovery code sends only email and retains it for verification', async () => {
  const p = await page(); p.$('recovery-email').value = 'tester@example.test';
  await p.submit('request-recovery');
  assert.equal(p.calls[1].url, '/api/recovery-request');
  assert.deepEqual(JSON.parse(p.calls[1].options.body), { email: 'tester@example.test' });
  assert.equal(p.$('reset-email').value, 'tester@example.test');
  assert.match(p.$('recovery-status').textContent, /If an account exists/);
});
test('mismatched new passwords never consume a recovery code', async () => {
  const p = await page(); p.$('new-password').value = 'password-placeholder'; p.$('confirm-password').value = 'different-placeholder';
  await p.submit('complete-recovery');
  assert.equal(p.calls.length, 1);
  assert.match(p.$('recovery-status').textContent, /must match/);
});
test('recovery serializes requests and clears sensitive fields on success', async () => {
  let resolve;
  const p = await page({ action: () => new Promise(r => { resolve = r; }) });
  p.$('reset-email').value = 'tester@example.test'; p.$('recovery-code').value = '123456';
  p.$('new-password').value = p.$('confirm-password').value = 'password-placeholder';
  const pending = p.submit('complete-recovery'); await settle();
  await p.submit('request-recovery');
  assert.equal(p.calls.length, 2);
  assert.equal(p.$('request-code').disabled, true); assert.equal(p.$('reset-password').disabled, true);
  resolve({ ok: true, json: async () => ({ message: 'Password updated. Sign in again.' }) }); await pending;
  for (const id of ['new-password', 'confirm-password', 'recovery-code']) assert.equal(p.$(id).value, '');
  assert.equal(p.$('reset-password').disabled, false);
  assert.match(p.$('recovery-status').textContent, /Sign in again/);
});
for (const [name, action] of [
  ['network', () => { throw new Error('private-network-error'); }],
  ['HTML', () => ({ ok: false, json: async () => { throw new Error('private-html'); } })],
  ['null JSON', () => ({ ok: false, json: async () => null })],
  ['provider rejection', () => ({ ok: false, json: async () => ({ error: 'Invalid code. Request another.' }) })]
]) test(`recovery ${name} failures clear passwords/codes and never auto-retry`, async () => {
  const p = await page({ action });
  p.$('new-password').value = p.$('confirm-password').value = 'password-placeholder'; p.$('recovery-code').value = '123456';
  await p.submit('complete-recovery');
  assert.equal(p.calls.length, 2);
  for (const id of ['new-password', 'confirm-password', 'recovery-code']) assert.equal(p.$(id).value, '');
  assert.doesNotMatch(p.$('recovery-status').textContent, /private-|Password updated/);
});
test('new public pages have working local links, script, and icons', () => {
  for (const page of ['support.html', 'recovery.html']) {
    const { document } = parseHTML(readFileSync(new URL('../public/' + page, import.meta.url), 'utf8'));
    for (const element of document.querySelectorAll('[href],script[src]')) {
      const path = element.getAttribute('href') || element.getAttribute('src');
      if (path.startsWith('/') && path !== '/') assert.ok(existsSync(new URL('../public' + path.split('#')[0], import.meta.url)), path);
    }
  }
  for (const page of ['dashboard.html', 'index.html']) assert.match(readFileSync(new URL('../public/' + page, import.meta.url), 'utf8'), /href="\/support.html"/);
});
