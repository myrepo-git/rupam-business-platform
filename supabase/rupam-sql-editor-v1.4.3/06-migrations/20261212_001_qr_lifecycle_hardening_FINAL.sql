-- Rupam Business Platform — QR lifecycle hardening
-- Version: 2026-12-12 / migration 001
-- Status: FINAL CANDIDATE — complete hosted transactional dry-run passed on 2026-12-12.
-- Runtime branches and real QR/customer scan behaviour still require post-migration verification.
-- Scope: batch production/hold separation, closed-batch stock allocation, voided stock accounting,
-- QR lifecycle enforcement, Google review URL allowlist consistency, resolver hold semantics.
-- This migration intentionally does NOT create Storage buckets or change existing QR IDs/URLs.

begin;

-- 0. Fail early if this is not the expected database baseline.
do $$
begin
  if to_regclass('public.qr_batches') is null or to_regclass('public.qr_codes') is null
     or to_regclass('public.admin_audit_logs') is null then
    raise exception 'Expected Rupam Business Platform QR tables are missing; migration stopped';
  end if;
  if not exists (
    select 1 from pg_catalog.pg_attribute
    where attrelid='public.qr_batches'::regclass and attname='pre_quarantine_status' and not attisdropped
  ) then
    raise exception 'Expected pre_quarantine_status column is missing; inspect current schema before applying';
  end if;
  if not exists (
    select 1 from pg_catalog.pg_indexes
    where schemaname='public' and indexname='qr_codes_asset_path_unique_idx'
  ) then
    raise exception 'Expected unique QR asset-path index is missing; inspect current schema before applying';
  end if;
end;
$$;

-- 1. Add operational hold level, preserving existing quarantines as security holds.
alter table public.qr_batches add column if not exists hold_level text not null default 'none';
alter table public.qr_batches drop constraint if exists qr_batches_quarantine_origin;
alter table public.qr_batches drop constraint if exists qr_batches_hold_level_check;

update public.qr_batches
set status=pre_quarantine_status,
    hold_level='security'
where status='quarantined';

alter table public.qr_batches drop constraint if exists qr_batches_status_check;
alter table public.qr_batches
  add constraint qr_batches_status_check
  check (status in ('generated','quality_checked','print_approved','printed','closed'));
alter table public.qr_batches
  add constraint qr_batches_hold_level_check
  check (hold_level in ('none','inventory','security'));
alter table public.qr_batches drop column pre_quarantine_status;

-- A batch closed after all IDs were voided may correctly have no printed_at timestamp.
alter table public.qr_batches drop constraint if exists qr_batches_printed_timestamp;
alter table public.qr_batches
  add constraint qr_batches_printed_timestamp check (status <> 'printed' or printed_at is not null);



create or replace function private.guard_batch_insert_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  qr_count bigint;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'generated' then
      raise exception 'new QR batches must begin in generated state';
    end if;
    return new;
  end if;

  if new.batch_code is distinct from old.batch_code
     or new.planned_count is distinct from old.planned_count
     or new.generator_version is distinct from old.generator_version
     or new.created_by is distinct from old.created_by then
    raise exception 'batch identity and planned specification are immutable';
  end if;

  -- Production status is independent from operational hold level.
  -- A closed batch may still be placed on/released from a hold, but its
  -- production status and immutable specification cannot be changed.
  if old.status = 'closed' and new.status is distinct from old.status then
    raise exception 'closed batch production status is terminal';
  end if;

  if new.status is distinct from old.status then
    if not (
      (old.status='generated' and new.status='quality_checked')
      or (old.status='quality_checked' and new.status='print_approved')
      or (old.status='print_approved' and new.status='printed')
      or (old.status='printed' and new.status='closed')
      or (old.status='print_approved' and new.status='closed')
    ) then
      raise exception 'invalid batch production transition: % -> %', old.status, new.status;
    end if;
  end if;

  if new.status in ('quality_checked','print_approved','printed','closed') then
    select count(*) into qr_count from public.qr_codes q where q.batch_id = old.id;
    if qr_count <> old.planned_count then
      raise exception 'batch QR count % does not equal planned_count %', qr_count, old.planned_count;
    end if;
  end if;

  return new;
end;
$$;
revoke all on function private.guard_batch_insert_update() from public, anon, authenticated;


create or replace function private.guard_qr_insert_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  b public.qr_batches%rowtype;
  oi public.order_items%rowtype;
  v_customer uuid;
  n bigint;
begin
  if tg_op = 'INSERT' then
    select * into b from public.qr_batches where id = new.batch_id for update;
    if not found or b.status <> 'generated' or b.hold_level <> 'none' then
      raise exception 'QRs can only be inserted into an unheld generated batch';
    end if;
    select count(*) into n from public.qr_codes q where q.batch_id = new.batch_id;
    if n >= b.planned_count then raise exception 'batch planned_count exceeded'; end if;
    return new;
  end if;

  if new.public_id is distinct from old.public_id then raise exception 'public_id is immutable'; end if;
  if new.batch_id is distinct from old.batch_id then raise exception 'batch_id is immutable'; end if;
  if old.asset_path is not null and
     (new.asset_path is distinct from old.asset_path or new.asset_sha256 is distinct from old.asset_sha256) then
    raise exception 'registered QR master asset is immutable';
  end if;
  if old.asset_path is null and new.asset_path is not null and
     not (old.inventory_status='generated' and new.inventory_status='print_ready') then
    raise exception 'QR asset can only be registered during generated-to-print-ready transition';
  end if;
  if old.inventory_status = 'voided' or old.assignment_status = 'retired' then
    raise exception 'terminal QR identity cannot be changed';
  end if;

  if old.assignment_status in ('assigned','active','paused','retired') then
    if new.origin_order_id is distinct from old.origin_order_id
       or new.origin_order_item_id is distinct from old.origin_order_item_id then
      raise exception 'origin order references are immutable';
    end if;
  end if;

  -- A current-order reference may move only during the defined Basic-to-Pro upgrade.
  if (new.current_order_id,new.current_order_item_id) is distinct from
     (old.current_order_id,old.current_order_item_id) then
    if old.assignment_status='unassigned' and new.assignment_status='assigned' then
      if new.origin_order_id is distinct from new.current_order_id
         or new.origin_order_item_id is distinct from new.current_order_item_id then
        raise exception 'initial QR assignment must set matching origin and current order references';
      end if;
    elsif old.product_mode='basic' and new.product_mode='pro'
      and old.assignment_status='active' and new.assignment_status='active'
      and new.business_profile_id is not null and new.google_review_url is null then
      select * into oi from public.order_items
        where id=new.current_order_item_id and order_id=new.current_order_id;
      if not found or oi.product_code<>'BASIC_TO_PRO_UPGRADE' then
        raise exception 'current order item must be a Basic-to-Pro upgrade item';
      end if;
    else
      raise exception 'current order references may change only during initial assignment or Basic-to-Pro upgrade';
    end if;
  end if;

  if new.business_profile_id is distinct from old.business_profile_id then
    if not ((old.assignment_status='unassigned' and new.assignment_status='assigned'
             and new.product_mode='pro' and new.business_profile_id is not null)
         or (old.product_mode='basic' and new.product_mode='pro'
             and old.assignment_status='active' and new.assignment_status='active')) then
      raise exception 'business profile can only be linked during Pro assignment or Basic-to-Pro upgrade';
    end if;
  end if;

  if new.product_mode is distinct from old.product_mode
     and not ((old.assignment_status='unassigned' and new.assignment_status='assigned'
               and new.product_mode in ('basic','pro'))
       or (old.product_mode='basic' and new.product_mode='pro'
           and old.assignment_status='active' and new.assignment_status='active')) then
    raise exception 'product mode can change only during initial assignment or Basic-to-Pro upgrade';
  end if;

  if new.google_review_url is distinct from old.google_review_url then
    if not (
      (new.product_mode='basic' and new.assignment_status in ('active','paused')
       and new.google_review_url is not null and private.is_approved_google_review_url(new.google_review_url))
      or
      (old.product_mode='basic' and new.product_mode='pro' and new.google_review_url is null
       and (new.current_order_id,new.current_order_item_id) is distinct from
           (old.current_order_id,old.current_order_item_id))
    ) then
      raise exception 'Google review destination changes require a verified Basic destination or a Basic-to-Pro upgrade';
    end if;
  end if;

  if old.assignment_status='unassigned' and new.assignment_status='assigned' then
    select * into oi from public.order_items
      where id=new.current_order_item_id and order_id=new.current_order_id;
    if not found then raise exception 'assigned QR must reference an order item'; end if;
    if (new.product_mode='basic' and oi.product_code<>'BASIC_QR')
       or (new.product_mode='pro' and oi.product_code<>'SMART_QR_PRO') then
      raise exception 'QR product mode does not match the assigned order item';
    end if;
    if new.product_mode='pro' then
      select o.customer_user_id into v_customer from public.orders o where o.id=new.current_order_id;
      if v_customer is not null and not exists (
        select 1 from public.business_profiles bp
        where bp.id=new.business_profile_id and bp.owner_user_id=v_customer
      ) then raise exception 'Pro order customer must match business profile owner'; end if;
      -- Offline orders with no linked Auth customer are permitted only through the
      -- trusted RPC's explicit manual-identity-verification attestation.
    end if;
  end if;

  if new.assignment_status is distinct from old.assignment_status then
    if not (
      (old.assignment_status='unassigned' and new.assignment_status='assigned')
      or (old.assignment_status='assigned' and new.assignment_status in ('active','retired'))
      or (old.assignment_status='active' and new.assignment_status in ('paused','retired'))
      or (old.assignment_status='paused' and new.assignment_status in ('active','retired'))
    ) then
      raise exception 'invalid QR assignment transition: % -> %', old.assignment_status, new.assignment_status;
    end if;
  end if;

  if new.inventory_status is distinct from old.inventory_status then
    if not (
      (old.inventory_status='generated' and new.inventory_status in ('print_ready','voided'))
      or (old.inventory_status='print_ready' and new.inventory_status in ('printed','voided'))
      or (old.inventory_status='printed' and old.assignment_status='unassigned' and new.inventory_status='voided')
    ) then
      raise exception 'invalid QR inventory transition: % -> %', old.inventory_status, new.inventory_status;
    end if;
  end if;

  if old.assignment_status='unassigned' and new.assignment_status='assigned' then
    select * into b from public.qr_batches where id = old.batch_id for update;
    if not found or b.status not in ('printed','closed') or b.hold_level <> 'none' then
      raise exception 'QR batch is not available for allocation';
    end if;
  elsif (old.assignment_status='assigned' and new.assignment_status='active')
     or (old.assignment_status='paused' and new.assignment_status='active') then
    select * into b from public.qr_batches where id = old.batch_id for share;
    if not found or b.hold_level <> 'none' then
      raise exception 'QR activation or resume is blocked by the batch hold';
    end if;
  end if;

  return new;
end;
$$;
revoke all on function private.guard_qr_insert_update() from public, anon, authenticated;


create or replace function private.is_approved_google_review_url(p_url text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_url is not null
    and p_url = pg_catalog.btrim(p_url)
    and p_url !~ '[[:space:]]'
    and p_url ~* '^https://(g\.page|maps\.app\.goo\.gl|search\.google\.com|google\.com|www\.google\.com|maps\.google\.com)(/|\?|#).*$'
    and p_url !~* '^https://(g\.page|maps\.app\.goo\.gl|search\.google\.com|google\.com|www\.google\.com|maps\.google\.com)/url([/?#]|$)';
$$;
revoke all on function private.is_approved_google_review_url(text) from public, anon, authenticated;


create or replace function public.admin_set_qr_asset(
  p_operation_key uuid,
  p_qr_id uuid,
  p_asset_path text,
  p_asset_sha256 text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_active_admin();
  v_hash text;
  v_payload jsonb;
  v_existing jsonb;
  q public.qr_codes%rowtype;
  v_batch public.qr_batches%rowtype;
  v_batch_id uuid;
  v_result jsonb;
begin
  if nullif(btrim(p_asset_path),'') is null
     or p_asset_path is distinct from btrim(p_asset_path)
     or p_asset_sha256 is null
     or p_asset_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'valid unpadded asset path and SHA-256 are required';
  end if;
  v_payload := jsonb_build_object('qr_id',p_qr_id,'asset_path',p_asset_path,'asset_sha256',p_asset_sha256);
  v_hash := encode(extensions.digest(v_payload::text,'sha256'),'hex');
  v_existing := private.idempotency_result(p_operation_key,v_actor,'qr.asset_set',v_hash);
  if v_existing is not null then return v_existing; end if;

  select batch_id into v_batch_id from public.qr_codes where id=p_qr_id;
  if v_batch_id is null then raise exception 'QR not found'; end if;
  select * into v_batch from public.qr_batches where id=v_batch_id for update;
  if not found or v_batch.status <> 'generated' or v_batch.hold_level <> 'none' then
    raise exception 'QR batch is not open for asset generation';
  end if;
  select * into q from public.qr_codes where id=p_qr_id for update;
  if not found or q.batch_id <> v_batch_id or q.inventory_status <> 'generated' or q.assignment_status <> 'unassigned' then
    raise exception 'only generated, unassigned QR records can receive assets';
  end if;
  update public.qr_codes set asset_path=p_asset_path,asset_sha256=p_asset_sha256,
    inventory_status='print_ready' where id=p_qr_id;
  v_result := jsonb_build_object('qr_id',p_qr_id,'inventory_status','print_ready');
  perform private.write_audit(p_operation_key,v_hash,v_actor,'qr.asset_set','qr_code',p_qr_id,
    to_jsonb(q),v_result,v_result,null);
  return v_result;
end;
$$;
revoke all on function public.admin_set_qr_asset(uuid,uuid,text,text) from public, anon;
grant execute on function public.admin_set_qr_asset(uuid,uuid,text,text) to authenticated;


create or replace function public.admin_transition_qr_batch(
  p_operation_key uuid,
  p_batch_id uuid,
  p_action text,
  p_manifest_path text default null,
  p_manifest_sha256 text default null,
  p_external_checks_confirmed boolean default false,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_active_admin();
  b public.qr_batches%rowtype;
  v_hash text;
  v_payload jsonb;
  v_existing jsonb;
  v_next text;
  v_hold text;
  v_count bigint;
  v_ready bigint;
  v_ready_missing_assets bigint;
  v_printed bigint;
  v_voided bigint;
  v_result jsonb;
begin
  if p_action is null or p_action not in (
    'quality_check','approve_print','mark_printed','close',
    'set_inventory_hold','set_security_hold','release_hold'
  ) then
    raise exception 'unsupported batch action';
  end if;
  if p_action in ('set_inventory_hold','set_security_hold','release_hold')
     and nullif(btrim(p_reason),'') is null then
    raise exception 'a reason is required for batch hold changes';
  end if;

  v_payload := jsonb_build_object('batch_id',p_batch_id,'action',p_action,
    'manifest_path',p_manifest_path,'manifest_sha256',p_manifest_sha256,
    'external_checks_confirmed',p_external_checks_confirmed,'reason',p_reason);
  v_hash := encode(extensions.digest(v_payload::text,'sha256'),'hex');
  v_existing := private.idempotency_result(p_operation_key,v_actor,'qr_batch.'||p_action,v_hash);
  if v_existing is not null then return v_existing; end if;

  select * into b from public.qr_batches where id=p_batch_id for update;
  if not found then raise exception 'batch not found'; end if;

  select count(*) into v_count from public.qr_codes where batch_id=p_batch_id;
  select count(*) into v_ready from public.qr_codes
    where batch_id=p_batch_id and inventory_status='print_ready';
  select count(*) into v_ready_missing_assets from public.qr_codes
    where batch_id=p_batch_id
      and inventory_status='print_ready'
      and (asset_path is null or asset_sha256 is null);
  select count(*) into v_printed from public.qr_codes
    where batch_id=p_batch_id and inventory_status='printed';
  select count(*) into v_voided from public.qr_codes
    where batch_id=p_batch_id and inventory_status='voided';

  case p_action
    when 'quality_check' then
      if b.status <> 'generated' or b.hold_level <> 'none'
         or v_count <> b.planned_count or v_ready + v_voided <> b.planned_count
         or v_ready_missing_assets <> 0
         or nullif(btrim(p_manifest_path),'') is null
         or p_manifest_path is distinct from btrim(p_manifest_path)
         or p_manifest_path ~ '[[:space:]]'
         or p_manifest_sha256 is null or p_manifest_sha256 !~ '^[0-9a-f]{64}$'
         or p_external_checks_confirmed is distinct from true then
        raise exception 'QC requires every QR accounted for as print-ready or voided, verified assets for usable QR records, manifest evidence and external QA confirmation';
      end if;
      v_next := 'quality_checked';
      update public.qr_batches set status=v_next,manifest_path=p_manifest_path,
        manifest_sha256=p_manifest_sha256,quality_checked_by=v_actor,
        quality_checked_at=now() where id=p_batch_id;

    when 'approve_print' then
      if b.status <> 'quality_checked' or b.hold_level <> 'none' then
        raise exception 'batch must pass QC and have no active hold before print approval';
      end if;
      v_next := 'print_approved';
      update public.qr_batches set status=v_next,print_approved_by=v_actor,
        print_approved_at=now() where id=p_batch_id;

    when 'mark_printed' then
      if b.status <> 'print_approved' or b.hold_level <> 'none'
         or v_ready = 0 or v_ready + v_voided <> b.planned_count
         or p_external_checks_confirmed is distinct from true then
        raise exception 'physical print completion requires approved batch, at least one usable QR, all remaining QR accounted for and operator confirmation';
      end if;
      v_next := 'printed';
      update public.qr_batches set status=v_next,printed_at=now() where id=p_batch_id;
      update public.qr_codes set inventory_status='printed'
        where batch_id=p_batch_id and inventory_status='print_ready';

    when 'close' then
      if b.hold_level <> 'none' or v_count <> b.planned_count then
        raise exception 'batch cannot close while held or while QR inventory count is incomplete';
      end if;
      if b.status='printed' then
        if v_printed + v_voided <> b.planned_count then
          raise exception 'all batch identities must be printed or voided before closure';
        end if;
      elsif b.status='print_approved' then
        if v_voided <> b.planned_count then
          raise exception 'an unprinted batch can close only when every identity has been voided';
        end if;
      else
        raise exception 'batch must be printed or fully voided after print approval before closure';
      end if;
      v_next := 'closed';
      update public.qr_batches set status=v_next,closed_at=now() where id=p_batch_id;

    when 'set_inventory_hold' then
      if b.hold_level <> 'none' then raise exception 'release the current hold before setting another hold'; end if;
      v_next := b.status;
      v_hold := 'inventory';
      update public.qr_batches set hold_level=v_hold where id=p_batch_id;

    when 'set_security_hold' then
      if b.hold_level='security' then raise exception 'security hold is already active'; end if;
      v_next := b.status;
      v_hold := 'security';
      update public.qr_batches set hold_level=v_hold where id=p_batch_id;

    when 'release_hold' then
      if b.hold_level='none' then raise exception 'batch has no active hold'; end if;
      v_next := b.status;
      v_hold := 'none';
      update public.qr_batches set hold_level=v_hold where id=p_batch_id;
  end case;

  select hold_level into v_hold from public.qr_batches where id=p_batch_id;
  select count(*) into v_printed from public.qr_codes
    where batch_id=p_batch_id and inventory_status='printed';
  select count(*) into v_voided from public.qr_codes
    where batch_id=p_batch_id and inventory_status='voided';
  v_result := jsonb_build_object('batch_id',p_batch_id,'status',v_next,
    'hold_level',v_hold,'qr_count',v_count,'printed_count',v_printed,'voided_count',v_voided);
  perform private.write_audit(p_operation_key,v_hash,v_actor,'qr_batch.'||p_action,
    'qr_batch',p_batch_id,to_jsonb(b),v_result,v_result,p_reason);
  return v_result;
end;
$$;
revoke all on function public.admin_transition_qr_batch(uuid,uuid,text,text,text,boolean,text) from public, anon;
grant execute on function public.admin_transition_qr_batch(uuid,uuid,text,text,text,boolean,text) to authenticated;


create or replace function public.admin_assign_basic_qr(
  p_operation_key uuid,
  p_qr_id uuid,
  p_order_id uuid,
  p_order_item_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_active_admin();
  oi public.order_items%rowtype;
  q public.qr_codes%rowtype;
  v_batch_id uuid;
  v_alloc bigint;
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_result jsonb;
begin
  v_payload := jsonb_build_object('qr_id',p_qr_id,'order_id',p_order_id,'order_item_id',p_order_item_id);
  v_hash := encode(extensions.digest(v_payload::text,'sha256'),'hex');
  v_existing := private.idempotency_result(p_operation_key,v_actor,'qr.assign_basic',v_hash);
  if v_existing is not null then return v_existing; end if;

  -- This operation locks the order item, then the QR batch, then the QR row (when needed).
  select * into oi from public.order_items where id=p_order_item_id and order_id=p_order_id for update;
  if not found or oi.product_code <> 'BASIC_QR' then raise exception 'order item must be a BASIC_QR item in the specified order'; end if;
  select count(*) into v_alloc from public.qr_codes where current_order_item_id=p_order_item_id;
  if v_alloc >= oi.quantity then raise exception 'purchased QR quantity is fully allocated'; end if;

  -- Lock batch before QR row to match batch-transition lock ordering.
  select batch_id into v_batch_id from public.qr_codes where id=p_qr_id;
  if v_batch_id is null then raise exception 'QR not found'; end if;
  perform 1 from public.qr_batches where id=v_batch_id and status in ('printed','closed') and hold_level='none' for update;
  if not found then raise exception 'QR batch must be printed or production-closed and have no hold'; end if;

  select * into q from public.qr_codes where id=p_qr_id for update;
  if not found or q.inventory_status <> 'printed' or q.assignment_status <> 'unassigned' then
    raise exception 'QR must be printed and unassigned';
  end if;
  if not exists (select 1 from public.qr_batches b where b.id=q.batch_id and b.status in ('printed','closed') and b.hold_level='none') then
    raise exception 'QR batch is not available for allocation';
  end if;

  update public.qr_codes set assignment_status='assigned',product_mode='basic',
    origin_order_id=p_order_id,origin_order_item_id=p_order_item_id,
    current_order_id=p_order_id,current_order_item_id=p_order_item_id,assigned_at=now()
    where id=p_qr_id;

  v_result := jsonb_build_object('qr_id',p_qr_id,'assignment_status','assigned','product_mode','basic');
  perform private.write_audit(p_operation_key,v_hash,v_actor,'qr.assign_basic','qr_code',p_qr_id,
    to_jsonb(q),v_result,v_result,null);
  return v_result;
end;
$$;
revoke all on function public.admin_assign_basic_qr(uuid,uuid,uuid,uuid) from public, anon;
grant execute on function public.admin_assign_basic_qr(uuid,uuid,uuid,uuid) to authenticated;


create or replace function public.admin_assign_pro_qr(
  p_operation_key uuid,
  p_qr_id uuid,
  p_order_id uuid,
  p_order_item_id uuid,
  p_business_profile_id uuid,
  p_manual_identity_verified boolean default false,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_active_admin();
  oi public.order_items%rowtype;
  bp public.business_profiles%rowtype;
  q public.qr_codes%rowtype;
  v_batch_id uuid;
  v_alloc bigint;
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_result jsonb;
begin
  v_payload := jsonb_build_object('qr_id',p_qr_id,'order_id',p_order_id,'order_item_id',p_order_item_id,
    'business_profile_id',p_business_profile_id,
    'manual_identity_verified',p_manual_identity_verified,'reason',p_reason);
  v_hash := encode(extensions.digest(v_payload::text,'sha256'),'hex');
  v_existing := private.idempotency_result(p_operation_key,v_actor,'qr.assign_pro',v_hash);
  if v_existing is not null then return v_existing; end if;

  select * into oi from public.order_items where id=p_order_item_id and order_id=p_order_id for update;
  if not found or oi.product_code <> 'SMART_QR_PRO' then raise exception 'order item must be SMART_QR_PRO'; end if;
  select count(*) into v_alloc from public.qr_codes where current_order_item_id=p_order_item_id;
  if v_alloc >= oi.quantity then raise exception 'purchased Pro QR quantity is fully allocated'; end if;
  -- Lock batch before QR row to match batch-transition lock ordering.
  select batch_id into v_batch_id from public.qr_codes where id=p_qr_id;
  if v_batch_id is null then raise exception 'QR not found'; end if;
  perform 1 from public.qr_batches where id=v_batch_id and status in ('printed','closed') and hold_level='none' for update;
  if not found then raise exception 'QR batch must be printed or production-closed and have no hold'; end if;
  select * into bp from public.business_profiles where id=p_business_profile_id for update;
  if not found then raise exception 'business profile not found'; end if;
  if (select customer_user_id from public.orders where id=p_order_id) is null then
    if p_manual_identity_verified is distinct from true or nullif(btrim(p_reason),'') is null then
      raise exception 'offline Pro customer requires manual identity verification and reason';
    end if;
  elsif (select customer_user_id from public.orders where id=p_order_id) is distinct from bp.owner_user_id then
    raise exception 'Pro order customer must match business profile owner';
  elsif bp.owner_user_id is null then
    raise exception 'business profile owner is required';
  end if;
  select * into q from public.qr_codes where id=p_qr_id for update;
  if not found or q.inventory_status <> 'printed' or q.assignment_status <> 'unassigned' then
    raise exception 'QR must be printed and unassigned';
  end if;
  if not exists (select 1 from public.qr_batches b where b.id=q.batch_id and b.status in ('printed','closed') and b.hold_level='none') then
    raise exception 'QR batch is not available for allocation';
  end if;
  update public.qr_codes set assignment_status='assigned',product_mode='pro',
    business_profile_id=p_business_profile_id,origin_order_id=p_order_id,origin_order_item_id=p_order_item_id,
    current_order_id=p_order_id,current_order_item_id=p_order_item_id,assigned_at=now()
  where id=p_qr_id;
  v_result := jsonb_build_object('qr_id',p_qr_id,'assignment_status','assigned','product_mode','pro',
    'business_profile_id',p_business_profile_id,
    'manual_identity_verified',p_manual_identity_verified,'reason',p_reason);
  perform private.write_audit(p_operation_key,v_hash,v_actor,'qr.assign_pro','qr_code',p_qr_id,to_jsonb(q),v_result,v_result,p_reason);
  return v_result;
end;
$$;
revoke all on function public.admin_assign_pro_qr(uuid,uuid,uuid,uuid,uuid,boolean,text) from public, anon;
grant execute on function public.admin_assign_pro_qr(uuid,uuid,uuid,uuid,uuid,boolean,text) to authenticated;


create or replace function public.admin_activate_basic_qr(
  p_operation_key uuid,
  p_qr_id uuid,
  p_google_review_url text,
  p_manually_opened_and_verified boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_active_admin();
  q public.qr_codes%rowtype;
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_result jsonb;
begin
  if not private.is_approved_google_review_url(p_google_review_url)
     or p_manually_opened_and_verified is distinct from true then
    raise exception 'HTTPS destination and explicit manual verification are required';
  end if;
  v_payload := jsonb_build_object('qr_id',p_qr_id,'google_review_url',p_google_review_url,
    'manually_opened_and_verified',p_manually_opened_and_verified);
  v_hash := encode(extensions.digest(v_payload::text,'sha256'),'hex');
  v_existing := private.idempotency_result(p_operation_key,v_actor,'qr.activate_basic',v_hash);
  if v_existing is not null then return v_existing; end if;

  select * into q from public.qr_codes where id=p_qr_id for update;
  if not found or q.product_mode <> 'basic' or q.assignment_status <> 'assigned' then
    raise exception 'QR must be an assigned Basic QR';
  end if;
  update public.qr_codes set assignment_status='active',google_review_url=p_google_review_url,
    activated_at=now() where id=p_qr_id;
  v_result := jsonb_build_object('qr_id',p_qr_id,'assignment_status','active','product_mode','basic');
  perform private.write_audit(p_operation_key,v_hash,v_actor,'qr.activate_basic','qr_code',p_qr_id,
    to_jsonb(q),v_result,v_result,'Admin confirmed manual destination verification');
  return v_result;
end;
$$;
revoke all on function public.admin_activate_basic_qr(uuid,uuid,text,boolean) from public, anon;
grant execute on function public.admin_activate_basic_qr(uuid,uuid,text,boolean) to authenticated;


create or replace function public.admin_update_basic_qr_destination(
  p_operation_key uuid,
  p_qr_id uuid,
  p_google_review_url text,
  p_manually_opened_and_verified boolean,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_active_admin();
  q public.qr_codes%rowtype;
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_result jsonb;
begin
  if not private.is_approved_google_review_url(p_google_review_url)
     or p_manually_opened_and_verified is distinct from true then
    raise exception 'HTTPS URL and manual verification confirmation are required';
  end if;
  if nullif(btrim(p_reason),'') is null then raise exception 'destination change reason is required'; end if;
  v_payload := jsonb_build_object('qr_id',p_qr_id,'google_review_url',p_google_review_url,
    'manually_opened_and_verified',p_manually_opened_and_verified,'reason',p_reason);
  v_hash := encode(extensions.digest(v_payload::text,'sha256'),'hex');
  v_existing := private.idempotency_result(p_operation_key,v_actor,'qr.basic_destination_change',v_hash);
  if v_existing is not null then return v_existing; end if;
  select * into q from public.qr_codes where id=p_qr_id for update;
  if not found or q.product_mode<>'basic' or q.assignment_status not in ('active','paused') then
    raise exception 'destination can only be changed on an active or paused Basic QR';
  end if;
  update public.qr_codes set google_review_url=p_google_review_url where id=p_qr_id;
  v_result := jsonb_build_object('qr_id',p_qr_id,'destination_updated',true);
  perform private.write_audit(p_operation_key,v_hash,v_actor,'qr.basic_destination_change','qr_code',p_qr_id,
    to_jsonb(q),v_result,v_result,p_reason);
  return v_result;
end;
$$;
revoke all on function public.admin_update_basic_qr_destination(uuid,uuid,text,boolean,text) from public, anon;
grant execute on function public.admin_update_basic_qr_destination(uuid,uuid,text,boolean,text) to authenticated;


create or replace function public.admin_set_business_google_review_url(
  p_operation_key uuid,
  p_business_profile_id uuid,
  p_google_review_url text,
  p_manually_opened_and_verified boolean,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_active_admin();
  bp public.business_profiles%rowtype;
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_result jsonb;
begin
  if not private.is_approved_google_review_url(p_google_review_url)
     or p_manually_opened_and_verified is distinct from true then
    raise exception 'HTTPS URL and explicit manual verification are required';
  end if;
  if nullif(btrim(p_reason),'') is null then raise exception 'verification reason is required'; end if;
  v_payload := jsonb_build_object('business_profile_id',p_business_profile_id,
    'google_review_url',p_google_review_url,'manually_opened_and_verified',p_manually_opened_and_verified,'reason',p_reason);
  v_hash := encode(extensions.digest(v_payload::text,'sha256'),'hex');
  v_existing := private.idempotency_result(p_operation_key,v_actor,'business_profile.google_review_url',v_hash);
  if v_existing is not null then return v_existing; end if;
  select * into bp from public.business_profiles where id=p_business_profile_id for update;
  if not found or bp.business_status='retired' then raise exception 'business profile not found or retired'; end if;
  update public.business_profiles set google_review_url=p_google_review_url where id=p_business_profile_id;
  v_result := jsonb_build_object('business_profile_id',p_business_profile_id,'google_review_url_verified',true);
  perform private.write_audit(p_operation_key,v_hash,v_actor,'business_profile.google_review_url',
    'business_profile',p_business_profile_id,to_jsonb(bp),v_result,v_result,p_reason);
  return v_result;
end;
$$;
revoke all on function public.admin_set_business_google_review_url(uuid,uuid,text,boolean,text) from public, anon;
grant execute on function public.admin_set_business_google_review_url(uuid,uuid,text,boolean,text) to authenticated;


create or replace function public.resolve_public_qr(p_public_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  q public.qr_codes%rowtype;
  b public.qr_batches%rowtype;
  bp public.business_profiles%rowtype;
begin
  if p_public_id is null or p_public_id !~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$' then
    return jsonb_build_object('status','not_found');
  end if;

  select * into q from public.qr_codes where public_id=p_public_id;
  if not found then return jsonb_build_object('status','not_found'); end if;

  select * into b from public.qr_batches where id=q.batch_id;
  if not found then return jsonb_build_object('status','inactive'); end if;

  if q.inventory_status='voided' or q.assignment_status='retired' then
    return jsonb_build_object('status','inactive');
  end if;

  -- A security hold disables the entire batch. An inventory hold does not
  -- interrupt existing active customer QR scans.
  if b.hold_level='security' then
    return jsonb_build_object('status','inactive');
  end if;

  if q.assignment_status='paused' then
    return jsonb_build_object('status','paused');
  end if;

  if q.assignment_status<>'active' or q.inventory_status<>'printed' then
    return jsonb_build_object('status','inactive');
  end if;

  if q.product_mode='basic' then
    if q.google_review_url is null then return jsonb_build_object('status','inactive'); end if;
    return jsonb_build_object('status','active_basic','destination',q.google_review_url);
  elsif q.product_mode='pro' then
    select * into bp from public.business_profiles
      where id=q.business_profile_id and business_status='active';
    if not found then return jsonb_build_object('status','inactive'); end if;
    return jsonb_build_object(
      'status','active_pro',
      'business',jsonb_build_object(
        'business_name',bp.business_name,
        'description',bp.description,
        'logo_path',bp.logo_path,
        'phone',bp.phone,
        'whatsapp_number',bp.whatsapp_number,
        'address',bp.address,
        'maps_url',bp.maps_url,
        'google_review_url',bp.google_review_url,
        'website_url',bp.website_url,
        'social_links',bp.social_links
      )
    );
  end if;

  return jsonb_build_object('status','inactive');
end;
$$;
revoke all on function public.resolve_public_qr(text) from public;
grant execute on function public.resolve_public_qr(text) to anon, authenticated;



-- 2. Post-migration invariant checks; any failure aborts the transaction.
do $$
begin
  if exists (select 1 from public.qr_batches where status='quarantined') then
    raise exception 'Legacy quarantined batch status remains after migration';
  end if;
  if exists (select 1 from public.qr_batches where hold_level not in ('none','inventory','security')) then
    raise exception 'Invalid QR batch hold level after migration';
  end if;
  if exists (
    select 1 from public.qr_batches b
    where b.status in ('printed','closed')
      and (select count(*) from public.qr_codes q where q.batch_id=b.id) <> b.planned_count
  ) then
    raise exception 'A printed/closed batch has an incomplete QR record count';
  end if;
end;
$$;

commit;

-- Verification queries (run separately after successful commit):
-- select status, hold_level, count(*) from public.qr_batches group by status, hold_level order by status, hold_level;
-- select inventory_status, assignment_status, count(*) from public.qr_codes group by 1,2 order by 1,2;
-- select indexname, indexdef from pg_catalog.pg_indexes where schemaname='public' and indexname='qr_codes_asset_path_unique_idx';
-- select proname, pg_get_function_identity_arguments(p.oid), prosecdef, proconfig
-- from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
-- where n.nspname in ('public','private') and proname in
-- ('admin_transition_qr_batch','admin_assign_basic_qr','admin_assign_pro_qr','admin_activate_basic_qr','resolve_public_qr');
