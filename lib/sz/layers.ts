/**
 * レイヤーごとの色と線（すけまん指定 2026-11-29：全部細線、レイヤーで色分け）。
 * レイヤー名は DXF 出力（gen_sheet.py）と同じ。線は画面上で常に細い（拡大しても太らない）。
 */
export type LayerId = 'kijun' | 'kabe' | 'yuka' | 'tategu' | 'kigu' | 'denki' | 'moji' | 'chuki' | 'sunpo' | 'kutai';

export interface Layer { id: LayerId; dxf: string; name: string; color: string; w: number; dash?: string }

export const LAYERS: Layer[] = [
  { id: 'kabe', dxf: '2_壁', name: '壁', color: '#1a1a1a', w: 0.7 },
  { id: 'yuka', dxf: '2_床', name: '床', color: '#8a5a2b', w: 0.55 },
  { id: 'tategu', dxf: '3_建具家具', name: '建具・家具', color: '#11843d', w: 0.55 },
  { id: 'kigu', dxf: '4_器具', name: '器具', color: '#1f6fd1', w: 0.55 },
  { id: 'denki', dxf: '5_電気', name: '電気', color: '#b0309b', w: 0.55 },
  { id: 'kutai', dxf: 'K_躯体', name: '躯体・梁', color: '#d23c3c', w: 0.55, dash: '5 3' },
  { id: 'sunpo', dxf: '7_寸法', name: '寸法', color: '#6f6f6f', w: 0.45 },
  { id: 'moji', dxf: '6_文字', name: '部屋名', color: '#333333', w: 0 },
  { id: 'chuki', dxf: '6_注記', name: '注記（寸法・品番）', color: '#0f6e6e', w: 0 },
  { id: 'kijun', dxf: '0_基準', name: '基準線', color: '#a8a8a8', w: 0.4, dash: '8 2 2 2' },
];

export const LAYER: Record<LayerId, Layer> = Object.fromEntries(LAYERS.map((l) => [l.id, l])) as Record<LayerId, Layer>;

/** 実測で変えた所・NGの所の色（どのレイヤーにも重ねる） */
export const MARK = { changed: '#e08a00', ng: '#e03131' };
