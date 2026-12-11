-- ONE-TIME TEMPLATE. Do not execute until all schema/operation/security scripts are applied.
-- Replace the email literal below with the exact confirmed email of your intended admin.
-- Execute as postgres from Supabase SQL Editor. This does not create an Auth user.
begin;
do $$
declare
  v_email text := lower('REPLACE_WITH_CONFIRMED_ADMIN_EMAIL');
  v_user_id uuid;
begin
  if v_email = 'replace_with_confirmed_admin_email' or position('@' in v_email)=0 then
    raise exception 'Replace the admin email placeholder before execution';
  end if;
  if exists (select 1 from public.profiles where role='admin' and account_status='active') then
    raise exception 'An active administrator already exists; bootstrap is one-time only';
  end if;
  select u.id into v_user_id
  from auth.users u
  where lower(u.email)=v_email and u.email_confirmed_at is not null;
  if v_user_id is null then
    raise exception 'No Auth user with this confirmed email exists';
  end if;
  insert into public.profiles(id,display_name,role,account_status)
  select u.id, nullif(btrim(u.raw_user_meta_data->>'full_name'),''), 'customer', 'active'
  from auth.users u where u.id=v_user_id
  on conflict (id) do nothing;
  update public.profiles set role='admin',account_status='active' where id=v_user_id;
  if not found then raise exception 'Profile bootstrap failed'; end if;
end;
$$;
commit;

-- Verify the intended account is the only active administrator:
select p.id, u.email, p.role, p.account_status
from public.profiles p
join auth.users u on u.id=p.id
where p.role='admin' and p.account_status='active';
