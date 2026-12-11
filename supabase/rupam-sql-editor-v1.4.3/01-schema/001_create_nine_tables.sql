-- Rupam Business Platform v1.4.3
-- Stage 1: create the nine application tables and their declarative constraints.
-- Execute as one complete script in Supabase SQL Editor. Do not run on a non-empty app schema.
begin;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to postgres, service_role;

-- pgcrypto is already installed in the supplied preflight. Keep it in extensions.
create extension if not exists pgcrypto with schema extensions;
DO $$
DECLARE v_extension_schema text;
BEGIN
  SELECT n.nspname INTO v_extension_schema
  FROM pg_catalog.pg_extension e
  JOIN pg_catalog.pg_namespace n ON n.oid=e.extnamespace
  WHERE e.extname='pgcrypto';
  IF v_extension_schema IS DISTINCT FROM 'extensions' THEN
    RAISE EXCEPTION 'pgcrypto must be installed in the extensions schema; found schema: %', v_extension_schema;
  END IF;
END;
$$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete restrict,
  display_name text,
  role text not null default 'customer' check (role in ('customer','admin')),
  account_status text not null default 'active' check (account_status in ('active','suspended','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.business_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null unique references public.profiles(id) on delete restrict,
  business_name text not null check (nullif(btrim(business_name),'') is not null),
  description text,
  logo_path text,
  phone text,
  whatsapp_number text,
  address text,
  maps_url text,
  google_review_url text,
  website_url text,
  social_links jsonb,
  business_status text not null default 'draft'
    check (business_status in ('draft','active','paused','retired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint business_profiles_maps_https check (maps_url is null or maps_url ~* '^https://'),
  constraint business_profiles_website_https check (website_url is null or website_url ~* '^https://'),
  constraint business_profiles_review_https check (google_review_url is null or google_review_url ~* '^https://'),
  constraint business_profiles_social_object check (social_links is null or jsonb_typeof(social_links) = 'object'),
  constraint business_profiles_logo_path check (logo_path is null or (logo_path !~* '^https?://' and logo_path !~ '(^|/)\.\.(/|$)'))
);

create table public.qr_batches (
  id uuid primary key default gen_random_uuid(),
  batch_code text not null unique check (nullif(btrim(batch_code),'') is not null),
  status text not null default 'generated'
    check (status in ('generated','quality_checked','print_approved','printed','closed','quarantined')),
  pre_quarantine_status text
    check (pre_quarantine_status is null or pre_quarantine_status in ('generated','quality_checked','print_approved','printed')),
  planned_count integer not null check (planned_count > 0),
  generator_version text not null check (nullif(btrim(generator_version),'') is not null),
  manifest_path text,
  manifest_sha256 text check (manifest_sha256 is null or manifest_sha256 ~ '^[0-9a-f]{64}$'),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  quality_checked_by uuid references public.profiles(id) on delete restrict,
  quality_checked_at timestamptz,
  print_approved_by uuid references public.profiles(id) on delete restrict,
  print_approved_at timestamptz,
  printed_at timestamptz,
  closed_at timestamptz,
  internal_notes text,
  updated_at timestamptz not null default now(),
  constraint qr_batches_manifest_pair check (
    (manifest_path is null and manifest_sha256 is null)
    or (manifest_path is not null and manifest_sha256 is not null)
  ),
  constraint qr_batches_manifest_private_path check (manifest_path is null or (manifest_path !~* '^https?://' and manifest_path !~ '(^|/)\.\.(/|$)')),
  constraint qr_batches_qc_pair check (
    (quality_checked_by is null and quality_checked_at is null)
    or (quality_checked_by is not null and quality_checked_at is not null)
  ),
  constraint qr_batches_approval_pair check (
    (print_approved_by is null and print_approved_at is null)
    or (print_approved_by is not null and print_approved_at is not null)
  ),
  constraint qr_batches_printed_timestamp check ((status <> 'printed' and status <> 'closed') or printed_at is not null),
  constraint qr_batches_closed_timestamp check ((status <> 'closed') or closed_at is not null),
  constraint qr_batches_quarantine_origin check (
    (status = 'quarantined' and pre_quarantine_status is not null)
    or (status <> 'quarantined' and pre_quarantine_status is null)
  )
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique check (nullif(btrim(order_number),'') is not null),
  customer_name text not null check (nullif(btrim(customer_name),'') is not null),
  business_name text,
  phone text not null check (nullif(btrim(phone),'') is not null),
  email text,
  address text,
  customer_user_id uuid references public.profiles(id) on delete restrict,
  order_date timestamptz not null default now(),
  expected_delivery_date date,
  subtotal numeric(12,2) not null default 0 check (subtotal >= 0),
  adjustment_amount numeric(12,2) not null default 0,
  total_amount numeric(12,2) not null default 0 check (total_amount >= 0),
  fulfilment_status text not null default 'not_started'
    check (fulfilment_status in ('not_started','in_progress','partially_fulfilled','fulfilled','cancelled')),
  internal_notes text,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_total_arithmetic check (total_amount = subtotal + adjustment_amount)
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  product_code text not null
    check (product_code in ('BASIC_QR','SMART_QR_PRO','BASIC_TO_PRO_UPGRADE','CUSTOM_WEBSITE','WEBSITE_UPDATE')),
  product_name text not null check (nullif(btrim(product_name),'') is not null),
  quantity integer not null check (quantity > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  line_total numeric(14,2) generated always as (quantity::numeric * unit_price) stored,
  created_at timestamptz not null default now(),
  constraint order_items_id_order_id_key unique (id, order_id)
);

create table public.qr_codes (
  id uuid primary key default gen_random_uuid(),
  public_id text not null unique
    check (public_id ~ '^[0-7][0-9A-HJKMNP-TV-Z]{25}$'),
  batch_id uuid not null references public.qr_batches(id) on delete restrict,
  inventory_status text not null default 'generated'
    check (inventory_status in ('generated','print_ready','printed','voided')),
  assignment_status text not null default 'unassigned'
    check (assignment_status in ('unassigned','assigned','active','paused','retired')),
  product_mode text check (product_mode in ('basic','pro')),
  business_profile_id uuid references public.business_profiles(id) on delete restrict,
  origin_order_id uuid,
  origin_order_item_id uuid,
  current_order_id uuid,
  current_order_item_id uuid,
  google_review_url text,
  asset_path text,
  asset_sha256 text check (asset_sha256 is null or asset_sha256 ~ '^[0-9a-f]{64}$'),
  assigned_at timestamptz,
  activated_at timestamptz,
  paused_at timestamptz,
  retired_at timestamptz,
  voided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint qr_codes_origin_item_order_fk
    foreign key (origin_order_item_id, origin_order_id)
    references public.order_items(id, order_id) on delete restrict,
  constraint qr_codes_current_item_order_fk
    foreign key (current_order_item_id, current_order_id)
    references public.order_items(id, order_id) on delete restrict,
  constraint qr_codes_identity_refs_pair check (
    (origin_order_id is null and origin_order_item_id is null)
    or (origin_order_id is not null and origin_order_item_id is not null)
  ),
  constraint qr_codes_current_refs_pair check (
    (current_order_id is null and current_order_item_id is null)
    or (current_order_id is not null and current_order_item_id is not null)
  ),
  constraint qr_codes_asset_pair check (
    (asset_path is null and asset_sha256 is null)
    or (asset_path is not null and asset_sha256 is not null)
  ),
  constraint qr_codes_asset_private_path check (asset_path is null or (asset_path !~* '^https?://' and asset_path !~ '(^|/)\.\.(/|$)')),
  constraint qr_codes_state_combination check (
    (inventory_status = 'generated' and assignment_status = 'unassigned'
      and product_mode is null and business_profile_id is null
      and origin_order_id is null and current_order_id is null
      and google_review_url is null and assigned_at is null
      and activated_at is null and paused_at is null and retired_at is null and voided_at is null)
    or
    (inventory_status = 'print_ready' and assignment_status = 'unassigned'
      and product_mode is null and business_profile_id is null
      and origin_order_id is null and current_order_id is null
      and google_review_url is null and assigned_at is null
      and activated_at is null and paused_at is null and retired_at is null and voided_at is null
      and asset_path is not null and asset_sha256 is not null)
    or
    (inventory_status = 'printed' and assignment_status = 'unassigned'
      and product_mode is null and business_profile_id is null
      and origin_order_id is null and current_order_id is null
      and google_review_url is null and assigned_at is null
      and activated_at is null and paused_at is null and retired_at is null and voided_at is null)
    or
    (inventory_status = 'printed' and assignment_status = 'assigned'
      and product_mode in ('basic','pro') and origin_order_id is not null and current_order_id is not null
      and assigned_at is not null and activated_at is null and paused_at is null and retired_at is null and voided_at is null
      and ((product_mode='basic' and business_profile_id is null and google_review_url is null)
        or (product_mode='pro' and business_profile_id is not null and google_review_url is null)))
    or
    (inventory_status = 'printed' and assignment_status = 'active'
      and product_mode='basic' and business_profile_id is null and google_review_url is not null
      and origin_order_id is not null and current_order_id is not null
      and assigned_at is not null and activated_at is not null and paused_at is null and retired_at is null and voided_at is null)
    or
    (inventory_status = 'printed' and assignment_status = 'active'
      and product_mode='pro' and business_profile_id is not null and google_review_url is null
      and origin_order_id is not null and current_order_id is not null
      and assigned_at is not null and activated_at is not null and paused_at is null and retired_at is null and voided_at is null)
    or
    (inventory_status = 'printed' and assignment_status = 'paused'
      and product_mode in ('basic','pro') and origin_order_id is not null and current_order_id is not null
      and assigned_at is not null and activated_at is not null and paused_at is not null and retired_at is null and voided_at is null
      and ((product_mode='basic' and business_profile_id is null)
        or (product_mode='pro' and business_profile_id is not null and google_review_url is null)))
    or
    (inventory_status = 'printed' and assignment_status = 'retired'
      and product_mode in ('basic','pro') and origin_order_id is not null and current_order_id is not null
      and assigned_at is not null and retired_at is not null and voided_at is null
      and ((product_mode='basic' and business_profile_id is null)
        or (product_mode='pro' and business_profile_id is not null and google_review_url is null)))
    or
    (inventory_status='voided' and assignment_status='unassigned'
      and product_mode is null and business_profile_id is null
      and origin_order_id is null and current_order_id is null
      and google_review_url is null and voided_at is not null
      and assigned_at is null and activated_at is null and paused_at is null and retired_at is null)
  )
);

create table public.registration_requests (
  id uuid primary key default gen_random_uuid(),
  requester_user_id uuid not null references public.profiles(id) on delete restrict,
  business_name text not null check (nullif(btrim(business_name),'') is not null),
  contact_name text,
  phone text not null check (nullif(btrim(phone),'') is not null),
  related_order_id uuid references public.orders(id) on delete restrict,
  request_status text not null default 'pending'
    check (request_status in ('pending','approved','rejected','withdrawn')),
  reviewed_by uuid references public.profiles(id) on delete restrict,
  reviewed_at timestamptz,
  internal_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint registration_review_pair check (
    (request_status in ('pending','withdrawn') and reviewed_by is null and reviewed_at is null)
    or (request_status in ('approved','rejected') and reviewed_by is not null and reviewed_at is not null)
  )
);

create table public.business_sites (
  id uuid primary key default gen_random_uuid(),
  business_profile_id uuid references public.business_profiles(id) on delete restrict,
  order_id uuid not null references public.orders(id) on delete restrict,
  order_item_id uuid not null,
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and length(slug) between 2 and 60),
  site_status text not null default 'planned'
    check (site_status in ('planned','in_progress','testing','live','paused','retired')),
  deployment_reference text,
  deployed_at timestamptz,
  last_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint business_sites_order_item_fk
    foreign key (order_item_id, order_id)
    references public.order_items(id, order_id) on delete restrict,
  constraint business_sites_live_requires_deployment
    check (site_status <> 'live' or (deployment_reference is not null and deployed_at is not null))
);

create table public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  operation_key uuid not null unique,
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
  actor_user_id uuid references public.profiles(id) on delete restrict,
  action text not null check (nullif(btrim(action),'') is not null),
  entity_type text not null check (entity_type in ('order','order_item','qr_batch','qr_code','registration_request','business_profile','business_site','profile')),
  entity_id uuid not null,
  before_data jsonb,
  after_data jsonb,
  result_data jsonb not null default '{}'::jsonb,
  reason text,
  created_at timestamptz not null default now()
);

-- Composite FK targets and common lookup indexes.
create index qr_codes_batch_id_idx on public.qr_codes(batch_id);
create index qr_codes_assignment_inventory_idx on public.qr_codes(assignment_status, inventory_status);
create index qr_codes_business_profile_id_idx on public.qr_codes(business_profile_id) where business_profile_id is not null;
create index qr_codes_origin_order_item_idx on public.qr_codes(origin_order_id, origin_order_item_id);
create index qr_codes_current_order_item_idx on public.qr_codes(current_order_id, current_order_item_id);
create unique index qr_codes_asset_path_unique_idx on public.qr_codes(asset_path) where asset_path is not null;
create index registration_requests_status_created_idx on public.registration_requests(request_status, created_at);
create index registration_requests_requester_idx on public.registration_requests(requester_user_id);
create unique index registration_one_pending_per_requester_idx on public.registration_requests(requester_user_id) where request_status='pending';
create index orders_order_date_idx on public.orders(order_date);
create index orders_fulfilment_status_idx on public.orders(fulfilment_status);
create index orders_customer_user_id_idx on public.orders(customer_user_id) where customer_user_id is not null;
create index order_items_order_id_idx on public.order_items(order_id);
create index business_sites_order_id_idx on public.business_sites(order_id);
create index business_sites_business_profile_idx on public.business_sites(business_profile_id) where business_profile_id is not null;
create index admin_audit_actor_created_idx on public.admin_audit_logs(actor_user_id, created_at);
create index admin_audit_entity_created_idx on public.admin_audit_logs(entity_type, entity_id, created_at);
create index qr_batches_status_created_idx on public.qr_batches(status, created_at);

-- Keep the application tables inaccessible while the remaining setup scripts are applied.
revoke all on table public.profiles, public.business_profiles, public.qr_batches,
  public.qr_codes, public.registration_requests, public.orders, public.order_items,
  public.business_sites, public.admin_audit_logs from public, anon, authenticated;

commit;
