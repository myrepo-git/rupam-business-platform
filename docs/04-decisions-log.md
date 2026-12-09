
# Project Decisions Log
## Rupam Barman Business QR & Website Platform

**Document version:** 1.4
**Last updated:** 8 December 2026 (IST)
**Status:** Active decision register

---

## 1. Purpose

This document records approved business, product, architecture and
security decisions.

The master blueprint (`00-master-blueprint.md`) remains the primary
source of truth.

This log prevents accidental changes to approved requirements during
development.

## 2. Approved business decisions

| ID | Decision | Status |
|---|---|---|
| BD-001 | Basic Google Review QR stand launch price: ₹399 | Approved |
| BD-002 | Smart QR Pro stand launch price: ₹999 | Approved |
| BD-003 | Custom business website launch price: ₹1,800 | Approved |
| BD-004 | Website update price: ₹500 per clearly defined batch of small changes | Approved |
| BD-005 | Initial sales channel is primarily direct, in-person selling | Approved |
| BD-006 | Money is collected manually outside the platform; no collection data is recorded in V1 | Approved |
| BD-007 | No payment gateway or subscription billing in V1 | Approved |
| BD-008 | Pro access requires explicit administrator approval | Approved |
| BD-009 | No unconditional lifetime hosting or guaranteed uptime promise | Approved |
| BD-010 | No advertising in the initial product | Approved |
| BD-011 | Basic QR and custom website customers receive no dashboard/login in V1 | Approved |
| BD-012 | Launch prices are working prices; actual margins must be evaluated against operating costs | Approved |
| BD-013 | Corrections required to deliver the originally agreed website scope are not paid post-launch updates | Approved |

### Commercial boundaries

The initial custom website includes:

- One scrolling page.
- Up to 15 product/service entries.
- Up to 15 optimized photographs.
- Individually designed layout.
- Scope agreed with the customer.

Additional pages, major redesigns, extensive photo work, integrations
and new functionality are separately quoted.

Hosting is subject to the platform's operational availability and
agreed service terms. No unconditional lifetime hosting or uptime
guarantee is offered.

## 3. Approved QR architecture decisions

| ID | Decision | Status |
|---|---|---|
| QR-001 | Basic and Pro use the same universal QR architecture | Approved |
| QR-002 | Printed QR URL uses `https://rupambarman.com/q/[id]` | Approved |
| QR-003 | QR identifiers are cryptographically random, non-sequential and contain at least 128 bits of entropy | Approved |
| QR-004 | Google review destinations are stored server-side | Approved |
| QR-005 | Basic QR uses temporary 302/307 redirects, never 301 | Approved |
| QR-006 | QR destination changes do not require reprinting | Approved |
| QR-007 | Basic-to-Pro upgrade preserves the original QR ID | Approved |
| QR-008 | Unknown and inactive QR codes show controlled status pages | Approved |
| QR-009 | Public query parameters cannot override redirect destinations | Approved |
| QR-010 | Physical inventory and operational assignment use separate states | Approved |
| QR-011 | QR batches have a manifest mapping IDs, files and inventory records | Approved |
| QR-012 | Every generated QR asset must be decode-tested and reconciled with its manifest | Approved |
| QR-013 | Retired and voided QR IDs must never be reused | Approved |

## 4. Approved Smart QR Pro decisions

| ID | Decision | Status |
|---|---|---|
| PR-001 | Pro displays a database-backed public business landing page | Approved |
| PR-002 | Pro initially uses email/password authentication | Approved |
| PR-003 | Registration does not automatically grant access | Approved |
| PR-004 | Administrator approval is required before protected access | Approved |
| PR-005 | One business per Pro account initially | Approved |
| PR-006 | Customers can edit only permitted fields belonging to their business | Approved |
| PR-007 | Public pages expose only approved public information | Approved |
| PR-008 | No complex multi-owner or staff permission system in V1 | Approved |

## 5. Approved custom website decisions

| ID | Decision | Status |
|---|---|---|
| WS-001 | Each custom website is individually designed | Approved |
| WS-002 | Initial website scope is one scrolling page | Approved |
| WS-003 | Initial scope allows up to 15 product/service entries and 15 optimized photographs, subject to agreement | Approved |
| WS-004 | Website customers do not receive a dashboard/login in V1 | Approved |
| WS-005 | Website content and deployment are internally managed | Approved |
| WS-006 | Proposed URL pattern is `rupambarman.com/business/[slug]` | Approved, subject to security gate |
| WS-007 | Extra pages and major changes are separately quoted | Approved |
| WS-008 | Corrections required to deliver the agreed original scope are not paid updates | Approved |
| WS-009 | Arbitrary unreviewed customer JavaScript must not execute with platform-origin privileges | Approved security requirement |
| WS-010 | Custom website delivery must include a defined update and deployment process | Approved |

### Custom website security gate

Different URL paths on the same hostname are not separate browser
origins.

Before hosting customer-controlled HTML or JavaScript, the platform
must enforce an appropriate isolation strategy, such as a separate
origin or strictly reviewed markup and approved scripts under an
enforced Content Security Policy.

This requirement must be resolved before enabling custom scripts.

## 6. Approved technology decisions

| ID | Decision | Status |
|---|---|---|
| TC-001 | Next.js App Router and TypeScript | Approved |
| TC-002 | Supabase PostgreSQL | Approved |
| TC-003 | Supabase Auth | Approved |
| TC-004 | Supabase Storage | Approved |
| TC-005 | Vercel hosting | Approved |
| TC-006 | Private GitHub repository | Approved |
| TC-007 | VS Code, Node.js, npm and PowerShell for local development | Approved |
| TC-008 | Version-controlled SQL migrations | Approved |
| TC-009 | Dedicated project resources, isolated from GymDesk24 and MyMenu | Approved |
| TC-010 | Supabase CLI local stack for development/testing | Recommended; founder confirmation and setup pending |
| TC-011 | Use exactly one hosted Supabase project; do not create a second hosted project. The existing project’s final role (production or protected initial environment) must be explicitly confirmed before use for production or testing | Approved |

## 7. Approved security decisions

| ID | Decision | Status |
|---|---|---|
| SC-001 | Enable and test RLS on exposed database tables | Approved |
| SC-002 | Verify authorization server-side for every protected operation | Approved |
| SC-003 | Keep service-role credentials server-side only | Approved |
| SC-004 | Customers cannot promote themselves to administrator | Approved |
| SC-005 | Public pages must not expose private customer or payment data | Approved |
| SC-006 | Sensitive administrative actions must be auditable | Approved |
| SC-007 | Protect domain registration, DNS, backups and recovery | Approved |
| SC-008 | Test backup restoration rather than merely assuming backups work | Approved |
| SC-009 | Validate redirect destinations and prevent arbitrary redirects | Approved |
| SC-010 | Protect authentication and customer data against unauthorized access | Approved |

## 8. Implementation gates (not yet completed)

Approved requirements are not automatically implemented.

| ID | Requirement | Current status |
|---|---|---|
| IG-001 | Local Supabase CLI stack | Recommended; not confirmed/configured |
| IG-002 | One hosted Supabase project | Existing project in use; intended production/test role must be confirmed |
| IG-003 | Nine-table SQL schema | Executed through SQL Editor; migration history not established |
| IG-004 | RLS structure and behavioural security tests | RLS enabled/policies inspected; JWT behaviour pending |
| IG-005 | Authentication and approval workflow | Not implemented |
| IG-006 | Secure QR generator and batch manifest | Not implemented |
| IG-007 | Public QR resolver | Not implemented |
| IG-008 | Sales and inventory administration | Not implemented |
| IG-009 | Pro business experience | Not implemented |
| IG-010 | Custom website security isolation | Not implemented |
| IG-011 | Backup restoration and recovery test | Not tested |
| IG-012 | Production deployment | Not started |

## 9. Change approval process

When a new requirement or proposed change arises:

1. Identify the affected decision.
2. Explain why a change is needed.
3. Describe business, technical, security and cost implications.
4. Identify dependencies and affected documents.
5. Obtain explicit approval for material business or irreversible changes.
6. Update the master blueprint when the approved baseline changes.
7. Update relevant supporting documents.
8. Add the decision to this log.
9. Implement and test the approved change.
10. Record actual implementation status.

Never change an approved decision silently.

## 10. New decision record template

### Decision ID: [Unique ID]

- Date:
- Category:
- Decision:
- Reason:
- Alternatives considered:
- Business impact:
- Technical impact:
- Security impact:
- Approval status:
- Implementation status:
- Related documents:

## 11. Project baseline

**Current documentation baseline:** Master blueprint v1.4; database and security specification v1.4; QR operations v1.4; build roadmap v1.4; decisions log v1.4; environments and deployment v1.2.

**Documentation status:** Reconciled baseline; database technical review remains open

**Software implementation:** Not started

**Production deployment:** Not started

---

**Reference:** `docs/00-master-blueprint.md`


---

## 12. Superseding decisions — 8 December 2026 (IST)

The following decisions supersede any conflicting earlier wording in
this document or other project documentation.

| ID | Decision | Status |
|---|---|---|
| BD-014 | V1 does not store payment information, receipts, amount received, balances, payment methods, payment references or payment status | Approved |
| BD-015 | No payment gateway, payment table or payment reconciliation is implemented in V1 | Approved |
| DB-001 | V1 database contains nine tables: profiles, business_profiles, qr_batches, qr_codes, registration_requests, orders, order_items, business_sites and admin_audit_logs | Approved design baseline |
| DB-002 | Orders record products/services, agreed commercial values and fulfilment only; they are not a payment ledger | Approved |
| DB-003 | `order_payments` is not part of V1 | Rejected for V1 |
| DB-004 | Future payment integration remains possible, but requires a separate design and explicit approval when the business is ready | Deferred |
| DB-005 | Keep the application portable across standard Next.js hosting providers; avoid unnecessary provider-specific dependencies | Approved |

Manual collection of money is an offline business operation. The
platform records the order and delivery obligation only.

The nine-table schema and its security requirements are specified in
`01-database-and-security.md` version 1.4. The SQL Editor package v1.4.3
was reported executed in the existing hosted Supabase project. This is
an installed SQL baseline, but it is not yet represented by a
version-controlled Supabase CLI migration history. Recording a design
decision does not itself implement a migration.


## 13. Superseding environment decision — 8 December 2026 (IST)

The founder confirmed **one hosted Supabase project and no second
hosted development/staging project**. Adoption of the Supabase CLI local
stack is recommended but has not been explicitly confirmed. This
supersedes any older wording suggesting separate hosted development and
production Supabase projects. The current hosted database must not be
used for destructive tests or routine test fixtures. A version-controlled
migration/baseline workflow must be established before further schema
changes.

The founder also confirmed that V1 does not store payment information.
Manual money collection is outside the application. `orders` and
`order_items` may store agreed product/service prices and totals as
commercial snapshots; these values do not represent receipt of money.


## 14. QR database design decisions — 8 December 2026 (IST)

| ID | Decision | Status |
|---|---|---|
| QR-014 | Add `qr_batches` as the ninth application table to manage generation, manifests, quality approval, print approval, quarantine and closure | Approved |
| QR-015 | QR public IDs use 128 bits of cryptographic randomness encoded as 26-character Crockford Base32 | Approved design |
| QR-016 | QR `public_id`, batch membership and original sale references are immutable; QR records are not deleted or recycled | Approved design |
| QR-017 | A customer-assigned QR cannot be transferred to another customer/business; replacement requires a new QR identity | Approved design |
| QR-018 | Basic-to-Pro upgrade preserves public ID and original order references; current service references move to the upgrade order item | Approved design |
| QR-019 | QR allocation quantity is counted using `current_order_item_id` under a row lock; origin and current references are never double-counted | Approved design |
| QR-020 | Every state-changing admin operation uses an idempotency key and writes its audit record in the same transaction | Approved design |
| DB-006 | `business_profiles.owner_user_id` is immutable in V1; no ownership transfer workflow | Approved design |

These are database design decisions. They do not mean that SQL, QR
generation, resolver code, batch printing or physical quality tests have
been implemented.


## 15. Implementation and verification update — 8 December 2026 (IST)

The founder reports that the SQL Editor package
`rupam-supabase-sql-editor-v1.4.3-final-static-audit.zip` was executed
against the existing hosted Supabase project. The project had no
business/customer records at that time and contained the first
administrator account.

Reported results:
- Preflight confirmed `pgcrypto` version 1.3 in schema `extensions`.
- All nine application tables exist and have RLS enabled.
- No payment-related tables or columns were found.
- Trigger inventory and eight RLS policies were inspected.
- RPC grant inspection showed 18 admin RPCs and four customer RPCs
  granted to `authenticated`; `resolve_public_qr` was granted to
  `anon` and `authenticated`.
- First administrator bootstrap returned role `admin` and status
  `active`.
- Malformed QR resolver input returned `not_found`.
- All executed SQL scripts reported success. Script `006` was run
  before `005`, differing from the package's stated order; both reported
  success, but the deviation must remain documented and be reviewed.

These checks establish reported installation and structural metadata,
not full behaviour. Real customer JWT permissions, cross-customer
isolation, order/QR workflows, idempotency, concurrency, Storage,
HTTP resolver behaviour, physical QR scanning and backup restoration
remain unverified.

The SQL Editor package is not a Supabase CLI migration history. No
local Supabase CLI stack has been confirmed. The founder has approved
one hosted Supabase project and no second hosted project; whether to
adopt a local CLI stack as the development/test target remains pending.

## 16. Documentation and development sequence decision — 8 December 2026 (IST)

Decision: begin application foundation development without requiring
the full database behavioural test matrix to be completed first. Perform
targeted integration and security tests alongside implementation, then
complete the full database/application test suite before production use.

This seven-file documentation reconciliation supersedes the earlier
proposed synchronization package and aligns the repository documents
with the reported SQL installation and current project decisions. The
16 approved HTML sample websites remain deferred to the final
sample-gallery phase.

No production launch, real customer onboarding, destructive hosted
database test, production migration or DNS change is authorized by this
decision.

**Version 1.4 — 8 December 2026 (IST):** Corrects the documentation baseline references, reconciles the distinction between installed SQL and version-controlled migration history, and records the approved development/testing sequence.
