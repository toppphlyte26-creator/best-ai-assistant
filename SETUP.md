# Operator setup and acceptance checklist

## Current sales plans

The app offers four plans, in this order: Founding Local Partner ($149/month,
$0 setup, $149 initial), Starter ($149/month + $299 setup, $448 initial),
Growth ($299/month + $499 setup, $798 initial), and Enterprise ($599/month +
$999 setup, $1,598 initial). New Founding checkout has no introductory charge or
free trial. Configure `PAYPAL_PLAN_FOUNDING` alongside the three standard plan IDs.
Existing subscriptions retain their stored PayPal plan IDs and billing terms;
historical $299 paid-intro Founding entitlement checks remain for those subscribers.
Do not reprice, cancel or replace existing subscriptions to match a new offer.
Provider-backed testing and production launch approval are still required.

Production must remain unchanged until this checklist passes on a preview.
Enter credentials yourself in Vercel Environment Variables or through
`vercel env add NAME preview --scope toppphlyte` run on your own machine.
Do not share them in chat, source control, screenshots, or PR comments.

## 1. Supabase (authentication and database)

Use a separate Supabase project for preview/test data. Run `supabase/schema.sql`
once in that project's SQL editor. Set `SUPABASE_URL`,
`SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SECRET_KEY` as server environment
variables. A legacy service-role key also works as the server secret, but never
expose either secret in the browser. Keep email confirmation enabled. Set Auth's
site URL and allowed confirmation redirect to the exact deployment URL, configure
production SMTP and provider rate limits/CAPTCHA before public signup.

Sign up two test businesses, confirm both emails and sign in. Save distinct
profiles. Verify unauthenticated access is denied; verify neither business can
read, update, delete, or retry the other's leads through API or direct database
access. Confirm anon/authenticated roles cannot write billing columns or invoke
`consume_limit`. Inspect RLS in the actual database, not just this migration.

Supabase reference: https://supabase.com/docs/reference/javascript/auth-getuser

## 2. AI Gateway and email

Set `AI_MODEL` to an available Gateway model ID (for example, `openai/gpt-4o-mini`).
On Vercel, the server can authenticate to AI Gateway with the current invocation’s
platform-injected OIDC token; no manually created AI key is required. An explicit
`AI_GATEWAY_API_KEY`, if configured, takes precedence (including an invalid key).
Local development requires an explicit `AI_GATEWAY_API_KEY`. Never send a token
from frontend code or persist an invocation token. Readiness reports credential
and model presence, not a successful model request or available account credit. Set
`BREVO_API_KEY` to a Brevo API key and `EMAIL_FROM` to a bare verified sender
email address (for example, `notifications@example.com`, not a display-name
string). Create a free Brevo account directly; no paid Vercel Marketplace email
resource is required. Verify your owned domain and sender in Brevo before testing.
The Free plan allows 300 email sends/day; quotas and account approval can block
delivery. Keep the API key server-only and enter it yourself in Vercel Preview
Environment Variables; never send it through chat. Redeploy after configuration.
Readiness checks key/sender presence only, not domain verification or inbox delivery.
Brevo acceptance marks a notification sent; it does not prove inbox delivery.
Retries reuse the lead UUID in Brevo’s idempotency header (30-minute retention).
Ambiguous network errors and duplicate-key responses remain failed for operator
review; check Brevo logs before retrying, especially after that window, to avoid
duplicates. No automatic retry loop is added.

Brevo references:
- https://developers.brevo.com/reference/send-transac-email
- https://developers.brevo.com/docs/heterogenous-versions-batch-emails
- https://www.brevo.com/features/email-api/

Only the account's verified email receives notifications. Configure provider
budgets and alerts; the app caps AI calls per business at 500/day and widget
requests per IP/business at 30/hour. No paid services are provisioned by this PR.

Gateway reference: https://vercel.com/docs/ai-gateway/sdks-and-apis/openai-chat-completions

### Signed-in provider checks

In the dashboard, sign in with a confirmed account. **Send me a test email**
requests a single plain-text test to that verified account address (never a
recipient supplied by the browser), limited to three/hour per user. No saved
business, lead or payment is required. A success means Yahoo accepted the message;
check the actual inbox/spam folder. Failure is deliberately sanitized; verify the
Yahoo app password and sending restrictions, and check for delivery before retrying
an ambiguous send. The test currently supports the selected Yahoo adapter only.

**Check PayPal setup** reports missing environment-variable names, or performs
read-only sandbox credential/plan-price/webhook-URL/event-registration checks if they are all present.
It never creates products, plans, webhooks, subscriptions or charges and never
claims launch readiness. Event registration is checked, but public reachability
and signed delivery are not tested. It is limited to five checks/hour per confirmed user. Both
checks require a valid session, same-origin POST and database rate limiter.

### Existing Yahoo mailbox alternative (no new paid email service)

Set `EMAIL_PROVIDER=yahoo`, `YAHOO_SMTP_USER` to the full mailbox address and
`YAHOO_SMTP_APP_PASSWORD` to its Yahoo app password. Existing credentials may be
reused without displaying or copying them. `EMAIL_FROM` and `BREVO_API_KEY` are
ignored in this mode: From is always the authenticated Yahoo mailbox, never an
unverified custom domain. Default provider remains Brevo when EMAIL_PROVIDER is
absent; unknown provider values fail closed.

Yahoo uses TLS SMTP on smtp.mail.yahoo.com:465. Nodemailer has bounded connection
and send timeouts, no SMTP debug logging, and no file/URL content access. A message
is marked sent only if the intended recipient is accepted. This is not proof of
inbox delivery or working credentials: readiness only checks variable presence.
SMTP has no provider idempotency guarantee. A stable Message-ID is only an aid for
investigation; ambiguous failures may have delivered. Review mailbox/provider
logs before manual retry; no automatic retries are performed. Yahoo does not
publish sending limits and recommends a dedicated provider for bulk email. This
is a low-volume workaround, not a guarantee of launch-scale email reliability.
Test a fictional saved lead and actual inbox receipt before enabling checkout.
This does not configure Supabase Auth's separate confirmation-email SMTP service.

References:
- https://help.yahoo.com/kb/SLN3697.html
- https://help.yahoo.com/kb/limits-sending-email-yahoo-mail-sln3353.html

## Payment health diagnostics

`GET /api/health` reports `billingConfig` without authentication or provider calls.
`missingVariables` contains only missing PayPal credential, plan and webhook
variable names, never their values. `configurationPresent` describes only those
variables; it does not include account, AI or email configuration (reported
separately), valid pricing, webhook coverage or provider connectivity.
`checkoutEnabled` reports the exact checkout switch; `modeValid` separately
checks sandbox mode or Live on Production. These fields are independent: an
enabled switch does not override missing credentials or an invalid mode.
`providerTransactionsVerified: false` means this endpoint does not verify real
transactions. `readyForTraffic` stays false; do not change it to hide failed or
unfinished acceptance tests. A successful health response proves the handler
responded, not that customers can pay or that a saved subscription exists.

## 3. PayPal sandbox first

Use your merchant's sandbox REST application. Create an active product and a
monthly recurring plan in that same sandbox merchant account. Configure and review
the intended price, currency and any setup fee. Do not use a free-trial plan:
this implementation requires a recorded nonzero payment before granting access.

Set `PAYPAL_MODE=sandbox`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, and
`PAYPAL_PLAN_FOUNDING`, `PAYPAL_PLAN_STARTER`, `PAYPAL_PLAN_GROWTH`, and
`PAYPAL_PLAN_ENTERPRISE`. Register `https://YOUR-DEPLOYMENT/api/paypal-webhook` with
subscription lifecycle and sale/refund/reversal events (or all events for your
sandbox app), and set its `PAYPAL_WEBHOOK_ID`. The webhook must be publicly
reachable by PayPal; protected previews will block external callbacks. Use a
separately approved public test deployment or configure a narrow webhook access
exception before claiming end-to-end success. Do not disable protection broadly.

Set `APP_URL` to your exact HTTPS deployment origin, then set
`CHECKOUT_ENABLED=true` in preview **only after all provider setup is complete**.
Redeploy. Use sandbox buyer accounts, never real payment details.

References:
- https://developer.paypal.com/api/subscriptions/v1/subscriptions-create
- https://developer.paypal.com/api/webhooks/v1/verify-webhook-signature-post

### Billing acceptance tests

- Checkout shows merchant, currency, initial/setup charge and recurring price.
- Cancelling approval leaves the widget inactive.
- Approval return alone does not activate access. A verified paid subscription does.
- Invalid signatures and mismatched owner/plan/subscription never activate access.
- Replay valid webhooks; send old events after new ones; inspect canonical status.
- Simulate a declined payment, suspended plan, cancellation, refund, reversal and
  dispute. Confirm the business loses access as your written policy requires.
  Refund/dispute handling may need a merchant-specific ledger before live launch;
  this implementation does not claim historical-payment entitlement suffices.
- Cancel from the dashboard and verify PayPal stopped future billing.
- Test support refund/restart procedures and publish your consumer/refund terms.

Live PayPal calls are blocked unless `PAYPAL_MODE=live` AND `VERCEL_ENV=production`.
Do not enable production checkout until sandbox tests and policy review pass.

## 4. Widget, AI, leads and email

Save a business profile with an exact HTTPS origin you control. Copy the dashboard
embed snippet to that site. Allow this app's script, stylesheet and API origin in
that site's CSP. Verify another website origin and missing/null Origin are denied.
Origin checks are not protection against scripted HTTP clients; configure bot/WAF
controls and spend alerts. IP quotas rely on Vercel's trusted `x-real-ip` header.

Test questions about hours, areas, policy, unknown facts and prompt injection.
No answer may claim lead capture, appointment confirmation or dispatch. AI errors
must display an unavailable message. Do not submit private data to the model.

Submit fictional leads with explicit consent. Verify DB record, owner's dashboard
and actual email inbox; cross-check name, phone, address and message. Simulate an
email outage, confirm the lead persists with failed status, restore email and
retry. Double-submit the same request ID and confirm only one DB record exists.
Verify direct anonymous table writes fail. Delete a lead from the dashboard.
Test mobile layout, keyboard operation, session expiry, rate limits, cross-origin
POST rejection, HTML payload rendering and body-size limits.

## No-grace recurring access policy

Apply `supabase/003_no_grace_billing.sql` to an existing database before releasing
this backend. New databases use the updated full schema. No paid deadline is
backfilled from an old active flag. A missing deadline forces a provider recheck;
a missing database column causes billing writes to fail closed.

The approved policy adds **zero grace**. Access requires ACTIVE, matching owner and
plan, a positive USD payment, zero USD balance, zero failed payments, no local
refund hold, at least one completed REGULAR cycle (or the explicitly configured
Founding introductory month paid in full at $299), valid last-payment and next-billing
timestamps, and a nonexpired paid-through deadline. Setup-only/free-trial evidence,
future or missing payment time, expired or inconsistent dates fail closed. The
conservative deadline is the earlier of PayPal's next billing date and one UTC
calendar month after the last payment (day clamped for February/short months).
At equality access expires. A rolled-forward next-billing date cannot perpetually
extend an old payment. This may deny legitimate delayed/irregular billing; reconcile
against actual provider transactions rather than adding an implicit grace period.
It is not a complete transaction ledger or proof of the amount allocated to each
period. Test PayPal month-end/renewal/retry event shapes before selling.

The deadline is stored server-side and checked on every widget request even with a
fresh five-minute billing cache. Expiry triggers a PayPal recheck so a verified
renewal can restore access; unavailable or ambiguous verification denies access.
Already-started requests are not retroactively revoked. Refund holds and cancellation
clear the deadline. External failures/refunds may take up to the five-minute sync
interval to be observed; webhook events lacking a subscription reference still
require merchant reconciliation. Do not claim full dispute-ledger handling.

## 5. Launch gates

- Complete provider-backed tests above; do not mark mocks as integration tests.
- Publish final privacy/consumer/refund terms and a retention schedule.
- Configure data retention/cleanup, backups, recovery, incident contact, alerts,
  Supabase SMTP and abuse defenses; request an independent security review.
- Add account recovery UI/MFA and automated retention if required by your policy.
- Decide/implement the precise refund/dispute entitlement policy and recurring
  payment-failure handling. Review AI responses and accessibility.
- Approve and merge the PR only when ready to replace production. Merging to main
  may trigger a production deployment because the repository is connected.

## Original-design automation update

The landing page now preserves the original uploaded CSS/layout while its four plan
buttons route to the account/dashboard workflow. It no longer initiates PayPal.me
payments or requires a mailto onboarding brief. Business profiles are saved through
the authenticated backend. Explicit visitor inquiry forms save leads and trigger
email notifications; failures remain visible and retryable in the private dashboard.

Configure FOUR PayPal recurring plan IDs instead of the old single PAYPAL_PLAN_ID:

| Key | First month USD | Ongoing monthly USD | Setup USD | Environment variable |
| --- | ---: | ---: | ---: | --- |
| founding | 149 | 149 | 0 | PAYPAL_PLAN_FOUNDING |
| starter | 149 | 149 | 299 | PAYPAL_PLAN_STARTER |
| growth | 299 | 299 | 499 | PAYPAL_PLAN_GROWTH |
| enterprise | 599 | 599 | 999 | PAYPAL_PLAN_ENTERPRISE |

Each must be ACTIVE with no quantity-based price or additional tax. All four new
sales plans use one indefinite monthly REGULAR cycle (sequence 1), with no trial.
Founding is $149/month with $0 setup and no introductory charge. Use the intended
sandbox merchant's matching plan; do not reprice existing subscribers. Historical
$299 paid-intro Founding entitlement checks remain solely for existing subscriptions
with their stored plan IDs. They still require matching owner/plan, the full $299
introductory payment, completed cycle evidence and all no-grace checks. New Founding
subscriptions require a paid REGULAR cycle just like the standard tiers. Test
provider cycle/payment shapes, renewal, failed payment and cancellation before launch.
See [PayPal billing cycles](https://developer.paypal.com/api/subscriptions/v1/definitions/plan). The server retrieves the PayPal plan
and refuses checkout if these amounts, currency or cadence do not match. Configure
setup failure cancellation and a payment-failure threshold appropriate to your
published policy in PayPal. Do not enable checkout until provider tests pass.
If the database schema already exists, apply `supabase/002_plan_selection.sql`.
A fresh database should use the full schema instead. A checkout locks its selected
plan before PayPal creation to prevent conflicting requests; changing a locked
plan requires merchant support. Never clear a lock without checking PayPal first.

After PayPal returns, the dashboard automatically checks canonical billing state
(up to four attempts); verified webhooks continue synchronizing state. A pending
payment never enables the widget. Automated paid activation is code-complete but
NOT provider-verified. No recurring background email retry worker is included;
initial email is automatic, failed deliveries remain visible for retry.

The user's separate Gemini project/configuration has not been altered or connected
by this change. The earlier draft's optional AI Gateway widget adapter remains;
using the existing Gemini service in that widget still requires its actual server
integration contract. Do not claim this preview tests the separate Gemini app.

This is a hosted application with a database and server functions, not a standalone
HTML replacement. The downloadable sample is still a local scripted demonstration;
its plan links return to the hosted account workflow. Production remains unchanged.


## Conversation controls acceptance (before selling)

On an authorized test website with an active sandbox-paid business and configured
AI provider, verify the live widget at desktop and mobile widths:
- Open/close, Send and follow-up context; optional `data-title` renders only text.
- Stop during a pending response, then send again; no stale answer may appear.
- New Chat while pending clears the feed/context, preserves callback form details,
  and never deletes already saved inquiries or claims to delete provider records.
- Provider/network failure shows a dismissible error, not a fabricated answer.
- Long conversations retain at most 40 displayed messages and five completed
  context turns / 6,000 characters. Old turns are no longer available to the model.
- Phone numbers are masked on screen only; explain this limitation to customers.
- Re-run origin, inactive billing, quota, consent, lead persistence and email tests.

The supplied React/Next.js examples were adapted into the existing vanilla app;
there is no framework migration or token streaming. The shell and PowerShell
attachments only inspect source; neither belongs in deployed application code.
Automated tests use mocked providers and a DOM implementation. They are not proof
of real model responses, cross-origin customer installation, billing or delivery.


## Light reference landing acceptance

The new public landing follows the supplied HTML’s layout and colors, with honest
scripted-demo and prelaunch labels. Verify desktop/mobile hero and simulator,
configuration reset, all four scenarios, fictional inquiry copy, ROI sliders,
all four plan buttons, onboarding selector, and navigation into the existing
account gate. Test that local CSS/fonts load under the unchanged CSP. The public
simulator sends no AI requests and persists no localStorage records. Confirm real
billing and live customer installation separately; the demo is not that proof.


## Subscription regression fixes

Automated tests cover strict USD paid entitlement, failed recurring payments,
invalid/live-preview mode readiness, same-preview PayPal return URLs, resumed
subscription owner/plan binding, cancellation retry reconciliation and a refund
hold written concurrently with billing verification. Dashboard DOM tests cover
plan-claim locking, disabled/serialized billing actions, reauthentication after a
PayPal return and cancelled approval messaging. These use mocked providers, not
real payments. A reported payment failure removes entitlement at the next verified
sync even before PayPal suspends the subscription; review this no-grace policy.

For authenticated browser acceptance, use the memory-only fixture below (never a
password in source or chat). Complete the four current sales plan IDs, webhook
registration and configured email service before testing buyer
approval, actual charges, webhook delivery, refunds or cancellation against PayPal.
The Vercel PayPal connector does not populate this application's separate
`PAYPAL_PLAN_*`/`PAYPAL_WEBHOOK_ID` configuration. Do not enable checkout or promote
the application until the provider-backed acceptance checklist passes.


## Uploaded PayPal route compatibility

The secure backend also accepts `POST /api/paypal/create-subscription` and
`POST /api/paypal/webhook`. Existing `/api/checkout` and `/api/paypal-webhook`
remain supported. Register only one webhook URL for this integration; do not
register both aliases for duplicate deliveries. The existing Vercel wildcard
rewrite already forwards these routes to the ES-module function; do not replace
it with the uploaded CommonJS `server.js` handler.

The checkout alias requires the same confirmed login, saved business, exact Origin,
server-selected price validation, checkout enable switch, sandbox-only Preview,
owner/plan binding and idempotency as the original. Supply `planKey` (or `plan`)
as exactly `founding`, `starter`, `growth` or `enterprise`. Conflicting keys and
label-only/unknown plans are rejected, never silently mapped to another price.
Responses include `ok`, `subscriptionId`, `status` and `approvalUrl`, plus `url`
for existing callers. Client-supplied owner/email/return/cancel URLs are ignored;
the backend uses its authenticated owner and validated dashboard origin.

The webhook alias retains signature verification, canonical subscription lookup,
refund holds and no-grace checks. It does not activate from an event label alone.
This is PayPal route compatibility, not wholesale installation of the uploaded
health/Gemini/lead endpoints. No unrestricted chat or lead route was introduced.
Missing merchant plan/webhook settings, migration 003 and all real-provider launch
gates still apply. No Live mode or Production release is implied by these aliases.

## Uploaded widget adapter acceptance

1. Finish the existing Supabase migrations, confirmed-account setup, AI/email
   configuration and sandbox billing acceptance above in Preview first. Health
   configuration booleans are not provider, database, or payment verification.
2. Save the exact website origin in the business profile. The API uses that
   business record, not a global `TENANTS` list. An origin contains only scheme
   and host, such as `https://best-ai-assistant.vercel.app`, with no path. It is
   approved only if that exact origin is saved for the actual business.
3. Prefer the generated `data-business` snippet. For the uploaded public key,
   set `WIDGET_LEGACY_BUSINESS_ID` to that same business UUID. This is a public
   identifier, not an owner credential. Redeploy after setting it. Do not bind it
   to an arbitrary/first business. No new database migration is needed for the
   adapter itself; all earlier migrations remain required.
4. Check `/widget.js` is JavaScript and `/api/health` is JSON. In a browser on the
   authorized website, check OPTIONS followed by POST `/api/widget/chat`, chat,
   consented inquiry persistence and email acceptance. Check wrong origin,
   inactive/expired/held billing and quota exhaustion fail closed. The original
   script sends no query ID during preflight, so it requires the explicit legacy
   binding even before sending its key header.
5. Verify `/api/owner/leads` returns 401 signed out even with a bearer token,
   and only the signed-in owner's leads signed in. Verify two tenants cannot
   read, delete or retry each other's leads. The existing app dashboard uses its
   normal session APIs; no new shared owner secret is needed.
6. Configure Production separately only after Preview acceptance. Missing
   Production account/AI/provider settings cannot be repaired by setting an
   unused OWNER_API_SECRET or redeploying an otherwise unconfigured backend.
   Do not enable checkout or promote until the earlier release gates pass.


## Authenticated Preview smoke fixture (real login, no bypass)

`npm run e2e:preview -- https://EXACT-PREVIEW.vercel.app` opens a fresh local
Chromium browser, waits for you to sign in normally, and verifies the authenticated
workspace at desktop and mobile widths. It never manufactures an identity or marks
a business paid. It does not change production code, Supabase Auth settings, email
confirmation, database isolation or billing entitlement.

### One-time prerequisites

- Have Vercel CLI installed and authenticated for team `toppphlyte`.
- Run `npm ci`, then `npx playwright install chromium`. On Linux, install the
  browser's system dependencies if the Playwright installer requests them.
- Use an existing **confirmed test account**, not a customer or operator account.
  Sign in directly in the browser opened on your own machine. Do not put passwords,
  tokens or session cookies in shell arguments, source, chat or screenshots.
- If no test account exists, establish one using normal signup and complete email
  confirmation first. Creating an account writes to Supabase: before doing this,
  verify Preview uses the intended isolated Supabase test project. Shared environment
  scope alone does not prove database isolation. This script does not create accounts,
  confirm emails or seed/delete database records.
- Use the exact immutable READY Preview deployment origin (not production or a branch
  alias). `vercel inspect <deployment> --scope toppphlyte --json` gives its URL.
  The fixture independently checks the live team/project/Preview/READY metadata
  before opening it; it refuses production, aliases and credential-bearing URLs.

### Run

```sh
npm run e2e:preview -- https://EXACT-PREVIEW.vercel.app
```

The placeholder must be replaced with the inspected deployment origin. Complete
Vercel protection login in the opened browser if prompted, then normal application
login, within five minutes. Browser access is not inherited from Vercel Agent or
your usual browser. A graphical desktop is required; this is an operator-assisted
fixture, not unattended CI or an authentication mechanism for Vercel Agent's browser.

The fixture blocks application writes other than login during setup. Signup,
profile saves, emails, billing refresh/cancellation/checkout and widget writes are
blocked, including automatic billing-return actions. After login, even further
login writes are blocked. It checks `/api/account`, normal workspace visibility,
sandbox mode and configuration flags at 1280×800 and 390×844. It uses the same real
session in memory for both contexts; it does not print the identity or save cookies,
passwords, storage state, screenshots, traces or a browser profile. Closing the
browser discards its local session; the server session still has its normal expiry.
Every run requires normal login again. The command exits nonzero on failure, an
expired session, protection blocking access, or a missing login.

**This removes the missing reusable authenticated-test harness, not the need for an
operator-controlled test identity.** The Agent cannot inherit your login through this
workflow. A pass proves real authenticated workspace access only. It does not prove
signup confirmation, applied migrations/RLS, PayPal authentication/payment/webhooks,
paid activation, AI output, saved leads, inbox delivery, cancellation or refunds.
The write-blocking fixture deliberately cannot run those acceptance steps. Use the
provider-backed checklist above in the separate test environment with explicit
approval before performing writes, spending or cancellation. Do not enable checkout
or promote based only on this smoke test.


## Provider diagnostic results

The signed-in **Check PayPal setup** action now attempts all four independent
sales-plan lookups and the webhook lookup after authentication succeeds, rather
than hiding downstream failures behind the first failed resource. Failed lookups
are reported together; completed checks distinguish price/configuration matches
from mismatches. A successful lookup alone is not a price match. One short-lived
token is reused only within the invocation. These remain read-only provider
requests; no plan, webhook, subscription, payment or billing state is created or
changed. Authentication failures still stop resource requests. Existing confirmed
session, exact Origin and rate-limit requirements remain in effect. Missing
configuration is still reported before any provider request. A matching webhook
URL is not proof of external reachability, subscribed event coverage or signed
delivery. No result from this diagnostic enables checkout or claims launch readiness.

The signed-in **Send me a test email** action maps allowlisted SMTP library codes
to safe guidance for authentication rejection, timeout, connection/TLS failure and
sender/recipient rejection. It never echoes provider responses, addresses,
commands or credentials. Unknown failures keep generic guidance. It does not
retry automatically, change the Yahoo adapter, or weaken TLS checks. Always check
inbox/spam/provider records before retrying an ambiguous send. The diagnostic
cannot rotate a Yahoo app password or establish actual inbox receipt.

## Self-service password recovery (disabled by default)

The sign-in page now links `/recovery.html`. The backend uses Supabase's recovery
OTP flow: `POST /auth/v1/recover`, `POST /auth/v1/verify` with fixed type `recovery`,
then `PUT /auth/v1/user` authorized only by the returned user access token. No admin
reset, unconfirmed identity, caller-supplied token or account bypass is accepted.
Recovery access/refresh tokens never enter browser responses, URLs or storage.

Provider references:
- https://supabase.com/docs/guides/auth/auth-email-templates
- https://supabase.com/docs/guides/auth/passwords
- https://github.com/supabase/auth/blob/master/openapi.yaml

Before enabling on the **confirmed isolated test Auth project**, configure its
Reset password email template to include `{{ .Token }}` (numeric code), rather
than relying on a default session-in-fragment link. Use custom SMTP if required by
the provider. Do not change templates on a shared Production identity project as
part of Preview testing. A minimal template for operator review is:

```html
<h2>Reset your BEST AI HELPER password</h2>
<p>Enter this one-time code on the recovery page you opened:</p>
<p>{{ .Token }}</p>
<p>If you did not request a reset, ignore this email. Never share this code.</p>
```

Leave `PASSWORD_RECOVERY_ENABLED=false` or unset until the template, email sending,
rate limits and intended OTP length (6–10 numeric digits) are configured. Changing
provider settings or Vercel environment variables requires separate authorization.
If the provider requires CAPTCHA, this form does not currently collect its token:
keep recovery disabled until the appropriate CAPTCHA flow is integrated and tested;
do not turn provider protection off to make a test pass.

Enable the flag only for an authorized Preview test, then use an operator-controlled
confirmed test account on your own device. Never paste passwords, OTPs or cookies
into chat. Verify receipt, a successful reset and sign-in with the new password;
confirm the old password fails, wrong/expired/replayed codes fail, unknown-email
requests do not reveal account existence, foreign Origin is rejected and rate
limits fail closed. Test provider outages and uncertain-update guidance. Test an
account with MFA/reauthentication requirements before claiming support for it.

A successful reset clears this browser's app cookie and requires normal sign-in.
Do not claim every existing session ends immediately: previously issued access
sessions may last until provider expiry. Recovery request email acceptance is not
inbox receipt. When updating a password is unconfirmed, try normal sign-in before
requesting a new code; do not blindly repeat a consumed code. Code/password fields
are cleared after every completion attempt, including errors. The existing
`e2e:preview` fixture deliberately blocks these writes and cannot certify recovery.

The new support page documents implemented limits and manual support procedures,
not a new SLA or completed legal policy. `docs/CUSTOMER-POLICIES-DRAFT.md` contains
non-effective draft terms/refund/retention proposals requiring owner/legal approval.
No retention deletion job, live billing, provider configuration or Production
release is enabled by adding these files. All earlier launch gates still apply.

## Unattended public browser smoke and CI

Use the already-installed Playwright library; no additional E2E framework or AI
model credential is needed. Install and run on your machine:

```sh
npm ci
npm run e2e:install
npm run e2e
```

On Linux CI, `npx --no-install playwright install --with-deps chromium` installs
Chromium's system dependencies too. The runner builds the real static assets and
uses an ephemeral HTTP loopback port, not a customer/production URL. It launches
its test-only server with an allowlisted minimal environment (no provider keys,
Node loader hooks, app configuration or Vercel credentials). The server denies
all writes and all but the explicitly safe status/health/signed-out read routes.
The actual status handler reports services unconfigured. No fake customer identity,
paid activation, successful AI response or notification delivery is supplied.

At desktop and mobile viewports it checks the public scripted demo's configuration,
all four scenarios and reset, manual question entry, ROI calculations, all four
plan buttons, onboarding selector, signed-out dashboard, disabled billing, recovery
configuration handling, support/privacy links, private-API 401 responses, local
fonts/assets, JavaScript errors and absence of public browser storage. The browser
blocks external requests and any request other than GET/HEAD/OPTIONS. No provider
write can be silently counted as a pass. The runner serializes viewports, limits
step/navigation timeouts and has a 150-second browser-work budget. Startup failure,
missing Chromium, a failed assertion or inaccessible target exits nonzero.

Artifacts are public-only screenshots and `test-results/public-e2e/report.json`.
The report always states `providerTransactionsVerified: false` and `salesReady:
false`, even on success. No trace, video, browser profile, auth state, account
identity, password, OTP, raw provider response or session cookie is recorded.
The prepared GitHub Actions template runs regressions, syntax checks, `npm audit` and this
suite; artifacts expire after seven days. It uses read-only repository permissions,
no application secrets, and no `pull_request_target` execution. The workflow does
not promote deployments, merge code, change branch protection, register a Vercel
Deployment Check or enable live billing. If Actions requires approval or is disabled,
the workflow will not run until the repository operator resolves that separately.

### One-time CI installation by the repository operator

The runner is published, but **CI is not enabled by this change**. The publishing
service rejected `.github/workflows/public-e2e.yml` with `workflow_file_not_allowed`:
its token cannot create or change Actions workflows. Changing the GitHub App's
permissions or installation repository access does not repair this restriction.
The exact prepared workflow is committed as `docs/public-e2e.workflow.yml` instead.

From your own checkout of the feature branch, add it using your normal GitHub access:

```sh
mkdir -p .github/workflows
cp docs/public-e2e.workflow.yml .github/workflows/public-e2e.yml
git add .github/workflows/public-e2e.yml
git commit -m "Enable public browser smoke CI"
git push
```

Do not merge to main or enable live checkout as part of installing this file.
Check the resulting GitHub run; a prepared template or local pass is not proof that
GitHub-hosted CI ran. No application secrets are needed for this public suite.

### Optional public Preview check from your own machine

```sh
npm run e2e:public -- --preview https://EXACT-PREVIEW.vercel.app
```

Use the exact immutable deployment origin. An authenticated Vercel CLI read first
requires the best-ai-assistant project, toppphlyte team, READY state and Preview
environment; production and alias targets are rejected. The browser then requires
same-origin public read access and sandbox mode. It has no saved protection or
application session. If protection redirects/challenges it, it fails instead of
turning protection off or marking the run passed. In the Agent environment deployed
browser checks use PreviewBrowser, not sandbox network workarounds. This local
command does not create a bypass token or take a credential argument.

An automated public pass covers no authenticated workspace or provider transaction.
Use the existing operator-assisted `e2e:preview` fixture for authenticated read-only
smoke and the provider-backed acceptance checklist for actual payments, webhooks,
paid activation, AI replies, durable inquiries, inbox receipt and cancellation.
Never treat either public smoke or mocked regression tests as those acceptance tests.

## Reconciling a saved PayPal subscription lookup 404

The signed-in workspace now displays **Billing reference for troubleshooting** in
the subscription section: the saved subscription ID and the **current** PayPal lookup
environment. These fields use the already owner-authenticated account response;
no additional provider request or database write occurs by displaying them. They
are rendered as text, cleared on session expiry and absent from the signed-out
workspace. Do not log them publicly or share them in public issue threads.

The current lookup environment does not record which environment or merchant
originally created a historical subscription. A matching plan/webhook diagnostic
proves neither that the saved subscription exists nor that any payment occurred.
A 404 is not justification to clear an ID, change mode or create a replacement.
Compare the saved reference against the correct merchant/environment's provider
records first, then approve a specific repair supported by those records. No
automatic reassignment, record reset or subscription creation is implemented.


## Checkout callback registration safeguard

Before creating **or resuming approval for** a subscription, checkout now reads the
configured PayPal webhook with the application's current merchant credentials.
It refuses to proceed if that lookup fails, the exact callback URL is not
`APP_URL` plus `/api/paypal-webhook` (or the supported `/api/paypal/webhook` alias),
or required events are absent. A lookup failure does not clear the saved subscription,
change its plan, or create a replacement. Billing refresh and cancellation remain
available independently of this new-checkout gate.

Register all events (`*`), or every one of:

- `BILLING.SUBSCRIPTION.CREATED`, `BILLING.SUBSCRIPTION.ACTIVATED`
- `BILLING.SUBSCRIPTION.UPDATED`, `BILLING.SUBSCRIPTION.EXPIRED`
- `BILLING.SUBSCRIPTION.CANCELLED`, `BILLING.SUBSCRIPTION.SUSPENDED`
- `BILLING.SUBSCRIPTION.PAYMENT.FAILED`
- `PAYMENT.SALE.COMPLETED`, `PAYMENT.SALE.REFUNDED`, `PAYMENT.SALE.REVERSED`

The read-only **Check PayPal setup** diagnostic uses the same rules and reports
missing event names. Register only one callback, not both aliases. This code reads
registration; it never changes merchant configuration. A correctly registered URL
can still be blocked by deployment protection, firewall rules or provider delivery
failures. Confirm a real signed sandbox callback and paid activation before launch.
The saved-subscription 404 still requires merchant/environment reconciliation; this
guard is not a repair or replacement for that record. Production credentials,
isolated database/migrations, real-provider acceptance, final customer policies,
retention automation and separate production release remain outstanding gates.

PayPal references:
- https://developer.paypal.com/subscriptions/webhooks
- https://developer.paypal.com/api/webhooks/v1/webhooks-post

## Optional durable PayPal event receipt/audit tracking (migration 004)

This increment preserves the existing Supabase billing implementation. It does not
install the supplied Express/Redis/Gemini backend or change paid entitlement.

1. Review `supabase/004_paypal_event_audit.sql` after schema/002/003 in an isolated
   test database first. Use the **verified migration workflow below** to dry-run,
   then apply it. The migration creates two RLS-enabled tables and a service-role-only
   metadata recording function; the verifier asserts it does not alter business rows.
2. Leave `PAYPAL_EVENT_AUDIT_ENABLED` unset/false until migration permissions and
   execution are verified. Enable it only in the intended test environment, then
   create a new Preview deployment. Never enable it against an unmigrated database.
3. Use genuine signed Sandbox deliveries with an operator-confirmed test identity.
   Verify received/applied phases, repeated-delivery counters and failure/retry
   behavior. Verify canonical billing and persistent refund holds still control
   access. Invalid signatures must create no event/audit records.
4. Authorize Production migration and flag rollout separately after acceptance.
   Turning the flag off restores the prior billing flow; keep audit tables/history.

The records contain mode, configured webhook ID, provider event ID/type, payload
hash and timestamps/phases, not raw payloads, credentials, buyer details or signature
headers. Hashing is not anonymization; treat these identifiers as restricted
operational metadata and establish a retention policy. Table DML is denied to
application roles except the narrowly scoped recording function. A database owner
can still change records: this is not tamper-proof or immutable against operators.

Each recording call updates receipt metadata and inserts its audit row atomically.
The receipt, external provider lookup, business update and completion audit are
**not** a single transaction or exactly-once workflow. `received`/`failed` without
`applied` needs investigation. Every verified repeat is reconciled again; no event
is skipped merely because a receipt exists. Canonical provider checks and billing
holds, not the ledger, authorize access. `applied` means handler completion, not
that a payment was made, a business matched, or activation occurred. Events without
an identifiable subscription still need manual provider reconciliation. This is
webhook processing history, not a complete financial/cancellation/refund ledger.

### Verified Migration 004 workflow (before applying it)

Use `npm ci` (including development dependencies), Node.js per `package.json`, and
an installed PostgreSQL `psql` client. Configure a **local** libpq service named
`isolated-migration-test` for the isolated test database, including its required TLS
settings; keep credentials in your local password file/secret configuration, not
in a command, repository, chat, or shell history. Run as the migration owner with
full unfiltered access and permission to create objects, grant privileges and lock
tables. Do not run this against the shared Preview/Production database.

```sh
# Default: snapshots + migration + assertions, then ROLLBACK (nothing persisted).
PGSERVICE=isolated-migration-test npm run verify:migration:004

# Only after reviewing a successful dry run, and with migration approval:
# This DOES apply and COMMIT Migration 004 to the configured database.
PGSERVICE=isolated-migration-test npm run verify:migration:004 -- --apply
```

The command runs the following in **one psql connection and one transaction**:

- Locks `public.businesses`, which actually stores this project's subscription
  state. It also locks/checks `public.subscriptions` if that legacy/custom table
  exists; it never assumes a nonexistent subscriptions table is the source of truth.
  Missing `businesses` is an error, not an empty successful snapshot.
- Captures every existing row before migration, plus ordered column definitions
  (types, defaults, nullability, identity/generated attributes and collation),
  primary/foreign/unique/check constraints, indexes, RLS/policies, owner and table-level grants.
  Full rows remain in session-local temporary tables, never printed or exported.
- Runs the checked-in Migration 004 and compares rows using **EXCEPT ALL in both
  directions**, preserving duplicate multiplicities. Separately asserts unchanged
  table identity/schema/keys/constraints. Any mismatch aborts before COMMIT.
- Compares the exact `public.paypal_webhook_events`, `public.paypal_webhook_audit`
  and six-text-argument `public.record_paypal_event` definitions against the same
  reviewed migration executed in an isolated in-memory PGlite reference database.
  This includes table structure, keys/checks/FK, RLS, function body, signature,
  security-definer setting and search path, rather than fuzzy object-name matches.
  Checks effective table/column/function permissions for anon, authenticated and
  service_role too. Existing audit objects cause failure; this is not a repair or
  post-hoc acceptance tool for a migration that was already applied.

[SHARE ROW EXCLUSIVE locks](https://www.postgresql.org/docs/current/explicit-locking.html)
block concurrent writes/schema changes to the protected tables until transaction
end while permitting ordinary reads. Schedule a quiet maintenance window even in
test: waiting writers may time out. Lock acquisition times out after 5 seconds;
each statement times out after 60 seconds. RLS filtering is disallowed so a partial
snapshot cannot silently pass. Reference/target PostgreSQL catalog-format differences
can fail closed and require review; do not bypass checks to force application.

On failure the client exits, rolling back any open transaction. If connectivity
fails around COMMIT, inspect database state before retrying; do not assume rollback.
The runner suppresses database diagnostics to avoid leaking row/credential values.
A pre-migration baseline cannot be reconstructed after the fact: if 004 was already
applied, use a genuine earlier backup/snapshot for preservation evidence. Passing
checks show equal before/after row values/multiplicities and the catalog properties
listed above, not that no intermediate operation occurred, full database identity,
or real PayPal acceptance. This workflow does not enable the feature flag, rebuild
deployments, contact PayPal, or authorize a Production migration.

Regression tests run with `node --test test/migration-004.test.js` (also included in
`npm test`) using only isolated in-memory databases and synthetic customer data.
They do not establish hosted Supabase acceptance or exercise multi-session locks.
