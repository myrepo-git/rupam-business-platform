
# Build Roadmap and Testing Strategy
## Rupam Barman Business QR & Website Platform

**Document version:** 1.4
**Last updated:** 8 December 2026 (IST)
**Status:** Approved development roadmap

> **Superseding decision — 8 December 2026 (IST):** Remove payment
> recording, payment status, balance and reconciliation from V1
> implementation and acceptance criteria. Orders and fulfilment remain
> in scope; payment collection is outside the platform. See
> `04-decisions-log.md`.

---

## 1. Purpose

This document defines the implementation sequence, development
deliverables, testing requirements and acceptance criteria.

The master blueprint (`00-master-blueprint.md`) is the primary source
of truth. This roadmap must remain consistent with its development
phases.

The roadmap records planned work. It does not claim that a feature
has been implemented or tested.

## 2. Development principles

1. Build incrementally and verify each stage.
2. Follow the dependency order in the master blueprint.
3. Complete the QR inventory and Basic QR workflow before expanding
   into Pro functionality.
4. Apply security requirements from the beginning.
5. Use version-controlled SQL migrations.
6. Use exactly one hosted Supabase project; no second hosted project is
   approved. Supabase CLI local development/testing is recommended but
   not yet confirmed. Do not use the current hosted database for
   destructive tests or real customer activity until its role is agreed.
7. Test both permitted and denied operations.
8. Avoid features outside the approved V1 scope.
9. Record significant technical decisions.
10. Obtain approval before production deployment or irreversible
    changes.

## 3. Current project baseline

Previously verified setup:

- Project: `rupam-business-platform`
- Framework: Next.js App Router
- Language: TypeScript
- Source control: Private GitHub repository
- Local development: VS Code and PowerShell
- Database platform: Supabase; initial nine-table SQL package executed
  in the existing hosted project
- Hosting platform: Vercel intended; project configuration not verified

The supplied repository contains a minimal Next.js App Router /
TypeScript starter. Its current dependency manifest does not yet include
Supabase client packages or application workflows. Repository remote,
working-tree state, local Node/npm versions and Vercel configuration
must be checked by the founder before execution.

The existing hosted Supabase project contains the initial database
schema and first administrator account. Reported structural checks have
passed, but behavioural/security tests remain pending. Do not assume
that this proves application integration or production readiness.

## 4. Approved implementation sequence

### Phase 0 — Documentation and project foundation

Deliverables:

- Complete and cross-checked project documentation.
- Project-specific development instructions.
- Verified local project directory and Git repository.
- Confirmed development database target. The Supabase CLI local stack
  is recommended but requires an explicit setup decision; the current
  hosted project must remain protected until a safe test arrangement
  is established.
- Secure environment-variable configuration.
- Initial preview deployment setup where appropriate.

Acceptance criteria:

- Documentation is consistent with the master blueprint.
- Project-specific instructions are in place.
- Correct Git repository and remote are verified.
- `.env.local` remains ignored by Git.
- Development environment is isolated from other projects.
- Local application runs and builds successfully.

### Phase 1 — QR inventory foundation

Database baseline: the nine-table schema and supporting SQL operations/security package have already been installed in the existing hosted Supabase project. Do not recreate or blindly re-run the schema scripts. Establish a safe, version-controlled baseline/migration workflow before making further schema changes.

Remaining deliverables:

- Secure application-side QR ID generation and inventory workflow.
- Unique QR database records through the approved database operations.
- QR asset generation.
- CSV batch manifest.
- Asset decode validation.
- Manifest-to-stock reconciliation.
- Safe resolver responses for unknown and unassigned IDs.

Acceptance criteria:

- IDs are unique, non-sequential and have at least 128 bits of
  cryptographic randomness.
- Every generated QR contains the correct platform URL.
- Every asset successfully decodes.
- Every asset matches its manifest entry.
- Physical inventory and assignment states remain separate.
- Unknown and unassigned IDs never cause arbitrary redirects.
- Voided IDs are never reused.

The first working QR deliverable is the complete inventory workflow,
not merely an image generator.

### Phase 2 — Basic QR assignment and redirect

Deliverables:

- Authorized administrator assignment.
- Google review URL validation.
- Manual destination verification.
- Basic QR activation.
- Temporary redirect resolver.
- Destination correction and audit workflow.

Acceptance criteria:

- Only authorized administration can assign or change destinations.
- Stored destinations use approved HTTPS Google review URL formats.
- The exact destination is manually verified.
- Basic uses HTTP 302 or 307, never 301.
- Explicit no-store/no-cache behaviour is verified.
- Destination changes work without QR reprinting.
- Public query parameters cannot override destinations.
- Physical QR scans work on tested Android and iOS devices.

### Phase 3 — Public platform website

Deliverables:

- Public platform homepage.
- Product information.
- Service descriptions.
- Contact information.
- Privacy information.
- Customer-facing terms and service limitations.

Acceptance criteria:

- Responsive mobile and desktop layouts.
- Correct product descriptions and working prices.
- Functional contact links.
- Clear explanation of hosting and Google service dependencies.
- No private customer or administrative information exposed.

### Phase 4 — Smart QR Pro backend

Deliverables:

- Business profile data model.
- Supabase Auth integration.
- Registration requests.
- Manual administrator approval.
- Pro QR resolution.
- Row Level Security.
- Controlled public business information.

Acceptance criteria:

- Pending customers cannot access protected dashboard functions.
- Customers cannot promote themselves.
- Cross-customer access is denied.
- Approved Pro QR codes display the correct business.
- Public pages expose only approved fields.
- Sensitive administrative actions are recorded.

### Phase 5 — Customer dashboard

Deliverables:

- Approved customer login.
- Business profile management.
- Permitted profile editing.
- English and Bengali content management.
- Approved contact and review link management.

Acceptance criteria:

- Customers can access only their authorized business.
- Customers cannot change protected account or approval fields.
- Changes are validated.
- Language switching works correctly.
- Public page updates are verified.

### Phase 6 — Administration and sales operations

Deliverables:

- QR batch administration (`qr_batches`).
- QR inventory administration (`qr_codes`).
- Business and customer management.
- Manual order recording.
- Order items and price snapshots.
- Fulfilment status only; no payment tracking.
- QR assignment and activation management.
- Pause, resume and retirement operations.
- Administrative audit records.

Acceptance criteria:

- Orders support multiple products and quantities.
- Historical agreed prices remain unchanged.
- No payment data is stored or exposed.
- Physical QR inventory reconciles with QR batches and order-item quantities.
- Concurrent assignment cannot exceed an order item's purchased quantity.
- Basic-to-Pro upgrade preserves public ID and original sale references,
  while counting against the upgrade line exactly once.
- Retired/voided IDs cannot be reused or reactivated.
- Protected actions require administrator authorization.
- Sensitive actions are auditable.

### Phase 7 — Custom business websites

Deliverables:

- Custom website order and delivery workflow.
- Unique slug handling.
- One representative website.
- Static website assets and routing.
- Security isolation strategy.
- Preview, deployment and rollback procedure.

Acceptance criteria:

- Slugs are unique and validated.
- Missing websites return controlled 404 responses.
- Clean URL behaviour is tested.
- Assets are organized and correctly served.
- Customer-controlled scripts cannot compromise platform
  authentication.
- Deployment and rollback are tested.

Custom website deployment must not proceed with unreviewed
customer JavaScript sharing the authenticated platform origin.

### Phase 8 — Production readiness

Deliverables:

- Security and privacy review.
- End-to-end tests.
- Physical QR device tests.
- Production Supabase configuration.
- Production Vercel configuration.
- Domain and DNS verification.
- Backup and restoration tests.
- Recovery procedure.
- Customer-facing terms and privacy information.

Acceptance criteria:

- Critical workflows pass.
- No unresolved critical security issues remain.
- Database and Storage recovery have been tested.
- Production environment variables are verified.
- Domain and resolver work correctly.
- Production launch receives explicit approval.

### Phase 9 — Sample website gallery

Deliverables:

- Inspect existing HTML sample websites.
- Verify every sample's content and functionality.
- Correct visual and responsive issues.
- Test English and Bengali switching.
- Test forms, WhatsApp links and navigation.
- Publish only verified samples.

Acceptance criteria:

- Every published sample has been tested.
- Images and content accurately represent the business category.
- No broken interactions.
- Mobile and desktop layouts are checked.
- No sample is represented as production-ready without verification.

## 5. Testing strategy

### 5.1 Unit testing

Test isolated logic:

- QR ID generation.
- QR ID uniqueness.
- QR state transitions.
- Google URL validation.
- Order calculations.
- Slug validation.
- Permission checks.

### 5.2 Integration testing

Test:

- Next.js and Supabase integration.
- Authentication and authorization.
- Database constraints and RLS.
- QR inventory and resolver.
- Orders and inventory references.
- Business profiles and public pages.
- Storage access policies.

### 5.3 Security testing

Verify:

- RLS on exposed tables.
- Cross-customer access denial.
- Administrator-only operations.
- Pending-account restrictions.
- Public data minimization.
- Redirect destination validation.
- Secret-key handling.
- Upload restrictions.
- Abuse protection.
- Custom website origin isolation.

### 5.4 End-to-end testing

Test the following complete workflow:

1. Create a `qr_batches` record and generate QR identities.
2. Export the private manifest and record its SHA-256 hash.
3. Decode-test every generated asset.
4. Reconcile actual QR rows, files, hashes and manifest.
5. Record quality approval and print approval.
6. Verify physical print samples and record print completion.
7. Record an order and its product line.
8. Assign a Basic QR under a row lock and verify allocation count.
9. Verify its Google review destination.
10. Activate and scan it.
11. Change its stored destination.
12. Scan the same physical QR again.
13. Upgrade it to Pro using a new upgrade order item.
14. Verify the same QR displays the Pro page and original order references remain unchanged.
15. Pause the QR.
16. Verify paused behaviour.
17. Retire the QR.
18. Verify inactive behaviour and permanent non-reuse.

### 5.5 Physical QR testing

Test printed acrylic stands using:

- Android devices.
- iPhones.
- Different camera applications.
- Realistic indoor lighting.
- Realistic scanning distances and angles.
- Actual print dimensions and materials.

Digital QR validation alone is insufficient.

## 6. Release and deployment rules

- Develop locally first.
- Prefer a Supabase CLI local stack with synthetic data once adopted; the current hosted project is protected and must not be treated as a disposable test database.
- Review preview deployments before release.
- Verify environment variables independently.
- Review SQL migrations before execution.
- Keep a known-good deployment for rollback.
- Do not change production DNS or domain configuration without approval.
- Do not introduce real customer data before production readiness.
- Obtain explicit approval before production launch.

## 7. Change management

When requirements change:

1. Identify the affected feature and decision.
2. Explain the reason for the change.
3. Identify dependencies.
4. Describe business, technical, security and cost implications.
5. Obtain approval for material or irreversible changes.
6. Update the master blueprint if an approved baseline decision changes.
7. Update affected supporting documents.
8. Record the decision.
9. Implement and test the change.
10. Record the verified implementation status.

## 8. V1 exclusions

Unless separately approved, do not build:

- Payment gateway integration.
- Subscription billing.
- Automatic Pro approval.
- Basic QR customer dashboard.
- Custom website customer dashboard.
- Drag-and-drop website builder.
- Automatic website generation.
- Advanced CRM or analytics.
- Advertising system.
- Multi-owner or staff permission system.
- Shipping automation.
- Unreviewed customer code execution on the platform origin.

## 9. Current implementation status

As of 8 December 2026 (IST):

| Item | Status |
|---|---|
| Next.js starter repository | Uploaded and inspected; application features not started |
| Private GitHub repository | Previously reported created; current remote/branch must be rechecked |
| Project documentation | Seven-file documentation baseline reconciled; application implementation not started |
| Project-specific AGENTS.md | Present; reviewed at a high level; follow its Next.js documentation rule |
| Hosted Supabase project | Existing project contains initial schema and first admin account |
| Nine-table schema and RLS enablement | Reported executed and structurally checked |
| SQL RPCs, triggers and grants | Reported installed; definitions/grants inspected |
| Customer JWT and cross-customer tests | Pending |
| Supabase CLI local stack | Recommended; not confirmed/configured |
| Version-controlled migration history | Not established; current scripts were run through SQL Editor |
| QR ID generator and batch manifest | Not implemented |
| QR asset generation and physical printing | Not implemented |
| HTTP QR resolver route | Not implemented |
| Basic QR assignment and activation | Not end-to-end tested |
| Pro registration and customer dashboard | Not implemented |
| Sales administration | Not implemented |
| Custom website workflow | Not implemented |
| Sample website gallery | Deliberately deferred until the final phase |
| Vercel configuration / deployment | Not verified / not started |

### Development gate

Application foundation work may begin against the reviewed schema, but
database-dependent features must be wired only after inspecting the
actual installed RPC signatures and return shapes. Add automated and
manual integration tests alongside each workflow. Complete customer
authorization, cross-customer isolation, idempotency, concurrency,
Storage, resolver and recovery tests before production use.

The founder manually executes commands and SQL. Never state that a
command, migration, test or deployment has run unless its output has
been supplied and checked.

**Version 1.4 — 8 December 2026 (IST):** Reconciles the roadmap with the reported installed SQL baseline, clarifies the unconfirmed development database target, records application implementation as not started, and defers full behavioural testing until feature integration while retaining the full pre-production test gate.
