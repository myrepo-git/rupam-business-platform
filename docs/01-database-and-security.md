# Database Architecture and Security Specification
## Rupam Barman Business QR & Website Platform

**Document version:** 1.3
**Last updated:** 8 December 2026 (IST)
**Status:** Proposed schema/security design — final technical review required; implementation not started

---

## 1. Authority and scope

This document defines the V1 relational database design, constraints,
relationships, authorization boundaries and transactional operations.

The latest explicit founder decisions take precedence over older text.
In particular, **V1 does not store payment information**. No payment
gateway, payment table, payment status, amount received, balance,
payment method, payment reference or payment reconciliation is included.

The application records orders and agreed commercial values only. Money
collection is handled manually outside this platform.

This is a design specification, not evidence of implemented SQL,
configured RLS or tested behaviour.

## 2. Technology and isolation

- PostgreSQL through the platform’s single hosted Supabase production project; development/testing uses the local Supabase CLI stack.
- Supabase Auth for authentication.
- Supabase Storage for files.
- Next.js App Router and TypeScript for application/server operations.
- Version-controlled SQL migrations.
- Keep the application portable across standard Next.js hosting providers.
- Do not reuse GymDesk24 or MyMenu databases, credentials, storage,
  authentication, repositories or deployment configuration.

Use exactly one hosted Supabase project, reserved for production. Use
the Supabase CLI local stack for development and testing with synthetic
data. No second hosted Supabase project is to be created. Migrations are
tested locally before reviewed application to the hosted production
project. Never use production customer data as routine test fixtures.

## 3. V1 table inventory

V1 contains exactly these eight application tables:

| Table | Responsibility |
|---|---|
| `profiles` | Application role and account status linked to Supabase Auth |
| `business_profiles` | One Pro business profile per approved customer |
| `qr_codes` | Physical QR inventory, current assignment and resolver data |
| `registration_requests` | Pro onboarding and administrator decisions |
| `orders` | Customer order and fulfilment record; no payment data |
| `order_items` | Purchased product/service snapshots and agreed prices |
| `business_sites` | Custom website delivery and deployment tracking |
| `admin_audit_logs` | Minimal append-only record of sensitive admin actions |

Do not add a product catalogue, QR batch table, CRM, payment table,
subscription table, analytics table or notification framework in V1
without a concrete approved requirement.

The QR batch CSV manifest remains an operational file mapping QR public
IDs, asset filenames and batch details. It is not a reason to add a
database batch table at this stage.

## 4. PostgreSQL conventions

- Internal primary keys: `uuid`.
- Timestamps: `timestamptz`, stored in UTC and displayed in local time.
- Money/agreed prices: `numeric(12,2)`; never floating point.
- Controlled states: `text` with explicit `CHECK` constraints.
- JSON: use `jsonb` only for genuinely flexible structured data such as
  approved social links or minimal audit snapshots.
- Use `NOT NULL` for required data and avoid empty-string substitutes.
- Add indexes based on actual lookup and join patterns, not every field.
- Use restrictive foreign-key deletion behaviour for historical records.
- Use database defaults for creation timestamps.
- Update timestamps through a consistent trigger or trusted write layer.

## 5. Table specifications

### 5.1 `profiles`

Application-level profile linked one-to-one to `auth.users`.

| Column | Type | Null | Rule |
|---|---|---:|---|
| `id` | `uuid` | No | PK; FK to `auth.users(id)` |
| `role` | `text` | No | `customer` or `admin`; default `customer` |
| `account_status` | `text` | No | `pending`, `active`, `suspended`; default `pending` |
| `created_at` | `timestamptz` | No | Default `now()` |
| `updated_at` | `timestamptz` | No | Default `now()`; maintained consistently |

Rules:
- Never store passwords, tokens or authentication secrets here.
- Customers cannot change `role` or `account_status`.
- No public signup path can create an administrator.
- Administrator bootstrap is a controlled, documented operation.
- Account status is independent of Pro registration status.
- Suspension blocks protected customer operations but does not delete
  historical records.

### 5.2 `business_profiles`

One Pro business per customer account in V1.

| Column | Type | Null | Rule |
|---|---|---:|---|
| `id` | `uuid` | No | PK |
| `owner_user_id` | `uuid` | No | FK to `profiles(id)`; unique |
| `business_name` | `text` | No | Non-empty after trimming |
| `description` | `text` | Yes | Public only after approval |
| `logo_path` | `text` | Yes | Storage object path, not arbitrary URL |
| `phone` | `text` | Yes | Public only if approved |
| `whatsapp_number` | `text` | Yes | Public only if approved |
| `address` | `text` | Yes | Public only if approved |
| `maps_url` | `text` | Yes | Validated URL |
| `google_review_url` | `text` | Yes | Validated and manually verified |
| `website_url` | `text` | Yes | Validated URL |
| `social_links` | `jsonb` | Yes | Validated allowlisted structure |
| `business_status` | `text` | No | `draft`, `active`, `paused`, `retired` |
| `created_at` | `timestamptz` | No | Default `now()` |
| `updated_at` | `timestamptz` | No | Maintained consistently |

Rules:
- Unique `owner_user_id` enforces one business per Pro account.
- Customers can edit only explicitly permitted content fields for their
  own business.
- Customers cannot change owner, status or approval fields.
- Public reads use a narrow projection; never expose the whole row.
- Do not store private registration documents unless a future verified
  requirement justifies them.

### 5.3 `qr_codes`

Stores every physical QR. `public_id` is the opaque identifier printed
inside the permanent platform URL.

| Column | Type | Null | Rule |
|---|---|---:|---|
| `id` | `uuid` | No | PK |
| `public_id` | `text` | No | Unique, URL-safe, cryptographically random |
| `batch_code` | `text` | No | Manifest batch reference |
| `inventory_status` | `text` | No | `generated`, `print_ready`, `printed`, `voided` |
| `assignment_status` | `text` | No | `unassigned`, `assigned`, `active`, `paused`, `retired` |
| `product_mode` | `text` | Yes | `basic`, `pro`; null while unassigned |
| `business_profile_id` | `uuid` | Yes | FK to `business_profiles(id)` |
| `order_id` | `uuid` | Yes | FK to `orders(id)` |
| `order_item_id` | `uuid` | Yes | Composite FK to matching order item |
| `google_review_url` | `text` | Yes | Basic destination only |
| `assigned_at` | `timestamptz` | Yes | Assignment time |
| `activated_at` | `timestamptz` | Yes | Activation time |
| `paused_at` | `timestamptz` | Yes | Latest pause time |
| `retired_at` | `timestamptz` | Yes | Retirement time |
| `voided_at` | `timestamptz` | Yes | Void time |
| `created_at` | `timestamptz` | No | Default `now()` |
| `updated_at` | `timestamptz` | No | Maintained consistently |

Identifier requirements:
- Generate at least 128 bits of cryptographically secure randomness.
- Encode as URL-safe text without sequential or customer-derived content.
- Enforce a unique constraint.
- Never reuse an ID, including retired or voided IDs.
- The QR contains only the permanent platform URL, never a direct
  Google review destination.
- The platform base URL is environment-configured.

State invariants:
- `unassigned`: product mode, business, order, order item, destination
  and assignment/activation timestamps must be null.
- `assigned` or `active`: require product mode, order and order item.
- Basic: business profile must be null; Google destination required
  before activation.
- Pro: business profile required; Basic destination must be null.
- Active Pro requires an active business profile.
- `paused`: preserve the assignment; resolver must not perform the
  normal active action.
- `retired` and voided inventory cannot be casually reactivated.
- `voided` inventory cannot be assigned or activated.

Enforce row-local invariants with `CHECK` constraints. Enforce transitions
and cross-table conditions through narrow transactional operations.
Do not rely on a `CHECK` constraint to query another table.

The resolver must not expose this table directly to anonymous clients.

### 5.4 `registration_requests`

Tracks Pro applications and administrator decisions.

| Column | Type | Null | Rule |
|---|---|---:|---|
| `id` | `uuid` | No | PK |
| `requester_user_id` | `uuid` | No | FK to `profiles(id)` |
| `business_name` | `text` | No | Applicant snapshot |
| `requester_name` | `text` | No | Required |
| `contact_phone` | `text` | No | Required |
| `contact_email` | `text` | Yes | Optional |
| `related_order_id` | `uuid` | Yes | FK to `orders(id)` |
| `request_status` | `text` | No | `pending`, `approved`, `rejected`, `withdrawn` |
| `reviewed_by` | `uuid` | Yes | FK to `profiles(id)` |
| `reviewed_at` | `timestamptz` | Yes | Decision time |
| `internal_notes` | `text` | Yes | Admin-only |
| `created_at` | `timestamptz` | No | Default `now()` |
| `updated_at` | `timestamptz` | No | Maintained consistently |

Rules:
- New requests begin as `pending`.
- One pending request per requester, enforced by a partial unique index.
- Historical rejected/withdrawn requests may remain.
- Requesters cannot modify decision fields or internal notes.
- Approval is manual and does not depend on any payment record or
  payment-status field.
- Approval operation verifies there is no existing Pro business
  profile, creates the profile, updates the request and writes the
  audit event in one transaction.

### 5.5 `orders`

Operational order and fulfilment record. **This table contains no
payment information.**

| Column | Type | Null | Rule |
|---|---|---:|---|
| `id` | `uuid` | No | PK |
| `order_number` | `text` | No | Unique human-readable reference |
| `customer_name` | `text` | No | Order-time snapshot |
| `business_name` | `text` | Yes | Order-time snapshot |
| `phone` | `text` | No | Order-time contact snapshot |
| `email` | `text` | Yes | Optional snapshot |
| `address` | `text` | Yes | Optional delivery snapshot |
| `order_date` | `timestamptz` | No | Default `now()` |
| `expected_delivery_date` | `date` | Yes | Optional |
| `subtotal` | `numeric(12,2)` | No | Non-negative agreed item value |
| `adjustment_amount` | `numeric(12,2)` | No | Default zero; signed adjustment |
| `total_amount` | `numeric(12,2)` | No | Non-negative agreed commercial value |
| `fulfilment_status` | `text` | No | `not_started`, `in_progress`, `partially_fulfilled`, `fulfilled`, `cancelled` |
| `internal_notes` | `text` | Yes | Operational notes only |
| `created_by` | `uuid` | No | FK to `profiles(id)` |
| `created_at` | `timestamptz` | No | Default `now()` |
| `updated_at` | `timestamptz` | No | Maintained consistently |

Explicitly excluded:
- Amount received.
- Outstanding balance.
- Payment status.
- Payment method.
- Payment reference.
- Payment transactions or reconciliation.

`total_amount` is the agreed order value, not a statement that money
has been collected. Order totals are created/reconciled by a trusted
server operation against order items and adjustments.

### 5.6 `order_items`

Stores product/service snapshots at the time of the order.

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

Add `UNIQUE (id, order_id)` to support composite references from
`qr_codes` and `business_sites`.

Historical product names and prices must not change when future
commercial offerings change.

Use stable codes such as `BASIC_QR`, `SMART_QR_PRO`,
`CUSTOM_WEBSITE` and `WEBSITE_UPDATE`. No separate catalogue table
is needed for V1.

### 5.7 `business_sites`

Tracks custom website delivery. It does not store website source code.

| Column | Type | Null | Rule |
|---|---|---:|---|
| `id` | `uuid` | No | PK |
| `business_profile_id` | `uuid` | Yes | FK to `business_profiles(id)` |
| `order_id` | `uuid` | No | FK to `orders(id)` |
| `order_item_id` | `uuid` | No | Composite FK to matching order item |
| `slug` | `text` | No | Unique, normalized path segment |
| `site_status` | `text` | No | `planned`, `in_progress`, `testing`, `live`, `paused`, `retired` |
| `deployment_reference` | `text` | Yes | Internal deployment reference only |
| `deployed_at` | `timestamptz` | Yes | Deployment time |
| `last_updated_at` | `timestamptz` | Yes | Last content/deployment update |
| `created_at` | `timestamptz` | No | Default `now()` |
| `updated_at` | `timestamptz` | No | Maintained consistently |

The composite order/item FK ensures the item belongs to the same order.
A trusted operation must verify the item is an eligible website service.
Slug normalization and reserved-slug checks belong in the server
operation, backed by a database uniqueness constraint.

Custom websites must not execute arbitrary customer-controlled scripts
with platform-origin authentication privileges. Use a separate origin
or strictly controlled/reviewed content and enforced security policy
before customer-controlled scripts are ever permitted.

### 5.8 `admin_audit_logs`

Minimal append-only audit record for sensitive administrative actions.

| Column | Type | Null | Rule |
|---|---|---:|---|
| `id` | `uuid` | No | PK |
| `actor_user_id` | `uuid` | Yes | FK to `profiles(id)`; null only for documented system action |
| `action` | `text` | No | Controlled action name |
| `entity_type` | `text` | No | Controlled entity category |
| `entity_id` | `uuid` | No | Affected record identifier |
| `before_data` | `jsonb` | Yes | Minimal necessary snapshot |
| `after_data` | `jsonb` | Yes | Minimal necessary snapshot |
| `created_at` | `timestamptz` | No | Default `now()` |

Record:
- QR assignment and activation.
- Google destination creation/change.
- QR pause, resume, retirement and void.
- Pro approval/rejection.
- Important business ownership/assignment changes.

Do not record passwords, tokens, secrets, payment information or
unnecessary personal data. No page-view, click or broad activity
tracking.

The polymorphic entity reference cannot have a normal FK to all entity
tables. Trusted operations must validate entity/action combinations.
No ordinary user may update or delete audit records.

## 6. Relationships and deletion rules

- `profiles.id` references `auth.users.id`.
- `business_profiles.owner_user_id` references `profiles.id` and is unique.
- `registration_requests.requester_user_id` references `profiles.id`.
- `registration_requests.related_order_id` optionally references `orders.id`.
- `orders.created_by` references `profiles.id`.
- `order_items.order_id` references `orders.id`.
- `qr_codes.order_item_id + order_id` references the matching
  `order_items(id, order_id)`.
- `qr_codes.business_profile_id` optionally references `business_profiles.id`.
- `business_sites.order_item_id + order_id` references the matching
  `order_items(id, order_id)`.
- `business_sites.business_profile_id` optionally references
  `business_profiles.id`.
- `admin_audit_logs.actor_user_id` optionally references `profiles.id`.

Use `ON DELETE RESTRICT` for business/order/fulfilment/audit history.
Do not cascade-delete orders, order items, QR codes, business profiles
or audit logs. Auth account deletion requires a deliberate deactivation
and retention procedure; do not let it erase operational history.

## 7. Indexes and constraints

At minimum:
- PK indexes on every table.
- Unique `profiles.id` (inherent PK).
- Unique `business_profiles.owner_user_id`.
- Unique `qr_codes.public_id`.
- Index `qr_codes(batch_code)`.
- Index `qr_codes(assignment_status, inventory_status)`.
- Index `qr_codes(business_profile_id)` where useful.
- Partial unique index on `registration_requests(requester_user_id)`
  where `request_status = 'pending'`.
- Index `registration_requests(request_status, created_at)`.
- Unique `orders.order_number`.
- Index `orders(order_date)`.
- Index `orders(fulfilment_status)`.
- Index `order_items(order_id)`.
- Unique `order_items(id, order_id)` for composite references.
- Unique `business_sites.slug`.
- Index `business_sites(order_id)`.
- Index `admin_audit_logs(actor_user_id, created_at)`.
- Index `admin_audit_logs(entity_type, entity_id, created_at)`.

Add FK-column indexes where query patterns justify them. Avoid
duplicating indexes already created by primary/unique constraints.

## 8. Authorization and RLS matrix

Enable RLS on all application tables exposed through Supabase APIs.

| Table | Anonymous | Customer | Admin |
|---|---|---|---|
| `profiles` | No direct access | Own permitted fields only | Controlled administration |
| `business_profiles` | No direct table access | Own permitted content fields | Controlled management |
| `qr_codes` | No direct access | No direct access | Controlled management |
| `registration_requests` | No access | Submit/read own allowed fields | Review/manage |
| `orders` | No access | No direct access in V1 | Manage |
| `order_items` | No access | No direct access in V1 | Manage |
| `business_sites` | No direct table access | No dashboard access in V1 | Manage |
| `admin_audit_logs` | No access | No access | Read; writes through trusted operations |

Additional rules:
- Customers cannot change role, account status, owner IDs, business
  status, review decisions, QR assignment or internal notes.
- Customers cannot insert or modify orders, order items or audit rows.
- Admin authorization must be checked server-side against trusted
  profile data, not client-provided role values or user-editable metadata.
- Service-role credentials remain server-only. Service role bypasses
  RLS, so every operation using it must perform explicit authorization.
- Public access to business pages and QR resolution uses narrow
  server-side operations returning explicit fields only.
- RLS protects rows; it does not by itself provide column-level privacy.

Do not create a broad anonymous `SELECT` policy on `qr_codes`.

## 9. Public QR resolver contract

The public resolver receives only the opaque `public_id`.

Expected outcomes:
- Unknown ID: controlled not-found response.
- Generated/unassigned: safe not-activated response.
- Assigned but inactive: safe not-activated response.
- Active Basic: retrieve verified destination server-side and return
  temporary HTTP 302/307 with explicit no-store/no-cache headers.
- Active Pro: return/render only approved public business fields.
- Paused/retired/voided: controlled inactive response.

Never:
- Use HTTP 301 for Basic QR redirects.
- Accept a destination override from query parameters.
- Fetch arbitrary submitted URLs server-side.
- Return the full `qr_codes` row.
- Expose internal inventory, order, owner, registration or audit data.

Validate the Google review URL format and manually open/verify the exact
destination before activation. URL format validation does not prove
business ownership.

## 10. Transactional operations

The following operations must be atomic. If any step fails, all changes
in that operation roll back.

### Assign/activate Basic QR
1. Verify administrator authorization.
2. Lock/check the QR row and eligibility.
3. Verify order and matching order item.
4. Validate and manually verify the destination.
5. Update assignment and state.
6. Insert audit record.
7. Commit.

### Approve Pro registration
1. Verify administrator authorization.
2. Lock/check the pending request.
3. Verify requester account is eligible.
4. Ensure no existing Pro business profile.
5. Create business profile.
6. Update request decision/reviewer/timestamp.
7. Insert audit record.
8. Commit.

### Upgrade Basic QR to Pro
1. Verify administrator authorization.
2. Lock/check active eligible Basic QR.
3. Verify active Pro business profile and eligible order/item.
4. Change product mode and business relationship.
5. Clear Basic destination from active resolver configuration.
6. Insert audit record.
7. Commit; preserve the same public QR ID.

Use narrow database functions or trusted server operations with
explicit grants. Do not expose unrestricted state-changing functions
to anonymous users.

## 11. QR state model

Physical inventory:
- `generated`
- `print_ready`
- `printed`
- `voided`

Operational assignment:
- `unassigned`
- `assigned`
- `active`
- `paused`
- `retired`

These are separate dimensions. Printing does not activate a QR.
Voided inventory cannot be activated. Retired IDs are never reused.
Paused QR codes retain their assignment but perform no active public
action. State transitions must be authorized, validated and audited.

## 12. Storage

Store file binaries in Supabase Storage, not PostgreSQL.

- Public approved business images: public read only where intended;
  writes restricted to owner/admin operations.
- Private operational documents: private bucket and restricted access,
  only if a justified future requirement exists.
- QR manifests and internal source assets: private/admin-only.

Validate file size, type and content. Store object paths in records.
Do not accept arbitrary remote image URLs as trusted assets.

## 13. Migration plan

Recommended ordered migrations:

1. `001_foundation.sql` — extensions if needed, profiles, timestamp
   helper and profile creation/bootstrap approach.
2. `002_business_profiles.sql` — business profiles and constraints.
3. `003_orders.sql` — orders and order items, generated line total,
   composite uniqueness.
4. `004_qr_inventory.sql` — QR inventory, constraints and relationships.
5. `005_registration_and_sites.sql` — registration and website tables.
6. `006_audit_and_operations.sql` — audit table and narrow transactional
   operations.
7. `007_rls_and_permissions.sql` — RLS, grants and policies.
8. `008_indexes_and_validation.sql` — remaining justified indexes and
   verification queries.

The final migration order may be adjusted for actual FK dependencies.
Do not run any migration against production during initial development.

## 14. Required verification before application integration

Database verification must include:
- All eight tables exist with expected columns and types.
- FK and unique constraints reject invalid references.
- Order item generated totals calculate correctly.
- No payment-related columns or tables exist in V1.
- QR state checks reject invalid combinations.
- QR IDs are unique and generated with sufficient entropy by the
  trusted generator.
- A customer cannot read another customer's business data.
- A customer cannot alter role, approval, QR assignment or audit data.
- Anonymous users cannot query QR inventory or private tables.
- Public resolver returns only intended fields.
- Admin operations write audit records atomically.
- Pro approval cannot create duplicate business profiles.
- Composite order/item relationships reject mismatched references.
- Development tests use synthetic data only.

## 15. Implementation status

At this specification version:
- Logical schema: specified.
- PostgreSQL migrations: not implemented.
- Supabase project configuration: not verified by this document.
- RLS policies: designed, not implemented.
- Transactional operations: designed, not implemented.
- Security tests: not implemented.
- Production deployment: not started.

Update statuses only after evidence from the actual environment.

---

**Related documents:** `00-master-blueprint.md`, `02-qr-inventory-and-operations.md`,
`03-build-roadmap-and-testing.md`, `04-decisions-log.md`,
`05-environments-and-deployment.md`.
