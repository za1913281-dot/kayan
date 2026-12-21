-- كشري هند: جدول العملاء المسجلين
-- الصقه كله في Supabase → SQL Editor → New query → Run
-- آمن تماماً: مش بيمسح ولا بيغيّر أي بيانات موجودة.

create table if not exists public.customers (
  phone      text primary key,
  name       text,
  created_at timestamptz not null default now(),
  last_seen  timestamptz not null default now()
);

alter table public.customers enable row level security;

-- الزبون (بدون تسجيل دخول) يقدر يسجّل بياناته ويحدّثها
drop policy if exists customers_insert_anon on public.customers;
create policy customers_insert_anon on public.customers
  for insert to anon, authenticated with check (true);

drop policy if exists customers_update_anon on public.customers;
create policy customers_update_anon on public.customers
  for update to anon, authenticated using (true) with check (true);

-- قراءة العملاء للأدمن المسجّل بس
drop policy if exists customers_select_auth on public.customers;
create policy customers_select_auth on public.customers
  for select to authenticated using (true);

-- الأدمن يقدر يحذف عميل
drop policy if exists customers_delete_auth on public.customers;
create policy customers_delete_auth on public.customers
  for delete to authenticated using (true);
