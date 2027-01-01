# BEST AI HELPER — customer policy drafts

**DRAFT FOR OWNER AND LEGAL REVIEW — NOT EFFECTIVE, NOT LAUNCH APPROVAL.**
Prepared December 26, 2026. These drafts do not replace the current public privacy
notice, approve charges, alter existing subscription contracts or certify legal
compliance. Do not present them as accepted customer terms until the decisions
below are approved, the associated processes are tested, and final pages are published.

## Decisions requiring owner approval

1. Confirm the contracting entity, business address and notice contact. The landing
   currently identifies TOPPPHLYTE INDUSTRIAL LLC, Aurora, Colorado. Verify the
   exact legal entity and required contact disclosures before publication.
2. Choose the commercial refund rule. **Proposed starting point:** review requests
   individually for duplicate/incorrect charges and service failures; do not promise
   automatic refunds. Decide whether to offer an additional first-purchase refund
   window and how setup fees are treated. Mandatory consumer rights always apply.
3. **Proposed inquiry retention:** delete stored inquiries 90 days after creation,
   with earlier owner deletion available. This is a proposal, not current behavior;
   no cleanup automation has been deployed. Approve a different duration if needed.
4. **Proposed account closure:** acknowledge requests within 2 business days and aim
   to remove ordinary account/profile data within 30 days after ownership checks.
   Confirm staffing, legal deadlines, billing-record retention and technical ability
   before promising these targets. Do not claim an automatic deletion feature.
5. Approve support scope for each tier and hours of operation. Do not promise 24/7
   human support, priority response, an uptime SLA, or higher technical quotas merely
   because the product name says 24/7 or the tier is called Enterprise.
6. Confirm actual provider retention, backup rotation, subprocessors, storage regions,
   international transfers and any required data-processing agreement. No invented
   backup-erasure deadline or unsupported compliance certification may be published.

## Draft customer service terms

### Service and business responsibilities

BEST AI HELPER is a hosted website information assistant and separate consent-based
inquiry form. It answers from the business profile and selected AI provider. The
business supplies accurate facts, service areas, hours, policies and its authorized
website origin; it is responsible for reviewing replies and responding to inquiries.
The public simulator is scripted and is not evidence that a paid installation works.

The service does not confirm appointments, dispatch technicians, guarantee callbacks,
provide emergency response, or guarantee that an inquiry becomes a job. AI can be
wrong. Customers must provide another contact method and must not use the service
for emergency, medical, legal or other safety-critical decisions. Do not submit
payment credentials, passwords, health records or sensitive personal information in chat.

### Plans and recurring charges

Subject to approval and a verified live checkout, new monthly USD offers are:

| Plan | Monthly | One-time setup | Initial total |
| --- | ---: | ---: | ---: |
| Founding Local Partner | $149 | $0 | $149 |
| Starter | $149 | $299 | $448 |
| Growth | $299 | $499 | $798 |
| Enterprise | $599 | $999 | $1,598 |

New Founding purchases have no introductory charge or free trial. Existing customers
keep their previously agreed terms; this draft does not reprice any subscription.
PayPal presents final merchant, recurring and initial amounts before approval. Only
provider-verified paid activation enables the widget. Do not charge a buyer before
the purchased service and applicable policies are ready.

### Installation, usage and support scope

Each plan supports one business and one exact HTTPS website origin. Current fixed
windows allow 30 widget POSTs per visitor IP/business/hour, including at most 5
inquiry submissions, and 500 AI requests per business/24 hours shared by visitors.
Provider errors can consume quota. Requests/inputs/context and model output are also
bounded. The same technical quotas apply to every tier. No automatic overage purchase
is implemented. There is no promise of unlimited usage or a currency-denominated
cost cap. Final support packages and response commitments require a written scope.

The business installs the generated script on its authorized site and arranges any
necessary Content Security Policy changes. Origin checks are browser controls, not
proof of ownership against scripted HTTP callers. Additional abuse protection is
required. Availability depends on hosting, identity, database, email, AI and payment
providers; no uptime SLA is established by this draft.

### Cancellation and loss of access

The current dashboard cancellation deactivates the assistant immediately, not at the
end of the billing month. Future recurring billing must be confirmed stopped in
PayPal. A cancellation email alone is not proof of a stopped subscription. If the
dashboard is unavailable, manage recurring payment in PayPal and contact support.
No verified payment, expired entitlement, failed payments, refunds/reversals, billing
holds, or unavailable verification can make the widget inactive. These rules need
clear pre-purchase disclosure, particularly the immediate loss of access.

Cancellation does not automatically issue a refund or erase account data. Account
deletion does not substitute for cancelling a recurring subscription. Restarting a
cancelled plan currently needs support. Do not create replacement subscriptions to
work around ambiguous billing errors.

## Draft refund and billing-dispute policy

Refund requests go to ToppPHlyteindustrial@yahoo.com from the registered business
email. Include the approximate charge date, plan and a brief description; never send
passwords, recovery codes, full card details or customer inquiry contents. Use a
secure support process if transaction details are needed. Verify ownership before
acting. Support investigates duplicate/incorrect charges and service failures and
communicates the decision and any PayPal refund reference. An email request or
cancellation is not a refund confirmation. Final eligibility, request windows and
setup-fee treatment remain owner decisions. Nothing limits non-waivable legal rights
or the customer's rights through PayPal.

Operators must reconcile refunds, reversals and disputes against the correct merchant,
environment and subscription before changing local billing holds. Not all dispute
events contain a subscription reference; manual reconciliation is required. Test
that the final policy and actual access revocation agree before accepting payments.

## Draft privacy and retention additions

Use these additions only after confirming the stated processes:

- Account email/password authentication is handled through Supabase Auth. Business
  profiles, inquiry records and billing references are stored in Supabase. PayPal
  handles payment credentials; the app does not store card details.
- Questions, recent conversation context and business facts go to Vercel AI Gateway
  and the chosen model provider. Chat is held temporarily in page memory, not saved
  by the app as a transcript. Providers/infrastructure may retain records separately.
  Phone masking is display-only, not anonymization.
- Consented inquiry name, phone, address and message are stored for the business and
  included in notification email via the configured provider. Email delivery creates
  copies that dashboard deletion cannot erase. Inquiry submission is not a booking.
- The session cookie is Secure, HttpOnly and SameSite, with at most a one-hour app
  lifetime. Password recovery uses an emailed one-time code when enabled; codes and
  new passwords are sent only to the same-origin backend and are not stored in
  browser storage. The provider's own records and session expiry rules still apply.
- **Proposed, not implemented:** ordinary inquiry rows are removed after 90 days.
  Owners may delete individual rows sooner. Establish and test cleanup and recovery
  behavior before publishing this period as an active commitment.
- Account deletion/data requests go to the support contact. Verify ownership and
  handle required billing/legal retention separately. Do not promise deletion of
  provider logs, backups or emailed copies on a schedule that has not been verified.
- Publish provider-specific retention periods/links, legal bases, rights, applicable
  regions and processing agreements as required after qualified review. Do not
  replace these decisions with a generic compliance claim.

## Operator release checklist for these drafts

- [ ] Owner decisions above recorded; legal review completed as appropriate.
- [ ] Public terms/refund/privacy pages published and linked before purchase.
- [ ] Final recurring/cancellation and refund terms shown before buyer approval.
- [ ] Evidence of customer acceptance/version retained if required by the final terms.
- [ ] Retention job and deletion process tested on isolated data, without deleting
      records under legal hold or disrupting active billing.
- [ ] Provider retention and backup/restore behavior verified and disclosed accurately.
- [ ] Support cancellation, password recovery, deletion and refund procedures tested.
- [ ] Real-provider acceptance and separate production approval completed.
