# BEST AI HELPER

## Current sales plans

Only Starter ($149/month + $299 setup), Growth ($299/month + $499 setup), and
Enterprise ($599/month + $999 setup) are offered for new checkout. Founding is
withdrawn from the website, selectors, status API and new checkout.
`PAYPAL_PLAN_FOUNDING` is not required for readiness or provider setup checks.
Historical Founding billing definitions and no-grace checks remain solely for
existing subscriptions; do not delete their stored subscription IDs or reprice them.
Any Founding/four-plan instructions below describe the previous offer, not current setup.
Provider-backed testing and production launch approval are still required.

A Vercel-hosted business information assistant with Supabase authentication and
private lead storage, Brevo or Yahoo SMTP notifications, server-side AI Gateway calls (API key or Vercel request-scoped OIDC), a
website-restricted widget, and PayPal recurring subscriptions.

**Not launch-ready until provider configuration and the sandbox acceptance tests
in [SETUP.md](SETUP.md) are completed.** Unconfigured services return explicit
unavailable errors. No simulated payment success, invented dispatch, or hidden
fallback to scripted AI is used in the live widget. The home-page demo is clearly
labeled as scripted.

## Development

Requires Node 22+. Nodemailer is the runtime dependency for the optional Yahoo SMTP adapter. DOM behavior tests use the development-only linkedom dependency.
Its htmlparser2 dependency is overridden to 12.0.0 to avoid the vulnerable domutils 3.x chain; the existing dashboard, landing and widget tests check compatibility. Remove the override once linkedom adopts a patched dependency chain.

```sh
npm ci
npm test
npm run check
npm run dev
```

`npm run dev` serves the static demo and API locally. The production session cookie
requires HTTPS; use an HTTPS preview for account testing. `.env.example` lists
configuration names only. Never commit `.env` files or credentials.

## Architecture and security boundaries

- `api/index.js` is the shared Node function; `lib/app.js` handles routes.
- `public/` contains same-origin static pages, dashboard and public widget loader.
- `supabase/schema.sql` creates tables, RLS, indexes and an atomic DB rate limiter.
- Server verifies Supabase access tokens against Auth; user IDs are never accepted
  from the browser as authority. One business per confirmed account.
- Service-role database writes are explicitly scoped to the verified business.
  RLS independently restricts authenticated direct reads. Browser writes are denied.
- No server secrets, Supabase tokens, or PayPal client secret enter frontend code.
- Sessions use a Secure, HttpOnly, SameSite=Lax one-hour cookie. State-changing
  dashboard requests must have the exact configured application Origin.
- Model and lead content is rendered as text, not HTML. CSP forbids inline script,
  framing and third-party page scripts. Original inline style attributes are allowed
  to preserve the uploaded design. Emails use plain text.
- Leads are durably saved before notification. Failed/pending delivery is visible
  and retryable. Email acceptance is not proof of inbox delivery. Brevo notification
  retries use finite provider idempotency. Yahoo SMTP has no idempotency guarantee;
  inspect mailbox/provider evidence before retrying ambiguous sends to avoid duplicates.
- Widget Origin is checked on the server against the business's exact HTTPS
  origin. This is a browser control, **not cryptographic domain proof**. Origin can
  be spoofed by non-browser clients. Persistent per-IP and per-tenant quotas limit
  abuse; deploy additional bot/WAF protection and cost alerts before public launch.
- PayPal webhook signatures are verified by PayPal before any state update. The
  server then re-reads canonical subscription state and checks stored subscription
  ID, configured plan and owner. Approval redirects never grant access. Entitlement
  requires ACTIVE plus a recorded nonzero USD payment, an explicit zero USD
  outstanding balance and zero consecutive payment failures.
  Refund/reversal events that contain a subscription reference set a persistent
  billing hold requiring merchant review. No-grace access also requires valid recent
  payment/next-billing timestamps and a completed REGULAR cycle (or the explicitly
  configured, fully paid Founding introductory month). A server-side
  paid-through deadline is checked on each widget request, capped at the earlier
  provider deadline or one UTC calendar month after payment. Apply migration 003
  before releasing this backend; see SETUP.md for conservative month-end handling.
  Events without a subscription reference need manual reconciliation; the app does not claim a full dispute ledger.
  Duplicate lifecycle webhooks re-read state; no duplicate fulfillment or email is triggered.
- Widget usage refreshes billing at least every five minutes. Cancellation in the
  dashboard deactivates immediately; external changes may have up to five minutes
  of propagation. Historical-payment checks do not implement a custom chargeback
  ledger: complete the refund/dispute tests before live use.

## Current limits / explicit remaining work

Provider accounts, schema migration, email verification, billing plan setup,
legal/retention policy, provider-backed integration tests and live activation must
be completed by the operator. Automated tests mock provider responses; they are
not a penetration test or proof of PayPal/Supabase/Brevo end-to-end operation.

Three advertised monthly USD plans and one business per account are supported.
Server-side plan retrieval checks monthly price, setup fee and cadence before
checkout; see the original-design automation section in SETUP.md.
Account signup requires email confirmation; configure Auth's production SMTP and
abuse controls. Sessions do not refresh silently. Subscription restart after
cancellation and refunds currently require merchant support/PayPal. Cancellation
is not an automatic refund. No MFA, automated account deletion, delivery webhook
tracking, account recovery UI, or automatic lead-retention job is implemented.
Owners can delete individual leads; account deletion requires support. A user
can reset their password through the operator's Supabase support workflow until
a dedicated recovery flow is added.

No custom database-at-rest encryption or secret origin-locked keys are claimed.
AI output remains probabilistic; it cannot execute actions or create leads. Leads
require a separate consent form. Do not use for medical, legal, or emergency work.

The supplied light landing design is implemented in this draft; its plan buttons use
authenticated onboarding/subscription APIs rather than manual PayPal/email links.
The separate Gemini configuration is untouched and is not integration-tested here.

## Live widget conversation controls

The existing business widget now includes Send, Stop, New Chat, a bounded message
feed with auto-scroll, dismissible errors and optional `data-title` (default
`24/7 AI Assistant`). It keeps the business-specific installation code and
`/api/widget?business=…` contract, authorized-origin checks, paid entitlement,
quotas, server-side provider configuration and separate consented inquiry form.
No Next.js migration or public, unrestricted `/api/chat` endpoint is added.

Chat uses JSON replies from the existing API, not token streaming. Up to five
completed turns / 6,000 characters of recent context are held in page memory and
sent for follow-up questions; older complete turns are discarded. No transcript
is saved by the app to browser storage or the database. New Chat clears only the
local chat, never saved inquiries or provider records. Stop aborts the browser
request and ignores stale responses; it cannot guarantee the provider stops
processing or charging a request already received.

Phone masking affects displayed chat text only, not the provider payload or the
separate callback form. This is not anonymization. All variable content is rendered
as text inside the existing isolated widget. The supplied hardcoded shared-key
and production-API defaults are deliberately not used: the widget calls the
origin from which its script was loaded and requires a real business ID.


## Reference landing design

The supplied deployable HTML is the visual reference: white/sky surfaces, Inter,
responsive hero, two-column simulator/inquiry panel, security cards, three ROI
sliders and pricing cards. Tailwind 3 compiles locally and Inter fonts are copied
with their license during `npm run build`; no CDN runtime script or Google font
request is needed and the existing strict CSP stays unchanged. Generated CSS and
font assets are ignored by Git and rebuilt on deployment. `npm run dev` builds
assets before starting. Production deployment still requires launch approval.

The reference's client-side Gemini key, localStorage tickets, local origin
allowlist, encryption brief and manual email activation are not imported as a
replacement for the actual server-backed workflow. The public simulator is
explicitly scripted, holds temporary tab-only state, masks displayed phone numbers,
and copies only a clearly fictional inquiry. Real leads require separate consent.
Four plan buttons and the onboarding plan selector open the authenticated dashboard;
no client-side billing-mode switch or brief grants paid access. Founding pricing
is a Starter launch promotion: $299 for the launch month including guided website
configuration, $0 setup, then $149/month. The three standard tiers are unchanged.
The Founding PayPal plan must use a single paid $299 introductory month (PayPal
`TRIAL` tenure), followed by indefinite $149 monthly `REGULAR` billing; free trials
never grant access. Existing $299/month Founding plans are rejected for new checkout
and must not be silently repriced for existing subscribers. All current plans support
one business/one registered origin; no multi-location dispatch is promised.
The actual business widget, lead storage and authentication remain unchanged.
Billing validation now supports the paid Founding introductory month without
changing existing regular-subscription entitlement checks. Required provider configuration and live acceptance tests
remain launch blockers.

## Uploaded backend compatibility

The uploaded backend is adapted into the existing ESM API, not run as a second
Express app. `GET /api/health` reports configuration presence and explicitly does
not certify traffic readiness. `POST /api/widget/chat` shares the exact origin,
paid-through deadline, billing hold, persistent quota, AI and consented inquiry
logic of `/api/widget`. A missing `action` defaults to `chat` only on the alias.
`GET /api/owner/leads` shares session authentication and owner-scoped storage with
`/api/leads`; an `OWNER_API_SECRET` bearer token cannot read anyone's leads.

Use the dashboard's generated `data-business` installation code. `data-key` is
also accepted by the served loader: use the business UUID as its value. It calls
`/api/widget/chat?business=…`, allowing preflight to identify the business without
reading a custom header value. The script's own origin still determines its API
and stylesheet; `data-api` does not redirect customer data elsewhere.

For an existing copy of the uploaded script with `wk_live_toppphlyte`, explicitly
set `WIDGET_LEGACY_BUSINESS_ID` to the intended business UUID in the same deployment
environment. No business is selected automatically. Without this binding the
legacy key returns 503. With it, the key resolves to that one business and still
requires its exact saved website Origin and active paid subscription. Original
keyless OPTIONS requests use only this explicit binding; they never allow every
origin. Query, header and body identifiers must agree. This public key is an
identifier, not a secret or proof of domain ownership.

Supabase remains the durable private lead database; failures do not fall back to
process memory or claim that a lead was saved. Existing verified-owner email
notifications remain in place. The upload's optional global webhook and second
Postgres store are not enabled or implemented: do not add `OWNER_WEBHOOK_URL`,
`WEBHOOK_SIGNING_SECRET`, `DATABASE_URL`, or `OWNER_API_SECRET` expecting them to
activate features. This adaptation deliberately does not store chat as leads,
mask away callback numbers in private lead storage, or claim a callback/dispatch
occurred from a phone number in chat. Use the separate consented inquiry form.
