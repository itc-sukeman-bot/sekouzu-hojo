# 施工図補助

現場の実測で施工図を合わせ、納まり（廊下有効・器具・建具・天井懐・梁下など）をその場で判定する。
平面と展開図のどちらで数字をタップして入れても同じ値を書き換えるので、両方の図と判定がすぐ変わる。

Next.js 16 / TypeScript / Supabase / Vercel（見積アプリ・現場管理と同じプロジェクト・同じログイン）。

## 動かす

```
npm install
npm test          # 判定ロジックのテスト（試作と同じ NG1・要確認1・OK19 になるか など）
npm run dev
```

`/?demo` は Supabase 無しで見本（ピクセル新宿405）を触れる。保存はされない。
`?tab=elev&e=B` のように付けると、その画面から開く。

## 中身

| パス | 役割 |
|---|---|
| `lib/sz/model.ts` | 図面データの形と見本（405）。実測の上書き（path → 値）を重ねる `applyOverrides` |
| `lib/sz/checks.ts` | 寸法の解決と判定。試作HTMLの resolve/checks をそのまま移した |
| `lib/sz/layers.ts` | レイヤーごとの色と線。**全部細線、レイヤーで色分け**（すけまん指定 2026-11-29） |
| `lib/sz/store.ts` | DBの出し入れ。`?demo` 用の見本ストアもここ |
| `components/PlanView.tsx` | 平面（簡略）。寸法チェーンから組み立てる |
| `components/ElevView.tsx` | 展開図。値は持たず、平面の幅と高さ h から組み立てる |
| `components/MeetingPanel.tsx` | 打合せ記録。対応事項を工程表へ送る |
| `supabase/migrations/` | sz_ テーブル。2026-11-29 に本番へ適用済み |

## 決めたこと

- **現場は工程表（gk_sites）を共有**。このアプリでは現場を作らない
- **値の持ち主は1か所**。幅は寸法チェーン、高さは h。展開図専用の値は作らない
- **実測は上書きしない**。sz_measurements に1行ずつ足し、同じ path の最新（取り消されていない）を使う。
  値が両方空の行は「図面どおりに戻す」
- 権限は工程表と同じ：現場の作成者と編集メンバー（gk_staff）は編集、共有先は閲覧のみ
- 見積とは **gk_sites.site_code ＝ mts_estimates.doc_no**（案件番号）でつながる。
  mts_estimates.site_id は itc管理側のIDなので gk_sites.id とは別物
- 工程表へ送ると gk_sites.koutei_data の業種行に1日分の工程を足す（RPC `sz_send_to_koutei`）。
  **工程表エディタを開いたままの端末が後で保存すると消えることがある**ので、送信時に注意を出している
- 電波が弱くて保存できない実測は端末（localStorage）に預け、つながったら送る

## まだ無いもの

DXF/JWWの書き出し（Claude側の gen_sheet.py で作り直す）、建具図の読み込み、見積明細への反映、
平面の自由な形（今はゾーンを並べた簡略図）。
