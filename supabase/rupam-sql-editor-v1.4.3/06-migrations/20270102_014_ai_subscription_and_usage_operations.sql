
-- ============================================================
-- Rupam Business Platform
-- Migration 014
-- AI Subscription and Usage Operations
--
-- Date: 2027-01-02
--
-- PURPOSE
--   1. Secure admin verification of manual AI subscription payments.
--   2. Atomic activation of the associated subscription.
--   3. Synchronization of the business entitlement pointer.
--   4. Concurrency-safe shared AI usage reservation.
--   5. Successful/failed usage completion.
--
-- SECURITY
--   - Admin payment verification requires an active administrator.
--   - Usage operations are service_role only.
--   - No direct browser-role table access is added.
--   - Existing audit and idempotency helpers are reused.
--
-- IMPORTANT
--   - This migration does not call an AI provider.
--   - This migration does not create payment gateway integration.
--   - This migration does not implement recurring billing.
--   - This migration does not modify existing QR/review workflows.
--
-- ============================================================

BEGIN;


-- ============================================================
-- 0. PREFLIGHT
-- ============================================================

DO $migration_preflight$
BEGIN
    IF to_regclass('public.ai_plans') IS NULL
       OR to_regclass('public.ai_subscriptions') IS NULL
       OR to_regclass('public.ai_business_entitlements') IS NULL
       OR to_regclass('public.ai_payment_records') IS NULL
       OR to_regclass('public.ai_usage_events') IS NULL THEN
        RAISE EXCEPTION
            'Migration 014 aborted: AI foundation tables are missing';
    END IF;

    IF to_regclass('public.business_profiles') IS NULL
       OR to_regclass('public.admin_audit_logs') IS NULL THEN
        RAISE EXCEPTION
            'Migration 014 aborted: required existing tables are missing';
    END IF;

    IF to_regprocedure(
        'private.require_active_admin()'
    ) IS NULL THEN
        RAISE EXCEPTION
            'Migration 014 aborted: active-admin helper is missing';
    END IF;

    IF to_regprocedure(
        'private.idempotency_result(uuid,uuid,text,text)'
    ) IS NULL THEN
        RAISE EXCEPTION
            'Migration 014 aborted: idempotency helper is missing';
    END IF;

    IF to_regprocedure(
        'private.write_audit(uuid,text,uuid,text,text,uuid,jsonb,jsonb,jsonb,text)'
    ) IS NULL THEN
        RAISE EXCEPTION
            'Migration 014 aborted: audit helper is missing';
    END IF;

    IF to_regprocedure(
        'extensions.digest(bytea,text)'
    ) IS NULL THEN
        RAISE EXCEPTION
            'Migration 014 aborted: SHA-256 digest helper is missing';
    END IF;

    -- Confirm the actual entitlement structure used by this migration.
    IF (
        SELECT count(*)
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'ai_business_entitlements'
          AND column_name IN (
              'business_profile_id',
              'subscription_id',
              'allowance_period_start',
              'allowance_period_end',
              'created_at',
              'updated_at'
          )
    ) <> 6 THEN
        RAISE EXCEPTION
            'Migration 014 aborted: expected six-column entitlement structure not found';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_catalog.pg_proc p
        JOIN pg_catalog.pg_namespace n
          ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname IN (
              'admin_verify_ai_payment',
              'reserve_ai_usage',
              'complete_ai_usage'
          )
    ) THEN
        RAISE EXCEPTION
            'Migration 014 aborted: one or more target functions already exist. Inspect before proceeding.';
    END IF;
END;
$migration_preflight$;


-- ============================================================
-- 1. ADMIN MANUAL PAYMENT VERIFICATION
-- ============================================================

CREATE FUNCTION public.admin_verify_ai_payment(
    p_operation_key uuid,
    p_payment_id uuid,
    p_paid_at timestamptz,
    p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_actor uuid := private.require_active_admin();

    v_payment public.ai_payment_records%rowtype;
    v_subscription public.ai_subscriptions%rowtype;
    v_business public.business_profiles%rowtype;

    v_payload jsonb;
    v_hash text;
    v_existing jsonb;
    v_result jsonb;

    v_before jsonb;
    v_after jsonb;

    v_now timestamptz := pg_catalog.clock_timestamp();
    v_period_end timestamptz;
    v_allowance_end timestamptz;
BEGIN
    IF p_operation_key IS NULL
       OR p_payment_id IS NULL
       OR p_paid_at IS NULL THEN
        RAISE EXCEPTION
            'operation key, payment and payment date are required';
    END IF;

    IF p_paid_at > v_now THEN
        RAISE EXCEPTION
            'payment date cannot be in the future';
    END IF;

    IF p_reason IS NULL
       OR char_length(pg_catalog.btrim(p_reason)) < 3
       OR char_length(p_reason) > 1000 THEN
        RAISE EXCEPTION
            'a verification reason between 3 and 1000 characters is required';
    END IF;

    v_payload := pg_catalog.jsonb_build_object(
        'payment_id', p_payment_id,
        'paid_at', p_paid_at,
        'reason', pg_catalog.btrim(p_reason)
    );

    v_hash := pg_catalog.encode(
        extensions.digest(
            pg_catalog.convert_to(v_payload::text, 'UTF8'),
            'sha256'
        ),
        'hex'
    );

    v_existing := private.idempotency_result(
        p_operation_key,
        v_actor,
        'ai.payment.verify_manual',
        v_hash
    );

    IF v_existing IS NOT NULL THEN
        RETURN v_existing;
    END IF;

    -- Initial read only to identify the business lock.
    SELECT *
    INTO v_payment
    FROM public.ai_payment_records
    WHERE id = p_payment_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'payment record not found';
    END IF;

    -- Serialize activation attempts for this business.
    SELECT *
    INTO v_business
    FROM public.business_profiles
    WHERE id = v_payment.business_profile_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'business profile not found';
    END IF;

    IF v_business.business_status = 'retired' THEN
        RAISE EXCEPTION
            'retired business profiles cannot activate AI subscriptions';
    END IF;

    SELECT *
    INTO v_payment
    FROM public.ai_payment_records
    WHERE id = p_payment_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'payment record not found';
    END IF;

    IF v_payment.payment_provider <> 'manual'
       OR v_payment.payment_status <> 'pending' THEN
        RAISE EXCEPTION
            'only pending manual payments can be verified';
    END IF;

    SELECT *
    INTO v_subscription
    FROM public.ai_subscriptions
    WHERE id = v_payment.subscription_id
      AND business_profile_id = v_payment.business_profile_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'subscription record not found';
    END IF;

    IF v_subscription.subscription_status <> 'pending_payment' THEN
        RAISE EXCEPTION
            'subscription is not awaiting initial payment';
    END IF;

    IF v_payment.amount_minor
       <> v_subscription.price_amount_minor_snapshot
       OR v_payment.currency
       <> v_subscription.currency_snapshot THEN
        RAISE EXCEPTION
            'payment amount or currency does not match subscription snapshot';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.ai_subscriptions s
        WHERE s.business_profile_id = v_payment.business_profile_id
          AND s.subscription_status IN ('active', 'past_due')
          AND s.id <> v_subscription.id
    ) THEN
        RAISE EXCEPTION
            'business already has a current AI subscription';
    END IF;

    v_period_end :=
        CASE v_subscription.billing_interval_snapshot
            WHEN 'monthly'
                THEN v_now + interval '1 month'
            WHEN 'yearly'
                THEN v_now + interval '1 year'
        END;

    IF v_period_end IS NULL THEN
        RAISE EXCEPTION
            'unsupported subscription billing interval';
    END IF;

    -- First monthly allowance period starts at activation.
    v_allowance_end := v_now + interval '1 month';

    v_before := pg_catalog.jsonb_build_object(
        'payment_status', v_payment.payment_status,
        'subscription_status', v_subscription.subscription_status
    );

    UPDATE public.ai_payment_records
    SET
        payment_status = 'verified',
        paid_at = p_paid_at,
        verified_by = v_actor,
        verified_at = v_now,
        internal_notes = pg_catalog.concat_ws(
            E'\n',
            NULLIF(internal_notes, ''),
            'Manual verification: ' || pg_catalog.btrim(p_reason)
        )
    WHERE id = p_payment_id;

    UPDATE public.ai_subscriptions
    SET
        subscription_status = 'active',
        current_period_start = v_now,
        current_period_end = v_period_end,
        cancel_at_period_end = false,
        cancelled_at = NULL,
        ended_at = NULL
    WHERE id = v_subscription.id;

    INSERT INTO public.ai_business_entitlements (
        business_profile_id,
        subscription_id,
        allowance_period_start,
        allowance_period_end
    )
    VALUES (
        v_subscription.business_profile_id,
        v_subscription.id,
        v_now,
        v_allowance_end
    )
    ON CONFLICT (business_profile_id)
    DO UPDATE SET
        subscription_id = EXCLUDED.subscription_id,
        allowance_period_start = EXCLUDED.allowance_period_start,
        allowance_period_end = EXCLUDED.allowance_period_end;

    v_after := pg_catalog.jsonb_build_object(
        'payment_status', 'verified',
        'subscription_status', 'active',
        'current_period_start', v_now,
        'current_period_end', v_period_end,
        'allowance_period_start', v_now,
        'allowance_period_end', v_allowance_end
    );

    v_result := pg_catalog.jsonb_build_object(
        'verified', true,
        'payment_id', p_payment_id,
        'subscription_id', v_subscription.id,
        'business_profile_id', v_subscription.business_profile_id,
        'subscription_status', 'active',
        'current_period_end', v_period_end
    );

    PERFORM private.write_audit(
        p_operation_key,
        v_hash,
        v_actor,
        'ai.payment.verify_manual',
        'business_profile',
        v_subscription.business_profile_id,
        v_before,
        v_after,
        v_result,
        pg_catalog.btrim(p_reason)
    );

    RETURN v_result;
END;
$function$;


-- ============================================================
-- 2. RESERVE SHARED AI USAGE
--
-- Both AI features use the same allowance.
--
-- Reservations temporarily consume available capacity.
-- Successful completion charges exactly one unit.
-- Failed/expired requests charge zero.
--
-- Advisory request-key locking prevents concurrent duplicate
-- reservations from racing against the unique request key.
-- The entitlement row lock serializes allowance checks for
-- the same business.
-- ============================================================

CREATE FUNCTION public.reserve_ai_usage(
    p_business_profile_id uuid,
    p_request_key uuid,
    p_feature_key text,
    p_reservation_seconds integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_entitlement public.ai_business_entitlements%rowtype;
    v_subscription public.ai_subscriptions%rowtype;
    v_existing public.ai_usage_events%rowtype;

    v_now timestamptz := pg_catalog.clock_timestamp();

    v_used bigint;
    v_allowance integer;
    v_remaining integer;

    v_month_index integer;
    v_new_period_start timestamptz;
    v_new_period_end timestamptz;
    v_reservation_expires_at timestamptz;
BEGIN
    IF p_business_profile_id IS NULL
       OR p_request_key IS NULL THEN
        RAISE EXCEPTION
            'business profile and request key are required';
    END IF;

    IF p_feature_key IS NULL
       OR p_feature_key NOT IN (
           'review_assistant',
           'business_profile_assistant'
       ) THEN
        RAISE EXCEPTION 'unsupported AI feature';
    END IF;

    IF p_reservation_seconds IS NULL
       OR p_reservation_seconds < 30
       OR p_reservation_seconds > 900 THEN
        RAISE EXCEPTION
            'reservation duration must be between 30 and 900 seconds';
    END IF;

    -- Serialize all attempts using the same request key.
    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(p_request_key::text, 0)
    );

    -- Idempotent retry: never create a second event for the same key.
    SELECT *
    INTO v_existing
    FROM public.ai_usage_events
    WHERE request_key = p_request_key;

    IF FOUND THEN
        IF v_existing.business_profile_id
               IS DISTINCT FROM p_business_profile_id
           OR v_existing.feature_key
               IS DISTINCT FROM p_feature_key THEN
            RAISE EXCEPTION
                'request key was already used for a different request';
        END IF;

        RETURN pg_catalog.jsonb_build_object(
            'request_key', v_existing.request_key,
            'request_status', v_existing.request_status,
            'charged_units', v_existing.charged_units,
            'replayed', true
        );
    END IF;

    SELECT *
    INTO v_entitlement
    FROM public.ai_business_entitlements
    WHERE business_profile_id = p_business_profile_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'business has no AI subscription entitlement';
    END IF;

    SELECT *
    INTO v_subscription
    FROM public.ai_subscriptions
    WHERE id = v_entitlement.subscription_id
      AND business_profile_id = p_business_profile_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'entitlement subscription association is invalid';
    END IF;

    IF v_subscription.subscription_status <> 'active' THEN
        RAISE EXCEPTION
            'AI subscription is not active';
    END IF;

    IF v_subscription.current_period_start > v_now
       OR v_subscription.current_period_end <= v_now THEN
        RAISE EXCEPTION
            'AI subscription is outside its active billing period';
    END IF;

    -- Expire reservations that were not completed in time.
    UPDATE public.ai_usage_events
    SET
        request_status = 'expired',
        charged_units = 0,
        completed_at = v_now,
        failure_code = 'reservation_timeout'
    WHERE subscription_id = v_subscription.id
      AND request_status = 'reserved'
      AND reservation_expires_at <= v_now;

    -- Calculate the current monthly allowance window directly
    -- from the subscription activation anchor.
    --
    -- This avoids cumulative month-end drift:
    -- January 31 -> February 28 -> March 31.
    --
    -- The original subscription start remains the anchor.
    v_month_index :=
        (
            (
                EXTRACT(YEAR FROM v_now)::integer
                -
                EXTRACT(YEAR FROM v_subscription.current_period_start)::integer
            ) * 12
        )
        +
        (
            EXTRACT(MONTH FROM v_now)::integer
            -
            EXTRACT(MONTH FROM v_subscription.current_period_start)::integer
        );

    IF v_month_index < 0 THEN
        RAISE EXCEPTION
            'AI allowance period has not started';
    END IF;

    v_new_period_start :=
        v_subscription.current_period_start
        + pg_catalog.make_interval(months => v_month_index);

    -- If the calculated monthly boundary is still in the future,
    -- move back to the preceding anchored window.
    IF v_new_period_start > v_now THEN
        v_month_index := v_month_index - 1;

        v_new_period_start :=
            v_subscription.current_period_start
            + pg_catalog.make_interval(months => v_month_index);
    END IF;

    v_new_period_end :=
        v_subscription.current_period_start
        + pg_catalog.make_interval(months => v_month_index + 1);

    IF v_new_period_start < v_subscription.current_period_start
       OR v_new_period_end <= v_new_period_start THEN
        RAISE EXCEPTION
            'calculated AI allowance period is invalid';
    END IF;

    IF v_entitlement.allowance_period_start
           IS DISTINCT FROM v_new_period_start
       OR v_entitlement.allowance_period_end
           IS DISTINCT FROM v_new_period_end THEN

        UPDATE public.ai_business_entitlements
        SET
            allowance_period_start = v_new_period_start,
            allowance_period_end = v_new_period_end
        WHERE business_profile_id = p_business_profile_id;

        v_entitlement.allowance_period_start := v_new_period_start;
        v_entitlement.allowance_period_end := v_new_period_end;
    END IF;

    v_allowance :=
        v_subscription.monthly_allowance_snapshot;

    -- Successful generations are attributed to the allowance
    -- period in which they were reserved, not completed.
    --
    -- Active reservations also count against available capacity.
    SELECT
        COALESCE(SUM(charged_units), 0)
        +
        COUNT(*) FILTER (
            WHERE request_status = 'reserved'
              AND reservation_expires_at > v_now
        )
    INTO v_used
    FROM public.ai_usage_events
    WHERE subscription_id = v_subscription.id
      AND (
          (
              request_status = 'succeeded'
              AND reserved_at >= v_entitlement.allowance_period_start
              AND reserved_at < v_entitlement.allowance_period_end
          )
          OR
          (
              request_status = 'reserved'
              AND reserved_at >= v_entitlement.allowance_period_start
              AND reserved_at < v_entitlement.allowance_period_end
              AND reservation_expires_at > v_now
          )
      );

    IF v_used >= v_allowance THEN
        RAISE EXCEPTION
            'monthly AI allowance exhausted';
    END IF;

    v_remaining := v_allowance - v_used::integer;

    v_reservation_expires_at :=
        v_now + pg_catalog.make_interval(
            secs => p_reservation_seconds
        );

    INSERT INTO public.ai_usage_events (
        subscription_id,
        business_profile_id,
        request_key,
        feature_key,
        request_status,
        charged_units,
        reserved_at,
        reservation_expires_at
    )
    VALUES (
        v_subscription.id,
        p_business_profile_id,
        p_request_key,
        p_feature_key,
        'reserved',
        0,
        v_now,
        v_reservation_expires_at
    );

    RETURN pg_catalog.jsonb_build_object(
        'request_key', p_request_key,
        'subscription_id', v_subscription.id,
        'business_profile_id', p_business_profile_id,
        'feature_key', p_feature_key,
        'request_status', 'reserved',
        'allowance', v_allowance,
        'used_including_reservation', v_used + 1,
        'remaining_after_reservation', v_remaining - 1,
        'reservation_expires_at', v_reservation_expires_at,
        'replayed', false
    );
END;
$function$;


-- ============================================================
-- 3. COMPLETE AI USAGE
--
-- Success: charge exactly one unit.
-- Failure: charge zero units.
--
-- A request cannot be completed twice with conflicting results.
-- Expired reservations cannot later become successful.
-- ============================================================

CREATE FUNCTION public.complete_ai_usage(
    p_request_key uuid,
    p_succeeded boolean,
    p_provider_name text,
    p_model_name text,
    p_input_tokens integer,
    p_output_tokens integer,
    p_estimated_cost_minor numeric,
    p_failure_code text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_event public.ai_usage_events%rowtype;

    v_now timestamptz := pg_catalog.clock_timestamp();
    v_status text;
    v_charged smallint;
BEGIN
    IF p_request_key IS NULL
       OR p_succeeded IS NULL THEN
        RAISE EXCEPTION
            'request key and completion result are required';
    END IF;

    IF (
        p_input_tokens IS NOT NULL
        AND p_input_tokens < 0
    ) OR (
        p_output_tokens IS NOT NULL
        AND p_output_tokens < 0
    ) THEN
        RAISE EXCEPTION
            'token counts cannot be negative';
    END IF;

    IF p_estimated_cost_minor IS NOT NULL
       AND p_estimated_cost_minor < 0 THEN
        RAISE EXCEPTION
            'estimated cost cannot be negative';
    END IF;

    IF p_provider_name IS NOT NULL
       AND char_length(p_provider_name) > 100 THEN
        RAISE EXCEPTION 'provider name is too long';
    END IF;

    IF p_model_name IS NOT NULL
       AND char_length(p_model_name) > 150 THEN
        RAISE EXCEPTION 'model name is too long';
    END IF;

    IF p_failure_code IS NOT NULL
       AND char_length(p_failure_code) > 100 THEN
        RAISE EXCEPTION 'failure code is too long';
    END IF;

    SELECT *
    INTO v_event
    FROM public.ai_usage_events
    WHERE request_key = p_request_key
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'usage reservation not found';
    END IF;

    -- Return an idempotent response for an identical terminal outcome.
    IF v_event.request_status <> 'reserved' THEN

        IF (
            p_succeeded
            AND v_event.request_status = 'succeeded'
        ) OR (
            NOT p_succeeded
            AND v_event.request_status IN ('failed', 'expired')
        ) THEN
            RETURN pg_catalog.jsonb_build_object(
                'request_key', p_request_key,
                'request_status', v_event.request_status,
                'charged_units', v_event.charged_units,
                'replayed', true
            );
        END IF;

        RAISE EXCEPTION
            'usage request has already reached a different terminal state';
    END IF;

    -- Expired reservations cannot be converted into successful usage.
    IF v_event.reservation_expires_at IS NOT NULL
       AND v_event.reservation_expires_at <= v_now THEN

        UPDATE public.ai_usage_events
        SET
            request_status = 'expired',
            charged_units = 0,
            completed_at = v_now,
            failure_code = 'reservation_timeout'
        WHERE id = v_event.id;

        RETURN pg_catalog.jsonb_build_object(
            'request_key', p_request_key,
            'request_status', 'expired',
            'charged_units', 0,
            'replayed', false
        );
    END IF;

    v_status :=
        CASE
            WHEN p_succeeded THEN 'succeeded'
            ELSE 'failed'
        END;

    v_charged :=
        CASE
            WHEN p_succeeded THEN 1
            ELSE 0
        END;

    UPDATE public.ai_usage_events
    SET
        request_status = v_status,
        charged_units = v_charged,
        provider_name = p_provider_name,
        model_name = p_model_name,
        input_tokens = p_input_tokens,
        output_tokens = p_output_tokens,
        estimated_cost_minor = p_estimated_cost_minor,
        failure_code =
            CASE
                WHEN p_succeeded THEN NULL
                ELSE COALESCE(
                    NULLIF(pg_catalog.btrim(p_failure_code), ''),
                    'generation_failed'
                )
            END,
        completed_at = v_now
    WHERE id = v_event.id;

    RETURN pg_catalog.jsonb_build_object(
        'request_key', p_request_key,
        'request_status', v_status,
        'charged_units', v_charged,
        'completed_at', v_now,
        'replayed', false
    );
END;
$function$;


-- ============================================================
-- 4. FUNCTION EXECUTION PRIVILEGES
--
-- No public/anonymous execution.
-- Admin verification: authenticated admin context only.
-- Usage operations: service_role only.
-- ============================================================

REVOKE ALL ON FUNCTION
public.admin_verify_ai_payment(uuid, uuid, timestamptz, text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.admin_verify_ai_payment(uuid, uuid, timestamptz, text)
TO authenticated;


REVOKE ALL ON FUNCTION
public.reserve_ai_usage(uuid, uuid, text, integer)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.reserve_ai_usage(uuid, uuid, text, integer)
TO service_role;


REVOKE ALL ON FUNCTION
public.complete_ai_usage(uuid, boolean, text, text, integer, integer, numeric, text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.complete_ai_usage(uuid, boolean, text, text, integer, integer, numeric, text)
TO service_role;


COMMIT;


-- ============================================================
-- END OF MIGRATION 014
-- ============================================================
