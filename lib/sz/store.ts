'use client';
/**
 * DBの出し入れ。テーブルは sz_drawings / sz_measurements / sz_meetings（supabase/migrations）。
 * 現場は工程表の gk_sites を読むだけ（書かない）。工程表への送信だけ RPC sz_send_to_koutei を通す。
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Overrides } from './model';
import type { AnyModel } from './engine';

export interface SiteRow { id: string; name: string; site_code: string; drawings: number }
export interface DrawingRow { id: string; site_id: string; title: string; status: string; updated_at: string; model: AnyModel }
export interface MeasRow {
  id: string; path: string; view: string; elev_key: string | null;
  plan_value: number | null; measured_value: number | null; measured_text: string | null;
  measured_by_email: string | null; measured_at: string; undone_at: string | null; note: string;
}
export interface Action { text: string; trade: string; date: string; sent: boolean }
export interface MeetingRow {
  id: string; site_id: string; drawing_id: string | null; held_on: string; attendees: string;
  changes: { path: string; label: string; plan: string; measured: string }[];
  checks: { lv: string; t: string; val: string; fix: string }[];
  decisions: string; actions: Action[]; created_at: string;
}

export interface Store {
  listSites(): Promise<SiteRow[]>;
  listDrawings(siteId: string): Promise<DrawingRow[]>;
  createDrawing(siteId: string, title: string, model: AnyModel): Promise<string>;
  loadMeasurements(drawingId: string): Promise<MeasRow[]>;
  addMeasurement(drawingId: string, m: { path: string; view: string; elev_key?: string | null; plan: number | string | null; value: number | string | null; note?: string }): Promise<void>;
  undoMeasurement(id: string): Promise<void>;
  listMeetings(siteId: string): Promise<MeetingRow[]>;
  saveMeeting(m: Omit<MeetingRow, 'id' | 'created_at'> & { id?: string }): Promise<string>;
  siteTrades(siteId: string): Promise<string[]>;
  sendToKoutei(siteId: string, trade: string, date: string, comment: string): Promise<void>;
  siteName(siteId: string): Promise<{ name: string; site_code: string }>;
  canEdit(siteId: string): Promise<boolean>;
}

/** 同じ path の最新（取り消されていない）行が有効。値が両方空の行は「図面どおりに戻す」 */
export function overridesFrom(rows: MeasRow[]): Overrides {
  const latest = new Map<string, MeasRow>();
  for (const r of rows) {
    if (r.undone_at) continue;
    const cur = latest.get(r.path);
    if (!cur || r.measured_at > cur.measured_at) latest.set(r.path, r);
  }
  const ov: Overrides = {};
  for (const [p, r] of latest) {
    if (r.measured_text != null) ov[p] = r.measured_text;
    else if (r.measured_value != null) ov[p] = Number(r.measured_value);
  }
  return ov;
}

const num = (v: number | string | null) => (typeof v === 'number' ? v : null);
const txt = (v: number | string | null) => (typeof v === 'string' ? v : null);

export function supabaseStore(sb: SupabaseClient): Store {
  const must = <T,>(r: { data: T | null; error: { message: string } | null }): T => {
    if (r.error) throw new Error(r.error.message);
    return r.data as T;
  };
  return {
    async listSites() {
      const sites = must(await sb.from('gk_sites').select('id,name,site_code,sort_order,created_at')
        .is('archived_at', null).order('created_at', { ascending: false })) as { id: string; name: string; site_code: string }[];
      const ds = must(await sb.from('sz_drawings').select('site_id')) as { site_id: string }[];
      const n = new Map<string, number>();
      ds.forEach((d) => n.set(d.site_id, (n.get(d.site_id) ?? 0) + 1));
      return sites.map((s) => ({ id: s.id, name: s.name, site_code: s.site_code ?? '', drawings: n.get(s.id) ?? 0 }))
        .sort((a, b) => b.drawings - a.drawings);
    },
    async siteName(siteId) {
      const r = must(await sb.from('gk_sites').select('name,site_code').eq('id', siteId).single()) as { name: string; site_code: string };
      return r;
    },
    async listDrawings(siteId) {
      return must(await sb.from('sz_drawings').select('id,site_id,title,status,updated_at,model')
        .eq('site_id', siteId).order('created_at', { ascending: false })) as DrawingRow[];
    },
    async createDrawing(siteId, title, model) {
      const r = must(await sb.from('sz_drawings').insert({ site_id: siteId, title, model }).select('id').single()) as { id: string };
      return r.id;
    },
    async loadMeasurements(drawingId) {
      return must(await sb.from('sz_measurements').select('*').eq('drawing_id', drawingId)
        .order('measured_at', { ascending: true })) as MeasRow[];
    },
    async addMeasurement(drawingId, m) {
      must(await sb.from('sz_measurements').insert({
        drawing_id: drawingId, path: m.path, view: m.view, elev_key: m.elev_key ?? null,
        plan_value: num(m.plan), measured_value: num(m.value), measured_text: txt(m.value), note: m.note ?? '',
      }));
      await sb.from('sz_drawings').update({ updated_at: new Date().toISOString(), status: 'field' }).eq('id', drawingId);
    },
    async undoMeasurement(id) {
      must(await sb.from('sz_measurements').update({ undone_at: new Date().toISOString() }).eq('id', id));
    },
    async listMeetings(siteId) {
      return must(await sb.from('sz_meetings').select('*').eq('site_id', siteId)
        .order('held_on', { ascending: false }).order('created_at', { ascending: false })) as MeetingRow[];
    },
    async saveMeeting(m) {
      const { id, ...rest } = m;
      if (id) { must(await sb.from('sz_meetings').update(rest).eq('id', id)); return id; }
      const r = must(await sb.from('sz_meetings').insert(rest).select('id').single()) as { id: string };
      return r.id;
    },
    async siteTrades(siteId) {
      const r = must(await sb.from('gk_sites').select('koutei_data').eq('id', siteId).single()) as { koutei_data: { lanes?: { trade: string }[] } | null };
      return (r.koutei_data?.lanes ?? []).map((l) => l.trade).filter(Boolean);
    },
    async canEdit(siteId) {
      const { data, error } = await sb.rpc('sz_can_edit', { p_site_id: siteId });
      return !error && data === true;
    },
    async sendToKoutei(siteId, trade, date, comment) {
      const { error } = await sb.rpc('sz_send_to_koutei', { p_site_id: siteId, p_trade: trade, p_date: date, p_comment: comment });
      if (error) throw new Error(error.message);
    },
  };
}

/** /?demo 用。保存はしない（画面を閉じると消える） */
export function demoStore(model: AnyModel): Store {
  const rows: MeasRow[] = [];
  const meetings: MeetingRow[] = [];
  let seq = 0;
  const id = () => `demo-${++seq}`;
  const drawing: DrawingRow = { id: 'demo-drawing', site_id: 'demo', title: model.project, status: 'draft', updated_at: new Date().toISOString(), model };
  return {
    async listSites() { return [{ id: 'demo', name: `${model.project}（見本）`, site_code: model.project.split(' ')[0], drawings: 1 }]; },
    async siteName() { return { name: `${model.project}（見本）`, site_code: model.project.split(' ')[0] }; },
    async listDrawings() { return [drawing]; },
    async createDrawing() { return drawing.id; },
    async loadMeasurements() { return rows.slice(); },
    async addMeasurement(_d, m) {
      rows.push({ id: id(), path: m.path, view: m.view, elev_key: m.elev_key ?? null, plan_value: num(m.plan),
        measured_value: num(m.value), measured_text: txt(m.value), measured_by_email: 'demo', measured_at: new Date(Date.now() + seq).toISOString(), undone_at: null, note: m.note ?? '' });
    },
    async undoMeasurement(mid) { const r = rows.find((x) => x.id === mid); if (r) r.undone_at = new Date().toISOString(); },
    async listMeetings() { return meetings.slice(); },
    async saveMeeting(m) {
      const mid = m.id ?? id();
      const i = meetings.findIndex((x) => x.id === mid);
      const row = { ...m, id: mid, created_at: new Date().toISOString() } as MeetingRow;
      if (i >= 0) meetings[i] = row; else meetings.unshift(row);
      return mid;
    },
    async siteTrades() { return ['解体', '大工', '電気', '設備・水道・ガス', '内装', '建具']; },
    async sendToKoutei() { /* 見本では送らない */ },
    async canEdit() { return true; },
  };
}
