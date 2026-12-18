-- RBP Migration 006: Direct QR workflows and partial printing
-- Based on live Supabase preflight results collected 2026-12-18.
-- Adds no order records and preserves all legacy order columns/functions/data.
-- Execute only after taking and verifying a PostgreSQL backup.

begin;

-- -----------------------------------------------------------------------------
-- 1. Minimal schema additions
-- -----------------------------------------------------------------------------

alter table public.qr_batches
  add column if not exists is_test boolean not null default false;

-- Permanently identify the known test batch. Do not convert it to commercial stock.
do $$
declare
  v_rows bigint;
begin
  update public.qr_batches
  set is_test = true
  where batch_code = 'RBP-TEST-2026-001';
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'expected exactly one RBP-TEST-2026-001 batch; updated % rows', v_rows;
  end if;
end;
$$;

alter table public.qr_codes
  add column if not exists basic_business_name text,
  add column if not exists basic_business_phone text;

-- Replace the state matrix so direct assignments may have both order references
-- NULL, while legacy order-linked records remain valid.
alter table public.qr_codes
  drop constraint if exists qr_codes_state_combination;

alter table public.qr_codes
  add constraint qr_codes_state_combination check (
    (
      inventory_status = 'generated'
      and assignment_status = 'unassigned'
      and product_mode is null
      and business_profile_id is null
      and basic_business_name is null
      and basic_business_phone is null
      and origin_order_id is null
      and current_order_id is null
      and google_review_url is null
      and assigned_at is null and activated_at is null
      and paused_at is null and retired_at is null and voided_at is null
    )
    or
    (
      inventory_status = 'print_ready'
      and assignment_status = 'unassigned'
      and product_mode is null
      and business_profile_id is null
      and basic_business_name is null
      and basic_business_phone is null
      and origin_order_id is null
      and current_order_id is null
      and google_review_url is null
      and assigned_at is null and activated_at is null
      and paused_at is null and retired_at is null and voided_at is null
      and asset_path is not null and asset_sha256 is not null
    )
    or
    (
      inventory_status = 'printed'
      and assignment_status = 'unassigned'
      and product_mode is null
      and business_profile_id is null
      and basic_business_name is null
      and basic_business_phone is null
      and origin_order_id is null
      and current_order_id is null
      and google_review_url is null
      and assigned_at is null and activated_at is null
      and paused_at is null and retired_at is null and voided_at is null
    )
    or
    (
      inventory_status = 'printed'
      and assignment_status = 'assigned'
      and product_mode = 'basic'
      and business_profile_id is null
      and (basic_business_name is not null or origin_order_id is not null)
      and google_review_url is null
      and ((origin_order_id is null and current_order_id is null)
        or (origin_order_id is not null and current_order_id is not null))
      and assigned_at is not null and activated_at is null
      and paused_at is null and retired_at is null and voided_at is null
    )
    or
    (
      inventory_status = 'printed'
      and assignment_status = 'assigned'
      and product_mode = 'pro'
      and business_profile_id is not null
      and basic_business_name is null and basic_business_phone is null
      and google_review_url is null
      and ((origin_order_id is null and current_order_id is null)
        or (origin_order_id is not null and current_order_id is not null))
      and assigned_at is not null and activated_at is null
      and paused_at is null and retired_at is null and voided_at is null
    )
    or
    (
      inventory_status = 'printed'
      and assignment_status = 'active'
      and product_mode = 'basic'
      and business_profile_id is null
      and (basic_business_name is not null or origin_order_id is not null)
      and google_review_url is not null
      and ((origin_order_id is null and current_order_id is null)
        or (origin_order_id is not null and current_order_id is not null))
      and assigned_at is not null and activated_at is not null
      and paused_at is null and retired_at is null and voided_at is null
    )
    or
    (
      inventory_status = 'printed'
      and assignment_status = 'active'
      and product_mode = 'pro'
      and business_profile_id is not null
      and basic_business_name is null and basic_business_phone is null
      and google_review_url is null
      and ((origin_order_id is null and current_order_id is null)
        or (origin_order_id is not null and current_order_id is not null))
      and assigned_at is not null and activated_at is not null
      and paused_at is null and retired_at is null and voided_at is null
    )
    or
    (
      inventory_status = 'printed'
      and assignment_status = 'paused'
      and product_mode = 'basic'
      and business_profile_id is null
      and (basic_business_name is not null or origin_order_id is not null)
      and google_review_url is not null
      and ((origin_order_id is null and current_order_id is null)
        or (origin_order_id is not null and current_order_id is not null))
      and assigned_at is not null and activated_at is not null
      and paused_at is not null and retired_at is null and voided_at is null
    )
    or
    (
      inventory_status = 'printed'
      and assignment_status = 'paused'
      and product_mode = 'pro'
      and business_profile_id is not null
      and basic_business_name is null and basic_business_phone is null
      and google_review_url is null
      and ((origin_order_id is null and current_order_id is null)
        or (origin_order_id is not null and current_order_id is not null))
      and assigned_at is not null and activated_at is not null
      and paused_at is not null and retired_at is null and voided_at is null
    )
    or
    (
      inventory_status = 'printed'
      and assignment_status = 'retired'
      and product_mode = 'basic'
      and business_profile_id is null
      and (basic_business_name is not null or origin_order_id is not null)
      and ((origin_order_id is null and current_order_id is null)
        or (origin_order_id is not null and current_order_id is not null))
      and assigned_at is not null and retired_at is not null
      and voided_at is null
    )
    or
    (
      inventory_status = 'printed'
      and assignment_status = 'retired'
      and product_mode = 'pro'
      and business_profile_id is not null
      and basic_business_name is null and basic_business_phone is null
      and google_review_url is null
      and ((origin_order_id is null and current_order_id is null)
        or (origin_order_id is not null and current_order_id is not null))
      and assigned_at is not null and retired_at is not null
      and voided_at is null
    )
    or
    (
      inventory_status = 'voided'
      and assignment_status = 'unassigned'
      and product_mode is null
      and business_profile_id is null
      and basic_business_name is null and basic_business_phone is null
      and origin_order_id is null and current_order_id is null
      and google_review_url is null
      and voided_at is not null
      and assigned_at is null and activated_at is null
      and paused_at is null and retired_at is null
    )
  );

-- -----------------------------------------------------------------------------
-- 2. Guard functions: preserve legacy order flows, permit direct assignment,
--    and make the test-batch marker immutable.
-- -----------------------------------------------------------------------------

create or replace function private.guard_batch_insert_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  qr_count bigint;
  v_voided bigint;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'generated' then
      raise exception 'new QR batches must begin in generated state';
    end if;
    -- A reserved test-batch prefix is automatically classified as test stock;
    -- the persisted is_test flag remains the authoritative commercial safeguard.
    if new.batch_code ~* '^RBP-TEST-' then
      new.is_test := true;
    end if;
    return new;
  end if;

  if new.batch_code is distinct from old.batch_code
     or new.planned_count is distinct from old.planned_count
     or new.generator_version is distinct from old.generator_version
     or new.created_by is distinct from old.created_by
     or new.is_test is distinct from old.is_test then
    raise exception 'batch identity, test classification and planned specification are immutable';
  end if;

  if old.status = 'closed' and new.status is distinct from old.status then
    raise exception 'closed batch production status is terminal';
  end if;

  if new.status is distinct from old.status then
    if not (
      (old.status = 'generated' and new.status = 'quality_checked')
      or (old.status = 'quality_checked' and new.status = 'print_approved')
      or (old.status = 'print_approved' and new.status = 'printed')
      or (old.status = 'printed' and new.status = 'closed')
      or (old.status = 'print_approved' and new.status = 'closed')
    ) then
      raise exception 'invalid batch production transition: % -> %', old.status, new.status;
    end if;
  end if;

  if new.status in ('quality_checked', 'print_approved', 'printed', 'closed') then
    select count(*) into qr_count
    from public.qr_codes q
    where q.batch_id = old.id;
    if qr_count <> old.planned_count then
      raise exception 'batch QR count % does not equal planned_count %', qr_count, old.planned_count;
    end if;
  end if;

  -- A batch cannot be marked printed or closed until every planned identity
  -- is accounted for as physically printed or voided.
  if new.status = 'printed' and old.status = 'print_approved' then
    select count(*) filter (where q.inventory_status = 'printed'),
           count(*) filter (where q.inventory_status = 'voided')
      into qr_count, v_voided
    from public.qr_codes q
    where q.batch_id = old.id;
    if qr_count = 0 or qr_count + v_voided <> old.planned_count then
      raise exception 'batch cannot become printed until every identity is printed or voided and at least one is printed';
    end if;
  elsif new.status = 'closed' and old.status in ('print_approved', 'printed') then
    select count(*) filter (where q.inventory_status = 'printed'),
           count(*) filter (where q.inventory_status = 'voided')
      into qr_count, v_voided
    from public.qr_codes q
    where q.batch_id = old.id;
    if qr_count + v_voided <> old.planned_count then
      raise exception 'batch cannot close until every identity is printed or voided';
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
    select * into b
    from public.qr_batches
    where id = new.batch_id
    for update;
    if not found or b.status <> 'generated' or b.hold_level <> 'none' then
      raise exception 'QRs can only be inserted into an unheld generated batch';
    end if;
    select count(*) into n from public.qr_codes q where q.batch_id = new.batch_id;
    if n >= b.planned_count then raise exception 'batch planned_count exceeded'; end if;
    return new;
  end if;

  if new.public_id is distinct from old.public_id then raise exception 'public_id is immutable'; end if;
  if new.batch_id is distinct from old.batch_id then raise exception 'batch_id is immutable'; end if;
  if old.asset_path is not null
     and (new.asset_path is distinct from old.asset_path or new.asset_sha256 is distinct from old.asset_sha256) then
    raise exception 'registered QR master asset is immutable';
  end if;
  if old.asset_path is null and new.asset_path is not null
     and not (old.inventory_status = 'generated' and new.inventory_status = 'print_ready') then
    raise exception 'QR asset can only be registered during generated-to-print-ready transition';
  end if;
  if old.inventory_status = 'voided' or old.assignment_status = 'retired' then
    raise exception 'terminal QR identity cannot be changed';
  end if;

  if old.assignment_status in ('assigned', 'active', 'paused', 'retired') then
    if new.origin_order_id is distinct from old.origin_order_id
       or new.origin_order_item_id is distinct from old.origin_order_item_id then
      raise exception 'origin order references are immutable';
    end if;
  end if;

  -- Legacy current-order references may be set on initial order-linked assignment
  -- or changed only for the historical Basic-to-Pro upgrade path.
  if (new.current_order_id, new.current_order_item_id)
     is distinct from (old.current_order_id, old.current_order_item_id) then
    if old.assignment_status = 'unassigned' and new.assignment_status = 'assigned' then
      if new.origin_order_id is distinct from new.current_order_id
         or new.origin_order_item_id is distinct from new.current_order_item_id then
        raise exception 'initial legacy order assignment must set matching origin and current references';
      end if;
    elsif old.product_mode = 'basic' and new.product_mode = 'pro'
      and old.assignment_status = 'active' and new.assignment_status = 'active'
      and new.business_profile_id is not null and new.google_review_url is null then
      select * into oi
      from public.order_items
      where id = new.current_order_item_id and order_id = new.current_order_id;
      if not found or oi.product_code <> 'BASIC_TO_PRO_UPGRADE' then
        raise exception 'current order item must be a Basic-to-Pro upgrade item';
      end if;
    else
      raise exception 'current order references may change only during initial assignment or Basic-to-Pro upgrade';
    end if;
  end if;

  if new.business_profile_id is distinct from old.business_profile_id then
    if not (
      (old.assignment_status = 'unassigned' and new.assignment_status = 'assigned'
       and new.product_mode = 'pro' and new.business_profile_id is not null)
      or
      (old.product_mode = 'basic' and new.product_mode = 'pro'
       and old.assignment_status = 'active' and new.assignment_status = 'active')
    ) then
      raise exception 'business profile can only be linked during Pro assignment or Basic-to-Pro upgrade';
    end if;
  end if;

  if new.product_mode is distinct from old.product_mode then
    if not (
      (old.assignment_status = 'unassigned' and new.assignment_status = 'assigned'
       and new.product_mode in ('basic', 'pro'))
      or
      (old.product_mode = 'basic' and new.product_mode = 'pro'
       and old.assignment_status = 'active' and new.assignment_status = 'active')
    ) then
      raise exception 'product mode can change only during initial assignment or Basic-to-Pro upgrade';
    end if;
  end if;

  if new.basic_business_name is distinct from old.basic_business_name
     or new.basic_business_phone is distinct from old.basic_business_phone then
    if not (
      (
        old.product_mode = 'basic'
        and new.product_mode = 'pro'
        and old.assignment_status = 'active'
        and new.assignment_status = 'active'
        and new.business_profile_id is not null
        and new.basic_business_name is null
        and new.basic_business_phone is null
        and new.google_review_url is null
        and (new.current_order_id, new.current_order_item_id)
          is distinct from (old.current_order_id, old.current_order_item_id)
      )
      or
      (
        new.product_mode = 'basic'
        and new.assignment_status in ('assigned', 'active', 'paused')
        and nullif(btrim(new.basic_business_name), '') is not null
      )
    ) then
      raise exception 'Basic business details require an assigned Basic QR and a business name, except when cleared during a valid Basic-to-Pro upgrade';
    end if;
  end if;

  if new.google_review_url is distinct from old.google_review_url then
    if not (
      (new.product_mode = 'basic'
       and new.assignment_status in ('active', 'paused')
       and new.google_review_url is not null
       and private.is_approved_google_review_url(new.google_review_url))
      or
      (old.product_mode = 'basic' and new.product_mode = 'pro'
       and new.google_review_url is null
       and (new.current_order_id, new.current_order_item_id)
         is distinct from (old.current_order_id, old.current_order_item_id))
    ) then
      raise exception 'Google review destination changes require a verified Basic destination or legacy Basic-to-Pro upgrade';
    end if;
  end if;

  if old.assignment_status = 'unassigned' and new.assignment_status = 'assigned' then
    -- Order references are optional for direct V1 assignment. If supplied, retain
    -- strict product-code matching for legacy order-linked operations.
    if new.current_order_item_id is not null then
      select * into oi
      from public.order_items
      where id = new.current_order_item_id and order_id = new.current_order_id;
      if not found then raise exception 'legacy assigned QR must reference a valid order item'; end if;
      if (new.product_mode = 'basic' and oi.product_code <> 'BASIC_QR')
         or (new.product_mode = 'pro' and oi.product_code <> 'SMART_QR_PRO') then
        raise exception 'QR product mode does not match the assigned order item';
      end if;
      if new.product_mode = 'pro' then
        select o.customer_user_id into v_customer
        from public.orders o
        where o.id = new.current_order_id;
        if v_customer is not null and not exists (
          select 1 from public.business_profiles bp
          where bp.id = new.business_profile_id and bp.owner_user_id = v_customer
        ) then
          raise exception 'Pro order customer must match business profile owner';
        end if;
      end if;
    end if;
  end if;

  if new.assignment_status is distinct from old.assignment_status then
    if not (
      (old.assignment_status = 'unassigned' and new.assignment_status = 'assigned')
      or (old.assignment_status = 'assigned' and new.assignment_status in ('active', 'retired'))
      or (old.assignment_status = 'active' and new.assignment_status in ('paused', 'retired'))
      or (old.assignment_status = 'paused' and new.assignment_status in ('active', 'retired'))
    ) then
      raise exception 'invalid QR assignment transition: % -> %', old.assignment_status, new.assignment_status;
    end if;
  end if;

  if new.inventory_status is distinct from old.inventory_status then
    if not (
      (old.inventory_status = 'generated' and new.inventory_status in ('print_ready', 'voided'))
      or (old.inventory_status = 'print_ready' and new.inventory_status in ('printed', 'voided'))
      or (old.inventory_status = 'printed' and old.assignment_status = 'unassigned'
          and new.inventory_status = 'voided')
    ) then
      raise exception 'invalid QR inventory transition: % -> %', old.inventory_status, new.inventory_status;
    end if;
  end if;

  if old.assignment_status = 'unassigned' and new.assignment_status = 'assigned' then
    select * into b
    from public.qr_batches
    where id = old.batch_id
    for update;
    if not found or b.status not in ('print_approved', 'printed', 'closed')
       or b.hold_level <> 'none' or b.is_test then
      raise exception 'QR batch is not eligible for commercial allocation';
    end if;
    if old.inventory_status <> 'printed' or new.inventory_status <> 'printed' then
      raise exception 'only physically printed QR identities can be assigned';
    end if;
  elsif (old.assignment_status = 'assigned' and new.assignment_status = 'active')
     or (old.assignment_status = 'paused' and new.assignment_status = 'active') then
    select * into b
    from public.qr_batches
    where id = old.batch_id
    for share;
    if not found or b.hold_level <> 'none' or b.is_test then
      raise exception 'QR activation or resume is blocked by batch hold or test classification';
    end if;
  end if;

  return new;
end;
$$;
revoke all on function private.guard_qr_insert_update() from public, anon, authenticated;


-- Keep the existing QC, approval and hold workflow, while making whole-batch
-- printing compatible with the stricter batch reconciliation trigger.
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
    'quality_check', 'approve_print', 'mark_printed', 'close',
    'set_inventory_hold', 'set_security_hold', 'release_hold'
  ) then
    raise exception 'unsupported batch action';
  end if;
  if p_action in ('set_inventory_hold', 'set_security_hold', 'release_hold')
     and nullif(btrim(p_reason), '') is null then
    raise exception 'a reason is required for batch hold changes';
  end if;

  v_payload := jsonb_build_object(
    'batch_id', p_batch_id,
    'action', p_action,
    'manifest_path', p_manifest_path,
    'manifest_sha256', p_manifest_sha256,
    'external_checks_confirmed', p_external_checks_confirmed,
    'reason', p_reason
  );
  v_hash := encode(extensions.digest(v_payload::text, 'sha256'), 'hex');
  v_existing := private.idempotency_result(
    p_operation_key, v_actor, 'qr_batch.' || p_action, v_hash
  );
  if v_existing is not null then return v_existing; end if;

  select * into b from public.qr_batches
  where id = p_batch_id
  for update;
  if not found then raise exception 'batch not found'; end if;

  select count(*) into v_count
  from public.qr_codes
  where batch_id = p_batch_id;
  select count(*) into v_ready
  from public.qr_codes
  where batch_id = p_batch_id and inventory_status = 'print_ready';
  select count(*) into v_ready_missing_assets
  from public.qr_codes
  where batch_id = p_batch_id
    and inventory_status = 'print_ready'
    and (asset_path is null or asset_sha256 is null);
  select count(*) into v_printed
  from public.qr_codes
  where batch_id = p_batch_id and inventory_status = 'printed';
  select count(*) into v_voided
  from public.qr_codes
  where batch_id = p_batch_id and inventory_status = 'voided';

  case p_action
    when 'quality_check' then
      if b.status <> 'generated' or b.hold_level <> 'none'
         or v_count <> b.planned_count
         or v_ready + v_voided <> b.planned_count
         or v_ready_missing_assets <> 0
         or nullif(btrim(p_manifest_path), '') is null
         or p_manifest_path is distinct from btrim(p_manifest_path)
         or p_manifest_path ~ '[[:space:]]'
         or p_manifest_sha256 is null
         or p_manifest_sha256 !~ '^[0-9a-f]{64}$'
         or p_external_checks_confirmed is distinct from true then
        raise exception 'QC requires every QR accounted for as print-ready or voided, verified assets for usable QR records, manifest evidence and external QA confirmation';
      end if;
      v_next := 'quality_checked';
      update public.qr_batches
      set status = v_next,
          manifest_path = p_manifest_path,
          manifest_sha256 = p_manifest_sha256,
          quality_checked_by = v_actor,
          quality_checked_at = now()
      where id = p_batch_id;

    when 'approve_print' then
      if b.status <> 'quality_checked' or b.hold_level <> 'none' then
        raise exception 'batch must pass QC and have no active hold before print approval';
      end if;
      v_next := 'print_approved';
      update public.qr_batches
      set status = v_next,
          print_approved_by = v_actor,
          print_approved_at = now()
      where id = p_batch_id;

    when 'mark_printed' then
      if b.status <> 'print_approved' or b.hold_level <> 'none'
         or v_count <> b.planned_count
         or v_ready + v_printed + v_voided <> b.planned_count
         or v_ready + v_printed = 0
         or v_ready_missing_assets <> 0
         or p_external_checks_confirmed is distinct from true then
        raise exception 'physical print completion requires an approved batch, reconciled inventory, verified remaining assets and operator confirmation';
      end if;

      -- Update QR identities first. The batch guard validates their final state
      -- when the batch itself is transitioned to printed.
      update public.qr_codes
      set inventory_status = 'printed'
      where batch_id = p_batch_id and inventory_status = 'print_ready';

      v_next := 'printed';
      update public.qr_batches
      set status = v_next, printed_at = now()
      where id = p_batch_id;

    when 'close' then
      if b.hold_level <> 'none' or v_count <> b.planned_count then
        raise exception 'batch cannot close while held or while QR inventory count is incomplete';
      end if;
      if b.status in ('printed', 'print_approved') then
        if v_printed + v_voided <> b.planned_count then
          raise exception 'all batch identities must be printed or voided before closure';
        end if;
      else
        raise exception 'batch must be print-approved or printed before closure';
      end if;

      v_next := 'closed';
      update public.qr_batches
      set status = v_next,
          closed_at = now(),
          printed_at = case
            when v_printed > 0 then coalesce(printed_at, now())
            else printed_at
          end
      where id = p_batch_id;

    when 'set_inventory_hold' then
      if b.hold_level <> 'none' then
        raise exception 'release the current hold before setting another hold';
      end if;
      v_next := b.status;
      v_hold := 'inventory';
      update public.qr_batches set hold_level = v_hold where id = p_batch_id;

    when 'set_security_hold' then
      if b.hold_level = 'security' then
        raise exception 'security hold is already active';
      end if;
      v_next := b.status;
      v_hold := 'security';
      update public.qr_batches set hold_level = v_hold where id = p_batch_id;

    when 'release_hold' then
      if b.hold_level = 'none' then
        raise exception 'batch has no active hold';
      end if;
      v_next := b.status;
      v_hold := 'none';
      update public.qr_batches set hold_level = v_hold where id = p_batch_id;
  end case;

  select hold_level into v_hold
  from public.qr_batches
  where id = p_batch_id;
  select count(*) into v_printed
  from public.qr_codes
  where batch_id = p_batch_id and inventory_status = 'printed';
  select count(*) into v_voided
  from public.qr_codes
  where batch_id = p_batch_id and inventory_status = 'voided';

  v_result := jsonb_build_object(
    'batch_id', p_batch_id,
    'status', v_next,
    'hold_level', v_hold,
    'qr_count', v_count,
    'printed_count', v_printed,
    'voided_count', v_voided
  );
  perform private.write_audit(
    p_operation_key, v_hash, v_actor, 'qr_batch.' || p_action,
    'qr_batch', p_batch_id, to_jsonb(b), v_result, v_result, p_reason
  );
  return v_result;
end;
$$;
revoke all on function public.admin_transition_qr_batch(uuid, uuid, text, text, text, boolean, text)
  from public, anon;
grant execute on function public.admin_transition_qr_batch(uuid, uuid, text, text, text, boolean, text)
  to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Individual and remaining-batch physical print confirmations
-- -----------------------------------------------------------------------------

create or replace function public.admin_mark_qr_printed(
  p_operation_key uuid,
  p_qr_id uuid,
  p_external_print_confirmed boolean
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
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_result jsonb;
  v_total bigint;
  v_printed bigint;
  v_voided bigint;
  v_batch_status text;
  b_after public.qr_batches%rowtype;
  v_batch_audit_key uuid;
  v_batch_hash text;
  v_batch_result jsonb;
begin
  if p_external_print_confirmed is distinct from true then
    raise exception 'physical printing confirmation is required';
  end if;

  v_payload := jsonb_build_object('qr_id', p_qr_id, 'external_print_confirmed', true);
  v_hash := encode(extensions.digest(v_payload::text, 'sha256'), 'hex');
  v_existing := private.idempotency_result(p_operation_key, v_actor, 'qr.mark_printed', v_hash);
  if v_existing is not null then return v_existing; end if;

  select batch_id into v_batch_id from public.qr_codes where id = p_qr_id;
  if v_batch_id is null then raise exception 'QR not found'; end if;

  select * into b from public.qr_batches where id = v_batch_id for update;
  if not found or b.status <> 'print_approved' or b.hold_level <> 'none' then
    raise exception 'batch must be print-approved and unheld';
  end if;

  select * into q from public.qr_codes where id = p_qr_id for update;
  if not found or q.batch_id <> v_batch_id
     or q.inventory_status <> 'print_ready'
     or q.assignment_status <> 'unassigned'
     or q.asset_path is null or q.asset_sha256 is null then
    raise exception 'QR must be print-ready, asset-verified and unassigned';
  end if;

  update public.qr_codes set inventory_status = 'printed' where id = p_qr_id;

  select count(*),
         count(*) filter (where inventory_status = 'printed'),
         count(*) filter (where inventory_status = 'voided')
    into v_total, v_printed, v_voided
  from public.qr_codes
  where batch_id = v_batch_id;

  v_batch_status := b.status;
  if v_total = b.planned_count
     and v_printed + v_voided = b.planned_count
     and v_printed > 0 then
    update public.qr_batches
    set status = 'printed', printed_at = now()
    where id = v_batch_id
    returning * into b_after;
    v_batch_status := 'printed';

    v_batch_audit_key := gen_random_uuid();
    v_batch_hash := encode(
      extensions.digest(
        jsonb_build_object(
          'parent_operation_key', p_operation_key,
          'batch_id', v_batch_id,
          'transition', 'automatically_marked_printed'
        )::text,
        'sha256'
      ),
      'hex'
    );
    v_batch_result := jsonb_build_object(
      'batch_id', v_batch_id,
      'status', 'printed',
      'printed_count', v_printed,
      'voided_count', v_voided,
      'triggered_by_qr_id', p_qr_id
    );
    perform private.write_audit(
      v_batch_audit_key, v_batch_hash, v_actor,
      'qr_batch.auto_marked_printed', 'qr_batch', v_batch_id,
      to_jsonb(b), to_jsonb(b_after), v_batch_result,
      'Batch automatically completed after the final individual print confirmation'
    );
  end if;

  v_result := jsonb_build_object(
    'qr_id', p_qr_id,
    'support_reference', q.support_reference,
    'inventory_status', 'printed',
    'batch_status', v_batch_status,
    'batch_printed_count', v_printed,
    'batch_voided_count', v_voided
  );
  perform private.write_audit(
    p_operation_key, v_hash, v_actor, 'qr.mark_printed', 'qr_code', p_qr_id,
    to_jsonb(q), v_result, v_result, 'Operator confirmed this physical QR was printed'
  );
  return v_result;
end;
$$;
revoke all on function public.admin_mark_qr_printed(uuid, uuid, boolean) from public, anon;
grant execute on function public.admin_mark_qr_printed(uuid, uuid, boolean) to authenticated;

create or replace function public.admin_complete_batch_printing(
  p_operation_key uuid,
  p_batch_id uuid,
  p_external_print_confirmed boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_active_admin();
  b public.qr_batches%rowtype;
  v_total bigint;
  v_ready bigint;
  v_printed bigint;
  v_voided bigint;
  v_missing_assets bigint;
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_result jsonb;
begin
  if p_external_print_confirmed is distinct from true then
    raise exception 'physical batch printing confirmation is required';
  end if;

  v_payload := jsonb_build_object('batch_id', p_batch_id, 'external_print_confirmed', true);
  v_hash := encode(extensions.digest(v_payload::text, 'sha256'), 'hex');
  v_existing := private.idempotency_result(p_operation_key, v_actor, 'qr_batch.complete_printing', v_hash);
  if v_existing is not null then return v_existing; end if;

  select * into b from public.qr_batches where id = p_batch_id for update;
  if not found or b.status <> 'print_approved' or b.hold_level <> 'none' then
    raise exception 'batch must be print-approved and unheld';
  end if;

  select count(*) into v_total from public.qr_codes where batch_id = p_batch_id;
  select count(*) into v_ready from public.qr_codes
    where batch_id = p_batch_id and inventory_status = 'print_ready';
  select count(*) into v_printed from public.qr_codes
    where batch_id = p_batch_id and inventory_status = 'printed';
  select count(*) into v_voided from public.qr_codes
    where batch_id = p_batch_id and inventory_status = 'voided';
  select count(*) into v_missing_assets from public.qr_codes
    where batch_id = p_batch_id and inventory_status = 'print_ready'
      and (asset_path is null or asset_sha256 is null);

  if v_total <> b.planned_count
     or v_ready + v_printed + v_voided <> b.planned_count
     or v_ready + v_printed = 0
     or v_missing_assets <> 0 then
    raise exception 'batch printing cannot complete: inventory must be fully reconciled and all usable assets verified';
  end if;

  update public.qr_codes set inventory_status = 'printed'
  where batch_id = p_batch_id and inventory_status = 'print_ready';

  update public.qr_batches set status = 'printed', printed_at = now()
  where id = p_batch_id;

  v_result := jsonb_build_object(
    'batch_id', p_batch_id,
    'status', 'printed',
    'total_count', v_total,
    'newly_printed_count', v_ready,
    'previously_printed_count', v_printed,
    'voided_count', v_voided
  );
  perform private.write_audit(
    p_operation_key, v_hash, v_actor, 'qr_batch.complete_printing', 'qr_batch', p_batch_id,
    to_jsonb(b), v_result, v_result, 'Operator confirmed remaining eligible batch stock was physically printed'
  );
  return v_result;
end;
$$;
revoke all on function public.admin_complete_batch_printing(uuid, uuid, boolean) from public, anon;
grant execute on function public.admin_complete_batch_printing(uuid, uuid, boolean) to authenticated;

-- Close a batch only after every identity is physically printed or voided.
-- Supports a batch that remained in print_approved while some identities were
-- individually confirmed printed.
create or replace function public.admin_close_reconciled_qr_batch(
  p_operation_key uuid,
  p_batch_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_active_admin();
  b public.qr_batches%rowtype;
  v_total bigint;
  v_printed bigint;
  v_voided bigint;
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_result jsonb;
begin
  if nullif(btrim(p_reason), '') is null then
    raise exception 'a batch closure reason is required';
  end if;

  v_payload := jsonb_build_object('batch_id', p_batch_id, 'reason', btrim(p_reason));
  v_hash := encode(extensions.digest(v_payload::text, 'sha256'), 'hex');
  v_existing := private.idempotency_result(p_operation_key, v_actor, 'qr_batch.close_reconciled', v_hash);
  if v_existing is not null then return v_existing; end if;

  select * into b from public.qr_batches where id = p_batch_id for update;
  if not found or b.hold_level <> 'none' or b.status not in ('print_approved', 'printed') then
    raise exception 'only an unheld print-approved or printed batch can be closed';
  end if;

  select count(*) into v_total from public.qr_codes where batch_id = p_batch_id;
  select count(*) into v_printed from public.qr_codes
    where batch_id = p_batch_id and inventory_status = 'printed';
  select count(*) into v_voided from public.qr_codes
    where batch_id = p_batch_id and inventory_status = 'voided';

  if v_total <> b.planned_count or v_printed + v_voided <> b.planned_count then
    raise exception 'batch cannot close until every planned QR identity is printed or voided';
  end if;

  update public.qr_batches
  set status = 'closed',
      closed_at = now(),
      printed_at = case
        when v_printed > 0 then coalesce(printed_at, now())
        else printed_at
      end
  where id = p_batch_id;

  v_result := jsonb_build_object(
    'batch_id', p_batch_id,
    'status', 'closed',
    'printed_count', v_printed,
    'voided_count', v_voided
  );
  perform private.write_audit(
    p_operation_key, v_hash, v_actor, 'qr_batch.close_reconciled', 'qr_batch', p_batch_id,
    to_jsonb(b), v_result, v_result, btrim(p_reason)
  );
  return v_result;
end;
$$;
revoke all on function public.admin_close_reconciled_qr_batch(uuid, uuid, text) from public, anon;
grant execute on function public.admin_close_reconciled_qr_batch(uuid, uuid, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Direct Basic sale: assignment and activation are one audited transaction.
-- -----------------------------------------------------------------------------

create or replace function public.admin_sell_basic_qr(
  p_operation_key uuid,
  p_qr_id uuid,
  p_business_name text,
  p_business_phone text,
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
  v_batch_id uuid;
  b public.qr_batches%rowtype;
  q public.qr_codes%rowtype;
  q_after public.qr_codes%rowtype;
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_result jsonb;
begin
  if nullif(btrim(p_business_name), '') is null
     or length(btrim(p_business_name)) > 160 then
    raise exception 'business name is required and must be 160 characters or fewer';
  end if;
  if p_business_phone is not null and length(btrim(p_business_phone)) > 40 then
    raise exception 'business phone must be 40 characters or fewer';
  end if;
  if not private.is_approved_google_review_url(p_google_review_url)
     or p_manually_opened_and_verified is distinct from true then
    raise exception 'approved HTTPS Google Review URL and manual verification are required';
  end if;

  v_payload := jsonb_build_object(
    'qr_id', p_qr_id,
    'business_name', btrim(p_business_name),
    'business_phone', nullif(btrim(p_business_phone), ''),
    'google_review_url', p_google_review_url,
    'manually_opened_and_verified', true
  );
  v_hash := encode(extensions.digest(v_payload::text, 'sha256'), 'hex');
  v_existing := private.idempotency_result(p_operation_key, v_actor, 'qr.sell_basic', v_hash);
  if v_existing is not null then return v_existing; end if;

  select batch_id into v_batch_id from public.qr_codes where id = p_qr_id;
  if v_batch_id is null then raise exception 'QR not found'; end if;

  select * into b from public.qr_batches where id = v_batch_id for update;
  if not found or b.status not in ('print_approved', 'printed', 'closed')
     or b.hold_level <> 'none' or b.is_test then
    raise exception 'QR batch is not eligible for commercial sale';
  end if;

  select * into q from public.qr_codes where id = p_qr_id for update;
  if not found or q.batch_id <> v_batch_id
     or q.inventory_status <> 'printed'
     or q.assignment_status <> 'unassigned'
     or q.product_mode is not null then
    raise exception 'selected QR must be printed, unassigned commercial stock';
  end if;

  -- Two state transitions occur inside this one transaction so the database
  -- guard and state matrix remain strict while the customer sees one operation.
  update public.qr_codes set
    assignment_status = 'assigned',
    product_mode = 'basic',
    basic_business_name = btrim(p_business_name),
    basic_business_phone = nullif(btrim(p_business_phone), ''),
    assigned_at = now()
  where id = p_qr_id;

  update public.qr_codes set
    assignment_status = 'active',
    google_review_url = p_google_review_url,
    activated_at = now()
  where id = p_qr_id;

  select * into q_after from public.qr_codes where id = p_qr_id;
  v_result := jsonb_build_object(
    'qr_id', p_qr_id,
    'support_reference', q_after.support_reference,
    'business_name', q_after.basic_business_name,
    'product_mode', 'basic',
    'assignment_status', 'active'
  );
  perform private.write_audit(
    p_operation_key, v_hash, v_actor, 'qr.sell_basic', 'qr_code', p_qr_id,
    to_jsonb(q), to_jsonb(q_after), v_result,
    'Basic QR assigned and activated after manual Google Review destination verification'
  );
  return v_result;
end;
$$;
revoke all on function public.admin_sell_basic_qr(uuid, uuid, text, text, text, boolean) from public, anon;
grant execute on function public.admin_sell_basic_qr(uuid, uuid, text, text, text, boolean) to authenticated;


-- Audited Basic QR pause, resume and retirement.
create or replace function public.admin_set_basic_qr_status(
  p_operation_key uuid,
  p_qr_id uuid,
  p_new_status text,
  p_reason text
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
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_result jsonb;
begin
  if p_qr_id is null then raise exception 'QR identity is required'; end if;
  if p_new_status is null or p_new_status not in ('active', 'paused', 'retired') then
    raise exception 'unsupported Basic QR status';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'a reason is required for Basic QR status changes';
  end if;

  v_payload := jsonb_build_object(
    'qr_id', p_qr_id,
    'new_status', p_new_status,
    'reason', p_reason
  );
  v_hash := encode(extensions.digest(v_payload::text, 'sha256'), 'hex');
  v_existing := private.idempotency_result(
    p_operation_key, v_actor, 'qr.basic_status', v_hash
  );
  if v_existing is not null then return v_existing; end if;

  select batch_id into v_batch_id
  from public.qr_codes
  where id = p_qr_id;
  if v_batch_id is null then raise exception 'QR not found'; end if;

  -- Global row-lock order: batch -> QR.
  select * into b from public.qr_batches
  where id = v_batch_id
  for update;
  if not found then raise exception 'QR production batch not found'; end if;

  select * into q from public.qr_codes
  where id = p_qr_id
  for update;
  if not found or q.batch_id <> v_batch_id or q.product_mode <> 'basic'
     or q.inventory_status <> 'printed' then
    raise exception 'selected identity is not a printed Basic QR';
  end if;

  if p_new_status = 'paused' then
    if q.assignment_status <> 'active' then
      raise exception 'only an active Basic QR can be paused';
    end if;
    update public.qr_codes
    set assignment_status = 'paused', paused_at = now()
    where id = p_qr_id;
  elsif p_new_status = 'active' then
    if q.assignment_status <> 'paused' then
      raise exception 'only a paused Basic QR can be resumed';
    end if;
    if b.hold_level <> 'none' or b.is_test
       or b.status not in ('print_approved', 'printed', 'closed') then
      raise exception 'Basic QR cannot resume while its batch is held, test-only or unavailable';
    end if;
    update public.qr_codes
    set assignment_status = 'active', paused_at = null
    where id = p_qr_id;
  elsif p_new_status = 'retired' then
    if q.assignment_status not in ('assigned', 'active', 'paused') then
      raise exception 'only an assigned, active or paused Basic QR can be retired';
    end if;
    update public.qr_codes
    set assignment_status = 'retired', retired_at = now()
    where id = p_qr_id;
  end if;

  select * into q_after from public.qr_codes where id = p_qr_id;
  v_result := jsonb_build_object(
    'qr_id', p_qr_id,
    'product_mode', 'basic',
    'assignment_status', q_after.assignment_status
  );
  perform private.write_audit(
    p_operation_key, v_hash, v_actor, 'qr.basic_status',
    'qr_code', p_qr_id, to_jsonb(q), to_jsonb(q_after), v_result, btrim(p_reason)
  );
  return v_result;
end;
$$;
revoke all on function public.admin_set_basic_qr_status(uuid, uuid, text, text) from public, anon;
grant execute on function public.admin_set_basic_qr_status(uuid, uuid, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Direct Pro assignment and atomic profile + QR activation
-- -----------------------------------------------------------------------------

create or replace function public.admin_assign_pro_qr_direct(
  p_operation_key uuid,
  p_qr_id uuid,
  p_business_profile_id uuid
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
  bp public.business_profiles%rowtype;
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_result jsonb;
begin
  if p_qr_id is null or p_business_profile_id is null then
    raise exception 'QR and business profile are required';
  end if;
  v_payload := jsonb_build_object('qr_id', p_qr_id, 'business_profile_id', p_business_profile_id);
  v_hash := encode(extensions.digest(v_payload::text, 'sha256'), 'hex');
  v_existing := private.idempotency_result(p_operation_key, v_actor, 'qr.assign_pro_direct', v_hash);
  if v_existing is not null then return v_existing; end if;

  -- Serialize assignment and status changes for this business profile.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_business_profile_id::text, 0)
  );

  select batch_id into v_batch_id from public.qr_codes where id = p_qr_id;
  if v_batch_id is null then raise exception 'QR not found'; end if;

  -- Global lock order: batch -> QR -> business profile.
  select * into b from public.qr_batches where id = v_batch_id for update;
  if not found or b.status not in ('print_approved', 'printed', 'closed')
     or b.hold_level <> 'none' or b.is_test then
    raise exception 'QR batch is not eligible for commercial assignment';
  end if;

  select * into q from public.qr_codes where id = p_qr_id for update;
  if not found or q.batch_id <> v_batch_id
     or q.inventory_status <> 'printed'
     or q.assignment_status <> 'unassigned'
     or q.product_mode is not null then
    raise exception 'selected QR must be printed, unassigned commercial stock';
  end if;

  select * into bp from public.business_profiles
  where id = p_business_profile_id
  for update;
  if not found or bp.business_status <> 'draft' or bp.owner_user_id is null then
    raise exception 'an owned draft Pro business profile is required';
  end if;
  if not exists (
    select 1 from public.profiles p
    join auth.users u on u.id = p.id
    where p.id = bp.owner_user_id
      and p.role = 'customer'
      and p.account_status = 'active'
      and u.email_confirmed_at is not null
  ) then
    raise exception 'Pro profile owner must be an active customer with confirmed email';
  end if;
  if not exists (
    select 1 from public.registration_requests r
    where r.requester_user_id = bp.owner_user_id
      and r.request_status = 'approved'
  ) then
    raise exception 'Pro customer registration request must be approved';
  end if;
  if exists (
    select 1 from public.qr_codes existing_qr
    where existing_qr.business_profile_id = bp.id
      and existing_qr.assignment_status in ('assigned', 'active', 'paused')
  ) then
    raise exception 'business profile already has an assigned QR';
  end if;

  update public.qr_codes set
    assignment_status = 'assigned',
    product_mode = 'pro',
    business_profile_id = p_business_profile_id,
    assigned_at = now()
  where id = p_qr_id;

  v_result := jsonb_build_object(
    'qr_id', p_qr_id,
    'support_reference', q.support_reference,
    'business_profile_id', p_business_profile_id,
    'assignment_status', 'assigned',
    'product_mode', 'pro'
  );
  perform private.write_audit(
    p_operation_key, v_hash, v_actor, 'qr.assign_pro_direct', 'qr_code', p_qr_id,
    to_jsonb(q), v_result, v_result, 'Printed QR assigned directly to approved Pro business profile'
  );
  return v_result;
end;
$$;
revoke all on function public.admin_assign_pro_qr_direct(uuid, uuid, uuid) from public, anon;
grant execute on function public.admin_assign_pro_qr_direct(uuid, uuid, uuid) to authenticated;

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

  v_payload := jsonb_build_object('qr_id', p_qr_id, 'public_page_verified', true);
  v_hash := encode(extensions.digest(v_payload::text, 'sha256'), 'hex');
  v_existing := private.idempotency_result(p_operation_key, v_actor, 'qr.activate_pro_atomic', v_hash);
  if v_existing is not null then return v_existing; end if;

  select business_profile_id into v_profile_id
  from public.qr_codes
  where id = p_qr_id;
  if v_profile_id is null then raise exception 'Pro QR or linked business profile not found'; end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_profile_id::text, 0)
  );

  select batch_id into v_batch_id from public.qr_codes where id = p_qr_id;
  if v_batch_id is null then raise exception 'QR not found'; end if;

  -- Global lock order after the per-profile advisory lock: batch -> QR -> profile.
  select * into b from public.qr_batches where id = v_batch_id for update;
  if not found or b.status not in ('print_approved', 'printed', 'closed')
     or b.hold_level <> 'none' or b.is_test then
    raise exception 'Pro QR batch is held, test-only or otherwise unavailable';
  end if;

  select * into q from public.qr_codes where id = p_qr_id for update;
  if not found or q.batch_id <> v_batch_id
     or q.inventory_status <> 'printed'
     or q.assignment_status not in ('assigned', 'paused')
     or q.product_mode <> 'pro'
     or q.business_profile_id is null
     or q.business_profile_id <> v_profile_id then
    raise exception 'QR must be a printed Pro QR assigned to the specified business profile';
  end if;

  select * into bp from public.business_profiles
  where id = q.business_profile_id
  for update;
  if not found or bp.owner_user_id is null
     or not (
       (q.assignment_status = 'assigned' and bp.business_status = 'draft')
       or (q.assignment_status = 'paused' and bp.business_status = 'paused')
     ) then
    raise exception 'Pro QR and business profile must be in matching draft-assigned or paused states';
  end if;
  if nullif(btrim(bp.business_name), '') is null then
    raise exception 'business name is required before Pro activation';
  end if;
  if bp.google_review_url is not null
     and not private.is_approved_google_review_url(bp.google_review_url) then
    raise exception 'Google Review URL must use an approved HTTPS Google destination';
  end if;
  if bp.maps_url is not null and bp.maps_url !~* '^https://' then
    raise exception 'Maps URL must use HTTPS';
  end if;
  if bp.website_url is not null and bp.website_url !~* '^https://' then
    raise exception 'business website URL must use HTTPS';
  end if;
  if bp.social_links is not null and jsonb_typeof(bp.social_links) <> 'object' then
    raise exception 'social links must be a JSON object';
  end if;
  if not exists (
    select 1 from public.profiles p
    join auth.users u on u.id = p.id
    where p.id = bp.owner_user_id
      and p.role = 'customer'
      and p.account_status = 'active'
      and u.email_confirmed_at is not null
  ) then
    raise exception 'Pro profile owner must be an active customer with confirmed email';
  end if;
  if not exists (
    select 1 from public.registration_requests r
    where r.requester_user_id = bp.owner_user_id
      and r.request_status = 'approved'
  ) then
    raise exception 'Pro customer registration request must be approved';
  end if;

  v_before := jsonb_build_object('qr_code', to_jsonb(q), 'business_profile', to_jsonb(bp));

  -- Both updates are in this transaction. Any failure rolls back both.
  update public.business_profiles
  set business_status = 'active'
  where id = bp.id;

  update public.qr_codes
  set assignment_status = 'active',
      activated_at = coalesce(activated_at, now()),
      paused_at = null
  where id = q.id;

  select * into q_after from public.qr_codes where id = q.id;
  select * into bp_after from public.business_profiles where id = bp.id;
  v_after := jsonb_build_object('qr_code', to_jsonb(q_after), 'business_profile', to_jsonb(bp_after));
  v_result := jsonb_build_object(
    'qr_id', q.id,
    'business_profile_id', bp.id,
    'assignment_status', 'active',
    'business_status', 'active',
    'product_mode', 'pro'
  );
  perform private.write_audit(
    p_operation_key, v_hash, v_actor, 'qr.activate_pro_atomic', 'qr_code', q.id,
    v_before, v_after, v_result, 'Admin confirmed public Pro page readiness; profile and QR activated atomically'
  );
  return v_result;
end;
$$;
revoke all on function public.admin_activate_pro_qr_atomic(uuid, uuid, boolean) from public, anon;
grant execute on function public.admin_activate_pro_qr_atomic(uuid, uuid, boolean) to authenticated;


-- Keep Pro business-profile status changes synchronized with the assigned QR.
-- Initial activation and resume must use admin_activate_pro_qr_atomic().
create or replace function public.admin_set_business_status(
  p_operation_key uuid,
  p_business_profile_id uuid,
  p_new_status text,
  p_public_page_verified boolean default false,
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
  bp public.business_profiles%rowtype;
  q public.qr_codes%rowtype;
  q_after public.qr_codes%rowtype;
  bp_after public.business_profiles%rowtype;
  v_qr_id uuid;
  v_batch_id uuid;
  v_qr_count bigint;
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_result jsonb;
  v_before jsonb;
  v_after jsonb;
begin
  if p_business_profile_id is null then
    raise exception 'business profile is required';
  end if;
  if p_new_status is null or p_new_status not in ('paused', 'retired') then
    raise exception 'activation must use the atomic Pro QR activation operation';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'reason is required for pause or retirement';
  end if;

  v_payload := jsonb_build_object(
    'business_profile_id', p_business_profile_id,
    'new_status', p_new_status,
    'public_page_verified', p_public_page_verified,
    'reason', p_reason
  );
  v_hash := encode(extensions.digest(v_payload::text, 'sha256'), 'hex');
  v_existing := private.idempotency_result(
    p_operation_key, v_actor, 'business_profile.status', v_hash
  );
  if v_existing is not null then return v_existing; end if;

  -- Serialize Pro assignment, activation/resume, pause and retirement by profile.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_business_profile_id::text, 0)
  );

  select count(*) into v_qr_count
  from public.qr_codes
  where business_profile_id = p_business_profile_id
    and assignment_status in ('assigned', 'active', 'paused');

  if v_qr_count > 1 then
    raise exception 'business profile has multiple non-retired QR assignments; manual reconciliation is required';
  end if;

  if v_qr_count = 1 then
    select id, batch_id into v_qr_id, v_batch_id
    from public.qr_codes
    where business_profile_id = p_business_profile_id
      and assignment_status in ('assigned', 'active', 'paused')
    limit 1;

    -- Global row-lock order: batch -> QR -> business profile.
    select * into b from public.qr_batches
    where id = v_batch_id
    for update;
    if not found then raise exception 'QR production batch not found'; end if;

    select * into q from public.qr_codes
    where id = v_qr_id
    for update;
    if not found then raise exception 'assigned Pro QR not found'; end if;
  end if;

  select * into bp from public.business_profiles
  where id = p_business_profile_id
  for update;
  if not found then raise exception 'business profile not found'; end if;
  if bp.business_status = 'retired' then
    raise exception 'retired business profile is terminal';
  end if;

  v_before := jsonb_build_object(
    'business_profile', to_jsonb(bp),
    'qr_code', case when v_qr_id is null then null else to_jsonb(q) end
  );

  if p_new_status = 'paused' then
    if bp.business_status <> 'active' then
      raise exception 'only an active business profile can be paused';
    end if;
    if v_qr_id is not null then
      if q.product_mode <> 'pro' or q.assignment_status <> 'active' then
        raise exception 'Pro QR and business profile are not both active';
      end if;
      update public.qr_codes
      set assignment_status = 'paused', paused_at = now()
      where id = v_qr_id;
    end if;
    update public.business_profiles
    set business_status = 'paused'
    where id = p_business_profile_id;
  elsif p_new_status = 'retired' then
    if bp.business_status not in ('draft', 'active', 'paused') then
      raise exception 'business status transition is not allowed';
    end if;
    if v_qr_id is not null then
      if q.product_mode <> 'pro' then
        raise exception 'linked QR is not a Pro QR';
      end if;
      update public.qr_codes
      set assignment_status = 'retired', retired_at = now()
      where id = v_qr_id;
    end if;
    update public.business_profiles
    set business_status = 'retired'
    where id = p_business_profile_id;
  end if;

  if v_qr_id is not null then
    select * into q_after from public.qr_codes where id = v_qr_id;
  end if;
  select * into bp_after from public.business_profiles
  where id = p_business_profile_id;

  v_after := jsonb_build_object(
    'business_profile', to_jsonb(bp_after),
    'qr_code', case when v_qr_id is null then null else to_jsonb(q_after) end
  );
  v_result := jsonb_build_object(
    'business_profile_id', p_business_profile_id,
    'business_status', p_new_status,
    'qr_id', v_qr_id,
    'qr_assignment_status', case
      when v_qr_id is null then null
      else q_after.assignment_status
    end
  );
  perform private.write_audit(
    p_operation_key, v_hash, v_actor, 'business_profile.status',
    'business_profile', p_business_profile_id,
    v_before, v_after, v_result, btrim(p_reason)
  );
  return v_result;
end;
$$;
revoke all on function public.admin_set_business_status(uuid, uuid, text, boolean, text) from public, anon;
grant execute on function public.admin_set_business_status(uuid, uuid, text, boolean, text) to authenticated;

-- Preserve legacy definitions and data, but remove their V1 execution paths.
revoke all on function public.admin_assign_basic_qr(uuid, uuid, uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.admin_activate_basic_qr(uuid, uuid, text, boolean)
  from public, anon, authenticated;
revoke all on function public.admin_assign_pro_qr(uuid, uuid, uuid, uuid, uuid, boolean, text)
  from public, anon, authenticated;
revoke all on function public.admin_activate_pro_qr(uuid, uuid, boolean)
  from public, anon, authenticated;

do $$
begin
  if to_regprocedure(
    'public.admin_upgrade_basic_to_pro(uuid,uuid,uuid,uuid,uuid,boolean,text,boolean)'
  ) is not null then
    execute 'revoke all on function public.admin_upgrade_basic_to_pro(uuid,uuid,uuid,uuid,uuid,boolean,text,boolean) from public, anon, authenticated';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Public resolver: test identities never resolve as active; Basic URL is
--    revalidated at resolution time as well as at write time.
-- -----------------------------------------------------------------------------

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
    return jsonb_build_object('status', 'not_found');
  end if;

  select * into q from public.qr_codes where public_id = p_public_id;
  if not found then return jsonb_build_object('status', 'not_found'); end if;

  select * into b from public.qr_batches where id = q.batch_id;
  if not found or b.is_test then return jsonb_build_object('status', 'inactive'); end if;

  if q.inventory_status = 'voided' or q.assignment_status = 'retired' then
    return jsonb_build_object('status', 'inactive');
  end if;
  if b.hold_level <> 'none' then
    return jsonb_build_object('status', 'inactive');
  end if;
  if q.assignment_status = 'paused' then
    return jsonb_build_object('status', 'paused');
  end if;
  if q.assignment_status <> 'active' or q.inventory_status <> 'printed' then
    return jsonb_build_object('status', 'inactive');
  end if;

  if q.product_mode = 'basic' then
    if not private.is_approved_google_review_url(q.google_review_url) then
      return jsonb_build_object('status', 'inactive');
    end if;
    return jsonb_build_object('status', 'active_basic', 'destination', q.google_review_url);
  elsif q.product_mode = 'pro' then
    select * into bp
    from public.business_profiles
    where id = q.business_profile_id and business_status = 'active';
    if not found then return jsonb_build_object('status', 'inactive'); end if;
    return jsonb_build_object(
      'status', 'active_pro',
      'business', jsonb_build_object(
        'business_name', bp.business_name,
        'description', bp.description,
        'phone', bp.phone,
        'whatsapp_number', bp.whatsapp_number,
        'address', bp.address,
        'maps_url', bp.maps_url,
        'google_review_url', bp.google_review_url,
        'website_url', bp.website_url,
        'social_links', bp.social_links
      )
    );
  end if;

  return jsonb_build_object('status', 'inactive');
end;
$$;

revoke all on function public.resolve_public_qr(text) from public, anon;
grant execute on function public.resolve_public_qr(text) to anon, authenticated;

commit;

-- Post-migration verification (run separately after successful execution):
-- 1. Confirm is_test=true for RBP-TEST-2026-001.
-- 2. Confirm qr_codes_state_combination is present and valid.
-- 3. Confirm the seven new V1 admin RPCs are executable by authenticated and not anon:
--    admin_mark_qr_printed, admin_complete_batch_printing,
--    admin_close_reconciled_qr_batch, admin_sell_basic_qr,
--    admin_set_basic_qr_status, admin_assign_pro_qr_direct,
--    admin_activate_pro_qr_atomic.
-- 4. Confirm admin_set_business_status cannot independently activate a Pro profile.
-- 5. Confirm legacy order-dependent QR assignment/activation RPCs are not executable
--    by authenticated or anon; their definitions and historical data remain present.
-- 6. Confirm both inventory and security holds block public QR resolution.
-- 7. Confirm the known test batch still contains exactly its original QR identities.
