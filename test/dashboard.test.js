import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const summary=source.slice(source.indexOf('function setupSummary(state)'));
test('partial setup does not falsely describe configured accounts as unavailable',()=>{const c={};vm.createContext(c);vm.runInContext(summary,c);const message=c.setupSummary({accountReady:true,emailReady:false,checkoutReady:false,aiReady:false,mode:'sandbox'});assert.match(message,/Configuration present: Accounts/);assert.match(message,/Setup pending: Email, PayPal checkout/);assert.ok(!message.includes('accounts, AI, email and billing are unavailable'))});

import { parseHTML } from 'linkedom';
const dashboardHtml=readFileSync(new URL('../public/dashboard.html',import.meta.url),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
async function dashboard({search='', signedIn=true, saved={id:'test-business',plan_key:'starter',subscription_id:null,billing_status:'NONE',active:false}, fetcher}={}) {
  const {document}=parseHTML(dashboardHtml), calls=[], handlers=new Map();
  const $=id=>document.getElementById(id);
  // Supply the browser's writable select value, absent from linkedom.
  Object.defineProperty($('plan'),'value',{value:'starter',writable:true});
  for(const node of document.querySelectorAll('*')) node.addEventListener=(type,fn)=>handlers.set(node.id+':'+type,fn);
  const context=vm.createContext({document,URL,URLSearchParams,location:{search,origin:'https://preview.example.test',assign(){}},confirm:()=>true,setTimeout:fn=>{fn();return 0},fetch:async(url,options)=>{
    calls.push({url,options});
    if(fetcher){const custom=await fetcher(url,options);if(custom)return custom;}
    const path=url.slice(5);
    let data={}; let ok=true;
    if(path==='status')data={accountReady:true,checkoutReady:true,mode:'sandbox',plans:[{key:'founding',monthly:149,setup:0},{key:'starter',monthly:149,setup:299}]};
    if(path==='account'){ok=signedIn;data=ok?{email:'test@example.test',business:saved}:{error:'Please sign in.'};}
    if(path==='login')signedIn=true;
    if(path==='leads')data={leads:[]};
    if(path==='billing-refresh')data={business:{...saved,subscription_id:'I-TEST',billing_status:'ACTIVE',active:true}};
    return {ok,json:async()=>data};
  }});
  vm.runInContext(source,context);await settle();
  return {$,calls,run:code=>vm.runInContext(code,context),fire:async(id,type)=>handlers.get(id+':'+type)({preventDefault(){},currentTarget:$(id),submitter:{value:'login'}})};
}
test('a plan claim stays locked even when subscription creation needs retry',async()=>{
  const d=await dashboard(); assert.equal(d.$('plan').value,'starter');assert.equal(d.$('plan').disabled,true);
});
test('clearing a profile disables billing controls and clears stale installation data',async()=>{
  const d=await dashboard();d.run('showBusiness(null)');
  for(const id of ['subscribe','refresh-billing','cancel-billing'])assert.equal(d.$(id).disabled,true);
  assert.match(d.$('embed-code').textContent,/Save your profile/);
});
test('billing actions cannot overlap during a pending verification',async()=>{
  let resolve;
  const d=await dashboard({saved:{id:'test',plan_key:'starter',subscription_id:'I-TEST',billing_status:'APPROVAL_PENDING'},fetcher:url=>url==='/api/billing-refresh'?new Promise(r=>resolve=r):undefined});
  const pending=d.fire('refresh-billing','click');await settle();
  for(const id of ['subscribe','refresh-billing','cancel-billing'])assert.equal(d.$(id).disabled,true,id);
  resolve({ok:true,json:async()=>({business:{id:'test',plan_key:'starter',subscription_id:'I-TEST',billing_status:'ACTIVE',active:true}})});await pending;
  assert.equal(d.$('refresh-billing').disabled,false);
});
test('PayPal return verifies after an expired session signs in again',async()=>{
  const d=await dashboard({search:'?billing=return',signedIn:false,saved:{id:'test',plan_key:'starter',subscription_id:'I-TEST',billing_status:'APPROVAL_PENDING'}});
  d.$('email').value='test@example.test';d.$('password').value='test-password-placeholder';
  await d.fire('auth-form','submit');
  assert.equal(d.calls.filter(c=>c.url==='/api/billing-refresh').length,1);
  assert.match(d.$('message').textContent,/payment verified/);
});
test('cancelled PayPal approval never claims payment success',async()=>{
  const d=await dashboard({search:'?billing=cancel'});
  assert.match(d.$('message').textContent,/approval cancelled/i);
  assert.equal(d.calls.filter(c=>c.url==='/api/billing-refresh').length,0);
});

test('provider test controls send authenticated POSTs and display honest results',async()=>{
  const d=await dashboard({fetcher:url=>url==='/api/test-email'?{ok:true,json:async()=>({message:'Yahoo accepted. Check your inbox.'})}:url==='/api/payment-setup'?{ok:true,json:async()=>({message:'Setup incomplete.',missing:['PAYPAL_WEBHOOK_ID']})}:undefined});
  await d.fire('test-email','click');assert.match(d.$('message').textContent,/Check your inbox/);
  assert.equal(d.calls.find(c=>c.url==='/api/test-email').options.method,'POST');
  await d.fire('check-paypal','click');assert.match(d.$('message').textContent,/PAYPAL_WEBHOOK_ID/);
  assert.equal(d.calls.find(c=>c.url==='/api/payment-setup').options.method,'POST');
});
test('email test button cannot be clicked twice while awaiting result and recovers on error',async()=>{
  let resolve;const d=await dashboard({fetcher:url=>url==='/api/test-email'?new Promise(r=>resolve=r):undefined});
  const pending=d.fire('test-email','click');await settle();assert.equal(d.$('test-email').disabled,true);
  resolve({ok:false,json:async()=>({error:'Check app password; inspect inbox before retrying.'})});await pending;
  assert.equal(d.$('test-email').disabled,false);assert.match(d.$('message').textContent,/app password/);
});

test('expired workspace session reveals sign-in and removes stale private data', async () => {
  const d = await dashboard({fetcher:url=>url==='/api/test-email'?{ok:false,json:async()=>({error:'Session expired. Please sign in again.'}),status:401}:undefined});
  d.$('leads').textContent = 'Private inquiry';
  await d.fire('test-email','click');
  assert.equal(d.$('auth-panel').hidden, false);
  assert.equal(d.$('workspace').hidden, true);
  assert.equal(d.$('logout').hidden, true);
  assert.equal(d.$('account-email').textContent, '');
  assert.equal(d.$('leads').textContent, '');
  assert.equal(d.$('name').value, '');
  assert.match(d.$('embed-code').textContent, /Save your profile/);
  assert.match(d.$('message').textContent, /sign in again/);
  await d.fire('auth-form','submit');
  assert.equal(d.$('auth-panel').hidden, true);
  assert.equal(d.$('workspace').hidden, false);
});

test('provider outages do not sign out a valid workspace session', async () => {
  const d = await dashboard({fetcher:url=>url==='/api/test-email'?{ok:false,status:502,json:async()=>({error:'Email unavailable.'})}:undefined});
  await d.fire('test-email','click');
  assert.equal(d.$('auth-panel').hidden, true);
  assert.equal(d.$('workspace').hidden, false);
  assert.match(d.$('message').textContent, /Email unavailable/);
});

test('session recovery rechecks a PayPal return instead of retaining the old return marker', async () => {
  const d = await dashboard({search:'?billing=return',saved:{id:'test',plan_key:'starter',subscription_id:'I-TEST',billing_status:'APPROVAL_PENDING'},fetcher:url=>url==='/api/test-email'?{ok:false,status:401,json:async()=>({error:'Session expired. Please sign in again.'})}:undefined});
  assert.equal(d.calls.filter(c=>c.url==='/api/billing-refresh').length, 1);
  await d.fire('test-email','click');
  await d.fire('auth-form','submit');
  assert.equal(d.calls.filter(c=>c.url==='/api/billing-refresh').length, 2);
  assert.match(d.$('message').textContent, /payment verified/);
});

test('Founding links select the first offer with the correct initial total',async()=>{
  const d=await dashboard({search:'?plan=founding',signedIn:false});
  assert.equal(d.$('plan').value,'founding');
  assert.equal(d.$('plan').querySelector('option').value,'founding');
  assert.match(d.$('plan-total').textContent,/\$149 initial total.*\$0 setup.*\$149\/month/);
});
test('existing Founding subscriptions can be refreshed and cancelled but not purchased',async()=>{
  const d=await dashboard({saved:{id:'test-business',plan_key:'founding',subscription_id:'I-OLD',billing_status:'ACTIVE',active:true}});
  assert.equal(d.$('plan').value,'founding');
  assert.equal(d.$('subscribe').disabled,true);
  assert.equal(d.$('refresh-billing').disabled,false);
  assert.equal(d.$('cancel-billing').disabled,false);
  assert.match(d.$('plan-total').textContent,/Existing subscription.*existing billing terms/);
  await d.fire('refresh-billing','click');
  await d.fire('cancel-billing','click');
  assert.ok(d.calls.some(c=>c.url==='/api/billing-refresh'));
  assert.ok(d.calls.some(c=>c.url==='/api/billing-cancel'));
});

for (const [label, result] of [
  ['HTML', {ok:false,status:502,json:async()=>{throw new SyntaxError('private HTML parser detail');}}],
  ['null JSON', {ok:false,status:502,json:async()=>null}],
  ['array JSON', {ok:false,status:502,json:async()=>[]}],
  ['string JSON', {ok:false,status:502,json:async()=>'<private-provider-response>'}]
]) test(`dashboard ${label} failures show safe guidance without retrying billing`,async()=>{
  const d=await dashboard({saved:{id:'test',plan_key:'starter',subscription_id:'I-TEST',billing_status:'APPROVAL_PENDING'},fetcher:url=>url==='/api/billing-refresh'?result:undefined});
  await d.fire('refresh-billing','click');
  assert.match(d.$('message').textContent,/unreadable response/i);
  assert.match(d.$('message').textContent,/Do not repeat checkout/i);
  assert.doesNotMatch(d.$('message').textContent,/private|SyntaxError|Cannot read/);
  assert.equal(d.calls.filter(c=>c.url==='/api/billing-refresh').length,1);
  assert.ok(!d.calls.some(c=>c.url==='/api/checkout'));
  assert.equal(d.$('refresh-billing').disabled,false);
});

test('an unreadable 401 still hides the workspace and clears private data',async()=>{
  const d=await dashboard({fetcher:url=>url==='/api/test-email'?{ok:false,status:401,json:async()=>{throw new SyntaxError('HTML response');}}:undefined});
  d.$('leads').textContent='Private inquiry';
  await d.fire('test-email','click');
  assert.equal(d.$('workspace').hidden,true);
  assert.equal(d.$('auth-panel').hidden,false);
  assert.equal(d.$('leads').textContent,'');
  assert.match(d.$('message').textContent,/sign in again/i);
});

test('dashboard network errors give billing-safe guidance and do not retry',async()=>{
  const d=await dashboard({saved:{id:'test',subscription_id:'I-TEST',billing_status:'APPROVAL_PENDING'},fetcher:url=>{if(url==='/api/billing-refresh')throw new TypeError('Failed to fetch');}});
  await d.fire('refresh-billing','click');
  assert.match(d.$('message').textContent,/connection failed/i);
  assert.match(d.$('message').textContent,/Do not repeat checkout/i);
  assert.equal(d.calls.filter(c=>c.url==='/api/billing-refresh').length,1);
});

for (const endpoint of ['account', 'leads', 'billing-refresh']) test(`late ${endpoint} response cannot restore private state after session expiry`, async () => {
  let defer = false, resolve;
  const d = await dashboard({
    saved: { id:'test', name:'Private business', plan_key:'starter', subscription_id:'I-TEST', billing_status:'ACTIVE', active:true },
    fetcher: url => {
      if (url === '/api/test-email') return {ok:false,status:401,json:async()=>({error:'Session expired.'})};
      if (defer && url === '/api/' + endpoint) return new Promise(r => resolve=r);
    }
  });
  defer = true;
  const pending = endpoint === 'account' ? d.run('account()').catch(() => {})
    : endpoint === 'leads' ? d.fire('refresh-leads','click') : d.fire('refresh-billing','click');
  await settle();
  await d.fire('test-email','click');
  resolve({ok:true,status:200,json:async()=> endpoint === 'leads'
    ? {leads:[{name:'Private lead',phone:'private-phone',address:'Private address',message:'Private message'}]}
    : endpoint === 'account'
      ? {email:'private@example.test',business:{id:'old',name:'Private business',subscription_id:'I-OLD',billing_status:'ACTIVE'}}
      : {business:{id:'old',name:'Private business',subscription_id:'I-OLD',billing_status:'ACTIVE'}}});
  await pending;
  assert.equal(d.$('workspace').hidden,true);
  assert.equal(d.$('auth-panel').hidden,false);
  assert.equal(d.$('account-email').textContent,'');
  assert.equal(d.$('leads').textContent,'');
  assert.equal(d.$('name').value,'');
  assert.equal(d.$('refresh-billing').disabled,true);
  assert.match(d.$('embed-code').textContent,/Save your profile/);
});

test('a session change while JSON is parsing cannot restore an old account', async () => {
  let defer=false, resolve;
  const d=await dashboard({fetcher:url=>defer&&url==='/api/account'
    ? {ok:true,status:200,json:()=>new Promise(r=>resolve=r)} : undefined});
  defer=true;
  const pending=d.run('account()').catch(()=>{});await settle();
  d.run('showSignedOut()');
  resolve({email:'old@example.test',business:{id:'old',name:'Old business'}});
  await pending;
  assert.equal(d.$('workspace').hidden,true);
  assert.equal(d.$('account-email').textContent,'');
  assert.equal(d.$('name').value,'');
});

test('an expired response from the old session does not sign out a newly authenticated workspace', async () => {
  let defer=false, resolve;
  const d=await dashboard({fetcher:url=>defer&&url==='/api/leads'?new Promise(r=>resolve=r):undefined});
  defer=true;
  const pending=d.fire('refresh-leads','click');await settle();
  d.run('showSignedOut()');defer=false;
  await d.fire('auth-form','submit');
  assert.equal(d.$('workspace').hidden,false);
  resolve({ok:false,status:401,json:async()=>({error:'Expired old session'})});
  await pending;
  assert.equal(d.$('workspace').hidden,false);
  assert.equal(d.$('auth-panel').hidden,true);
  assert.match(d.$('account-email').textContent,/test@example.test/);
});

test('billing reference exposes saved subscription and current lookup environment only to the workspace', async () => {
  const d=await dashboard({saved:{id:'test',plan_key:'starter',subscription_id:'I-REFERENCE-TEST',billing_status:'APPROVAL_PENDING',active:false}});
  assert.match(d.$('billing-reference').textContent,/I-REFERENCE-TEST/);
  assert.match(d.$('billing-reference').textContent,/Current PayPal lookup environment: SANDBOX/);
  assert.equal(d.$('billing-reference').closest('#workspace')?.id,'workspace');
  assert.match(d.$('billing-reference-help').textContent,/does not prove which merchant or environment created/);
  assert.ok(!d.calls.some(c=>c.options?.method==='POST'));
});
test('missing subscription is not presented as a PayPal identifier', async () => {
  const d=await dashboard();
  assert.match(d.$('billing-reference').textContent,/No saved subscription/);
  d.run('showBusiness(null)');
  assert.equal(d.$('billing-reference').textContent,'');
});
test('session expiry clears the saved billing reference', async () => {
  const d=await dashboard({saved:{id:'test',subscription_id:'I-REFERENCE-TEST',billing_status:'ACTIVE'},fetcher:url=>url==='/api/test-email'?{ok:false,status:401,json:async()=>({error:'Please sign in again.'})}:undefined});
  assert.match(d.$('billing-reference').textContent,/I-REFERENCE-TEST/);
  await d.fire('test-email','click');
  assert.equal(d.$('billing-reference').textContent,'');
  assert.equal(d.$('workspace').hidden,true);
});
test('failed verification preserves the reference without creating or replacing a subscription', async () => {
  const d=await dashboard({saved:{id:'test',plan_key:'starter',subscription_id:'I-REFERENCE-TEST',billing_status:'ACTIVE'},fetcher:url=>url==='/api/billing-refresh'?{ok:false,status:502,json:async()=>({error:'PayPal subscription lookup (upstream HTTP 404). Payment and activation are not confirmed.'})}:undefined});
  await d.fire('refresh-billing','click');
  assert.match(d.$('message').textContent,/404/);
  assert.match(d.$('billing-reference').textContent,/I-REFERENCE-TEST/);
  assert.equal(d.$('subscribe').disabled,true);
  assert.equal(d.calls.filter(c=>c.options?.method==='POST').length,1);
});
test('stored billing reference is rendered as text and distinguishes Live lookup from Sandbox', async () => {
  const d=await dashboard({saved:{id:'test',subscription_id:'<img src=x onerror=alert(1)>',billing_status:'ACTIVE'},fetcher:url=>url==='/api/status'?{ok:true,json:async()=>({accountReady:true,mode:'live',plans:[]})}:undefined});
  assert.match(d.$('billing-reference').textContent,/<img/);
  assert.equal(d.$('billing-reference').querySelector('img'),null);
  assert.match(d.$('billing-reference').textContent,/Current PayPal lookup environment: LIVE/);
});

const inquiry = (name='Fictional inquiry') => ({id:'33333333-3333-4333-8333-333333333333',name,phone:'3035550194',address:'123 Test Lane',message:'Fictional test only',created_at:'2026-12-30T12:00:00Z',notification_status:'sent'});
const jsonResult = data => ({ok:true,status:200,json:async()=>data});
test('inquiry navigation reaches older pages, returns newer and refreshes from the newest', async () => {
  const d = await dashboard({fetcher:url=>url==='/api/leads'?jsonResult({leads:[inquiry('Newest')],nextCursor:'boundary'}):url==='/api/leads?cursor=boundary'?jsonResult({leads:[inquiry('Older')],nextCursor:null}):undefined});
  assert.equal(d.$('newer-leads').disabled,true);assert.equal(d.$('older-leads').disabled,false);
  await d.fire('older-leads','click');
  assert.match(d.$('leads').textContent,/Older/);assert.match(d.$('leads-page-status').textContent,/Page 2/);
  assert.equal(d.$('newer-leads').disabled,false);assert.equal(d.$('older-leads').disabled,true);
  await d.fire('newer-leads','click');assert.match(d.$('leads').textContent,/Newest/);
  await d.fire('older-leads','click');await d.fire('refresh-leads','click');
  assert.match(d.$('leads').textContent,/Newest/);assert.match(d.$('leads-page-status').textContent,/Page 1/);
});
test('pending and failed page loads preserve the current page and allow retry', async () => {
  let resolve;
  const d=await dashboard({fetcher:url=>url==='/api/leads'?jsonResult({leads:[inquiry('Newest')],nextCursor:'next'}):url.includes('?cursor=')?new Promise(r=>resolve=r):undefined});
  const pending=d.fire('older-leads','click');await settle();
  for(const id of ['older-leads','newer-leads','refresh-leads'])assert.equal(d.$(id).disabled,true);
  assert.equal(d.$('leads').getAttribute('aria-busy'),'true');
  resolve({ok:false,status:502,json:async()=>({error:'List temporarily unavailable.'})});await pending;
  assert.match(d.$('leads').textContent,/Newest/);assert.match(d.$('leads-page-status').textContent,/Page 1/);
  assert.equal(d.$('older-leads').disabled,false);assert.equal(d.$('leads').getAttribute('aria-busy'),'false');
});
test('out-of-order inquiry responses cannot replace the newest requested page', async () => {
  let defer=false,resolve;
  const d=await dashboard({fetcher:url=>url==='/api/leads'?jsonResult({leads:[inquiry('Newest')],nextCursor:'next'}):defer&&url.includes('?cursor=')?new Promise(r=>resolve=r):undefined});
  defer=true;const pending=d.run("loadLeads('next', [null])");await settle();
  await d.run('loadLeads()');resolve(jsonResult({leads:[inquiry('Stale private inquiry')],nextCursor:null}));await pending;
  assert.match(d.$('leads').textContent,/Newest/);assert.doesNotMatch(d.$('leads').textContent,/Stale/);
  assert.match(d.$('leads-page-status').textContent,/Page 1/);
});
test('session expiry while browsing clears inquiry cursors and disables navigation', async () => {
  let resolve;
  const d=await dashboard({fetcher:url=>url==='/api/leads'?jsonResult({leads:[inquiry()],nextCursor:'next'}):url.includes('?cursor=')?new Promise(r=>resolve=r):undefined});
  const pending=d.fire('older-leads','click');await settle();d.run('showSignedOut()');
  resolve(jsonResult({leads:[inquiry('Stale private inquiry')],nextCursor:'older'}));await pending;
  assert.equal(d.$('leads').textContent,'');assert.equal(d.$('leads-page-status').textContent,'');
  for(const id of ['older-leads','newer-leads','refresh-leads'])assert.equal(d.$(id).disabled,true);
  assert.equal(d.run('nextLeadsCursor'),null);assert.equal(d.run('leadsPrevious.length'),0);
});
test('empty older page still provides navigation back to newer inquiries', async () => {
  const d=await dashboard({fetcher:url=>url==='/api/leads'?jsonResult({leads:[inquiry()],nextCursor:'next'}):url.includes('?cursor=')?jsonResult({leads:[],nextCursor:null}):undefined});
  await d.fire('older-leads','click');assert.match(d.$('leads').textContent,/No inquiries remain on this page/);
  assert.equal(d.$('newer-leads').disabled,false);
});
test('inquiries remain text-only and malformed pages do not clear a readable page', async () => {
  let bad=false;
  const d=await dashboard({fetcher:url=>url==='/api/leads'?jsonResult(bad?{leads:null}:{leads:[inquiry('<img src=x onerror=alert(1)>')],nextCursor:null}):undefined});
  assert.equal(d.$('leads').querySelector('img'),null);bad=true;await d.fire('refresh-leads','click');
  assert.match(d.$('leads').textContent,/<img/);assert.match(d.$('message').textContent,/could not be read/);
});
test('deletion requires explicit confirmation from the API and does not hide an unconfirmed inquiry', async () => {
  const d=await dashboard({fetcher:url=>url==='/api/leads'?jsonResult({leads:[inquiry()],nextCursor:null}):url==='/api/delete-lead'?jsonResult({}):undefined});
  const button=d.$('leads').querySelector('button.danger');await button.onclick();
  assert.match(d.$('message').textContent,/deletion was not confirmed/);assert.equal(button.disabled,false);
  assert.equal(d.calls.filter(c=>c.url==='/api/leads').length,1);
});
test('confirmed deletion reloads the current page without jumping to newest inquiries', async () => {
  let removed=false;
  const d=await dashboard({fetcher:url=>{
    if(url==='/api/leads')return jsonResult({leads:[inquiry('Newest')],nextCursor:'next'});
    if(url.includes('?cursor='))return jsonResult({leads:removed?[]:[inquiry('Older')],nextCursor:null});
    if(url==='/api/delete-lead'){removed=true;return jsonResult({deleted:true});}
  }});
  await d.fire('older-leads','click');await d.$('leads').querySelector('button.danger').onclick();
  assert.match(d.$('message').textContent,/Inquiry deleted/);assert.match(d.$('leads-page-status').textContent,/Page 2/);
  assert.match(d.$('leads').textContent,/No inquiries remain/);assert.equal(d.$('newer-leads').disabled,false);
});
test('malformed inquiry rows preserve the previous readable page', async () => {
  let bad=false;
  const d=await dashboard({fetcher:url=>url==='/api/leads'?jsonResult({leads:bad?[null]:[inquiry('Preserved inquiry')],nextCursor:null}):undefined});
  bad=true;await d.fire('refresh-leads','click');
  assert.match(d.$('leads').textContent,/Preserved inquiry/);assert.match(d.$('message').textContent,/could not be read/);
});
