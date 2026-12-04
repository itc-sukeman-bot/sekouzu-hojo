/**
 * 図面データの形ごとの違いをここで吸収する。
 *   v1（405 のような固定の形）：model.ts / checks.ts
 *   v2（kind: 'bands'、どんな間取りでも）：grid.ts
 * 画面（DrawingApp・EditSheet・MeetingPanel）はこの Engine だけを見る。
 */
import { applyOverrides, pathLabel, planValue, type Model, type Overrides } from './model';
import { checks, fmt, resolve, type Check, type Resolved } from './checks';
import { applyB, checksB, choicesB, listRowsB, pathLabelB, planValueB, showElecB, type BandsModel } from './grid';
import { applyT, checksT, choicesT, currentT, isTextT, isTrace, pathLabelT, planValueT, rowsT, showT, type TraceModel } from './trace';

export type AnyModel = Model | BandsModel | TraceModel;
export { isTrace };
export const isBands = (m: AnyModel): m is BandsModel => (m as BandsModel).kind === 'bands';

export interface State {
  v1?: { S: Model; R: Resolved };
  v2?: { S: BandsModel };
  v3?: { S: TraceModel };
  A: Check[];
}

export interface Engine {
  state(ov: Overrides): State;
  plan(path: string): number | string | null;
  label(path: string): string;
  current(st: State, path: string): number | string | null;
  rows(st: State): { group: string; paths: string[] }[];
  choices(st: State, path: string): { v: string; l: string }[] | null;
  show(st: State, path: string, v: number | string | null): string;
  /** 文字で入れる path か（無ければ数字か選択） */
  isText?(path: string): boolean;
}

const showV = (v: number | string | null) => (v == null ? '未' : typeof v === 'number' ? fmt(v) : v);

export function engineFor(base: AnyModel): Engine {
  if (isTrace(base)) {
    // 足した器具の「図面どおり」は足したときの値。足した行は上書きの中にあるので、最後に作った状態のものを覚えておく
    let lastOv: Overrides = {};
    let lastS: TraceModel = base;
    return {
      state(ov) { lastOv = ov; const S = applyT(base, ov); lastS = S; return { v3: { S }, A: checksT(S) }; },
      plan: (p) => planValueT(base, p, lastOv),
      label: (p) => pathLabelT(lastS, p),
      current: (st, p) => currentT(st.v3!.S, p),
      isText: isTextT,
      rows: (st) => rowsT(st.v3!.S),
      choices: (_st, p) => choicesT(p),
      show: (st, p, v) => showT(st.v3!.S, p, v),
    };
  }
  if (isBands(base)) {
    return {
      state(ov) { const S = applyB(base, ov); return { v2: { S }, A: checksB(S) }; },
      plan: (p) => planValueB(base, p),
      label: (p) => pathLabelB(base, p),
      current: (st, p) => planValueB(st.v2!.S, p),
      rows: (st) => listRowsB(st.v2!.S),
      choices: (st, p) => choicesB(p, st.v2!.S),
      show: (st, p, v) => p.startsWith('e+.') ? (() => { try { return `＋${(JSON.parse(String(v)) as { n: string }).n}`; } catch { return '＋'; } })() : p.startsWith('e-.') ? '削除' : (showElecB(st.v2!.S, p, v) ?? showV(v)) + (v != null && st.v2!.S.tmp?.includes(p) ? ' ※仮' : ''),
    };
  }
  return {
    state(ov) { const { S, meas } = applyOverrides(base, ov); const R = resolve(S, meas); return { v1: { S, R }, A: checks(S, R) }; },
    plan: (p) => planValue(base, p),
    label: (p) => pathLabel(base, p),
    current(st, path) {
      const { S, R } = st.v1!;
      const p = path.split('.');
      if (p[0] === 'm') return R[p[1]]?.v[p[2]] ?? null;
      if (p[0] === 't') return R[p[1]]?.sum ?? null;
      return planValue(S, path);
    },
    rows(st) {
      const S = st.v1!.S;
      return [
        ...(['bottom', 'top', 'depth'] as const).map((ck) => ({
          group: `${S.chains[ck].name}の寸法`,
          paths: [...S.chains[ck].segs.map((s) => (s.k === 'wall' ? `wt.${ck}.${s.id}` : `m.${ck}.${s.id}`)), `t.${ck}`, `adj.${ck}`],
        })),
        { group: '高さ・躯体', paths: Object.keys(S.h).map((k) => `h.${k}`) },
        { group: '建具', paths: S.doors.flatMap((_, i) => ['W', 'H', 'mik', ...(S.doors[i].id === 'wc' ? ['sw', 'hinge', 'swSide'] : [])].map((k) => `d.${i}.${k}`)) },
        { group: '器具', paths: S.fix.map((_, i) => `fx.${i}`) },
      ];
    },
    choices(st, path) {
      const S = st.v1!.S;
      const p = path.split('.');
      if (p[0] === 'wt' || path === 'h.wcNorth') return Object.entries(S.walls).map(([k, w]) => ({ v: k, l: `${k}　${w.n}（${w.t}）` }));
      if (path === 'h.floorRoom' || path === 'h.floorWet') return Object.entries(S.floors).map(([k, f]) => ({ v: k, l: `${k}　${f.n}（${f.layers.reduce((a, l) => a + l[1], 0)}）` }));
      if (p[0] === 'adj') return S.chains[p[1] as keyof Model['chains']].segs.filter((s) => s.k === 'room').map((s) => ({ v: s.id, l: s.l }));
      if (p[0] === 'd' && p[2] === 'sw') return ['内開き', '外開き'].map((v) => ({ v, l: v }));
      if (p[0] === 'd' && (p[2] === 'hinge' || p[2] === 'swSide')) return ['左', '右'].map((v) => ({ v, l: v }));
      return null;
    },
    show(st, path, v) {
      if (path.startsWith('adj.') && typeof v === 'string') {
        const S = st.v1!.S;
        return S.chains[path.split('.')[1] as 'bottom'].segs.find((s) => s.id === v)?.l ?? v;
      }
      return showV(v);
    },
  };
}
