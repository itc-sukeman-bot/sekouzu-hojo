"""元図の赤の手書き（スタンプ注釈・画像）から、結線の曲線だけを細線にして取り出す。
使い方: python3 wires.py full3.png base3.png out_wires.png data_xf.py
  full3.png / base3.png：元図を3倍で描いたもの（注釈あり／なし）。差が手書き。
出力は同じ大きさの RGBA（細線だけ不透明）。
"""
import sys
import numpy as np
from PIL import Image
from skimage.morphology import skeletonize, remove_small_objects
from skimage.measure import label

S = 3
full = np.array(Image.open(sys.argv[1]).convert('RGB')).astype(int)
base = np.array(Image.open(sys.argv[2]).convert('RGB')).astype(int)
diff = np.abs(full - base).sum(axis=2) > 60
r, g, b = full[..., 0], full[..., 1], full[..., 2]
red = diff & (r > 150) & (g < 140) & (b < 160) & (r - g > 60)

# 手書きの記号・文字の所は外す（赤印の位置を中心に半径 rad pt）。線だけを残す
import runpy
_D = runpy.run_path(sys.argv[4])
MARKS = _D['MARKS']
H, W = red.shape
yy, xx = np.mgrid[0:H, 0:W]
keep = red.copy()
for (x, y, rad) in MARKS:
    x0, x1 = int((x - rad - 1) * S), int((x + rad + 1) * S)
    y0, y1 = int((y - rad - 1) * S), int((y + rad + 1) * S)
    sub = (xx[y0:y1, x0:x1] - x * S) ** 2 + (yy[y0:y1, x0:x1] - y * S) ** 2 <= (rad * S) ** 2
    keep[y0:y1, x0:x1] &= ~sub
# 「インターホン」の手書きの文字と引出線（結線ではない）は外す
for (a_, b_, c_, d_) in _D.get('NOT_WIRE', []):
    keep[int(b_ * S):int(d_ * S), int(a_ * S):int(c_ * S)] = False

# 元図の黒い線（壁・斜め壁の二重線）の上は結線を描かない（重なって見分けにくいので、壁の所で切る）
base_dark = (base[..., 0] < 110) & (base[..., 1] < 110) & (base[..., 2] < 110)
keep &= ~base_dark
sk = skeletonize(keep)
lab = label(sk, connectivity=2)
sizes = np.bincount(lab.ravel())
long_ = np.isin(lab, np.nonzero(sizes > 25 * S)[0][1:] if len(sizes) > 1 else [])
long_ &= lab > 0
print('wire px', int(long_.sum()), 'components', int((sizes > 25 * S).sum() - 1))

# 細線（芯線を1画素だけ太らせる）
from scipy.ndimage import binary_dilation
thin = binary_dilation(long_, iterations=1)
out = np.zeros((H, W, 4), dtype=np.uint8)
out[..., 0], out[..., 1], out[..., 2] = 0xd6, 0x33, 0x6c
out[..., 3] = thin * 255
Image.fromarray(out, 'RGBA').save(sys.argv[3])
