
-- ============================================================
-- Rupam Business Platform
-- Migration 010
-- Smart QR Pro Review Experience + Private Feedback
--
-- Phase 1 only. AI subscriptions are intentionally excluded.
--
-- Preserves:
--   - Existing Basic QR redirect behaviour
--   - Existing Pro QR eligibility checks
--   - Existing profile update RPC
--   - Existing QR lifecycle and ownership safeguards
--
-- Security:
--   - Owner-only settings RPC
--   - Private feedback table with owner/admin SELECT policy
--   - Public feedback submission through validated RPC only
--   - Existing idempotency and audit helpers
--   - Batch -> QR -> business profile lock order
-- ============================================================

BEGIN;

-- ============================================================
-- 0. PREFLIGHT
-- Abort before making changes if required dependencies are absent.
-- ============================================================

DO $migration_preflight$
BEGIN
    IF to_regclass('public.business_profiles') IS NULL THEN
        RAISE EXCEPTION
            'Migration 010 aborted: business_profiles not found';
    END IF;

    IF to_regclass('public.qr_codes') IS NULL THEN
        RAISE EXCEPTION
            'Migration 010 aborted: qr_codes not found';
    END IF;

    IF to_regclass('public.qr_batches') IS NULL THEN
        RAISE EXCEPTION
            'Migration 010 aborted: qr_batches not found';
    END IF;

    IF to_regclass('public.profiles') IS NULL THEN
        RAISE EXCEPTION
            'Migration 010 aborted: profiles not found';
    END IF;

    IF to_regclass('public.admin_audit_logs') IS NULL THEN
        RAISE EXCEPTION
            'Migration 010 aborted: admin_audit_logs not found';
    END IF;

    IF to_regprocedure(
        'private.idempotency_result(uuid,uuid,text,text)'
    ) IS NULL THEN
        RAISE EXCEPTION
            'Migration 010 aborted: idempotency helper not found';
    END IF;

    IF to_regprocedure(
        'private.write_audit(uuid,text,uuid,text,text,uuid,jsonb,jsonb,jsonb,text)'
    ) IS NULL THEN
        RAISE EXCEPTION
            'Migration 010 aborted: audit helper not found';
    END IF;

    IF to_regprocedure('private.is_active_admin()') IS NULL THEN
        RAISE EXCEPTION
            'Migration 010 aborted: admin helper not found';
    END IF;

    IF to_regprocedure('private.is_approved_google_review_url(text)')
       IS NULL THEN
        RAISE EXCEPTION
            'Migration 010 aborted: Google URL validator not found';
    END IF;

    IF to_regprocedure('public.resolve_public_qr(text)') IS NULL THEN
        RAISE EXCEPTION
            'Migration 010 aborted: existing public resolver not found';
    END IF;
END;
$migration_preflight$;


-- ============================================================
-- 1. BUSINESS PROFILE SETTINGS
-- ============================================================

ALTER TABLE public.business_profiles
ADD COLUMN IF NOT EXISTS review_experience_mode text
NOT NULL DEFAULT 'direct';

ALTER TABLE public.business_profiles
ADD COLUMN IF NOT EXISTS private_feedback_enabled boolean
NOT NULL DEFAULT false;

ALTER TABLE public.business_profiles
DROP CONSTRAINT IF EXISTS
business_profiles_review_experience_mode_check;

ALTER TABLE public.business_profiles
ADD CONSTRAINT
business_profiles_review_experience_mode_check
CHECK (
    review_experience_mode IN ('direct', 'guided')
);

COMMENT ON COLUMN public.business_profiles.review_experience_mode IS
'Smart QR Pro review interaction mode: direct Google Review link or guided customer choice.';

COMMENT ON COLUMN public.business_profiles.private_feedback_enabled IS
'Whether Smart QR Pro customers may submit private feedback to this business.';


-- ============================================================
-- 2. PRIVATE FEEDBACK TABLE
-- ============================================================

CREATE TABLE IF NOT EXISTS public.pro_private_feedback (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    business_profile_id uuid NOT NULL
        REFERENCES public.business_profiles(id)
        ON DELETE RESTRICT,

    qr_code_id uuid NOT NULL
        REFERENCES public.qr_codes(id)
        ON DELETE RESTRICT,

    rating smallint NOT NULL
        CHECK (rating BETWEEN 1 AND 5),

    comment text NULL
        CHECK (
            comment IS NULL
            OR char_length(comment) <= 2000
        ),

    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS
pro_private_feedback_business_created_idx
ON public.pro_private_feedback (
    business_profile_id,
    created_at DESC
);

COMMENT ON TABLE public.pro_private_feedback IS
'Private customer feedback submitted through active Smart QR Pro pages.';


-- ============================================================
-- 3. FEEDBACK TABLE SECURITY
-- ============================================================

ALTER TABLE public.pro_private_feedback
ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS
pro_private_feedback_owner_or_admin_read
ON public.pro_private_feedback;

CREATE POLICY pro_private_feedback_owner_or_admin_read
ON public.pro_private_feedback
FOR SELECT
TO authenticated
USING (
    private.is_active_admin()
    OR EXISTS (
        SELECT 1
        FROM public.business_profiles bp
        WHERE bp.id =
            pro_private_feedback.business_profile_id
          AND bp.owner_user_id = (SELECT auth.uid())
    )
);

REVOKE ALL ON TABLE public.pro_private_feedback
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.pro_private_feedback
TO authenticated;


-- ============================================================
-- 4. OWNER SETTINGS RPC
--
-- Updates both settings atomically.
-- Existing customer_update_business_profile remains untouched.
-- ============================================================

CREATE OR REPLACE FUNCTION
public.customer_update_pro_review_settings(
    p_operation_key uuid,
    p_business_profile_id uuid,
    p_review_experience_mode text,
    p_private_feedback_enabled boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_actor uuid := auth.uid();

    v_business public.business_profiles%rowtype;

    v_payload jsonb;
    v_hash text;
    v_existing jsonb;
    v_result jsonb;

    v_before jsonb;
    v_after jsonb;
BEGIN
    IF v_actor IS NULL THEN
        RAISE EXCEPTION 'authentication is required';
    END IF;

    IF p_operation_key IS NULL THEN
        RAISE EXCEPTION 'operation key is required';
    END IF;

    IF p_business_profile_id IS NULL THEN
        RAISE EXCEPTION 'business profile is required';
    END IF;

    IF p_review_experience_mode IS NULL
       OR p_review_experience_mode NOT IN ('direct', 'guided') THEN
        RAISE EXCEPTION 'review experience mode is invalid';
    END IF;

    IF p_private_feedback_enabled IS NULL THEN
        RAISE EXCEPTION 'private feedback setting is required';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = v_actor
          AND p.role = 'customer'
          AND p.account_status = 'active'
    ) THEN
        RAISE EXCEPTION 'active customer account is required';
    END IF;

    v_payload := jsonb_build_object(
        'business_profile_id', p_business_profile_id,
        'review_experience_mode', p_review_experience_mode,
        'private_feedback_enabled', p_private_feedback_enabled
    );

    v_hash := encode(
        extensions.digest(v_payload::text, 'sha256'),
        'hex'
    );

    v_existing := private.idempotency_result(
        p_operation_key,
        v_actor,
        'business_profile.pro_review_settings',
        v_hash
    );

    IF v_existing IS NOT NULL THEN
        RETURN v_existing;
    END IF;

    SELECT *
    INTO v_business
    FROM public.business_profiles
    WHERE id = p_business_profile_id
      AND owner_user_id = v_actor
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'business profile not found or not owned by caller';
    END IF;

    IF v_business.business_status = 'retired' THEN
        RAISE EXCEPTION
            'retired business profile cannot be changed';
    END IF;

    v_before := jsonb_build_object(
        'review_experience_mode',
        v_business.review_experience_mode,
        'private_feedback_enabled',
        v_business.private_feedback_enabled
    );

    UPDATE public.business_profiles
    SET
        review_experience_mode = p_review_experience_mode,
        private_feedback_enabled = p_private_feedback_enabled
    WHERE id = p_business_profile_id;

    v_after := jsonb_build_object(
        'review_experience_mode', p_review_experience_mode,
        'private_feedback_enabled', p_private_feedback_enabled
    );

    v_result := jsonb_build_object(
        'business_profile_id', p_business_profile_id,
        'review_experience_mode', p_review_experience_mode,
        'private_feedback_enabled', p_private_feedback_enabled,
        'updated', true
    );

    PERFORM private.write_audit(
        p_operation_key,
        v_hash,
        v_actor,
        'business_profile.pro_review_settings',
        'business_profile',
        p_business_profile_id,
        v_before,
        v_after,
        v_result,
        NULL
    );

    RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION
public.customer_update_pro_review_settings(uuid, uuid, text, boolean)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.customer_update_pro_review_settings(uuid, uuid, text, boolean)
TO authenticated;


-- ============================================================
-- 5. PUBLIC PRIVATE FEEDBACK SUBMISSION RPC
--
-- Lock order:
--   1. QR batch
--   2. QR identity
--   3. Business profile
--
-- This follows the existing QR lifecycle lock order.
-- ============================================================

CREATE OR REPLACE FUNCTION
public.submit_pro_private_feedback(
    p_public_id text,
    p_rating integer,
    p_comment text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_batch_id uuid;

    v_batch public.qr_batches%rowtype;
    v_q public.qr_codes%rowtype;
    v_business public.business_profiles%rowtype;

    v_comment text;
BEGIN
    IF p_public_id IS NULL
       OR p_public_id !~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$' THEN
        RAISE EXCEPTION 'QR identity is invalid';
    END IF;

    IF p_rating IS NULL
       OR p_rating < 1
       OR p_rating > 5 THEN
        RAISE EXCEPTION 'rating must be between 1 and 5';
    END IF;

    v_comment := NULLIF(btrim(p_comment), '');

    IF v_comment IS NOT NULL
       AND char_length(v_comment) > 2000 THEN
        RAISE EXCEPTION 'feedback comment is too long';
    END IF;

    -- Initial lookup only to identify the batch.
    -- The QR is re-read and locked after the batch lock.
    SELECT q.batch_id
    INTO v_batch_id
    FROM public.qr_codes q
    WHERE q.public_id = p_public_id;

    IF NOT FOUND OR v_batch_id IS NULL THEN
        RAISE EXCEPTION 'QR identity is not available';
    END IF;

    -- Lock 1: batch.
    SELECT *
    INTO v_batch
    FROM public.qr_batches
    WHERE id = v_batch_id
    FOR UPDATE;

    IF NOT FOUND
       OR v_batch.is_test IS DISTINCT FROM false
       OR v_batch.hold_level IS DISTINCT FROM 'none' THEN
        RAISE EXCEPTION 'QR identity is not available';
    END IF;

    -- Lock 2: QR identity.
    SELECT *
    INTO v_q
    FROM public.qr_codes
    WHERE public_id = p_public_id
    FOR UPDATE;

    IF NOT FOUND
       OR v_q.batch_id IS DISTINCT FROM v_batch_id
       OR v_q.inventory_status <> 'printed'
       OR v_q.assignment_status <> 'active'
       OR v_q.product_mode <> 'pro'
       OR v_q.business_profile_id IS NULL THEN
        RAISE EXCEPTION
            'active Smart QR Pro identity is required';
    END IF;

    -- Lock 3: linked business profile.
    SELECT *
    INTO v_business
    FROM public.business_profiles
    WHERE id = v_q.business_profile_id
    FOR UPDATE;

    IF NOT FOUND
       OR v_business.business_status <> 'active'
       OR v_business.private_feedback_enabled IS DISTINCT FROM true THEN
        RAISE EXCEPTION
            'private feedback is not enabled for this business';
    END IF;

    INSERT INTO public.pro_private_feedback (
        business_profile_id,
        qr_code_id,
        rating,
        comment
    )
    VALUES (
        v_business.id,
        v_q.id,
        p_rating::smallint,
        v_comment
    );

    RETURN jsonb_build_object(
        'submitted', true
    );
END;
$function$;

REVOKE ALL ON FUNCTION
public.submit_pro_private_feedback(text, integer, text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.submit_pro_private_feedback(text, integer, text)
TO anon, authenticated;


-- ============================================================
-- 6. PUBLIC QR RESOLVER
--
-- Preserve existing resolver checks and Basic QR response.
-- Add settings only to active Pro business response.
-- ============================================================

CREATE OR REPLACE FUNCTION public.resolve_public_qr(
    p_public_id text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    q public.qr_codes%rowtype;
    b public.qr_batches%rowtype;
    bp public.business_profiles%rowtype;
BEGIN
    IF p_public_id IS NULL
       OR p_public_id !~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$' THEN
        RETURN jsonb_build_object('status', 'not_found');
    END IF;

    SELECT *
    INTO q
    FROM public.qr_codes
    WHERE public_id = p_public_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status', 'not_found');
    END IF;

    SELECT *
    INTO b
    FROM public.qr_batches
    WHERE id = q.batch_id;

    IF NOT FOUND OR b.is_test THEN
        RETURN jsonb_build_object('status', 'inactive');
    END IF;

    IF q.inventory_status = 'voided'
       OR q.assignment_status = 'retired' THEN
        RETURN jsonb_build_object('status', 'inactive');
    END IF;

    IF b.hold_level <> 'none' THEN
        RETURN jsonb_build_object('status', 'inactive');
    END IF;

    IF q.assignment_status = 'paused' THEN
        RETURN jsonb_build_object('status', 'paused');
    END IF;

    IF q.assignment_status <> 'active'
       OR q.inventory_status <> 'printed' THEN
        RETURN jsonb_build_object('status', 'inactive');
    END IF;

    IF q.product_mode = 'basic' THEN

        IF NOT private.is_approved_google_review_url(
            q.google_review_url
        ) THEN
            RETURN jsonb_build_object('status', 'inactive');
        END IF;

        RETURN jsonb_build_object(
            'status', 'active_basic',
            'destination', q.google_review_url
        );

    ELSIF q.product_mode = 'pro' THEN

        SELECT *
        INTO bp
        FROM public.business_profiles
        WHERE id = q.business_profile_id
          AND business_status = 'active';

        IF NOT FOUND THEN
            RETURN jsonb_build_object('status', 'inactive');
        END IF;

        RETURN jsonb_build_object(
            'status', 'active_pro',
            'business', jsonb_build_object(
                'business_name', bp.business_name,
                'description', bp.description,
                'logo_path', bp.logo_path,
                'phone', bp.phone,
                'whatsapp_number', bp.whatsapp_number,
                'address', bp.address,
                'maps_url', bp.maps_url,
                'google_review_url', bp.google_review_url,
                'website_url', bp.website_url,
                'social_links', bp.social_links,
                'review_experience_mode', bp.review_experience_mode,
                'private_feedback_enabled', bp.private_feedback_enabled
            )
        );
    END IF;

    RETURN jsonb_build_object('status', 'inactive');
END;
$function$;

-- Explicitly preserve public resolver execution.
GRANT EXECUTE ON FUNCTION
public.resolve_public_qr(text)
TO anon, authenticated;


COMMIT;

-- ============================================================
-- END MIGRATION 010
-- ============================================================
