
# Build Roadmap and Testing Strategy
## Rupam Barman Business QR & Website Platform

**Document version:** 1.2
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
6. Use the local Supabase CLI stack for development/testing and one
   hosted Supabase project for production only.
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
- Database platform: Supabase planned
- Hosting platform: Vercel planned

The initial Next.js application was built, linted and pushed to
GitHub during project setup.

The current local working tree, repository state, Supabase project
and Vercel project must be rechecked before implementation.

Do not assume that a previously successful check proves the current
state is unchanged.

## 4. Approved implementation sequence

### Phase 0 — Documentation and project foundation

Deliverables:

- Complete and cross-checked project documentation.
- Project-specific development instructions.
- Verified local project directory and Git repository.
- Local Supabase CLI stack with synthetic development/test data; one
  hosted Supabase project reserved for production.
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

Deliverables:

- Initial database schema required for QR inventory.
- Secure random QR ID generation.
- Unique QR database records.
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

- QR inventory administration.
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
- Physical QR inventory reconciles with orders.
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

1. Generate a QR batch.
2. Export its manifest.
3. Decode-test generated assets.
4. Reconcile assets with inventory.
5. Record a sale.
6. Assign a Basic QR.
7. Verify its Google review destination.
8. Activate and scan it.
9. Change its stored destination.
10. Scan the same physical QR again.
11. Upgrade it to Pro.
12. Verify the same QR displays the Pro page.
13. Pause the QR.
14. Verify paused behaviour.
15. Retire the QR.
16. Verify inactive behaviour.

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
- Use the Supabase CLI local stack with synthetic data for testing; reserve the single hosted Supabase project for production.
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

At the Version 1.3 documentation baseline:

| Item | Status |
|---|---|
| Initial Next.js project | Created and previously verified |
| Private GitHub repository | Created and previously verified |
| Documentation | Prepared; final consistency review pending |
| Project-specific AGENTS.md | Review pending |
| Local Supabase CLI stack | Not confirmed |
| Database migrations | Not implemented |
| QR inventory generator | Not implemented |
| QR resolver | Not implemented |
| Basic assignment workflow | Not implemented |
| Public platform website | Not implemented |
| Pro backend | Not implemented |
| Customer dashboard | Not implemented |
| Sales administration | Not implemented |
| Custom website workflow | Not implemented |
| Production deployment | Not started |

Update statuses only after implementation and verification.

---

**Reference:** `docs/00-master-blueprint.md`
