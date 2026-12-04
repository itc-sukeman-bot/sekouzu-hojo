"""元図の赤の手書き（スタンプ注釈・画像）から、結線の曲線だけを細線にして取り出す。
使い方: python3 wires1f.py full3.png base3.png out_wires.png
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
MARKS = [  # (x, y, rad)  元図の赤印と手書き文字の位置（pt）と大きさ
    (588, 263, 10), (624, 293, 6), (683, 284, 9), (683, 354, 9), (702, 322, 5),
    (628, 357, 11), (749, 355, 7), (749, 388, 7),
    (633, 488, 8), (633, 498, 8), (666, 498, 9), (685, 525, 10), (603, 514, 7),
    (626, 528, 8), (683, 567, 11), (640, 623, 11), (628, 636, 7),
    (629, 718, 10), (676, 765, 10), (722, 802, 9),
    (744, 410, 15), (837, 507, 6), (930, 441, 10), (911, 604, 9),
    (932, 207, 9), (855, 315, 7), (897, 385, 15),
    (748, 663, 7), (743, 673, 8), (782, 640, 17), (944, 640, 17), (791, 783, 17), (942, 780, 17), (853, 705, 6),
    (945, 815, 11), (975, 813, 11),
]
H, W = red.shape
yy, xx = np.mgrid[0:H, 0:W]
keep = red.copy()
for (x, y, rad) in MARKS:
    x0, x1 = int((x - rad - 1) * S), int((x + rad + 1) * S)
    y0, y1 = int((y - rad - 1) * S), int((y + rad + 1) * S)
    sub = (xx[y0:y1, x0:x1] - x * S) ** 2 + (yy[y0:y1, x0:x1] - y * S) ** 2 <= (rad * S) ** 2
    keep[y0:y1, x0:x1] &= ~sub
# 「インターホン」の手書きの文字と引出線（結線ではない）は外す
keep[int(580 * S):int(600 * S), int(530 * S):int(626 * S)] = False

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
