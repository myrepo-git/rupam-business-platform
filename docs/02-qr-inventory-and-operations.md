
# QR Inventory and Operations
## Rupam Barman Business QR & Website Platform

**Document version:** 1.4
**Last updated:** 8 December 2026 (IST)
**Status:** Approved operational baseline

> **Superseding decision — 8 December 2026 (IST):** V1 does not record
> payments or payment status. QR assignment/activation is authorized
> through verified order and product/business configuration; it must not
> depend on a payment field in the platform. Manual collection occurs
> outside the application. See `04-decisions-log.md`.

---

## 1. Purpose

This document defines the operational lifecycle of physical QR codes,
from generation and printing to sales, assignment, activation and
retirement.

The master blueprint (`00-master-blueprint.md`) remains the primary
source of truth.

## 2. Universal QR architecture

Every physical QR stand, Basic or Smart QR Pro, uses a unique permanent
platform URL.

URL format:

`https://rupambarman.com/q/[id]`

The QR code never contains a direct Google review URL.

The platform resolves the QR ID using its server-side database record.

This architecture allows a Basic QR stand to become a Smart QR Pro
stand without printing a new QR code.

## 3. QR ID generation

Every QR code receives a unique, cryptographically random ID.

Requirements:

- At least 128 bits of randomness.
- URL-safe representation.
- No sequential or predictable IDs.
- No customer name, phone number or business information embedded.
- Use 16 cryptographically secure random bytes (128 bits), encoded as
  26-character uppercase Crockford Base32. The first character is `0`–`7`;
  exclude ambiguous `I`, `L`, `O` and `U`.
- Enforce global database uniqueness, immutable `public_id`, immutable
  `batch_id`, and prohibit QR-row deletion through normal application roles.
- No reuse of IDs, including retired or voided IDs.
- A QR assigned to one customer/business relationship must never be
  transferred to another customer. A replacement receives a new ID.

The generator must check uniqueness before accepting an ID.

Unknown or invalid IDs must never resolve to arbitrary destinations.

## 4. QR batch generation

QR codes are generated in controlled batches before printing.

Each batch is a database record in `qr_batches` and must have:

- Unique immutable batch reference (`batch_code`).
- Planned QR count.
- Generator version.
- Creation actor and timestamp.
- Batch status and quality/print approval actor/timestamps.
- Private manifest object path and SHA-256 hash.
- Internal notes for exceptions.

Each `qr_codes` row references exactly one batch. Batch membership and
public IDs are immutable. Actual QR count is derived from QR rows; do not
store a separately mutable generated count.

The private CSV manifest maps every QR ID to its filename and asset hash.
Hash the exact canonical manifest bytes and store the SHA-256 digest.
Do not put the manifest or internal QR inventory in a public Storage bucket.

Batch states:

`generated → quality_checked → print_approved → printed → closed`

An administrator may quarantine a batch when a discrepancy is found.
Quarantine blocks unassigned stock from further assignment pending review.
A closed batch is terminal. Never regenerate by overwriting an existing
batch; void affected unassigned stock and create replacement IDs in a new batch.

## 5. QR printing and quality control

Before approving a batch for printing:

1. Generate QR images using the approved platform URL format.
2. Use appropriate error correction.
3. Preserve the required quiet zone.
4. Maintain sufficient contrast and resolution.
5. Generate print-ready files.
6. Decode-test every generated QR asset.
7. Confirm every decoded URL matches the expected manifest entry.
8. Reconcile the manifest with the physical stock.
9. Scan physical samples from each print batch.

Physical testing must include:

- Android devices.
- iPhones.
- Different camera applications.
- Normal indoor lighting.
- Realistic scanning distances and angles.
- Actual acrylic stand dimensions and printed materials.

A batch must not be marked `quality_checked` or `print_approved` until
the database count equals `planned_count`, every asset exists and decodes
to the exact expected URL, manifest and asset hashes match, and the
reviewer records approval. Physical sample scanning is a separate required
human check before the batch is marked printed.

A centre logo is optional. Use it only if applicable brand rules permit
it and scan tests pass. Maintain a plain QR fallback.

Keep stock references on the manifest or packaging, never over the QR
quiet zone.

## 6. Inventory and assignment states

Physical inventory status and operational assignment status are
separate.

### 6.1 Inventory status

- `generated`
- `print_ready`
- `printed`
- `voided`

### 6.2 Assignment status

- `unassigned`
- `assigned`
- `active`
- `paused`
- `retired`

### 6.3 Product mode

- `basic`
- `pro`
- `null` while unassigned

### 6.4 State integrity

The database and server-authorized operations must enforce valid
combinations.

Examples:

- A newly generated QR is unassigned.
- An unassigned QR has no active product mode or customer destination.
- A printed QR may remain unassigned until sold.
- An assigned QR has immutable original order/order-item references and
  a current order/order-item reference.
- The current order item is the single allocation reference used for
  quantity reconciliation; never count origin and current references
  together because they are identical before upgrade.
- An assigned but not activated QR must not perform its normal
  customer-facing action.
- Active Basic requires an approved Google review destination and
  appropriate assignment/order reference.
- Active Pro requires its intended Pro business profile.
- Paused QR codes must not perform their normal active behaviour.
- Retired or voided QR codes must never be reactivated. `voided` is only
for defective/unusable stock before customer assignment. A customer-assigned
QR is retired, not voided. Both terminal identities remain permanently
reserved.

Physical printing progress must never be confused with customer
assignment or activation.

## 7. QR resolver behaviour

When someone scans a QR code, the application receives its public ID
and checks the corresponding database record server-side.

| QR condition | Expected behaviour |
|---|---|
| Unknown ID | Controlled not-found page |
| Generated/unassigned | Safe not-activated page |
| Assigned but not activated | Safe not-activated page |
| Active Basic | Temporary redirect to approved Google URL |
| Active Pro | Render assigned public business page |
| Paused | Controlled paused page |
| Retired or voided | Controlled inactive page |

### 7.1 Basic QR

For an active Basic QR:

1. Retrieve the approved destination from the database.
2. Validate the stored destination as an approved HTTPS Google review
   URL.
3. Return a temporary HTTP 302 or 307 redirect.
4. Apply explicit no-store/no-cache response headers.
5. Verify that destination changes take effect.

Never use a permanent HTTP 301 redirect.

### 7.2 Smart QR Pro

For an active Pro QR:

1. Resolve its assigned business.
2. Retrieve only approved public business information.
3. Display the associated public business landing page.

Never expose private customer or administrative information.

### 7.3 Resolver security

- Never accept a destination from a public query parameter.
- Store destinations server-side.
- Never allow arbitrary redirect destinations.
- Only authorized administrators can assign or change destinations.
- Unknown IDs must never be treated as valid redirect instructions.
- Public resolver responses must expose only the minimum necessary data.

## 8. Google review destination management

The Google review destination is stored server-side.

Rules:

- Only an authorized administrator can assign or change it.
- Validate supported Google review URL formats.
- Manually open and verify the exact destination.
- URL format validation alone does not prove business ownership.
- Do not accept destinations through public query parameters.
- Do not server-fetch arbitrary user-submitted URLs.

Changing the stored destination must not require reprinting the QR.

Every destination change must be recorded as an administrative action.

## 9. Sales and order recording

Sales are initially recorded manually by an authorized administrator.

An order should record:

- Unique order reference.
- Customer or business details.
- Order and expected delivery dates.
- Products purchased.
- Quantities.
- Agreed unit prices.
- Subtotal and adjustments, where applicable.
- Total amount.
- No amount received or outstanding balance.
- No payment method, payment reference, receipt or payment status.
- Fulfilment status.
- Relevant internal notes.

An order can contain multiple products.

Use `order_items` to preserve the product code/name, quantity, agreed
unit price and line total at the time of sale.

Later catalogue price changes must not silently change historical
order records.

QR inventory may reference the relevant order and order item.

This is an operational sales record, not a payment gateway or complete
accounting system.

Never store card PINs, passwords, OTPs or banking credentials.

## 10. QR assignment and activation

An authorized administrator performs QR assignment.

### 10.1 Basic activation

1. Verify the order, product type, business details and fulfilment
   configuration. Do not check or store payment state.
2. Select an available printed QR.
3. Associate it with the relevant order and order item.
4. Record necessary business/customer details.
5. Enter the verified Google review destination.
6. Validate the QR state and destination.
7. Activate the QR.
8. Physically scan and verify the final result.

### 10.2 Smart QR Pro activation

1. Verify the order, product type, business details and fulfilment
   configuration. Do not check or store payment state.
2. Select an available printed QR.
3. Associate it with the relevant order and order item.
4. Associate the intended approved business profile.
5. Confirm the public business page is ready.
6. Activate the QR.
7. Physically scan and verify the final result.

Never activate a QR with incomplete or incorrect assignment data.

An existing order alone does not automatically activate a QR.

## 11. Basic-to-Pro upgrade

A customer may upgrade an existing Basic QR to Smart QR Pro.

Requirements:

- Preserve the original QR ID.
- Preserve the printed QR URL.
- Update the server-side product mode and assignment.
- Associate the approved Pro business profile.
- Verify the Pro landing page.
- Test the original physical QR after the change.
- Preserve immutable `origin_order_id` and `origin_order_item_id`.
- Set `current_order_id` and `current_order_item_id` to the new
  `BASIC_TO_PRO_UPGRADE` order/item.
- Count the upgraded QR against the upgrade order item's quantity exactly
  once; do not double-count the original Basic line.
- Verify the Pro profile belongs to the same intended customer. V1 has
  no QR transfer or business ownership-transfer workflow.
- Record the before/after state and operation idempotency key in the
  audit record, in the same database transaction.

No new QR printing should normally be necessary.

## 12. Replacement and exception handling

### Incorrect Google review destination

Correct the stored destination after administrator verification.
Reopen and test it, record the change and verify the same QR again.
Normally, no QR reprint is required.

### Damaged physical stand

A replacement stand receives a new QR identity. For a never-assigned
defective item, void the old ID and generate a replacement in a new batch.
For an already customer-assigned item, pause or retire the old identity
according to the service decision, preserve its history, and assign a new
identity through a controlled replacement order/operation. Never move the
old public ID to the replacement stand or another customer.

### QR printed incorrectly

Identify affected QR IDs from the batch manifest. Void affected
inventory records and generate replacements with new IDs where
necessary.

### Duplicate or invalid QR ID

Stop the affected item or batch from sale. Investigate and correct the
inventory record before activation.

### Customer requests pause

An authorized administrator can pause the QR. The resolver must stop
its normal active behaviour.

### Customer requests retirement

Retire the QR through an authorized operation. Preserve its historical
records and never reuse its ID.

### Deployment failure

Roll back to a known-good deployment where possible, investigate the
failure and verify the resolver before restoring normal service.

## 13. Administrative audit records

Record sensitive actions, including:

- QR assignment.
- QR activation.
- Destination changes.
- Basic-to-Pro upgrades.
- Pause and resume.
- Retirement.
- Void operations.
- Inventory corrections.
- Administrative ownership or assignment changes.

Audit records should identify the actor, action, affected record,
timestamp, operation idempotency key, and minimal before/after state.
The state change and audit insert must occur in the same transaction.
Retrying an operation with the same key must not duplicate the operation.

Customers must not be able to modify administrative audit history.

## 14. Domain and service continuity

All printed QR codes depend on:

- `rupambarman.com`
- Domain registration and renewal.
- DNS configuration.
- Hosting availability.
- The QR resolver and its database.

Operational safeguards:

- Protect registrar access with multi-factor authentication.
- Keep billing details current.
- Maintain renewal reminders or auto-renewal.
- Maintain DNS recovery contacts.
- Back up source code, database and Storage objects.
- Monitor service availability.
- Maintain and test a recovery procedure.

If the domain or resolver becomes unavailable, printed QR codes may
stop working. Customer terms must explain this service dependency.

## 15. Operational responsibilities

Initially, QR inventory, sales records, assignments and customer
configuration are managed internally by the platform administrator.

There is no business-owner inventory dashboard in V1.

Customers cannot directly change QR destinations or assignment states.

## 16. Implementation status

At the 8 December 2026 implementation baseline:

- QR architecture and nine-table database design: documented.
- SQL schema, QR lifecycle guards and resolver RPC: executed in hosted Supabase; structural checks reported.
- QR ID generation and manifest creation: not implemented.
- QR asset generation and physical printing: not implemented.
- HTTP resolver route and redirect/cache behaviour: not implemented.
- End-to-end assignment and activation workflows: not behaviourally verified.
- Audit RPC behaviour: grants/definitions inspected; end-to-end audit behaviour pending.
- Physical scan testing: not completed.
- Recovery procedure: not tested.
- Customer JWT authorization and cross-customer isolation: pending.

Update these statuses only after implementation and verification.

**Version 1.4 — 8 December 2026 (IST):** Reconciles operational status with the installed nine-table SQL package and records that QR generation, physical production and end-to-end workflows remain unimplemented or unverified.

---

**Reference:** `docs/00-master-blueprint.md`
