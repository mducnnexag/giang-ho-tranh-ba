"""B2. OpenCV đo hai ảnh concept: tách nền, lấy bóng, quét hàng ngang, rút bảng màu.

Ra ho-so/<ten>.json. Mọi số đo tính theo chiều cao nhân vật: 0 = mặt đất, 1 = đỉnh đầu.
Ảnh bẩn nền, chạm mép, lệch chiều cao hay thiếu màu thì báo lỗi, không đoán.
"""
import json
from pathlib import Path

import cv2
import numpy as np

from nhan_vat import KINDS, roles
from palette import MIN_TALL, OPTIONAL, ROLES

HERE = Path(__file__).parent


class ArtError(Exception):
    pass


def lab(bgr):
    """LAB thật (L 0-100), để khoảng cách màu đúng với mắt nhìn."""
    return cv2.cvtColor(np.asarray(bgr, np.float32) / 255, cv2.COLOR_BGR2LAB)


def silhouette(bgr, name="ảnh"):
    """Tách nhân vật khỏi nền trơn. Nền có vết bẩn thì từ chối."""
    px = lab(cv2.GaussianBlur(bgr, (5, 5), 0))
    b = 24
    rim = np.vstack([px[:b].reshape(-1, 3), px[-b:].reshape(-1, 3), px[:, :b].reshape(-1, 3), px[:, -b:].reshape(-1, 3)])
    bg = np.median(rim, 0)
    dirty = float((np.linalg.norm(rim - bg, axis=1) > 6).mean())
    if dirty > 0.01:
        raise ArtError(f"{name}: nền bẩn hoặc nhân vật chạm mép ({dirty:.1%} viền ảnh khác màu nền)")
    m = (np.linalg.norm(px - bg, axis=2) > 8).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    contours, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    if not contours:
        raise ArtError(f"{name}: không thấy nhân vật")
    contours = sorted(contours, key=cv2.contourArea, reverse=True)
    stray = sum(cv2.contourArea(c) > 40 for c in contours[1:])
    if stray:
        raise ArtError(f"{name}: nền bẩn, có {stray} mảng lạ ngoài nhân vật")
    out = np.zeros_like(m)
    cv2.drawContours(out, contours[:1], -1, 1, -1)
    # Chỗ hở kín trong viền mực được tô đầy, nhờ vậy xà cạp trắng gần màu giấy vẫn tính là người
    ys = np.where(out.any(1))[0]
    if ys[-1] - ys[0] < MIN_TALL:
        raise ArtError(f"{name}: nhân vật cao {ys[-1] - ys[0]} điểm ảnh, cần ít nhất {MIN_TALL}")
    return out


def palette_of(bgr, mask, want):
    """K-means gom màu chính rồi gọi tên theo màu mẫu gần nhất. Mỗi tên lấy cụm đông nhất."""
    inner = cv2.erode(mask, np.ones((5, 5), np.uint8)) > 0
    px = bgr[inner][::5]
    pts = lab(px[None])[0]
    cv2.setRNGSeed(3)
    k = len(want) + 6
    _, lb, mid = cv2.kmeans(pts, k, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 60, 0.2), 4, cv2.KMEANS_PP_CENTERS)
    names = list(want)
    ref = lab(np.array([[want[n][::-1] for n in names]]))[0]
    best = {}
    for i in range(k):
        d = np.linalg.norm(ref - mid[i], axis=1)
        n, count = names[int(d.argmin())], int((lb == i).sum())
        if d.min() < 16 and count > best.get(n, (0,))[0]:
            best[n] = (count, np.median(px[lb[:, 0] == i], 0)[::-1])
    lost = [n for n in names if n not in best and n not in OPTIONAL]
    if lost:
        raise ArtError(f"Thiếu màu trong ảnh: {', '.join(lost)}")
    return {n: [int(v) for v in best[n][1]] for n in names if n in best}


def role_map(bgr, mask, colors):
    names = list(colors)
    px = lab(bgr)
    d = np.stack([np.linalg.norm(px - lab(np.array([[colors[n][::-1]]]))[0, 0], axis=2) for n in names])
    r = cv2.medianBlur(d.argmin(0).astype(np.uint8), 3)
    # Màu không có trong ảnh thì trả về mảng rỗng
    return {n: (r == names.index(n)) & (mask > 0) if n in names else np.zeros(mask.shape, bool) for n in ROLES}


def runs(row):
    d = np.diff(np.r_[0, (row > 0).astype(np.int8), 0])
    return list(zip(np.where(d == 1)[0], np.where(d == -1)[0]))


def blobs(m, min_area=20):
    """Các mảng rời: tâm, nửa bề ngang, nửa bề cao, độ đặc so với hình bầu dục."""
    n, lb, st, c = cv2.connectedComponentsWithStats(m.astype(np.uint8), connectivity=4)
    out = []
    for i in range(1, n):
        x, y, w, h, a = (int(v) for v in st[i])
        if a >= min_area:
            hole = np.zeros((h + 2, w + 2), np.uint8)
            cs, _ = cv2.findContours((lb[y:y + h, x:x + w] == i).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
            cv2.drawContours(hole, cs, -1, 1, -1)
            out.append(dict(x=x + w / 2, y=y + h / 2, w=w / 2, h=h / 2, solid=float(hole.sum() / (np.pi / 4 * w * h)), id=i, box=(x, y, w, h)))
    return out, lb


def longest(flags):
    """Đoạn True liền dài nhất."""
    r = runs(flags)
    return max(r, key=lambda t: t[1] - t[0]) if r else None


def split_head(mask, chin):
    """Tách tai, mũi khỏi khối đầu bằng phép mở với đĩa tròn lớn."""
    head = mask.copy()
    head[chin:] = 0
    # Lật xuống dưới cằm để phép mở không gọt mất cằm
    pad = np.vstack([head[:chin], head[:chin][::-1]])
    r = 105
    ball = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
    big = cv2.morphologyEx(pad, cv2.MORPH_OPEN, ball)[:chin]
    small = cv2.morphologyEx(head[:chin] & ~big, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    return big, small


def dome(mask, top, tall):
    """Đỉnh khối đầu, không kể búi tóc nhô lên trên. Đơn vị đo tính theo độ cao này."""
    big, _ = split_head(mask, int(top + .42 * tall))
    return int(np.where(big.any(1))[0][0])


def measure(front, side, kind):
    """Đo hai ảnh BGR, trả về hồ sơ dạng dict. kind: tên trong nhan_vat.py, cho biết người này có tóc, râu, tràng hạt không."""
    who = KINDS[kind]
    if front.shape != side.shape:
        raise ArtError("Hai ảnh phải cùng kích thước")
    mf, ms = silhouette(front, "Ảnh chính diện"), silhouette(side, "Ảnh nghiêng")
    yf, ys = np.where(mf.any(1))[0], np.where(ms.any(1))[0]
    tall = int(yf[-1] - yf[0] + 1)
    if abs(tall - (ys[-1] - ys[0] + 1)) > tall * 0.02:
        raise ArtError(f"Hai ảnh không cùng chiều cao: {tall} và {ys[-1] - ys[0] + 1} điểm ảnh")
    foot, full = int(yf[-1]) + 1, tall
    top = dome(mf, int(yf[0]), tall)
    tall = foot - top
    colors = palette_of(front, mf, roles(kind))
    rf, rs = role_map(front, mf, colors), role_map(side, ms, colors)
    h = lambda row: round(float(foot - row) / tall, 4)          # hàng -> độ cao
    row = lambda z: int(np.clip(foot - z * tall, 0, len(mf) - 1))
    q = lambda v: round(float(v) / tall, 4)

    whole = mf
    if who["xoa"]:                               # tóc dài lấp khe giữa tay và thân: bỏ ra trước khi đo thân
        lock = cv2.dilate((rf["toc"] & (np.arange(len(mf))[:, None] > row(.56))).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
        mf = cv2.morphologyEx(np.where(lock & ~rf["ao"] & ~rf["ca_sa"] & ~rf["da"], 0, mf).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))

    # Trục đứng: giữa khối đầu ở ảnh chính diện, giữa cổ ở ảnh nghiêng
    span = lambda m, y: (lambda r: (r[0][0], r[-1][1]))(runs(m[y]))
    upper = [np.mean(span(mf, y)) for y in range(row(.95), row(.75))]
    cx = float(np.median(upper))
    core = lambda m, y, c: next(((a, b) for a, b in runs(m[y]) if a <= c < b), None)
    neck = min(range(row(.60), row(.44)), key=lambda y: (lambda r: r[1] - r[0] if r else 1e9)(core(mf, y, cx)))
    if who["xoa"] or who["rau"]:                 # tóc dài, râu che cổ ở ảnh nghiêng: lấy theo ảnh chính diện
        n_s = neck
    else:
        n_s = min(range(row(.60), row(.44)), key=lambda y: np.ptp(span(ms, y)))
    sx = float(np.mean(span(ms, n_s)))
    # Trục ảnh nghiêng đi qua giữa hai cổ chân
    ankle = span(ms, row(.066))
    sx = float(np.mean(ankle)) if ankle else sx

    # Đầu
    hf, ears = split_head(mf, neck)
    hs, nose = split_head(ms, n_s)
    zs = np.linspace(h(top) - .004, h(neck) + .004, 24)
    head = []
    for z in zs:
        a, b = span(hf, row(z)) if hf[row(z)].any() else (cx, cx)
        c, d = span(hs, row(z)) if row(z) < n_s and hs[row(z)].any() else (sx, sx)
        head.append([round(float(z), 4), q((b - a) / 2), q(d - sx), q(sx - c)])
    ear_list = [e for e in blobs(ears & rf["da"][:len(ears)], 400)[0] if e["y"] > row(.90)] if who["tai"] else []
    # Ngang tầm tai thì mép đầu bị che: nối bằng đường cong khớp với các hàng còn lại
    lo, hi = (min(h(e["y"] + s * e["h"]) for e in ear_list) if s > 0 else max(h(e["y"] + s * e["h"]) for e in ear_list) for s in (1, -1)) if ear_list else (0, 0)
    hd = np.array(head)
    hid = (hd[:, 0] > lo - .015) & (hd[:, 0] < hi + .015)
    if hid.any() and (~hid).sum() > 8:
        fit = np.polyfit(hd[~hid, 0] - .75, hd[~hid, 1] ** 2, 5)
        for i in np.where(hid)[0]:
            head[i][1] = round(float(np.sqrt(max(np.polyval(fit, hd[i, 0] - .75), 0))), 4)
    ear = max((e for e in ear_list if e["x"] > cx), key=lambda e: e["w"] * e["h"], default=None)
    if ear is None and who["tai"]:
        raise ArtError("Không thấy tai ở ảnh chính diện")
    skin_inner = cv2.erode(hf, np.ones((21, 21), np.uint8)) > 0
    marks, mark_ids = blobs(rf["muc"][:neck] & skin_inner, 60)
    # Gọt lông mi mảnh dính vào mắt trước khi đo
    round_ink = cv2.morphologyEx((rf["muc"][:neck] & skin_inner).astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (19, 19)))
    eyes = sorted((b for b in blobs(round_ink, 60)[0] if b["h"] > b["w"] * 1.1 and tall * .03 < abs(b["x"] - cx) < tall * .17), key=lambda b: -b["w"] * b["h"])[:2]
    if len(eyes) != 2:
        raise ArtError(f"Cần thấy 2 mắt ở ảnh chính diện, đang thấy {len(eyes)}")
    ey = np.mean([e["y"] for e in eyes])
    brow_ids = mark_ids
    if who["may"] != "muc":                      # mày bạc: tìm theo màu riêng, phía trên mắt
        pale, brow_ids = blobs(rf[who["may"]][:neck] & skin_inner, 200)
    brows = [b for b in (marks if who["may"] == "muc" else pale) if b["w"] > b["h"] and b["y"] < ey and eyes[0]["w"] < b["w"] < tall * .08]
    brows = sorted(brows, key=lambda b: min(np.hypot(b["x"] - e["x"], (b["y"] - e["y"]) * 1.5) for e in eyes))[:2]
    mouth = [] if who["mat_na"] else [b for b in marks if b["w"] > b["h"] and b["y"] > ey and abs(b["x"] - cx) < tall * .03]
    dots = [] if not who["cham_gioi"] else [b for b in blobs(~rf["da"][:neck] & skin_inner & (np.arange(neck)[:, None] < row(.86)), 30)[0] if b["w"] < tall * .02]
    cheeks = [b for b in blobs(rf["ma"][:neck] & skin_inner, 200)[0] if abs(b["x"] - cx) > tall * .08]
    def brow(b):
        """[tâm ngang, tâm cao, nửa dài, nửa dày, độ xếch]. Độ xếch dương = đuôi mày cao hơn đầu mày."""
        yy, xx = np.where(brow_ids == b["id"])
        k = np.polyfit(xx, yy, 1)[0] * (-1 if b["x"] > cx else 1)
        return [q(b["x"] - cx), h(yy.mean()), q(b["w"]), q(len(xx) / (4 * b["w"])), round(float(k), 3)]
    spot = lambda b: [q(b["x"] - cx), h(b["y"]), q(b["w"]), q(b["h"])]

    # Thân
    col = slice(int(cx) - 6, int(cx) + 7)
    belt = longest(rf["dai"][:, col].mean(1) > .5)
    if belt is None or belt[1] - belt[0] < tall * .015:         # mỏng hơn thế chỉ là viền mực bị nhòe màu
        raise ArtError("Không thấy đai lưng ở giữa thân")
    hem = next(y for y in range(belt[1], len(mf)) if not mf[y, col].any())
    trim = longest(rf["ca_sa"][belt[1] + 40:hem, col].mean(1) > .5)
    armpit = next((y for y in range(max(neck, row(.45)), belt[0]) if all(len(runs(mf[y + i])) >= 3 for i in (0, 6, 12))), None)
    if armpit is None:
        raise ArtError("Hai tay phải dang xéo và tách khỏi thân ở ảnh chính diện")
    torso = []
    a0, a1 = core(mf, neck, cx), core(mf, armpit + 3, cx)
    w0, w1 = (a0[1] - a0[0]) / 2, (a1[1] - a1[0]) / 2
    # Bỏ qua tràng hạt và dải đai: chúng là phụ kiện, dựng riêng
    cloth = cv2.dilate((rs["ao"] | rs["ca_sa"]).astype(np.uint8), np.ones((13, 1), np.uint8)) > 0
    for z in np.linspace(h(neck), h(hem) + .003, 26):
        y = row(z)
        if y <= armpit + 3:                      # phần vai bị tay che: nối bằng cung bầu dục
            t = (y - neck) / (armpit + 3 - neck)
            half = w0 + (w1 - w0) * np.sqrt(max(0, 1 - (1 - np.clip(t, 0, 1)) ** 2))
        else:
            a, b = core(mf, y, cx)
            half = (b - a) / 2
        xs = np.where(cloth[y] & (np.abs(np.arange(ms.shape[1]) - sx) < tall * .2))[0]
        c, d = (xs[0] - 5, xs[-1] + 6) if len(xs) else (np.nan, np.nan)
        # Còn vật gì nằm ngoài mép áo (hạt, dải đai, cằm) thì mép áo ở hàng này đang bị che
        lo, hi = span(ms, y)
        torso.append([round(float(z), 4), q(half), np.nan if hi - d > 12 else (d - sx) / tall, np.nan if c - lo > 12 else (sx - c) / tall])
    prof = np.array(torso)
    for i in (2, 3):                             # hàng bị che thì nối theo các hàng nhìn rõ
        ok = ~np.isnan(prof[:, i]) & ((prof[:, 0] < h(belt[1]) - .01) | (prof[:, 0] > h(belt[0]) + .01))
        ok[-1] = False
        if ok.sum() < 5:
            raise ArtError("Ảnh nghiêng: không đủ chỗ thấy mép áo để đo bề dày thân")
        prof[:, i] = np.interp(-prof[:, 0], -prof[ok, 0], prof[ok, i])
    prof[-1, 1] = prof[-2, 1]                    # mép gấu cong, lấy theo hàng ngay trên
    torso = [[round(float(v), 4) for v in r] for r in prof]

    # Tay: phần nằm ngoài thân, trục là đường giữa của các lát cắt vuông góc
    yy, xx = np.mgrid[0:len(mf), 0:mf.shape[1]]
    limit = np.interp((foot - yy) / tall, prof[::-1, 0], prof[::-1, 1]) * tall
    arm_m = (mf > 0) & (xx > cx + limit) & (yy > neck) & (yy < hem + 40)
    n, lb, st, _ = cv2.connectedComponentsWithStats(arm_m.astype(np.uint8))
    arm_m = lb == 1 + int(st[1:, cv2.CC_STAT_AREA].argmax())
    pts = np.stack([xx[arm_m], yy[arm_m]], 1).astype(np.float32)
    vx, vy, px, py = cv2.fitLine(pts, cv2.DIST_L2, 0, .01, .01).ravel()
    if vy < 0:
        vx, vy = -vx, -vy
    t = (pts - [px, py]) @ [vx, vy]
    s = (pts - [px, py]) @ [-vy, vx]
    hand_m = rf["da"][pts[:, 1].astype(int), pts[:, 0].astype(int)]
    # Chỉ lấy mảng da lớn nhất: chỗ hai màu vải giáp nhau có khi bị nhòe thành màu da
    spot_m = np.zeros(mf.shape, np.uint8)
    spot_m[pts[hand_m, 1].astype(int), pts[hand_m, 0].astype(int)] = 1
    _, lb, st, _ = cv2.connectedComponentsWithStats(spot_m)
    if len(st) < 2:
        raise ArtError("Không thấy bàn tay ở ảnh chính diện")
    hand_m = lb[pts[:, 1].astype(int), pts[:, 0].astype(int)] == 1 + int(st[1:, cv2.CC_STAT_AREA].argmax())
    cuff = float(np.percentile(t[hand_m], 1.5))
    end = float(t.max())
    arm = []
    for k in np.linspace(cuff - (cuff - t.min()) * .62, cuff - 4, 8):
        near = np.abs(t - k) < 3
        arm.append([k, (s[near].min() + s[near].max()) / 2, np.ptp(s[near]) / 2])
    arm = np.array(arm)
    slope, mid = np.polyfit(arm[:, 0], arm[:, 1], 1)
    at = lambda k: ((px + vx * k - vy * (slope * k + mid) - cx) / tall, (foot - (py + vy * k + vx * (slope * k + mid))) / tall)
    # Khớp vai nằm lùi vào trong mép thân
    k0 = min(np.linspace(t.min() - 80, cuff, 300), key=lambda k: abs(at(k)[0] - prof[:, 1][prof[:, 0] > h(armpit)].max() * .80))
    grip = float(np.median(t[hand_m & (t > cuff)]))
    hand_r = float(np.sqrt((hand_m & (t > cuff)).sum() / np.pi))
    taper = np.polyfit((arm[:, 0] - k0) / (cuff - k0), arm[:, 2] / tall, 1)
    stations = [[round(float(u), 3), round(max(.036, float(np.polyval(taper, u))), 4)] for u in np.linspace(0, 1, 6)]

    # Chân
    legs, leg_rows = [], np.linspace(h(hem) - .012, .004, 12)
    for z in leg_rows:
        r = [p for p in runs(mf[row(z)]) if p[1] - p[0] > 20]
        right = [p for p in r if (p[0] + p[1]) / 2 > cx]
        if len(r) < 2 or not right:
            raise ArtError("Hai chân phải tách nhau ở ảnh chính diện")
        a, b = right[0]
        c, d = span(ms, row(z))
        legs.append([round(float(z), 4), q((a + b) / 2 - cx), q((b - a) / 2), q(d - sx), q(sx - c)])
    shoe = next(y for y in range(hem, foot) if rf["muc"][y, int(cx):int(cx + tall * .15)].sum() > legs[0][2] * tall * 1.6)

    # Tràng hạt: các chấm tròn đặc cỡ gần bằng nhau trên ngực
    best = []
    for role in ("hat", "vang") if who["beads"] else ():
        # Gọt bớt 2 điểm ảnh để các hạt sát nhau không dính liền
        b, _ = blobs(cv2.erode(rf[role][neck - 30:belt[0] + 10].astype(np.uint8), np.ones((5, 5), np.uint8)), 100)
        b = [dict(c, w=c["w"] + 4, h=c["h"] + 4) for c in b]
        b = [c for c in b if abs(c["w"] - c["h"]) < .35 * max(c["w"], c["h"]) and c["solid"] > .8]
        if b:
            r = np.median([c["w"] for c in b])
            b = [c for c in b if abs(c["w"] - r) < .35 * r]
        if len(b) > len(best):
            best = [dict(c, y=c["y"] + neck - 30, role=role) for c in b]
    beads = sorted(best, key=lambda b: b["x"])
    sash = who["ca_sa"] and bool(rf["vang"][neck:belt[0]].sum() > 400 and rf["ca_sa"][armpit:belt[0]].sum(1).max() > tall * .06)

    hair = measure_hair(who, rf, rs, whole, ms, hs, neck, h, row, cx, sx, tall, np.array(head))

    return {
        "cao_px": tall, "dinh": round(full / tall, 4),
        "mau": {n: "#%02x%02x%02x" % tuple(c) for n, c in colors.items()},
        "dau": head,                                    # [cao, nửa rộng, ra trước, ra sau]
        "tai": spot(ear) if ear else None,
        "mui": [spot(b) for b in blobs(nose, 60)[0] if b["x"] > sx][:1],
        "mat": sorted(spot(b) for b in eyes),
        "may": sorted(brow(b) for b in brows),
        "mieng": spot(min(mouth, key=lambda b: b["y"])) if mouth else None,
        "ma": sorted(spot(b) for b in cheeks),
        "cham_gioi": sorted(spot(b) for b in dots),
        "than": torso,                                  # [cao, nửa rộng, ra trước, ra sau]
        "co": h(neck), "nach": h(armpit), "dai": [h(belt[1]), h(belt[0])], "gau": h(hem),
        "vien_gau": q(trim[1] - trim[0]) if trim else 0,
        "tay": {"vai": [round(float(v), 4) for v in at(k0)], "co_tay": [round(float(v), 4) for v in at(cuff)],
                "ban_tay": [round(float(v), 4) for v in at(grip)], "r_ban_tay": q(hand_r), "mut": q(end - k0),
                "ong_tay": stations},                   # [phần chiều dài, nửa bề rộng]
        "chan": legs,                                   # [cao, tâm ngang, nửa rộng, ra trước, ra sau]
        "co_giay": h(shoe),
        "hat": [spot(b) for b in beads], "hat_mau": beads[0]["role"] if beads else None,
        "ca_sa": sash, **hair,
    }


ANGLES = np.arange(0, 181, 15)       # góc quanh đầu: 0 = trước mặt, 90 = ngang tai, 180 = sau gáy


def measure_hair(who, rf, rs, mf, ms, hs, neck, h, row, cx, sx, tall, head):
    """Tóc, mũ trùm, khăn che mặt, băng đầu và râu."""
    q = lambda v: round(float(v) / tall, 4)
    out = {"mep_toc": None, "mep_khan": None, "bui": [], "xoa": None, "bang": None, "rau": None}
    order = np.argsort(head[:, 0])

    def around(role, z, a):
        """Màu tại độ cao z, góc a quanh đầu: nửa trước soi ở ảnh chính diện, phần còn lại ở ảnh nghiêng."""
        half, f, b = (np.interp(z, head[order, 0], head[order, i]) for i in (1, 2, 3))
        c, s = np.cos(np.radians(a)), np.sin(np.radians(a))
        if a <= 45:
            return rf[role][row(z), int(cx + half * tall * s * .97)]
        return rs[role][row(z), int(sx + (f if c > 0 else b) * tall * c * (.97 if a < 150 else .90))]

    zs = np.linspace(.940, .575, 74)
    if who["toc"]:
        edge, veil = [], []
        for a in ANGLES:
            on = np.array([bool(around("toc", z, a)) for z in zs])
            if who["bang"]:                      # băng đầu nằm đè trên tóc thì vẫn là tóc
                on |= np.array([bool(around("bang", z, a)) for z in zs])
            bare = np.convolve(~on, np.ones(4), "full")[3:] >= 4      # 4 hàng liền không phải tóc mới tính là hết tóc
            i = int(np.argmax(bare)) if bare.any() else len(zs) - 1
            edge.append(round(float(zs[i]), 4))
            low = np.where(~on)[0]
            veil.append(round(float(zs[min(low[-1] + 1, len(zs) - 1)]), 4) if len(low) else 1.0)
        edge[11:] = [min(e, edge[10]) for e in edge[11:]]      # búi thấp che gáy thì tóc vẫn chạy tới gáy
        out["mep_toc"] = edge
        if who["mat_na"]:
            out["mep_khan"] = veil
    if who["bang"]:
        ys, xs = np.where(rf["bang"][:neck])
        mid = np.abs(xs - cx) < tall * .03
        yb, xb = np.where(rs["bang"][:neck])
        back = xb < sx - tall * .10
        out["bang"] = {"truoc": h(np.median(ys[mid])), "sau": h(np.median(yb[back])), "day": q(np.ptp(np.percentile(ys[mid], [5, 95])) / 2)}
    if who["bui"]:
        # Búi tóc là phần tóc nhô ra ngoài khối đầu
        lumps = [blobs(cv2.morphologyEx((m[:len(big)] & (cv2.dilate(big, np.ones((7, 7), np.uint8)) == 0) & r["toc"][:len(big)]).astype(np.uint8), cv2.MORPH_OPEN, np.ones((9, 9), np.uint8)), 900)[0]
                 for m, big, r in ((mf, split_head(mf, neck)[0], rf), (ms, hs, rs))]
        for b in lumps[1]:
            same = [f for f in lumps[0] if abs(f["y"] - b["y"]) < b["h"] + f["h"]]
            if who["xoa"] and b["y"] > row(.80):
                continue                         # tóc thả sau lưng đo riêng bên dưới
            for f in same or [None]:
                # Bị đầu che ở ảnh chính diện thì lấy bề ngang bằng bề cao
                rz = max(b["h"], f["h"]) if f else b["h"]
                top = min(b["y"] - b["h"], f["y"] - f["h"]) if f else b["y"] - rz       # cao bằng ảnh nào thấy cao hơn
                out["bui"].append({"x": q(f["x"] - cx) if f else 0.0, "y": q(b["x"] - sx), "z": h(top + rz), "rx": q(f["w"] if f else b["h"]), "ry": q(b["w"]), "rz": q(rz)})
        if not lumps[1]:                         # nhìn nghiêng không thấy thì coi như búi tròn, nằm giữa đầu
            out["bui"] = [{"x": q(f["x"] - cx), "y": 0.0, "z": h(f["y"]), "rx": q(f["w"]), "ry": q(f["w"]), "rz": q(f["h"])} for f in lumps[0]]
        if not out["bui"]:
            raise ArtError("Không thấy búi tóc nhô ra khỏi đầu")
    if who["xoa"]:
        low = rs["toc"].copy()
        low[:, int(sx):] = False
        rows = []
        end = np.where((low[row(.50):].sum(1) > 8))[0][-1] + row(.50)
        for z in np.linspace(.62, h(end) + .004, 9):
            xs = np.where(low[row(z)])[0]
            fx = np.where(rf["toc"][row(z)] & (np.abs(np.arange(rf["toc"].shape[1]) - cx) < tall * .24))[0]
            wide = q((fx[-1] - fx[0]) / 2) if len(fx) > 8 and z > .45 else None   # dưới vai thì bị thân che
            rows.append([round(float(z), 4), wide, q(xs[-1] - sx), q(xs[0] - sx)])
        last = max(r[1] or 0 for r in rows)
        for i, r in enumerate(rows):
            if r[1] is None:
                r[1] = round(last * (1 - .55 * (i / (len(rows) - 1)) ** 2), 4)
        out["xoa"] = rows                        # [cao, nửa rộng, mép trong, mép ngoài]
    if who["rau"]:
        # Chỉ lấy mảng râu lớn nhất dưới mũi, để giày hay mắt trùng màu không lẫn vào
        def beard(m, mid):
            m = m.copy()
            m[: row(.68)] = m[row(.40):] = False
            m[:, : int(mid - tall * .24)] = m[:, int(mid + tall * .24):] = False
            _, lb, st, _ = cv2.connectedComponentsWithStats(cv2.morphologyEx(cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, np.ones((7, 7), np.uint8)), cv2.MORPH_CLOSE, np.ones((13, 13), np.uint8)))
            return lb == 1 + int(st[1:, cv2.CC_STAT_AREA].argmax())
        low, prof_m = beard(rf["rau"], cx), beard(rs["rau"], sx)
        xs = np.where(low.sum(0) > 6)[0]
        cols = []
        for x in np.linspace(xs[0] + 6, xs[-1] - 6, 11):
            ys = np.where(low[:, int(x)])[0]
            cols.append([q(x - cx), h(ys[0]), h(ys[-1])])
        far = np.where(prof_m.any(1))[0]
        prof = [[h(y), q(np.where(prof_m[y])[0][-1] - sx)] for y in np.linspace(far[0] + 3, far[-1] - 3, 8).astype(int)]
        out["rau"] = {"cot": cols, "nhin_ngang": prof}
    return out


def read(path):
    im = cv2.imread(str(path))
    if im is None:
        raise ArtError(f"Không đọc được {path}")
    return im


def run(kind):
    try:
        d = measure(read(HERE / f"concept/{kind}-chinh-dien.png"), read(HERE / f"concept/{kind}-nghieng.png"), kind)
    except ArtError as e:
        raise ArtError(f"{kind}: {e}") from None
    d = {"ai": kind, **d}
    out = HERE / "ho-so"
    out.mkdir(exist_ok=True)
    text = json.dumps(d, ensure_ascii=False, indent=1)
    # Mỗi hàng số đo nằm trên một dòng cho dễ đọc
    import re
    text = re.sub(r"\[\s+([-\d.,\s]+?)\s+\]", lambda m: "[" + re.sub(r"\s+", " ", m[1]) + "]", text)
    (out / f"{kind}.json").write_text(text + "\n", "utf-8")
    return d


if __name__ == "__main__":
    for k in KINDS:
        run(k)
        print("Đã đo", k)
