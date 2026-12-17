-- Migration: 20261217_005_basic_qr_activation_batch_hold_guard.sql
-- Purpose:
-- Prevent Basic QR activation while its production batch is held
-- or is outside the permitted printed/closed lifecycle states.
--
-- Lock order:
-- QR batch first, then QR row.
-- This matches the QR batch lifecycle's locking order.

begin;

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
  v_batch_id uuid;
  v_payload jsonb;
  v_hash text;
  v_existing jsonb;
  v_result jsonb;
begin
  -- Validate the destination and explicit operator confirmation.
  if not private.is_approved_google_review_url(p_google_review_url)
     or p_manually_opened_and_verified is distinct from true then
    raise exception
      'HTTPS destination and explicit manual verification are required';
  end if;

  v_payload := jsonb_build_object(
    'qr_id', p_qr_id,
    'google_review_url', p_google_review_url,
    'manually_opened_and_verified',
      p_manually_opened_and_verified
  );

  v_hash := encode(
    extensions.digest(v_payload::text, 'sha256'),
    'hex'
  );

  v_existing := private.idempotency_result(
    p_operation_key,
    v_actor,
    'qr.activate_basic',
    v_hash
  );

  if v_existing is not null then
    return v_existing;
  end if;

  -- Read the batch reference before taking locks.
  select batch_id
  into v_batch_id
  from public.qr_codes
  where id = p_qr_id;

  if v_batch_id is null then
    raise exception 'QR not found or QR has no production batch';
  end if;

  -- Lock and validate the batch before locking the QR row.
  -- Activation is prohibited during either type of hold.
  perform 1
  from public.qr_batches
  where id = v_batch_id
    and status in ('printed', 'closed')
    and hold_level = 'none'
  for update;

  if not found then
    raise exception
      'QR batch must be printed or production-closed and have no hold';
  end if;

  -- Lock the QR only after the batch lock.
  select *
  into q
  from public.qr_codes
  where id = p_qr_id
  for update;

  if not found
     or q.batch_id <> v_batch_id
     or q.product_mode <> 'basic'
     or q.assignment_status <> 'assigned' then
    raise exception 'QR must be an assigned Basic QR';
  end if;

  update public.qr_codes
  set
    assignment_status = 'active',
    google_review_url = p_google_review_url,
    activated_at = now()
  where id = p_qr_id;

  v_result := jsonb_build_object(
    'qr_id', p_qr_id,
    'assignment_status', 'active',
    'product_mode', 'basic'
  );

  perform private.write_audit(
    p_operation_key,
    v_hash,
    v_actor,
    'qr.activate_basic',
    'qr_code',
    p_qr_id,
    to_jsonb(q),
    v_result,
    v_result,
    'Admin confirmed manual destination verification'
  );

  return v_result;
end;
$$;

-- Preserve authenticated-only RPC access.
revoke all on function public.admin_activate_basic_qr(
  uuid, uuid, text, boolean
) from public, anon;

grant execute on function public.admin_activate_basic_qr(
  uuid, uuid, text, boolean
) to authenticated;

commit;