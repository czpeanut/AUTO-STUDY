#!/usr/bin/env python3
"""把沂彥的 6 張立繪拆成分層模型：public/teacher/live/atlas.webp（貼圖）＋ model.json（圖層位置）。

6 張圖的頭和身體是同一份畫稿、只有手臂不同，所以被手臂擋住的地方可以從別張補回來。
座標一律是立繪原圖的像素（1440×1928）。需要 numpy、Pillow、opencv-python-headless。
用法：python3 tools/puppet/build.py [--sheet 檢查圖.png]
"""
import json, sys
from pathlib import Path
import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC, OUT = ROOT / 'public/teacher', ROOT / 'public/teacher/live'
H, W = 1928, 1440
load = lambda p: np.asarray(Image.open(SRC / f'{p}.webp').convert('RGBA')).astype(np.float32)
ART = {p: load(p) for p in ['smile', 'explain', 'cheer', 'surprised', 'think', 'shy']}
# surprised 那張整體大了約 0.8%，先縮回同一個尺寸
M = np.float32([[1 / 1.009, 0, 712 - 712 / 1.009], [0, 1 / 1.009, 100 - 100 / 1.009]])
pm = ART['surprised'].copy(); pm[..., :3] *= pm[..., 3:] / 255
pm = cv2.warpAffine(pm, M, (W, H), flags=cv2.INTER_CUBIC).clip(0, 255)
pm[..., :3] = (pm[..., :3] / np.maximum(pm[..., 3:], 1) * 255).clip(0, 255)
ART['surprised'] = pm
to_s = lambda pts: [((x - 712) / 1.009 + 712, (y - 100) / 1.009 + 100) for x, y in pts]


lum = lambda a: a[..., 0] * .3 + a[..., 1] * .59 + a[..., 2] * .11


def fill(rgb, known):
    """push-pull：用周圍已知的顏色平滑補滿未知的地方"""
    lv = [(rgb * known[..., None], known.copy())]
    while min(lv[-1][1].shape) > 2:
        c, k = lv[-1]
        s = (max(1, (k.shape[1] + 1) // 2), max(1, (k.shape[0] + 1) // 2))
        lv.append((cv2.resize(c, s, interpolation=cv2.INTER_AREA), cv2.resize(k, s, interpolation=cv2.INTER_AREA)))
    c, k = lv[-1]
    out = c / np.maximum(k, 1e-6)[..., None]
    for c, k in reversed(lv[:-1]):
        up = cv2.resize(out, (k.shape[1], k.shape[0]), interpolation=cv2.INTER_LINEAR)
        w = np.clip(k, 0, 1)[..., None]
        out = np.where(k[..., None] > 1e-6, c / np.maximum(k, 1e-6)[..., None], 0) * w + up * (1 - w)
    return out


def defringe(a):
    """去背殘留的白邊：貼著透明處的淺灰白像素，改成裡面那層的顏色"""
    rgb, al = a[..., :3], a[..., 3] / 255
    inside = cv2.erode((al > 0.95).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
    rim = (al > 0) & (inside == 0)
    l, sat = lum(rgb), rgb.max(-1) - rgb.min(-1)
    bad = rim & (l > 125) & (sat < 45)
    dark = cv2.erode(np.where(al > 0.5, l, 255).astype(np.float32), np.ones((9, 9)))
    bad &= dark < 70                                  # 旁邊有黑色輪廓線才算白邊（白襯衫不動）
    bad[:432, 590:870] = False                        # 頭部的亮邊是畫上去的，不動
    f = fill(rgb, ((al > 0.95) & ~bad & (l < 90)).astype(np.float32))
    return np.dstack([np.where(bad[..., None], f, rgb), a[..., 3]])


def poly(*polys, grow=0.0):
    """多邊形遮罩（0–1、有反鋸齒）；grow 往外擴幾個像素"""
    m = np.zeros((H, W), np.uint8)
    for p in polys:
        cv2.fillPoly(m, [np.round(np.float32(p) * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
    if grow:
        k = int(round(abs(grow))) * 2 + 1
        m = (cv2.dilate if grow > 0 else cv2.erode)(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    return m.astype(np.float32) / 255


def box(x0, y0, x1, y1):
    m = np.zeros((H, W), np.float32); m[y0:y1, x0:x1] = 1
    return m




RAW = ART
ART = {k: defringe(v) for k, v in ART.items()}
BASE = ART['explain']
LAYERS = {}
def add(name, rgb, alpha, scale=1.0):
    a = np.clip(alpha, 0, 1)
    ys, xs = np.where(a > 0.01)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    im = np.dstack([rgb[y0:y1, x0:x1], a[y0:y1, x0:x1] * 255]).clip(0, 255).astype(np.uint8)
    LAYERS[name] = (Image.fromarray(im), [int(x0), int(y0), int(x1 - x0), int(y1 - y0)])


rgb, al = BASE[..., :3], BASE[..., 3] / 255
L = lum(rgb)

# ── 頭髮 ──
HAIR = [(590, 252), (628, 247), (631, 238), (640, 256), (646, 284), (652, 289), (651, 262), (657, 268), (662, 263), (660, 250), (666, 245), (676, 243),
        (700, 242.5), (712, 243), (714, 235), (720, 226), (734, 224), (733, 232), (746, 233), (753, 228), (766, 226), (782, 224.5), (795, 229), (800, 236),
        (796, 242), (803, 242), (808, 236), (805, 262), (808, 283), (811, 283), (820, 251), (829, 237), (836, 242), (850, 246), (890, 245), (890, 40), (590, 40)]
big = lambda a: cv2.resize(a, None, fx=4, fy=4, interpolation=cv2.INTER_CUBIC)
def hair_mask():
    x0, y0, x1, y1 = 580, 30, 900, 300
    c = big(rgb[y0:y1, x0:x1]); a = big(al[y0:y1, x0:x1])
    dark = (lum(c) < 105) | ((c[..., 0] - c[..., 2] < 14) & (lum(c) < 235))
    m = (dark & (a > 0.5) & (big(poly(HAIR)[y0:y1, x0:x1]) > 0.5)).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    m = (lab == 1 + st[1:, 4].argmax()).astype(np.uint8)
    out = np.zeros((H, W), np.float32)
    out[y0:y1, x0:x1] = cv2.resize(m.astype(np.float32), (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA)
    return out
hair = hair_mask()
hard = (hair > 0.02).astype(np.uint8)
near = cv2.dilate(hard, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
# 邊緣半透明的像素混到皮膚色，改用裡面的髮色
hair_rgb = fill(rgb, ((hair > 0.95) & (al > 0.95)).astype(np.float32))
add('hairFront', np.where((hair > 0.95)[..., None], rgb, hair_rgb), np.minimum(hair, al) )
solid = cv2.morphologyEx((hair > 0.5).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((25, 25)))
back = cv2.erode(solid, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (23, 23))) * poly([(600, 40), (870, 40), (850, 262), (606, 262)])
add('hairBack', np.full((H, W, 3), (27, 29, 39), np.float32), cv2.GaussianBlur(back.astype(np.float32), (0, 0), 1.2))

# ── 臉（五官拿掉、瀏海底下補皮膚） ──
JAW = [(645, 200), (645, 262), (647, 282), (650, 300), (654, 316), (660, 332), (668, 344), (677, 355), (690, 367), (702, 377), (714, 383), (729, 385.5), (745, 382), (757, 376), (772, 363),
       (783, 351), (792, 339), (799, 324), (804, 306), (807, 290), (810, 270), (813, 240), (813, 190), (796, 140), (762, 112), (728, 104), (692, 113), (661, 144)]
EYES = {
    'L': dict(top=[(663, 255), (668, 250.3), (675, 247.2), (683, 245.8), (690, 246), (697, 248.6), (702, 253.6), (706, 260.4)],
              edge=[(666, 255), (671, 251.8), (679, 249.2), (686, 248.6), (692, 249.2), (698, 252.2), (702, 256.4), (705, 260.6)],
              low=[(666, 255), (670, 259), (676, 262), (683, 263.4), (690, 263.4), (697, 262.4), (702, 261.4), (705, 260.6)], iris=(688, 253.6)),
    'R': dict(top=[(749.5, 260.4), (753, 253.8), (758, 249.4), (765, 246.6), (772, 245.8), (779, 247.2), (786, 250.2), (793, 255)],
              edge=[(751, 260.4), (755, 255.2), (760, 251.4), (767, 249), (774, 249), (780, 250.8), (785, 253.2), (789, 255.8)],
              low=[(751, 260.4), (756, 261.8), (762, 263.2), (768, 264), (774, 263.6), (780, 262), (785, 259), (789, 255.8)], iris=(769, 253.6)),
}
eye_m = poly(*[e['top'] + e['low'][::-1] for e in EYES.values()], grow=5)
BROW = [(742, 241), (746, 233), (752, 228), (766, 225.5), (781, 224), (792, 226), (800, 232.5), (802, 238), (792, 234.5), (780, 233.8), (764, 236), (752, 240.5)]
brow_m = poly(BROW, grow=2)
crease = poly([(711, 226), (721, 226), (721, 256), (714, 256)])                 # 眉心那條細線跟頭髮是一起的
brow_l = poly([(680, 224), (714, 224), (714, 246), (680, 246)])
mouth_m = poly([(690, 326), (700, 329), (728, 330), (756, 329), (766, 326), (766, 335), (748, 354), (708, 354), (690, 336)])
dark = cv2.dilate(((L < 138) & (box(640, 225, 815, 264) > 0)).astype(np.uint8), np.ones((5, 5))) + poly([(698, 215), (722, 215), (722, 258), (710, 262)]) + poly([(774, 180), (815, 180), (815, 262), (790, 262), (774, 240)]) + poly([(640, 215), (712, 215), (706, 262), (650, 264)])
unknown = np.clip(near + dark + eye_m + brow_m + crease + brow_l + mouth_m, 0, 1) > 0.02
# 下巴邊緣以畫稿的輪廓線為界：從臉裡面長到線為止，再把線本身包進來
inner = ((L > 100) & (al > 0.9) & (poly(JAW) > 0.5)).astype(np.uint8); inner[:300] = 0
n, lab, st, _ = cv2.connectedComponentsWithStats(inner, connectivity=4)
inner = cv2.morphologyEx((lab == lab[320, 728]).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((15, 15)))
inner = cv2.GaussianBlur(cv2.dilate(inner, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))).astype(np.float32), (0, 0), 0.7)
face_a = poly(JAW)
face_a[304:] = np.minimum(face_a[304:], inner[304:])
skin = (rgb[..., 0] - rgb[..., 2] > 14) & (L > 120)
good = skin & ~unknown & (poly(JAW, grow=-5) > 0.5) & (box(0, 225, W, 400) > 0)
face_fill = fill(rgb, good.astype(np.float32))
# 補的地方跟原圖之間羽化
mix = cv2.GaussianBlur(unknown.astype(np.float32), (0, 0), 1.0); mix[unknown] = np.maximum(mix[unknown], 0.98)
mix[:225][~(skin[:225] & (al[:225] > 0.9)) | unknown[:225]] = 1
mix = np.maximum(mix, cv2.GaussianBlur(poly([(774, 180), (815, 180), (815, 268), (790, 268), (774, 240)]), (0, 0), 6))
face_rgb = rgb * (1 - mix[..., None]) + face_fill * mix[..., None]
add('face', face_rgb, face_a)
lip = poly([(714, 343), (743, 343), (741, 351), (728, 354.5), (716, 351)])
add('lipLow', rgb, cv2.GaussianBlur(lip, (0, 0), 1.6))
add('browR', rgb, cv2.GaussianBlur(poly(BROW, grow=-0.4), (0, 0), 0.6) * np.clip((165 - L) / 40, 0, 1))
fl = lambda a: cv2.warpAffine(a, np.float32([[-1, 0, 1456], [0, 1, 0.6]]), (W, H), flags=cv2.INTER_LINEAR)
add('browL', fl(rgb), fl(cv2.GaussianBlur(poly(BROW, grow=-0.4), (0, 0), 0.6) * np.clip((165 - L) / 40, 0, 1)))

# ── 耳朵、脖子 ──
for n, p in dict(earL=[(648, 240), (690, 240), (690, 262), (664, 300), (646, 301), (635, 286), (628, 264), (634, 248)], earR=[(812, 240), (766, 240), (766, 262), (790, 300), (811, 300), (825, 284), (833, 264), (828, 248)]).items():
    m = poly(p); k = (m > 0.5) & ~(near > 0) & (al > 0.95) & (face_a < 0.02)
    f = np.full((H, W, 3), np.median(rgb[285:300, 656:664], (0, 1)) if n == 'earL' else np.median(rgb[285:300, 794:799], (0, 1)), np.float32) * 0.94; keep = (k & (m > 0.5))[..., None]
    add(n, np.where(keep, rgb, f), m * np.where((near > 0) | (face_a > 0.02), 1, al))
NECK = [(674, 340), (675, 376), (700, 411), (713, 425), (725, 425), (738, 410), (770, 387), (791, 366), (791, 338)]
m = poly(NECK); k = (m > 0.9) & (poly(JAW, grow=4) < 0.01) & (al > 0.95)
nf = fill(rgb, (k & skin & (L < 158)).astype(np.float32))   # 下巴底下是陰影
add('neck', np.where(k[..., None], rgb, nf), np.clip(poly(NECK, grow=4) * (box(674, 300, 792, 440)) + poly([(676, 312), (789, 312), (791, 345), (674, 345)]), 0, 1))

# ── 身體：左側下半從 think 補（explain 的左手垂著擋住） ──
body_rgb, body_a = rgb.copy(), al.copy()
sw = box(0, 738, 566, 1100) > 0
body_rgb[sw], body_a[sw] = ART['think'][..., :3][sw], ART['think'][..., 3][sw] / 255
SEAM_L = [(533, 440), (534, 480), (538, 530), (546, 590), (552, 645), (562, 700), (566, 738)]
SEAM_R = [(948, 440), (930, 478), (918, 515), (909, 570), (906, 630), (909, 690), (912, 704)]
torso = poly([(560, 330)] + [(900, 330)] + SEAM_R + [(920, 760), (940, 842), (1000, 860), (1000, 1140), (500, 1140), (519, 1062), (528, 1010), (537, 960), (544, 890), (553, 838), (560, 800), (563, 738)] + SEAM_L[::-1][1:])
HEM = [(516, 1056), (524, 1070), (534, 1081), (548, 1089), (570, 1095.5), (584, 1088), (596, 1066), (605, 1035), (610, 1000), (611, 972), (646, 997), (677, 947), (708, 998), (737, 988),
       (743, 1025), (755, 1060), (772, 1088), (793, 1106), (815, 1112.5), (850, 1108), (902, 1094), (944, 1071), (1000, 1050)]
upper = poly([(400, 300), (1000, 300)] + HEM[::-1] + [(400, 1050)])
head_cut = 1 - poly(NECK, grow=-1)
head_cut[:342] = 0
head_cut[:372, 670:677] = 0; head_cut[:362, 788:794] = 0
jacket_a = body_a * torso * upper * head_cut * (1 - face_a)
# 袖籠往手臂底下多墊一點布，手臂轉動時不會露出縫
pad = np.clip(poly(SEAM_L[1:] + [(552, 738), (524, 600), (524, 490)]) + poly(SEAM_R[1:] + [(922, 690), (925, 600), (945, 500)]), 0, 1)
cloth = fill(body_rgb, ((jacket_a > 0.95) & (lum(body_rgb) < 90)).astype(np.float32))
BL = body_rgb[..., 2] - body_rgb[..., 0]
tie = ((BL > 32) & (box(668, 422, 752, 648) > 0) & (lum(body_rgb) < 110)).astype(np.uint8)
tie = cv2.morphologyEx(tie, cv2.MORPH_CLOSE, np.ones((9, 9))); n, lab, st, _ = cv2.connectedComponentsWithStats(tie); tie = (lab == 1 + st[1:, 4].argmax()).astype(np.uint8)
tie_d = cv2.dilate(tie, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))).astype(np.float32)
add('tie', body_rgb, cv2.GaussianBlur(tie_d, (0, 0), 0.7))
under = fill(body_rgb, ((cv2.dilate(tie, np.ones((9, 9))) == 0) & (body_a > 0.95)).astype(np.float32))
t = cv2.dilate(tie, np.ones((3, 3)))[..., None] > 0
jrgb = np.where(t, under, body_rgb)
ja = np.maximum(jacket_a, pad)
add('jacket', np.where((jacket_a > pad)[..., None], jrgb, cloth), ja)
pk = (al > 0.95) & (upper < 0.02) & (box(548, 940, 905, 1300) > 0)
pf = fill(rgb, (pk & (L < 90)).astype(np.float32))
add('pants', np.where(pk[..., None], rgb, pf), np.maximum(al * (1 - upper) * box(547, 940, 910, 1300), poly([(552, 1000), (898, 1000), (898, 1120), (552, 1120)]) * upper))

# ── 手臂：袖子用多邊形，手用膚色自動找 ──
def arm(name, pose, polys, hand=None, white=None):
    a = ART[pose]; c, aa = a[..., :3].copy(), a[..., 3] / 255
    m = poly(*polys)
    if hand:
        s = ((c[..., 0] - c[..., 2] > 26) & (lum(c) > 95) & (aa > 0.5) & (box(*hand) > 0)).astype(np.uint8)
        s = cv2.morphologyEx(s, cv2.MORPH_CLOSE, np.ones((3, 3))); n, lab, st, _ = cv2.connectedComponentsWithStats(s)
        s = (lab == 1 + st[1:, 4].argmax()).astype(np.uint8)
        g = cv2.dilate(s, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))).astype(np.float32)
        m = np.maximum(m, cv2.GaussianBlur(g, (0, 0), 0.6))
    if white:                                                # 去背時袖口的白色被挖掉，補回來
        near_w = poly(white, grow=16) > 0.5; c[near_w] = RAW[pose][..., :3][near_w]   # 白袖口不去白邊
        w = poly(white) > 0.5
        c[w] = c[w] * aa[w][:, None] + np.float32([236, 238, 244]) * (1 - aa[w][:, None]); aa = np.where(w, 1, aa)
    add(name, c, m * aa)
R_IN = [(946, 446), (929, 478), (917, 515), (908, 570), (905, 630)]
L_IN = [(535, 446), (536, 480), (540, 530), (548, 590)]
arm('armL_down', 'explain', [[(430, 440)] + L_IN + [(554, 645), (564, 700), (569, 750), (564, 830), (552, 900), (547, 960), (539, 1010), (533, 1035), (533, 1080), (536, 1112), (546, 1136), (548, 1180), (430, 1180)]],
    white=[(470, 1012), (531, 1010), (530, 1026), (472, 1032)])
arm('armL_thumb', 'cheer', [[(400, 440)] + L_IN + [(546, 636), (537, 650), (541, 672), (556, 700), (572, 700), (590, 690), (590, 712), (580, 730), (563, 755), (555, 782), (535, 804), (480, 824), (400, 824)]],
    hand=(532, 505, 645, 716), white=[(531, 648), (541, 650), (546, 676), (557, 700), (556, 728), (548, 728), (526, 690)])
arm('armL_out', 'surprised', [to_s([(330, 440), (531, 449), (536, 480), (541, 530), (549, 600), (555, 660), (565, 705), (568, 750), (565, 805), (559, 838), (520, 872), (480, 896), (460, 906), (440, 902), (330, 905)])])
arm('armL_chin', 'think', [[(380, 440)] + L_IN[:3] + [(548, 560), (566, 556), (590, 600), (606, 612), (620, 598), (620, 612), (613, 645), (592, 662), (577, 700), (562, 736), (541, 773), (500, 796), (470, 808), (380, 808)]],
    hand=(560, 435, 737, 622), white=[(557, 575), (570, 570), (592, 612), (600, 625), (585, 648), (562, 612)])
arm('armR_down', 'cheer', [R_IN + [(907, 690), (906, 712), (918, 772), (930, 800), (932, 900), (931, 1000), (936, 1012), (938, 1034), (921, 1052), (911, 1080), (911, 1110), (903, 1140), (910, 1180), (1080, 1180), (1080, 440)]],
    white=[(940, 998), (1000, 998), (1000, 1008), (940, 1010)])
arm('armR_palm', 'explain', [R_IN + [(909, 690), (913, 704), (920, 760), (940, 840), (1240, 840), (1240, 400), (960, 400)]])
arm('armR_belly', 'smile', [R_IN + [(906, 690), (910, 706), (918, 740), (925, 770), (900, 798), (880, 814), (830, 844), (806, 866), (796, 880), (800, 930), (815, 942), (838, 950), (866, 966), (872, 965), (944, 906), (1080, 850), (1080, 440)]],
    hand=(672, 870, 822, 1000))
arm('armR_front', 'surprised', [to_s([(951, 452), (930, 484), (917, 525), (909, 585), (905, 640), (907, 690), (915, 710), (922, 745), (934, 760), (905, 770), (880, 781), (862, 784), (858, 800), (856, 860), (870, 886), (888, 898), (896, 898), (970, 868), (1080, 845), (1080, 440)])],
    hand=(700, 715, 868, 895))
arm('armR_tie', 'shy', [R_IN[:3] + [(903, 575), (900, 653), (870, 628), (836, 598), (822, 583), (810, 583), (775, 600), (760, 640), (776, 668), (774, 680), (776, 703), (800, 711), (835, 749), (868, 779), (905, 799), (940, 819), (985, 832), (1080, 830), (1080, 440)]],
    hand=(655, 462, 830, 660))

# ── 貼圖集 ──
order = sorted(LAYERS, key=lambda n: -LAYERS[n][0].height)
AW, x, y, row, pos = 2048, 2, 2, 0, {}
for n in order:
    w, h = LAYERS[n][0].size
    if x + w + 2 > AW: x, y, row = 2, y + row + 3, 0
    pos[n] = (x, y); x += w + 3; row = max(row, h)
AH = 2048
assert y + row + 2 <= AH, f'貼圖集不夠大 {y + row}'
atlas = np.zeros((AH, AW, 4), np.uint8)
for n in order:
    im = np.asarray(LAYERS[n][0]); px, py = pos[n]; atlas[py:py + im.shape[0], px:px + im.shape[1]] = im
OUT.mkdir(parents=True, exist_ok=True)
Image.fromarray(atlas).save(OUT / 'atlas.webp', quality=92, method=6, alpha_quality=100)
json.dump({'note': '由 tools/puppet/build.py 產生，不要手改', 'atlas': [AW, AH],
           'layers': {n: {'rect': LAYERS[n][1], 'at': list(pos[n])} for n in LAYERS},
           'eyes': EYES}, open(OUT / 'model.json', 'w'), separators=(',', ':'))
print(len(LAYERS), '層', (OUT / 'atlas.webp').stat().st_size // 1024, 'KB', '用到高度', y + row)

if '--sheet' in sys.argv:
    s = Image.new('RGB', (AW, y + row + 4), '#3aa860'); a = Image.fromarray(atlas[:y + row + 4]); s.paste(a, (0, 0), a); s.save(sys.argv[sys.argv.index('--sheet') + 1])
