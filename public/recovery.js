(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  let ready = false, busy = false;
  const announce = message => { $('recovery-status').textContent = message; };
  function buttons() {
    for (const id of ['request-code', 'reset-password']) $(id).disabled = !ready || busy;
  }
  async function post(route, data) {
    let response;
    try {
      response = await fetch('/api/' + route, { method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    } catch { throw new Error('Recovery result unconfirmed. Check your email or try signing in before requesting a new code.'); }
    let result;
    try { result = await response.json(); } catch { throw new Error('Recovery returned an unreadable response. Check your email or try signing in before retrying.'); }
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('Recovery returned an unreadable response. Contact support without sharing your code or password.');
    if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'Recovery could not complete. Contact support.');
    if (typeof result.message !== 'string' || !result.message.trim()) throw new Error('Recovery result unconfirmed. Check your email or try signing in before retrying.');
    return result.message;
  }
  for (const [form, route] of [['request-recovery', 'recovery-request'], ['complete-recovery', 'recovery-complete']]) {
    $(form).addEventListener('submit', async event => {
      event.preventDefault();
      if (!ready || busy) return;
      busy = true; buttons();
      try {
        const completing = route === 'recovery-complete';
        if (completing && $('new-password').value !== $('confirm-password').value) throw new Error('The new passwords must match.');
        const email = $(completing ? 'reset-email' : 'recovery-email').value;
        const message = await post(route, completing
          ? { email, code: $('recovery-code').value, password: $('new-password').value }
          : { email });
        if (!completing) $('reset-email').value = email;
        announce(message);
      } catch (error) { announce(error.message); }
      finally {
        // Never persist passwords/codes, even after an uncertain or failed update.
        if (route === 'recovery-complete') {
          for (const id of ['new-password', 'confirm-password', 'recovery-code']) $(id).value = '';
        }
        busy = false; buttons();
      }
    });
  }
  (async () => {
    try {
      const response = await fetch('/api/status', { credentials: 'same-origin' });
      const status = await response.json();
      ready = response.ok && status?.recoveryReady === true;
      announce(ready ? 'Email-code recovery is enabled. Request a code below.'
        : 'Self-service recovery is not configured yet. Contact support from your registered email; never send a password or recovery code.');
    } catch { announce('Recovery availability could not be checked. Try later or contact support.'); }
    buttons();
  })();
})();
