"""26-156 1階 電気：元図PDFの線をそのまま写し（方眼は消す）、手書きの赤印を電気記号に起こした施工図（たたき台）をSVGで出す。
座標は元図PDFのpt（1366x1014）のまま。元図と重ねてそのまま比べられる。
"""
import sys, html, math
import pymupdf

SRC = sys.argv[1]
OUT = sys.argv[2]
p = pymupdf.open(SRC)[0]
W, H = p.rect.width, p.rect.height

def col(c):
    if not c: return 'none'
    return '#%02x%02x%02x' % tuple(int(round(v * 255)) for v in c)

# ── 1. 元図の線（方眼の点・線を除く）
svg = []
walls = []
for d in p.get_drawings():
    fill, stroke, w = d.get('fill'), d.get('color'), d.get('width') or 0
    r = d['rect']
    if fill and round(fill[0], 2) == 0.91 and r.width < 3 and r.height < 3: continue        # 方眼の点
    if stroke and round(stroke[0], 2) == 0.91 and max(r.width, r.height) > 500: continue    # 方眼の線
    parts = []
    for it in d['items']:
        k = it[0]
        if k == 'l': parts.append(f'M{it[1].x:.2f} {it[1].y:.2f}L{it[2].x:.2f} {it[2].y:.2f}')
        elif k == 'c': parts.append(f'M{it[1].x:.2f} {it[1].y:.2f}C{it[2].x:.2f} {it[2].y:.2f} {it[3].x:.2f} {it[3].y:.2f} {it[4].x:.2f} {it[4].y:.2f}')
        elif k == 're': q = it[1]; parts.append(f'M{q.x0:.2f} {q.y0:.2f}H{q.x1:.2f}V{q.y1:.2f}H{q.x0:.2f}Z')
        elif k == 'qu': q = it[1]; parts.append(f'M{q.ul.x:.2f} {q.ul.y:.2f}L{q.ur.x:.2f} {q.ur.y:.2f}L{q.lr.x:.2f} {q.lr.y:.2f}L{q.ll.x:.2f} {q.ll.y:.2f}Z')
    if not parts: continue
    dpath = ''.join(parts)
    if d['type'] in ('f', 'fs') and d.get('closePath', True):
        pass
    attrs = []
    attrs.append(f'fill="{col(fill)}"' if fill and 'f' in d['type'] else 'fill="none"')
    if fill and d.get('fill_opacity') is not None and d['fill_opacity'] < 1: attrs.append(f'fill-opacity="{d["fill_opacity"]:.2f}"')
    if stroke and d.get('stroke_opacity') is not None and d['stroke_opacity'] < 1: attrs.append(f'stroke-opacity="{d["stroke_opacity"]:.2f}"')
    if stroke and 's' in d['type']:
        attrs.append(f'stroke="{col(stroke)}" stroke-width="{w:.2f}"')
        if d.get('dashes') and d['dashes'] not in ('[] 0', '[] 0.0'):
            da = d['dashes'].split(']')[0].strip('[ ').replace(' ', ',')
            if da: attrs.append(f'stroke-dasharray="{da}"')
        if d.get('lineCap'): attrs.append('stroke-linecap="butt"')
    if fill and tuple(round(v, 1) for v in fill) == (0.0, 0.0, 0.0) and d['items'][0][0] == 're' and min(r.width, r.height) < 8:
        walls.append(r)
    svg.append(f'<path d="{dpath}" {" ".join(attrs)}/>')

# 斜めの壁（多角形）も壁として当たり判定に入れる（外接矩形ではなく線分で見る）
# ── 2. 元図の文字
texts = []
tb = []
for b in p.get_text('rawdict')['blocks']:
    for l in b.get('lines', []):
        dx, dy = l['dir']
        for s in l['spans']:
            t = ''.join(c['c'] for c in s['chars']).replace('娔', '（').replace('娘', '）')   # 元図の文字コード表の化け
            if not t.strip(): continue
            ox, oy = s['origin']
            ang = math.degrees(math.atan2(dy, dx))
            bold = 'W6' in s['font']
            fillc = '#%06x' % s['color']
            tr = f' transform="rotate({ang:.1f} {ox:.2f} {oy:.2f})"' if abs(ang) > 1 else ''
            bb0 = s['bbox']; tl = math.hypot(bb0[2] - bb0[0], bb0[3] - bb0[1]) if False else (abs(bb0[2] - bb0[0]) if abs(dx) > 0.5 else abs(bb0[3] - bb0[1]))
            texts.append(f'<text x="{ox:.2f}" y="{oy:.2f}" font-size="{s["size"]:.1f}" fill="{fillc}"{" font-weight=\"700\"" if bold else ""} textLength="{tl:.2f}" lengthAdjust="spacingAndGlyphs"{tr}>{html.escape(t)}</text>')
            bb = s['bbox']; tb.append((bb[0], bb[1], bb[2], bb[3]))

# ── 3. 電気（赤印を記号に）。(x, y) は元図の赤印の位置（pt）、side は付く壁の向き（C＝天井）
#   g＝結線のグループ（スイッチと照明に同じ英字）。q＝要確認の理由
E = [
    # 浴室・洗面
    dict(k='fan',   n='換気扇（浴室）',               x=588, y=263, side='C', g='b'),
    dict(k='light', n='照明（浴室）',                 x=624, y=293, side='C', g='a'),
    dict(k='sw',    n='スイッチ 2連（浴室 照明・換気扇）', x=683, y=284, side='W', g='a·b', cnt=2),
    dict(k='sw',    n='スイッチ（洗面）',             x=683, y=354, side='W', g='c'),
    dict(k='light', n='照明（洗面）',                 x=702, y=322, side='C', g='c'),
    dict(k='out',   n='コンセント 2口 接地（2E）',      x=749, y=355, side='E', lab='2E'),
    dict(k='out',   n='コンセント 2口（洗面台）',       x=749, y=388, side='E', lab='2'),
    # キッチン
    dict(k='out',   n='コンセント「⑪」H1200',          x=628, y=357, side='N', lab='⑪ H1200', q='丸の中が「11」に見える。1口か2口か読めない'),
    dict(k='out',   n='コンセント 2口 接地（下）',       x=626, y=488, side='S', lab='2E 下'),
    dict(k='out',   n='コンセント 2口（上）',          x=644, y=488, side='S', lab='2 上'),
    dict(k='ac',    n='「空」（エアコン用？）',          x=666, y=498, side='S', lab='空', q='「空」の意味（エアコン用コンセント？）'),
    dict(k='out',   n='コンセント 2口 接地（キッチン東）', x=685, y=526, side='W', lab='2E'),
    # トイレ・廊下・階段・玄関
    dict(k='out',   n='コンセント 2口（トイレ）',        x=603, y=514, side='N', lab='2'),
    dict(k='light', n='照明（トイレ）',               x=626, y=528, side='C', g='d'),
    dict(k='sw',    n='スイッチ 2連（トイレ・洋室13.26）', x=683, y=567, side='N', g='d·e', cnt=2, way='e', q='洋室13.26は北の入口のスイッチと2か所から線→3路と推定'),
    dict(k='ih',    n='インターホン（手書き「インターホン」）', x=630, y=590, side='W', lab='インターホン'),
    dict(k='sw',    n='スイッチ（階段 上がり口）',        x=640, y=623, side='N', g='f', way='f', q='階段は2か所から線→3路と推定'),
    dict(k='light', n='照明（階段）',                 x=628, y=636, side='C', g='f'),
    dict(k='sw',    n='スイッチ 3連（階段・土間・ポーチ）', x=676, y=765, side='S', g='f·g·h', cnt=3, way='f'),
    dict(k='light', n='照明（土間）',                 x=629, y=718, side='C', g='g'),
    dict(k='light', n='照明（ポーチ・外）',             x=713, y=802, side='X', g='h', lab='外'),
    # 洋室13.26
    dict(k='sw',    n='スイッチ（洋室13.26 北の入口）',    x=745, y=410, side='N', g='e', way='e'),
    dict(k='light', n='照明（洋室13.26）',             x=837, y=507, side='C', g='e'),
    dict(k='tv',    n='TV2（洋室13.26）',             x=930, y=441, side='E', lab='TV2', q='「TV2」＝TV端子2つ／TV＋コンセント2口 のどちらか'),
    dict(k='out',   n='コンセント 2口（洋室13.26 南）',  x=911, y=604, side='S', lab='2'),
    # 和室
    dict(k='out',   n='コンセント 2口（和室 北東）',      x=905, y=214, side='N', lab='2'),
    dict(k='light', n='照明（和室）',                 x=855, y=315, side='C', g='i'),
    dict(k='tv',    n='TV2（和室）',                  x=868, y=385, side='S', lab='TV2', q='「TV2」の意味'),
    dict(k='sw',    n='スイッチ（和室）',              x=884, y=398, side='S', g='i'),
    # 洋室16.56
    dict(k='sw',    n='スイッチ（洋室16.56）',           x=748, y=663, side='W', g='j', q='DL4・照明1の5本が1点から。片切1つか連数か不明'),
    dict(k='out',   n='コンセント 2口（洋室16.56 入口）', x=748, y=677, side='W', lab='2'),
    dict(k='dl',    n='ダウンライト（北西）',            x=780, y=640, side='C', g='j'),
    dict(k='dl',    n='ダウンライト（北東）',            x=948, y=640, side='C', g='j'),
    dict(k='dl',    n='ダウンライト（南西）',            x=792, y=783, side='C', g='j'),
    dict(k='dl',    n='ダウンライト（南東）',            x=943, y=775, side='C', g='j'),
    dict(k='light', n='照明（洋室16.56 中央）',          x=853, y=705, side='C', g='j'),
    dict(k='tv',    n='TV2（洋室16.56）',             x=943, y=815, side='S', lab='TV2', q='「TV2」の意味'),
    dict(k='tv',    n='CATV（洋室16.56）',            x=968, y=812, side='S', lab='CATV'),
]
NOTES_BLUE = [  # 青の手書き（元図のとおり転記）
    ('CH', 590, 378, 'キッチン 流し（冷温水）'), ('ガス', 556, 462, 'キッチン 西の窓ぎわ'), ('ガス', 588, 486, 'キッチン コンロ'),
    ('C', 746, 309, '洗面 上の器具（冷水のみ＝洗濯機？）'), ('CH', 744, 375, '洗面台（冷温水）'),
]

DIRV = {'N': (0, -1), 'S': (0, 1), 'W': (-1, 0), 'E': (1, 0)}
R = 4.2   # 記号の半径（pt）
RED = '#d6336c'

def snap(x, y, side):
    """赤印から壁の向きへ進み、最初に当たる壁の内側の面に寄せる"""
    if side not in DIRV: return x, y, None
    dx, dy = DIRV[side]
    for t in [i * 0.5 for i in range(0, 80)]:
        px, py = x + dx * t, y + dy * t
        for r in walls:
            if r.x0 - 0.01 <= px <= r.x1 + 0.01 and r.y0 - 0.01 <= py <= r.y1 + 0.01:
                if side == 'N': return x, r.y1, r
                if side == 'S': return x, r.y0, r
                if side == 'W': return r.x1, y, r
                if side == 'E': return r.x0, y, r
    return x, y, None

for (t, x, y, why) in NOTES_BLUE:
    tb.append((x - 0.5, y - 6, x + 6.5 * len(t), y + 1))
WB = [(r.x0, r.y0, r.x1, r.y1) for r in walls]
out = []
boxes = [b for b in tb]      # 文字と記号の重なりを避ける
unsnapped = []
placed = []
for e in E:
    sx, sy, hit = snap(e['x'], e['y'], e['side'])
    if e['side'] in DIRV and hit is None: unsnapped.append(e['n'])
    e['sx'], e['sy'] = sx, sy
    # 記号の中心：壁の面から R だけ内側
    if e['side'] in DIRV:
        dx, dy = DIRV[e['side']]
        cx, cy = sx - dx * (R + 0.6), sy - dy * (R + 0.6)
    else:
        cx, cy = sx, sy
    # 天井の器具・壁から離れた記号は、元図の文字と重ならない所まで少しずらす（ずらした量は記録）
    n_ = e.get('cnt', 1); hz_ = e['side'] in ('N', 'S')
    def hits(x, y):
        ex_ = R * 0.65 * (n_ - 1)
        bb = (x - R * 1.2 - (ex_ if hz_ else 0), y - R * 1.2 - (0 if hz_ else ex_), x + R * 1.2 + (ex_ if hz_ else 0), y + R * 1.2 + (0 if hz_ else ex_))
        return any(not (bb[2] <= t[0] or t[2] <= bb[0] or bb[3] <= t[1] or t[3] <= bb[1]) for t in tb + placed + (WB if e['side'] == 'C' else []))
    if hits(cx, cy):
        best = None
        for rr in [i * 1.0 for i in range(1, 41)]:
            for ang in range(0, 360, 15):
                nx = cx + rr * math.cos(math.radians(ang)); ny = cy + rr * math.sin(math.radians(ang))
                if e['side'] in DIRV:   # 壁の器具は壁に沿ってだけ動かす
                    if e['side'] in ('N', 'S'): ny = cy
                    else: nx = cx
                if not hits(nx, ny): best = (nx, ny); break
            if best: break
        if best: e['moved'] = round(math.hypot(best[0] - cx, best[1] - cy) / 0.0601); cx, cy = best
    e['cx'], e['cy'] = cx, cy
    placed.append((cx - R, cy - R, cx + R, cy + R))

ROT = {'S': 0, 'N': 180, 'E': -90, 'W': 90}
def sym(e):
    cx, cy, k = e['cx'], e['cy'], e['k']
    s = []
    st = f'stroke="{RED}" stroke-width="0.7" fill="#fff"'
    if k == 'out':
        a = ROT.get(e['side'], 0)
        s.append(f'<g transform="translate({cx:.2f} {cy:.2f}) rotate({a})"><circle r="{R}" {st}/>'
                 f'<path d="M{-R} 0A{R} {R} 0 0 0 {R} 0Z" fill="{RED}"/>'
                 f'<path d="M{-R*0.32:.2f} {-R*0.85:.2f}V0M{R*0.32:.2f} {-R*0.85:.2f}V0" stroke="{RED}" stroke-width="0.7"/></g>')
    elif k == 'ac':
        a = ROT.get(e['side'], 0)
        s.append(f'<g transform="translate({cx:.2f} {cy:.2f}) rotate({a})"><circle r="{R*1.15:.2f}" {st}/><circle r="{R*0.75:.2f}" stroke="{RED}" stroke-width="0.6" fill="none"/>'
                 f'<path d="M{-R*0.75:.2f} 0A{R*0.75:.2f} {R*0.75:.2f} 0 0 0 {R*0.75:.2f} 0Z" fill="{RED}"/></g>')
    elif k == 'sw':
        n = e.get('cnt', 1)
        hz = e['side'] in ('N', 'S')
        for i in range(n):
            d = (i - (n - 1) / 2) * R * 1.25
            px, py = (cx + d, cy) if hz else (cx, cy + d)
            s.append(f'<circle cx="{px:.2f}" cy="{py:.2f}" r="{R*0.55:.2f}" fill="{RED}"/>')
    elif k == 'light':
        s.append(f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{R*1.1:.2f}" {st}/>')
    elif k == 'dl':
        s.append(f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{R*1.1:.2f}" {st}/><text x="{cx:.2f}" y="{cy+1.6:.2f}" font-size="4.4" text-anchor="middle" fill="{RED}" font-weight="700">DL</text>')
    elif k == 'fan':
        s.append(f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{R*1.1:.2f}" {st}/><path d="M{cx-R*0.8:.2f} {cy}C{cx-R*0.4:.2f} {cy-R*0.9:.2f} {cx-R*0.1:.2f} {cy+R*0.9:.2f} {cx:.2f} {cy}C{cx+R*0.1:.2f} {cy-R*0.9:.2f} {cx+R*0.4:.2f} {cy+R*0.9:.2f} {cx+R*0.8:.2f} {cy}" stroke="{RED}" stroke-width="0.6" fill="none"/>')
    elif k == 'tv':
        a = ROT.get(e['side'], 0)
        s.append(f'<g transform="translate({cx:.2f} {cy:.2f}) rotate({a})"><circle r="{R}" {st}/><path d="M{-R} 0A{R} {R} 0 0 0 {R} 0Z" fill="{RED}"/><circle r="{R*0.42:.2f}" stroke="{RED}" stroke-width="0.6" fill="#fff"/></g>')
    elif k == 'ih':
        a = ROT.get(e['side'], 0)
        s.append(f'<g transform="translate({cx:.2f} {cy:.2f}) rotate({a})"><circle r="{R}" {st}/><path d="M{-R} 0A{R} {R} 0 0 0 {R} 0Z" fill="{RED}"/></g><text x="{cx:.2f}" y="{cy+1.5:.2f}" font-size="4.2" text-anchor="middle" fill="#fff" font-weight="700">t</text>')
    return s

def overlap(a, b): return not (a[2] <= b[0] or b[2] <= a[0] or a[3] <= b[1] or b[3] <= a[1])

labels = []
for e in E:
    out += sym(e)
    parts = []
    if e.get('lab'): parts.append(e['lab'])
    if e.get('g'): parts.append(e['g'])
    if e['k'] == 'sw' and e.get('way'): parts.append('3路?')
    if e.get('q'): parts.append('要確認')
    if not parts: continue
    txt = ' '.join(parts)
    fs = 5.6
    tw = sum(fs * (1.0 if ord(c) > 0x2E80 else 0.55) for c in txt)
    cx, cy = e['cx'], e['cy']
    # 置き場所の候補：壁から離れる向きを先に、次に左右
    side = e['side']
    away = {'N': [(0, 1)], 'S': [(0, -1)], 'W': [(1, 0)], 'E': [(-1, 0)]}.get(side, [])
    cands = []
    for (ux, uy) in away + [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, 1), (1, -1), (-1, -1)]:
        for dist in (R + 1.5, R + 6, R + 11, R + 17):
            if ux > 0: x0 = cx + dist
            elif ux < 0: x0 = cx - dist - tw
            else: x0 = cx - tw / 2
            if uy > 0: y0 = cy + dist
            elif uy < 0: y0 = cy - dist - fs
            else: y0 = cy - fs / 2
            cands.append((x0, y0, x0 + tw, y0 + fs))
    bx = next((c for c in cands if not any(overlap(c, b) for b in boxes + placed + [l[0] for l in labels])), cands[0])
    labels.append((bx, txt, e))
for (bx, txt, e) in labels:
    out.append(f'<rect x="{bx[0]-0.6:.2f}" y="{bx[1]-0.4:.2f}" width="{bx[2]-bx[0]+1.2:.2f}" height="{bx[3]-bx[1]+0.8:.2f}" fill="#fff" opacity="0.85"/>')
    out.append(f'<text x="{bx[0]:.2f}" y="{bx[3]-1.0:.2f}" font-size="5.6" fill="{RED}" font-weight="700">{html.escape(txt)}</text>')

# 青の手書き（転記）
for (t, x, y, why) in NOTES_BLUE:
    out.append(f'<text x="{x:.2f}" y="{y:.2f}" font-size="6" fill="#1c64d6" font-weight="700">{html.escape(t)}</text>')
# 黒の手書きの太線（和室｜洋室13.26の境）：意味不明なので破線で写して注記
out.append('<path d="M757 401.8H955" stroke="#222" stroke-width="2.6" stroke-dasharray="5 2.5" opacity="0.75"/>')
out.append(f'<text x="800" y="414" font-size="5.6" fill="#222" font-weight="700">※手書きの黒い太線（要確認）</text>')

# ── 4. 凡例・結線・要確認・数（左の余白）
from collections import Counter, OrderedDict
KN = OrderedDict([('sw', 'スイッチ（●の数＝連数）'), ('light', '照明（種類の記入なし）'), ('dl', 'ダウンライト'), ('fan', '換気扇'),
                  ('out', 'コンセント（数字＝口数・E＝接地）'), ('ac', '「空」（エアコン用？）'), ('tv', 'TV・CATV端子'), ('ih', 'インターホン')])
cnt = Counter(e['k'] for e in E)
lg = []
y = 40
lg.append(f'<text x="24" y="{y}" font-size="13" font-weight="700" fill="#111">26-156 栄区飯島町 戸建て　1階 電気（施工図・たたき台）</text>'); y += 15
lg.append(f'<text x="24" y="{y}" font-size="7" fill="#444">元図：04.図面「栄区戸建て1階電気.pdf」（りのべっち平面＋赤・青・黒の手書き）。壁・建具・窓・寸法・部屋名は元図の線をそのまま写した（方眼だけ消した）。</text>'); y += 10
lg.append(f'<text x="24" y="{y}" font-size="7" fill="#444">電気は赤の手書きを記号に起こし、付く壁の内側に寄せた。高さは元図に無い（「H1200」だけ記入あり）。</text>'); y += 18
lg.append(f'<text x="24" y="{y}" font-size="9" font-weight="700" fill="#111">凡例と数（元図の赤印と1対1）</text>'); y += 6
demo = []
for kk, nm in KN.items():
    y += 13
    e = dict(k=kk if kk != 'ih' else 'ih', cx=34, cy=y - 3, side='S', cnt=1)
    lg += sym(e)
    lg.append(f'<text x="46" y="{y}" font-size="7.5" fill="#111">{nm}</text><text x="200" y="{y}" font-size="7.5" fill="#111" font-weight="700">{cnt.get(kk, 0)}</text>')
y += 18
lg.append(f'<text x="24" y="{y}" font-size="9" font-weight="700" fill="#111">結線（英字が同じものを同じスイッチで点ける）</text>')
groups = OrderedDict()
for e in E:
    if e['k'] == 'sw': continue
    if e.get('g'): groups.setdefault(e['g'], []).append(e['n'])
sws = {}
for e in E:
    if e['k'] == 'sw':
        for g in e['g'].split('·'): sws.setdefault(g, []).append(e['n'].replace('スイッチ', 'SW'))
for g, items in groups.items():
    y += 10
    lg.append(f'<text x="28" y="{y}" font-size="7" fill="{RED}" font-weight="700">{g}</text><text x="40" y="{y}" font-size="7" fill="#111">{html.escape("・".join(items))} ← {html.escape(" ／ ".join(sws.get(g, ["（スイッチなし）"])))}</text>')
y += 18
lg.append(f'<text x="24" y="{y}" font-size="9" font-weight="700" fill="#111">要確認（読み切れない所）</text>')
for e in E:
    if e.get('q'):
        y += 10
        lg.append(f'<text x="28" y="{y}" font-size="7" fill="#111">・{html.escape(e["n"])}：{html.escape(e["q"])}</text>')
y += 10; lg.append('<text x="28" y="{}" font-size="7" fill="#111">・和室｜洋室13.26の境の黒い太線（手書き）：壁の新設か、ほかの意味か</text>'.format(y))
y += 10; lg.append(f'<text x="28" y="{y}" font-size="7" fill="#111">・照明の種類（シーリング・ブラケット等）と器具の高さは記入なし</text>')
y += 18
lg.append(f'<text x="24" y="{y}" font-size="9" font-weight="700" fill="#111">青の手書き（転記）</text>')
for (t, x, yy, why) in NOTES_BLUE:
    y += 10
    lg.append(f'<text x="28" y="{y}" font-size="7" fill="#111"><tspan fill="#1c64d6" font-weight="700">{html.escape(t)}</tspan>　{html.escape(why)}</text>')
moved = [f"{e['n']} 約{e['moved']}mm" for e in E if e.get('moved')]
if moved:
    y += 14; lg.append(f'<text x="24" y="{y}" font-size="7" fill="#111">文字と重なるので赤印の位置からずらした器具：</text>')
    for m in moved: y += 9; lg.append(f'<text x="30" y="{y}" font-size="6.5" fill="#111">・{html.escape(m)}</text>')
if unsnapped:
    y += 14; lg.append(f'<text x="24" y="{y}" font-size="7" fill="#c00">壁に寄せられなかった器具：{html.escape("、".join(unsnapped))}</text>')

doc = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W:.0f} {H:.0f}" width="{W:.0f}" height="{H:.0f}" font-family="'IPAGothic','IPAPGothic',sans-serif">
<rect width="100%" height="100%" fill="#fff"/>
<g id="base">{''.join(svg)}</g>
<g id="text">{''.join(texts)}</g>
<g id="elec">{''.join(out)}</g>
<g id="legend">{''.join(lg)}</g>
</svg>'''
open(OUT, 'w').write(doc)
print('moved', [(e['n'], e.get('moved')) for e in E if e.get('moved')]); print('walls', len(walls), 'elec', len(E), 'unsnapped', unsnapped, dict(cnt))
