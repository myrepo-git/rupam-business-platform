-- Read-only pre-execution check. Run this first in Supabase SQL Editor.
select e.extname, e.extversion, n.nspname as extension_schema
from pg_catalog.pg_extension e
join pg_catalog.pg_namespace n on n.oid=e.extnamespace
where e.extname='pgcrypto';

-- Expected: one row, extname=pgcrypto, extversion=1.3, extension_schema=extensions.
-- If the schema is not 'extensions', STOP and report the actual result before running 001.
