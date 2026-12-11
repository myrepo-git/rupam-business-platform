# Behavioural verification matrix

Run these only after the schema scripts have executed successfully and test accounts exist. Use separate authenticated sessions for customer A, customer B and admin. Do not run destructive tests against real customer data.

| Area | Positive test | Negative test / expected rejection |
|---|---|---|
| Profile provisioning | Create Auth user; matching customer profile appears | Client metadata containing `role=admin` still creates customer |
| Admin authority | Bootstrapped admin can call admin RPC | Customer, suspended profile and unauthenticated caller are rejected |
| Order creation and fulfilment | Admin creates order with multiple lines; subtotal equals sum of generated line totals; allowed fulfilment transitions follow the documented matrix | Unknown product, zero quantity, negative price, invalid linked user, negative final total rejected; skipped/repeated transitions and any transition out of fulfilled/cancelled rejected; cancellation without reason rejected |
| Order idempotency | Same operation key + same payload returns same order ID/result | Same key with changed payload or actor rejected |
| QR batch | Create batch with exact valid unique IDs | Wrong ID format, duplicate ID, count mismatch, duplicate batch code rejected |
| QR assets/QC | Register all asset paths/hashes; QC only after complete count and external confirmation | Missing asset, missing manifest/hash, no external QA confirmation rejected |
| Batch lifecycle | generated → quality_checked → print_approved → printed → closed | Skip a state, recover without evidence, quarantine closed batch rejected; after quarantine, every QR in the batch resolves inactive, including assigned QRs; after valid recovery, prior batch status and expected QR resolution return |
| Basic QR | Assign only printed QR to BASIC_QR line; activate with HTTPS/manual verification | Wrong product, exhausted allocation, non-printed QR, HTTP URL, missing verification rejected |
| Pro QR | Assign to matching Pro order/profile; activate only after profile active and page confirmation | Customer mismatch, no manual verification for offline order, inactive profile rejected |
| QR state | Active→paused→active; assigned/active/paused→retired; unassigned→voided | Resume non-paused, pause non-active, void assigned, reuse retired/voided rejected |
| Basic→Pro | Current order/item moves to upgrade line; origin identity stays unchanged | Wrong product code, exhausted upgrade quantity, inactive page/profile, mismatched identity rejected |
| Registration | Active customer submits and withdraws own pending request; admin approves/rejects | Customer A cannot see/withdraw B's request; inactive/suspended account or non-customer cannot withdraw; duplicate pending request rejected |
| Business profile | Owner updates allowlisted fields; admin verifies review URL; draft→active, active→paused, paused→active; active/paused→retired | Owner cannot change owner/status/review URL; unsupported social key or non-HTTPS URL rejected; invalid/skipped/repeated transitions and any transition out of retired rejected |
| Business site | Allocate within CUSTOM_WEBSITE quantity; move through delivery states | Wrong product, duplicate/reserved slug, over-allocation, live without deployment ref rejected |
| Audit | Every high-impact operation creates one audit row in same transaction | Authenticated user cannot update/delete audit; mismatched idempotency reuse rejected |
| Public resolver | Unknown, Basic, Pro and paused states return expected narrow response | Resolver never returns raw rows, owner IDs, internal notes or audit data |

Concurrency must be tested with two independent database sessions contending for the final unit of the same order item. Exactly one allocation should succeed. Also test concurrent QR assignment while a batch is quarantined or transitioned. A single SQL Editor query is not a concurrency test.
