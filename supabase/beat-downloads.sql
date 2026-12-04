begin;
create table public.beat_download_products (
  beat_slug text not null,
  lease text not null check (lease in ('mp3','wav','trackout')),
  test_mode boolean not null,
  storage_path text not null check (length(storage_path) > 0),
  primary key (beat_slug, lease, test_mode)
);

create table public.beat_download_orders (
  reference text primary key,
  buyer_id uuid not null references auth.users(id),
  beat_slug text not null,
  beat_title text not null,
  lease text not null,
  amount integer not null check (amount > 0),
  test_mode boolean not null,
  storage_path text not null,
  stitch_link_id text not null unique,
  stitch_payment_id text unique,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  check ((paid_at is null) = (stitch_payment_id is null))
);
create index beat_download_orders_buyer_idx on public.beat_download_orders (buyer_id, created_at desc);
alter table public.beat_download_products enable row level security;
alter table public.beat_download_orders enable row level security;
revoke all on public.beat_download_products, public.beat_download_orders from anon, authenticated;
grant select (reference, buyer_id, beat_title, lease, amount, test_mode, created_at, paid_at) on public.beat_download_orders to authenticated;
grant select on public.beat_download_products to service_role;
grant select, insert, update on public.beat_download_orders to service_role;
create policy "Buyers see their own beat orders" on public.beat_download_orders
  for select to authenticated using ((select auth.uid()) = buyer_id);

insert into storage.buckets (id, name, public)
values ('beat-downloads', 'beat-downloads', false), ('beat-test-downloads', 'beat-test-downloads', false)
on conflict (id) do nothing;
commit;
