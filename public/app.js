const $ = id => document.getElementById(id);
const announce = message => { if ($('message')) $('message').textContent = message; };
let sessionGeneration = 0;
async function api(path, data) {
  const generation = sessionGeneration;
  const checkSession = () => { if (generation !== sessionGeneration) throw new Error('Session changed. An outdated response was ignored. Do not repeat checkout or email sends without checking their outcome.'); };
  const uncertain = ' The result is unconfirmed. Do not repeat checkout or email sends blindly; contact support before retrying those actions.';
  let response;
  try {
    response = await fetch('/api/' + path, { method: data === undefined ? 'GET' : 'POST', credentials: 'same-origin', headers: data === undefined ? {} : { 'Content-Type': 'application/json' }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  } catch { throw new Error('Service connection failed.' + uncertain); }
  checkSession();
  // Clear private data on session expiry even when a proxy returns HTML, not JSON.
  if (response.status === 401) { showSignedOut(); throw new Error('Session expired. Please sign in again.'); }
  const unreadable = 'Service returned an unreadable response. Contact support to check API access.' + uncertain;
  let result;
  try { result = await response.json(); } catch { throw new Error(unreadable); }
  checkSession();
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error(unreadable);
  if (!response.ok) {
    throw new Error(typeof result.error === 'string' && result.error.trim() ? result.error : 'Request failed.' + uncertain);
  }
  return result;
}
let readiness, profile, billingBusy = 0, returnHandled = false;
let leadsCursor = null, leadsPrevious = [], nextLeadsCursor = null, leadsRequest = 0, leadsBusy = false;
const billingActions = ['subscribe','refresh-billing','cancel-billing'];
function bind(id, event, fn) {
  $(id)?.addEventListener(event, async e => {
    e.preventDefault();
    const billing = billingActions.includes(id);
    if (billing && billingBusy) return;
    const buttons = [...e.currentTarget.querySelectorAll('button')];
    if (e.currentTarget.tagName === 'BUTTON') buttons.push(e.currentTarget);
    buttons.forEach(b => b.disabled = true);
    if (billing) { billingBusy++; billingButtons(); }
    try { await fn(e); } catch (err) { announce(err.message); }
    finally { if (billing) billingBusy--; buttons.forEach(b => b.disabled = false); billingButtons(); leadButtons(); }
  });
}
const selected = new URLSearchParams(location.search).get('plan');
if ($('plan') && ['founding','starter','growth','enterprise'].includes(selected)) $('plan').value = selected;
function showPlan() {
  const key = $('plan')?.value;
  const p = readiness?.plans?.find(p => p.key === key);
  if (key === 'founding' && profile?.subscription_id) {
    $('plan-total').textContent = 'Existing subscription: review your existing billing terms in PayPal. The new Founding offer does not reprice this subscription.';
    return;
  }
  if (p) $('plan-total').textContent = `$${p.monthly + p.setup} initial total ($${p.monthly} first month + $${p.setup} setup), then $${p.monthly}/month. USD.`;
  else $('plan-total').textContent = 'This plan is no longer offered. You can still verify or cancel an existing subscription.';
}
$('plan')?.addEventListener('change', showPlan);
function billingButtons() {
  if (!profile || !readiness || billingBusy) {
    for (const id of billingActions) if ($(id)) $(id).disabled = true;
    return;
  }
  $('subscribe').disabled = !readiness.checkoutReady || !readiness.plans?.some(p => p.key === $('plan').value) || (!!profile.subscription_id && !['APPROVAL_PENDING','APPROVED'].includes(profile.billing_status));
  $('refresh-billing').disabled = !profile.subscription_id;
  $('cancel-billing').disabled = !profile.subscription_id || ['CANCELLED','EXPIRED'].includes(profile.billing_status);
}
function showBusiness(b) {
  profile = b; leadButtons();
  $('plan').disabled = !!b?.plan_key;
  const mode = readiness?.mode === 'sandbox' ? 'SANDBOX' : readiness?.mode === 'live' ? 'LIVE' : 'UNKNOWN';
  $('billing-reference').textContent = b
    ? `Saved subscription ID: ${b.subscription_id || 'No saved subscription'}.\nCurrent PayPal lookup environment: ${mode}.`
    : '';

  if (!b) {
    billingButtons();
    $('billing-status').textContent = 'Save a business profile first.';
    $('embed-code').textContent = 'Save your profile to generate installation code.';
    return;
  }
  for (const field of ['name','origin','hours','zips','rules']) $(field).value = b[field] || '';
  $('billing-status').textContent = `Subscription: ${b.billing_status}. Assistant ${b.active ? 'active' : 'inactive'}. ${readiness.mode === 'sandbox' ? 'SANDBOX — not live billing.' : 'Live billing mode.'}`;
  if (b.plan_key) {
    if (![...$('plan').querySelectorAll('option')].some(option => option.value === b.plan_key)) {
      const option = document.createElement('option'); option.value = b.plan_key;
      option.textContent = 'Existing subscription (not offered for new checkout)'; option.disabled = true;
      $('plan').appendChild(option);
    }
    $('plan').value = b.plan_key;
  }
  showPlan();
  billingButtons();
  const script = document.createElement('script'); script.src = location.origin + '/widget.js'; script.dataset.business = b.id; script.defer = true;
  $('embed-code').textContent = script.outerHTML;
}
function leadButtons() {
  if (!$('refresh-leads')) return;
  $('refresh-leads').disabled = !profile || leadsBusy;
  $('newer-leads').disabled = !profile || leadsBusy || !leadsPrevious.length;
  $('older-leads').disabled = !profile || leadsBusy || !nextLeadsCursor;
}
async function loadLeads(cursor = null, previous = []) {
  if (!profile) return;
  const request = ++leadsRequest;
  leadsBusy = true; leadButtons(); $('leads').setAttribute('aria-busy', 'true');
  try {
    const result = await api('leads' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''));
    if (request !== leadsRequest) return;
    if (!Array.isArray(result.leads) || result.leads.length > 100 || result.leads.some(lead => !lead || typeof lead !== 'object' || Array.isArray(lead)) || (result.nextCursor != null && typeof result.nextCursor !== 'string')) throw new Error('Inquiry page could not be read. Refresh inquiries.');
    leadsCursor = cursor; leadsPrevious = previous; nextLeadsCursor = result.nextCursor || null;
    const { leads } = result, list = $('leads'); list.replaceChildren();
    $('leads-page-status').textContent = `Page ${previous.length + 1} · ${leads.length} inquiries shown.` + (nextLeadsCursor ? ' Older inquiries available.' : ' No older inquiries.');
    if (!leads.length) { list.textContent = cursor ? 'No inquiries remain on this page. Choose Newer inquiries or refresh.' : 'No inquiries yet.'; return; }
    for (const lead of leads) {
      const article = document.createElement('article'); article.className = 'lead';
      const heading = document.createElement('h3'); heading.textContent = lead.name;
      const details = document.createElement('p'); details.textContent = `${lead.phone}\n${lead.address}\n${lead.message}`;
      const status = document.createElement('p'); status.className = 'status'; status.textContent = `${new Date(lead.created_at).toLocaleString()} · Email: ${lead.notification_status}`;
      article.append(heading, details, status);
      if (lead.notification_status !== 'sent') {
        const retry = document.createElement('button'); retry.textContent = 'Retry email';
        retry.onclick = async () => { if (retry.disabled) return; retry.disabled = true; try { const r = await api('retry-email', { id: lead.id }); announce('Email status: ' + r.notification); await loadLeads(leadsCursor, leadsPrevious); } catch (e) { announce(e.message); retry.disabled = false; } };
        article.append(retry);
      }
      const remove = document.createElement('button'); remove.textContent = 'Delete inquiry'; remove.className = 'danger';
      remove.onclick = async () => {
        if (remove.disabled || !confirm('Permanently delete this saved inquiry? Email copies will remain.')) return;
        remove.disabled = true;
        try {
          const result = await api('delete-lead', { id: lead.id });
          if (result.deleted !== true) throw new Error('Inquiry deletion was not confirmed. Refresh inquiries to check the outcome.');
          announce('Inquiry deleted. Email copies are not removed.');
          await loadLeads(leadsCursor, leadsPrevious);
        } catch (e) { announce(e.message); remove.disabled = false; }
      };
      article.append(remove); list.append(article);
    }
  } finally {
    if (request === leadsRequest) { leadsBusy = false; leadButtons(); $('leads').setAttribute('aria-busy', 'false'); }
  }
}
function showSignedOut() {
  sessionGeneration++;
  $('auth-panel').hidden = false;
  $('workspace').hidden = true;
  $('logout').hidden = true;
  $('account-email').textContent = '';
  $('leads').replaceChildren();
  leadsRequest++; leadsBusy = false; leadsCursor = nextLeadsCursor = null; leadsPrevious = [];
  $('leads').setAttribute('aria-busy', 'false'); $('leads-page-status').textContent = '';
  for (const field of ['name','origin','hours','zips','rules']) $(field).value = '';
  showBusiness(null); leadButtons();
  returnHandled = false;
}
async function account() {
  const result = await api('account'); $('auth-panel').hidden = true; $('workspace').hidden = false; $('logout').hidden = false; $('account-email').textContent = 'Signed in as ' + result.email; showBusiness(result.business); await loadLeads();
}
bind('auth-form', 'submit', async e => { if (!readiness?.accountReady) throw new Error('Account service is not configured yet.'); const action = e.submitter?.value || 'login'; const result = await api(action, { email: $('email').value, password: $('password').value }); $('password').value = ''; if (action === 'signup') announce(result.message); else { announce('Signed in.'); await loadAccount(); } });
bind('logout','click', async () => { await api('logout', {}); location.reload(); });
bind('business-form','submit', async () => { const fields = Object.fromEntries(['name','origin','hours','zips','rules'].map(key => [key,$(key).value])); const result = await api('business', fields); showBusiness(result.business); announce('Profile saved.'); await loadLeads(); });
bind('refresh-leads','click',() => loadLeads());
bind('older-leads','click',() => { if (!leadsBusy && nextLeadsCursor) return loadLeads(nextLeadsCursor, [...leadsPrevious, leadsCursor]); });
bind('newer-leads','click',() => { if (!leadsBusy && leadsPrevious.length) return loadLeads(leadsPrevious.at(-1), leadsPrevious.slice(0, -1)); });
bind('test-email','click',async () => { const result = await api('test-email', {}); announce(result.message); });
bind('check-paypal','click',async () => { const result = await api('payment-setup', {}); announce(result.message + (result.missing?.length ? ' Missing: ' + result.missing.join(', ') + '.' : '') + (result.plans ? ' Plan checks: ' + result.plans.map(p => p.key + ': ' + (p.matches ? 'matches' : 'mismatch')).join(', ') + '. Webhook URL: ' + (result.webhookMatches ? 'matches.' : 'mismatch.') : '')); });
bind('subscribe','click', async () => { let result; try { result = await api('checkout', { plan: $('plan').value }); } catch (error) { try { await account(); } catch {} throw error; } const target = new URL(result.url); if (target.protocol !== 'https:' || !['www.paypal.com','www.sandbox.paypal.com'].includes(target.hostname)) throw new Error('Unexpected payment URL. Contact support.'); location.assign(target.href); });
bind('refresh-billing','click',async () => { const result = await api('billing-refresh', {}); showBusiness(result.business); announce('Billing checked with PayPal.'); });
bind('cancel-billing','click',async () => { if (!confirm('Cancel recurring billing and deactivate the assistant immediately? Past payments are not automatically refunded.')) return; await api('billing-cancel', {}); await account(); announce('Subscription cancelled.'); });
bind('demo-form','submit',() => { const q = $('demo-question').value; let answer = 'Scripted demo: contact the business for information not listed here. No inquiry was saved or dispatched.'; if (/hour|open/i.test(q)) answer = 'Sample hours: Mon–Fri, 8 AM–6 PM. This is not live availability.'; if (/zip|area|8001/i.test(q)) answer = 'Sample service ZIPs: 80010 and 80011. Contact the business to confirm your address.'; if (/price|cost|quote/i.test(q)) answer = 'This demo cannot quote a real price. Contact the business for its pricing policy.'; if (/gas|fire|smoke|emergency/i.test(q)) answer = 'If there is immediate danger, leave the area and call local emergency services from safety. This demo cannot dispatch help.'; $('demo-reply').textContent = answer; });
(async () => { try { readiness = await api('status'); showPlan(); $('setup-status').textContent = setupSummary(readiness); if ($('auth-panel') && readiness.accountReady) { try { await loadAccount(); } catch (e) { if (!/sign in|Session|Confirm/.test(e.message)) announce(e.message); } } } catch { $('setup-status').textContent = 'Service status unavailable. Please try again later. Checkout has not been enabled.'; } })();

async function loadAccount() {
  await account();
  if (returnHandled) return;
  const billing = new URLSearchParams(location.search).get('billing');
  if (billing === 'return' && profile?.subscription_id) await verifyReturn();
  else if (billing === 'cancel') announce('PayPal approval cancelled. No payment was verified by this return. You can resume checkout or verify billing status.');
  returnHandled = true;
}

async function verifyReturn() {
  billingBusy++; billingButtons();
  try {
    announce('Checking subscription directly with PayPal. A return link alone does not confirm payment.');
    for (let attempt = 0; attempt < 4; attempt++) {
      const result = await api('billing-refresh', {}); showBusiness(result.business);
      if (result.business.active) { announce('PayPal payment verified. Your widget is active; installation code is ready below.'); return; }
      if (['CANCELLED','SUSPENDED','EXPIRED'].includes(result.business.billing_status)) break;
      if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 3000));
    }
    announce('Payment is not verified yet. The assistant remains inactive. Use Verify billing status later or contact support.');
  } finally { billingBusy--; billingButtons(); }
}

function setupSummary(state) {
  const configured = [], missing = [];
  for (const [key, label] of [['accountReady','Accounts'],['emailReady','Email'],['checkoutReady','PayPal checkout'],['aiReady','This preview’s AI adapter']]) {
    (state[key] ? configured : missing).push(label);
  }
  return (configured.length ? 'Configuration present: ' + configured.join(', ') + '. ' : '')
    + (missing.length ? 'Setup pending: ' + missing.join(', ') + '. ' : '')
    + (state.mode === 'sandbox' ? 'PayPal sandbox only. ' : '')
    + 'Configuration presence is not proof of successful provider testing.';
}
