# Final static audit — v1.4.3

**Status: static review completed; package is organized for staged manual execution. PostgreSQL compilation/runtime testing is not available in the assistant environment.**

## Audit coverage

- Inspected all 9 SQL scripts and all supporting package files.
- Confirmed the nine-table baseline and no payment schema/fields.
- Reviewed table constraints, composite order-item references, QR identity/state checks, batch lifecycle guards, Auth profile provisioning, and append-only audit behaviour.
- Reviewed SECURITY DEFINER functions for fixed empty search paths and schema-qualified references.
- Reviewed execute grants and direct table grants/RLS policy setup.
- Reviewed the public QR resolver response projection and quarantine precedence.
- Reviewed order-item locking/allocation paths, batch locking, idempotency key/hash handling, and transaction wrappers.
- Corrected null operation-key/action/decision handling in the relevant RPCs.
- Explicitly revoked table privileges from PUBLIC as well as anon/authenticated before granting the intended read surface.
- Reconciled package version labels and execution instructions.

## Corrections carried into v1.4.3

- Every QR in a quarantined batch resolves inactive, including already-assigned QR codes.
- Pro request withdrawal requires an active customer profile.
- Order fulfilment and business profile status changes enforce explicit transition matrices.
- Null action/decision values are rejected rather than falling through control flow.
- Null operation keys are rejected by the shared idempotency helper and direct customer idempotency RPCs.
- Table privileges are explicitly revoked from PUBLIC, anon and authenticated before the intended authenticated SELECT grants.
- Documentation and package version labels consistently identify v1.4.3.

## Remaining live validation gates

1. Each script must compile and execute successfully in the user's Supabase SQL Editor. The assistant cannot access the private Supabase project.
2. Test RLS using separate anon, customer A, customer B and admin JWT sessions. SQL Editor as postgres cannot prove user isolation.
3. Test idempotency retries (same key/same payload and same key/different payload) through authenticated RPC calls.
4. Test Auth trigger provisioning for a newly created user and first-admin bootstrap for the confirmed admin.
5. Test final-unit QR allocation and concurrent batch transitions using two independent sessions.
6. Complete `009_behavioral_test_matrix.md` before relying on the application RPCs.
7. Review Storage bucket policies/paths and the Next.js authenticated RPC client before application integration.

## Scope boundaries

- The SQL does not generate QR IDs/artwork, upload files, canonicalize manifest files, physically print/scan QR codes, verify Google ownership, deploy website content, or implement HTTP redirects/cache/rate limits.
- Boolean verification parameters are admin attestations, not independent evidence.
- No payment tracking, gateway, customer dashboard for Basic QR/custom-site customers, ads, analytics, or website builder is included.
- Website content isolation and customer-script security remain application/deployment concerns.

**Do not call this runtime-verified or production-proven. Successful SQL installation is only the beginning of the behavioural/security validation.**
