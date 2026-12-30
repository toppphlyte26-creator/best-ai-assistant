# BEST AI HELPER — Supabase + AI Gateway release runbook

**An execution checklist, not launch approval or evidence that any gate passed.**
This adapts the useful acceptance gates from the standalone Express launch notes.
Do not install that backend, replace `lib/app.js`, change the existing CSP/framing/
widget CORS headers, or add Redis, Gemini, admin provisioning tokens or a second
public chat API to follow this runbook. Use SETUP.md for the full implementation
contract and limitations. Customer money must not be collected for an unverified
service on the strength of a static checklist.

## 0. Confirm the repository routes and variable names

Use this repository's existing handlers, not the filenames or endpoints in a
checklist written for another backend. `vercel.json` rewrites `/api/:path*` to
`/api?route=:path*`; `api/index.js` delegates to `handle` in `lib/app.js`.
There is no `api/paypal/subscriptions.js` file to configure.

| Operation | Implemented endpoint | Boundary |
| --- | --- | --- |
| Create subscription and return approval link | `POST /api/paypal/create-subscription` (alias of `POST /api/checkout`) | Confirmed account, business profile, exact application Origin, checkout gate and provider setup checks; does not itself prove payment |
| Read saved business/billing state | `GET /api/account` | Authenticated owner only; does not refresh PayPal state |
| Refresh canonical subscription state | `POST /api/billing-refresh` | Authenticated owner and exact application Origin; contacts PayPal and updates business state, so this is not a read-only check |
| Receive signed PayPal events | `POST /api/paypal/webhook` (alias of `POST /api/paypal-webhook`) | PayPal signature verification with `PAYPAL_WEBHOOK_ID`; register only one alias per integration |
| Configuration diagnostics | `GET /api/health`, `GET /api/status` | Signed-out configuration presence only, not provider testing or sales approval |
| Inspect configured plans and webhook | `POST /api/payment-setup` | Authenticated **Check PayPal setup** action; read-only provider lookups, no resource creation or charges |

`POST /api/paypal/subscriptions/create` and `GET /api/paypal/subscriptions` are
not implemented. Do not replace the existing billing routes or weaken their
session, Origin, signature or paid-entitlement checks to match those names.

The four current plan ID variable names are:

```text
PAYPAL_PLAN_FOUNDING
PAYPAL_PLAN_STARTER
PAYPAL_PLAN_GROWTH
PAYPAL_PLAN_ENTERPRISE
```

Do not substitute `PAYPAL_PLAN_ID_FOUNDING` or `PAYPAL_PLAN_ID_TIER1/2/3`.
The payment mode variable is `PAYPAL_MODE`, not `PAYPAL_ENV`. The callback must
match the environment's `APP_URL` plus one supported webhook path; `WEBHOOK_URL`
is not consumed by this app and setting it does not register a callback at PayPal.

Neither `scripts/paypal-connect.mjs` nor `scripts/verify-api.sh` exists here.
`--confirm-live`, `EXPECTED_ORIGIN`, `ALLOW_PROD_TARGET`, `REQUIRE_LIVE_PAYPAL`,
`REQUIRE_PUBLIC_CHECKOUT` and `ADMIN_PROVISION_TOKEN` do not implement a setup or
verification flow in this repository. Do not create an admin provisioning token
or paste secrets into chat to satisfy those examples. Use the existing preflight
command in section 4 and the authenticated setup diagnostic instead. Neither
turns on checkout or certifies successful provider transactions.

**This checklist records requirements, not completed work.** Database isolation,
provider configuration, hosted migrations, real signed callbacks and operator-assisted
acceptance still need separate evidence. Keep Preview in Sandbox; leave checkout
disabled until its environment is configured and its acceptance work is authorized.
Do not enable Live customer sales solely because this checklist is present.

## 1. Protect the current app, data and payment references

- Identify the exact project, team, commit and environment before each operation.
- Record current deployment IDs/alias mappings and feature-flag state privately.
- Preserve existing subscriptions and historical pricing. A reference beginning
  `I-` is a subscription, not a `P-` plan or an Orders API resource.
- For the historical Sandbox subscription returning 404, retain its creation and
  approval/payment evidence, environment, merchant/app identity and PayPal support
  reference. Reconcile through the correct merchant; do not clear the reference,
  mark it paid, switch to Live to bypass failure, or create replacement billing.
  Repeated retries after days of 404 are not a reconciliation strategy.
- Confirm safe test-data separation. Separate hostnames/credentials do not isolate
  Supabase data when Preview and Production use the same database. Never cancel,
  refund, delete or mutate customer records as part of testing. Use an explicitly
  authorized fictional test identity/business with a confirmed login. If safe
  separation is unconfirmed, stop writes and resolve it before acceptance.

## 2. Local checks (no provider credentials required)

From the app repository using its existing lockfile and Node 22+:

```sh
npm ci
npm run check
npm test
npm run e2e:install
npm run e2e:public
npm audit
```

Investigate failures; do not weaken tests. The public browser suite uses isolated
unconfigured providers and blocks writes. Syntax checks, mocks and local public
browser passes do not prove deployed auth, provider connectivity or a real sale.

## 3. Verify actual configuration, not legacy variable names

| Component | Current app configuration |
| --- | --- |
| Application/Auth/database | `APP_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` |
| AI | `AI_MODEL` plus supported AI Gateway key or request-scoped Vercel OIDC configuration |
| Email | `EMAIL_PROVIDER`; Yahoo uses `YAHOO_SMTP_USER` and `YAHOO_SMTP_APP_PASSWORD`; Brevo uses `BREVO_API_KEY` and `EMAIL_FROM` |
| PayPal | `PAYPAL_MODE`, matching `PAYPAL_CLIENT_ID` / `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID` |
| Four current sales plans | `PAYPAL_PLAN_FOUNDING`, `PAYPAL_PLAN_STARTER`, `PAYPAL_PLAN_GROWTH`, `PAYPAL_PLAN_ENTERPRISE` |
| Checkout gate | `CHECKOUT_ENABLED` — leave Production disabled until acceptance and explicit enablement approval |
| Event audit | `PAYPAL_EVENT_AUDIT_ENABLED` — enable only after migration 004 and hosted verification |

Keep Sandbox credentials scoped to Preview, Live credentials to Production. Preview
must use Sandbox mode. A changed variable requires a new deployment. Do not change
Production mode or overwrite Live credentials as a Sandbox test shortcut. Enter
secrets privately in environment settings or supported local prompts, never chat,
source files, URLs or command-line literal examples. A Yahoo normal password is
not the SMTP app password; an auth rejection requires provider/account correction,
not blind email retries. Check inbox/provider evidence for ambiguous delivery.

Verify database schema/RLS through migration 003 and migration 004 permissions if
audit recording is enabled. Existence checks alone do not establish tenant isolation
or successful hosted RPC execution. Migration verification tooling is maintained
separately in PR #3; do not assume it is merged into this branch. Keep deployment,
migration and flag changes individually authorized, with recovery steps.

## 4. Read-only public preflight and authenticated diagnostics

Run on your own machine in an authorized network environment:

```sh
npm run preflight -- https://EXACT-PREVIEW.vercel.app sandbox
```

This sends four signed-out GETs only. It neither takes an admin token nor bypasses
protection. Use an immutable Preview origin, not a moving branch hostname, when
recording commit-specific evidence. Exit 0 means configuration and signed-out
boundaries matched; `salesReady` and `providerTransactionsVerified` remain false.
Checkout need not be enabled and recovery need not be configured to pass preflight.

Sign in normally, then run **Check PayPal setup**. Verify selected environment,
all four prices, callback URL and required events. Run **Send me a test email** once
and check actual inbox/spam receipt. These actions are not payment approval. No
password, one-time code, access cookie, app password or API secret belongs in the
acceptance report. A successful registration check does not prove external signed
delivery. A public HTTP 200 or health flag is not paid activation.

## 5. Callback routing and event registration

Register exactly one supported callback per merchant integration: the environment's
`APP_URL` plus `/api/paypal-webhook` OR `/api/paypal/webhook`. Do not register both
aliases for duplicate delivery. Keep the existing API rewrite: it routes requests
to the real handler and must not be removed to follow the alternate runbook.
Sandbox callbacks must reach a Sandbox deployment and Live callbacks a Live
Production deployment. Recheck branch aliases after releases: rebuilding a feature
branch to Production can move its branch hostname. Restore intended Preview routing
without moving the live hostname. Deployment protection/firewalls must permit
legitimate provider delivery without weakening signature validation or exposing
all private previews.

Required subscription integration events (or the provider wildcard registration):

- `BILLING.SUBSCRIPTION.CREATED`
- `BILLING.SUBSCRIPTION.ACTIVATED`
- `BILLING.SUBSCRIPTION.UPDATED`
- `BILLING.SUBSCRIPTION.EXPIRED`
- `BILLING.SUBSCRIPTION.CANCELLED`
- `BILLING.SUBSCRIPTION.SUSPENDED`
- `BILLING.SUBSCRIPTION.PAYMENT.FAILED`
- `PAYMENT.SALE.COMPLETED`
- `PAYMENT.SALE.REFUNDED`
- `PAYMENT.SALE.REVERSED`

Do not substitute a shortened event list, or claim generic Capture/Orders/dispute
coverage merely by registering extra event names. The handler needs an identifiable
subscription to set its billing hold; events without one require manual provider
reconciliation. Invalid signature verification must fail closed. A webhook simulator
or CREATED event alone is not evidence of actual payment or entitlement.

## 6. Operator-assisted Sandbox acceptance

Use the separate authorized test business, a controlled website and Sandbox buyer
funds only. You must complete private confirmation/login and PayPal approval on your
own device. Do not bypass authentication or manufacture a paid test identity.

| Gate | Required evidence |
| --- | --- |
| Identity and profile | Confirmed test-account login; exact HTTPS origin saved; wrong tenant cannot read or modify another tenant's records |
| Setup | Sandbox environment; correct initial/monthly USD price and fee; all plan and event checks match |
| Checkout | One authenticated checkout; retry/concurrent requests do not produce duplicate subscriptions; approved final provider price matches offer |
| Callback and audit | Real signed event reaches intended deployment; registration ID matches; receipt/applied metadata recorded if enabled; replay remains safe |
| Entitlement | Canonical subscription, owner, plan and nonzero paid-cycle evidence verified; pending/unpaid/failed/expired/held business stays inactive |
| Widget | On the authorized site, actual AI reply uses business facts; wrong Origin and unpaid access fail closed; quota and failure states are honest |
| Inquiry | Explicit consent/contact validation; fictional inquiry durably saved and visible only to owner; email accepted and independently received in inbox |
| Cancellation | Dashboard Cancel subscription stops recurring billing at PayPal and revokes assistant access immediately; test actual business-scoped widget refusal, not an unrelated route |
| Refund/reversal | On a separately identified paid Sandbox test subscription if needed, perform an authorized provider refund/reversal; identifiable event records persistent billing hold; later billing refresh/activation must not restore access |
| Recovery | Gated recovery remains off until SMTP/OTP, abuse protection and provider requirements are verified; no sharing codes or login bypass |

Refunds are not automatically issued by dashboard cancellation or by recording a
hold. This app has no public admin `/clear-refund-hold` endpoint. Do not introduce
one with a `reactivate` shortcut. Any manual hold resolution requires ownership,
provider evidence and narrowly scoped authorization; clearing a hold alone must
never manufacture valid paid entitlement.

Webhook `applied` means handler completion, not proof a business matched or a payment
occurred. Repeated receipts are recorded and reconciled, not blindly skipped. The
receipt, external PayPal lookup, business write and audit completion are not one
transaction/exactly-once processing. Investigate received/failed without applied;
never clear history to make the report look successful. Do not assume a duplicate
webhook must return 409: validate the actual no-reactivation/access outcome.

## 7. Evidence, launch approval and rollback

For each gate, record pass/fail/not-run, exact code/deployment/environment, timestamp,
expected/actual outcome, and a sanitized request/event/debug reference. Keep provider
or customer identifiers in restricted operator records, not public GitHub comments.
Document unsuccessful/uncertain operations before any retry. Do not put unverified
claims or elapsed testing estimates in a release sign-off.

Before Live customer sales, finalize terms/acceptance, setup fees and recurring
amounts, immediate cancellation/access-loss disclosure, refund handling, data
retention/deletion, staffed support procedures and provider policies. Confirm
backup/restore and abuse/spend controls. A paid hosting plan or a PayPal handle is
not proof of merchant eligibility, legal readiness or service fulfillment.

Only after Sandbox acceptance and separate approval: deploy the intended reviewed
commit with Production configuration, verify live aliases and inspect the selected
Live merchant's plans/webhook, then authorize a controlled Live transaction and
checkout enablement. Never approve self-dealing/unsupported payment methods to
force that test; follow the payment provider's requirements. Do not treat PayPal.Me
or a manual payment link as a replacement for subscription-to-business entitlement.
No manual-payment or 24-hour-build sales offering is created by this runbook.

If rollout fails: stop new checkout through the environment gate and rebuild under
an approved change; verify alias/deployment state. Rolling back code or disabling
checkout does not cancel provider subscriptions, reverse payments, erase audit
history, restore deleted data or disable already-active widget service. Reconcile
those separately. Preserve audit tables if turning audit recording off. Do not
rerun migration 004 blindly on an already-migrated database.
