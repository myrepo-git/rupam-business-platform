-- Stage 2: database-enforced immutability, lifecycle guards and timestamp maintenance.
begin;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
revoke all on function private.set_updated_at() from public, anon, authenticated;

create or replace function private.provision_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles(id, display_name, role, account_status)
  values (
    new.id,
    nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'full_name'), ''),
    'customer',
    'active'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function private.provision_profile() from public, anon, authenticated;
drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
after insert on auth.users
for each row execute function private.provision_profile();

create or replace function private.reject_profile_authority_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role is distinct from old.role or new.account_status is distinct from old.account_status then
    if current_user not in ('postgres','supabase_admin') then
      raise exception 'role and account_status can only be changed by controlled administrator procedures'
        using errcode = '42501';
    end if;
  end if;
  if new.id is distinct from old.id then
    raise exception 'profile identity is immutable';
  end if;
  return new;
end;
$$;
revoke all on function private.reject_profile_authority_change() from public, anon, authenticated;

create or replace function private.validate_business_profile_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_entry record;
begin
  if new.social_links is not null then
    if jsonb_typeof(new.social_links) <> 'object' then
      raise exception 'social_links must be a JSON object';
    end if;
    for v_entry in select key, value from jsonb_each(new.social_links) loop
      if v_entry.key not in ('instagram','facebook','youtube','linkedin','x','website') then
        raise exception 'unsupported social link key: %', v_entry.key;
      end if;
      if jsonb_typeof(v_entry.value) <> 'string' or (v_entry.value #>> '{}') !~* '^https://' then
        raise exception 'social link values must be HTTPS URLs';
      end if;
    end loop;
  end if;
  return new;
end;
$$;
revoke all on function private.validate_business_profile_fields() from public, anon, authenticated;

create or replace function private.reject_audit_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit log is append-only' using errcode = '42501';
end;
$$;
revoke all on function private.reject_audit_mutation() from public, anon, authenticated;

create or replace function private.reject_qr_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'QR identity records cannot be deleted' using errcode = '42501';
end;
$$;
revoke all on function private.reject_qr_delete() from public, anon, authenticated;

create or replace function private.guard_order_item_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if exists (
      select 1 from public.qr_codes q
      where q.origin_order_item_id = old.id or q.current_order_item_id = old.id
    ) or exists (
      select 1 from public.business_sites s where s.order_item_id = old.id
    ) then
      raise exception 'allocated order item cannot be deleted';
    end if;
    raise exception 'order items are retained; deletion is not supported';
  end if;

  if (new.order_id, new.product_code, new.product_name, new.quantity, new.unit_price)
      is distinct from
     (old.order_id, old.product_code, old.product_name, old.quantity, old.unit_price)
     and (
       exists (
         select 1 from public.qr_codes q
         where q.origin_order_item_id = old.id or q.current_order_item_id = old.id
       )
       or exists (select 1 from public.business_sites s where s.order_item_id = old.id)
     ) then
    raise exception 'allocated order item is immutable; create a new order item';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_order_item_mutation() from public, anon, authenticated;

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

  if old.status = 'closed' then
    raise exception 'closed batch is terminal';
  end if;

  if new.status is distinct from old.status then
    if new.status = 'quarantined' then
      if old.status = 'closed' then raise exception 'closed batch cannot be quarantined'; end if;
      new.pre_quarantine_status := old.status;
    elsif old.status = 'quarantined' then
      if new.status is distinct from old.pre_quarantine_status then
        raise exception 'quarantine recovery must restore the recorded prior state';
      end if;
      new.pre_quarantine_status := null;
    elsif not (
      (old.status='generated' and new.status='quality_checked')
      or (old.status='quality_checked' and new.status='print_approved')
      or (old.status='print_approved' and new.status='printed')
      or (old.status='printed' and new.status='closed')
    ) then
      raise exception 'invalid batch transition: % -> %', old.status, new.status;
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
    if not found or b.status <> 'generated' then
      raise exception 'QRs can only be inserted into a generated batch';
    end if;
    select count(*) into n from public.qr_codes q where q.batch_id = new.batch_id;
    if n >= b.planned_count then raise exception 'batch planned_count exceeded'; end if;
    return new;
  end if;

  if new.public_id is distinct from old.public_id then raise exception 'public_id is immutable'; end if;
  if new.batch_id is distinct from old.batch_id then raise exception 'batch_id is immutable'; end if;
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
       and new.google_review_url is not null and new.google_review_url ~* '^https://')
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
    if b.status <> 'printed' then
      raise exception 'QR batch must be printed before assignment';
    end if;
  end if;

  return new;
end;
$$;
revoke all on function private.guard_qr_insert_update() from public, anon, authenticated;

create trigger profiles_protect_authority before update on public.profiles
for each row execute function private.reject_profile_authority_change();
create trigger profiles_updated_at before update on public.profiles
for each row execute function private.set_updated_at();
create trigger business_profiles_updated_at before update on public.business_profiles
for each row execute function private.set_updated_at();
create trigger business_profiles_validate_fields before insert or update on public.business_profiles
for each row execute function private.validate_business_profile_fields();
create trigger qr_batches_guard before insert or update on public.qr_batches
for each row execute function private.guard_batch_insert_update();
create trigger qr_batches_updated_at before update on public.qr_batches
for each row execute function private.set_updated_at();
create trigger orders_updated_at before update on public.orders
for each row execute function private.set_updated_at();
create trigger registration_requests_updated_at before update on public.registration_requests
for each row execute function private.set_updated_at();
create trigger business_sites_updated_at before update on public.business_sites
for each row execute function private.set_updated_at();
create trigger qr_codes_guard before insert or update on public.qr_codes
for each row execute function private.guard_qr_insert_update();
create trigger qr_codes_updated_at before update on public.qr_codes
for each row execute function private.set_updated_at();
create trigger qr_codes_no_delete before delete on public.qr_codes
for each row execute function private.reject_qr_delete();
create trigger audit_no_update before update or delete on public.admin_audit_logs
for each row execute function private.reject_audit_mutation();
create trigger order_items_guard before update or delete on public.order_items
for each row execute function private.guard_order_item_mutation();

commit;
