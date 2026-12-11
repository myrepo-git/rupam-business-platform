-- Stage 4: Pro registration, Pro QR assignment/upgrade, business profile edits and website lifecycle.
begin;

create or replace function public.customer_submit_pro_request(
  p_operation_key uuid,
  p_business_name text,
  p_contact_name text,
  p_phone text,
  p_related_order_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_id uuid := gen_random_uuid();
  v_result jsonb;
begin
  if v_actor is null then raise exception 'authentication required' using errcode='28000'; end if;
  if p_operation_key is null then raise exception 'operation key is required'; end if;
  if not exists (select 1 from public.profiles p where p.id=v_actor and p.role='customer' and p.account_status='active') then
    raise exception 'active customer account required' using errcode='42501';
  end if;
  if nullif(btrim(p_business_name),'') is null or nullif(btrim(p_phone),'') is null then
    raise exception 'business name and phone are required';
  end if;
  if p_related_order_id is not null and not exists (
    select 1 from public.orders o
    join public.order_items oi on oi.order_id=o.id
    where o.id=p_related_order_id and (o.customer_user_id=v_actor or o.customer_user_id is null)
      and oi.product_code='SMART_QR_PRO'
  ) then
    raise exception 'related order must belong to this account and contain a Smart QR Pro item';
  end if;

  v_payload := jsonb_build_object('business_name',p_business_name,'contact_name',p_contact_name,
    'phone',p_phone,'related_order_id',p_related_order_id);
  v_hash := encode(extensions.digest(v_payload::text,'sha256'),'hex');
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_operation_key::text,0));
  select result_data into v_existing from public.admin_audit_logs
    where operation_key=p_operation_key and actor_user_id=v_actor and action='registration.submit'
      and request_hash=v_hash;
  if found then return v_existing; end if;
  if exists (select 1 from public.admin_audit_logs where operation_key=p_operation_key) then
    raise exception 'idempotency key conflict';
  end if;
  if exists (select 1 from public.registration_requests where requester_user_id=v_actor and request_status='pending') then
    raise exception 'a pending Pro request already exists';
  end if;
  if exists (select 1 from public.business_profiles where owner_user_id=v_actor) then
    raise exception 'this account already has a Pro business profile';
  end if;

  insert into public.registration_requests(id,requester_user_id,business_name,contact_name,phone,related_order_id)
  values(v_id,v_actor,btrim(p_business_name),nullif(btrim(p_contact_name),''),btrim(p_phone),p_related_order_id);
  v_result := jsonb_build_object('request_id',v_id,'request_status','pending');
  insert into public.admin_audit_logs(operation_key,request_hash,actor_user_id,action,entity_type,entity_id,after_data,result_data)
  values(p_operation_key,v_hash,v_actor,'registration.submit','registration_request',v_id,v_result,v_result);
  return v_result;
end;
$$;
revoke all on function public.customer_submit_pro_request(uuid,text,text,text,uuid) from public, anon;
grant execute on function public.customer_submit_pro_request(uuid,text,text,text,uuid) to authenticated;

create or replace function public.customer_withdraw_pro_request(
  p_operation_key uuid,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  r public.registration_requests%rowtype;
  v_payload jsonb;
  v_hash text;
  v_result jsonb;
  v_existing jsonb;
begin
  if v_actor is null then raise exception 'authentication required' using errcode='28000'; end if;
  if p_operation_key is null then raise exception 'operation key is required'; end if;
  if not exists (
    select 1 from public.profiles p
    where p.id=v_actor and p.role='customer' and p.account_status='active'
  ) then raise exception 'active customer account required'; end if;
  v_payload := jsonb_build_object('request_id',p_request_id);
  v_hash := encode(extensions.digest(v_payload::text,'sha256'),'hex');
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_operation_key::text,0));
  select result_data into v_existing from public.admin_audit_logs
    where operation_key=p_operation_key and actor_user_id=v_actor and action='registration.withdraw' and request_hash=v_hash;
  if found then return v_existing; end if;
  if exists (select 1 from public.admin_audit_logs where operation_key=p_operation_key) then raise exception 'idempotency key conflict'; end if;

  select * into r from public.registration_requests
    where id=p_request_id and requester_user_id=v_actor for update;
  if not found or r.request_status <> 'pending' then raise exception 'only your pending request can be withdrawn'; end if;
  update public.registration_requests set request_status='withdrawn' where id=p_request_id;
  v_result := jsonb_build_object('request_id',p_request_id,'request_status','withdrawn');
  insert into public.admin_audit_logs(operation_key,request_hash,actor_user_id,action,entity_type,entity_id,before_data,after_data,result_data)
  values(p_operation_key,v_hash,v_actor,'registration.withdraw','registration_request',p_request_id,
    jsonb_build_object('request_status',r.request_status),v_result,v_result);
  return v_result;
end;
$$;
revoke all on function public.customer_withdraw_pro_request(uuid,uuid) from public, anon;
grant execute on function public.customer_withdraw_pro_request(uuid,uuid) to authenticated;

create or replace function public.admin_review_pro_request(
  p_operation_key uuid,
  p_request_id uuid,
  p_decision text,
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
  r public.registration_requests%rowtype;
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_profile_id uuid;
  v_result jsonb;
  v_has_purchase boolean;
begin
  if p_decision is null or p_decision not in ('approve','reject') then raise exception 'decision must be approve or reject'; end if;
  v_payload := jsonb_build_object('request_id',p_request_id,'decision',p_decision,
    'manual_identity_verified',p_manual_identity_verified,'reason',p_reason);
  v_hash := encode(extensions.digest(v_payload::text,'sha256'),'hex');
  v_existing := private.idempotency_result(p_operation_key,v_actor,'registration.'||p_decision,v_hash);
  if v_existing is not null then return v_existing; end if;

  select * into r from public.registration_requests where id=p_request_id for update;
  if not found or r.request_status <> 'pending' then raise exception 'request is not pending'; end if;
  if not exists (
    select 1 from public.profiles p
    where p.id=r.requester_user_id and p.role='customer' and p.account_status='active'
  ) then raise exception 'requester must have an active customer profile'; end if;
  if p_decision='approve' and not exists (
    select 1 from auth.users u where u.id=r.requester_user_id and u.email_confirmed_at is not null
  ) then raise exception 'requester email must be confirmed before approval'; end if;
  if p_decision='approve' and exists (
    select 1 from public.business_profiles bp where bp.owner_user_id=r.requester_user_id
  ) then raise exception 'requester already owns a Pro business profile'; end if;

  if p_decision='approve' and r.related_order_id is not null and exists (
    select 1 from public.orders o where o.id=r.related_order_id
      and o.customer_user_id is not null and o.customer_user_id is distinct from r.requester_user_id
  ) then
    raise exception 'related order is linked to a different customer account';
  end if;
  select exists (
    select 1 from public.orders o join public.order_items oi on oi.order_id=o.id
    where o.id=r.related_order_id and o.customer_user_id=r.requester_user_id
      and oi.product_code='SMART_QR_PRO'
  ) into v_has_purchase;
  if p_decision='approve' and not v_has_purchase
     and (p_manual_identity_verified is distinct from true or nullif(btrim(p_reason),'') is null) then
    raise exception 'approval requires eligible linked Pro purchase or explicit manual identity verification with reason';
  end if;

  if p_decision='approve' then
    v_profile_id := gen_random_uuid();
    insert into public.business_profiles(id,owner_user_id,business_name,business_status)
    values(v_profile_id,r.requester_user_id,r.business_name,'draft');
    update public.registration_requests set request_status='approved',reviewed_by=v_actor,reviewed_at=now()
      where id=p_request_id;
    v_result := jsonb_build_object('request_id',p_request_id,'request_status','approved','business_profile_id',v_profile_id);
  else
    update public.registration_requests set request_status='rejected',reviewed_by=v_actor,reviewed_at=now()
      where id=p_request_id;
    v_result := jsonb_build_object('request_id',p_request_id,'request_status','rejected','business_profile_id',null);
  end if;

  perform private.write_audit(p_operation_key,v_hash,v_actor,'registration.'||p_decision,
    'registration_request',p_request_id,to_jsonb(r),v_result,v_result,p_reason);
  return v_result;
end;
$$;
revoke all on function public.admin_review_pro_request(uuid,uuid,text,boolean,text) from public, anon;
grant execute on function public.admin_review_pro_request(uuid,uuid,text,boolean,text) to authenticated;

create or replace function public.customer_update_business_profile(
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
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_result jsonb;
begin
  if v_actor is null then raise exception 'authentication required' using errcode='28000'; end if;
  if not exists (select 1 from public.profiles p where p.id=v_actor and p.role='customer' and p.account_status='active') then
    raise exception 'active customer account required' using errcode='42501';
  end if;
  v_payload := jsonb_build_object('business_profile_id',p_business_profile_id,'business_name',p_business_name,
    'description',p_description,'logo_path',p_logo_path,'phone',p_phone,'whatsapp_number',p_whatsapp_number,
    'address',p_address,'maps_url',p_maps_url,'website_url',p_website_url,'social_links',p_social_links);
  v_hash := encode(extensions.digest(v_payload::text,'sha256'),'hex');
  v_existing := private.idempotency_result(p_operation_key,v_actor,'business_profile.customer_update',v_hash);
  if v_existing is not null then return v_existing; end if;

  select * into bp from public.business_profiles
    where id=p_business_profile_id and owner_user_id=v_actor for update;
  if not found then raise exception 'business profile not found or not owned by caller'; end if;
  if bp.business_status='retired' then raise exception 'retired business profile cannot be edited'; end if;
  if nullif(btrim(p_business_name),'') is null then raise exception 'business name is required'; end if;
  if p_maps_url is not null and p_maps_url !~* '^https://' then raise exception 'Maps URL must use HTTPS'; end if;
  if p_website_url is not null and p_website_url !~* '^https://' then raise exception 'website URL must use HTTPS'; end if;
  if p_social_links is not null and jsonb_typeof(p_social_links)<>'object' then raise exception 'social links must be an object'; end if;

  update public.business_profiles set
    business_name=btrim(p_business_name),description=p_description,logo_path=p_logo_path,
    phone=p_phone,whatsapp_number=p_whatsapp_number,address=p_address,
    maps_url=p_maps_url,website_url=p_website_url,social_links=p_social_links
  where id=p_business_profile_id;
  v_result := jsonb_build_object('business_profile_id',p_business_profile_id,'updated',true);
  perform private.write_audit(p_operation_key,v_hash,v_actor,'business_profile.customer_update',
    'business_profile',p_business_profile_id,to_jsonb(bp),v_result,v_result,null);
  return v_result;
end;
$$;
revoke all on function public.customer_update_business_profile(uuid,uuid,text,text,text,text,text,text,text,text,jsonb) from public, anon;
grant execute on function public.customer_update_business_profile(uuid,uuid,text,text,text,text,text,text,text,text,jsonb) to authenticated;


create or replace function public.customer_get_my_pro_requests()
returns setof jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null or not exists (
    select 1 from public.profiles p where p.id=v_actor and p.role='customer' and p.account_status='active'
  ) then raise exception 'active customer authentication required' using errcode='42501'; end if;
  return query
  select jsonb_build_object(
    'id',r.id,'business_name',r.business_name,'contact_name',r.contact_name,'phone',r.phone,
    'related_order_id',r.related_order_id,'request_status',r.request_status,
    'created_at',r.created_at,'updated_at',r.updated_at
  )
  from public.registration_requests r where r.requester_user_id=v_actor order by r.created_at desc;
end;
$$;
revoke all on function public.customer_get_my_pro_requests() from public, anon;
grant execute on function public.customer_get_my_pro_requests() to authenticated;

create or replace function public.admin_list_pro_requests(p_status text default null)
returns setof jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_actor uuid := private.require_active_admin();
begin
  if p_status is not null and p_status not in ('pending','approved','rejected','withdrawn') then
    raise exception 'invalid request status filter';
  end if;
  return query
  select to_jsonb(r)
  from public.registration_requests r
  where p_status is null or r.request_status=p_status
  order by r.created_at desc;
end;
$$;
revoke all on function public.admin_list_pro_requests(text) from public, anon;
grant execute on function public.admin_list_pro_requests(text) to authenticated;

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
  perform 1 from public.qr_batches where id=v_batch_id and status='printed' for update;
  if not found then raise exception 'QR batch must be printed'; end if;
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
  if not exists (select 1 from public.qr_batches b where b.id=q.batch_id and b.status='printed') then
    raise exception 'QR batch must be printed';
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

create or replace function public.admin_activate_pro_qr(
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
  q public.qr_codes%rowtype;
  v_hash text;
  v_payload jsonb;
  v_existing jsonb;
  v_result jsonb;
begin
  if p_public_page_verified is distinct from true then raise exception 'public Pro page readiness must be confirmed'; end if;
  v_payload := jsonb_build_object('qr_id',p_qr_id,'public_page_verified',p_public_page_verified);
  v_hash := encode(extensions.digest(v_payload::text,'sha256'),'hex');
  v_existing := private.idempotency_result(p_operation_key,v_actor,'qr.activate_pro',v_hash);
  if v_existing is not null then return v_existing; end if;
  select * into q from public.qr_codes where id=p_qr_id for update;
  if not found or q.assignment_status<>'assigned' or q.product_mode<>'pro' then
    raise exception 'QR must be an assigned Pro QR';
  end if;
  if not exists (select 1 from public.business_profiles bp
    where bp.id=q.business_profile_id and bp.business_status='active') then
    raise exception 'business profile must be active before QR activation';
  end if;
  update public.qr_codes set assignment_status='active',activated_at=now() where id=p_qr_id;
  v_result := jsonb_build_object('qr_id',p_qr_id,'assignment_status','active','product_mode','pro');
  perform private.write_audit(p_operation_key,v_hash,v_actor,'qr.activate_pro','qr_code',p_qr_id,to_jsonb(q),v_result,v_result,
    'Admin confirmed public Pro page readiness');
  return v_result;
end;
$$;
revoke all on function public.admin_activate_pro_qr(uuid,uuid,boolean) from public, anon;
grant execute on function public.admin_activate_pro_qr(uuid,uuid,boolean) to authenticated;

create or replace function public.admin_upgrade_basic_to_pro(
  p_operation_key uuid,
  p_qr_id uuid,
  p_upgrade_order_id uuid,
  p_upgrade_order_item_id uuid,
  p_business_profile_id uuid,
  p_manual_identity_verified boolean default false,
  p_reason text default null,
  p_public_page_verified boolean default false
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
  v_alloc bigint;
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_result jsonb;
  v_order_customer uuid;
begin
  v_payload := jsonb_build_object('qr_id',p_qr_id,'upgrade_order_id',p_upgrade_order_id,
    'upgrade_order_item_id',p_upgrade_order_item_id,'business_profile_id',p_business_profile_id,
    'manual_identity_verified',p_manual_identity_verified,'reason',p_reason,'public_page_verified',p_public_page_verified);
  v_hash := encode(extensions.digest(v_payload::text,'sha256'),'hex');
  v_existing := private.idempotency_result(p_operation_key,v_actor,'qr.upgrade_basic_to_pro',v_hash);
  if v_existing is not null then return v_existing; end if;

  select * into oi from public.order_items where id=p_upgrade_order_item_id and order_id=p_upgrade_order_id for update;
  if not found or oi.product_code<>'BASIC_TO_PRO_UPGRADE' then raise exception 'upgrade item must be BASIC_TO_PRO_UPGRADE'; end if;
  select count(*) into v_alloc from public.qr_codes where current_order_item_id=p_upgrade_order_item_id;
  if v_alloc >= oi.quantity then raise exception 'upgrade quantity is fully allocated'; end if;
  select * into bp from public.business_profiles where id=p_business_profile_id for update;
  if not found then raise exception 'business profile not found'; end if;
  select customer_user_id into v_order_customer from public.orders where id=p_upgrade_order_id;
  if v_order_customer is null then
    if p_manual_identity_verified is distinct from true or nullif(btrim(p_reason),'') is null then
      raise exception 'offline customer upgrade requires manual identity verification and reason';
    end if;
  elsif v_order_customer is distinct from bp.owner_user_id then
    raise exception 'upgrade order customer must match business profile owner';
  end if;
  if bp.business_status<>'active' or p_public_page_verified is distinct from true then
    raise exception 'Pro profile must be active and public page readiness confirmed before upgrade';
  end if;

  select * into q from public.qr_codes where id=p_qr_id for update;
  if not found or q.assignment_status<>'active' or q.product_mode<>'basic' then
    raise exception 'only an active Basic QR can be upgraded';
  end if;

  update public.qr_codes set product_mode='pro',business_profile_id=p_business_profile_id,
    google_review_url=null,current_order_id=p_upgrade_order_id,current_order_item_id=p_upgrade_order_item_id
  where id=p_qr_id;
  v_result := jsonb_build_object('qr_id',p_qr_id,'product_mode','pro','business_profile_id',p_business_profile_id,
    'origin_order_id',q.origin_order_id,'origin_order_item_id',q.origin_order_item_id,
    'current_order_id',p_upgrade_order_id,'current_order_item_id',p_upgrade_order_item_id);
  perform private.write_audit(p_operation_key,v_hash,v_actor,'qr.upgrade_basic_to_pro','qr_code',p_qr_id,
    to_jsonb(q),v_result,v_result,p_reason);
  return v_result;
end;
$$;
revoke all on function public.admin_upgrade_basic_to_pro(uuid,uuid,uuid,uuid,uuid,boolean,text,boolean) from public, anon;
grant execute on function public.admin_upgrade_basic_to_pro(uuid,uuid,uuid,uuid,uuid,boolean,text,boolean) to authenticated;

create or replace function public.admin_create_business_site(
  p_operation_key uuid,
  p_order_id uuid,
  p_order_item_id uuid,
  p_slug text,
  p_business_profile_id uuid default null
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
  v_alloc bigint;
  v_site_id uuid := gen_random_uuid();
  v_hash text;
  v_payload jsonb;
  v_existing jsonb;
  v_result jsonb;
  v_customer uuid;
begin
  if p_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' or length(p_slug) not between 2 and 60
     or p_slug in ('admin','api','auth','login','signup','dashboard','business','q','_next','assets','static') then
    raise exception 'invalid or reserved site slug';
  end if;
  v_payload := jsonb_build_object('order_id',p_order_id,'order_item_id',p_order_item_id,
    'slug',p_slug,'business_profile_id',p_business_profile_id);
  v_hash := encode(extensions.digest(v_payload::text,'sha256'),'hex');
  v_existing := private.idempotency_result(p_operation_key,v_actor,'site.create',v_hash);
  if v_existing is not null then return v_existing; end if;

  select * into oi from public.order_items where id=p_order_item_id and order_id=p_order_id for update;
  if not found or oi.product_code<>'CUSTOM_WEBSITE' then raise exception 'order item must be CUSTOM_WEBSITE'; end if;
  select count(*) into v_alloc from public.business_sites where order_item_id=p_order_item_id;
  if v_alloc >= oi.quantity then raise exception 'website quantity is fully allocated'; end if;
  select customer_user_id into v_customer from public.orders where id=p_order_id;
  if p_business_profile_id is not null then
    select * into bp from public.business_profiles where id=p_business_profile_id for update;
    if not found or v_customer is null or bp.owner_user_id is distinct from v_customer then
      raise exception 'business profile owner must match the linked order customer';
    end if;
  end if;
  insert into public.business_sites(id,business_profile_id,order_id,order_item_id,slug)
  values(v_site_id,p_business_profile_id,p_order_id,p_order_item_id,p_slug);
  v_result := jsonb_build_object('business_site_id',v_site_id,'slug',p_slug,'site_status','planned');
  perform private.write_audit(p_operation_key,v_hash,v_actor,'site.create','business_site',v_site_id,null,v_result,v_result,null);
  return v_result;
end;
$$;
revoke all on function public.admin_create_business_site(uuid,uuid,uuid,text,uuid) from public, anon;
grant execute on function public.admin_create_business_site(uuid,uuid,uuid,text,uuid) to authenticated;

create or replace function public.admin_transition_business_site(
  p_operation_key uuid,
  p_site_id uuid,
  p_new_status text,
  p_deployment_reference text default null,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_active_admin();
  s public.business_sites%rowtype;
  v_hash text;
  v_payload jsonb;
  v_existing jsonb;
  v_result jsonb;
begin
  if p_new_status not in ('in_progress','testing','live','paused','retired') then raise exception 'unsupported site status'; end if;
  if p_new_status='retired' and nullif(btrim(p_reason),'') is null then raise exception 'retirement reason is required'; end if;
  v_payload := jsonb_build_object('site_id',p_site_id,'new_status',p_new_status,
    'deployment_reference',p_deployment_reference,'reason',p_reason);
  v_hash := encode(extensions.digest(v_payload::text,'sha256'),'hex');
  v_existing := private.idempotency_result(p_operation_key,v_actor,'site.transition',v_hash);
  if v_existing is not null then return v_existing; end if;
  select * into s from public.business_sites where id=p_site_id for update;
  if not found then raise exception 'site not found'; end if;
  if s.site_status='retired' then raise exception 'retired site is terminal'; end if;
  if not (
    (s.site_status='planned' and p_new_status in ('in_progress','retired'))
    or (s.site_status='in_progress' and p_new_status in ('testing','retired'))
    or (s.site_status='testing' and p_new_status in ('live','in_progress','retired'))
    or (s.site_status='live' and p_new_status in ('paused','retired'))
    or (s.site_status='paused' and p_new_status in ('live','retired'))
  ) then raise exception 'invalid site transition'; end if;
  if p_new_status='live' and nullif(btrim(p_deployment_reference),'') is null then
    raise exception 'live site requires verified deployment reference';
  end if;
  update public.business_sites set site_status=p_new_status,
    deployment_reference=case when p_new_status='live' then p_deployment_reference else deployment_reference end,
    deployed_at=case when p_new_status='live' then coalesce(deployed_at,now()) else deployed_at end,
    last_updated_at=case when p_new_status='live' then now() else last_updated_at end
  where id=p_site_id;
  v_result := jsonb_build_object('business_site_id',p_site_id,'site_status',p_new_status);
  perform private.write_audit(p_operation_key,v_hash,v_actor,'site.transition','business_site',p_site_id,
    to_jsonb(s),v_result,v_result,p_reason);
  return v_result;
end;
$$;
revoke all on function public.admin_transition_business_site(uuid,uuid,text,text,text) from public, anon;
grant execute on function public.admin_transition_business_site(uuid,uuid,text,text,text) to authenticated;

commit;
