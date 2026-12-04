"""26-156 1階 電気：元図PDFの線をそのまま写し（方眼は消す）、手書きの赤印を電気記号に起こした施工図（たたき台）をSVGで出す。
座標は元図PDFのpt（1366x1014）のまま。元図と重ねてそのまま比べられる。
"""
import sys, html, math, os, base64
import pymupdf

SRC, OUT, DATA, FULL3, BASE3, WIRES = sys.argv[1:7]
import runpy
D = runpy.run_path(DATA)
p = pymupdf.open(SRC)[0]
W, H = p.rect.width, p.rect.height

def col(c):
    if not c: return 'none'
    return '#%02x%02x%02x' % tuple(int(round(v * 255)) for v in c)

# ── 1. 元図の線（方眼の点・線を除く）
svg = []
walls = []
UP = []   # 下敷きの線：{d, f, fo, fr, s, sw, sd}
UT = []   # 下敷きの文字：{t, x, y, z, c, b, r, l}
for d in p.get_drawings():
    fill, stroke, w = d.get('fill'), d.get('color'), d.get('width') or 0
    r = d['rect']
    if fill and round(fill[0], 2) == 0.91 and r.width < 3 and r.height < 3: continue        # 方眼の点
    if stroke and round(stroke[0], 2) == 0.91 and max(r.width, r.height) > 500: continue    # 方眼の線
    parts = []
    last = None   # つながった線は1本の道にする（多角形の塗りが閉じるように）
    for it in d['items']:
        k = it[0]
        if k in ('l', 'c'):
            a = it[1]
            if last is None or abs(a.x - last.x) > 0.01 or abs(a.y - last.y) > 0.01: parts.append(f'M{a.x:.2f} {a.y:.2f}')
            if k == 'l': parts.append(f'L{it[2].x:.2f} {it[2].y:.2f}'); last = it[2]
            else: parts.append(f'C{it[2].x:.2f} {it[2].y:.2f} {it[3].x:.2f} {it[3].y:.2f} {it[4].x:.2f} {it[4].y:.2f}'); last = it[4]
        elif k == 're': q = it[1]; parts.append(f'M{q.x0:.2f} {q.y0:.2f}H{q.x1:.2f}V{q.y1:.2f}H{q.x0:.2f}Z'); last = None
        elif k == 'qu': q = it[1]; parts.append(f'M{q.ul.x:.2f} {q.ul.y:.2f}L{q.ur.x:.2f} {q.ur.y:.2f}L{q.lr.x:.2f} {q.lr.y:.2f}L{q.ll.x:.2f} {q.ll.y:.2f}Z'); last = None
    if fill and 'f' in d['type'] and parts and not parts[-1].endswith('Z'): parts.append('Z')
    if not parts: continue
    dpath = ''.join(parts)
    if d['type'] in ('f', 'fs') and d.get('closePath', True):
        pass
    attrs = []
    attrs.append(f'fill="{col(fill)}"' if fill and 'f' in d['type'] else 'fill="none"')
    if fill and d.get('even_odd'): attrs.append('fill-rule="evenodd"')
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
    _u = {'d': dpath}
    if fill and 'f' in d['type']:
        _u['f'] = col(fill)
        if d.get('fill_opacity') is not None and d['fill_opacity'] < 1: _u['fo'] = round(d['fill_opacity'], 3)
        if d.get('even_odd'): _u['fr'] = 1
    if stroke and 's' in d['type']:
        _u['s'] = col(stroke); _u['sw'] = round(w, 2)
        if d.get('dashes') and d['dashes'] not in ('[] 0', '[] 0.0'):
            _da = d['dashes'].split(']')[0].strip('[ ').replace(' ', ',')
            if _da: _u['sd'] = _da
    UP.append(_u)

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
            UT.append({'t': t, 'x': round(ox, 2), 'y': round(oy, 2), 'z': round(s['size'], 1), 'c': fillc, **({'b': 1} if bold else {}), **({'r': round(ang, 1)} if abs(ang) > 1 else {}), 'l': round(tl, 2)})
            bb = s['bbox']; hgt = bb[3] - bb[1]; wid = bb[2] - bb[0]
            tb.append((bb[0] + wid * 0.02, bb[1] + hgt * 0.2, bb[2] - wid * 0.02, bb[3] - hgt * 0.12) if abs(dx) > 0.5 else (bb[0] + wid * 0.2, bb[1] + hgt * 0.02, bb[2] - wid * 0.12, bb[3] - hgt * 0.02))

# ── 3. 電気（赤印を記号に）。(x, y) は元図の赤印の位置（pt）、side は付く壁の向き（C＝天井）
#   g＝結線のグループ（スイッチと照明に同じ英字）。q＝要確認の理由
E = D['E']
NOTES = D['NOTES']

DIRV = {'N': (0, -1), 'S': (0, 1), 'W': (-1, 0), 'E': (1, 0)}
R = 5.6        # 記号の半径（pt）。A3 に縮めて直径およそ3mm
FS = 7.4       # 記号の横の文字
MM = 0.05847   # pt / mm（外壁の外々と全体寸法から。1階・2階とも同じ）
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

for (t, x, y, why, c_) in NOTES:
    tb.append((x - 0.5, y - 6.5, x + 7 * len(t), y + 1))
WB = [(r.x0, r.y0, r.x1, r.y1) for r in walls]
# 黒の手書き：元図の注釈から黒い画素だけを切り出す（小さな点は捨てる）
import numpy as _np
from PIL import Image as _Im
from scipy.ndimage import label as _label
_f = _np.array(_Im.open(FULL3).convert('RGB')).astype(int); _b = _np.array(_Im.open(BASE3).convert('RGB')).astype(int)
_dk = (_np.abs(_f - _b).sum(axis=2) > 60) & (_f[..., 0] < 120) & (_f[..., 1] < 120) & (_f[..., 2] < 120)
_lb, _n = _label(_dk); _sz = _np.bincount(_lb.ravel()); _dk &= _np.isin(_lb, _np.nonzero(_sz > 40)[0]) & (_lb > 0)
_rgba = _np.zeros(_dk.shape + (4,), dtype=_np.uint8); _rgba[..., :3] = 25; _rgba[..., 3] = _dk * 255
_dark_png = os.path.join(os.path.dirname(OUT) or '.', os.path.basename(OUT).replace('.svg', '_dark.png'))
_Im.fromarray(_rgba, 'RGBA').save(_dark_png)
_ys, _xs = _np.nonzero(_dk)
DARKBOXES = []
if len(_xs):
    _lb2, _ = _label(_dk)
    for _sl in __import__('scipy.ndimage', fromlist=['find_objects']).find_objects(_lb2):
        if _sl: DARKBOXES.append((_sl[1].start / 3, _sl[0].start / 3, _sl[1].stop / 3, _sl[0].stop / 3))
BL = (0, 0, 0, 0)
out = []
_wb = base64.b64encode(open(WIRES, 'rb').read()).decode()
out.append(f'<image x="0" y="0" width="{W:.0f}" height="{H:.0f}" href="data:image/png;base64,{_wb}"/>')
_wa = _np.array(_Im.open(WIRES))[..., 3] > 0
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
    elif k == 'emp':   # 空配管（器具なし・配管のみ）：破線の四角に「空」
        s.append(f'<rect x="{cx-R:.2f}" y="{cy-R:.2f}" width="{R*2:.2f}" height="{R*2:.2f}" stroke="{RED}" stroke-width="0.8" stroke-dasharray="1.6 1.2" fill="#fff"/><text x="{cx:.2f}" y="{cy+2:.2f}" font-size="5.6" text-anchor="middle" fill="{RED}" font-weight="700">空</text>')
    elif k == 'acu':
        s.append(f'<rect x="{cx-R*1.9:.2f}" y="{cy-R*0.75:.2f}" width="{R*3.8:.2f}" height="{R*1.5:.2f}" {st}/><text x="{cx:.2f}" y="{cy+2:.2f}" font-size="5.6" text-anchor="middle" fill="{RED}" font-weight="700">AC</text>')
    elif k == 'rail':
        y2 = e.get('y2', cy + 40)
        s.append(f'<path d="M{cx:.2f} {cy:.2f}V{y2:.2f}" stroke="{RED}" stroke-width="2.6" stroke-linecap="round"/><path d="M{cx-R*0.8:.2f} {cy:.2f}H{cx+R*0.8:.2f}M{cx-R*0.8:.2f} {y2:.2f}H{cx+R*0.8:.2f}" stroke="{RED}" stroke-width="0.8"/>')
    elif k == 'tel':
        s.append(f'<g transform="translate({cx:.2f} {cy:.2f}) rotate({a})"><circle r="{R}" {st}/><path d="M{-R} 0A{R} {R} 0 0 0 {R} 0Z" fill="{RED}"/><circle r="{R*0.32:.2f}" fill="#fff"/></g>')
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
    if e.get('g') and not e.get('nog'): parts.append(e['g'])
    if e['k'] == 'sw':
        _sf = '' if D.get('CF') else '推定'   # 連数・3路：回答で確定したら「推定」を外す
        if e.get('cnt', 1) > 1: parts.append(f'{e["cnt"]}連{_sf}')
        if e.get('way') and not e.get('noway'): parts.append(('' if e.get('cnt', 1) == 1 else e['way'] + '=') + '3路' + _sf)
        if e['g'] == 'j' and not D.get('CF'): parts.append('連数不明')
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
for (t, x, y, why, c_) in NOTES:
    out.append(f'<text x="{x:.2f}" y="{y:.2f}" font-size="6.5" fill="{c_}" font-weight="700">{html.escape(t)}</text>')
# 黒の手書きの太線（和室｜洋室13.26の境）：元図の注釈から黒い所だけを切り出してそのまま貼る
_db = base64.b64encode(open(_dark_png, 'rb').read()).decode()
out.append(f'<image x="0" y="0" width="{W:.0f}" height="{H:.0f}" href="data:image/png;base64,{_db}"/>')
for (x_, y_, t_) in D.get('DARK_NOTES', []):
    out.append(f'<text x="{x_}" y="{y_}" font-size="{FS}" fill="#222" font-weight="700">{html.escape(t_)}</text>')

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
KN = OrderedDict([('sw', 'スイッチ（●の数＝連数。' + ('連数・3路は回答で確定）' if D.get('CF') else '連数・3路は推定）')), ('light', '照明（引掛シーリング。ブラケットは文字で示す）' if D.get('CEIL') else '照明（種類の記入なし）。破線の丸と「推定」＝元図の丸が不明瞭で、線の終わりを照明と推定'), ('dl', 'ダウンライト'), ('fan', '換気扇'),
                  ('out', 'コンセント（数字＝口数・E＝接地）'), ('ac', 'エアコン用コンセント'), ('emp', '空配管（器具なし・配管のみ）'), ('tv', 'TV・CATV端子'), ('tel', 'TEL端子'), ('acu', 'エアコン（本体）'), ('rail', 'ライティングレール'), ('ih', 'インターホン')])
cnt = Counter(e['k'] for e in E)
y = 36
y = line(D['TITLE'], y, fs=11.5, bold=True, x=LX) + 14
y = line('元図：' + D['SRC'] + '（りのべっち平面＋手書き）。壁・建具・窓・寸法・部屋名は元図の線をそのまま写した（方眼だけ消した）。電気は赤の手書きを記号に起こし、付く壁の内側に寄せた。高さは元図に無い（「H1200」の1か所だけ記入あり）。', y, fs=7, fill='#444', x=LX, indent=0) + 16
y = line(('凡例と数（計%d。「TV2」「TEL2」「TV TV」はすけまん回答で器具ごとに分けた）' if D.get('CF') else '凡例と数（元図の赤印と1対1・計%d）') % len(E), y, fs=9, bold=True, x=LX) + 4
for kk, nm in KN.items():
    if not cnt.get(kk): continue
    y += 15
    lg += sym(dict(k=kk, cx=LX + 10, cy=y - (9 if kk == 'rail' else 3), y2=y + 2, side='S', cnt=1, u=(kk == 'light' and not D.get('CEIL'))))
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
y = line('要確認（元図のまま・未回答・社内で決めること）' if D.get('CEIL') else '要確認（読み切れない所）', y, fs=9, bold=True, x=LX)
for t in [f'{e["n"]}：{e["q"]}' for e in E if e.get('q')] + D['EXTRA_Q']:
    y = line('・' + t, y + 10, fs=7, x=LX + 4)
y += 16
y = line('手書きの文字（転記）', y, fs=9, bold=True, x=LX)
for (t, x, yy, why, c_) in NOTES:
    y += 10
    lg.append(f'<text x="{LX + 4}" y="{y:.1f}" font-size="7.2" fill="{c_}" font-weight="700">{html.escape(t)}</text>')
    line(why, y, fs=7.2, x=LX + 26)
moved = [f"{e['n']} {e['moved']}mm" for e in E if e.get('moved')]
if moved:
    y += 16
    y = line('ずらした器具（赤印の位置から・引出線あり）：' + '、'.join(moved), y, fs=6.8, x=LX)
if unsnapped:
    y = line('壁に寄せられなかった器具：' + '、'.join(unsnapped), y + 12, fs=7, fill='#c00', x=LX)
print('legend bottom y', round(y))
import json
# アプリ用：元図トレース（kind: 'trace'）の図面データを JSON で出す
import io
def _crop_png(path):
    im = _Im.open(path); bb = im.getbbox()
    if not bb: return None
    c = im.crop(bb); buf = io.BytesIO(); c.save(buf, 'PNG', optimize=True)
    return {'href': 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode(), 'x': round(bb[0] / 3, 2), 'y': round(bb[1] / 3, 2), 'w': round((bb[2] - bb[0]) / 3, 2), 'h': round((bb[3] - bb[1]) / 3, 2)}
_imgs = []
for _pth, _ly in ((WIRES, 'wires'), (_dark_png, 'dark')):
    _c = _crop_png(_pth)
    if _c: _c['layer'] = _ly; _imgs.append(_c)
_dn = ''.join(f'<text x="{x_}" y="{y_}" font-size="{FS}" fill="#222" font-weight="700">{html.escape(t_)}</text>' for (x_, y_, t_) in D.get('DARK_NOTES', []))
_lab = {id(e): bx for (bx, txt, e) in labels}
# 見せる範囲：元図の線（方眼を除く）と電気・手書きの外接矩形＋余白（ページの余白や左下の面積の文字は外す）
_bx = [d['rect'] for d in p.get_drawings() if not ((d.get('fill') and round(d['fill'][0], 2) == 0.91 and d['rect'].width < 3) or (d.get('color') and round(d['color'][0], 2) == 0.91 and max(d['rect'].width, d['rect'].height) > 500))]
_xs = [r.x0 for r in _bx] + [r.x1 for r in _bx] + [i['x'] for i in _imgs] + [i['x'] + i['w'] for i in _imgs]
_ys = [r.y0 for r in _bx] + [r.y1 for r in _bx] + [i['y'] for i in _imgs] + [i['y'] + i['h'] for i in _imgs]
_view = {'x': round(min(_xs) - 12), 'y': round(min(_ys) - 12), 'w': round(max(_xs) - min(_xs) + 24), 'h': round(max(_ys) - min(_ys) + 24)}
print('view', _view)
def _r(v): return round(v / MM)
assert all(e.get('id') for e in E) and len({e['id'] for e in E}) == len(E), 'data_*.py の器具に重ならない id が要る'
_tel = []
for _i, e in enumerate(E):
    t = {k_: e[k_] for k_ in ('k', 'n', 'side', 'g', 'cnt', 'way', 'lab', 'q', 'u') if e.get(k_) not in (None, '')}
    if D.get('CF') and e['k'] == 'sw': t['cf'] = True   # 連数・3路は回答で確定
    if e.get('nog'): t.pop('g', None)
    # id は data_*.py に書いて固定する（位置を直して作り直しても、付いていた直しが外れないように）
    t.update(id=e['id'], x=_r(e['cx']), y=_r(e['cy']), tx=_r(e['tx']), ty=_r(e['ty']))
    if e.get('y2') is not None: t['y2'] = _r(e['y2'])
    bx = _lab.get(id(e))
    if bx: t.update(lx=_r(bx[0] - e['cx']), ly=_r(bx[1] + FS - 1.2 - e['cy']))
    _tel.append(t)
trace = {'kind': 'trace', 'project': D['TITLE'].split('（')[0].replace('　', ' '), 'source': D['SRC'] + '（りのべっち平面＋手書き）。壁・建具・窓・寸法・部屋名は元図の線をそのまま写した下敷き',
         'assumptions': ['電気は元図の赤の手書きを記号に起こした（位置は元図の赤印。文字と重なる所は少しずらし、元の位置を点で示す）', '結線は元図の手書きの曲線を細線で写した。英字は確かめ用', ('連数・3路はすけまん回答（2026-12-04）で確定' if D.get('CF') else '連数・3路は元図に書いていない。推定')] + (['読み切れない所は、すけまん回答（質疑 Q1〜Q4・Q6・Q8〜Q12、2026-12-04）で決めた'] if D.get('CEIL') else []) + D['EXTRA_Q'],
         'page': {'w': round(W), 'h': round(H)}, 'ptPerMm': MM, 'view': _view,
         'underlay': {'paths': UP, 'texts': UT + [{'t': t_, 'x': x_, 'y': y_, 'z': FS, 'c': '#222222', 'b': 1} for (x_, y_, t_) in D.get('DARK_NOTES', [])], 'images': _imgs},
         'elec': _tel, 'notes': [{'t': t_, 'x': x_, 'y': y_, 'why': w_, 'c': c_} for (t_, x_, y_, w_, c_) in NOTES], 'extraQ': D['EXTRA_Q']}
json.dump(trace, open(OUT.replace('.svg', '_trace.json'), 'w'), ensure_ascii=False)
print('trace json KB', os.path.getsize(OUT.replace('.svg', '_trace.json')) // 1024)
# アプリ用：器具の一覧（本当の位置・記号の位置・文字）を JSON で出す
import json
lab_of = {id(e): (bx, txt) for (bx, txt, e) in labels}
json.dump([{**{k: v for k, v in e.items() if k in ('k', 'n', 'side', 'g', 'cnt', 'way', 'lab', 'q', 'u', 'y2')},
            'true': [round(e['tx'], 2), round(e['ty'], 2)], 'at': [round(e['cx'], 2), round(e['cy'], 2)], 'moved_mm': e.get('moved', 0),
            'label': (lab_of.get(id(e)) or (None, None))[1], 'label_box': [round(v, 2) for v in (lab_of.get(id(e)) or ((),))[0]] or None}
           for e in E], open(OUT.replace('.svg', '_elec.json'), 'w'), ensure_ascii=False, indent=1)

doc = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W:.0f} {H:.0f}" width="{W:.0f}" height="{H:.0f}" font-family="'IPAGothic','IPAPGothic',sans-serif">
<rect width="100%" height="100%" fill="#fff"/>
<g id="base">{''.join(svg)}</g>
<g id="text">{''.join(texts)}</g>
<g id="elec">{''.join(out)}</g>
<g id="legend">{''.join(lg)}</g>
</svg>'''
open(OUT, 'w').write(doc)
print('moved', [(e['n'], e.get('moved')) for e in E if e.get('moved')]); print('walls', len(walls), 'elec', len(E), 'unsnapped', unsnapped, dict(cnt))
