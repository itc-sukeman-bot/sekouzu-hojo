-- 施工図補助（sekouzu-hojo）の「現場ごとのメンバー」。itc管理の案件の担当メンバーを写す先。
--
-- すけまん 2026-12-02「itc管理で現場の担当者にしたら、施工図補助で見れる・編集もできる」。
-- いままでは gk_staff / sz_staff（メールで全現場に効く）か、工程表の持ち主・共有しかなく、
-- 現場ごとに人を足す口が無かった。
--
-- ■ 書くのは itc管理のサーバーだけ（service_role）。施工図補助の画面からは読みも書きもしない。
--   RLS を有効にしてポリシーを1つも置かない＝anon / authenticated からは何も見えない。
--   権限の判定は SECURITY DEFINER の関数（sz_my_site_access）が中で読む。
-- ■ 照合はメール。ログイン中のアカウント（auth.uid()）の、確認済みのメールと突き合わせる。
--   itc管理側はユーザーの「施工図のログインメール」（無ければ itc管理のメール）を送ってくる。
--   一致しない人は sz_auth_emails で見分けて itc管理の画面に出す。
-- ■ 区分（access）: 'edit' … 見る・編集する（社内スタッフ）／'read' … 見るだけ（職方）。
--   すけまん 2026-12-03「職方は見るだけで写す」。
-- ■ 1つの案件（itc_site_id）の分をまとめて入れ替える関数 sz_sync_itc_site を1本だけ用意する。
--   itc管理はこれを呼ぶだけで、足す・外す・結び先の付け替え・結びつけ解除のどれにも対応できる。
--
-- 本来の置き場は sekouzu-hojo の supabase/migrations。sz_can_edit・sz_can_read の上書きを含むので、
-- 向こうの 20261129_sekouzu_*.sql と食い違わないよう、取り込むときは向こうにも同じものを置くこと。
-- 何度流しても同じ結果になるように書く。

create table if not exists public.sz_site_members (
  gk_site_id  text        not null,
  email       text        not null check (email <> '' and email = lower(btrim(email))),
  -- どこから入ったか。itc管理の同期は自分が入れた行（itc-kanri）だけを入れ替える。
  -- 将来、施工図の画面から手で足す口を作ったときに、同期で消されないようにするため
  source      text        not null default 'itc-kanri',
  -- 写し元の itc管理の案件。結び先（gk_site_id）を付け替えたとき、前の現場の分を消すのに使う
  itc_site_id uuid,
  -- 'edit' 見る・編集する／'read' 見るだけ
  access      text        not null,
  updated_at  timestamptz not null default now(),
  primary key (gk_site_id, email)
);
alter table public.sz_site_members add column if not exists access text not null default 'edit';
-- 既定値は前の下書きで入った行を埋めるためだけ。書き忘れた行が「編集できる」にならないよう外す（2026-12-03 レビュー指摘）
alter table public.sz_site_members alter column access drop default;

-- 案件ごとの、最後に受け付けた同期の版（itc管理が Neon を読んだ時刻のミリ秒）。
-- itc管理の打ち切り（5秒）のあとに遅れて届いた古い同期が、新しい内容を上書きしないようにする
create table if not exists public.sz_itc_sync_versions (
  itc_site_id uuid primary key,
  version     bigint not null,
  updated_at  timestamptz not null default now()
);
alter table public.sz_itc_sync_versions enable row level security;
revoke all on public.sz_itc_sync_versions from anon, authenticated;
do $$ begin
  alter table public.sz_site_members add constraint sz_site_members_access_check check (access in ('edit', 'read'));
exception when duplicate_object then null; end $$;
create index if not exists sz_site_members_email_idx on public.sz_site_members (email);
create index if not exists sz_site_members_itc_site_idx on public.sz_site_members (itc_site_id);

alter table public.sz_site_members enable row level security;
revoke all on public.sz_site_members from anon, authenticated;

-- ログイン中の人の、この現場での区分（'edit' / 'read'。メンバーでなければ null）。
-- JWT のメールは見ず、auth.users を auth.uid() で引いて「メール確認済み・消されていない」アカウントの
-- メールで照合する。確認していないメールで登録して他人の担当になりすますのを防ぐため
-- （gk_staff・sz_staff は JWT のメールで照合しているが、こちらは対象が担当者全員に広がるので固くする。
--  2026-12-02 レビュー指摘）。同じ現場に 'edit' と 'read' の両方の行があれば 'edit'
create or replace function public.sz_my_site_access(p_site_id text)
returns text
language sql stable security definer
set search_path = public
as $$
  select case when bool_or(m.access = 'edit') then 'edit' when count(*) > 0 then 'read' end
    from auth.users u
    join public.sz_site_members m on m.email = lower(u.email)
   where u.id = auth.uid()
     and u.email_confirmed_at is not null
     and u.deleted_at is null
     and (u.banned_until is null or u.banned_until < now())
     and m.gk_site_id = p_site_id;
$$;
-- sz_can_edit / sz_can_read の中（definer）から呼ぶだけなので、ログイン中の人に直接は呼ばせない
revoke all on function public.sz_my_site_access(text) from public, anon, authenticated;

-- 編集できる人に「この現場の担当（edit）」を足す。それ以外（持ち主・gk_staff・sz_staff）は今のまま。
-- 施工図の表の書き込み（sz_drawings・sz_measurements・sz_meetings の *_write）はこの関数で守られている
create or replace function public.sz_can_edit(p_site_id text)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select public.gk_is_owner(p_site_id) or public.gk_is_staff() or public.sz_is_staff()
      or coalesce(public.sz_my_site_access(p_site_id) = 'edit', false);
$$;

-- 見られる人に「この現場の担当（edit / read のどちらでも）」を足す。共有（gk_is_shared_with_me）は今のまま。
-- sz_sites も sz_can_read で絞っているので、現場一覧にもそのまま出る
create or replace function public.sz_can_read(p_site_id text)
returns boolean
language sql stable security definer
set search_path = public
as $$
  -- sz_can_edit を呼ぶと担当の表を2回引くので、条件を開いて1回にする（edit なら必ず not null なので同じ意味）
  select public.gk_is_owner(p_site_id) or public.gk_is_staff() or public.sz_is_staff()
      or public.sz_my_site_access(p_site_id) is not null
      or public.gk_is_shared_with_me(p_site_id);
$$;

-- itc管理の1案件ぶんの担当を入れ替える。
--   p_gk_site_id が null … 結びつけを外した。その案件から入れた行を全部消す
--   それ以外           … その現場の itc-kanri 由来の行を「p_editors（edit）＋ p_readers（read）」ちょうどにし、
--                         同じ案件から別の現場へ入れていた古い行（結び先の付け替え前）は消す
--   同じメールが両方にあれば edit
-- 返り値は入れ替えたあとの件数
--   p_version は itc管理が読んだ時刻（ミリ秒）。それまでに受け付けた版より古ければ何もしないで -1 を返す
drop function if exists public.sz_sync_itc_site(uuid, text, text[]);
drop function if exists public.sz_sync_itc_site(uuid, text, text[], text[]);
create or replace function public.sz_sync_itc_site(
  p_itc_site_id uuid, p_gk_site_id text, p_editors text[], p_readers text[] default '{}', p_version bigint default null
)
returns integer
language plpgsql security definer
set search_path = public
as $$
declare
  v_emails text[];
  v_access text[];
  v_count  integer;
begin
  if p_itc_site_id is null then
    raise exception 'p_itc_site_id is required';
  end if;

  -- 同じ案件の同期が2本同時に走っても、片方ずつ通す
  perform pg_advisory_xact_lock(hashtextextended('sz_sync_itc_site:' || p_itc_site_id::text, 0));

  if p_version is not null then
    insert into public.sz_itc_sync_versions as v (itc_site_id, version) values (p_itc_site_id, p_version)
    on conflict (itc_site_id) do update set version = excluded.version, updated_at = now()
     where v.version < excluded.version;
    if not found then
      return -1;  -- もっと新しい同期を受け付け済み
    end if;
  end if;

  delete from public.sz_site_members
   where source = 'itc-kanri' and itc_site_id = p_itc_site_id
     and (p_gk_site_id is null or gk_site_id <> p_gk_site_id);

  if p_gk_site_id is null then
    return 0;
  end if;

  -- 欲しい状態（メールと区分）を2本の配列にまとめる。一時表は使わない
  -- （SECURITY DEFINER の中で一時表を使うと、呼ぶ側の一時スキーマに同名の表を置かれて差し替えられうるため）
  select coalesce(array_agg(e order by e), '{}'),
         coalesce(array_agg(a order by e), '{}')
    into v_emails, v_access
    from (
      select e, case when bool_or(a = 'edit') then 'edit' else 'read' end as a
        from (
          select lower(btrim(x)) as e, 'edit' as a from unnest(coalesce(p_editors, '{}')) as x
          union all
          select lower(btrim(x)), 'read' from unnest(coalesce(p_readers, '{}')) as x
        ) t
       where e <> '' and e like '%_@_%'
       group by e
    ) w;

  delete from public.sz_site_members m
   where m.source = 'itc-kanri' and m.gk_site_id = p_gk_site_id
     and m.email <> all (v_emails);

  insert into public.sz_site_members (gk_site_id, email, source, itc_site_id, access)
  select p_gk_site_id, w.email, 'itc-kanri', p_itc_site_id, w.access
    from unnest(v_emails, v_access) as w(email, access)
  on conflict (gk_site_id, email) do update
     set itc_site_id = excluded.itc_site_id, access = excluded.access, updated_at = now()
   where public.sz_site_members.source = 'itc-kanri';

  select count(*) into v_count from public.sz_site_members
   where gk_site_id = p_gk_site_id and source = 'itc-kanri';
  return v_count;
end;
$$;

-- 結びつけの無くなった案件（itc管理で外した・案件を消した）の行を消す。p_keep は今結んでいる案件の全部。
-- その場の同期を取りこぼしても、毎朝の一括同期でここが後始末する。返り値は消した件数（何もしなければ 0）
--   ・p_keep が空なら何もしない（itc管理の読み違いで全員の権限を消さないため）
--   ・updated_at が p_grace より新しい行は消さない。一括同期が案件の一覧を読んだあとに結ばれた案件の行を、
--     その一覧に無いからと消してしまわないため（2026-12-03 reviewer 指摘）
--   ・使わなくなった案件の版（sz_itc_sync_versions）も同じ条件で掃除する
drop function if exists public.sz_prune_itc_sites(uuid[]);
create or replace function public.sz_prune_itc_sites(p_keep uuid[], p_grace interval default interval '1 hour')
returns integer
language plpgsql security definer
set search_path = public
as $$
declare v_count integer;
begin
  if p_keep is null or cardinality(p_keep) = 0 then
    return 0;
  end if;
  delete from public.sz_site_members
   where source = 'itc-kanri'
     and updated_at < now() - p_grace
     and (itc_site_id is null or itc_site_id <> all (p_keep));
  get diagnostics v_count = row_count;
  delete from public.sz_itc_sync_versions
   where updated_at < now() - p_grace
     and itc_site_id <> all (p_keep);
  return v_count;
end;
$$;

-- 渡したメールのうち、施工図（Supabase）で使えるアカウント（メール確認済み・消されていない）があるものだけを返す。
-- itc管理の担当メンバー欄で「施工図にはこのメールのアカウントがありません」と出すため。
-- auth.users を読むので service_role だけに渡す
create or replace function public.sz_auth_emails(p_emails text[])
returns setof text
language sql stable security definer
set search_path = public
as $$
  select distinct lower(u.email)
    from auth.users u
   where u.email_confirmed_at is not null and u.deleted_at is null
     and (u.banned_until is null or u.banned_until < now())
     and lower(u.email) = any (select lower(btrim(x)) from unnest(coalesce(p_emails, '{}')) as x);
$$;

revoke all on function public.sz_sync_itc_site(uuid, text, text[], text[], bigint) from public, anon, authenticated;
revoke all on function public.sz_auth_emails(text[]) from public, anon, authenticated;
revoke all on function public.sz_prune_itc_sites(uuid[], interval) from public, anon, authenticated;
grant execute on function public.sz_prune_itc_sites(uuid[], interval) to service_role;
grant execute on function public.sz_sync_itc_site(uuid, text, text[], text[], bigint) to service_role;
grant execute on function public.sz_auth_emails(text[]) to service_role;

-- 前の下書きで作った名前。残っていれば消す（sz_can_edit を置き換えたあと＝最後に消す）
drop function if exists public.sz_is_site_member(text);
