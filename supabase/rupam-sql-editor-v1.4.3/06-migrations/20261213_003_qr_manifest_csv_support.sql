
-- ============================================================
-- Rupam Business Platform
-- Migration: 20261213_003
-- Purpose: Allow CSV batch manifests in private QR storage.
--
-- Existing bucket: qr-assets
-- Public access: remains disabled
-- File size limit: remains 5 MB
-- Storage policies: unchanged
-- ============================================================

BEGIN;

DO $$
DECLARE
    v_bucket_count integer;
BEGIN
    SELECT COUNT(*)
    INTO v_bucket_count
    FROM storage.buckets
    WHERE id = 'qr-assets'
      AND public = false
      AND file_size_limit = 5242880
      AND allowed_mime_types = ARRAY['image/png']::text[];

    IF v_bucket_count <> 1 THEN
        RAISE EXCEPTION
            'Preflight failed: qr-assets does not match the expected baseline.';
    END IF;
END;
$$;

UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
    'image/png',
    'text/csv'
]::text[]
WHERE id = 'qr-assets'
  AND public = false
  AND file_size_limit = 5242880
  AND allowed_mime_types = ARRAY['image/png']::text[];

-- Verify the final state inside the same transaction.
DO $$
DECLARE
    v_final_count integer;
BEGIN
    SELECT COUNT(*)
    INTO v_final_count
    FROM storage.buckets
    WHERE id = 'qr-assets'
      AND public = false
      AND file_size_limit = 5242880
      AND allowed_mime_types = ARRAY[
          'image/png',
          'text/csv'
      ]::text[];

    IF v_final_count <> 1 THEN
        RAISE EXCEPTION
            'Post-update verification failed. Transaction will be rolled back.';
    END IF;
END;
$$;

COMMIT;
