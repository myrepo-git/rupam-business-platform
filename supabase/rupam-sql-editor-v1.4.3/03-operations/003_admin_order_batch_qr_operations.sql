-- Stage 3: trusted admin operations for orders, QR batches and core QR lifecycle.
-- All state changes are transactional. Caller supplies one operation UUID and reuses it for retries.
begin;

create or replace function private.require_active_admin()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'authentication required' using errcode='28000'; end if;
  if not exists (
    select 1 from public.profiles p
    where p.id=v_actor and p.role='admin' and p.account_status='active'
  ) then raise exception 'active administrator required' using errcode='42501'; end if;
  return v_actor;
end;
$$;
revoke all on function private.require_active_admin() from public, anon, authenticated;

create or replace function private.idempotency_result(
  p_key uuid, p_actor uuid, p_action text, p_request_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare r public.admin_audit_logs%rowtype;
begin
  if p_key is null then raise exception 'operation key is required'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_key::text, 0));
  select * into r from public.admin_audit_logs where operation_key=p_key;
  if not found then return null; end if;
  if r.actor_user_id is distinct from p_actor
     or r.action is distinct from p_action
     or r.request_hash is distinct from p_request_hash then
    raise exception 'idempotency key was already used for a different actor, action or payload'
      using errcode='22023';
  end if;
  return r.result_data;
end;
$$;
revoke all on function private.idempotency_result(uuid,uuid,text,text) from public, anon, authenticated;

create or replace function private.write_audit(
  p_key uuid, p_hash text, p_actor uuid, p_action text,
  p_entity_type text, p_entity_id uuid,
  p_before jsonb, p_after jsonb, p_result jsonb, p_reason text default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.admin_audit_logs(
    operation_key, request_hash, actor_user_id, action, entity_type, entity_id,
    before_data, after_data, result_data, reason
  ) values (
    p_key, p_hash, p_actor, p_action, p_entity_type, p_entity_id,
    p_before, p_after, coalesce(p_result,'{}'::jsonb), p_reason
  );
$$;
revoke all on function private.write_audit(uuid,text,uuid,text,text,uuid,jsonb,jsonb,jsonb,text) from public, anon, authenticated;

create or replace function public.admin_create_order(
  p_operation_key uuid,
  p_order_number text,
  p_customer_name text,
  p_business_name text,
  p_phone text,
  p_email text,
  p_address text,
  p_customer_user_id uuid,
  p_expected_delivery_date date,
  p_adjustment_amount numeric,
  p_internal_notes text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_active_admin();
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_order_id uuid := gen_random_uuid();
  v_subtotal numeric(12,2);
  v_total numeric(12,2);
  v_item jsonb;
  v_result jsonb;
begin
  if p_operation_key is null then raise exception 'operation key is required'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items)=0 then
    raise exception 'at least one order item is required';
  end if;
  if nullif(btrim(p_order_number),'') is null or nullif(btrim(p_customer_name),'') is null
     or nullif(btrim(p_phone),'') is null then raise exception 'order number, customer name and phone are required'; end if;
  if p_adjustment_amount is null then raise exception 'adjustment amount is required'; end if;

  if p_customer_user_id is not null and not exists (
    select 1 from public.profiles pr
    where pr.id=p_customer_user_id and pr.role='customer' and pr.account_status='active'
  ) then raise exception 'linked customer must be an active customer profile'; end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    if coalesce(v_item->>'product_code','') not in
       ('BASIC_QR','SMART_QR_PRO','BASIC_TO_PRO_UPGRADE','CUSTOM_WEBSITE','WEBSITE_UPDATE')
       or nullif(btrim(coalesce(v_item->>'product_name','')),'') is null
       or coalesce((v_item->>'quantity')::integer,0) <= 0
       or coalesce((v_item->>'unit_price')::numeric,-1) < 0 then
      raise exception 'invalid order item payload';
    end if;
  end loop;

  v_payload := jsonb_build_object(
    'order_number',p_order_number,'customer_name',p_customer_name,'business_name',p_business_name,
    'phone',p_phone,'email',p_email,'address',p_address,'customer_user_id',p_customer_user_id,
    'expected_delivery_date',p_expected_delivery_date,'adjustment_amount',p_adjustment_amount,
    'internal_notes',p_internal_notes,'items',p_items
  );
  v_hash := encode(extensions.digest(v_payload::text,'sha256'),'hex');
  v_existing := private.idempotency_result(p_operation_key,v_actor,'order.create',v_hash);
  if v_existing is not null then return v_existing; end if;

  insert into public.orders(
    id,order_number,customer_name,business_name,phone,email,address,customer_user_id,
    expected_delivery_date,subtotal,adjustment_amount,total_amount,internal_notes,created_by
  ) values (
    v_order_id,p_order_number,btrim(p_customer_name),nullif(btrim(p_business_name),''),
    btrim(p_phone),nullif(btrim(p_email),''),nullif(btrim(p_address),''),p_customer_user_id,
    p_expected_delivery_date,0,p_adjustment_amount,0,p_internal_notes,v_actor
  );

  for v_item in select value from jsonb_array_elements(p_items) loop
    insert into public.order_items(order_id,product_code,product_name,quantity,unit_price)
    values (
      v_order_id, v_item->>'product_code', btrim(v_item->>'product_name'),
      (v_item->>'quantity')::integer, (v_item->>'unit_price')::numeric
    );
  end loop;

  select coalesce(sum(oi.line_total),0)::numeric(12,2)
    into v_subtotal from public.order_items oi where oi.order_id=v_order_id;
  v_total := v_subtotal + p_adjustment_amount;
  if v_total < 0 then raise exception 'order total cannot be negative'; end if;

  update public.orders
    set subtotal=v_subtotal,total_amount=v_total
    where id=v_order_id;

  v_result := jsonb_build_object(
    'order_id',v_order_id,'order_number',p_order_number,
    'subtotal',v_subtotal,'adjustment_amount',p_adjustment_amount,'total_amount',v_total
  );
  perform private.write_audit(
    p_operation_key,v_hash,v_actor,'order.create','order',v_order_id,
    null,to_jsonb(v_result),v_result,null
  );
  return v_result;
end;
$$;
revoke all on function public.admin_create_order(uuid,text,text,text,text,text,text,uuid,date,numeric,text,jsonb) from public, anon;
grant execute on function public.admin_create_order(uuid,text,text,text,text,text,text,uuid,date,numeric,text,jsonb) to authenticated;

create or replace function public.admin_create_qr_batch(
  p_operation_key uuid,
  p_batch_code text,
  p_planned_count integer,
  p_generator_version text,
  p_public_ids text[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_active_admin();
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_batch_id uuid := gen_random_uuid();
  v_result jsonb;
  v_id text;
begin
  if p_operation_key is null or nullif(btrim(p_batch_code),'') is null
     or p_planned_count is null or p_planned_count <= 0
     or nullif(btrim(p_generator_version),'') is null then
    raise exception 'operation key, batch code, positive planned count and generator version are required';
  end if;
  if p_public_ids is null or cardinality(p_public_ids) <> p_planned_count then
    raise exception 'public ID count must exactly equal planned_count';
  end if;
  if (select count(distinct u.public_id) from unnest(p_public_ids) as u(public_id)) <> p_planned_count then
    raise exception 'duplicate public IDs in batch input';
  end if;
  foreach v_id in array p_public_ids loop
    if v_id !~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$' then
      raise exception 'invalid Crockford Base32 public ID format';
    end if;
  end loop;

  v_payload := jsonb_build_object('batch_code',p_batch_code,'planned_count',p_planned_count,
                                  'generator_version',p_generator_version,'public_ids',to_jsonb(p_public_ids));
  v_hash := encode(extensions.digest(v_payload::text,'sha256'),'hex');
  v_existing := private.idempotency_result(p_operation_key,v_actor,'qr_batch.create',v_hash);
  if v_existing is not null then return v_existing; end if;

  insert into public.qr_batches(id,batch_code,planned_count,generator_version,created_by)
  values(v_batch_id,btrim(p_batch_code),p_planned_count,btrim(p_generator_version),v_actor);

  insert into public.qr_codes(public_id,batch_id)
  select u.public_id,v_batch_id from unnest(p_public_ids) as u(public_id);

  v_result := jsonb_build_object('batch_id',v_batch_id,'batch_code',p_batch_code,'qr_count',p_planned_count);
  perform private.write_audit(
    p_operation_key,v_hash,v_actor,'qr_batch.create','qr_batch',v_batch_id,
    null,to_jsonb(v_result),v_result,null
  );
  return v_result;
end;
$$;
revoke all on function public.admin_create_qr_batch(uuid,text,integer,text,text[]) from public, anon;
grant execute on function public.admin_create_qr_batch(uuid,text,integer,text,text[]) to authenticated;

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
  v_result jsonb;
begin
  if nullif(btrim(p_asset_path),'') is null or p_asset_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'valid asset path and SHA-256 are required';
  end if;
  v_payload := jsonb_build_object('qr_id',p_qr_id,'asset_path',p_asset_path,'asset_sha256',p_asset_sha256);
  v_hash := encode(extensions.digest(v_payload::text,'sha256'),'hex');
  v_existing := private.idempotency_result(p_operation_key,v_actor,'qr.asset_set',v_hash);
  if v_existing is not null then return v_existing; end if;

  select * into q from public.qr_codes where id=p_qr_id for update;
  if not found or q.inventory_status <> 'generated' or q.assignment_status <> 'unassigned' then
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
  v_count bigint;
  v_assets bigint;
  v_ready bigint;
  v_printed bigint;
  v_result jsonb;
begin
  if p_action is null or p_action not in ('quality_check','approve_print','mark_printed','close','quarantine','recover_quarantine') then
    raise exception 'unsupported batch action';
  end if;
  if p_action in ('quarantine','recover_quarantine') and nullif(btrim(p_reason),'') is null then
    raise exception 'reason is required for quarantine and recovery';
  end if;
  v_payload := jsonb_build_object('batch_id',p_batch_id,'action',p_action,'manifest_path',p_manifest_path,
    'manifest_sha256',p_manifest_sha256,'external_checks_confirmed',p_external_checks_confirmed,'reason',p_reason);
  v_hash := encode(extensions.digest(v_payload::text,'sha256'),'hex');
  v_existing := private.idempotency_result(p_operation_key,v_actor,'qr_batch.'||p_action,v_hash);
  if v_existing is not null then return v_existing; end if;

  select * into b from public.qr_batches where id=p_batch_id for update;
  if not found then raise exception 'batch not found'; end if;
  select count(*) into v_count from public.qr_codes where batch_id=p_batch_id;
  select count(*) into v_assets from public.qr_codes
    where batch_id=p_batch_id and asset_path is not null and asset_sha256 is not null;
  select count(*) into v_ready from public.qr_codes
    where batch_id=p_batch_id and inventory_status='print_ready';
  select count(*) into v_printed from public.qr_codes
    where batch_id=p_batch_id and inventory_status='printed';

  case p_action
    when 'quality_check' then
      if b.status <> 'generated' or v_count <> b.planned_count or v_assets <> b.planned_count
         or v_ready <> b.planned_count
         or nullif(btrim(p_manifest_path),'') is null or p_manifest_sha256 is null or p_manifest_sha256 !~ '^[0-9a-f]{64}$'
         or p_external_checks_confirmed is distinct from true then
        raise exception 'QC requires complete QR count, all assets, manifest hash/path and external QA confirmation';
      end if;
      v_next := 'quality_checked';
      update public.qr_batches set status=v_next,manifest_path=p_manifest_path,manifest_sha256=p_manifest_sha256,
        quality_checked_by=v_actor,quality_checked_at=now() where id=p_batch_id;
      update public.qr_codes set inventory_status='print_ready'
        where batch_id=p_batch_id and inventory_status='generated';
    when 'approve_print' then
      if b.status <> 'quality_checked' then raise exception 'batch must pass QC before print approval'; end if;
      v_next := 'print_approved';
      update public.qr_batches set status=v_next,print_approved_by=v_actor,print_approved_at=now()
        where id=p_batch_id;
    when 'mark_printed' then
      if b.status <> 'print_approved' or v_ready <> b.planned_count
         or p_external_checks_confirmed is distinct from true then
        raise exception 'print approval and physical print completion confirmation are required';
      end if;
      v_next := 'printed';
      update public.qr_batches set status=v_next,printed_at=now() where id=p_batch_id;
      update public.qr_codes set inventory_status='printed'
        where batch_id=p_batch_id and inventory_status='print_ready';
    when 'close' then
      if b.status <> 'printed' or v_printed <> b.planned_count then
        raise exception 'only a fully printed batch can be closed';
      end if;
      v_next := 'closed';
      update public.qr_batches set status=v_next,closed_at=now() where id=p_batch_id;
    when 'quarantine' then
      if b.status in ('closed','quarantined') then raise exception 'batch cannot be quarantined from current state'; end if;
      v_next := 'quarantined';
      update public.qr_batches set status=v_next,pre_quarantine_status=b.status where id=p_batch_id;
    when 'recover_quarantine' then
      if b.status <> 'quarantined' then raise exception 'batch is not quarantined'; end if;
      v_next := b.pre_quarantine_status;
      if v_next in ('quality_checked','print_approved') and
         (v_count <> b.planned_count or v_assets <> b.planned_count or v_ready <> b.planned_count
          or b.manifest_path is null or b.manifest_sha256 is null) then
        raise exception 'batch evidence no longer satisfies its prior state';
      end if;
      if v_next='printed' and
         (v_count <> b.planned_count or v_assets <> b.planned_count or v_printed <> b.planned_count
          or b.manifest_path is null or b.manifest_sha256 is null) then
        raise exception 'batch evidence no longer satisfies its prior state';
      end if;
      update public.qr_batches set status=v_next,pre_quarantine_status=null where id=p_batch_id;
  end case;

  v_result := jsonb_build_object('batch_id',p_batch_id,'status',v_next,'qr_count',v_count);
  perform private.write_audit(p_operation_key,v_hash,v_actor,'qr_batch.'||p_action,'qr_batch',p_batch_id,
    to_jsonb(b),v_result,v_result,p_reason);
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
  perform 1 from public.qr_batches where id=v_batch_id and status='printed' for update;
  if not found then raise exception 'QR batch must be in printed state'; end if;

  select * into q from public.qr_codes where id=p_qr_id for update;
  if not found or q.inventory_status <> 'printed' or q.assignment_status <> 'unassigned' then
    raise exception 'QR must be printed and unassigned';
  end if;
  if not exists (select 1 from public.qr_batches b where b.id=q.batch_id and b.status='printed') then
    raise exception 'QR batch must be in printed state';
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
  if p_google_review_url is null or p_google_review_url !~* '^https://'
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

create or replace function public.admin_change_qr_state(
  p_operation_key uuid,
  p_qr_id uuid,
  p_action text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_active_admin();
  q public.qr_codes%rowtype;
  v_hash text;
  v_payload jsonb;
  v_existing jsonb;
  v_result jsonb;
begin
  if p_action is null or p_action not in ('pause','resume','retire','void') then raise exception 'unsupported QR action'; end if;
  if p_action in ('retire','void') and nullif(btrim(p_reason),'') is null then
    raise exception 'reason is required for terminal QR actions';
  end if;
  v_payload := jsonb_build_object('qr_id',p_qr_id,'action',p_action,'reason',p_reason);
  v_hash := encode(extensions.digest(v_payload::text,'sha256'),'hex');
  v_existing := private.idempotency_result(p_operation_key,v_actor,'qr.'||p_action,v_hash);
  if v_existing is not null then return v_existing; end if;

  select * into q from public.qr_codes where id=p_qr_id for update;
  if not found then raise exception 'QR not found'; end if;

  if p_action='pause' then
    if q.assignment_status <> 'active' then raise exception 'only active QR can be paused'; end if;
    update public.qr_codes set assignment_status='paused',paused_at=now() where id=p_qr_id;
  elsif p_action='resume' then
    if q.assignment_status <> 'paused' then raise exception 'only paused QR can be resumed'; end if;
    if q.product_mode='pro' and not exists (
      select 1 from public.business_profiles bp where bp.id=q.business_profile_id and bp.business_status='active'
    ) then raise exception 'Pro business profile is not active'; end if;
    update public.qr_codes set assignment_status='active',paused_at=null where id=p_qr_id;
  elsif p_action='retire' then
    if q.assignment_status not in ('assigned','active','paused') then raise exception 'only assigned QR can be retired'; end if;
    update public.qr_codes set assignment_status='retired',retired_at=now() where id=p_qr_id;
  elsif p_action='void' then
    if q.assignment_status <> 'unassigned' or q.inventory_status not in ('generated','print_ready','printed') then
      raise exception 'only unassigned QR inventory can be voided';
    end if;
    update public.qr_codes set inventory_status='voided',voided_at=now() where id=p_qr_id;
  end if;

  v_result := jsonb_build_object('qr_id',p_qr_id,'action',p_action,'resulting_status',
    (select assignment_status from public.qr_codes where id=p_qr_id),
    'inventory_status',(select inventory_status from public.qr_codes where id=p_qr_id));
  perform private.write_audit(p_operation_key,v_hash,v_actor,'qr.'||p_action,'qr_code',p_qr_id,
    to_jsonb(q),v_result,v_result,p_reason);
  return v_result;
end;
$$;
revoke all on function public.admin_change_qr_state(uuid,uuid,text,text) from public, anon;
grant execute on function public.admin_change_qr_state(uuid,uuid,text,text) to authenticated;

commit;
