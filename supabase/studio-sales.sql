begin;
create table if not exists public.studio_manual_sales (
  id uuid primary key,
  sale_date date not null,
  artist text not null check (length(btrim(artist)) between 1 and 120),
  item text not null check (length(btrim(item)) between 1 and 160),
  licence text check (length(licence) <= 100),
  payment_method text not null check (payment_method in ('Cash','EFT','Other')),
  amount_cents integer check (amount_cents between 1 and 100000000),
  recorded_at timestamptz not null default now()
);

alter table public.studio_manual_sales enable row level security;
revoke all on public.studio_manual_sales from public, anon, authenticated;
grant select, insert on public.studio_manual_sales to authenticated;
drop policy if exists studio_staff_read_sales on public.studio_manual_sales;
create policy studio_staff_read_sales on public.studio_manual_sales for select
  to authenticated using ((select public.is_studio_admin()));
drop policy if exists studio_staff_add_sales on public.studio_manual_sales;
create policy studio_staff_add_sales on public.studio_manual_sales for insert
  to authenticated with check ((select public.is_studio_admin()));

create or replace function public.admin_paid_beat_sales(page_offset integer default 0)
returns table (reference text, paid_at timestamptz, item text, licence text, amount_cents integer)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if public.is_studio_admin() is distinct from true then
    raise insufficient_privilege using message = 'Studio staff access required';
  end if;
  return query
    select o.reference::text, o.paid_at,
      coalesce(j.data->>'beat_title', j.data->>'beat_slug', j.data->>'beat_id'),
      coalesce(j.data->>'licence_code', j.data->>'lease_code', j.data->>'lease'),
      case when (j.data->>'amount_cents') ~ '^[0-9]{1,9}$'
        then (j.data->>'amount_cents')::integer end
    from public.beat_download_orders o
    cross join lateral (select to_jsonb(o) as data) j
    where o.paid_at is not null and o.test_mode is false
    order by o.paid_at desc, o.reference desc
    offset greatest(page_offset, 0) limit 26;
end;
$$;
revoke all on function public.admin_paid_beat_sales(integer) from public, anon, authenticated;
grant execute on function public.admin_paid_beat_sales(integer) to authenticated;
commit;
