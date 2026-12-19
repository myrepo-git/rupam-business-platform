
-- ============================================================
-- RBP Migration 007
-- Customer-editable Google Review URL and Pro activation guard
--
-- Requires the live Migration 006 baseline.
-- Run once, after reviewing the migration.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. Guard against an unexpected database baseline.
-- ------------------------------------------------------------

do $preflight$
begin
  if to_regprocedure(
    'public.customer_update_business_profile(uuid,uuid,text,text,text,text,text,text,text,text,jsonb)'
  ) is null then
    raise exception 'Expected original customer_update_business_profile signature was not found';
  end if;

  if to_regprocedure(
    'public.admin_activate_pro_qr_atomic(uuid,uuid,boolean)'
  ) is null then
    raise exception 'Expected admin_activate_pro_qr_atomic function was not found';
  end if;

  if to_regprocedure(
    'private.is_approved_google_review_url(text)'
  ) is null then
    raise exception 'Expected Google Review URL validator was not found';
  end if;

  if to_regprocedure(
    'public.customer_update_business_profile(uuid,uuid,text,text,text,text,text,text,text,text,text,jsonb)'
  ) is not null then
    raise exception 'New customer profile RPC signature already exists; inspect database before proceeding';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'business_profiles'
      and column_name = 'google_review_url'
      and data_type = 'text'
  ) then
    raise exception 'Expected business_profiles.google_review_url text column was not found';
  end if;
end;
$preflight$;


-- ------------------------------------------------------------
-- 2. Replace the customer profile update RPC.
--
-- Existing authorization, ownership, idempotency and audit
-- behavior is retained.
--
-- p_logo_path is retained for API compatibility with the
-- existing database structure. The customer UI will not expose
-- logo-path editing in V1.
-- ------------------------------------------------------------

drop function public.customer_update_business_profile(
  uuid,
  uuid,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  jsonb
);

create function public.customer_update_business_profile(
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
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  bp public.business_profiles%rowtype;
  v_google_review_url text;
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_result jsonb;
begin
  if v_actor is null then
    raise exception 'authentication required'
      using errcode = '28000';
  end if;

  if not exists (
    select 1
    from public.profiles p
    where p.id = v_actor
      and p.role = 'customer'
      and p.account_status = 'active'
  ) then
    raise exception 'active customer account required'
      using errcode = '42501';
  end if;

  v_google_review_url := nullif(btrim(p_google_review_url), '');

  if v_google_review_url is not null
     and not private.is_approved_google_review_url(v_google_review_url) then
    raise exception 'Google Review URL must use an approved HTTPS Google destination';
  end if;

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

  if v_existing is not null then
    return v_existing;
  end if;

  select *
  into bp
  from public.business_profiles
  where id = p_business_profile_id
    and owner_user_id = v_actor
  for update;

  if not found then
    raise exception 'business profile not found or not owned by caller';
  end if;

  if bp.business_status = 'retired' then
    raise exception 'retired business profile cannot be edited';
  end if;

  if nullif(btrim(p_business_name), '') is null then
    raise exception 'business name is required';
  end if;

  if p_maps_url is not null and p_maps_url !~* '^https://' then
    raise exception 'Maps URL must use HTTPS';
  end if;

  if p_website_url is not null and p_website_url !~* '^https://' then
    raise exception 'website URL must use HTTPS';
  end if;

  if p_social_links is not null
     and jsonb_typeof(p_social_links) <> 'object' then
    raise exception 'social links must be an object';
  end if;

  update public.business_profiles
  set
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
  where id = p_business_profile_id;

  v_result := jsonb_build_object(
    'business_profile_id', p_business_profile_id,
    'updated', true
  );

  perform private.write_audit(
    p_operation_key,
    v_hash,
    v_actor,
    'business_profile.customer_update',
    'business_profile',
    p_business_profile_id,
    to_jsonb(bp),
    v_result,
    v_result,
    null
  );

  return v_result;
end;
$$;

revoke all on function public.customer_update_business_profile(
  uuid, uuid,
  text, text, text, text, text, text, text, text, text,
  jsonb
) from public, anon;

grant execute on function public.customer_update_business_profile(
  uuid, uuid,
  text, text, text, text, text, text, text, text, text,
  jsonb
) to authenticated;


-- ------------------------------------------------------------
-- 3. Require a valid Google Review URL before Pro activation.
--
-- This retains the existing Migration 006 activation logic.
-- The only functional change is that the URL is now mandatory.
-- ------------------------------------------------------------

create or replace function public.admin_activate_pro_qr_atomic(
  p_operation_key uuid,
  p_qr_id uuid,
  p_public_page_verified boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_active_admin();
  v_batch_id uuid;
  b public.qr_batches%rowtype;
  q public.qr_codes%rowtype;
  q_after public.qr_codes%rowtype;
  bp public.business_profiles%rowtype;
  bp_after public.business_profiles%rowtype;
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_result jsonb;
  v_before jsonb;
  v_after jsonb;
  v_profile_id uuid;
begin
  if p_public_page_verified is distinct from true then
    raise exception 'public Pro page readiness must be confirmed';
  end if;

  v_payload := jsonb_build_object(
    'qr_id', p_qr_id,
    'public_page_verified', true
  );

  v_hash := encode(
    extensions.digest(v_payload::text, 'sha256'),
    'hex'
  );

  v_existing := private.idempotency_result(
    p_operation_key,
    v_actor,
    'qr.activate_pro_atomic',
    v_hash
  );

  if v_existing is not null then
    return v_existing;
  end if;

  select business_profile_id
  into v_profile_id
  from public.qr_codes
  where id = p_qr_id;

  if v_profile_id is null then
    raise exception 'Pro QR or linked business profile not found';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_profile_id::text, 0)
  );

  select batch_id
  into v_batch_id
  from public.qr_codes
  where id = p_qr_id;

  if v_batch_id is null then
    raise exception 'QR not found';
  end if;

  -- Preserve existing lock order: batch -> QR -> profile.
  select *
  into b
  from public.qr_batches
  where id = v_batch_id
  for update;

  if not found
     or b.status not in ('print_approved', 'printed', 'closed')
     or b.hold_level <> 'none'
     or b.is_test then
    raise exception 'Pro QR batch is held, test-only or otherwise unavailable';
  end if;

  select *
  into q
  from public.qr_codes
  where id = p_qr_id
  for update;

  if not found
     or q.batch_id <> v_batch_id
     or q.inventory_status <> 'printed'
     or q.assignment_status not in ('assigned', 'paused')
     or q.product_mode <> 'pro'
     or q.business_profile_id is null
     or q.business_profile_id <> v_profile_id then
    raise exception 'QR must be a printed Pro QR assigned to the specified business profile';
  end if;

  select *
  into bp
  from public.business_profiles
  where id = q.business_profile_id
  for update;

  if not found
     or bp.owner_user_id is null
     or not (
       (q.assignment_status = 'assigned' and bp.business_status = 'draft')
       or (q.assignment_status = 'paused' and bp.business_status = 'paused')
     ) then
    raise exception 'Pro QR and business profile must be in matching draft-assigned or paused states';
  end if;

  if nullif(btrim(bp.business_name), '') is null then
    raise exception 'business name is required before Pro activation';
  end if;

  -- Migration 007 change: Google Review URL is mandatory.
  if bp.google_review_url is null
     or not private.is_approved_google_review_url(bp.google_review_url) then
    raise exception 'a valid Google Review URL is required before Pro activation';
  end if;

  if bp.maps_url is not null and bp.maps_url !~* '^https://' then
    raise exception 'Maps URL must use HTTPS';
  end if;

  if bp.website_url is not null and bp.website_url !~* '^https://' then
    raise exception 'business website URL must use HTTPS';
  end if;

  if bp.social_links is not null
     and jsonb_typeof(bp.social_links) <> 'object' then
    raise exception 'social links must be a JSON object';
  end if;

  if not exists (
    select 1
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.id = bp.owner_user_id
      and p.role = 'customer'
      and p.account_status = 'active'
      and u.email_confirmed_at is not null
  ) then
    raise exception 'Pro profile owner must be an active customer with confirmed email';
  end if;

  if not exists (
    select 1
    from public.registration_requests r
    where r.requester_user_id = bp.owner_user_id
      and r.request_status = 'approved'
  ) then
    raise exception 'Pro customer registration request must be approved';
  end if;

  v_before := jsonb_build_object(
    'qr_code', to_jsonb(q),
    'business_profile', to_jsonb(bp)
  );

  -- Both updates remain in the same transaction.
  update public.business_profiles
  set business_status = 'active'
  where id = bp.id;

  update public.qr_codes
  set
    assignment_status = 'active',
    activated_at = coalesce(activated_at, now()),
    paused_at = null
  where id = q.id;

  select *
  into q_after
  from public.qr_codes
  where id = q.id;

  select *
  into bp_after
  from public.business_profiles
  where id = bp.id;

  v_after := jsonb_build_object(
    'qr_code', to_jsonb(q_after),
    'business_profile', to_jsonb(bp_after)
  );

  v_result := jsonb_build_object(
    'qr_id', q.id,
    'business_profile_id', bp.id,
    'assignment_status', 'active',
    'business_status', 'active',
    'product_mode', 'pro'
  );

  perform private.write_audit(
    p_operation_key,
    v_hash,
    v_actor,
    'qr.activate_pro_atomic',
    'qr_code',
    q.id,
    v_before,
    v_after,
    v_result,
    'Admin confirmed public Pro page readiness; profile and QR activated atomically'
  );

  return v_result;
end;
$$;

revoke all on function public.admin_activate_pro_qr_atomic(
  uuid, uuid, boolean
) from public, anon;

grant execute on function public.admin_activate_pro_qr_atomic(
  uuid, uuid, boolean
) to authenticated;

commit;
