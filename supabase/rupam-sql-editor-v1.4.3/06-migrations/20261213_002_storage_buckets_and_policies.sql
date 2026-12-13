
-- ============================================================
-- Rupam Business Platform
-- Migration: 20261213_002
-- Purpose: Create Storage buckets and active-admin policies
--
-- Buckets:
--   public-assets : Publicly readable business/brand images
--   qr-assets     : Private QR artwork for print production
--
-- Security:
--   - Only active admins can list, upload, or delete objects
--     through authenticated Storage operations.
--   - No UPDATE policies.
--   - Public bucket reads are intentionally public through
--     Supabase public object URLs.
--   - No private customer-document bucket is created.
--
-- Safe to re-run: bucket configuration is upserted and only
-- the six policy names owned by this migration are replaced.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. Create or update the public-assets bucket
-- ------------------------------------------------------------

INSERT INTO storage.buckets (
    id,
    name,
    public,
    file_size_limit,
    allowed_mime_types
)
VALUES (
    'public-assets',
    'public-assets',
    true,
    10485760,
    ARRAY[
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/avif'
    ]::text[]
)
ON CONFLICT (id)
DO UPDATE SET
    name = EXCLUDED.name,
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;


-- ------------------------------------------------------------
-- 2. Create or update the private qr-assets bucket
-- ------------------------------------------------------------

INSERT INTO storage.buckets (
    id,
    name,
    public,
    file_size_limit,
    allowed_mime_types
)
VALUES (
    'qr-assets',
    'qr-assets',
    false,
    5242880,
    ARRAY[
        'image/png'
    ]::text[]
)
ON CONFLICT (id)
DO UPDATE SET
    name = EXCLUDED.name,
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;


-- ------------------------------------------------------------
-- 3. Remove only this migration's existing policies
-- ------------------------------------------------------------

DROP POLICY IF EXISTS public_assets_admin_select
    ON storage.objects;

DROP POLICY IF EXISTS public_assets_admin_insert
    ON storage.objects;

DROP POLICY IF EXISTS public_assets_admin_delete
    ON storage.objects;

DROP POLICY IF EXISTS qr_assets_admin_select
    ON storage.objects;

DROP POLICY IF EXISTS qr_assets_admin_insert
    ON storage.objects;

DROP POLICY IF EXISTS qr_assets_admin_delete
    ON storage.objects;


-- ------------------------------------------------------------
-- 4. public-assets: active-admin SELECT
-- ------------------------------------------------------------

CREATE POLICY public_assets_admin_select
ON storage.objects
FOR SELECT
TO authenticated
USING (
    bucket_id = 'public-assets'
    AND EXISTS (
        SELECT 1
        FROM public.profiles AS p
        WHERE p.id = (SELECT auth.uid())
          AND p.role = 'admin'
          AND p.account_status = 'active'
    )
);


-- ------------------------------------------------------------
-- 5. public-assets: active-admin INSERT
-- ------------------------------------------------------------

CREATE POLICY public_assets_admin_insert
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
    bucket_id = 'public-assets'
    AND EXISTS (
        SELECT 1
        FROM public.profiles AS p
        WHERE p.id = (SELECT auth.uid())
          AND p.role = 'admin'
          AND p.account_status = 'active'
    )
);


-- ------------------------------------------------------------
-- 6. public-assets: active-admin DELETE
-- ------------------------------------------------------------

CREATE POLICY public_assets_admin_delete
ON storage.objects
FOR DELETE
TO authenticated
USING (
    bucket_id = 'public-assets'
    AND EXISTS (
        SELECT 1
        FROM public.profiles AS p
        WHERE p.id = (SELECT auth.uid())
          AND p.role = 'admin'
          AND p.account_status = 'active'
    )
);


-- ------------------------------------------------------------
-- 7. qr-assets: active-admin SELECT
-- ------------------------------------------------------------

CREATE POLICY qr_assets_admin_select
ON storage.objects
FOR SELECT
TO authenticated
USING (
    bucket_id = 'qr-assets'
    AND EXISTS (
        SELECT 1
        FROM public.profiles AS p
        WHERE p.id = (SELECT auth.uid())
          AND p.role = 'admin'
          AND p.account_status = 'active'
    )
);


-- ------------------------------------------------------------
-- 8. qr-assets: active-admin INSERT
-- ------------------------------------------------------------

CREATE POLICY qr_assets_admin_insert
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
    bucket_id = 'qr-assets'
    AND EXISTS (
        SELECT 1
        FROM public.profiles AS p
        WHERE p.id = (SELECT auth.uid())
          AND p.role = 'admin'
          AND p.account_status = 'active'
    )
);


-- ------------------------------------------------------------
-- 9. qr-assets: active-admin DELETE
-- ------------------------------------------------------------

CREATE POLICY qr_assets_admin_delete
ON storage.objects
FOR DELETE
TO authenticated
USING (
    bucket_id = 'qr-assets'
    AND EXISTS (
        SELECT 1
        FROM public.profiles AS p
        WHERE p.id = (SELECT auth.uid())
          AND p.role = 'admin'
          AND p.account_status = 'active'
    )
);


COMMIT;
