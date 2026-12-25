import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
const code = readFileSync(new URL('../public/original.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
function landing({ copyFails = false } = {}) {
  const { document } = parseHTML(html);
  let destination, clipboard;
  const context = { window: { location: { origin: 'https://app.example.test', assign(url) { destination = url; } } }, document, Intl,
    navigator: { clipboard: { async writeText(value) { if (copyFails) throw new Error('Denied'); clipboard = value; } } } };
  vm.runInNewContext(code, context);
  const node = id => document.getElementById(id);
  const trigger = (id, event) => node(id).dispatchEvent(new document.defaultView.Event(event, { cancelable: true }));
  const scenario = key => document.querySelector(`[data-scenario="${key}"]`).click();
  const submit = question => { node('chatInput').value = question; trigger('chatForm', 'submit'); };
  return { document, node, trigger, scenario, submit, destination: () => destination, clipboard: () => clipboard };
}
for (const [id, key] of [['buyFoundingBtn','founding'], ['buyTier1Btn','starter'], ['buyTier2Btn','growth'], ['buyTier3Btn','enterprise']]) {
  test(`${key} button carries plan to authenticated automated setup`, () => {
    const app = landing();
    app.node(id).click();
    assert.equal(app.destination(), `https://app.example.test/dashboard.html?plan=${key}`);
  });
}
test('onboarding uses the real workspace and never grants access from a brief', () => {
  const app = landing();
  // linkedom selects by option.selected rather than implementing the browser select setter.
  for (const option of app.node('onboardPlan').querySelectorAll('option')) option.removeAttribute('selected');
  app.node('onboardPlan').querySelector('[value=starter]').setAttribute('selected', '');
  app.trigger('onboardingForm', 'submit');
  assert.equal(app.destination(), 'https://app.example.test/dashboard.html?plan=starter');
  assert.ok(!html.includes('onboardBillingMode'));
  assert.ok(!html.includes('onboardPassphrase'));
});
test('reference layout uses local assets without relaxing the strict script CSP', () => {
  const app = landing();
  const sections = ['how-it-works','simulator','security','roi','pricing','onboarding'];
  for (const id of sections) assert.ok(app.node(id));
  assert.match(html, /SCRIPTED DEMO/);
  assert.ok(!html.includes('LIVE AI ONLINE'));
  assert.ok(!html.includes('cdn.tailwindcss.com'));
  assert.ok(!html.includes('fonts.googleapis.com'));
  assert.ok(!html.includes('PBKDF2'));
  for (const script of app.document.querySelectorAll('script')) {
    assert.equal(script.getAttribute('src'), '/original.js');
    assert.equal(script.textContent.trim(), '');
  }
  assert.ok(!code.includes('localStorage'));
  assert.ok(!code.includes('fetch('));
});
test('demo configuration and replies use text nodes and do not execute HTML', () => {
  const app = landing();
  app.node('bizName').value = '<img src=x onerror=alert(1)>';
  app.node('bizHours').value = '9–5 weekdays';
  app.node('bizZips').value = '80010, 80011';
  app.node('bizPricing').value = '$89 diagnostic fee';
  app.trigger('businessConfigForm', 'submit');
  assert.equal(app.node('chatHeaderBizName').querySelector('img'), null);
  assert.match(app.node('configStatusMsg').textContent, /No business profile was saved/);
  app.submit('Hours?');
  assert.match(app.node('chatMessages').lastElementChild.textContent, /9–5 weekdays/);
  app.submit('Do you cover 80010?');
  assert.match(app.node('chatMessages').lastElementChild.textContent, /is listed/);
  app.submit('Do you cover 80012?');
  assert.match(app.node('chatMessages').lastElementChild.textContent, /not listed/);
  app.submit('What is the pricing?');
  assert.match(app.node('chatMessages').lastElementChild.textContent, /\$89/);
  app.submit('<img src=x onerror=alert(1)>');
  assert.equal(app.node('chatMessages').querySelector('img'), null);
});
test('scenarios remain explicitly fictional and never claim dispatch or saved leads', () => {
  const app = landing();
  app.scenario('lead');
  assert.match(app.node('chatMessages').lastElementChild.textContent, /No inquiry was saved or sent/);
  assert.match(app.node('leadFeedContent').textContent, /FICTIONAL SAMPLE — NOT SAVED OR DELIVERED/);
  app.scenario('emergency');
  assert.match(app.node('chatMessages').lastElementChild.textContent, /cannot dispatch help/);
  assert.match(app.node('chatMessages').lastElementChild.textContent, /local emergency services/);
  app.submit('My phone is 303-555-0194');
  assert.ok(!app.node('chatMessages').textContent.includes('303-555-0194'));
});
test('reset clears the sample, blank submissions do nothing and transcript stays bounded', () => {
  const app = landing();
  const initial = app.node('chatMessages').children.length;
  app.submit('   ');
  assert.equal(app.node('chatMessages').children.length, initial);
  for (let i = 0; i < 25; i++) app.submit('Hours?');
  assert.equal(app.node('chatMessages').children.length, 40);
  app.scenario('lead');
  app.node('resetChatBtn').click();
  assert.equal(app.node('chatMessages').children.length, 1);
  assert.equal(app.node('copyLeadBtn').disabled, true);
  assert.ok(!app.node('leadFeedContent').textContent.includes('Fictional Customer'));
});
test('ROI sliders use inquiries × job value × capture rate, monthly and annual', () => {
  const app = landing();
  assert.equal(app.node('monthlyRecoveryOutput').textContent, '$3,645');
  assert.equal(app.node('annualRecoveryOutput').textContent, '$43,740');
  app.node('missedLeadsSlider').value = '20';
  app.node('avgJobSlider').value = '500';
  app.node('closeRateSlider').value = '50';
  app.trigger('closeRateSlider', 'input');
  assert.equal(app.node('monthlyRecoveryOutput').textContent, '$5,000');
  assert.equal(app.node('annualRecoveryOutput').textContent, '$60,000');
});
test('copy only copies a fictional sample and handles clipboard denial', async () => {
  const app = landing();
  app.scenario('lead');
  app.node('copyLeadBtn').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(app.clipboard(), /FICTIONAL SAMPLE/);
  assert.match(app.node('leadCopyStatus').textContent, /Nothing sent/);
  const denied = landing({ copyFails: true });
  denied.scenario('lead');
  denied.node('copyLeadBtn').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(denied.node('leadCopyStatus').textContent, /Clipboard unavailable/);
});

test('Founding is first at $149 monthly with zero setup, followed by unchanged standard tiers', () => {
  const app = landing();
  assert.ok(app.node('buyFoundingBtn'));
  const founding = app.node('buyFoundingBtn').parentElement.textContent;
  assert.match(founding, /\$149/);
  assert.match(founding, /\$0 one-time setup \(\$149 initial\)/);
  assert.deepEqual([...app.document.querySelectorAll('[data-plan]')].map(n => n.dataset.plan), ['founding','starter','growth','enterprise']);
  assert.deepEqual([...app.node('onboardPlan').querySelectorAll('option')].map(o => o.value), ['founding','starter','growth','enterprise']);
  for (const [id,price,setup] of [['buyTier1Btn','149','299'],['buyTier2Btn','299','499'],['buyTier3Btn','599','999']]) {
    const card=app.node(id).parentElement.textContent;
    assert.ok(card.includes('$'+price)); assert.ok(card.includes('+ $'+setup+' one-time setup'));
  }
});

test('visual workspace summary follows demo configuration and fictional sample reset', () => {
  const app = landing();
  assert.equal(app.document.body.dataset.design, 'visual-workspace');
  assert.ok(app.node('demoConfiguration').querySelector('#businessConfigForm'));
  assert.ok(app.node('demoChatPanel').querySelector('#chatMessages'));
  assert.ok(app.node('demoInquiryPanel').querySelector('#leadFeedContent'));
  assert.equal(app.node('summaryInquiries').textContent, '0');
  app.node('bizZips').value = '80010, 80011';
  app.node('bizHours').value = 'Weekdays 8–6';
  app.trigger('businessConfigForm', 'submit');
  assert.equal(app.node('summaryZips').textContent, '80010, 80011');
  assert.equal(app.node('summaryHours').textContent, 'Weekdays 8–6');
  app.scenario('lead');
  app.scenario('lead');
  assert.equal(app.node('summaryInquiries').textContent, '1'); // a single fictional preview, not delivered tickets
  app.node('resetChatBtn').click();
  assert.equal(app.node('summaryInquiries').textContent, '0');
});
test('uploaded design does not import direct payment, shared widget key, or fabricated live states', () => {
  const app = landing();
  const ids = [...app.document.querySelectorAll('[id]')].map(node => node.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const forbidden of ['paypal-env', 'paypal-email', 'embed-tag', 'ticket-list']) assert.equal(app.node(forbidden), null);
  for (const claim of ['Subscription confirmed!', 'Callback Logged!', 'HYBRID TRIAGE READY', '24/7 LIVE APP', 'wk_live_toppphlyte', '_xclick-subscriptions']) {
    assert.ok(!html.includes(claim));
    assert.ok(!code.includes(claim));
  }
  assert.equal(app.document.querySelectorAll('a[href*="paypal.com"]').length, 0);
  assert.match(app.node('business-summary').textContent, /\$149\/month/);
  assert.match(app.node('business-summary').textContent, /Not Saved/);
});
