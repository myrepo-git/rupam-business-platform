
-- ============================================================
-- Rupam Business Platform
-- Migration: 20261220_008
-- Feature: Smart QR Pro business logo upload
--
-- Existing Storage bucket: public-assets
-- Existing bucket configuration is preserved.
--
-- Object path:
-- business-logos/<business_profile_uuid>/<file_uuid>.<ext>
--
-- Supported extensions:
-- jpg, png, webp, avif
--
-- Security:
-- 1. Active customers can upload only to their own profile folder.
-- 2. Active customers can delete only their own unreferenced logos.
-- 3. Customers cannot overwrite existing objects through UPDATE.
-- 4. Existing admin Storage policies remain unchanged.
-- 5. Changed profile logo paths must belong to the owner and
--    refer to an existing Storage object.
-- 6. Public Pro resolver returns logo_path.
--
-- No new tables.
-- No bucket configuration changes.
-- No QR lifecycle changes.
-- Existing RPC signatures are preserved.
-- ============================================================

BEGIN;

-- ============================================================
-- 1. CUSTOMER-OWNED LOGO UPLOAD
-- ============================================================

DROP POLICY IF EXISTS business_logo_owner_insert
ON storage.objects;

CREATE POLICY business_logo_owner_insert
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
    bucket_id = 'public-assets'

    AND name ~
      '^business-logos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|avif)$'

    AND EXISTS (
        SELECT 1
        FROM public.business_profiles bp
        JOIN public.profiles p
          ON p.id = bp.owner_user_id
        WHERE bp.id::text = split_part(name, '/', 2)
          AND bp.owner_user_id = (SELECT auth.uid())
          AND p.role = 'customer'
          AND p.account_status = 'active'
    )
);

-- ============================================================
-- 2. CUSTOMER-OWNED LOGO DELETION
--
-- A customer cannot delete an object while it is still
-- referenced by a business profile.
-- ============================================================

DROP POLICY IF EXISTS business_logo_owner_delete
ON storage.objects;

CREATE POLICY business_logo_owner_delete
ON storage.objects
FOR DELETE
TO authenticated
USING (
    bucket_id = 'public-assets'

    AND name ~
      '^business-logos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|avif)$'

    AND EXISTS (
        SELECT 1
        FROM public.business_profiles bp
        JOIN public.profiles p
          ON p.id = bp.owner_user_id
        WHERE bp.id::text = split_part(name, '/', 2)
          AND bp.owner_user_id = (SELECT auth.uid())
          AND p.role = 'customer'
          AND p.account_status = 'active'
    )

    AND NOT EXISTS (
        SELECT 1
        FROM public.business_profiles bp
        WHERE bp.logo_path = name
    )
);

-- ============================================================
-- 3. CUSTOMER BUSINESS PROFILE UPDATE RPC
--
-- Preserve existing function signature and behavior.
--
-- New logo path requirements:
-- - Correct business profile folder.
-- - UUID filename.
-- - Approved image extension.
-- - Existing object in public-assets.
--
-- Unchanged existing logo paths remain compatible.
-- NULL permits removing the logo reference.
-- ============================================================

CREATE OR REPLACE FUNCTION public.customer_update_business_profile(
    p_operation_key uuid,
    p_business_profile_id uuid,
    p_business_name text,
    p_description text,
    p_logo_path text,
    p_phone text,
    p_whatsapp_number text,
    p_address text,
    p_maps_url text,
    p_website_url text,
    p_google_review_url text,
    p_social_links jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_actor uuid := auth.uid();
    bp public.business_profiles%rowtype;
    v_google_review_url text;
    v_payload jsonb;
    v_hash text;
    v_existing jsonb;
    v_result jsonb;
BEGIN
    IF v_actor IS NULL THEN
        RAISE EXCEPTION 'authentication required'
          USING errcode = '28000';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = v_actor
          AND p.role = 'customer'
          AND p.account_status = 'active'
    ) THEN
        RAISE EXCEPTION 'active customer account required'
          USING errcode = '42501';
    END IF;

    v_google_review_url := nullif(btrim(p_google_review_url), '');

    IF v_google_review_url IS NOT NULL
       AND NOT private.is_approved_google_review_url(
           v_google_review_url
       ) THEN
        RAISE EXCEPTION
          'Google Review URL must use an approved HTTPS Google destination';
    END IF;

    v_payload := jsonb_build_object(
        'business_profile_id', p_business_profile_id,
        'business_name', p_business_name,
        'description', p_description,
        'logo_path', p_logo_path,
        'phone', p_phone,
        'whatsapp_number', p_whatsapp_number,
        'address', p_address,
        'maps_url', p_maps_url,
        'website_url', p_website_url,
        'google_review_url', v_google_review_url,
        'social_links', p_social_links
    );

    v_hash := encode(
        extensions.digest(v_payload::text, 'sha256'),
        'hex'
    );

    v_existing := private.idempotency_result(
        p_operation_key,
        v_actor,
        'business_profile.customer_update',
        v_hash
    );

    IF v_existing IS NOT NULL THEN
        RETURN v_existing;
    END IF;

    SELECT *
    INTO bp
    FROM public.business_profiles
    WHERE id = p_business_profile_id
      AND owner_user_id = v_actor
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
          'business profile not found or not owned by caller';
    END IF;

    IF bp.business_status = 'retired' THEN
        RAISE EXCEPTION
          'retired business profile cannot be edited';
    END IF;

    -- Validate a changed, non-null logo reference.
    IF p_logo_path IS DISTINCT FROM bp.logo_path
       AND p_logo_path IS NOT NULL THEN

        IF p_logo_path !~ (
            '^business-logos/'
            || p_business_profile_id::text
            || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|avif)$'
        ) THEN
            RAISE EXCEPTION
              'logo path is not valid for this business profile';
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM storage.objects so
            WHERE so.bucket_id = 'public-assets'
              AND so.name = p_logo_path
        ) THEN
            RAISE EXCEPTION
              'uploaded business logo was not found';
        END IF;
    END IF;

    IF nullif(btrim(p_business_name), '') IS NULL THEN
        RAISE EXCEPTION 'business name is required';
    END IF;

    IF p_maps_url IS NOT NULL
       AND p_maps_url !~* '^https://' THEN
        RAISE EXCEPTION 'Maps URL must use HTTPS';
    END IF;

    IF p_website_url IS NOT NULL
       AND p_website_url !~* '^https://' THEN
        RAISE EXCEPTION 'website URL must use HTTPS';
    END IF;

    IF p_social_links IS NOT NULL
       AND jsonb_typeof(p_social_links) <> 'object' THEN
        RAISE EXCEPTION 'social links must be an object';
    END IF;

    UPDATE public.business_profiles
    SET
        business_name = btrim(p_business_name),
        description = p_description,
        logo_path = p_logo_path,
        phone = p_phone,
        whatsapp_number = p_whatsapp_number,
        address = p_address,
        maps_url = p_maps_url,
        website_url = p_website_url,
        google_review_url = v_google_review_url,
        social_links = p_social_links
    WHERE id = p_business_profile_id;

    v_result := jsonb_build_object(
        'business_profile_id', p_business_profile_id,
        'updated', true
    );

    PERFORM private.write_audit(
        p_operation_key,
        v_hash,
        v_actor,
        'business_profile.customer_update',
        'business_profile',
        p_business_profile_id,
        to_jsonb(bp),
        v_result,
        v_result,
        NULL
    );

    RETURN v_result;
END;
$function$;

-- ============================================================
-- 4. PUBLIC QR RESOLVER
--
-- Preserve existing resolver state handling.
-- Add logo_path to the active Pro business projection.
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
                'social_links', bp.social_links
            )
        );
    END IF;

    RETURN jsonb_build_object('status', 'inactive');
END;
$function$;

COMMIT;
