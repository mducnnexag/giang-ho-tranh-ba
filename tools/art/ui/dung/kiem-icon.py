"""Máy đo icon theo QUY-TAC-ICON.md.  python kiem-icon.py [d e f] [tên...]
In từng icon: diện tích đặc, hộp bao, lệch trọng tâm, tỉ lệ màu, phần ngoài bảng màu. Sai luật nào ghi luật đó, thoát mã 1.
Cách gán màu: lọc trung vị, bỏ qua viền trộn giữa hai màu dày dưới 3 điểm, rồi đo khoảng cách Lab tới dải tối-giữa-sáng của từng màu, độ sáng chỉ tính nhẹ."""
import os
import sys
import cv2
import numpy as np
from luat import *

OUT = os.environ.get("ICON_RA") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "ra")
nhom2 = lambda t: "hinh" if t.endswith("-hinh") else nhom(t)
ell = lambda n: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n))

def do_hinh(im):
    """Bản -hinh nằm lọt trong đĩa của nút, nên không xét diện tích đặc và trọng tâm; chỉ xét một màu sáng, cỡ và vùng an toàn."""
    dac = im[..., 3] > 127; ys, xs = np.where(dac); w, h = np.ptp(xs) + 1, np.ptp(ys) + 1; loi = []
    L = lab(cv2.medianBlur(im[..., :3], 3)[dac][:, ::-1].astype(np.float32) / 255); ngoai = float((np.hypot(L[:, 1], L[:, 2]) > 16).mean() * 100)
    if not VUONG[0] <= max(w, h) <= DAI[1]: loi.append(f"cạnh dài {max(w, h)}")
    if ngoai > NGOAI: loi.append(f"ngoài bảng màu {ngoai:.1f}%")
    if xs.min() < AN_TOAN or ys.min() < AN_TOAN or xs.max() > 191 - AN_TOAN or ys.max() > 191 - AN_TOAN: loi.append("ra ngoài vùng an toàn")
    return dict(s=dac.mean() * 100, w=int(w), h=int(h), tx=xs.mean() - 95.5, ty=ys.mean() - 95.5, ti={"S": 100 - ngoai}, ngoai=ngoai, manh=0.), loi

def do(ten, k, thu=None):
    im = cv2.imread(thu or f"{OUT}/{k}/{ten}.png", cv2.IMREAD_UNCHANGED); loi = []
    if im is None: return None, ["thiếu tệp"]
    if im.shape != (192, 192, 4): return None, [f"cỡ {im.shape}"]
    if ten.endswith("-hinh"): return do_hinh(im)
    a = im[..., 3] / 255; dac = a > .5; ys, xs = np.where(dac)
    if not len(xs): return None, ["ảnh trống"]
    s = dac.mean() * 100; w, h = np.ptp(xs) + 1, np.ptp(ys) + 1; tx, ty = xs.mean() - 95.5, ys.mean() - 95.5
    if not DAC[0] <= s <= DAC[1]: loi.append(f"diện tích {s:.1f}%")
    dai, ngan = max(w, h), min(w, h); lo, hi = DAI if dai / ngan >= TY else VUONG
    if not lo <= dai <= hi: loi.append(f"cạnh dài {dai}, phải {lo}-{hi}")
    if xs.min() < AN_TOAN or ys.min() < AN_TOAN or xs.max() > 191 - AN_TOAN or ys.max() > 191 - AN_TOAN: loi.append("ra ngoài vùng an toàn")
    if max(abs(tx), abs(ty)) > TAM: loi.append(f"lệch tâm {tx:+.1f},{ty:+.1f}")
    ngoai_hinh = a[cv2.dilate((a > .5).astype(np.uint8), ell(5)) == 0]
    if ngoai_hinh.size and ngoai_hinh.max() > BONG + .01: loi.append(f"bóng đậm {ngoai_hinh.max():.2f}")
    # Nét và khe nhỏ nhất: mở rồi đóng bằng đĩa 9 điểm, phần mất đi là chỗ mảnh hơn 10 điểm
    q = ell(9); u = np.pad(dac.astype(np.uint8), 12)
    manh = (int((u & (1 - cv2.morphologyEx(u, cv2.MORPH_OPEN, q))).sum()) + int((cv2.morphologyEx(u, cv2.MORPH_CLOSE, q) & (1 - u)).sum())) / dac.sum() * 100
    if manh > 4: loi.append(f"nét hoặc khe mảnh {manh:.1f}%")
    b = bang(ten, k); keys = list(b); D = []
    L = lab(cv2.medianBlur(im[..., :3], 3)[dac][:, ::-1].astype(np.float32) / 255) * [.35, 1, 1]
    for c in keys:
        t = sac_do(b[c]); u7 = np.linspace(0, 1, 7)[:, None]; dai_mau = np.concatenate([t[0] + (t[1] - t[0]) * u7, t[1] + (t[2] - t[1]) * u7])
        D.append(np.linalg.norm(L[:, None] - lab(dai_mau) * [.35, 1, 1], axis=2).min(1))
    D = np.array(D); ai = D.argmin(0); xa = np.zeros(dac.shape, np.uint8); xa[dac] = D.min(0) > 9; xa = cv2.morphologyEx(xa, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))[dac] > 0; ngoai = xa.mean() * 100
    ti = {c: float(((ai == i) & ~xa).mean() * 100) for i, c in enumerate(keys)}
    if ngoai > NGOAI: loi.append(f"ngoài bảng màu {ngoai:.1f}%")
    g = nhom(ten)
    if g in ("menu", "sk", "ct", "phe"):
        for c, (m, d) in (TI_LE_NHA if nha(ten) else TI_LE).items():
            if abs(ti[c] - m) > d or ti[c] < 3: loi.append(f"màu {c} {ti[c]:.0f}%, phải {max(m - d, 3)}-{m + d}")
    elif g in ("hd", "tt", "he"):   # hình so với đĩa
        v = np.zeros(dac.shape, np.uint8); v[dac] = (ai != keys.index("R" if "R" in keys else "C")) & ~xa; v = cv2.morphologyEx(v, cv2.MORPH_OPEN, ell(5)); vy, vx = np.where(v)
        p = max(np.ptp(vx), np.ptp(vy)) / dai * 100 if len(vx) else 0
        if not HINH_DIA[0] <= p <= HINH_DIA[1]: loi.append(f"hình chiếm {p:.0f}% đĩa")
    return dict(s=s, w=int(w), h=int(h), tx=tx, ty=ty, ti=ti, ngoai=ngoai, manh=manh), loi

def main(args):
    ks = [a for a in args if a in MAU] or list(MAU); tens = [a for a in args if a not in MAU] or [t for t in TEN + HINH if os.path.exists(f"{OUT}/{ks[0]}/{t}.png")]; sai = 0; gop = {}
    for k in ks:
        kq = {t: do(t, k) for t in tens}
        for g in dict.fromkeys(map(nhom2, tens)):   # lệch nhau trong nhóm, không tính bản -hinh
            ds = [kq[t][0]["s"] for t in tens if nhom2(t) == g and g != "hinh" and kq[t][0]]
            if ds and max(ds) - min(ds) > LECH_NHOM:
                for t in tens:
                    if nhom2(t) == g and kq[t][0] and kq[t][0]["s"] in (max(ds), min(ds)): kq[t][1].append(f"nhóm {g} lệch nhau {max(ds) - min(ds):.1f} điểm")
        for t, (r, loi) in kq.items():
            sai += bool(loi)
            if r: print(f"{k} {t:16} đặc {r['s']:4.1f}%  hộp {r['w']:3}x{r['h']:<3}  tâm {r['tx']:+4.1f},{r['ty']:+4.1f}  " + " ".join(f"{c}{v:3.0f}" for c, v in r["ti"].items()) + f"  ngoài {r['ngoai']:.1f}  mảnh {r['manh']:.1f}  " + ("SAI: " + "; ".join(loi) if loi else "đạt"))
            else: print(f"{k} {t:16} SAI: {loi[0]}")
        for g in dict.fromkeys(map(nhom2, tens)):
            rs = [kq[t] for t in tens if nhom2(t) == g and kq[t][0]]
            if rs: gop[k, g] = (len(rs), sum(not l for _, l in rs), min(r["s"] for r, _ in rs), max(r["s"] for r, _ in rs), max(max(abs(r["tx"]), abs(r["ty"])) for r, _ in rs), {c: np.mean([r["ti"][c] for r, _ in rs if c in r["ti"]]) for c in "TSCNR" if any(c in r["ti"] for r, _ in rs)}, max(r["ngoai"] for r, _ in rs))
    print("\nGộp theo nhóm\nkiểu nhóm   đạt    đặc %        lệch tâm  màu trung bình        ngoài bảng tối đa")
    for (k, g), v in gop.items(): print(f"{k:4} {g:5} {v[1]:3}/{v[0]:<3} {v[2]:4.1f}-{v[3]:4.1f}   {v[4]:4.1f} px   " + f"{' '.join(f'{c}{x:.0f}' for c, x in v[5].items()):20} {v[6]:.1f}%")
    n = len(ks) * len(tens); print(f"\n{n - sai}/{n} đạt"); return 1 if sai else 0

if __name__ == "__main__": sys.exit(main(sys.argv[1:]))
