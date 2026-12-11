-- Read-only verification. Run after scripts 001 through 007 (including admin bootstrap).
-- This verifies schema/security metadata; it does NOT prove every business RPC or race condition.

-- A. Nine application tables must all exist.
with expected(table_name) as (
  values ('profiles'),('business_profiles'),('qr_batches'),('qr_codes'),
         ('registration_requests'),('orders'),('order_items'),('business_sites'),('admin_audit_logs')
)
select e.table_name, to_regclass(format('public.%I',e.table_name)) is not null as exists
from expected e order by e.table_name;

-- B. RLS must be enabled on all nine tables.
select c.relname as table_name, c.relrowsecurity as rls_enabled, c.relforcerowsecurity as force_rls
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in (
  'profiles','business_profiles','qr_batches','qr_codes','registration_requests',
  'orders','order_items','business_sites','admin_audit_logs'
)
order by c.relname;

-- C. Check that no payment-related columns exist in application tables.
select table_name, column_name
from information_schema.columns
where table_schema='public'
  and table_name in ('profiles','business_profiles','qr_batches','qr_codes','registration_requests',
                     'orders','order_items','business_sites','admin_audit_logs')
  and column_name ~* '(payment|paid|amount_received|balance_due|transaction|receipt|payment_method)'
order by table_name,column_name;

-- D. Check that no payment-specific application table exists.
select table_name
from information_schema.tables
where table_schema='public' and table_type='BASE TABLE'
  and table_name ~* '(payment|transaction|receipt|invoice_payment)'
order by table_name;

-- E. Check table privileges for anon/authenticated. Expected: anon has none;
-- authenticated has SELECT only on the explicitly listed read surfaces and no DML.
select grantee, table_name,
       bool_or(privilege_type='SELECT') as can_select,
       bool_or(privilege_type='INSERT') as can_insert,
       bool_or(privilege_type='UPDATE') as can_update,
       bool_or(privilege_type='DELETE') as can_delete
from information_schema.role_table_grants
where table_schema='public'
  and table_name in ('profiles','business_profiles','qr_batches','qr_codes','registration_requests',
                     'orders','order_items','business_sites','admin_audit_logs')
  and grantee in ('anon','authenticated')
group by grantee,table_name
order by grantee,table_name;

-- F. List installed application triggers and policies.
select event_object_table as table_name, trigger_name, event_manipulation, action_timing
from information_schema.triggers
where trigger_schema='public'
  and event_object_table in ('profiles','business_profiles','qr_batches','qr_codes','registration_requests',
                             'orders','order_items','business_sites','admin_audit_logs')
order by event_object_table,trigger_name;

select tablename,policyname,cmd,roles
from pg_policies
where schemaname='public'
  and tablename in ('profiles','business_profiles','qr_batches','qr_codes','registration_requests',
                    'orders','order_items','business_sites','admin_audit_logs')
order by tablename,policyname;

-- G. Confirm core RPCs exist and show their execute grants.
select n.nspname as schema_name, p.proname as function_name,
       pg_get_function_identity_arguments(p.oid) as arguments,
       has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
       has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in (
 'admin_create_order','admin_create_qr_batch','admin_set_qr_asset','admin_transition_qr_batch',
 'admin_assign_basic_qr','admin_activate_basic_qr','admin_change_qr_state',
 'customer_submit_pro_request','customer_withdraw_pro_request','admin_review_pro_request',
 'customer_get_my_pro_requests','admin_list_pro_requests',
 'customer_update_business_profile','admin_assign_pro_qr','admin_activate_pro_qr',
 'admin_upgrade_basic_to_pro','admin_create_business_site','admin_transition_business_site',
 'admin_set_business_status','admin_update_basic_qr_destination','admin_set_order_fulfilment',
 'admin_set_business_google_review_url',
 'resolve_public_qr'
)
order by p.proname;

-- H. Public resolver smoke test: malformed ID must return not_found without exposing rows.
select public.resolve_public_qr('NOT-A-VALID-PUBLIC-ID') as malformed_id_result;
