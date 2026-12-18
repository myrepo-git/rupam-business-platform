# Rupam Business Platform — QR Product Architecture Decision Lock

**Document ID:** RBP-QR-ARCH-001\
**Version:** 1.0\
**Status:** APPROVED DESIGN BASELINE — implementation pending\
**Decision date:** 18 December 2026 (IST)\
**Owner:** Rupam Barman\
**Source baseline inspected:** `rupam-business-platform-main (9).zip`, Git commit `24bc8e8`\
**Scope:** Basic Google Review QR and Smart QR Pro only\
**Supersedes:** Conflicting V1 QR sales, assignment, printing and activation rules in `docs/00-master-blueprint.md`, `docs/02-qr-inventory-and-operations.md` and `docs/04-decisions-log.md`; unrelated product and technical decisions remain in force.\
**Excluded:** Custom business website workflow, order management, payment gateway, subscriptions

---

## 1. Purpose and authority

This document locks the V1 product and technical architecture for the manually operated QR business. It is the implementation reference for the owner, future developers, and future AI assistants.

It records **approved decisions**, not claims that implementation or testing is complete. The uploaded source ZIP at commit `24bc8e8` was inspected for this design. The live Supabase database was not queried during this document's preparation. Previously reported successful execution and verification of migration `20261217_005_basic_qr_activation_batch_hold_guard.sql` remain historical user-provided evidence; they must not be represented as a fresh live check.

**Supersession rule:** For the in-scope V1 Basic QR and Smart QR Pro workflows, this document takes precedence over conflicting order-dependent sales, QR assignment, printing and activation instructions in the listed earlier documents. The existing master blueprint remains applicable to unrelated platform decisions until it is reconciled. The documentation index and decision log must be updated during implementation so future readers have one clear source of truth.

When implementation differs from this document, do not silently change the design. Identify the discrepancy, preserve working data and code, and obtain approval for any material change.

### Status vocabulary

- **Approved:** decision locked in this document.
- **Implemented:** present in source or database, supported by evidence.
- **Tested:** passed a defined test with recorded output.
- **Deployed:** deployed through the approved Vercel CLI workflow.
- **Production-verified:** tested against the configured production domain and live services.

A design decision is not proof of implementation.

## 2. Product and operating model

The owner sells physical acrylic QR stands in person and operates the software manually.

| Product | Price (working launch price) | Customer account | Scan behaviour |
|---|---:|---|---|
| Basic Google Review QR | ₹399 | No | Redirect directly to the verified Google Review destination |
| Smart QR Pro | ₹999 | Yes, after registration and admin approval | Open the customer's public business landing page |

The same universal QR identity and printed artwork can be sold as either Basic or Pro. Product type is selected when the physical stand is assigned to a customer; it is not embedded in the printed QR image.

The owner physically carries stands, selects the exact stand being handed to a customer, and assigns that stand's unique QR identity in the admin interface.

### Explicit V1 exclusions

- No order-entry UI or order-management workflow.
- No order/fulfilment number required to assign a QR.
- No payment gateway, in-app payment tracking, subscription or automated checkout.
- No customer account for Basic.
- No custom website builder or custom website workflow in this implementation phase.
- No automatic customer approval or automatic QR activation.
- No QR identity reuse or transfer to another customer.

Existing order tables, order records, and legacy order-related database functions are not to be dropped as part of this work. They may remain dormant for historical compatibility. Reconsider order management only after the owner has generated at least ₹20 lakh from manual sales and a separate business review confirms the need. This is a review trigger, not an automatic commitment to build it.

## 3. Core architecture principles

1. **Physical reality drives the UI.** A QR identity represents one physical stand.
2. **Generate once, print, then sell.** QR identity and public URL remain stable.
3. **Printed stock is the sellable inventory.** Only confirmed printed, unassigned, unheld, non-test, non-retired stock is available.
4. **One universal QR format.** Basic and Pro use the same `/q/[id]` resolver.
5. **The database is authoritative.** Availability is derived; the UI must not maintain a separate manually editable availability status.
6. **Direct assignment, no artificial orders.** Admin connects the selected QR identity directly to the customer/business.
7. **Atomic critical operations.** Assignment and activation must be transactional, authorized and audited.
8. **Preserve existing working foundations.** Reuse QR IDs, batches, auth, profile tables, resolver and audit infrastructure wherever sound.
9. **Keep V1 small.** No extra workflow or service unless required for the two products.
10. **No reuse of physical QR identities.** A wrong or lost customer-assigned stand is retired; a replacement receives a new identity.

## 4. Physical QR stock lifecycle

### 4.1 Generation and printing

1. Admin creates a QR batch with a unique batch code and quantity.
2. The system generates cryptographically random, non-sequential public IDs and stable URLs under the configured permanent HTTPS domain: `https://<confirmed-domain>/q/[id]`.
3. The system creates and verifies each QR asset against its expected URL and manifest.
4. Admin downloads one print pack for the batch.
5. The print pack contains one print-ready artwork file per QR identity and a private/internal CSV manifest. The artwork visibly includes the QR and its human-readable support reference, outside the QR quiet zone.
6. Admin physically prints the stands.
7. Admin marks either individual QR identities or all eligible identities in the batch as physically printed.

The artwork is universal; it does not say Basic or Pro. The customer product type is selected at assignment.

### 4.2 Print pack requirements

- One downloadable ZIP per batch.
- One print-ready artwork file per QR identity, with sufficient resolution, contrast and quiet zone.
- QR payload uses the final permanent HTTPS domain.
- Human-readable support reference is printed below/beside the QR, never inside its quiet zone.
- A CSV manifest maps support reference, public ID, batch, filename and asset hash.
- The manifest and inventory are private; do not place them in a public Storage bucket.
- Verify every generated asset decodes to its exact expected URL.
- Include physical sample scans from actual printed acrylic stands before marking the relevant stock printed.
- Do not generate commercial print packs using localhost, preview URLs, or a temporary Vercel domain.

The exact artwork format (SVG, high-resolution PNG, or both) may follow the existing implementation and printer requirements. The user-facing operation remains one batch download.

### 4.3 Printing confirmation

Both operations are required:

- **Mark selected QR as printed:** for partial printing.
- **Mark remaining eligible batch stock printed:** for completing a batch in one action.

A batch may be partially printed. Individually confirmed printed identities become eligible for sale even while the batch remains partially complete. Batch-level completion must not falsely mark unprinted identities as printed.

The existing batch quality-control and print-approval safeguards remain in force. The UI may simplify them into clear actions such as “Prepare for printing” and “Mark printed”; simplifying the UI must not bypass database QC, asset verification, batch holds or audit requirements.

The existing batch lifecycle includes generated, quality-checked, print-approved, printed, closed and quarantined states. Preserve valid transitions. A batch should only reach its completed/closed state after all planned identities have been reconciled as printed or voided, according to the existing lifecycle rules. Do not invent a new batch status if the existing model can represent partial printing safely.

### 4.4 Availability definition

**Available QR =**
- individual QR `inventory_status = printed`;
- `assignment_status = unassigned`;
- product mode is null;
- no batch hold/quarantine applies;
- not a test identity/batch;
- not voided, retired or otherwise blocked.

“Available” is a derived UI label/filter, not a new independently editable database status.

The inventory list must show at minimum:
- support reference;
- batch code;
- printing status;
- availability/assignment status;
- product mode when assigned;
- business name or customer/profile reference when assigned;
- relevant action.

Search by support reference and filter by Available, Not printed, Assigned/Active, Paused and Retired. Default the sales selection view to Available only.

Test inventory, including the known `RBP-TEST-2026-001` batch, must remain excluded from commercial stock. Do not convert test QR identities into commercial inventory.

## 5. Human-readable physical stand identification

Every printed stand must display the existing unique `support_reference` in readable text, such as `QR-XXXXXXXXXX`.

- The support reference is an inventory lookup aid, not an authentication credential.
- The permanent public ID remains cryptographically random and is used in the QR URL.
- The support reference must be unique and immutable.
- Admin must be able to search/scan/type this reference and locate the exact QR record.
- Never use a customer name, phone number, sequential number or business details in the public QR URL.

## 6. Basic QR — ₹399

### 6.1 Admin workflow

1. Owner physically selects the stand being sold.
2. Admin searches/selects its support reference from Available QR stock.
3. Admin enters the business name (required).
4. Admin may enter a business phone number (optional).
5. Admin enters the Google Review URL.
6. Admin opens the exact URL and confirms it belongs to the intended business.
7. Admin activates the Basic QR.
8. The system atomically validates eligibility, stores the business details and destination, assigns the product mode, activates the QR and writes an audit event.
9. Owner scans the physical stand once and hands it over.

No customer account, order record or separate fulfilment operation is required.

### 6.2 Basic data and behaviour

- Store Basic business name and optional phone against the QR identity (or the smallest equivalent existing structure that avoids unnecessary new tables).
- Store the Google Review URL server-side.
- Basic QR has `product_mode = basic`, no Pro `business_profile_id`, and active assignment state after successful activation.
- Enforce consistent Google URL validation in the database operation and public resolver.
- Accept only supported HTTPS Google Review URL forms. URL validation does not prove business ownership; the admin must manually open and verify the exact destination.
- Do not server-fetch arbitrary user-supplied URLs.
- Do not accept a redirect destination from public query parameters.
- Correcting a verified destination later does not require reprinting and must be audited.

### 6.3 Atomicity and safety

One admin operation should perform the Basic assignment and activation together. It must:
- require an active authorized admin;
- lock the batch and QR in a consistent order;
- require printed, unassigned, non-test stock and an eligible batch with no hold;
- validate the business name and optional phone;
- validate the Google URL;
- require explicit confirmation of manual destination verification;
- set Basic mode and customer details;
- set assignment/activation timestamps and status;
- record an audit event in the same transaction;
- be idempotent or safely reject duplicate/replayed requests.

A QR already assigned, active, paused, retired, voided, unprinted, held or test-only must not be assigned through the normal sale action.

## 7. Smart QR Pro — ₹999

### 7.1 Customer workflow

1. Customer registers and signs in.
2. Customer submits a Smart QR Pro access request with business name, requester/contact name and phone, using the existing registration-request foundation.
3. Admin reviews the request and manually approves or rejects it.
4. Approval creates/links the customer's draft business profile and grants the intended Pro access.
5. Customer completes their business profile in the dashboard.
6. Customer and owner arrange the physical stand handover.
7. Admin selects the exact printed Available QR by support reference and assigns it to that customer's business profile.
8. The QR immediately leaves Available stock and enters assigned/inactive state.
9. Admin reviews profile readiness and activates the business profile and QR together.
10. Owner scans the stand and hands it over.

Approval, physical QR assignment and public activation are separate events because they represent different real-world facts.

### 7.2 Profile fields

The customer may edit their own permitted business profile fields:
- business name;
- business description;
- business phone;
- WhatsApp number;
- address;
- Google Maps URL;
- Google Review URL;
- business website;
- supported social links (Instagram, Facebook, YouTube, LinkedIn, X, where fields are supported by the existing schema).

The current profile form's social-links object is not sufficient if it is merely round-tripped unchanged. Provide actual editable fields and persist them.

Do not expose customer-editable fields for account ownership, profile approval/status, QR assignment, internal notes, admin review, or audit metadata.

Logo upload is excluded from this V1 implementation unless the existing upload/storage implementation is proven complete and secure. Do not expose a nonfunctional logo-path field.

### 7.3 Pro assignment

The admin assignment operation must:
- require active admin authorization;
- require an approved Pro customer and the correct profile owner;
- require a complete/eligible printed QR and unheld, non-test batch;
- lock the batch, QR and relevant profile in a consistent order;
- ensure the profile does not already have a conflicting active QR;
- assign the QR to the profile;
- set Pro product mode and assigned state;
- keep it unavailable from stock immediately;
- write an audit event;
- not require an order/order-item reference.

A profile can be approved and drafted before a physical QR is assigned. An assigned Pro QR remains assigned and unavailable even if the profile is not yet ready for activation.

### 7.4 Pro activation

Use one atomic admin operation to activate both the business profile and its assigned QR:
- verify the current admin;
- lock the QR and profile consistently;
- verify QR is assigned to that profile and is Pro mode;
- verify profile ownership and approved account;
- validate required public fields and allowed URL formats;
- activate the business profile and QR in the same transaction;
- record the audit event;
- reject inconsistent or incomplete state without partially activating either record.

After activation, the customer may update permitted profile fields. Changes must be validated and restricted to their own profile. Customer edits must not alter QR ownership, activation status, or admin-controlled state. Profile changes may appear on the public page after save; do not require repeated admin approval for ordinary permitted content edits unless a specific safety issue requires administrative intervention.

### 7.5 Pro pause and retirement

Admin can pause an active Pro QR/profile when necessary. Pausing must preserve assignment and must not return the physical stand to Available stock. Retiring a customer-assigned QR is terminal; replacement uses a new printed identity. Never transfer the old QR to a different business.

## 8. Public QR resolver

All stands use the same permanent URL shape: `https://<confirmed-domain>/q/[public_id]`.

The server resolves the QR from the database. Public input never supplies the destination.

| QR state | Public result |
|---|---|
| Unknown ID | Controlled not-found page |
| Generated/unprinted/unassigned | Clear not-activated message |
| Printed but unassigned | Clear not-activated message |
| Pro assigned but not active | Clear not-activated message |
| Active Basic | Temporary redirect to verified Google Review URL |
| Active Pro | Render that business's public landing page |
| Paused | Controlled paused message |
| Retired/voided | Controlled inactive message |

Basic uses temporary 302/307 behaviour, never 301, with no-store/no-cache headers so destination changes take effect. Pro exposes only approved public business fields. Never expose email, internal notes, payment details, user IDs or admin metadata.

Suggested inactive wording: “This QR code is not active yet. Please contact the seller.” It must not look like a broken or missing business page.

## 9. Final admin UI

The everyday admin interface has three primary operational areas:

### A. QR Stock
- Create batch.
- Generate and verify QR artwork.
- Download batch print pack.
- Prepare for printing using existing QC safeguards.
- Mark selected QR printed.
- Mark remaining eligible batch QR printed.
- View/search/filter inventory and Available stock.

### B. Basic QR
- Show Available QR stock.
- Select/search exact physical stand.
- Enter business name, optional phone and Google Review URL.
- Confirm URL verification.
- Activate.
- View active Basic assignments and update/pause/retire where supported.

### C. Smart QR Pro
- View pending requests.
- Approve/reject requests.
- View approved/draft profiles and readiness.
- Select an Available QR and assign it to a profile.
- Activate profile and QR together.
- Manage active/paused Pro profiles and permitted customer access.

Remove order creation and order fulfilment from the V1 visible navigation and QR workflows. Do not delete historical order data or legacy tables/functions as part of this change.

The UI must be mobile-first because the owner will use it while visiting businesses and carrying physical stands. The support reference must be searchable without navigating through multiple screens.

## 10. Database and security decisions

Preserve existing `qr_batches`, `qr_codes`, `profiles`, `registration_requests`, `business_profiles`, audit structures, authentication, RLS and public resolver foundations wherever possible.

The current schema and application use order references in some assignment constraints/functions. V1 direct assignment must no longer require an order or order-item reference. A versioned migration must:
- safely relax/replace only the constraints that incorrectly require order references for direct V1 assignments;
- preserve nullable legacy order columns and all historical order-linked rows;
- add the smallest necessary Basic business identity fields if no suitable existing structure exists;
- add/replace narrow admin RPCs for Basic assignment/activation and Pro assignment/activation;
- add individual printed confirmation while preserving batch QC and hold logic;
- maintain unique, immutable QR IDs and support references;
- maintain valid state combinations;
- maintain row locks, transaction boundaries, authorization and audit events;
- keep all customer-facing access under RLS and server/database authorization;
- avoid broad table grants or client-side privileged operations.

Do not add a separate Available status column. Availability is derived from existing inventory, assignment, batch hold and test status.

Do not drop order tables, order history, or legacy order functions. Do not rewrite the entire database. Use a forward-only, versioned migration consistent with the existing SQL Editor package and execution history. The migration must be reviewed against the exact current schema before execution.

### Lock ordering

Where an operation touches a batch and QR, acquire locks consistently (batch first, QR second) to reduce deadlock risk. For Pro operations, establish and document a consistent order for batch, QR and profile/request rows. Do not rely on UI filtering for security; re-check eligibility inside the transaction.

### Idempotency

Use operation keys for operations that may be retried after network uncertainty. A repeated request must not assign a QR twice, create duplicate business records or produce duplicate audit side effects.

## 11. Domain, deployment and backups

- GitHub is used for source control and code history only.
- Deploy using the installed Vercel CLI, not GitHub-triggered deployment as the chosen workflow.
- Supabase PostgreSQL is the database.
- Use PostgreSQL dump backup before schema migrations.
- Do not store secrets in source control or documentation.
- The custom domain has been purchased, but the exact hostname and DNS/Vercel configuration must be confirmed from the actual account/configuration before production QR artwork is generated.
- Configure the permanent HTTPS domain and production `QR_PUBLIC_BASE_URL` before commercial print-pack generation.
- Preview deployments may be used for software verification, but no commercial QR artwork may encode a temporary preview or Vercel URL.
- The current source snapshot does not establish a separate hosted staging database. Do not assume one exists.
- Deployment is not complete until the Vercel CLI deployment, domain, environment variables and public resolver have been verified.
- A PostgreSQL dump is a backup artifact; a successful backup is not proof of restore capability. Record backup path/date and verify that the dump is readable. Do not claim restoration tested unless it is actually restored.

## 12. Implementation workstreams — five groups

1. **Database and migration:** direct assignments, individual printing, consistent constraints, atomic RPCs, URL validation and audit.
2. **QR stock and print pack:** production artwork with support reference, batch ZIP/manifest, individual/batch print confirmation, available inventory UI.
3. **Basic QR:** direct no-order assignment and activation, business identity fields, destination correction and resolver consistency.
4. **Smart QR Pro:** registration/request cleanup, profile editing, approval, physical QR assignment and atomic activation.
5. **Admin/public UI and documentation:** three admin areas, remove visible order/fulfilment workflow, inactive QR message, update project documentation.

Custom business website workflow is outside this implementation scope.

## 13. Acceptance criteria

The product is not complete merely because the build passes. The following journeys must work.

### Stock
- Create a commercial batch.
- Generate unique QR identities and verify every asset resolves to the expected permanent domain and public ID.
- Download the complete print pack and manifest.
- Mark one identity printed while the rest remain unprinted.
- Mark all remaining eligible identities printed.
- Confirm Available counts include only printed, unassigned, unheld, non-test stock.
- Confirm test batches never appear as saleable stock.
- Confirm one QR cannot be assigned twice.

### Basic
- Select a specific printed stand by support reference.
- Assign business name, optional phone and verified Google Review URL without creating an order.
- Confirm QR is removed from Available stock.
- Scan physical stand on a phone and reach the correct Google Review destination.
- Change destination through authorized admin operation and verify the same printed QR uses the new destination.
- Confirm wrong-domain URLs, unprinted stock, held batches and duplicate assignments are rejected.

### Pro
- Customer registers, confirms email and submits request.
- Admin approves; draft profile is created/linked correctly.
- Customer edits and saves all supported profile fields, including social links and Google Review URL.
- Admin assigns one printed stand by support reference without an order.
- Assigned QR disappears from Available stock before activation.
- Admin activates profile and QR atomically after readiness checks.
- Scan opens the correct public business page.
- Customer cannot edit another customer's profile or admin-controlled fields.
- Pausing prevents normal public behaviour without returning stock to Available.
- Retired QR cannot be reused.

### Public and security
- Unknown, unprinted, assigned-inactive, paused and retired states show controlled responses.
- Basic redirects are temporary and non-cacheable.
- Pro public page reveals only allowlisted fields.
- Unauthorized users cannot assign, activate, pause or retire QR records.
- Operations are audited and safe to retry.

### Release
- Production build succeeds.
- Reviewed SQL migration is executed once against the intended Supabase project.
- PostgreSQL dump is taken before migration.
- Permanent domain and `QR_PUBLIC_BASE_URL` are configured.
- Deployment is performed using Vercel CLI.
- Both complete customer journeys are tested after deployment using physical stands.

## 14. Known source-baseline findings

The following are source-inspection findings from the uploaded ZIP at commit `24bc8e8`, not fresh live-environment verification:

- QR batch and QR identity foundations already exist.
- Public IDs and support references are generated in the database.
- Test SVG artwork includes a support reference, while the production asset workflow requires completion so the printed production artwork includes it.
- Production generation currently creates QR image assets and a manifest; a complete one-click print pack is required.
- Existing printing operations are primarily batch-oriented; individual QR print confirmation is required.
- Basic QR assignment UI and activation logic were recently added, but they are order-dependent.
- Basic activation migration `20261217_005_basic_qr_activation_batch_hold_guard.sql` is present in the source snapshot. The user previously reported that it was executed and its function definition/permissions verified in Supabase.
- Registration request function accepts a nullable related order ID, making the no-order customer request workflow compatible in principle.
- Pro approval foundation exists and creates a draft business profile.
- Pro assignment/activation is not yet a complete direct-to-profile admin journey.
- Customer profile editing does not currently expose all intended Google Review and social-link fields.
- The public QR resolver already distinguishes Basic and Pro behaviour; inactive messaging needs improvement.
- Existing order tables, forms and functions are present. They must not be mistaken for required V1 QR workflow.

## 15. Execution discipline

- Implement against the latest supplied source, not an older ZIP or memory summary.
- Read project `AGENTS.md` and relevant installed Next.js documentation before framework-specific changes.
- Preserve existing working files and database records.
- Provide exact file paths and complete replacement contents or precise minimal patches.
- Work in coherent steps; do not repeatedly ask the owner to re-run checks already supported by current evidence.
- The owner executes local PowerShell, SQL Editor, Git and Vercel CLI commands.
- Never claim local build, database migration, Git push, deployment or physical scan succeeded without the owner's output.
- Update documentation after implementation so it distinguishes designed, implemented, tested and deployed states.
- If a genuine blocker or material design conflict appears, explain it once and ask only the minimum necessary question.

---

**Decision:** This document locks the V1 QR product architecture as of 18 December 2026 (IST). Implementation is pending.\
**Next action:** Execute the five workstreams in order, beginning with the reviewed database migration design and QR stock/printing foundation.\
