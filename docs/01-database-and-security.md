# Database Architecture & Security Specification
## Rupam Barman Business QR & Website Platform

**Specification version:** 1.4  
**Date:** 8 December 2026 (IST)  
**Status:** SQL package v1.4.3 executed in the existing hosted Supabase project; structural checks reported; behavioural verification pending  
**Supersedes:** `docs/01-database-and-security.md` version 1.3  
**Related documents:** `00-master-blueprint.md`, `02-qr-inventory-and-operations.md`, `03-build-roadmap-and-testing.md`, `04-decisions-log.md`, `05-environments-and-deployment.md`

---

## 1. Purpose and implementation boundary

This document defines the PostgreSQL database design, security boundaries, QR identity lifecycle, transactional operations and verification requirements for Version 1.

This document is the logical schema and security specification for the
database. The SQL Editor implementation package v1.4.3 has been executed
in the existing hosted Supabase project. It was delivered as SQL Editor
scripts, not as a version-controlled Supabase CLI migration history.
Reported structural checks passed; end-to-end behavioural and security
verification remains pending. Do not describe the database as fully
validated or production-ready.

### 1.1 Confirmed platform decisions

- Exactly one hosted Supabase project is currently in use; no second hosted project is approved.
- The existing hosted project contains the installed schema and first administrator. Its final role (production versus protected initial environment) has not yet been explicitly confirmed; do not treat it as a safe test sandbox.
- Adoption/configuration of the Supabase CLI local stack is recommended but not yet confirmed.
- Until a safe non-production test target is established, do not run destructive tests or real customer operations against the hosted project.
- Stack: Next.js App Router, TypeScript, Supabase PostgreSQL, Supabase Auth and Supabase Storage.
- Basic QR, Smart QR Pro and custom websites are the V1 offerings.
- Orders store agreed commercial values and fulfilment state only.
- The platform does not store payment information: no amount received, balance, payment status, payment method, payment reference, payment transaction or reconciliation data.
- Manual collection of money happens outside the application.
- Basic QR and custom website customers do not receive a dashboard in V1.
- Pro access is subject to administrator approval.
- Catalogue and QR operations are administrator-managed.
- No subscriptions, payment gateway, customer website builder, complex staff roles or analytics system in V1.
- Printed QR URLs use the permanent platform domain and opaque identifier.
- QR identifiers are never recycled or assigned to another customer.

### 1.2 Design principles

1. Database constraints protect invariants even when application code has a bug.
2. State changes happen through narrow, authorized operations—not unrestricted table updates.
3. Public endpoints expose only explicitly selected public fields.
4. Operational history is retained; records are deactivated/retired rather than casually deleted.
5. A QR's permanent identity is separate from its current product mode and destination.
6. Critical multi-row changes are atomic and auditable.
7. Avoid speculative tables and features. Nine tables are approved for this design; add another only if a demonstrated requirement cannot be safely represented in these tables.
8. Separate what PostgreSQL can enforce from what must be verified operationally. A database cannot guarantee a domain, hosting provider, printer or physical acrylic remains available forever.

---

## 2. Final logical table set

The design contains exactly nine application tables:

| # | Table | Responsibility |
|---:|---|---|
| 1 | `profiles` | Application account, role and account status linked to Supabase Auth |
| 2 | `business_profiles` | One approved Pro business profile per customer account |
| 3 | `qr_batches` | Generation, manifest, print quality and closure record for a QR batch |
| 4 | `qr_codes` | Permanent physical QR identity, inventory state and current service assignment |
| 5 | `registration_requests` | Pro application and administrator decision |
| 6 | `orders` | Agreed order snapshot and fulfilment |
| 7 | `order_items` | Immutable-at-order-time product/service lines |
| 8 | `business_sites` | Custom website delivery and deployment metadata |
| 9 | `admin_audit_logs` | Append-only record of sensitive administrative operations |

No separate product catalogue table is needed in V1. Stable product codes are recorded as order-item snapshots.

No separate QR history table is proposed in V1. QR lifecycle and assignment transitions are recorded in the append-only audit log, with `before_data`, `after_data`, actor, timestamp and operation key. This is acceptable only if all QR state changes go through the audited transactional operations specified below. If later we need customer-visible event history or high-volume event analytics, reassess a dedicated event table.

---

## 3. Shared database conventions

### 3.1 Types and defaults

- Primary keys: `uuid`, generated with `gen_random_uuid()`.
- Timestamps: `timestamptz`, stored in UTC; display in the user's locale.
- Business dates: `date` where a calendar date—not a point in time—is intended.
- Commercial values: `numeric(12,2)` in INR, non-negative where applicable.
- Statuses: `text` with explicit `CHECK` constraints. Avoid PostgreSQL enum types in V1 because evolving enums can complicate migrations.
- User IDs: UUIDs matching `auth.users.id`.
- JSON: use `jsonb` only for small, controlled snapshots—not as a replacement for relational columns.
- All tables have explicit `created_at`; mutable tables also have `updated_at`.
- `updated_at` is maintained by a database trigger, not trusted to the browser.
- All text input is trimmed and validated server-side; important non-empty constraints are also enforced in the database.

### 3.2 Naming and constraints

- Constraint names should be stable and descriptive, e.g. `qr_codes_public_id_key`, `qr_codes_assignment_state_check`.
- Foreign keys use explicit `ON DELETE` behaviour.
- Every foreign key used in joins or RLS predicates must have a suitable index unless an existing index already covers the access pattern.
- Do not add duplicate indexes already created by a primary key or unique constraint.
- Use composite foreign keys when two values must refer to the same parent record.

### 3.3 Deletion and retention

Operational history is not hard-deleted through normal application workflows.

- No cascade deletion of orders, order items, QR records, QR batches, business profiles or audit logs.
- User account closure means suspension/deactivation and controlled handling of personal data—not cascading deletion of operational history.
- A legal privacy/deletion request requires a deliberate review of applicable law, contractual obligations and data minimization. Do not promise indefinite retention of personal data.
- QR identity tombstones must remain permanently reserved for the life of the platform. The minimum tombstone is the QR row containing the public ID and terminal state; never delete it to make an ID available again.
- Backups and restores must preserve unique IDs and terminal states.

---

## 4. Table definitions

## 4.1 `profiles`

One application profile for each Supabase Auth user.

| Column | Type | Null | Rule |
|---|---|---:|---|
| `id` | `uuid` | No | PK; references `auth.users(id)` |
| `display_name` | `text` | Yes | Optional display name |
| `role` | `text` | No | `customer` or `admin`; default `customer` |
| `account_status` | `text` | No | `active`, `suspended`, `closed`; default `active` |
| `created_at` | `timestamptz` | No | Default `now()` |
| `updated_at` | `timestamptz` | No | Database-maintained |

Rules:

- `id` is the same UUID as `auth.users.id`.
- New profiles are created by a trusted Auth-user creation trigger or equivalent trusted server process. The client cannot choose `role` or `account_status`.
- Public signup, if enabled, can create only a `customer` profile.
- No user-editable `user_metadata` or `app_metadata` is trusted as the source of administrator authority.
- `role` and `account_status` cannot be changed by customers.
- An administrator is bootstrapped by a documented, one-time, controlled SQL/operations procedure after verifying the intended Auth user. Never expose an admin-promotion endpoint.
- Protected operations require a valid authenticated user, a corresponding active profile and—where relevant—confirmed email. The server verifies the current profile from the database.
- Suspension blocks protected customer and admin operations according to role policy; it does not delete history.
- Do not store passwords, tokens, OTPs, recovery secrets or service-role keys in this table.
- Do not store redundant Auth email unless a specific operational requirement is later approved. Supabase Auth remains the identity source.

**Important:** profile creation must be resilient to Auth trigger failure. The implementation must define and test the recovery path for an Auth user without a profile. Do not silently grant access if the profile row is missing.

## 4.2 `business_profiles`

One Pro business per customer account in V1.

| Column | Type | Null | Rule |
|---|---|---:|---|
| `id` | `uuid` | No | PK |
| `owner_user_id` | `uuid` | No | FK to `profiles(id)`; unique |
| `business_name` | `text` | No | Non-empty after trimming |
| `description` | `text` | Yes | Public only while approved/active |
| `logo_path` | `text` | Yes | Supabase Storage object path, not arbitrary URL |
| `phone` | `text` | Yes | Public only if approved |
| `whatsapp_number` | `text` | Yes | Public only if approved |
| `address` | `text` | Yes | Public only if approved |
| `maps_url` | `text` | Yes | Validated HTTPS URL |
| `google_review_url` | `text` | Yes | Validated and manually verified |
| `website_url` | `text` | Yes | Validated HTTPS URL |
| `social_links` | `jsonb` | Yes | Strict allowlisted structure |
| `business_status` | `text` | No | `draft`, `active`, `paused`, `retired` |
| `created_at` | `timestamptz` | No | Default `now()` |
| `updated_at` | `timestamptz` | No | Database-maintained |

Rules:

- `UNIQUE(owner_user_id)` enforces one Pro business per account.
- The Pro approval operation creates the profile only after administrator approval.
- Customer updates are restricted to approved content fields: business name, description, logo path, phone, WhatsApp, address, Maps URL, website URL and social links.
- Customers cannot change `id`, `owner_user_id`, `business_status`, approval decisions or QR assignments. In V1, `owner_user_id` is immutable even to ordinary admin update paths; any future ownership-transfer feature requires a separately approved design, verification procedure and audit workflow.
- Public reads use a narrow server-side projection. Never return the complete row by default.
- `business_status = active` is necessary but not sufficient for a public Pro QR page: the linked QR must also be active and assigned to this profile.
- Retiring a business does not delete its QR identity or audit history.
- Do not store private identity documents in V1 unless a justified verification workflow is designed.

## 4.3 `qr_batches`

A batch is a controlled production unit for generated QR identities and their print assets.

| Column | Type | Null | Rule |
|---|---|---:|---|
| `id` | `uuid` | No | PK |
| `batch_code` | `text` | No | Unique, immutable, human-readable code |
| `status` | `text` | No | `generated`, `quality_checked`, `print_approved`, `printed`, `closed`, `quarantined` |
| `planned_count` | `integer` | No | Greater than zero |
| `generator_version` | `text` | No | Version of the QR generation pipeline |
| `manifest_path` | `text` | Yes | Private Storage object path |
| `manifest_sha256` | `text` | Yes | SHA-256 of canonical manifest bytes |
| `created_by` | `uuid` | No | FK to `profiles(id)` |
| `created_at` | `timestamptz` | No | Default `now()` |
| `quality_checked_by` | `uuid` | Yes | FK to `profiles(id)` |
| `quality_checked_at` | `timestamptz` | Yes | QC completion |
| `print_approved_by` | `uuid` | Yes | FK to `profiles(id)` |
| `print_approved_at` | `timestamptz` | Yes | Print approval |
| `printed_at` | `timestamptz` | Yes | Physical print completion |
| `closed_at` | `timestamptz` | Yes | Batch closure |
| `internal_notes` | `text` | Yes | Admin-only operational note |
| `updated_at` | `timestamptz` | No | Database-maintained |

Rules:

- A batch is created by an authorized admin operation.
- `batch_code`, `planned_count`, `generator_version`, `created_by` and `created_at` are immutable after generation.
- QR IDs in a batch are created once. `qr_codes.batch_id` is immutable. Do not regenerate a batch by overwriting existing rows or assets.
- Actual QR count is derived by counting `qr_codes` for the batch; do not store a mutable `generated_count` that can drift. A database operation must reject inserts that would exceed `planned_count` and must reject print approval unless actual count equals `planned_count`.
- Before quality check, actual count must equal `planned_count`; every asset must exist, decode and match the manifest.
- `manifest_sha256` is calculated over a documented canonical manifest representation. Hash the exact stored bytes; do not hash an ambiguously reserialized CSV.
- The manifest and generated assets live in a private/admin-only Storage bucket, not a public bucket.
- A batch cannot be marked `print_approved` until the QC operation has passed and the manifest hash has been stored.
- `printed` requires a print approval timestamp.
- `closed` is terminal for normal operations. A closed batch is not reopened; corrections use a new batch or explicit quarantine/correction procedure.
- `quarantined` blocks further assignment of unassigned stock in the batch. Already assigned QR records must be individually reviewed; quarantine must not silently change a live QR's identity or destination.
- Batch status changes are authorized, transactional and audited.

Suggested status transitions:

`generated → quality_checked → print_approved → printed → closed`

Any non-terminal production state may be moved to `quarantined` by an administrator. No transition out of `closed`. Quarantine recovery requires an explicit audited admin operation and a documented reason; if a batch integrity issue cannot be resolved, void affected unassigned QR records and generate replacements in a new batch.

## 4.4 `qr_codes`

One row per permanent physical QR identity. This is the most sensitive operational table.

| Column | Type | Null | Rule |
|---|---|---:|---|
| `id` | `uuid` | No | PK |
| `public_id` | `text` | No | Unique immutable 26-character Crockford Base32 ID |
| `batch_id` | `uuid` | No | FK to `qr_batches(id)` |
| `inventory_status` | `text` | No | `generated`, `print_ready`, `printed`, `voided` |
| `assignment_status` | `text` | No | `unassigned`, `assigned`, `active`, `paused`, `retired` |
| `product_mode` | `text` | Yes | `basic`, `pro`; null while unassigned |
| `business_profile_id` | `uuid` | Yes | FK to `business_profiles(id)`; current Pro profile only |
| `origin_order_id` | `uuid` | Yes | Original sale order; immutable after assignment |
| `origin_order_item_id` | `uuid` | Yes | Original sale item; composite FK with `origin_order_id` |
| `current_order_id` | `uuid` | Yes | Current service/upgrade order |
| `current_order_item_id` | `uuid` | Yes | Current service/upgrade item; composite FK with `current_order_id` |
| `google_review_url` | `text` | Yes | Active Basic destination only |
| `asset_path` | `text` | Yes | Private QR image object path; unique once assigned |
| `asset_sha256` | `text` | Yes | SHA-256 of final generated asset |
| `assigned_at` | `timestamptz` | Yes | First customer assignment time |
| `activated_at` | `timestamptz` | Yes | Latest activation time |
| `paused_at` | `timestamptz` | Yes | Latest pause time |
| `retired_at` | `timestamptz` | Yes | Terminal retirement time |
| `voided_at` | `timestamptz` | Yes | Terminal void time for unassigned stock |
| `created_at` | `timestamptz` | No | Default `now()` |
| `updated_at` | `timestamptz` | No | Database-maintained |

### 4.4.1 Permanent public ID format

Recommended ID generation:

1. Generate exactly 16 bytes using a cryptographically secure random number generator in trusted server-side code.
2. Encode the 128 bits using Crockford Base32 as 26 uppercase characters.
3. Use the Crockford alphabet excluding ambiguous letters `I`, `L`, `O`, and `U`.
4. Since 26 Base32 characters represent 130 bit positions, the first character must be limited to `0`–`7` so the two unused high bits are zero.
5. Enforce a database format `CHECK` and a `UNIQUE` constraint.
6. On the extremely unlikely uniqueness conflict, generate a new random ID and retry a bounded number of times. Never overwrite an existing row.

The URL is:

`https://rupambarman.com/q/[public_id]`

The public ID contains no customer name, phone number, business name, order number or sequential stock number.

### 4.4.2 Non-reuse and immutability

The database must enforce:

- `public_id` cannot be updated after insert.
- A QR row cannot be deleted through normal database roles or application operations.
- A retired or voided public ID remains stored permanently.
- A public ID is never transferred to another customer.
- A customer-assigned QR is permanently bound to its original sale/customer relationship. For account-linked Pro orders, the order's `customer_user_id` must match the approved business owner. For Basic customers without accounts, the immutable original order/customer snapshot is the historical customer reference. Do not transfer a QR to a different customer or business.
- A Basic-to-Pro upgrade may change product mode and current service order but never changes `public_id`, `origin_order_id`, `origin_order_item_id` or the original customer relationship.
- A damaged/lost/replaced physical stand receives a new QR ID. The old ID is paused/retired/voided as appropriate and is never recycled.
- Database triggers reject identifier mutation and row deletion, including accidental service-layer attempts. A database owner/superuser can technically disable triggers or alter data; privileged database access must therefore be tightly restricted, audited and protected by backups.

### 4.4.3 Original sale versus current service order

Do not overwrite the original order association during an upgrade.

- `origin_order_id` + `origin_order_item_id` permanently identify the original sale line.
- `current_order_id` + `current_order_item_id` identify the latest paid-outside-platform commercial service/upgrade order record. The application stores no payment status.
- For a first assignment, origin and current order references are the same. Allocation quantity is counted using `current_order_item_id` only, not both origin and current references.
- For Basic-to-Pro upgrade, origin references remain unchanged; current references point to the upgrade order item. This makes the upgrade consume the purchased quantity of its own upgrade line without double-counting the original Basic line.
- For a later website/update service that is not part of the QR product, do not change the QR current order references unless that order item actually represents a QR service change.

### 4.4.4 State dimensions

Physical inventory and customer assignment are separate.

Inventory status:
- `generated`
- `print_ready`
- `printed`
- `voided`

Assignment status:
- `unassigned`
- `assigned`
- `active`
- `paused`
- `retired`

Product mode:
- `basic`
- `pro`
- `NULL` while unassigned

Valid combinations:

| Inventory | Assignment | Product mode | Required condition |
|---|---|---|---|
| generated | unassigned | NULL | No customer/order/business/destination/timestamps |
| print_ready | unassigned | NULL | Asset and QC requirements passed |
| printed | unassigned | NULL | Physical stock, not yet sold/assigned |
| printed | assigned | basic or pro | Origin/current order refs and `assigned_at` exist |
| printed | active | basic | Valid verified Google destination; no Pro business profile |
| printed | active | pro | Active business profile; no Basic destination |
| printed | paused | basic or pro | Preserve assignment; resolver does not perform normal action |
| printed | retired | basic or pro | Terminal customer-assigned identity; no resolver action |
| voided | unassigned | NULL | Terminal unusable stock; `voided_at` exists |

A QR may be retired after assignment; its product mode and origin references remain as historical facts. A voided QR must never have been assigned to a customer. Do not use `voided` as a synonym for customer retirement.

### 4.4.5 Cross-table validation

The database row-local `CHECK` constraints enforce nullability and valid combinations. Narrow transactional operations enforce:

- QR's `batch_id` points to a batch that allows generation/assignment.
- QR origin/current order item belongs to the corresponding order using composite FKs.
- Basic assignment uses an order item with product code `BASIC_QR`.
- Pro initial assignment uses `SMART_QR_PRO`.
- Basic-to-Pro upgrade uses an approved upgrade product code such as `BASIC_TO_PRO_UPGRADE`.
- QR quantity allocation never exceeds the order item's purchased quantity.
- A QR is assigned only once to a customer.
- Upgrade business ownership is verified to be the same intended customer/business relationship.
- A Pro QR references an active business profile owned by the approved Pro account.
- A Basic QR has no `business_profile_id`; an active Basic QR has a valid destination.
- A Pro QR has a `business_profile_id`; its Basic destination is null.
- State changes follow the permitted transition graph and write an audit row in the same transaction.

Do not use a `CHECK` constraint to query another table; PostgreSQL does not guarantee cross-row/table consistency through `CHECK` constraints. Use foreign keys, unique constraints and transactional operations.

## 4.5 `registration_requests`

| Column | Type | Null | Rule |
|---|---|---:|---|
| `id` | `uuid` | No | PK |
| `requester_user_id` | `uuid` | No | FK to `profiles(id)` |
| `business_name` | `text` | No | Applicant snapshot |
| `requester_name` | `text` | No | Required |
| `contact_phone` | `text` | No | Required |
| `contact_email` | `text` | Yes | Optional snapshot |
| `related_order_id` | `uuid` | Yes | FK to `orders(id)` |
| `request_status` | `text` | No | `pending`, `approved`, `rejected`, `withdrawn` |
| `reviewed_by` | `uuid` | Yes | FK to `profiles(id)` |
| `reviewed_at` | `timestamptz` | Yes | Decision time |
| `internal_notes` | `text` | Yes | Admin-only |
| `created_at` | `timestamptz` | No | Default `now()` |
| `updated_at` | `timestamptz` | No | Database-maintained |

Rules:

- Request begins as `pending`.
- One pending request per requester, enforced by a partial unique index.
- Requester must be authenticated and have a confirmed email before submission.
- Customer may create a request and read only their own request.
- Customer may withdraw their own pending request through a narrow operation; cannot change reviewer, status to approved/rejected or internal notes.
- Admin review verifies the business representative and the relevant order/product conditions manually. If `related_order_id` is supplied, the trusted operation must verify that the order is legitimately associated with the requester (for an account-linked order, `customer_user_id` must match; for an offline Basic sale, an admin manually verifies the order/customer snapshot).
- Approval operation locks the request, checks requester account status, confirms there is no existing business profile, creates the business profile, updates the request and writes the audit event atomically.
- Rejection does not delete the request.
- Re-application after rejection is allowed only through a new request, subject to one pending request at a time.
- A registration request is not proof of business ownership; manual verification remains an operational responsibility.

## 4.6 `orders`

| Column | Type | Null | Rule |
|---|---|---:|---|
| `id` | `uuid` | No | PK |
| `order_number` | `text` | No | Unique human-readable reference |
| `customer_name` | `text` | No | Order-time snapshot |
| `business_name` | `text` | Yes | Order-time snapshot |
| `phone` | `text` | No | Order-time contact snapshot |
| `email` | `text` | Yes | Optional snapshot |
| `address` | `text` | Yes | Optional delivery snapshot |
| `customer_user_id` | `uuid` | Yes | FK to `profiles(id)` when linked to an account |
| `order_date` | `timestamptz` | No | Default `now()` |
| `expected_delivery_date` | `date` | Yes | Optional |
| `subtotal` | `numeric(12,2)` | No | Non-negative agreed item value |
| `adjustment_amount` | `numeric(12,2)` | No | Default zero; signed adjustment |
| `total_amount` | `numeric(12,2)` | No | Non-negative agreed commercial value |
| `fulfilment_status` | `text` | No | `not_started`, `in_progress`, `partially_fulfilled`, `fulfilled`, `cancelled` |
| `internal_notes` | `text` | Yes | Admin-only operational notes |
| `created_by` | `uuid` | No | FK to `profiles(id)` |
| `created_at` | `timestamptz` | No | Default `now()` |
| `updated_at` | `timestamptz` | No | Database-maintained |

Rules:

- Orders are created and managed by admins through trusted server operations.
- `customer_user_id` is optional because Basic QR/custom website customers may not have accounts. When present, it links a Pro customer account; it is not a payment field.
- Contact fields are order-time snapshots. Later profile edits must not silently rewrite historical order contact information. After an order item is referenced by an assigned QR or delivered site, its customer identity snapshots and customer_user_id cannot be changed through normal operations.
- `subtotal` equals the sum of order item line totals. `total_amount = subtotal + adjustment_amount`; total must not be negative.
- Aggregate totals cannot be enforced by a row-local `CHECK`. A trusted order create/update/finalize operation locks the order, validates all line items, computes totals and commits atomically.
- Once any order item is used for QR assignment or website delivery, that item’s product code, quantity and unit price must not be changed in place. Corrections use a controlled adjustment/new order workflow and preserve history.
- Fulfilment state is not payment state.
- Do not add payment fields in future migrations unless the user explicitly changes the approved business model.

Explicitly excluded: amount received, balance, payment status, payment method, payment reference, payment transaction, gateway, receipt or reconciliation.

## 4.7 `order_items`

| Column | Type | Null | Rule |
|---|---|---:|---|
| `id` | `uuid` | No | PK |
| `order_id` | `uuid` | No | FK to `orders(id)` |
| `product_code` | `text` | No | Stable code snapshot |
| `product_name` | `text` | No | Name snapshot |
| `quantity` | `integer` | No | Greater than zero |
| `unit_price` | `numeric(12,2)` | No | Non-negative agreed price |
| `line_total` | `numeric(12,2)` | No | Generated stored value: quantity × unit price |
| `created_at` | `timestamptz` | No | Default `now()` |

V1 product codes:

- `BASIC_QR`
- `SMART_QR_PRO`
- `BASIC_TO_PRO_UPGRADE`
- `CUSTOM_WEBSITE`
- `WEBSITE_UPDATE`

Rules:

- Product name and unit price are historical snapshots.
- `line_total` should be a stored generated column based on `quantity * unit_price`, using a compatible exact numeric expression.
- Add `UNIQUE(id, order_id)` to support composite FKs.
- Quantity allocation is enforced transactionally. For QR products, count assigned QR rows against item quantity while locking the order item. A concurrent pair of assignments must not both consume the final unit.
- For `CUSTOM_WEBSITE`, website creation operation verifies the order item product code and enforces the agreed scope.
- For `BASIC_TO_PRO_UPGRADE`, the upgrade operation verifies the QR is currently Basic and eligible.
- Do not update an order item already referenced by a QR/site. Use new order items for later services or corrections.

## 4.8 `business_sites`

Tracks custom website delivery, not website source code.

| Column | Type | Null | Rule |
|---|---|---:|---|
| `id` | `uuid` | No | PK |
| `business_profile_id` | `uuid` | Yes | FK to `business_profiles(id)` when applicable |
| `order_id` | `uuid` | No | FK to `orders(id)` |
| `order_item_id` | `uuid` | No | Composite FK to matching order item |
| `slug` | `text` | No | Unique normalized path segment |
| `site_status` | `text` | No | `planned`, `in_progress`, `testing`, `live`, `paused`, `retired` |
| `deployment_reference` | `text` | Yes | Internal deployment reference only |
| `deployed_at` | `timestamptz` | Yes | Deployment time |
| `last_updated_at` | `timestamptz` | Yes | Last content/deployment update |
| `created_at` | `timestamptz` | No | Default `now()` |
| `updated_at` | `timestamptz` | No | Database-maintained |

Rules:

- Composite FK ensures order item belongs to the same order.
- Trusted operation verifies item product code is `CUSTOM_WEBSITE`.
- Unique normalized slug; reserve system routes and prevent path traversal, case collisions and reserved names.
- Website HTML/assets are deployed separately; this table stores metadata only.
- Customer-controlled scripts must not run on the platform origin with platform authentication/session privileges. Use a separate origin or strictly controlled content and enforced CSP before any customer script is allowed.
- No customer login/dashboard for custom website orders in V1.
- Site status transitions are admin-controlled and audited when high impact.

## 4.9 `admin_audit_logs`

| Column | Type | Null | Rule |
|---|---|---:|---|
| `id` | `uuid` | No | PK |
| `operation_key` | `uuid` | No | Unique, mandatory idempotency key for each state-changing operation |
| `actor_user_id` | `uuid` | Yes | FK to `profiles(id)`; null only for documented system action |
| `action` | `text` | No | Controlled action name |
| `entity_type` | `text` | No | Controlled entity category |
| `entity_id` | `uuid` | No | Affected record identifier |
| `before_data` | `jsonb` | Yes | Minimal necessary before snapshot |
| `after_data` | `jsonb` | Yes | Minimal necessary after snapshot |
| `reason` | `text` | Yes | Required for exceptional/terminal actions |
| `created_at` | `timestamptz` | No | Default `now()` |

Rules:

- Append-only: application roles cannot update or delete audit records.
- A database trigger rejects `UPDATE` and `DELETE` to defend against accidental privileged application code.
- Admin reads are controlled; audit writes happen only through trusted operations.
- `operation_key` is mandatory for every audited state-changing operation and unique. A repeated request with the same key must not apply the operation twice; return the prior result or a safe conflict. A request key is created by the trusted server, not accepted as authority from an untrusted client.
- Every state-changing operation listed in Section 11 writes its audit record inside the same database transaction as the state change. Audit only important actions: batch generation/approval/quarantine/closure; QR assignment/activation/destination change/pause/resume/upgrade/retirement/void; Pro approval/rejection; business ownership changes; order-item corrections that affect fulfilment.
- Do not store passwords, access tokens, secrets, payment information or unnecessary personal data in JSON snapshots.
- The `entity_type` + `entity_id` pair is polymorphic and cannot have one ordinary FK to every table. Trusted functions validate the entity/action pairing before insertion.
- Actor deletion should not erase audit history; retain profile reference with restrictive deletion or a carefully documented anonymization procedure.

---

## 5. Relationship map

```text
auth.users
    |
    | 1:1
    v
profiles
    | 1:0..1
    v
business_profiles

profiles 1:N registration_requests
profiles 1:N orders (created_by)
profiles 1:N qr_batches (created_by / reviewers)
profiles 1:N admin_audit_logs (actor)

qr_batches 1:N qr_codes

orders 1:N order_items
orders 1:N qr_codes (origin/current order references)
orders 1:N business_sites

order_items 1:N qr_codes (origin/current references)
order_items 1:N business_sites

business_profiles 1:N qr_codes
business_profiles 1:N business_sites
```

Important composite references:

- `qr_codes(origin_order_item_id, origin_order_id)` → `order_items(id, order_id)`.
- `qr_codes(current_order_item_id, current_order_id)` → `order_items(id, order_id)`.
- `business_sites(order_item_id, order_id)` → `order_items(id, order_id)`.

Use `ON DELETE RESTRICT` for all operational history. `profiles.id` references `auth.users.id`; account closure must be a controlled operation rather than a casual Auth deletion.

---

## 6. QR lifecycle and state transition contract

### 6.1 Batch lifecycle

`generated → quality_checked → print_approved → printed → closed`

Quarantine is an exception state. Closed is terminal. Quarantine blocks unassigned stock pending investigation.

### 6.2 QR inventory lifecycle

`generated → print_ready → printed → assigned → active`

Assignment status is a separate dimension:

`unassigned → assigned → active ↔ paused → retired`

Additional terminal path:

- `generated/print_ready/printed + unassigned → voided` for defective/lost stock before customer assignment.
- `assigned/active/paused → retired` for customer-assigned identity.
- No transition from `retired` to active.
- No transition from `voided` to any usable state.
- No customer-to-customer transfer.
- No QR row deletion.
- No `public_id` update.

A QR can be assigned but not activated while content/configuration is prepared. It must show a safe inactive page during this period.

### 6.3 Basic-to-Pro upgrade

- Original public ID and printed URL stay unchanged.
- Original order and order item references remain unchanged.
- A new upgrade order/item is created with `BASIC_TO_PRO_UPGRADE`.
- Current order references point to the upgrade order/item.
- Product mode changes from `basic` to `pro`.
- Business profile is linked only after approval and ownership verification.
- Basic destination is cleared from the active resolver configuration.
- Audit log captures before/after state and operation key.
- All steps occur in one transaction.
- A failure at any step leaves the Basic QR unchanged.

### 6.4 Replacement

If an acrylic stand is damaged, lost, printed incorrectly or must be replaced:

- Never reuse the original public ID for another physical stand or customer.
- If it was never assigned, void it and create a replacement in a new batch.
- If assigned, retire or pause it according to the customer/service decision; create a new QR identity and link replacement context in audit data and the new order/assignment workflow.
- Verify the new physical asset before activation.
- Keep the original record for history.

---

## 7. Indexes and constraints

### 7.1 Required uniqueness

- `profiles(id)` primary key.
- `business_profiles(owner_user_id)` unique.
- `qr_batches(batch_code)` unique.
- `qr_codes(public_id)` unique.
- `qr_codes(asset_path)` unique where non-null.
- `qr_codes(batch_id, public_id)` is not a substitute for global `public_id` uniqueness; public IDs are globally unique across all batches.
- `orders(order_number)` unique.
- `order_items(id, order_id)` unique composite.
- `business_sites(slug)` unique.
- `admin_audit_logs(operation_key)` unique where non-null.
- Partial unique index: one pending `registration_requests` row per requester.

### 7.2 Required indexes

- `qr_codes(batch_id)`.
- `qr_codes(assignment_status, inventory_status)`.
- `qr_codes(business_profile_id)` where used.
- `qr_codes(origin_order_id, origin_order_item_id)`.
- `qr_codes(current_order_id, current_order_item_id)`.
- `registration_requests(request_status, created_at)`.
- `registration_requests(requester_user_id)`.
- `orders(order_date)`.
- `orders(fulfilment_status)`.
- `orders(customer_user_id)` where non-null.
- `order_items(order_id)`.
- `business_sites(order_id)`.
- `business_sites(business_profile_id)` where non-null.
- `admin_audit_logs(actor_user_id, created_at)`.
- `admin_audit_logs(entity_type, entity_id, created_at)`.
- `qr_batches(status, created_at)`.

Review query plans before adding additional indexes. Indexes improve lookup but add write/storage cost.

### 7.3 Constraints and triggers

Implement:

- Valid status `CHECK` constraints for every status column.
- Non-empty trimmed business names, order numbers, batch codes and product names.
- Positive batch `planned_count`.
- Non-negative quantities/prices and generated line totals.
- QR public ID exact format and immutable trigger.
- QR row delete prevention trigger.
- Audit log update/delete prevention trigger.
- `updated_at` triggers.
- QR state combination checks.
- Timestamp/state consistency checks where row-local.
- Composite foreign keys for order-item consistency.
- No cross-table `CHECK` constraints; use transactional functions.
- Unique and FK constraints for non-reuse and referential integrity.

---

## 8. Authentication and administrator security

### 8.1 Authentication

- Use Supabase Auth; do not implement custom password storage.
- Email/password initially.
- Enable email confirmation and password recovery before production.
- Verify user identity server-side using the Supabase Auth server API; do not trust a client-supplied user ID.
- Check `profiles.account_status` and `profiles.role` from trusted database state for every protected operation.
- A missing profile row means deny access and trigger an explicit repair workflow.
- A suspended/closed account cannot access protected operations.
- Pending/rejected Pro registration does not automatically mean the Auth account is suspended; Auth account status and Pro application status are separate.

### 8.2 Administrator bootstrap

- No public admin registration.
- No admin promotion based on client metadata.
- Create the first admin using a one-time manual, documented SQL operation after the Auth user is created and verified.
- Verify the resulting role using a fresh server-side session.
- Remove/disable any temporary bootstrap path.
- Keep admin accounts protected with strong unique passwords and MFA where supported.
- Admin role changes are audited.

### 8.3 Service-role use

- Service-role/secret credentials are server-only and never sent to the browser.
- Prefer user-scoped Supabase clients for normal customer requests so RLS remains effective.
- If a service-role client is used, the server operation must explicitly verify the authenticated actor, role, account status, resource ownership and allowed action before making changes.
- Never assume RLS protects a service-role request; service role bypasses RLS.
- Do not log secrets or include them in error messages.

---

## 9. RLS and permission design

Enable RLS on all tables exposed through Supabase's Data API.

| Table | `anon` | Customer | Admin |
|---|---|---|---|
| `profiles` | No access | Own row, permitted fields only | Controlled admin read/update |
| `business_profiles` | No direct table access | Own permitted content fields | Controlled management |
| `qr_batches` | No access | No access | Controlled admin operations |
| `qr_codes` | No direct table access | No direct access | Controlled admin operations |
| `registration_requests` | No access | Insert/read own; withdraw own pending request through operation | Review/manage |
| `orders` | No access | No direct access in V1 | Manage through trusted operations |
| `order_items` | No access | No direct access in V1 | Manage through trusted operations |
| `business_sites` | No direct table access | No dashboard access in V1 | Manage |
| `admin_audit_logs` | No access | No access | Read; writes through trusted operations |

Additional rules:

- RLS protects rows, not columns. Use column-level SQL privileges and/or narrow server functions for profile/business edits.
- Customer cannot modify `role`, `account_status`, owner ID, business status, review decisions, order records, QR assignment, QR state, batch state or audit records.
- Public business/QR pages are served by a narrow server-side query/function returning explicitly selected fields.
- No broad anonymous `SELECT` policy on QR, batch, order, profile or audit tables.
- Do not make a `SECURITY DEFINER` function in an exposed schema with broad execution grants.
- Place internal privileged functions in a non-exposed schema such as `private` where possible. Prefer `SECURITY INVOKER`. Where a `SECURITY DEFINER` function is genuinely required, set `search_path = ''`, schema-qualify every object, revoke default execute from `PUBLIC`/`anon`/`authenticated`, and grant only to the intended role. Public QR resolution should expose a deliberately narrow RPC/route contract; never return a table row or composite record.
- Avoid RLS policy recursion. Use carefully scoped helper functions only when required and test their ownership and grants.

---

## 10. Public QR resolver contract

The public endpoint receives only the opaque `public_id`.

It must not expose direct table access. It performs a narrow lookup and returns one of these outcomes:

| Condition | Public behaviour |
|---|---|
| Unknown ID | Controlled 404/not-found page |
| Generated / print-ready / unassigned | Safe not-activated page |
| Assigned but not active | Safe not-activated page |
| Active Basic | Temporary redirect to the verified stored Google review URL |
| Active Pro | Render the approved public business page |
| Paused | Controlled paused page |
| Retired / voided | Controlled inactive page |

Resolver rules:

- No public query-string destination override.
- No arbitrary URL fetch or server-side URL preview.
- Use stored, administrator-verified destination only.
- Basic redirects use temporary 302 or 307, never 301.
- Apply `Cache-Control: no-store, no-cache, must-revalidate, max-age=0` and appropriate CDN/platform cache controls; verify the deployed response headers.
- Avoid leaking whether a QR ID belongs to a particular customer in inactive/error pages.
- Rate-limit the public endpoint at the application/edge layer and monitor abuse without building a click analytics system.
- Do not log full personal data or destination query tokens unnecessarily.
- Pro page query returns only approved public fields; never return owner ID, private email, internal notes, order IDs, QR inventory state or audit data.

### 10.1 Google destination validation

- Accept only explicit HTTPS Google review URL patterns documented by the implementation.
- Parse URLs with a maintained URL parser; compare exact canonical hostname and allowed path/query patterns. Do not use raw string prefix/suffix matching.
- Reject userinfo, non-HTTPS schemes, unexpected ports, malformed URLs and unapproved hosts.
- Manually open and verify the exact destination as the business's intended review page.
- URL syntax validation does not prove business ownership.
- Do not server-fetch arbitrary submitted URLs to follow redirects or validate them; this creates SSRF and redirect risks.
- Maintain a short documented allowlist of Google domains/URL formats actually needed. Expand only after a real supported link format is identified.

---

## 11. Transactional operations

All operations below must be atomic: if any validation, write or audit insert fails, the whole operation rolls back.

### 11.1 Generate QR batch

1. Verify active admin.
2. Validate requested count and generator version.
3. Create batch in `generated` state.
4. Generate cryptographically random IDs in trusted server code.
5. Insert all QR rows with `generated`/`unassigned` state and the batch FK.
6. Generate QR assets and canonical manifest in private storage.
7. Calculate SHA-256 for manifest and each final asset.
8. Verify asset count, decoded URLs, IDs, filenames and manifest mapping.
9. Store manifest path/hash and asset path/hash metadata.
10. Commit batch metadata and audit event.

Storage and PostgreSQL do not share one ACID transaction. Use a staged workflow: create a batch in `generated`, upload assets, verify, then mark quality checked. If upload or validation fails, mark/quarantine the batch and clean up orphaned temporary objects through a controlled process. Never mark print-ready based on an incomplete upload.

### 11.2 Quality-check and approve batch

1. Verify admin and batch state.
2. Recount database QR rows and compare to `planned_count`.
3. Verify every expected asset exists and decodes to the exact permanent URL.
4. Verify manifest hash and asset hashes.
5. Record reviewer and timestamp.
6. Advance status to `quality_checked`, then `print_approved` only after explicit approval.
7. Write audit event.

Physical print approval additionally requires real sample scans and physical reconciliation. A database flag alone cannot prove a print is physically correct.

### 11.3 Assign and activate Basic QR

1. Verify admin and operation idempotency key.
2. Lock QR row and relevant order item.
3. Confirm QR is printed, unassigned, not voided and from an eligible batch.
4. Confirm order item product code is `BASIC_QR`.
5. Confirm assigned QR count will not exceed item quantity.
6. Validate and manually verify the Google review destination.
7. Set original and current order references, product mode `basic`, assignment timestamp and state.
8. For activation, set destination and active state only after all checks.
9. Insert audit event in same transaction.
10. Commit.

### 11.4 Assign and activate Pro QR

Same as Basic, except:

- Product code is `SMART_QR_PRO`.
- The intended business profile must exist, be active and be owned by the approved customer.
- Set `business_profile_id`.
- Do not store a Basic Google destination in the QR row for Pro mode.
- Verify public business content before activation.

### 11.5 Pause/resume/retire/void

- Pause/resume only through admin operation; preserve assignment.
- Retire only an assigned identity; terminal.
- Void only an unassigned QR that is physically defective/lost/incorrect before customer assignment.
- Every operation locks the QR row, validates current state, writes state and audit atomically.
- No transition from retired/voided to active.
- No delete or reassign operation.

### 11.6 Basic-to-Pro upgrade

1. Verify admin and idempotency key.
2. Lock QR, original/current order item and business profile.
3. Confirm QR is active Basic and not retired.
4. Confirm a new upgrade order item exists with `BASIC_TO_PRO_UPGRADE`.
5. Confirm the new item has remaining quantity.
6. Verify the Pro business profile is approved, active and belongs to the same intended customer/business relationship.
7. Preserve `public_id`, `origin_order_id` and `origin_order_item_id`.
8. Set `current_order_id` and `current_order_item_id` to the upgrade order/item.
9. Set product mode to `pro`, set business profile, clear Basic destination and keep assignment active only after Pro page readiness.
10. Insert audit before/after state in the same transaction.
11. Commit.

### 11.7 Approve Pro registration

1. Verify admin.
2. Lock pending registration request.
3. Verify requester account is active and email confirmed.
4. Manually verify business representative and relevant commercial conditions.
5. Confirm no existing business profile for requester.
6. Create business profile in draft state.
7. Mark request approved with reviewer and timestamp.
8. Insert audit event.
9. Commit.

### 11.8 Order creation and finalization

1. Verify admin.
2. Create order and order items in one transaction.
3. Validate product codes, quantities and unit prices.
4. Compute subtotal from line totals and total from subtotal plus adjustment.
5. Reject negative final total.
6. Store fulfilment status only.
7. Commit and audit order creation.

Once order items are referenced by QR/site records, do not mutate their commercial identity in place.

### 11.8A QR allocation invariant (mandatory)

For each order item that supplies QR units, the current allocation count is:

`COUNT(qr_codes WHERE current_order_item_id = target_order_item.id AND assignment_status IN ('assigned', 'active', 'paused', 'retired'))`

The allocation operation locks the `order_items` row first, checks the count against `quantity`, and then assigns the QR within the same transaction. Retired customer-assigned QR units remain allocated historically and do not free the original purchased unit for another QR. A replacement is a new order line or explicitly authorized replacement fulfilment workflow; it does not recycle the original public ID.

For Basic-to-Pro upgrade, the QR's `current_order_item_id` changes to the upgrade line. The original line remains in `origin_order_item_id`, so the Basic line is no longer counted as the current QR service allocation, while the upgrade line is counted exactly once.

The application must not use `COUNT(origin_order_item_id) + COUNT(current_order_item_id)` because the two references are identical before upgrade and would double-count the same QR.

### 11.9 Idempotency and concurrency

- State-changing admin operations accept a UUID idempotency key.
- Persist the key in the corresponding audit row with a unique constraint.
- Retried requests with the same key must not duplicate assignment, approval, upgrade or state transition.
- Use `SELECT ... FOR UPDATE` on the QR row and relevant order item during allocation.
- To prevent over-allocation, count already assigned QR units while holding the order item lock, then insert/update within the same transaction.
- Use database constraints as the final backstop; do not rely only on a UI button being disabled.
- Keep transactions short; do not perform slow image generation, external HTTP requests or physical verification while holding database locks. Stage those steps and only commit a state transition after the external work succeeds.

---

## 12. Storage design

Use Supabase Storage for file bytes; PostgreSQL stores object paths and hashes.

Recommended buckets:

1. `qr-production-private` — QR assets, manifests and internal batch files; private/admin-only.
2. `business-public` — approved business logos/images; public read only if needed, writes controlled.
3. No private customer identity-document bucket in V1.

Rules:

- Validate extension, MIME type, file signature, size and image dimensions server-side.
- Generate object names from internal IDs; do not trust user-provided filenames as storage paths.
- Avoid overwriting existing production QR assets. Use immutable versioned object names.
- Store SHA-256 hashes for QR assets and canonical manifest.
- Use signed URLs for private admin downloads with short expiry.
- Back up Storage objects and database metadata separately; test restoration and path/hash reconciliation.
- Do not store secrets or private documents in the Next.js `public/` directory.

---

## 13. QR physical quality and reliability requirements

The QR symbol itself must be generated by a maintained, standards-compliant library. Do not write a custom QR encoding algorithm.

- Standard reference: ISO/IEC 18004:2024.
- Preserve a four-module quiet zone on all sides.
- Use dark modules on a light, high-contrast background.
- Avoid gradients, texture, transparent/reflective backgrounds and decorative interference.
- Start with no centre logo for the first production run.
- Choose error correction based on final symbol density, print size, material and scan testing; highest error correction is not automatically the most reliable choice because it can increase symbol density.
- Prefer a short permanent URL to minimize encoded data and QR density.
- Test PNG/SVG output after final scaling and Canva placement.
- Test actual acrylic/printed output with multiple Android and iOS devices, camera apps, lighting, angles and distances.
- Keep a plain QR fallback.
- A batch is not print-approved until digital and physical tests pass.

A database cannot prove print quality. The batch workflow records the evidence and approvals; physical QA remains a human operational control.

---

## 14. Privacy and data minimization

- Store only business/customer contact details required to fulfil the order and operate the service.
- Do not store payment details.
- Do not store Auth passwords or secrets.
- Avoid collecting government identity documents in V1.
- Public business projection must be explicitly allowlisted.
- Internal notes and registration notes are never public.
- Do not expose sequential internal UUIDs unnecessarily.
- Do not use QR public IDs as authorization credentials; they are public routing identifiers only.
- Do not treat an unguessable QR ID as a substitute for RLS or authorization.
- Define a practical retention and correction process before production launch, consistent with applicable law and customer commitments.

---

## 15. Backup, recovery and operational safeguards

- Enable and understand hosted database backup options before production.
- Back up schema/migrations, database records and Storage objects separately.
- Keep migration files in Git; never rely only on dashboard edits.
- Test restore into local Supabase or a controlled recovery environment.
- Verify restored QR public IDs, batch membership, state, manifest hashes and object paths.
- Protect domain registrar, DNS, GitHub, hosting and Supabase accounts with MFA and recovery contacts.
- Monitor domain renewal and production resolver availability.
- Document an incident process for wrong destination, compromised admin account, lost domain, accidental QR state change, corrupted batch manifest and failed deployment.
- Never claim printed QR links are guaranteed for life; service depends on domain, DNS, hosting, database and maintenance continuity.

---

## 16. Required database tests before application integration

### Schema and constraints

- Exactly nine expected application tables exist.
- All columns, types, nullability, defaults and constraints match this specification.
- Every FK has correct delete behaviour.
- Composite FKs reject an order item paired with the wrong order.
- `order_items.line_total` calculates exactly.
- Order total operation rejects mismatched subtotal/total.
- No payment-related columns or tables exist.
- Status checks reject unknown values.

### QR identity and batch

- Duplicate `public_id` insert fails.
- Malformed ID fails.
- Updating `public_id` fails.
- Updating `batch_id` fails.
- Updating a customer/business assignment to another customer fails.
- Deleting a QR row fails for application/service roles.
- Retired ID remains reserved and cannot be reused.
- Retired QR still consumes the historical current order-item allocation; it does not free the purchased unit.
- Voided QR cannot be assigned.
- Assigned QR cannot be assigned to a different customer.
- Batch cannot be print-approved with missing IDs/assets/manifest.
- Manifest hash mismatch blocks approval.
- Actual QR count mismatch blocks approval.
- Concurrent assignment cannot exceed order item quantity.
- Repeated operation with same idempotency key does not duplicate work.
- Basic-to-Pro upgrade preserves public ID and original order references.
- Upgrade failure leaves original Basic state unchanged.

### Auth and authorization

- Anonymous cannot select QR, batch, order, profile, business private fields or audit tables.
- Customer A cannot read/update Customer B's business profile or registration request.
- Customer cannot change role/account status/business owner/status.
- Ordinary admin update operations cannot silently transfer `business_profiles.owner_user_id`; V1 has no ownership-transfer feature.
- Customer cannot assign, activate, pause, retire or alter QR.
- Customer cannot create/update orders or order items.
- Customer cannot read or modify audit logs.
- Suspended account cannot perform protected actions.
- Unconfirmed email cannot submit Pro request.
- Missing profile row denies access.
- Customer cannot promote self to admin via metadata or API.
- Service-role route explicitly checks actor and authorization.

### Resolver and public data

- Unknown ID returns safe not-found.
- Unassigned/assigned-inactive/paused/retired/voided states return correct safe pages.
- Active Basic redirects only to the stored verified destination.
- Query-string destination override is ignored/rejected.
- Active Pro returns only approved public fields.
- Resolver response does not reveal internal row, order, customer or audit fields.
- Redirect response is temporary and no-store.
- Destination change takes effect without reprinting after cache verification.

### Operations and recovery

- Every sensitive operation creates an audit row in the same transaction.
- Forced audit insert failure rolls back the business operation.
- Retry with same idempotency key does not duplicate state changes.
- Batch asset upload failure cannot mark the batch print-ready.
- Restore test preserves all QR identities and terminal states.
- Physical scan acceptance test passes before bulk production.

---

## 17. Migration plan

Recommended migration sequence:

1. `001_foundation.sql` — required extensions, `profiles`, timestamp helper, profile lifecycle approach.
2. `002_business_profiles.sql` — business profile schema and constraints.
3. `003_orders.sql` — orders, order items, generated line totals and composite uniqueness.
4. `004_qr_batches.sql` — batch records, status checks and indexes.
5. `005_qr_inventory.sql` — QR table, composite FKs, permanent ID constraints/triggers and state checks.
6. `006_registration_and_sites.sql` — registration requests and business sites.
7. `007_audit_and_operations.sql` — audit table, append-only protections and narrow transactional functions.
8. `008_rls_and_permissions.sql` — RLS, grants, column privileges and public resolver permissions.
9. `009_indexes_and_validation.sql` — remaining justified indexes and verification assertions.

The exact dependency order may be adjusted while writing SQL, but the resulting migrations must be deterministic and safe to run from an empty local database.

### Migration rules

- Test every migration on local Supabase first.
- Apply migrations in version control; do not make untracked dashboard schema changes.
- Seed only synthetic local test data.
- Do not run migrations on hosted production until local tests pass, the diff is reviewed and the user explicitly approves.
- Production migration must be backed up and have a rollback/recovery plan. Not every DDL change can be safely reversed; prefer forward-fix migrations for data-changing operations.
- Use a clean local reset test to prove the full migration chain builds the schema from zero.

---

## 18. Open implementation decisions — resolved by this specification

| Topic | Design decision |
|---|---|
| QR batch table | Add `qr_batches` as ninth table |
| QR identity | 128-bit cryptographically random ID, 26-char Crockford Base32 |
| QR ID uniqueness | Database unique constraint |
| QR ID mutation | Rejected by trigger |
| QR row deletion | Rejected by trigger and permissions |
| QR reassignment | Never allowed after first customer assignment |
| Basic-to-Pro | Same ID; preserve original order refs; set current upgrade order refs |
| Replacement | New QR ID; old identity retained/retired/voided |
| Batch count | Derived from QR rows; do not store mutable count |
| Manifest integrity | Private object + SHA-256 |
| QR event history | Append-only admin audit log for V1 |
| Assignment quantity | Transactional allocation under row lock |
| Public QR resolver | Narrow server-side lookup; no anonymous table access |
| Basic redirect | Temporary 302/307, no-store |
| Google destination | Exact allowlist + manual verification; no arbitrary server fetch |
| Payments | No payment data in V1 |
| Testing | Local Supabase synthetic data |
| Hosted project | One hosted Supabase project; role/use still to be confirmed |

---

## 19. Implementation status

### Reported as executed in the existing hosted Supabase project

- SQL Editor package: `rupam-supabase-sql-editor-v1.4.3-final-static-audit.zip`.
- Preflight: `pgcrypto` available, version 1.3, schema `extensions`.
- Nine application tables: confirmed present.
- RLS: confirmed enabled on all nine tables.
- Payment-related tables and columns: none found in the reported checks.
- Trigger inventory: inspected and reported consistent with the expected application triggers.
- RLS policy inventory: inspected; eight policies reported, with registration requests handled through RPC-only access.
- RPC grants: inspected; 18 admin RPCs and four customer RPCs were granted to `authenticated`, while `resolve_public_qr` was granted to `anon` and `authenticated`.
- First administrator bootstrap: returned the expected admin role and active status.
- Malformed QR resolver input: returned `not_found`, as expected.
- SQL Editor stages 001, 002, 003, 004, 006 and 005: each reported `Success. No rows returned`; script 006 was executed before 005, contrary to the documented package order.

### Not yet behaviourally verified

- Actual customer JWT permissions and denied admin RPC calls.
- Cross-customer isolation using two independent customer accounts.
- End-to-end order creation, QR allocation, activation, upgrade and registration flows.
- Idempotency retries and conflicting payload handling through actual calls.
- Concurrent allocation and batch transitions from independent sessions.
- Storage bucket policies and upload/download isolation.
- QR ID generation, manifest integrity, image decoding, physical printing and scan behaviour.
- HTTP resolver status, caching, rate limiting and deployed route behaviour.
- Application-to-database integration, automated tests and backup restoration.

The reported checks are not a substitute for live behavioural tests.
The SQL Editor scripts are not a version-controlled migration history.
Local Supabase CLI setup is not confirmed. The hosted project must not
be considered production-ready until the pending tests and operational
gates are completed.

---

## 20. External technical references

1. ISO/IEC 18004:2024 — current published QR Code symbology specification: https://www.iso.org/standard/18004. The 2026 Edition 5 committee draft is under development and is not a published replacement standard.
2. DENSO WAVE — QR Code quiet zone: https://www.qrcode.com/en/howto/code.html
3. DENSO WAVE — QR Code versions and error correction: https://www.qrcode.com/en/about/version.html
4. PostgreSQL — Constraints: https://www.postgresql.org/docs/current/ddl-constraints.html
5. Supabase — Row Level Security: https://supabase.com/docs/guides/database/postgres/row-level-security
6. Supabase — Database Functions and SECURITY DEFINER: https://supabase.com/docs/guides/database/functions
7. OWASP — Unvalidated Redirects and Forwards: https://cheatsheetseries.owasp.org/cheatsheets/Unvalidated_Redirects_and_Forwards_Cheat_Sheet.html

The external references support the technical controls; the product, business and operational rules in this specification come from the approved project decisions and the current repository documents.
