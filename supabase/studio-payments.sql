begin;
create table if not exists public.studio_invoice_payments (
  id uuid primary key,
  invoice_id uuid not null references public.studio_billing_documents(id),
  received_on date not null,
  amount_cents integer not null check (amount_cents > 0),
  method text not null check (method in ('Cash', 'EFT', 'Other')),
  reference text check (char_length(reference) <= 140),
  recorded_at timestamptz not null default now(),
  confirmed_at timestamptz
);
create index if not exists studio_invoice_payments_invoice_idx on public.studio_invoice_payments(invoice_id);
alter table public.studio_invoice_payments enable row level security;
revoke all on public.studio_invoice_payments from public, anon, authenticated;
grant select on public.studio_invoice_payments to authenticated;
create policy studio_invoice_payments_read on public.studio_invoice_payments for select to authenticated
  using ((select public.is_studio_sales_admin()));

create or replace function public.admin_record_invoice_payment(payment_id uuid, document_id uuid, payment_date date,
  amount integer, payment_method text, payment_reference text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.is_studio_sales_admin() is distinct from true then
    raise insufficient_privilege;
  end if;
  if not exists (select 1 from public.studio_billing_documents where id = document_id and kind = 'invoice') then
    raise exception 'Select an invoice to record a payment.';
  end if;
  if payment_date > (now() at time zone 'Africa/Johannesburg')::date then
    raise exception 'The payment date cannot be in the future.';
  end if;
  insert into public.studio_invoice_payments (id,invoice_id,received_on,amount_cents,method,reference)
  values (payment_id,document_id,payment_date,amount,payment_method,nullif(btrim(payment_reference),''))
  on conflict (id) do nothing;
  if not found and not exists (
    select 1 from public.studio_invoice_payments p
    where p.id = payment_id and p.invoice_id = document_id and p.received_on = payment_date
      and p.amount_cents = amount and p.method = payment_method
      and p.reference is not distinct from nullif(btrim(payment_reference),'')
  ) then
    raise exception 'This submission ID already belongs to a payment with different details.';
  end if;
end;
$$;

create function public.admin_confirm_invoice_payment(payment_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  payment public.studio_invoice_payments%rowtype;
  invoice_total integer;
  confirmed_total bigint;
begin
  if public.is_studio_sales_admin() is distinct from true then
    raise insufficient_privilege;
  end if;
  select p.* into payment from public.studio_invoice_payments p where p.id = payment_id;
  if not found then raise exception 'Payment not found.'; end if;
  select d.amount_cents into invoice_total from public.studio_billing_documents d
    where d.id = payment.invoice_id and d.kind = 'invoice' for update;
  if not found then raise exception 'Invoice not found.'; end if;
  select p.* into payment from public.studio_invoice_payments p where p.id = payment_id;
  if payment.confirmed_at is not null then return; end if;
  select coalesce(sum(p.amount_cents),0) into confirmed_total from public.studio_invoice_payments p
    where p.invoice_id = payment.invoice_id and p.confirmed_at is not null;
  if confirmed_total + payment.amount_cents > invoice_total then
    raise exception 'This payment exceeds the remaining invoice balance.';
  end if;
  update public.studio_invoice_payments p set confirmed_at = now() where p.id = payment_id;
end;
$$;

create function public.admin_sales_dashboard()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare summary jsonb;
begin
  if public.is_studio_sales_admin() is distinct from true then
    raise insufficient_privilege;
  end if;
  select jsonb_build_object(
    'online_amount', (select coalesce(sum(amount),0) from public.beat_download_orders where paid_at is not null and test_mode is false),
    'online_count', (select count(*) from public.beat_download_orders where paid_at is not null and test_mode is false),
    'offline_amount', (select coalesce(sum(amount_cents),0) from public.studio_manual_sales),
    'offline_count', (select count(*) from public.studio_manual_sales),
    'unrecorded_count', (select count(*) from public.studio_manual_sales where amount_cents is null),
    'invoice_confirmed', (select coalesce(sum(amount_cents),0) from public.studio_invoice_payments where confirmed_at is not null),
    'invoice_balance', (select coalesce(sum(amount_cents),0) from public.studio_billing_documents where kind='invoice')
      - (select coalesce(sum(amount_cents),0) from public.studio_invoice_payments where confirmed_at is not null),
    'pending_count', (select count(*) from public.studio_invoice_payments where confirmed_at is null)
  ) into summary;
  return summary;
end;
$$;
revoke all on function public.admin_record_invoice_payment(uuid,uuid,date,integer,text,text), public.admin_confirm_invoice_payment(uuid), public.admin_sales_dashboard() from public, anon, authenticated;
grant execute on function public.admin_record_invoice_payment(uuid,uuid,date,integer,text,text), public.admin_confirm_invoice_payment(uuid), public.admin_sales_dashboard() to authenticated;
commit;
