
-- RBP: Direct QR workflow preflight
-- READ ONLY. No database changes are made by this script.

-- 1. Confirm database context.
select
  current_database() as database_name,
  current_user as database_role,
  now() as checked_at;

-- 2. Check important columns.
select
  table_name,
  column_name,
  data_type,
  is_nullable,
  column_default
from information_schema.columns
where table_schema = 'public'
  and table_name in ('qr_batches', 'qr_codes', 'business_profiles',
                     'registration_requests')
order by table_name, ordinal_position;

-- 3. Inspect QR and batch constraints.
select
  conrelid::regclass as table_name,
  conname as constraint_name,
  pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid in (
  'public.qr_batches'::regclass,
  'public.qr_codes'::regclass
)
order by table_name::text, constraint_name;

-- 4. Inspect QR and batch triggers.
select
  event_object_table,
  trigger_name,
  action_timing,
  event_manipulation,
  action_statement
from information_schema.triggers
where trigger_schema = 'public'
  and event_object_table in ('qr_batches', 'qr_codes')
order by event_object_table, trigger_name;

-- 5. Inspect critical function definitions.
select
  n.nspname as function_schema,
  p.oid::regprocedure as function_signature,
  pg_get_functiondef(p.oid) as function_definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where
  (n.nspname = 'private' and p.proname in (
    'guard_qr_insert_update',
    'guard_batch_insert_update',
    'is_approved_google_review_url'
  ))
  or
  (n.nspname = 'public' and p.proname in (
    'admin_assign_basic_qr',
    'admin_assign_pro_qr',
    'admin_activate_basic_qr',
    'admin_activate_pro_qr',
    'admin_transition_qr_batch',
    'admin_review_pro_request',
    'resolve_public_qr'
  ))
order by function_schema, function_signature::text;

-- 6. Inspect existing batch inventory, including the known test batch.
select
  b.batch_code,
  b.status as batch_status,
  b.hold_level,
  b.planned_count,
  count(q.id) as actual_qr_count,
  count(q.id) filter (
    where q.inventory_status = 'generated'
  ) as generated_count,
  count(q.id) filter (
    where q.inventory_status = 'print_ready'
  ) as print_ready_count,
  count(q.id) filter (
    where q.inventory_status = 'printed'
  ) as printed_count,
  count(q.id) filter (
    where q.inventory_status = 'voided'
  ) as voided_count,
  count(q.id) filter (
    where q.assignment_status <> 'unassigned'
  ) as assigned_or_active_count
from public.qr_batches b
left join public.qr_codes q on q.batch_id = b.id
group by b.id, b.batch_code, b.status, b.hold_level, b.planned_count
order by b.created_at;

-- 7. Check existing assigned QR records that have no order references.
select
  count(*) as assigned_without_order_references
from public.qr_codes
where assignment_status in ('assigned', 'active', 'paused', 'retired')
  and origin_order_id is null
  and current_order_id is null;

-- 8. Check support-reference integrity.
select
  count(*) as total_qrs,
  count(support_reference) as qrs_with_support_reference,
  count(*) filter (
    where support_reference is null
  ) as qrs_missing_support_reference
from public.qr_codes;

-- 9. Check known test batch.
select
  b.id,
  b.batch_code,
  b.status,
  b.hold_level,
  b.planned_count,
  count(q.id) as actual_qr_count
from public.qr_batches b
left join public.qr_codes q on q.batch_id = b.id
where b.batch_code = 'RBP-TEST-2026-001'
group by b.id, b.batch_code, b.status, b.hold_level, b.planned_count;
