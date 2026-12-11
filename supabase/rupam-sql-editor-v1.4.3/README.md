# Rupam Business Platform — Supabase SQL Editor package v1.4.3

**Status: final static-review package for staged manual execution. It has not been compiled or executed against PostgreSQL by the assistant.**

Date: 8 December 2026 (IST)

## 1. Scope

This package implements the approved nine-table database baseline:

1. `profiles`
2. `business_profiles`
3. `qr_batches`
4. `qr_codes`
5. `registration_requests`
6. `orders`
7. `order_items`
8. `business_sites`
9. `admin_audit_logs`

There are no payment tables or payment-status/receipt/transaction fields. This is the SQL database layer, not the Next.js application, QR image generator, storage uploader, website content system, or deployment pipeline.

`admin_audit_logs` includes `request_hash` and `result_data` to enforce idempotency-key payload consistency and return stable retry results. This is an implementation refinement within the nine-table design.

## 2. Exact archive contents

The ZIP contains **14 files** (not counting the five folders): 9 SQL scripts, 1 behavioural test matrix, 1 README, 1 review-status file, 1 execution-order file, and 1 deployment-ledger CSV.

## 3. Preflight already completed

You ran `000_pgcrypto_schema_check.sql` and reported:

`pgcrypto | 1.3 | extensions`

This is the expected result. **Do not rerun the preflight unless we specifically need to recheck it.** No extension installation or upgrade is required.

## 4. Exact execution sequence

Run only the following SQL scripts, one at a time, in Supabase Dashboard → SQL Editor. Use the complete contents of each file, not selected portions. Execute in this exact order:

1. `01-schema/001_create_nine_tables.sql` — creates the nine application tables and the private schema.
2. `02-integrity/002_integrity_and_guards.sql` — installs triggers and integrity/lifecycle guards.
3. `03-operations/003_admin_order_batch_qr_operations.sql` — installs admin order, QR batch and Basic QR operations.
4. `03-operations/004_pro_registration_sites_upgrade.sql` — installs Pro registration, Pro QR, upgrade and website operations.
5. `04-security/005_rls_grants_and_public_resolver.sql` — enables RLS, applies grants/policies and installs the public QR resolver.
6. `03-operations/006_admin_final_controls.sql` — installs final business, destination and fulfilment controls.
7. `04-security/007_first_admin_bootstrap_TEMPLATE.sql` — one-time first-admin bootstrap. **Before running:** create the intended Auth user in Supabase Authentication, confirm its email, replace the email placeholder in a copy of this file, then execute the complete edited script once.
8. `05-verification/008_schema_verification.sql` — read-only structural and permission verification after the bootstrap.

`000_pgcrypto_schema_check.sql` is already completed and is not part of the remaining run sequence. `05-verification/009_behavioral_test_matrix.md` is a manual test plan, not SQL; do not paste it into SQL Editor.

## 5. Operating protocol

- Execute each numbered script once, in order. Wait for the result before proceeding.
- If any script reports an error, **stop immediately**. Do not continue to the next script and do not rerun the failed script blindly. Send the complete error text and tell me which file was running.
- Keep a copy of the exact SQL file and record its SHA-256, execution time in IST, and SQL Editor result in `DEPLOYMENT-LEDGER-TEMPLATE.csv`.
- Do not edit an already executed script. A later correction must be a new, separately reviewed migration.
- Do not create production customer/order/QR data during schema installation.
- The first admin must be created through Supabase Auth, email-confirmed, and bootstrapped only after scripts 001–006 succeed.

## 6. Security and application integration notes

- SQL Editor scripts are intended to run as the Supabase `postgres` database role.
- RPCs derive the caller from `auth.uid()` and require an active admin/customer profile as appropriate.
- Admin RPCs must be called from an authenticated user session/JWT. Do not call them using a service-role-only client; a service-role JWT generally has no end-user `auth.uid()`.
- Keep service-role credentials server-only. The future Next.js server must authenticate the user and call the RPC with that user's session/JWT.
- The private helper schema is not intended to be exposed through PostgREST.
- The public resolver returns a narrow JSON response; Next.js must implement 302/307 redirects, `Cache-Control: no-store`, safe errors and rate limiting.

## 7. QR generation and external evidence

- Trusted server-side code must generate 128-bit cryptographically random IDs encoded as 26-character uppercase Crockford Base32, first character `0`–`7`, excluding `I`, `L`, `O`, and `U`.
- The database accepts generated IDs; it does not generate QR artwork or scan QR images.
- Asset uploads and manifest creation happen outside PostgreSQL. SQL records paths and hashes but cannot prove the object exists or that a printed QR scans.
- Boolean confirmations are administrator attestations, not proof that manual checks occurred.
- Google destination values are checked for HTTPS and manually attested. The operator must verify the real destination before confirming.

## 8. Behavioural verification and limits

`009_behavioral_test_matrix.md` lists the functional and security tests to perform after setup with separate customer A, customer B and admin sessions. Test accounts should be synthetic; do not run destructive tests against real customer data.

The assistant environment does not provide a PostgreSQL server, `psql`, Docker or Supabase CLI. Therefore this audit is static: the assistant has inspected the SQL structure, dependencies, function grants, security-definer search paths, transaction wrappers, lifecycle logic, idempotency handling and execution order, but has **not** compiled or executed the scripts against PostgreSQL. The first SQL Editor run is the live compilation/execution check. RLS isolation and race behaviour still require real authenticated sessions and two concurrent database sessions respectively.

Do not interpret successful schema installation as proof that all business flows, RLS isolation, concurrency or PostgREST integration have passed. Complete the behavioural test matrix before application coding relies on those behaviours.
