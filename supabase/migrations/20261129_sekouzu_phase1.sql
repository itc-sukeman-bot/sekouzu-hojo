-- 施工図補助（sz_）Phase 1
-- genba-kanri / mitsumori と同じプロジェクトに足す。既存テーブル・既存ポリシーには手を入れない。
-- 現場は gk_sites（工程表）を共有する。見積とは gk_sites.site_code = mts_estimates.doc_no でつながる。

-- ── 権限 ───────────────────────────────────────────────
-- 編集：現場の作成者か編集メンバー（gk_staff）。閲覧：それに加えて共有先。
create or replace function public.sz_can_edit(p_site_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.gk_is_owner(p_site_id) or public.gk_is_staff();
$$;

create or replace function public.sz_can_read(p_site_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.sz_can_edit(p_site_id) or public.gk_is_shared_with_me(p_site_id);
$$;

-- ── 図面データ ─────────────────────────────────────────
create table if not exists public.sz_drawings (
  id uuid primary key default gen_random_uuid(),
  site_id text not null references public.gk_sites(id) on delete cascade,
  title text not null default '',
  model jsonb not null,                -- 平面・展開・躯体・壁構成・建具・器具・ルール
  model_version int not null default 1,
  status text not null default 'draft'
    check (status in ('draft','field','confirmed')),   -- 事前／現場合わせ中／確定
  estimate_id uuid,                    -- mts_estimates.id への緩い参照（FKなし）
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sz_drawings_site_idx on public.sz_drawings(site_id);

-- ── 実測（上書きしない。同じ path の最新・取り消されていない行が有効）────
create table if not exists public.sz_measurements (
  id uuid primary key default gen_random_uuid(),
  drawing_id uuid not null references public.sz_drawings(id) on delete cascade,
  path text not null,                  -- 'chain.bottom.wash' / 'h.hoodBot' / 'door.toilet.W' など
  view text not null check (view in ('plan','elev','form')),
  elev_key text,                       -- view='elev' のとき A/B/C/D/W/T
  plan_value numeric,
  measured_value numeric,
  note text not null default '',
  measured_by uuid references auth.users(id) default auth.uid(),
  measured_by_email text default lower(auth.jwt() ->> 'email'),
  measured_at timestamptz not null default now(),
  undone_at timestamptz
);
create index if not exists sz_meas_drawing_idx
  on public.sz_measurements(drawing_id, path, measured_at desc);

-- ── 打合せ記録 ─────────────────────────────────────────
create table if not exists public.sz_meetings (
  id uuid primary key default gen_random_uuid(),
  site_id text not null references public.gk_sites(id) on delete cascade,
  drawing_id uuid references public.sz_drawings(id) on delete set null,
  held_on date not null default current_date,
  attendees text not null default '',
  changes jsonb not null default '[]',   -- [{path,label,plan,measured}]
  checks jsonb not null default '[]',    -- [{lv,title,detail,fix}]
  decisions text not null default '',
  actions jsonb not null default '[]',   -- [{text,trade,date,sent:boolean}]
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists sz_meet_site_idx on public.sz_meetings(site_id, held_on desc);

alter table public.sz_drawings enable row level security;
alter table public.sz_measurements enable row level security;
alter table public.sz_meetings enable row level security;

drop policy if exists sz_drawings_read on public.sz_drawings;
create policy sz_drawings_read on public.sz_drawings for select using (public.sz_can_read(site_id));
drop policy if exists sz_drawings_write on public.sz_drawings;
create policy sz_drawings_write on public.sz_drawings for all
  using (public.sz_can_edit(site_id)) with check (public.sz_can_edit(site_id));

drop policy if exists sz_meas_read on public.sz_measurements;
create policy sz_meas_read on public.sz_measurements for select using (
  exists (select 1 from public.sz_drawings d where d.id = drawing_id and public.sz_can_read(d.site_id)));
drop policy if exists sz_meas_write on public.sz_measurements;
create policy sz_meas_write on public.sz_measurements for all
  using (exists (select 1 from public.sz_drawings d where d.id = drawing_id and public.sz_can_edit(d.site_id)))
  with check (exists (select 1 from public.sz_drawings d where d.id = drawing_id and public.sz_can_edit(d.site_id)));

drop policy if exists sz_meet_read on public.sz_meetings;
create policy sz_meet_read on public.sz_meetings for select using (public.sz_can_read(site_id));
drop policy if exists sz_meet_write on public.sz_meetings;
create policy sz_meet_write on public.sz_meetings for all
  using (public.sz_can_edit(site_id)) with check (public.sz_can_edit(site_id));

-- ── 工程表へ1件送る ───────────────────────────────────
-- 工程表の本体は gk_sites.koutei_data（KouteiEditor が丸ごと保存する jsonb）。
-- 業種（lanes[].trade）が一致する行に1日の工程を足す。無ければ業種行を末尾に足す。
-- 行ロックを取ってから書くので、施工図補助どうしの同時送信では取りこぼさない。
-- ※ 工程表エディタを開いたままの端末が後から保存すると、この1件が消えることがある
--   （エディタは開いた時点の内容で丸ごと書くため）。画面側で注意を出す。
create or replace function public.sz_send_to_koutei(
  p_site_id text, p_trade text, p_date date, p_comment text
) returns void
language plpgsql security definer set search_path = public as $$
declare
  kd jsonb;
  lanes jsonb;
  seg jsonb;
  i int;
  hit int := -1;
begin
  if not public.sz_can_edit(p_site_id) then
    raise exception '工程表に書き込む権限がありません';
  end if;
  if p_date is null or coalesce(btrim(p_comment),'') = '' then
    raise exception '日付と内容を入れてください';
  end if;

  select koutei_data into kd from public.gk_sites where id = p_site_id for update;
  if not found then
    raise exception '現場が見つかりません: %', p_site_id;
  end if;

  kd := coalesce(kd, jsonb_build_object('schemaVersion', 1, 'source', 'koutei-hyou',
                                        'lanes', '[]'::jsonb, 'milestones', '[]'::jsonb));
  lanes := coalesce(kd->'lanes', '[]'::jsonb);
  seg := jsonb_build_object('start', p_date, 'end', p_date,
                            'tags', jsonb_build_array('施工図補助'),
                            'comment', '【施工図】' || p_comment);

  for i in 0 .. jsonb_array_length(lanes) - 1 loop
    if lanes->i->>'trade' = p_trade then hit := i; exit; end if;
  end loop;

  if hit >= 0 then
    lanes := jsonb_set(lanes, array[hit::text, 'segments'],
                       coalesce(lanes->hit->'segments', '[]'::jsonb) || jsonb_build_array(seg));
  else
    lanes := lanes || jsonb_build_array(jsonb_build_object(
               'trade', p_trade, 'colorIdx', 0, 'segments', jsonb_build_array(seg)));
  end if;

  update public.gk_sites set koutei_data = jsonb_set(kd, '{lanes}', lanes) where id = p_site_id;
end;
$$;

grant execute on function public.sz_can_edit(text), public.sz_can_read(text),
  public.sz_send_to_koutei(text, text, date, text) to authenticated;

-- 追記（同日に本番へ適用済み）
revoke execute on function public.sz_can_edit(text), public.sz_can_read(text) from public, anon;
revoke execute on function public.sz_send_to_koutei(text, text, date, text) from public, anon;
alter table public.sz_measurements add column if not exists measured_text text;
comment on column public.sz_measurements.measured_text is '数値でない上書き（壁構成の記号、開き勝手など）。数値は measured_value';
