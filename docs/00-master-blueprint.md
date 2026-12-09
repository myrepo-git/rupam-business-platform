> **Superseding decision — 8 December 2026 (IST):** V1 does not store
> payment information. No amount received, outstanding balance, payment
> status, payment method, payment reference, payment table, gateway or
> reconciliation is part of the platform. Orders record agreed products,
> commercial values and fulfilment only. Manual money collection occurs
> outside the platform. See `04-decisions-log.md` and
> `01-database-and-security.md` version 1.4.

# Rupam Barman --- Business QR & Website Platform

## Master Product, Architecture, Operations and Build Blueprint

**Document ID:** RB-BP-MASTER\
**Version:** 1.4\
**Status:** Approved product and architecture baseline; database SQL installed; application implementation not started\
**Owner:** Rupam Barman\
**Primary domain:** `rupambarman.com`\
**Last revised:** 8 December 2026 (IST)\
**Supersedes:** Earlier internal working drafts\
**Canonical format:** Markdown in the private GitHub repository

------------------------------------------------------------------------

## Document control

This document is the maintained master reference for product definition,
commercial model, architecture, operations, security and build
sequencing. The original Word blueprint is retained as historical source
material. Version 1.4 is the current consolidated documentation baseline; earlier versions are retained in the revision history.
It records approved decisions and identified technical gates; it does not
claim that the software has been implemented.

Use these status terms precisely: - **Approved:** accepted project
baseline. - **Proposed:** recommendation not yet accepted. -
**Implementation choice:** technical detail to be selected and tested. -
**Implemented:** present in code or environment. - **Tested:** passed a
defined test with evidence. - **Production-verified:** tested in the
live environment.

Never describe planned work as implemented or tested without evidence.
Record material changes with date, reason, affected section, decision
owner and status. If code, database or deployed behaviour differs from
this document, inspect the implementation and reconcile the document.

# 1. Executive summary

The platform is a small, manually operated business system owned by
Rupam Barman. It supports three initial offerings:

1.  **Basic Google Review QR stand:** acrylic stand with a unique
    pre-printed platform QR code. Scanning redirects to the business's
    administrator-verified Google review destination.
2.  **Smart QR Pro stand:** acrylic stand with a unique pre-printed
    platform QR code configured to display a database-backed business
    landing page.
3.  **Custom business website:** individually designed, mobile-first
    website for a local business, delivered as a separately managed
    static website.

Sales are primarily in person. Money is collected manually outside the
platform (for example, cash or UPI). V1 stores no payment information
and does not track whether money was received. Orders record agreed
products/services, commercial price snapshots and fulfilment only.
There is no payment gateway, subscription or automatic Pro approval.

Both physical QR products use the same permanent URL pattern under
`rupambarman.com`: `https://rupambarman.com/q/[id]`. The server
determines the behaviour. Basic redirects to a stored, verified Google
review URL; Pro displays the assigned public business page. The QR image
does not need to change when the destination or Pro profile changes.

This is not an e-commerce marketplace, drag-and-drop website builder or
general-purpose subscription SaaS. Keep Version 1 small. Prioritize QR
correctness, scan reliability, access control, privacy and
recoverability. Do not add features merely because they are technically
possible.

# 2. Products and commercial model

  ------------------------------------------------------------------------
  Offering          Working launch price Deliverable      Account
  ---------------- --------------------- ---------------- ----------------
  Basic Google                      ₹399 Acrylic stand    No
  Review QR                              and unique
                                         platform QR
                                         configured for
                                         Google review
                                         redirect

  Smart QR Pro                      ₹999 Acrylic stand    Yes, after
                                         and unique       manual approval
                                         platform QR
                                         configured for
                                         business landing
                                         page

  Custom business                 ₹1,800 Individually     No
  website                                designed website
                                         under agreed
                                         hosting terms

  Website update                    ₹500 One defined      No
                                         batch of small
                                         changes
  ------------------------------------------------------------------------

These are approved working launch prices, not net-profit estimates.
Review margins after stand, printing, packaging, travel, labour,
delivery, hosting and support costs.

## 2.1 Commercial rules

-   Direct in-person selling is the initial sales channel.
-   Collect cash/UPI or another agreed direct payment method outside
    the platform.
-   Record the agreed order and fulfilment obligation only. Do not
    record collections, receipts, balances, payment methods, references
    or payment status in the application.
-   No payment gateway, automated checkout, subscription or recurring
    billing in Version 1.
-   Pro access requires explicit administrator approval.
-   Do not promise unconditional lifetime hosting or guaranteed uptime.

## 2.2 Basic QR

-   QR payload is `https://rupambarman.com/q/[id]`; the Google URL is
    stored server-side, never encoded directly.
-   The resolver returns a temporary HTTP 302 or 307 redirect.
-   Do not use 301. Set explicit no-store/no-cache behaviour.
-   Admin can correct the stored destination without reprinting.
-   Basic customers do not need a dashboard.
-   The service depends on the platform domain, hosting, resolver and
    destination URL.

## 2.3 Smart QR Pro

-   Pro uses the same QR URL pattern and batch pipeline as Basic.
-   Scanning displays the assigned public business landing page.
-   The page may show Google review, WhatsApp, phone, Maps, website and
    approved public links.
-   Approved customers may edit only permitted fields in their own
    profile.
-   Basic can upgrade to Pro using the same QR ID; admin changes its
    mode and links the Pro profile.
-   Inactive businesses show a controlled unavailable state, never
    another business's destination.

## 2.4 Custom websites and updates

Each website is individually designed, not automatically generated.
Initial scope: one scrolling page, up to 15 product/service entries and
up to 15 optimized photographs, subject to written agreement. Extra
pages, substantial sections, extensive photo work, redesigns,
integrations and new functionality are separately quoted.

Customers receive no website dashboard/login in Version 1. The proposed
URL is `rupambarman.com/business/[slug]`, subject to the security gate
in Section 17.

₹500 covers one clearly described batch of small changes. New pages,
major layout changes, substantial additions and functionality are
separately quoted. Corrections required to deliver the agreed original
scope are not paid post-launch updates.

# 3. Universal pre-printed QR architecture

## 3.1 Identifier and resolver

Every physical stand, Basic and Pro, is pre-printed with a unique
platform URL under `rupambarman.com`. Generate IDs using a
cryptographically secure random generator with at least 128 bits of
entropy. IDs must be non-sequential, URL-safe and not derived from
customer or business data.

`/q/[id]` looks up the record server-side:

  -----------------------------------------------------------------------
  Condition                           Behaviour
  ----------------------------------- -----------------------------------
  Unknown ID                          Controlled not-found page

  Generated/unassigned                Safe not-activated page

  Assigned but not activated          Safe not-activated page

  Active Basic                        Temporary, non-cacheable redirect
                                      to approved Google URL

  Active Pro                          Render assigned public business
                                      page

  Paused                              Controlled paused page

  Retired/voided                      Controlled inactive page
  -----------------------------------------------------------------------

Never accept a destination from a public query parameter. Store
destinations server-side. Only authorized administrators can
assign/change them. Validate HTTPS Google review destinations against
supported Google URL formats, then require the administrator to open and
verify the exact destination. Format validation does not prove business
ownership. Never server-fetch arbitrary user-supplied URLs.

For Basic, use 302/307, not 301, and explicit no-store/no-cache headers.
Test that destination changes take effect. For Pro, expose only intended
public fields; never expose email, internal notes, payment data, account
IDs or admin metadata.

## 3.2 Separate inventory and assignment states

Do not overload one status field with physical print progress and
business activation.

**Physical inventory state (`inventory_status`):** `generated`,
`print_ready`, `printed`, `voided`.

**Assignment/operational state (`assignment_status`):** `unassigned`,
`assigned`, `active`, `paused`, `retired`.

Product mode (`basic` or `pro`) remains null while unassigned. Move to
`assigned` when linked/configured; move to `active` only after required
checks. Enforce valid combinations in database constraints and
server-authorized operations.

Examples: - Unassigned QR cannot have active mode or customer
destination. - Active Basic requires approved Google destination and
assignment/order reference. - Active Pro requires the intended Pro
profile. - Retired/voided items cannot be casually reactivated. - Only
authorized admin actions can assign, change mode, pause or retire.

## 3.3 Batch and print controls

1.  Create unique QR records.
2.  Generate one asset per ID.
3.  Export CSV manifest mapping ID, filename, batch and inventory state.
4.  Decode-test every asset and confirm the expected URL.
5.  Reconcile manifest with physical stock.
6.  Scan physical samples from each print batch on Android and iOS.
7.  Test realistic sizes, distances, angles and lighting.
8.  Preserve quiet zone, contrast and error correction.
9.  Use a centre logo only if applicable brand rules permit it and scan
    tests pass; plain QR is fallback.

Keep stock reference on manifest/packaging, not over the QR quiet zone.

## 3.4 Basic-to-Pro and domain continuity

A Basic QR upgrades to Pro using the same ID. Admin changes mode, links
the profile and verifies the page. All printed codes depend on
`rupambarman.com`, hosting and resolver. Protect registrar access with
MFA, current payment details and renewal reminders/auto-renewal.
Maintain DNS recovery contacts, source/database/Storage backups,
monitoring and a tested recovery procedure. If the domain/service is
unavailable, printed QR codes cannot reach their destinations; customer
terms must explain this dependency.

# 4. Sales, orders and fulfilment

The owner demonstrates products in person; customer selects one or more
offerings; scope and price are agreed; money is collected separately
outside the platform; admin records the order; QR stock is assigned
where applicable; product is configured, tested and delivered; Pro
approval is a separate step.

Record only: unique order reference; necessary customer/business
contact details; order and delivery dates; products, quantities, agreed
unit prices; subtotal, adjustments and agreed total; fulfilment status;
and necessary internal notes. Do not record amount received, outstanding
balance, payment status, payment method, payment reference, receipt or
reconciliation data.

An order may contain multiple offerings. `order_items` stores each
product code/name snapshot, quantity, agreed unit price and line total.
These are agreed commercial values, not evidence of payment. QR records
may reference the order and relevant order item. Reconcile physical QR
IDs to inventory and order items, not to payment state.

# 5. Pro customer access

Registration does not grant access. A Pro account remains pending until
explicit admin approval.

1.  Customer submits request or admin initiates/invites after sale.
2.  Request is pending.
3.  Admin verifies the relevant order/product configuration and
    business representation. Pro approval is an independent access
    decision; no payment field is consulted.
4.  Admin approves or rejects.
5.  Only approved user with correct role accesses dashboard.
6.  User edits only permitted fields of their associated business
    profile.

Use Supabase Auth, initially email/password. Configure email
verification and recovery before production. Server must check
authentication, approval and role on every protected operation. Do not
rely on hidden browser buttons. RLS must protect exposed tables.
Customers cannot set their own role or approval status. Establish the
first administrator through a controlled process, never public
registration. One business per Pro account initially; defer multi-owner
access until a real need exists.

For lost access or ownership changes, verify the representative through
known business contact and order records. Record approval, rejection,
suspension, ownership/access changes and sensitive admin actions.

# 6. Custom website delivery and isolation

Websites are individually designed, manually deployed standalone HTML
documents with CSS, JavaScript and assets where appropriate. Keep assets
separated by business, use unique normalized slugs, and never put
secrets or private customer documents in public directories. Test clean
URL routing, missing slugs, trailing slash, case handling, caching, 404
and rollback.

**Security gate:** do not allow unreviewed arbitrary customer JavaScript
to execute with the same origin/privileges as the platform's
authenticated application. Before enabling custom scripts, choose a
separate origin or strictly reviewed markup/approved scripts under an
enforced Content Security Policy. Different paths on the same host are
still the same browser origin; a path is not an isolation boundary.

Preview and test every site before publication. Deploy through version
control. This is a manual service, not customer self-publishing.

# 7. Technology and environments

  -----------------------------------------------------------------------
  Layer                   Technology              Responsibility
  ----------------------- ----------------------- -----------------------
  Application             Next.js App Router +    Public pages, resolver,
                          TypeScript              Pro pages, dashboards,
                                                  admin

  Database                Supabase PostgreSQL     QR, business, requests,
                                                  orders, sites

  Authentication          Supabase Auth           Customer/admin identity

  Storage                 Supabase Storage        Approved logos and
                                                  profile images

  Hosting                 Vercel                  Application and
                                                  approved site delivery

  Source control          Private GitHub          Code/document history

  Local development       VS Code, Node.js, npm   Development/testing
  -----------------------------------------------------------------------

Keep this project isolated from GymDesk24, MyMenu and all other
projects. Never reuse their folders, repositories, Supabase/Vercel
projects, environment files, credentials or deployment configuration.

Use a dedicated local folder, private GitHub repository, hosting
project and exactly one hosted Supabase project. The founder has
confirmed that there will not be a second hosted Supabase project.
The local Supabase CLI stack remains the recommended development and
testing approach, but its adoption has not yet been explicitly confirmed.
The current hosted Supabase project already contains the initial schema
installed through the SQL Editor and the first administrator account.
Until a safe non-production database target is established, do not use
that hosted database for destructive or routine test fixtures. Do not
assume it is production-ready merely because it contains the initial
schema.

Keep `.env.local` ignored by Git. Maintain `.env.example` with variable
names and safe placeholders only. Service-role key is server-only.
Before deployment, verify terminal directory, Git root/remote, linked
Vercel project, account/team and environment scope. Use preview
deployment first. Do not change production domain until verified and
explicitly approved.

## Recorded local baseline

Local project: `C:\Users\RUPAM BARMAN\Projects\rupam-business-platform`\
Private repository:
`https://github.com/myrepo-git/rupam-business-platform.git`\
Initial commit: `05432ba` ---
`chore: initialize Rupam Business Platform`

The initial local build and lint checks passed at setup time. Re-check
current state before changes. The hosted Supabase project now contains
the reported nine-table SQL implementation and first administrator.
Vercel project creation/configuration remains unverified. The historical
setup record below must not be read as the current Supabase status.

# 8. Database design baseline

The approved logical database design contains **nine tables**:

| Table | Purpose |
|---|---|
| `profiles` | Supabase Auth-linked account, role and account status |
| `business_profiles` | One approved Pro business profile per customer account |
| `qr_batches` | QR generation, manifest integrity, quality checks and print control |
| `qr_codes` | Permanent QR identity, physical inventory and current assignment |
| `registration_requests` | Manual Pro onboarding and administrator decision |
| `orders` | Agreed commercial order snapshots and fulfilment only; no payment data |
| `order_items` | Product, quantity and agreed-price snapshots |
| `business_sites` | Custom website delivery and deployment tracking |
| `admin_audit_logs` | Append-only record of sensitive administrative operations |

The detailed schema, fields, relationships, constraints, state transitions,
permissions and transactional operations are defined in
`01-database-and-security.md` version 1.4. That specification is the
implementation reference for SQL. Do not independently redefine columns
in this master summary.

Key database invariants:

- QR public IDs are cryptographically random, globally unique, immutable
  and never reused.
- QR batch membership is immutable after generation.
- A customer-assigned QR cannot be transferred to another customer.
- Basic-to-Pro upgrades preserve the public ID and original sale references;
  current service references move to the upgrade order item.
- Current QR allocation is counted once using `current_order_item_id`,
  under an order-item row lock, so concurrent assignment cannot exceed
  purchased quantity.
- Business profile ownership is immutable in V1; no transfer workflow
  exists.
- QR state changes and their audit records commit in one transaction.
- Public QR resolution never exposes raw QR, order, profile or audit rows.
- Orders store agreed commercial values and fulfilment only; no payment
  information is stored.

# 9. Security and privacy

-   Enable/test RLS on every exposed table.
-   Test cross-customer access denial.
-   Check auth, approval and role server-side on protected operations.
-   Keep service-role key server-side only.
-   Validate/normalize external URLs.
-   Validate upload type, size and content; use safe storage
    paths/access.
-   Use HTTPS and secure sessions.
-   Rate-limit registration/login or use equivalent abuse protection.
-   Use non-guessable QR IDs; no personal data in public URLs.
-   Audit sensitive admin actions.
-   Collect only necessary data; publish privacy notice and
    correction/deletion process subject to applicable retention
    obligations.
-   Public pages show only intended fields.
-   Never expose email, internal notes, payment data, account IDs or
    admin metadata.
-   Invite genuine unbiased feedback. Do not review-gate, reward reviews
    or fabricate review content. Do not claim the platform can prefill
    review text or select stars automatically. Google controls its
    service and availability.

# 10. Exception handling

  -----------------------------------------------------------------------
  Scenario                            Handling
  ----------------------------------- -----------------------------------
  Order exists but Pro not registered Admin may invite; Pro remains
                                      pending until approval

  Pro registration pending            No dashboard access until admin
                                      verifies and approves

  Order or delivery dispute           Resolve through offline business
                                      communication; do not add payment
                                      state to the platform

  Profile changes                     Pro edits permitted fields; website
                                      follows update policy

  Lost account                        Verify via known business contact
                                      and order records

  Ownership change                    Verify new representative; record
                                      transfer/revocation

  Business closes/cancels             Pause/retire QR; show inactive
                                      state

  Deletion request                    Verify; assess retention;
                                      remove/anonymize where appropriate

  Wrong Basic Google URL              Correct server-side destination,
                                      reopen/verify, audit and test same
                                      QR; normally no reprint

  Defective QR symbol/printed URL     Void item, reconcile inventory,
                                      reprint/reissue

  Slug conflict                       Reject duplicate and agree unique
                                      slug

  Deployment breaks site              Roll back to known-good deployment
                                      and investigate
  -----------------------------------------------------------------------

# 11. Backups and continuity

GitHub/local copies do not back up Supabase data or Storage images.
Establish recurring database backups appropriate to the plan; back up
Storage objects separately with paths/associations; securely preserve
environment configuration; test restoration into the local Supabase stack; use versioned
migrations and backups before schema changes; maintain deployment
rollback instructions. A backup is not proven until restoration is
tested.

# 12. Development phases

  -----------------------------------------------------------------------------------------
  Phase                   Deliverables                              Exit condition
  ----------------------- ----------------------------------------- -----------------------
  0\. Docs/foundation     Documentation, project rules, Git         Docs cross-checked;
                          baseline, environment and preview setup   local build works;
                                                                    secrets protected;
                                                                    development environment
                                                                    ready

  1\. QR inventory        Schema, secure IDs, QR assets, CSV        Unique IDs; all assets
                          manifest, safe inactive resolver          decode; manifest
                                                                    reconciles; safe
                                                                    inactive states

  2\. Basic assignment    Admin assignment, destination             No open redirect;
                          verification, Basic redirect              admin-only changes;
                                                                    no-cache verified;
                                                                    updates work without
                                                                    reprint

  3\. Public site         Homepage, services, contact, privacy,     Responsive
                          terms                                     mobile/desktop review

  4\. Pro backend         Profiles, Auth, RLS, requests, approval,  Pending blocked;
                          Pro resolver                              cross-account tests
                                                                    pass; correct public
                                                                    page

  5\. Customer dashboard  Approved customer edits permitted fields  Own-data access only;
                                                                    cross-account tests
                                                                    pass

  6\. Admin operations    QR/business/orders/approvals/audit/site   Admin-only operations
                          tracking                                  protected and auditable

  7\. Custom sites        Test HTML site, assets, routing and       Site deploys without
                          isolation                                 session exposure or
                                                                    breaking other pages

  8\. Production          Security, device, backup/restore and      All acceptance checks
  readiness               continuity tests                          pass

  9\. Sample gallery      Inspect and publish existing samples      Every sample tested and
                                                                    accurately represented
  -----------------------------------------------------------------------------------------

First working QR deliverable is a complete inventory slice, not just an
image generator: create records, export assets/manifest, decode-test,
reconcile stock and resolve unassigned IDs safely. Then add admin
assignment and Basic redirect. Pro follows separately.

# 13. Acceptance checklist

**QR** - \[ \] Every QR encodes its unique platform URL. - \[ \] IDs are
unique and sufficiently random. - \[ \] Every asset decodes correctly;
manifest reconciles with stock. - \[ \] Basic uses server-side 302/307
and no-store/no-cache. - \[ \] Destination changes work without
reprinting. - \[ \] Pro opens correct profile; profile edits do not
require reprinting. - \[ \] Unknown, unassigned, paused, voided and
retired states are safe. - \[ \] Physical samples scan on Android/iOS at
realistic sizes/distances.

**Security** - \[ \] Pending users cannot access protected data. - \[ \]
Customers cannot access each other's records or self-promote. - \[ \]
Admin approvals are recorded. - \[ \] Public fields only; links and
uploads validated. - \[ \] Secrets absent from client bundles and
GitHub.

**Operations** - \[ \] Orders support multiple products/quantities. - \[
\] No payment information is stored; fulfilment status is accurate. - \[ \] QR IDs reconcile to orders and physical stock.

**Custom websites** - \[ \] Slugs unique; clean URLs and proper 404
work. - \[ \] Customer scripts cannot compromise platform origin. - \[
\] Assets isolated; deployment and rollback tested.

**Continuity** - \[ \] Database and Storage restoration tested. - \[ \]
Domain renewal, registrar MFA, DNS ownership and recovery contacts
verified. - \[ \] Preview deployment verified before production domain
changes. - \[ \] Customer terms explain hosting and Google dependency.

# 14. Version 1 exclusions

No payment gateway, subscriptions, automatic approval, Basic/customer
website dashboards, drag-and-drop builder, automatic website generation,
conversion of all samples into React, in-app print editor, ads/AdSense,
advanced analytics/CRM/bulk messaging, multi-owner/staff roles, standard
separate customer domains or automated shipping/fulfilment.

# 15. Approved decisions register

  -----------------------------------------------------------------------
  Decision                            Status
  ----------------------------------- -----------------------------------
  Direct in-person selling            Approved

  Manual money collection outside
  platform; no payment data stored  Approved

  Manual Pro approval                 Approved

  Universal platform QR URL for Basic Approved
  and Pro

  Basic server-side redirect to       Approved
  approved Google URL

  Same QR ID upgrades Basic to Pro    Approved

  Random non-sequential public IDs    Approved

  Next.js, TypeScript, Supabase,      Approved
  Vercel, GitHub

  Individually designed static HTML   Approved baseline; isolation gate
  sites                               remains

  Canva final stand artwork           Approved

  Centre QR logo                      Conditional on brand rules and scan
                                      tests

  ₹399 / ₹999 / ₹1,800 prices         Approved working launch prices

  ₹500 per defined website update     Confirmed

  No unconditional lifetime hosting   Approved

  One business per Pro account        Approved
  initially

  No multi-owner/staff roles in V1    Approved

  One hosted Supabase project; no second  Approved
  hosted project. Local CLI workflow     Not yet confirmed

  `order_items` table                 Required schema refinement

  Separate inventory and assignment   Required schema refinement
  states
  -----------------------------------------------------------------------


# 16. Immediate next steps

1. Verify that the original Word blueprint is preserved in
   `docs/reference/`. If unavailable, retain the original uploaded
   document as historical reference without blocking development.
2. Review and finalize the project-specific `AGENTS.md`.
3. Complete the final consistency review of all project documentation.
4. Verify the local project files, Git repository and current working tree.
5. Review all changes before staging.
6. Commit and push the finalized documentation to the existing private
   GitHub repository.
7. Decide whether to adopt and install the recommended Supabase CLI
   local stack; do not create a second hosted Supabase project.
8. Configure environment variables and verify `.env.local` remains
   ignored.
9. Finalize database schema, constraints, indexes, RLS and administrator
   bootstrap.
10. Implement the QR inventory foundation as the first application feature.
11. Configure and verify the hosting project for this platform (Vercel is currently intended) only after confirming the correct account, team and project target. Use preview deployment before production-domain changes; do not create or modify hosting projects without explicit review.

Keep the production domain and other projects untouched until
explicit production-readiness approval.

The owner manually executes code, SQL and deployment steps. Instructions
must be explicit, ordered and testable. Never claim a change was
executed or verified unless it was actually performed and confirmed.


# 17. Open technical gates

These do not change the approved business model, but must be resolved
before the relevant feature ships:

1.  **Custom website origin isolation:** choose a separate origin or
    enforce reviewed markup/approved scripts with a strict content
    policy. Different paths on the same host are not origin isolation.
2.  **Google URL validation:** define/test supported Google review URL
    formats; admin verification remains mandatory.
3.  **Administrator bootstrap:** secure one-time first-admin setup; no
    public self-promotion.
4.  **Audit trail:** choose a durable minimal record for sensitive admin
    actions.
5.  **Database constraints:** translate state combinations, foreign
    keys, delete behaviour and uniqueness into migrations/tests.
6.  **Hosting limits:** verify Vercel/Supabase plan limits,
    storage/egress and backup capabilities.
7.  **Customer terms/privacy:** prepare clear terms, privacy
    disclosures, retention and deletion procedures before real customer
    data.

Do not describe these gates as implemented merely because they are
documented.

# Appendix A. Glossary

  -----------------------------------------------------------------------
  Term                                Meaning
  ----------------------------------- -----------------------------------
  Basic QR                            Pre-printed platform QR redirecting
                                      server-side to approved Google
                                      review URL

  Smart QR Pro                        Pre-printed platform QR displaying
                                      assigned public business landing
                                      page

  QR payload                          Exact URL/text encoded in QR symbol

  Resolver                            Server-side route determining
                                      behaviour for a scanned QR ID

  Inventory status                    Physical preparation/print state

  Assignment status                   Whether QR is unassigned, assigned,
                                      active, paused or retired

  RLS                                 Supabase/PostgreSQL Row Level
                                      Security

  Slug                                Readable unique URL segment such as
                                      `royal-cafe`

  Static HTML website                 Standalone HTML and assets
                                      delivered without customer-specific
                                      database rendering
  -----------------------------------------------------------------------

# Appendix B. Revision history

**Version 1.0 — 6 December 2026 (IST):** Initial consolidated development blueprint.

**Version 1.4 — 8 December 2026 (IST):** Synchronizes the blueprint with the nine-table SQL implementation installed in the existing hosted Supabase project, records the first administrator bootstrap and structural verification evidence, and distinguishes those checks from pending behavioural/security tests. Clarifies that no second hosted Supabase project is approved while local Supabase CLI adoption remains unconfirmed.

**Pre-baseline working drafts — 5 December 2026 (IST):** Earlier internal drafts explored the universal pre-printed platform QR architecture and project-isolation protocol. Their decisions were reviewed and consolidated into the Version 1.0 baseline.

**End of Version 1.4 master blueprint.**


## Implementation status addendum — 8 December 2026 (IST)

The initial nine-table schema and supporting SQL operations/security
scripts were executed in the existing hosted Supabase project through
the Supabase SQL Editor. The first administrator was bootstrapped
successfully. Reported structural checks confirmed the nine tables,
RLS enablement, expected policy/function grants, trigger inventory,
absence of payment tables/columns, and the malformed QR resolver
returning `not_found`.

These are founder-reported execution results and metadata/structural
checks. They do not prove end-to-end authorization with real customer
JWTs, customer-to-customer isolation, transaction concurrency, Storage
policies, QR image generation/scan behaviour, or application integration.
Those remain pending. The SQL Editor package is not a version-controlled
Supabase migration history. The execution order differed from the
package's prescribed sequence: operation script `006` was run before
security script `005`; both reported success. This deviation must be
reviewed before further database changes.

The hosted project must not be assumed to be a safe test sandbox or
production-ready. Confirm its intended role and establish a safe test
target before destructive tests or live customer use.
