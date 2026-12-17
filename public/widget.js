(() => {
  'use strict';
  const script = document.currentScript;
  const business = (script?.dataset.business || script?.dataset.key || '').trim();
  if (!business || (!/^[0-9a-f-]{36}$/.test(business) && business !== 'wk_live_toppphlyte')) return;
  const compatibility = !script.dataset.business && !!script.dataset.key;
  // Use the script's deployment origin; never silently send customers to another API.
  const appOrigin = new URL(script.src).origin;
  const title = script.dataset.title?.trim() || '24/7 AI Assistant';
  function maskPhones(value) {
    return String(value || '').replace(/\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g, match => '***-***-' + match.replace(/\D/g, '').slice(-4));
  }
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'closed' });
  // Static markup only. Model output and customer input always use textContent.
  shadow.innerHTML = `<link rel="stylesheet" href="${appOrigin}/widget.css"><section aria-label="Business assistant"><button id="toggle" aria-expanded="false" aria-controls="panel">Chat 24/7</button><div id="panel" hidden><div class="chat-header"><h2 id="title"></h2><button id="new-chat" type="button" disabled>New Chat</button></div><p>AI can make mistakes. Not an emergency or booking service. Do not share personal details in chat.</p><div id="feed" role="log" aria-label="Chat messages" aria-live="polite"></div><p id="chat-status" role="status">Ready</p><div id="chat-error" role="alert" hidden><span id="error-text"></span><button id="dismiss-error" type="button">Dismiss</button></div><form id="chat"><label for="question">Business question</label><input id="question" maxlength="2000" required><div class="chat-actions"><button id="send" type="submit">Send</button><button id="stop" type="button" hidden>Stop</button></div></form><p>Phone numbers are masked on screen only. Messages are sent to the AI provider. New Chat clears this device’s conversation, not provider records.</p><details><summary>Request a callback</summary><p>An inquiry is not a confirmed appointment.</p><form id="inquiry"><label for="name">Name</label><input id="name" maxlength="100" required autocomplete="name"><label for="phone">Callback phone</label><input id="phone" type="tel" maxlength="40" required autocomplete="tel"><label for="address">Service address</label><input id="address" maxlength="300" required autocomplete="street-address"><label for="message">How can the business help?</label><textarea id="message" maxlength="2000" required></textarea><label><input id="consent" type="checkbox" required> I agree to share these details with this business for a response, including by email.</label><p><a id="privacy" target="_blank" rel="noopener noreferrer">Privacy and limitations</a></p><button>Send inquiry</button></form></details><p id="lead-status" role="status" aria-live="polite"></p></div></section>`;
  const $ = id => shadow.getElementById(id);
  $('title').textContent = title;
  $('privacy').href = appOrigin + '/privacy.html';
  $('toggle').onclick = () => { $('panel').hidden = !$('panel').hidden; $('toggle').setAttribute('aria-expanded', String(!$('panel').hidden)); };
  document.body.append(host);
  let requestId = crypto.randomUUID();
  async function send(payload, signal) {
    const response = await fetch(`${appOrigin}/api/widget${compatibility ? '/chat' : ''}?business=${encodeURIComponent(business)}`, { method: 'POST', credentials: 'omit', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    // Deployment protection and routing failures may return HTML, not API JSON.
    const unreadable = 'Assistant service returned an unreadable response. Contact the site owner to check the widget deployment and API access.';
    let result;
    try { result = await response.json(); } catch { throw new Error(unreadable); }
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error(unreadable);
    if (!response.ok) throw new Error(result.error || 'Assistant unavailable. Contact this business directly.');
    return result;
  }
  let activeRequest = null;
  let history = [];
  function showError(message = '') {
    $('error-text').textContent = maskPhones(message);
    $('chat-error').hidden = !message;
    $('new-chat').disabled = !activeRequest && !history.length && !$('feed').children.length && !message;
  }
  function busy(value) {
    $('question').disabled = value;
    $('send').disabled = value;
    $('stop').hidden = !value;
    $('chat-status').textContent = value ? 'Connecting…' : 'Ready';
  }
  function addMessage(role, content) {
    const message = document.createElement('p');
    message.className = role;
    message.textContent = (role === 'user' ? 'You: ' : 'Assistant: ') + maskPhones(content);
    $('feed').append(message);
    $('feed').scrollTop = $('feed').scrollHeight;
    // Bound DOM growth as well as the context sent to the model.
    while ($('feed').children.length > 40) $('feed').firstElementChild.remove();
  }
  function stopChat() {
    if (!activeRequest) return;
    const request = activeRequest;
    activeRequest = null;
    request.abort();
    busy(false);
    $('chat-status').textContent = 'Stopped. A request already received by the provider may still be processed.';
    $('question').focus();
  }
  $('stop').onclick = stopChat;
  $('dismiss-error').onclick = () => showError();
  $('new-chat').onclick = () => {
    stopChat();
    history = [];
    $('feed').replaceChildren();
    $('question').value = '';
    showError();
    busy(false);
    $('question').focus();
  };
  $('chat').onsubmit = async event => {
    event.preventDefault();
    const message = $('question').value.trim();
    if (!message || activeRequest) return;
    const request = new AbortController();
    activeRequest = request;
    showError();
    busy(true);
    $('new-chat').disabled = false;
    addMessage('user', message);
    $('question').value = '';
    try {
      const result = await send({ action: 'chat', message, history }, request.signal);
      if (activeRequest !== request) return;
      if (typeof result.reply !== 'string' || !result.reply.trim()) throw new Error('Assistant could not answer. Please retry.');
      addMessage('assistant', result.reply);
      history.push({ role: 'user', content: message }, { role: 'assistant', content: result.reply });
      // Keep complete turns only; the server enforces the same limits.
      while (history.length > 10 || history.reduce((size, item) => size + item.content.length, 0) > 6000) history.splice(0, 2);
    } catch (error) {
      if (activeRequest === request) showError(error.message || 'Unable to connect. Contact this business directly.');
    } finally {
      // A stopped/cleared request must not overwrite a newer conversation.
      if (activeRequest === request) {
        activeRequest = null;
        busy(false);
        $('question').focus();
      }
    }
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
