-- Stage 6: remaining high-impact admin controls.
begin;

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
  bp public.business_profiles%rowtype;
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_result jsonb;
begin
  if p_new_status not in ('active','paused','retired') then raise exception 'unsupported business status'; end if;
  if p_new_status in ('paused','retired') and nullif(btrim(p_reason),'') is null then
    raise exception 'reason is required for pause or retirement';
  end if;
  if p_new_status='active' and p_public_page_verified is distinct from true then
    raise exception 'public business page readiness must be confirmed before activation';
  end if;
  v_payload := jsonb_build_object('business_profile_id',p_business_profile_id,'new_status',p_new_status,
    'public_page_verified',p_public_page_verified,'reason',p_reason);
  v_hash := encode(extensions.digest(v_payload::text,'sha256'),'hex');
  v_existing := private.idempotency_result(p_operation_key,v_actor,'business_profile.status',v_hash);
  if v_existing is not null then return v_existing; end if;
  select * into bp from public.business_profiles where id=p_business_profile_id for update;
  if not found then raise exception 'business profile not found'; end if;
  if bp.business_status='retired' then raise exception 'retired business profile is terminal'; end if;
  if p_new_status=bp.business_status then raise exception 'business profile is already in the requested status'; end if;
  if not (
    (bp.business_status='draft' and p_new_status in ('active','retired'))
    or (bp.business_status='active' and p_new_status in ('paused','retired'))
    or (bp.business_status='paused' and p_new_status in ('active','retired'))
  ) then raise exception 'business status transition is not allowed'; end if;
  update public.business_profiles set business_status=p_new_status where id=p_business_profile_id;
  v_result := jsonb_build_object('business_profile_id',p_business_profile_id,'business_status',p_new_status);
  perform private.write_audit(p_operation_key,v_hash,v_actor,'business_profile.status','business_profile',p_business_profile_id,
    to_jsonb(bp),v_result,v_result,p_reason);
  return v_result;
end;
$$;
revoke all on function public.admin_set_business_status(uuid,uuid,text,boolean,text) from public, anon;
grant execute on function public.admin_set_business_status(uuid,uuid,text,boolean,text) to authenticated;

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
  if p_google_review_url is null or p_google_review_url !~* '^https://'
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

create or replace function public.admin_set_order_fulfilment(
  p_operation_key uuid,
  p_order_id uuid,
  p_new_status text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_active_admin();
  o public.orders%rowtype;
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_result jsonb;
begin
  if p_new_status not in ('not_started','in_progress','partially_fulfilled','fulfilled','cancelled') then
    raise exception 'unsupported fulfilment status';
  end if;
  v_payload := jsonb_build_object('order_id',p_order_id,'new_status',p_new_status,'reason',p_reason);
  v_hash := encode(extensions.digest(v_payload::text,'sha256'),'hex');
  v_existing := private.idempotency_result(p_operation_key,v_actor,'order.fulfilment',v_hash);
  if v_existing is not null then return v_existing; end if;
  select * into o from public.orders where id=p_order_id for update;
  if not found then raise exception 'order not found'; end if;
  if p_new_status=o.fulfilment_status then raise exception 'order is already in the requested fulfilment status'; end if;
  if not (
    (o.fulfilment_status='not_started' and p_new_status in ('in_progress','cancelled'))
    or (o.fulfilment_status='in_progress' and p_new_status in ('partially_fulfilled','fulfilled','cancelled'))
    or (o.fulfilment_status='partially_fulfilled' and p_new_status in ('in_progress','fulfilled','cancelled'))
  ) then raise exception 'fulfilment status transition is not allowed; fulfilled and cancelled are terminal'; end if;
  if p_new_status='cancelled' and nullif(btrim(p_reason),'') is null then
    raise exception 'cancellation reason is required';
  end if;
  update public.orders set fulfilment_status=p_new_status where id=p_order_id;
  v_result := jsonb_build_object('order_id',p_order_id,'fulfilment_status',p_new_status);
  perform private.write_audit(p_operation_key,v_hash,v_actor,'order.fulfilment','order',p_order_id,
    to_jsonb(o),v_result,v_result,p_reason);
  return v_result;
end;
$$;
revoke all on function public.admin_set_order_fulfilment(uuid,uuid,text,text) from public, anon;
grant execute on function public.admin_set_order_fulfilment(uuid,uuid,text,text) to authenticated;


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
  if p_google_review_url is null or p_google_review_url !~* '^https://'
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

commit;
