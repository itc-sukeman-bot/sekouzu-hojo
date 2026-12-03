-- 20261202_sz_site_members.sql の戻し。docs/sekouzu-site-members.md「戻し方」と同じ。
-- 本番へは流さない置き場（supabase/migrations の外）。tests/sekouzu/local-db.sh で、流したあと元の権限に戻ることを試している。
-- sz_can_edit / sz_can_read は 2026-12-02 に読んだ本番の定義。適用直前に保存した定義と違えば、そちらに差し替えて流すこと。
begin;
-- 1. 権限の判定を元に戻す（「適用の前に」で保存した定義をそのまま流す）
create or replace function public.sz_can_edit(p_site_id text) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select public.gk_is_owner(p_site_id) or public.gk_is_staff() or public.sz_is_staff();
$$;
create or replace function public.sz_can_read(p_site_id text) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select public.sz_can_edit(p_site_id) or public.gk_is_shared_with_me(p_site_id);
$$;
-- 2. 足した関数を消す
drop function if exists public.sz_sync_itc_site(uuid, text, text[], text[], bigint);
drop function if exists public.sz_prune_itc_sites(uuid[], interval);
drop function if exists public.sz_auth_emails(text[]);
drop function if exists public.sz_my_site_access(text);
-- 3. 足した表を消す
drop table if exists public.sz_itc_sync_versions;
drop table if exists public.sz_site_members;
commit;
