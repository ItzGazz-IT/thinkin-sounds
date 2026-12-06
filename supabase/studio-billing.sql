begin;
create table if not exists public.studio_billing_documents (
  id uuid primary key,
  document_number bigint generated always as identity unique,
  kind text not null check (kind in ('invoice', 'quote')),
  customer_name text not null check (char_length(btrim(customer_name)) between 1 and 120),
  customer_email text not null check (char_length(customer_email) between 3 and 254),
  description text not null check (char_length(btrim(description)) between 1 and 240),
  due_on date,
  amount_cents integer not null check (amount_cents between 1 and 100000000),
  notes text check (char_length(notes) <= 1200),
  issued_on date not null default ((now() at time zone 'Africa/Johannesburg')::date)
);
alter table public.studio_billing_documents enable row level security;
revoke all on public.studio_billing_documents from public, anon, authenticated;
grant select on public.studio_billing_documents to authenticated;
grant insert (id, kind, customer_name, customer_email, description, due_on, amount_cents, notes)
  on public.studio_billing_documents to authenticated;
drop policy if exists studio_billing_read on public.studio_billing_documents;
create policy studio_billing_read on public.studio_billing_documents for select to authenticated
  using ((select public.is_studio_sales_admin()));
drop policy if exists studio_billing_create on public.studio_billing_documents;
create policy studio_billing_create on public.studio_billing_documents for insert to authenticated
  with check ((select public.is_studio_sales_admin()));
commit;
