
-- =============================================================================
-- RBP Migration 009
-- Simplified QR batch printing lifecycle
--
-- Primary workflow:
--   generated -> printed -> closed (optional)
--
-- Legacy transitions remain supported.
--
-- Safety:
--   - Active-admin authorization
--   - Test-batch printing prohibition
--   - Batch hold protection
--   - Planned-count reconciliation
--   - QR asset verification
--   - Physical-print confirmation
--   - Printed/voided reconciliation
--   - Idempotency
--   - Audit logging
--   - Existing function signatures and execution boundaries
--
-- No table, column, constraint, trigger, or QR identity is created or deleted.
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 0. Preflight: require the exact expected live functions.
-- ---------------------------------------------------------------------------

DO $migration_preflight$
BEGIN
  IF to_regprocedure('private.guard_batch_insert_update()') IS NULL THEN
    RAISE EXCEPTION
      'Migration 009 aborted: private.guard_batch_insert_update() not found';
  END IF;

  IF to_regprocedure(
    'public.admin_complete_batch_printing(uuid,uuid,boolean)'
  ) IS NULL THEN
    RAISE EXCEPTION
      'Migration 009 aborted: public.admin_complete_batch_printing(uuid,uuid,boolean) not found';
  END IF;
END;
$migration_preflight$;


-- ---------------------------------------------------------------------------
-- 1. Batch guard: allow direct generated -> printed.
--    Prohibit test batches from becoming printed through any update path.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.guard_batch_insert_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  qr_count bigint;
  v_voided bigint;
BEGIN
  IF tg_op = 'INSERT' THEN
    IF new.status <> 'generated' THEN
      RAISE EXCEPTION 'new QR batches must begin in generated state';
    END IF;

    -- Reserved test-batch prefix is automatically classified as test stock.
    IF new.batch_code ~* '^RBP-TEST-' THEN
      new.is_test := true;
    END IF;

    RETURN new;
  END IF;

  IF new.batch_code IS DISTINCT FROM old.batch_code
     OR new.planned_count IS DISTINCT FROM old.planned_count
     OR new.generator_version IS DISTINCT FROM old.generator_version
     OR new.created_by IS DISTINCT FROM old.created_by
     OR new.is_test IS DISTINCT FROM old.is_test THEN
    RAISE EXCEPTION
      'batch identity, test classification and planned specification are immutable';
  END IF;

  IF old.status = 'closed'
     AND new.status IS DISTINCT FROM old.status THEN
    RAISE EXCEPTION 'closed batch production status is terminal';
  END IF;

  -- Test stock must never enter the commercial printed inventory state.
  IF new.status = 'printed' AND new.is_test THEN
    RAISE EXCEPTION 'test batches cannot be marked printed';
  END IF;

  IF new.status IS DISTINCT FROM old.status THEN
    IF NOT (
      (old.status = 'generated' AND new.status = 'quality_checked')
      OR (old.status = 'generated' AND new.status = 'printed')
      OR (old.status = 'quality_checked' AND new.status = 'print_approved')
      OR (old.status = 'print_approved' AND new.status = 'printed')
      OR (old.status = 'printed' AND new.status = 'closed')
      OR (old.status = 'print_approved' AND new.status = 'closed')
    ) THEN
      RAISE EXCEPTION
        'invalid batch production transition: % -> %',
        old.status, new.status;
    END IF;
  END IF;

  IF new.status IN (
    'quality_checked',
    'print_approved',
    'printed',
    'closed'
  ) THEN
    SELECT count(*)
      INTO qr_count
    FROM public.qr_codes q
    WHERE q.batch_id = old.id;

    IF qr_count <> old.planned_count THEN
      RAISE EXCEPTION
        'batch QR count % does not equal planned_count %',
        qr_count, old.planned_count;
    END IF;
  END IF;

  -- Both new and legacy printing transitions require complete reconciliation.
  IF new.status = 'printed'
     AND old.status IN ('generated', 'print_approved') THEN

    SELECT
      count(*) FILTER (
        WHERE q.inventory_status = 'printed'
      ),
      count(*) FILTER (
        WHERE q.inventory_status = 'voided'
      )
    INTO qr_count, v_voided
    FROM public.qr_codes q
    WHERE q.batch_id = old.id;

    IF qr_count = 0
       OR qr_count + v_voided <> old.planned_count THEN
      RAISE EXCEPTION
        'batch cannot become printed until every identity is printed or voided and at least one is printed';
    END IF;

  ELSIF new.status = 'closed'
        AND old.status IN ('print_approved', 'printed') THEN

    SELECT
      count(*) FILTER (
        WHERE q.inventory_status = 'printed'
      ),
      count(*) FILTER (
        WHERE q.inventory_status = 'voided'
      )
    INTO qr_count, v_voided
    FROM public.qr_codes q
    WHERE q.batch_id = old.id;

    IF qr_count + v_voided <> old.planned_count THEN
      RAISE EXCEPTION
        'batch cannot close until every identity is printed or voided';
    END IF;
  END IF;

  RETURN new;
END;
$function$;

-- Preserve the trigger function's private-only execution boundary.
REVOKE ALL ON FUNCTION private.guard_batch_insert_update()
FROM PUBLIC, anon, authenticated;


-- ---------------------------------------------------------------------------
-- 2. Completion RPC: accept generated and legacy print_approved batches.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_complete_batch_printing(
  p_operation_key uuid,
  p_batch_id uuid,
  p_external_print_confirmed boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := private.require_active_admin();
  b public.qr_batches%rowtype;
  v_total bigint;
  v_ready bigint;
  v_printed bigint;
  v_voided bigint;
  v_missing_assets bigint;
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_result jsonb;
BEGIN
  IF p_external_print_confirmed IS DISTINCT FROM true THEN
    RAISE EXCEPTION
      'physical batch printing confirmation is required';
  END IF;

  v_payload := jsonb_build_object(
    'batch_id', p_batch_id,
    'external_print_confirmed', true
  );

  v_hash := encode(
    extensions.digest(v_payload::text, 'sha256'),
    'hex'
  );

  v_existing := private.idempotency_result(
    p_operation_key,
    v_actor,
    'qr_batch.complete_printing',
    v_hash
  );

  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  -- Lock batch before inventory reconciliation and state changes.
  SELECT *
    INTO b
  FROM public.qr_batches
  WHERE id = p_batch_id
  FOR UPDATE;

  IF NOT FOUND
     OR b.status NOT IN ('generated', 'print_approved')
     OR b.hold_level <> 'none'
     OR b.is_test THEN
    RAISE EXCEPTION
      'batch must be generated or print-approved, unheld, and non-test';
  END IF;

  SELECT count(*)
    INTO v_total
  FROM public.qr_codes
  WHERE batch_id = p_batch_id;

  SELECT count(*)
    INTO v_ready
  FROM public.qr_codes
  WHERE batch_id = p_batch_id
    AND inventory_status = 'print_ready';

  SELECT count(*)
    INTO v_printed
  FROM public.qr_codes
  WHERE batch_id = p_batch_id
    AND inventory_status = 'printed';

  SELECT count(*)
    INTO v_voided
  FROM public.qr_codes
  WHERE batch_id = p_batch_id
    AND inventory_status = 'voided';

  SELECT count(*)
    INTO v_missing_assets
  FROM public.qr_codes
  WHERE batch_id = p_batch_id
    AND inventory_status = 'print_ready'
    AND (asset_path IS NULL OR asset_sha256 IS NULL);

  IF v_total <> b.planned_count
     OR v_ready + v_printed + v_voided <> b.planned_count
     OR v_ready + v_printed = 0
     OR v_missing_assets <> 0 THEN
    RAISE EXCEPTION
      'batch printing cannot complete: inventory must be fully reconciled and all usable assets verified';
  END IF;

  -- Convert all remaining eligible identities to printed.
  UPDATE public.qr_codes
  SET inventory_status = 'printed'
  WHERE batch_id = p_batch_id
    AND inventory_status = 'print_ready';

  -- The batch trigger independently validates final reconciliation.
  UPDATE public.qr_batches
  SET
    status = 'printed',
    printed_at = now()
  WHERE id = p_batch_id;

  v_result := jsonb_build_object(
    'batch_id', p_batch_id,
    'status', 'printed',
    'total_count', v_total,
    'newly_printed_count', v_ready,
    'previously_printed_count', v_printed,
    'voided_count', v_voided
  );

  PERFORM private.write_audit(
    p_operation_key,
    v_hash,
    v_actor,
    'qr_batch.complete_printing',
    'qr_batch',
    p_batch_id,
    to_jsonb(b),
    v_result,
    v_result,
    'Operator confirmed remaining eligible batch stock was physically printed'
  );

  RETURN v_result;
END;
$function$;

-- Preserve the existing RPC permission boundary.
REVOKE ALL ON FUNCTION
  public.admin_complete_batch_printing(uuid, uuid, boolean)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.admin_complete_batch_printing(uuid, uuid, boolean)
TO authenticated;

COMMIT;

-- =============================================================================
-- End Migration 009
-- =============================================================================
