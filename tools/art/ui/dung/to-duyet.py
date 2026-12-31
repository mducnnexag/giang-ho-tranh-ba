"""Tờ duyệt to-<kiểu>.png: cả bộ ở đúng cỡ hiện trên cỏ, dải tối, giấy; thêm hàng ảnh xám; bên phải phóng 2 lần. python to-duyet.py [d e f]"""
import os
import sys
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from luat import *

OUT = os.environ.get("ICON_RA") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "ra")

def put(bg, im, x, y, n):
    """Dán icon thu về cỡ n lên nền."""
    a = im[..., 3:] / 255; s = cv2.resize(np.dstack([im[..., :3] * a, a]).astype(np.float32), (n, n), interpolation=cv2.INTER_AREA); bg[y:y + n, x:x + n] = bg[y:y + n, x:x + n] * (1 - s[..., 3:]) + s[..., :3]

T = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"; f1, f2 = ImageFont.truetype(T, 17), ImageFont.truetype(T, 12)
DIA = 192 / 143     # đĩa chiếm 143 trên 192 điểm, nên ảnh phải to hơn đĩa chừng này
def co(t):
    n = CO_HIEN[nhom(t)]; return round((56 if t == "hd-danh" else n) * DIA) if nhom(t) in ("hd", "tt") else n
HANG = [["res"], ["menu"], ["sk"], ["hd"], ["tt"], ["he", "vh", "phe"], ["ct"]]; TENH = dict(res="Tài nguyên 20", menu="Menu 32", sk="Sự kiện 28", hd="Hành động, đĩa 44, Đánh 56", tt="Trạng thái, chấm 16", he="Binh chủng 28, võ học 32, phe 28", ct="Công trình 56")
RONG = 800
def bang_mau(ims, bg, xam=False, k=1.):
    """Một bảng cả bộ, mỗi nhóm một hàng."""
    h = [int(max([co(t) for t in ims if nhom(t) in g] or [0]) * k) + 12 for g in HANG]; b = np.zeros((sum(h) + 10, int(RONG * k), 3), np.float32) + bg; y = 8
    for g, hh in zip(HANG, h):
        x = 8
        for t in [t for t in ims if nhom(t) in g]: n = int(round(co(t) * k)); put(b, ims[t], x, y + (hh - 12 - n) // 2, n); x += n + int(10 * k)
        y += hh
    if xam: b = np.repeat((b @ np.array([.114, .587, .299], np.float32))[..., None], 3, 2)
    return b
def to(k):
    ims = {t: cv2.imread(f"{OUT}/{k}/{t}.png", cv2.IMREAD_UNCHANGED) for t in TEN if os.path.exists(f"{OUT}/{k}/{t}.png")}; coo = np.array([0x63, 0xc1, 0x9d], np.float32); toi = coo * .45 + np.array([0x2c, 0x22, 0x18], np.float32) * .55; giay = np.array([0xe1, 0xf1, 0xf7], np.float32)
    nho = [bang_mau(ims, coo), bang_mau(ims, toi), bang_mau(ims, giay), bang_mau(ims, coo, True)]; to_ = bang_mau(ims, coo, k=2.); H = max(2 * nho[0].shape[0] + 26, to_.shape[0])
    W = 2 * RONG + 12 + 12 + to_.shape[1]; o = np.full((H + 62, W + 24, 3), 251, np.float32)
    for i, b in enumerate(nho): y, x = 62 + (i // 2) * (b.shape[0] + 26), 12 + (i % 2) * (RONG + 12); o[y:y + b.shape[0], x:x + RONG] = b
    o[62:62 + to_.shape[0], 24 + 2 * RONG + 12:24 + 2 * RONG + 12 + to_.shape[1]] = to_
    im = Image.fromarray(o[..., ::-1].astype(np.uint8)); d = ImageDraw.Draw(im); ten = dict(d="D Thanh Phong", e="E Bạch Ngọc", f="F Vân Lụa")[k]
    d.text((12, 10), f"Kiểu {ten}: cả bộ ở đúng cỡ hiện. Hàng trên xuống: " + ", ".join(TENH.values()), font=f1, fill="#222")
    for i, t in enumerate(("Trên cỏ", "Trên dải tối", "Trên giấy", "Ảnh xám: xem độ đậm có đều")): d.text((12 + (i % 2) * (RONG + 12), 42 + (i // 2) * (nho[0].shape[0] + 26)), t, font=f2, fill="#222")
    d.text((24 + 2 * RONG + 12, 42), "Phóng 2 lần", font=f2, fill="#222"); im.save(f"{OUT}/to-{k}.png")
for k in [a for a in sys.argv[1:] if a in MAU] or MAU: to(k)
