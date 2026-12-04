"""26-156 1階 電気：元図PDFの線をそのまま写し（方眼は消す）、手書きの赤印を電気記号に起こした施工図（たたき台）をSVGで出す。
座標は元図PDFのpt（1366x1014）のまま。元図と重ねてそのまま比べられる。
"""
import sys, html, math, os, base64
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
            bb = s['bbox']; hgt = bb[3] - bb[1]; wid = bb[2] - bb[0]
            tb.append((bb[0] + wid * 0.02, bb[1] + hgt * 0.2, bb[2] - wid * 0.02, bb[3] - hgt * 0.12) if abs(dx) > 0.5 else (bb[0] + wid * 0.2, bb[1] + hgt * 0.02, bb[2] - wid * 0.12, bb[3] - hgt * 0.02))

# ── 3. 電気（赤印を記号に）。(x, y) は元図の赤印の位置（pt）、side は付く壁の向き（C＝天井）
#   g＝結線のグループ（スイッチと照明に同じ英字）。q＝要確認の理由
E = [
    # 浴室・洗面
    dict(k='fan',   n='換気扇（浴室）',                        x=588, y=263, side='C', g='b'),
    dict(k='light', n='照明（浴室）',                          x=624, y=293, side='C', g='a', u=True),
    dict(k='sw',    n='スイッチ（浴室 照明・換気扇。2連と推定）',   x=683, y=284, side='W', g='a·b', cnt=2),
    dict(k='sw',    n='スイッチ（洗面）',                      x=683, y=354, side='W', g='c'),
    dict(k='light', n='照明（洗面）',                          x=702, y=322, side='C', g='c', u=True),
    dict(k='out',   n='コンセント 2口 接地（2E）',               x=749, y=355, side='E', lab='2E'),
    dict(k='out',   n='コンセント 2口（洗面台）',                x=749, y=388, side='E', lab='2'),
    # キッチン
    dict(k='out',   n='コンセント「⑪」H1200',                   x=628, y=357, side='N', lab='⑪ H1200', q='丸の中が「11」に見える。1口か2口か読めない'),
    dict(k='out',   n='コンセント 2口 接地（下）',                x=626, y=488, side='S', lab='2E 下'),
    dict(k='out',   n='コンセント 2口（上）',                   x=646, y=488, side='S', lab='2 上'),
    dict(k='ac',    n='「空」（エアコン用？）',                   x=668, y=498, side='S', lab='空', q='「空」の意味（エアコン用コンセント？）'),
    dict(k='out',   n='コンセント 2口 接地（キッチン東）',          x=685, y=526, side='W', lab='2E'),
    # トイレ・廊下・階段・玄関
    dict(k='out',   n='コンセント 2口（トイレ）',                 x=603, y=514, side='N', lab='2'),
    dict(k='light', n='照明（トイレ）',                        x=626, y=528, side='C', g='d', u=True),
    dict(k='sw',    n='スイッチ（トイレ・洋室13.26。2連と推定）',    x=683, y=567, side='N', g='d·e', cnt=2, way='e', q='洋室13.26は北の入口と2か所から線→3路と推定'),
    dict(k='ih',    n='インターホン（手書き「インターホン」）',       x=630, y=590, side='W', lab='インターホン'),
    dict(k='sw',    n='スイッチ（階段 上がり口）',                 x=640, y=623, side='N', g='f', way='f', q='階段は2か所から線→3路と推定'),
    dict(k='light', n='照明（階段）',                          x=628, y=636, side='C', g='f', u=True),
    dict(k='sw',    n='スイッチ（階段・土間・ポーチ。3連と推定）',    x=676, y=765, side='S', g='f·g·h', cnt=3, way='f'),
    dict(k='light', n='照明（土間）',                          x=629, y=718, side='C', g='g'),
    dict(k='light', n='照明（ポーチ・外）',                      x=719, y=802, side='X', g='h', lab='外'),
    # 洋室13.26
    dict(k='sw',    n='スイッチ（洋室13.26 北の入口）',             x=745, y=410, side='N', g='e', way='e'),
    dict(k='light', n='照明（洋室13.26）',                      x=837, y=507, side='C', g='e', u=True),
    dict(k='tv',    n='TV2（洋室13.26）',                      x=930, y=441, side='E', lab='TV2', q='「TV2」＝TV端子2つ／TV＋コンセント2口 のどちらか'),
    dict(k='out',   n='コンセント 2口（洋室13.26 南）',           x=911, y=604, side='S', lab='2'),
    # 和室（元図は TV2 の下に SW。壁に並べるため左右に分けた）
    dict(k='out',   n='コンセント 2口（和室 北東）',               x=932, y=207, side='N', lab='2'),
    dict(k='light', n='照明（和室）',                          x=855, y=315, side='C', g='i', u=True),
    dict(k='tv',    n='TV2（和室）',                           x=884, y=380, side='S', lab='TV2', q='「TV2」の意味'),
    dict(k='sw',    n='スイッチ（和室）',                       x=908, y=391, side='S', g='i'),
    # 洋室16.56
    dict(k='sw',    n='スイッチ（洋室16.56）',                    x=748, y=663, side='W', g='j', q='DL4・照明1の5本が1点から。片切1つか連数があるか不明'),
    dict(k='out',   n='コンセント 2口（洋室16.56 入口）',          x=748, y=681, side='W', lab='2'),
    dict(k='dl',    n='ダウンライト（北西）',                     x=780, y=640, side='C', g='j'),
    dict(k='dl',    n='ダウンライト（北東）',                     x=948, y=640, side='C', g='j'),
    dict(k='dl',    n='ダウンライト（南西）',                     x=792, y=783, side='C', g='j'),
    dict(k='dl',    n='ダウンライト（南東）',                     x=943, y=775, side='C', g='j'),
    dict(k='light', n='照明（洋室16.56 中央）',                   x=853, y=705, side='C', g='j'),
    dict(k='tv',    n='TV2（洋室16.56）',                      x=941, y=815, side='S', lab='TV2', q='「TV2」の意味'),
    dict(k='tv',    n='CATV（洋室16.56）',                     x=975, y=813, side='S', lab='CATV'),
]
NOTES_BLUE = [  # 青の手書き（元図のとおり転記）
    ('CH', 590, 378, 'キッチン 流し（冷温水）'), ('ガス', 556, 462, 'キッチン 西の窓ぎわ'), ('ガス', 588, 486, 'キッチン コンロ'),
    ('C', 746, 309, '洗面 上の器具（冷水のみ＝洗濯機？）'), ('CH', 744, 375, '洗面台（冷温水）'),
]

DIRV = {'N': (0, -1), 'S': (0, 1), 'W': (-1, 0), 'E': (1, 0)}
R = 5.6        # 記号の半径（pt）。A3 に縮めて直径およそ3mm
FS = 7.4       # 記号の横の文字
MM = 0.0601    # pt / mm（3,640mm＝218.8pt）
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
    tb.append((x - 0.5, y - 6.5, x + 7 * len(t), y + 1))
WB = [(r.x0, r.y0, r.x1, r.y1) for r in walls]
BL = (752, 388, 962, 416)      # 黒の手書き線の範囲
out = []
_wb = base64.b64encode(open(os.path.join(os.path.dirname(OUT) or '.', 'wires3.png'), 'rb').read()).decode()
out.append(f'<image x="0" y="0" width="{W:.0f}" height="{H:.0f}" opacity="0.75" href="data:image/png;base64,{_wb}"/>')
import numpy as _np
from PIL import Image as _Im
_wa = _np.array(_Im.open(os.path.join(os.path.dirname(OUT) or '.', 'wires3.png')))[..., 3] > 0
def wire_px(c):
    x0, y0, x1, y1 = [int(v * 3) for v in c]
    return int(_wa[max(0, y0):max(0, y1), max(0, x0):max(0, x1)].sum())
unsnapped = []
placed = []
def crosses(x0, y0, x1, y1):
    n = max(2, int(math.hypot(x1 - x0, y1 - y0) / 0.5))
    for i in range(1, n):
        px, py = x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n
        for (a, b, c, d) in WB:
            if a < px < c and b < py < d: return True
    return False
def ov(a, b): return not (a[2] <= b[0] or b[2] <= a[0] or a[3] <= b[1] or b[3] <= a[1])
for e in E:
    sx, sy, hit = snap(e['x'], e['y'], e['side'])
    if e['side'] in DIRV and hit is None: unsnapped.append(e['n'])
    if e['side'] in DIRV:
        dx, dy = DIRV[e['side']]
        cx, cy = sx - dx * (R + 0.6), sy - dy * (R + 0.6)
    else:
        cx, cy = sx, sy
    e['tx'], e['ty'] = cx, cy           # 本当の位置（赤印を壁に寄せた所）
    n_ = e.get('cnt', 1); hz_ = e['side'] in ('N', 'S')
    def bbox(x, y):
        ex_ = R * 0.7 * (n_ - 1)
        return (x - R * 1.15 - (ex_ if hz_ else 0), y - R * 1.15 - (0 if hz_ else ex_), x + R * 1.15 + (ex_ if hz_ else 0), y + R * 1.15 + (0 if hz_ else ex_))
    def hits(x, y):
        bb = bbox(x, y)
        return any(ov(bb, t) for t in tb + placed + (WB if e['side'] in ('C', 'X') else []))
    if hits(cx, cy):
        best = None
        for rr in [i * 0.5 for i in range(1, 61)]:
            for ang in range(0, 360, 10):
                nx = cx + rr * math.cos(math.radians(ang)); ny = cy + rr * math.sin(math.radians(ang))
                if e['side'] in DIRV:   # 壁の器具は壁に沿ってだけ動かす
                    if e['side'] in ('N', 'S'): ny = cy
                    else: nx = cx
                if not hits(nx, ny) and not crosses(cx, cy, nx, ny): best = (nx, ny); break
            if best: break
        if best: e['moved'] = round(math.hypot(best[0] - cx, best[1] - cy) / MM); cx, cy = best
    e['cx'], e['cy'] = cx, cy
    placed.append(bbox(cx, cy))

ROT = {'S': 0, 'N': 180, 'E': -90, 'W': 90}
def sym(e):
    cx, cy, k = e['cx'], e['cy'], e['k']
    s = []
    st = f'stroke="{RED}" stroke-width="0.8" fill="#fff"'
    a = ROT.get(e['side'], 0)
    if k == 'out':
        s.append(f'<g transform="translate({cx:.2f} {cy:.2f}) rotate({a})"><circle r="{R}" {st}/>'
                 f'<path d="M{-R} 0A{R} {R} 0 0 0 {R} 0Z" fill="{RED}"/>'
                 f'<path d="M{-R*0.32:.2f} {-R*0.85:.2f}V0M{R*0.32:.2f} {-R*0.85:.2f}V0" stroke="{RED}" stroke-width="0.8"/></g>')
    elif k == 'ac':
        s.append(f'<g transform="translate({cx:.2f} {cy:.2f}) rotate({a})"><circle r="{R*1.1:.2f}" {st}/><circle r="{R*0.7:.2f}" stroke="{RED}" stroke-width="0.7" fill="none"/>'
                 f'<path d="M{-R*0.7:.2f} 0A{R*0.7:.2f} {R*0.7:.2f} 0 0 0 {R*0.7:.2f} 0Z" fill="{RED}"/></g>')
    elif k == 'sw':
        n = e.get('cnt', 1); hz = e['side'] in ('N', 'S')
        for i in range(n):
            d = (i - (n - 1) / 2) * R * 1.4
            px, py = (cx + d, cy) if hz else (cx, cy + d)
            s.append(f'<circle cx="{px:.2f}" cy="{py:.2f}" r="{R*0.55:.2f}" fill="{RED}"/>')
    elif k == 'light':
        dash = ' stroke-dasharray="1.6 1.2"' if e.get('u') else ''
        s.append(f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{R:.2f}" stroke="{RED}" stroke-width="0.9" fill="#fff"{dash}/>')
    elif k == 'dl':
        s.append(f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{R:.2f}" {st}/><text x="{cx:.2f}" y="{cy+2.1:.2f}" font-size="5.6" text-anchor="middle" fill="{RED}" font-weight="700">DL</text>')
    elif k == 'fan':
        s.append(f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{R:.2f}" {st}/><path d="M{cx-R*0.75:.2f} {cy}C{cx-R*0.4:.2f} {cy-R*0.9:.2f} {cx-R*0.1:.2f} {cy+R*0.9:.2f} {cx:.2f} {cy}C{cx+R*0.1:.2f} {cy-R*0.9:.2f} {cx+R*0.4:.2f} {cy+R*0.9:.2f} {cx+R*0.75:.2f} {cy}" stroke="{RED}" stroke-width="0.7" fill="none"/>')
    elif k == 'tv':
        s.append(f'<g transform="translate({cx:.2f} {cy:.2f}) rotate({a})"><circle r="{R}" {st}/><path d="M{-R} 0A{R} {R} 0 0 0 {R} 0Z" fill="{RED}"/><circle r="{R*0.42:.2f}" stroke="{RED}" stroke-width="0.7" fill="#fff"/></g>')
    elif k == 'ih':
        s.append(f'<g transform="translate({cx:.2f} {cy:.2f}) rotate({a})"><circle r="{R}" {st}/><path d="M{-R} 0A{R} {R} 0 0 0 {R} 0Z" fill="{RED}"/></g><text x="{cx:.2f}" y="{cy+2:.2f}" font-size="5.6" text-anchor="middle" fill="#fff" font-weight="700">t</text>')
    return s

def tw_(txt, fs): return sum(fs * (1.0 if ord(c) > 0x2E80 else 0.56) for c in txt)

# 引出線：ずらした記号は、本当の位置に小さな点を打って細線で結ぶ
for e in E:
    if e.get('moved'):
        dx, dy = e['cx'] - e['tx'], e['cy'] - e['ty']; d = math.hypot(dx, dy)
        ex, ey = e['cx'] - dx / d * R, e['cy'] - dy / d * R
        out.append(f'<path d="M{e["tx"]:.2f} {e["ty"]:.2f}L{ex:.2f} {ey:.2f}" stroke="{RED}" stroke-width="0.45"/><circle cx="{e["tx"]:.2f}" cy="{e["ty"]:.2f}" r="1.1" fill="{RED}"/>')
labels = []
for e in E:
    out += sym(e)
    parts = []
    if e.get('lab'): parts.append(e['lab'])
    if e.get('g'): parts.append(e['g'])
    if e['k'] == 'sw':
        if e.get('cnt', 1) > 1: parts.append(f'{e["cnt"]}連推定')
        if e.get('way'): parts.append(('' if e.get('cnt', 1) == 1 else e['way'] + '=') + '3路推定')
        if e['g'] == 'j': parts.append('連数不明')
    if e.get('u'): parts.append('推定')
    if e.get('q') and e['k'] != 'sw': parts.append('要確認')
    if not parts: continue
    txt = ' '.join(parts)
    cx, cy = e['cx'], e['cy']
    side = e['side']
    away = {'N': [(0, 1)], 'S': [(0, -1)], 'W': [(1, 0)], 'E': [(-1, 0)]}.get(side, [])
    rows_opts = [[txt]] + ([[parts[0], ' '.join(parts[1:])]] if len(parts) > 1 else []) + ([[' '.join(parts[:2]), ' '.join(parts[2:])]] if len(parts) > 2 else [])
    others = tb + placed + WB + [l[0] for l in labels] + [BL]
    def near(c): return (min(max(cx, c[0]), c[2]), min(max(cy, c[1]), c[3]))
    def ok(c, obs): return not any(ov(c, b) for b in obs) and not crosses(cx, cy, *near(c)) and (obs is not others or wire_px(c) < 6)
    bx = None
    for obs, chk in ((others, True), (tb + WB + [l[0] for l in labels], True), (tb + WB + placed + [l[0] for l in labels] + [BL], False)):
        for rows in rows_opts:
            tw = max(tw_(r, FS) for r in rows); th = FS * 1.15 * len(rows)
            cands = []
            for dist in (R + 1.2, R + 5, R + 10, R + 16, R + 24, R + 34, R + 46):
                for (ux, uy) in away + [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, 1), (1, -1), (-1, -1)]:
                    x0 = cx + dist if ux > 0 else (cx - dist - tw if ux < 0 else cx - tw / 2)
                    y0 = cy + dist if uy > 0 else (cy - dist - th if uy < 0 else cy - th / 2)
                    cands.append((x0, y0, x0 + tw, y0 + th))
            bx = next((c for c in cands if (ok(c, obs) if chk else not any(ov(c, b) for b in obs))), None)
            if bx and not chk: e['far'] = True
            if bx: break
        if bx: break
    if bx is None: print('ラベルの置き場なし', txt); rows = [txt]; tw = tw_(txt, FS); bx = (cx + R + 1, cy - FS / 2, cx + R + 1 + tw, cy + FS / 2)
    txt = rows
    labels.append((bx, txt, e))
for (bx, txt, e) in labels:
    # 文字が記号から離れたら細い引出線
    lx = min(max(e['cx'], bx[0]), bx[2]); ly = min(max(e['cy'], bx[1]), bx[3])
    if math.hypot(lx - e['cx'], ly - e['cy']) > R + 4 or e.get('far'):
        out.append(f'<path d="M{e["cx"]:.2f} {e["cy"]:.2f}L{lx:.2f} {ly:.2f}" stroke="{RED}" stroke-width="0.35" stroke-dasharray="1 1"/>')
    out.append(f'<rect x="{bx[0]-0.6:.2f}" y="{bx[1]-0.4:.2f}" width="{bx[2]-bx[0]+1.2:.2f}" height="{bx[3]-bx[1]+0.8:.2f}" fill="#fff" opacity="0.9"/>')
    for i, r in enumerate(txt):
        out.append(f'<text x="{bx[0]:.2f}" y="{bx[1] + FS * 1.15 * (i + 1) - 1.6:.2f}" font-size="{FS}" fill="{RED}" font-weight="700">{html.escape(r)}</text>')

# 青の手書き（転記）
for (t, x, y, why) in NOTES_BLUE:
    out.append(f'<text x="{x:.2f}" y="{y:.2f}" font-size="6.5" fill="#1c64d6" font-weight="700">{html.escape(t)}</text>')
# 黒の手書きの太線（和室｜洋室13.26の境）：元図の注釈から黒い所だけを切り出してそのまま貼る
import base64
b64 = base64.b64encode(open(os.path.join(os.path.dirname(OUT) or '.', 'blackline.png'), 'rb').read()).decode()
out.append(f'<image x="{BL[0]}" y="{BL[1]}" width="{BL[2]-BL[0]}" height="{BL[3]-BL[1]}" href="data:image/png;base64,{b64}"/>')
out.append(f'<text x="962" y="394" font-size="{FS}" fill="#222" font-weight="700">←手書きの黒い太線</text><text x="966" y="403" font-size="{FS}" fill="#222" font-weight="700">（元図のまま・要確認）</text>')

# ── 4. 凡例・結線・要確認・数（左の余白。寸法線の手前 x≦{MAXX} で折り返す）
from collections import Counter, OrderedDict
LX, MAXX = 24, 355
lg = []
def line(t, y, fs=7.6, fill='#111', bold=False, x=LX + 4, indent=10, maxx=None):
    mx = maxx or MAXX
    """折り返して書く。戻り値は最後の行の y"""
    rows, cur = [], ''
    for ch in t:
        if tw_(cur + ch, fs) > mx - x - (indent if rows else 0): rows.append(cur); cur = ch
        else: cur += ch
    rows.append(cur)
    for i, r in enumerate(rows):
        if i: y += fs * 1.3
        lg.append(f'<text x="{x + (indent if i else 0):.1f}" y="{y:.1f}" font-size="{fs}" fill="{fill}"{" font-weight=\"700\"" if bold else ""}>{html.escape(r)}</text>')
    return y
KN = OrderedDict([('sw', 'スイッチ（●の数＝連数。連数・3路は推定）'), ('light', '照明（種類の記入なし）。破線の丸と「推定」＝元図の丸が不明瞭で、線の終わりを照明と推定'), ('dl', 'ダウンライト'), ('fan', '換気扇'),
                  ('out', 'コンセント（数字＝口数・E＝接地）'), ('ac', '「空」（エアコン用？）'), ('tv', 'TV・CATV端子'), ('ih', 'インターホン')])
cnt = Counter(e['k'] for e in E)
y = 36
y = line('26-156 栄区飯島町 戸建て　1階 電気（施工図・たたき台）', y, fs=11.5, bold=True, x=LX) + 14
y = line('元図：04.図面「栄区戸建て1階電気.pdf」（りのべっち平面＋赤・青・黒の手書き）。壁・建具・窓・寸法・部屋名は元図の線をそのまま写した（方眼だけ消した）。電気は赤の手書きを記号に起こし、付く壁の内側に寄せた。高さは元図に無い（「H1200」の1か所だけ記入あり）。', y, fs=7, fill='#444', x=LX, indent=0) + 16
y = line('凡例と数（元図の赤印と1対1・計%d）' % len(E), y, fs=9, bold=True, x=LX) + 4
for kk, nm in KN.items():
    y += 15
    lg += sym(dict(k=kk, cx=LX + 10, cy=y - 3, side='S', cnt=1, u=(kk == 'light')))
    lg.append(f'<text x="{MAXX - 14}" y="{y}" font-size="8" fill="#111" font-weight="700" text-anchor="end">{cnt.get(kk, 0)}</text>')
    y = line(nm, y, fs=7.4, x=LX + 22, indent=0, maxx=MAXX - 26)
y += 10; y = line('・赤い小さな点と細線：文字と重なるので記号をずらした所。点が本当の位置。', y + 8, fs=7, x=LX)
y += 16
y = line('結線（細い赤線＝元図の手書きの線をそのまま写したもの。英字は確かめ用：同じ英字を同じスイッチで点ける）', y, fs=9, bold=True, x=LX)
groups = OrderedDict()
for e in E:
    if e['k'] != 'sw' and e.get('g'): groups.setdefault(e['g'], []).append(e['n'] + ('（推定）' if e.get('u') else ''))
sws = {}
for e in E:
    if e['k'] == 'sw':
        for g in e['g'].split('·'): sws.setdefault(g, []).append(e['n'].replace('スイッチ', 'SW'))
for g in sorted(groups):
    y += 10.5
    lg.append(f'<text x="{LX + 4}" y="{y:.1f}" font-size="7.4" fill="{RED}" font-weight="700">{g}</text>')
    y = line('・'.join(groups[g]) + ' ← ' + ' ／ '.join(sws.get(g, ['（スイッチなし）'])), y, fs=7.2, x=LX + 14)
y += 16
y = line('要確認（読み切れない所）', y, fs=9, bold=True, x=LX)
for t in [f'{e["n"]}：{e["q"]}' for e in E if e.get('q')] + [
        '照明（浴室・洗面・トイレ・和室・洋室13.26・階段）：元図は線の先の小さな丸・輪で、照明の丸かはっきりしない。照明と推定（図では破線の丸）',
        '連数・3路：元図に書いていない。線の本数と、2か所から線が来ていることからの推定',
        '和室｜洋室13.26の境の黒い太線（手書き）：壁の新設か、ほかの意味か',
        '照明の種類（シーリング・ブラケット等）と器具の高さは記入なし']:
    y = line('・' + t, y + 10, fs=7, x=LX + 4)
y += 16
y = line('青の手書き（転記）', y, fs=9, bold=True, x=LX)
for (t, x, yy, why) in NOTES_BLUE:
    y += 10
    lg.append(f'<text x="{LX + 4}" y="{y:.1f}" font-size="7.2" fill="#1c64d6" font-weight="700">{html.escape(t)}</text>')
    line(why, y, fs=7.2, x=LX + 26)
moved = [f"{e['n']} {e['moved']}mm" for e in E if e.get('moved')]
if moved:
    y += 16
    y = line('ずらした器具（赤印の位置から・引出線あり）：' + '、'.join(moved), y, fs=6.8, x=LX)
if unsnapped:
    y = line('壁に寄せられなかった器具：' + '、'.join(unsnapped), y + 12, fs=7, fill='#c00', x=LX)
print('legend bottom y', round(y))

doc = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W:.0f} {H:.0f}" width="{W:.0f}" height="{H:.0f}" font-family="'IPAGothic','IPAPGothic',sans-serif">
<rect width="100%" height="100%" fill="#fff"/>
<g id="base">{''.join(svg)}</g>
<g id="text">{''.join(texts)}</g>
<g id="elec">{''.join(out)}</g>
<g id="legend">{''.join(lg)}</g>
</svg>'''
open(OUT, 'w').write(doc)
print('moved', [(e['n'], e.get('moved')) for e in E if e.get('moved')]); print('walls', len(walls), 'elec', len(E), 'unsnapped', unsnapped, dict(cnt))
