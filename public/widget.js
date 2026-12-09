(() => {
  'use strict';
  const script = document.currentScript;
  const business = script?.dataset.business;
  if (!business || !/^[0-9a-f-]{36}$/.test(business)) return;
  const appOrigin = new URL(script.src).origin;
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'closed' });
  // Static markup only. Model output and customer input always use textContent.
  shadow.innerHTML = `<link rel="stylesheet" href="${appOrigin}/widget.css"><section aria-label="Business assistant"><button id="toggle" aria-expanded="false">Ask this business</button><div id="panel" hidden><h2>Business assistant</h2><p>AI can make mistakes. Not an emergency or booking service. Do not share personal details in chat.</p><form id="chat"><label for="question">Business question</label><input id="question" maxlength="2000" required><button>Ask assistant</button></form><p id="reply" role="status" aria-live="polite"></p><details><summary>Request a callback</summary><p>An inquiry is not a confirmed appointment.</p><form id="inquiry"><label for="name">Name</label><input id="name" maxlength="100" required autocomplete="name"><label for="phone">Callback phone</label><input id="phone" type="tel" maxlength="40" required autocomplete="tel"><label for="address">Service address</label><input id="address" maxlength="300" required autocomplete="street-address"><label for="message">How can the business help?</label><textarea id="message" maxlength="2000" required></textarea><label><input id="consent" type="checkbox" required> I agree to share these details with this business for a response, including by email.</label><p><a id="privacy" target="_blank" rel="noopener noreferrer">Privacy and limitations</a></p><button>Send inquiry</button></form></details><p id="lead-status" role="status" aria-live="polite"></p></div></section>`;
  const $ = id => shadow.getElementById(id);
  $('privacy').href = appOrigin + '/privacy.html';
  $('toggle').onclick = () => { $('panel').hidden = !$('panel').hidden; $('toggle').setAttribute('aria-expanded', String(!$('panel').hidden)); };
  document.body.append(host);
  let requestId = crypto.randomUUID();
  async function send(payload) {
    const response = await fetch(`${appOrigin}/api/widget?business=${encodeURIComponent(business)}`, { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Assistant unavailable. Contact this business directly.');
    return result;
  }
  $('chat').onsubmit = async event => {
    event.preventDefault(); const button = event.currentTarget.querySelector('button'); button.disabled = true; $('reply').textContent = 'Checking…';
    try { const result = await send({ action: 'chat', message: $('question').value }); $('reply').textContent = result.reply; } catch (e) { $('reply').textContent = e.message || 'Unable to connect. Contact this business directly.'; } finally { button.disabled = false; }
  };
  $('inquiry').onsubmit = async event => {
    event.preventDefault(); const button = event.currentTarget.querySelector('button'); button.disabled = true; $('lead-status').textContent = 'Submitting…';
    try {
      const data = Object.fromEntries(['name','phone','address','message'].map(key => [key,$(key).value]));
      const result = await send({ ...data, action: 'lead', consent: $('consent').checked, requestId });
      $('lead-status').textContent = result.message;
      if (result.saved) { $('inquiry').reset(); requestId = crypto.randomUUID(); }
    } catch (e) { $('lead-status').textContent = `${e.message || 'Connection failed.'} Delivery is unconfirmed. You may retry, or contact the business directly.`; }
    finally { button.disabled = false; }
  };
})();
