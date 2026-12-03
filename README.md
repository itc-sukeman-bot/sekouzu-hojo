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
| `lib/sz/grid.ts` | 図面データ v2（`kind: 'bands'`）。どんな間取りでも：北→南の帯 × 西→東の区間。判定もここ |
| `lib/sz/engine.ts` | v1（405の固定の形）と v2 の違いを吸収。画面はこれだけを見る |
| `lib/sz/models/win339.ts` | ウィン青山339号室（v2）。起こした図面と仮置きの値を中に書いてある |
| `components/PlanBands.tsx` `ElevBands.tsx` | v2 の平面・展開図・床断面 |
| `supabase/migrations/` | sz_ テーブル。2026-11-29 に本番へ適用済み |

## 決めたこと

- **現場は工程表（gk_sites）を共有**。このアプリでは現場を作らない
- **値の持ち主は1か所**。幅は寸法チェーン、高さは h。展開図専用の値は作らない
- **実測は上書きしない**。sz_measurements に1行ずつ足し、同じ path の最新（取り消されていない）を使う。
  値が両方空の行は「図面どおりに戻す」
- 権限：現場の作成者・工程表の編集メンバー（gk_staff）・**施工図補助メンバー（sz_staff）**は編集、共有先は閲覧のみ。
  sz_staff は工程表の権限を持たないので、現場は関数 `sz_sites()` / `sz_site()` / `sz_site_trades()` で必要な列だけ読む。
  メンバーを足すのは工程表の編集メンバー（`insert into sz_staff(email) values ('…')`）
- 見積とは **gk_sites.site_code ＝ mts_estimates.doc_no**（案件番号）でつながる。
  mts_estimates.site_id は itc管理側のIDなので gk_sites.id とは別物
- 工程表へ送ると gk_sites.koutei_data の業種行に1日分の工程を足す（RPC `sz_send_to_koutei`）。
  **工程表エディタを開いたままの端末が後で保存すると消えることがある**ので、送信時に注意を出している
- 電波が弱くて保存できない実測は端末（localStorage）に預け、つながったら送る
- **権限関数（sz_can_edit / sz_can_read）の正本は `supabase/migrations/20261202_sz_site_members.sql`**（itc管理 PR #367 と同じ中身。itc管理の案件の担当メンバーを sz_site_members に写し、edit＝編集・read＝見るだけ）。
  `20261129_sekouzu_*.sql` を単独で再適用しない（sz_can_edit・sz_can_read が古い定義に戻り、担当の権限が edit・read とも黙って消える）。
  戻しは `supabase/rollback/20261202_sz_site_members_down.sql`（本番へは流さない置き場）
- **二重床**：SL → 支持脚 → 床構成（OF1〜OF5、下から層を積む）→ FL。支持脚の高さは FL−床構成の厚みで逆算する。
  居室と水回りで床構成を分けられる（FLは共通）。判定は「支持脚が調整範囲に入るか」と
  「水回りの床下有効に 排水管外径＋勾配の落ち（横引き÷n）＋10 が入るか」。横引き長さ未入力の間は要確認

## 図面データ v2（帯×区間）の書き方

`lib/sz/models/win339.ts` が見本。
- 住戸を北→南の **帯** に分け、帯の中を西→東の **区間**（部屋・壁・躯体）に分ける。同じ `room` の区間は1部屋
- 帯の下の壁は `sep`（どの区間の範囲か）。建具は `sep` の上か、縦の壁区間の上に置く
- 高さは `h`。参照は `'key'`（FL基準）、`'sl:key'`（SL基準）、`'d:0:H'`（建具の値）など
- 判定：帯の幅のそろい・縦の合計と図面の差、廊下有効、器具・ユニットの据付寸法と高さ、天井懐、
  建具の開口・対象壁厚・高さ（両側の天井と近くの梁）、置床の支持脚、排水勾配
- `?demo=win` で見本を触れる

## まだ無いもの

DXF/JWWの書き出し（Claude側の gen_sheet.py で作り直す）、建具図の読み込み、見積明細への反映、
平面の自由な形（今はゾーンを並べた簡略図）。
