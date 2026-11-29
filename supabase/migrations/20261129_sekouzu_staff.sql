-- 施工図補助だけ使えるメンバー（sz_staff）。2026-11-29
-- 工程表の編集メンバー（gk_staff）に入れずに、施工図補助の編集だけ許す。
-- gk_sites のポリシーは変えない。現場の一覧・名前・業種は必要な列だけ返す関数で読む。

create table if not exists public.sz_staff (
  email text primary key,
  added_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.sz_staff enable row level security;

create or replace function public.sz_is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.sz_staff s where s.email = lower(auth.jwt() ->> 'email'));
$$;

-- 自分の行は見える。足す・消すのは工程表の編集メンバーだけ
drop policy if exists sz_staff_self on public.sz_staff;
create policy sz_staff_self on public.sz_staff for select using (email = lower(auth.jwt() ->> 'email') or public.gk_is_staff());
drop policy if exists sz_staff_manage on public.sz_staff;
create policy sz_staff_manage on public.sz_staff for all using (public.gk_is_staff()) with check (public.gk_is_staff());

-- 編集できる人：現場の作成者・工程表の編集メンバー・施工図補助メンバー
create or replace function public.sz_can_edit(p_site_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.gk_is_owner(p_site_id) or public.gk_is_staff() or public.sz_is_staff();
$$;

-- 現場の一覧（施工図補助で必要な列だけ）
create or replace function public.sz_sites()
returns table (id text, name text, site_code text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select s.id, s.name, coalesce(s.site_code, ''), s.created_at
    from public.gk_sites s
   where s.archived_at is null and public.sz_can_read(s.id)
   order by s.created_at desc;
$$;

create or replace function public.sz_site(p_site_id text)
returns table (name text, site_code text)
language sql stable security definer set search_path = public as $$
  select s.name, coalesce(s.site_code, '') from public.gk_sites s
   where s.id = p_site_id and public.sz_can_read(s.id);
$$;

-- 工程表の業種名（打合せの「工程表へ送る」の選択肢）
create or replace function public.sz_site_trades(p_site_id text)
returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array(select l->>'trade' from jsonb_array_elements(coalesce(s.koutei_data->'lanes', '[]'::jsonb)) l), '{}')
    from public.gk_sites s where s.id = p_site_id and public.sz_can_read(s.id);
$$;

revoke execute on function public.sz_is_staff(), public.sz_sites(), public.sz_site(text), public.sz_site_trades(text) from public, anon;
grant execute on function public.sz_is_staff(), public.sz_sites(), public.sz_site(text), public.sz_site_trades(text) to authenticated;

insert into public.sz_staff (email) values ('ishikawa@i-tc.life') on conflict do nothing;
