-- ============================================================
-- Rupam Business Platform
-- Migration 012
-- Business Logo Storage Owner-Scoped SELECT Policy
--
-- Purpose:
-- Allow an active business owner to SELECT their own logo
-- object metadata, as required by Supabase Storage remove().
--
-- Does not grant access to other customers' logo objects.
-- Does not modify bucket configuration or existing policies.
-- ============================================================

BEGIN;

DROP POLICY IF EXISTS
business_logo_owner_select
ON storage.objects;

CREATE POLICY business_logo_owner_select
ON storage.objects
FOR SELECT
TO authenticated
USING (
    bucket_id = 'public-assets'
    AND name ~ '^business-logos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|avif)$'
    AND EXISTS (
        SELECT 1
        FROM public.business_profiles bp
        JOIN public.profiles p
            ON p.id = bp.owner_user_id
        WHERE
            bp.id::text = split_part(objects.name, '/', 2)
            AND bp.owner_user_id = (SELECT auth.uid())
            AND p.role = 'customer'
            AND p.account_status = 'active'
    )
);

COMMIT;

-- ============================================================
-- END MIGRATION 012
-- ============================================================