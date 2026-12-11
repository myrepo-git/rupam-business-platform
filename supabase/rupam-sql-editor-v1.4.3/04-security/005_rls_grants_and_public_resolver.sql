-- Stage 5: RLS, direct table grants and minimal public QR resolution.
begin;

create or replace function private.is_active_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id=auth.uid() and p.role='admin' and p.account_status='active'
  );
$$;
revoke all on function private.is_active_admin() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_active_admin() to authenticated;

alter table public.profiles enable row level security;
alter table public.business_profiles enable row level security;
alter table public.qr_batches enable row level security;
alter table public.qr_codes enable row level security;
alter table public.registration_requests enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.business_sites enable row level security;
alter table public.admin_audit_logs enable row level security;

-- Remove default broad grants before adding the deliberately narrow read surface.
revoke all on table public.profiles, public.business_profiles, public.qr_batches,
  public.qr_codes, public.registration_requests, public.orders, public.order_items,
  public.business_sites, public.admin_audit_logs from public, anon, authenticated;

grant select on public.profiles to authenticated;
grant select on public.business_profiles to authenticated;
grant select on public.qr_batches, public.qr_codes, public.orders, public.order_items,
  public.business_sites, public.admin_audit_logs to authenticated;

create policy profiles_select_self_or_admin on public.profiles
for select to authenticated
using (id=auth.uid() or private.is_active_admin());

create policy business_profiles_select_owner_or_admin on public.business_profiles
for select to authenticated
using (owner_user_id=auth.uid() or private.is_active_admin());

create policy qr_batches_admin_read on public.qr_batches
for select to authenticated using (private.is_active_admin());

create policy qr_codes_admin_read on public.qr_codes
for select to authenticated using (private.is_active_admin());

create policy orders_admin_read on public.orders
for select to authenticated using (private.is_active_admin());

create policy order_items_admin_read on public.order_items
for select to authenticated using (private.is_active_admin());

create policy business_sites_admin_read on public.business_sites
for select to authenticated using (private.is_active_admin());

create policy audit_admin_read on public.admin_audit_logs
for select to authenticated using (private.is_active_admin());

-- No direct INSERT/UPDATE/DELETE grants are given to anon/authenticated.
-- All writes must pass through the explicitly granted SECURITY DEFINER RPCs.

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

  -- Quarantine takes precedence over every per-QR state, including paused.
  if b.status='quarantined' then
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

commit;
