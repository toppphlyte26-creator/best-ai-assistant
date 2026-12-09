const $ = id => document.getElementById(id);
const announce = message => { if ($('message')) $('message').textContent = message; };
async function api(path, data) {
  const response = await fetch('/api/' + path, { method: data === undefined ? 'GET' : 'POST', credentials: 'same-origin', headers: data === undefined ? {} : { 'Content-Type': 'application/json' }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Request failed.');
  return result;
}
function bind(id, event, fn) { $(id)?.addEventListener(event, async e => { e.preventDefault(); const buttons = [...e.currentTarget.querySelectorAll('button')]; if (e.currentTarget.tagName === 'BUTTON') buttons.push(e.currentTarget); buttons.forEach(b => b.disabled = true); try { await fn(e); } catch (err) { announce(err.message); } finally { buttons.forEach(b => b.disabled = false); billingButtons(); } }); }
let readiness, profile;
const selected = new URLSearchParams(location.search).get('plan');
if ($('plan') && ['founding','starter','growth','enterprise'].includes(selected)) $('plan').value = selected;
function showPlan() {
  const key = $('plan')?.value;
  const p = readiness?.plans?.find(p => p.key === key);
  if (p) $('plan-total').textContent = `$${p.monthly + p.setup} initial total ($${p.monthly} first month + $${p.setup} setup), then $${p.monthly}/month. USD.`;
}
$('plan')?.addEventListener('change', showPlan);
function billingButtons() {
  if (!profile || !readiness) return;
  $('subscribe').disabled = !readiness.checkoutReady || (!!profile.subscription_id && !['APPROVAL_PENDING','APPROVED'].includes(profile.billing_status));
  $('refresh-billing').disabled = !profile.subscription_id;
  $('cancel-billing').disabled = !profile.subscription_id || profile.billing_status === 'CANCELLED';
}
function showBusiness(b) {
  profile = b;
  if (!b) return;
  for (const field of ['name','origin','hours','zips','rules']) $(field).value = b[field] || '';
  $('billing-status').textContent = `Subscription: ${b.billing_status}. Assistant ${b.active ? 'active' : 'inactive'}. ${readiness.mode === 'sandbox' ? 'SANDBOX — not live billing.' : 'Live billing mode.'}`;
  if (b.plan_key) { $('plan').value = b.plan_key; $('plan').disabled = !!b.subscription_id; }
  showPlan();
  billingButtons();
  const script = document.createElement('script'); script.src = location.origin + '/widget.js'; script.dataset.business = b.id; script.defer = true;
  $('embed-code').textContent = script.outerHTML;
}
async function loadLeads() {
  if (!profile) return;
  const { leads } = await api('leads'); const list = $('leads'); list.replaceChildren();
  if (!leads.length) { list.textContent = 'No inquiries yet.'; return; }
  for (const lead of leads) {
    const article = document.createElement('article'); article.className = 'lead';
    const heading = document.createElement('h3'); heading.textContent = lead.name;
    const details = document.createElement('p'); details.textContent = `${lead.phone}\n${lead.address}\n${lead.message}`;
    const status = document.createElement('p'); status.className = 'status'; status.textContent = `${new Date(lead.created_at).toLocaleString()} · Email: ${lead.notification_status}`;
    article.append(heading, details, status);
    if (lead.notification_status !== 'sent') { const retry = document.createElement('button'); retry.textContent = 'Retry email'; retry.onclick = async () => { retry.disabled = true; try { const r = await api('retry-email', { id: lead.id }); announce('Email status: ' + r.notification); await loadLeads(); } catch (e) { announce(e.message); retry.disabled = false; } }; article.append(retry); }
    const remove = document.createElement('button'); remove.textContent = 'Delete inquiry'; remove.className = 'danger'; remove.onclick = async () => { if (!confirm('Permanently delete this saved inquiry? Email copies will remain.')) return; remove.disabled = true; try { await api('delete-lead', { id: lead.id }); await loadLeads(); } catch (e) { announce(e.message); remove.disabled = false; } }; article.append(remove); list.append(article);
  }
}
async function account() {
  const result = await api('account'); $('auth-panel').hidden = true; $('workspace').hidden = false; $('logout').hidden = false; $('account-email').textContent = 'Signed in as ' + result.email; showBusiness(result.business); await loadLeads();
}
bind('auth-form', 'submit', async e => { if (!readiness?.accountReady) throw new Error('Account service is not configured yet.'); const action = e.submitter?.value || 'login'; const result = await api(action, { email: $('email').value, password: $('password').value }); $('password').value = ''; if (action === 'signup') announce(result.message); else { announce('Signed in.'); await account(); } });
bind('logout','click', async () => { await api('logout', {}); location.reload(); });
bind('business-form','submit', async () => { const fields = Object.fromEntries(['name','origin','hours','zips','rules'].map(key => [key,$(key).value])); const result = await api('business', fields); showBusiness(result.business); announce('Profile saved.'); await loadLeads(); });
bind('refresh-leads','click',loadLeads);
bind('subscribe','click', async () => { const result = await api('checkout', { plan: $('plan').value }); const target = new URL(result.url); if (target.protocol !== 'https:' || !['www.paypal.com','www.sandbox.paypal.com'].includes(target.hostname)) throw new Error('Unexpected payment URL. Contact support.'); location.assign(target.href); });
bind('refresh-billing','click',async () => { const result = await api('billing-refresh', {}); showBusiness(result.business); announce('Billing checked with PayPal.'); });
bind('cancel-billing','click',async () => { if (!confirm('Cancel recurring billing and deactivate the assistant immediately? Past payments are not automatically refunded.')) return; await api('billing-cancel', {}); await account(); announce('Subscription cancelled.'); });
bind('demo-form','submit',() => { const q = $('demo-question').value; let answer = 'Scripted demo: contact the business for information not listed here. No inquiry was saved or dispatched.'; if (/hour|open/i.test(q)) answer = 'Sample hours: Mon–Fri, 8 AM–6 PM. This is not live availability.'; if (/zip|area|8001/i.test(q)) answer = 'Sample service ZIPs: 80010 and 80011. Contact the business to confirm your address.'; if (/price|cost|quote/i.test(q)) answer = 'This demo cannot quote a real price. Contact the business for its pricing policy.'; if (/gas|fire|smoke|emergency/i.test(q)) answer = 'If there is immediate danger, leave the area and call local emergency services from safety. This demo cannot dispatch help.'; $('demo-reply').textContent = answer; });
(async () => { try { readiness = await api('status'); showPlan(); $('setup-status').textContent = setupSummary(readiness); if ($('auth-panel') && readiness.accountReady) { try { await account(); if (new URLSearchParams(location.search).get('billing') === 'return' && profile?.subscription_id) await verifyReturn(); } catch (e) { if (!/sign in|Session|Confirm/.test(e.message)) announce(e.message); } } } catch { $('setup-status').textContent = 'Service status unavailable. Please try again later. Checkout has not been enabled.'; } })();

async function verifyReturn() {
  announce('Checking subscription directly with PayPal. A return link alone does not confirm payment.');
  for (let attempt = 0; attempt < 4; attempt++) {
    const result = await api('billing-refresh', {}); showBusiness(result.business);
    if (result.business.active) { announce('PayPal payment verified. Your widget is active; installation code is ready below.'); return; }
    if (['CANCELLED','SUSPENDED','EXPIRED'].includes(result.business.billing_status)) break;
    if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 3000));
  }
  announce('Payment is not verified yet. The assistant remains inactive. Use Verify billing status later or contact support.');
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
