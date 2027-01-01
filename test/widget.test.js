import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { randomUUID } from 'node:crypto';
import { parseHTML } from 'linkedom';

const source = readFileSync(new URL('../public/widget.js', import.meta.url), 'utf8');
const business = '22222222-2222-4222-8222-222222222222';
const reply = (data, ok = true) => ({ ok, json: async () => data });
function setup({ title, key, validBusiness = true, fetcher = async () => reply({ reply: 'Open 9–5.' }) } = {}) {
  const { document } = parseHTML('<html><body></body></html>');
  const script = document.createElement('script');
  script.src = 'https://widget.example.test/widget.js';
  if (validBusiness) script.dataset.business = business;
  if (title) script.dataset.title = title;
  if (key) script.dataset.key = key;
  Object.defineProperty(document, 'currentScript', { value: script });
  let shadow;
  const createElement = document.createElement.bind(document);
  document.createElement = name => {
    const element = createElement(name);
    if (name === 'div') {
      const attach = element.attachShadow.bind(element);
      element.attachShadow = options => (shadow = attach(options));
    }
    return element;
  };
  const calls = [];
  vm.runInNewContext(source, { document, URL, AbortController, crypto: { randomUUID }, fetch: async (url, options) => {
    calls.push({ url, ...options, data: JSON.parse(options.body) });
    return fetcher(url, options);
  } });
  const $ = id => shadow.getElementById(id);
  const submit = message => {
    $('question').value = message;
    return $('chat').onsubmit({ preventDefault() {} });
  };
  return { document, $, calls, submit };
}

test('widget requires a business and uses its own deployment API, not a shared key', async () => {
  assert.equal(setup({ validBusiness: false }).document.body.children.length, 0);
  const w = setup();
  assert.equal(w.$('title').textContent, '24/7 AI Assistant');
  w.$('toggle').onclick();
  assert.equal(w.$('panel').hidden, false);
  assert.equal(w.$('toggle').getAttribute('aria-expanded'), 'true');
  await w.submit('Hours?');
  assert.equal(w.calls[0].url, `https://widget.example.test/api/widget?business=${business}`);
  assert.equal(w.calls[0].credentials, 'omit');
  assert.equal(w.calls[0].data.action, 'chat');
  assert.equal(w.calls[0].headers['X-Widget-Key'], undefined);
});

test('chat renders untrusted content as text and masks phones only on screen', async () => {
  const w = setup({ title: '<img src=x onerror=alert(1)>', fetcher: async () => reply({ reply: '<b>Call (303) 555-0194</b>' }) });
  await w.submit('My number is 303-555-0123');
  assert.equal(w.$('title').querySelector('img'), null);
  assert.equal(w.$('feed').querySelector('b'), null);
  assert.match(w.$('feed').textContent, /\*\*\*-\*\*\*-0123/);
  assert.match(w.$('feed').textContent, /\*\*\*-\*\*\*-0194/);
  assert.equal(w.calls[0].data.message, 'My number is 303-555-0123');
  assert.equal(w.$('question').disabled, false);
  assert.equal(w.$('stop').hidden, true);
});

test('blank and duplicate submissions do not send extra requests; Stop ignores late replies', async () => {
  let finish;
  const w = setup({ fetcher: () => new Promise(resolve => { finish = resolve; }) });
  await w.submit('   ');
  assert.equal(w.calls.length, 0);
  const pending = w.submit('Hours?');
  assert.equal(w.$('send').disabled, true);
  assert.equal(w.$('stop').hidden, false);
  await w.submit('Duplicate');
  assert.equal(w.calls.length, 1);
  w.$('stop').onclick();
  assert.equal(w.calls[0].signal.aborted, true);
  assert.equal(w.$('send').disabled, false);
  finish(reply({ reply: 'Late response must be ignored' }));
  await pending;
  assert.ok(!w.$('feed').textContent.includes('Late response'));
  assert.match(w.$('chat-status').textContent, /Stopped/);
});

test('New Chat aborts and clears conversation but leaves callback details untouched', async () => {
  let finish;
  const w = setup({ fetcher: () => new Promise(resolve => { finish = resolve; }) });
  w.$('phone').value = '3035550194';
  const pending = w.submit('Hours?');
  w.$('new-chat').onclick();
  assert.equal(w.calls[0].signal.aborted, true);
  assert.equal(w.$('feed').children.length, 0);
  assert.equal(w.$('phone').value, '3035550194');
  assert.equal(w.$('new-chat').disabled, true);
  finish(reply({ reply: 'Old reply' }));
  await pending;
  assert.equal(w.$('feed').children.length, 0);
});

test('old requests cannot change the busy state or transcript of a newer chat', async () => {
  const finish = [];
  const w = setup({ fetcher: () => new Promise(resolve => finish.push(resolve)) });
  const old = w.submit('Old question');
  w.$('new-chat').onclick();
  const current = w.submit('New question');
  finish[0](reply({ reply: 'Old answer' }));
  await old;
  assert.equal(w.$('send').disabled, true);
  assert.equal(w.$('feed').textContent, 'You: New question');
  finish[1](reply({ reply: 'New answer' }));
  await current;
  assert.match(w.$('feed').textContent, /New answer/);
});

test('errors are dismissible and never fabricate an assistant answer', async () => {
  const w = setup({ fetcher: async () => reply({ error: 'Service setup incomplete.' }, false) });
  await w.submit('Hours?');
  assert.equal(w.$('chat-error').hidden, false);
  assert.match(w.$('error-text').textContent, /Service setup incomplete/);
  assert.equal(w.$('feed').children.length, 1);
  w.$('dismiss-error').onclick();
  assert.equal(w.$('chat-error').hidden, true);
});

test('completed turns provide bounded context and New Chat resets context', async () => {
  const w = setup();
  for (let i = 0; i < 23; i++) await w.submit('Question ' + i);
  for (const call of w.calls) {
    assert.ok(call.data.history.length <= 10);
    assert.equal(call.data.history.length % 2, 0);
    assert.ok(call.data.history.reduce((n, m) => n + m.content.length, 0) <= 6000);
  }
  assert.equal(w.calls[1].data.history[0].content, 'Question 0');
  assert.equal(w.$('feed').children.length, 40);
  w.$('new-chat').onclick();
  await w.submit('First again');
  assert.deepEqual(w.calls.at(-1).data.history, []);
});

test('HTML or empty deployment responses show actionable errors rather than JSON parser details', async () => {
  for (const ok of [false, true]) {
    const w = setup({ fetcher: async () => ({ ok, json: async () => { throw new SyntaxError('Unexpected token < in JSON'); } }) });
    await w.submit('Hours?');
    assert.equal(w.$('chat-error').hidden, false);
    assert.match(w.$('error-text').textContent, /Assistant service returned an unreadable response/);
    assert.ok(!w.$('error-text').textContent.includes('Unexpected token'));
    assert.equal(w.$('send').disabled, false);
    assert.equal(w.$('feed').children.length, 1);
  }
});

test('null JSON deployment response is handled as an unreadable service response', async () => {
  const w = setup({ fetcher: async () => reply(null) });
  await w.submit('Hours?');
  assert.match(w.$('error-text').textContent, /Assistant service returned an unreadable response/);
});

test('adapted data-key loader supplies the query identifier needed by cross-origin preflight', async () => {
  for (const key of [business, 'wk_live_toppphlyte']) {
    const w = setup({ validBusiness: false, key });
    await w.submit('Hours?');
    assert.equal(w.calls[0].url, `https://widget.example.test/api/widget/chat?business=${key}`);
    assert.equal(w.calls[0].data.action, 'chat');
    assert.equal(w.calls[0].credentials, 'omit');
  }
  assert.equal(setup({ validBusiness: false, key: 'unknown-key' }).document.body.children.length, 0);
});

test('business-specific installation takes precedence over a legacy data-key', async () => {
  const w = setup({ key: 'wk_live_toppphlyte' });
  await w.submit('Hours?');
  assert.equal(w.calls[0].url, `https://widget.example.test/api/widget?business=${business}`);
});
