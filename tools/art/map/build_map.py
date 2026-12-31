"""Đổi ảnh tô màu ban-do.png thành dữ liệu game bằng OpenCV.

Ra:
  packages/core/data/map.json      vùng, cửa ải, danh sơn, lưới đi được (máy chủ và client dùng chung)
  apps/client/public/map/*.bin     độ cao, loại đất, bóng đổ (chỉ để vẽ)

Bản đồ sai cấu trúc (thiếu vùng, cửa ải không nối đủ 2 vùng, vùng bị cô lập) thì báo lỗi và không ghi gì.
"""
import base64
import json
import math
import sys
from pathlib import Path

import cv2
import numpy as np

from palette import COLORS, LAND, MOUNTAIN, PASS, PX, RIVER, SITE, SIZE, SIZE_PX

HERE = Path(__file__).parent
ROOT = HERE.parents[2]
NAV = 128                 # lưới đi đường 128 x 128, mỗi ô lưới = 2 ô thế giới
CELL = SIZE // NAV
EXPECT = {"regions": 10, "passes": 15, "sites": 7}
MIN_POCKET = 30           # vùng đất kín nhỏ hơn số ô lưới này coi như bị chặn
PASS_ID = 100             # trong lưới: 0 = chặn, 1-10 = vùng, 101-115 = cửa ải
SUN = np.array([-0.62, 0.62, -0.48])  # hướng tới mặt trời (x, cao, z)


class MapError(Exception):
    pass


def classify(rgb):
    """Gán mỗi điểm ảnh vào màu gần nhất trong không gian LAB, nên tô hơi lệch màu vẫn nhận."""
    lab = lambda a: cv2.cvtColor(a, cv2.COLOR_RGB2LAB).astype(np.float32)
    px = lab(rgb)
    ref = lab(np.array([[COLORS[c] for c in range(5)]], np.uint8))[0]
    dist = np.stack([np.linalg.norm(px - r, axis=2) for r in ref])
    return cv2.medianBlur(dist.argmin(0).astype(np.uint8), 5)


def blobs(mask, min_px):
    n, lab, stats, cent = cv2.connectedComponentsWithStats(mask.astype(np.uint8), connectivity=8)
    return [(lab == i, cent[i] / PX) for i in range(1, n) if stats[i, cv2.CC_STAT_AREA] >= min_px]


def fill_specks(kind):
    """Bỏ các chấm sông, núi quá nhỏ do tô lỡ tay."""
    for c in (MOUNTAIN, RIVER):
        n, lab, stats, _ = cv2.connectedComponentsWithStats((kind == c).astype(np.uint8), connectivity=8)
        for i in range(1, n):
            if stats[i, cv2.CC_STAT_AREA] < 14 * PX * PX:
                kind[lab == i] = LAND
    return kind


def build_nav(kind, passes):
    k = CELL * PX
    walk = np.isin(kind, (LAND, SITE, PASS)).astype(np.float32)
    frac = cv2.resize(walk, (NAV, NAV), interpolation=cv2.INTER_AREA)
    grid = np.zeros((NAV, NAV), np.uint8)
    pass_grid = np.zeros((NAV, NAV), np.uint8)
    for i, (m, _) in enumerate(passes):
        pass_grid[cv2.resize(m.astype(np.float32), (NAV, NAV), interpolation=cv2.INTER_AREA) >= 0.5] = i + 1
    open_ = (frac >= 0.6) & (pass_grid == 0)
    n, lab, stats, cent = cv2.connectedComponentsWithStats(open_.astype(np.uint8), connectivity=4)
    keep = [i for i in range(1, n) if stats[i, cv2.CC_STAT_AREA] >= MIN_POCKET]
    return grid, pass_grid, lab, stats, cent, keep, k


def order_regions(lab, cent, keep):
    """Đánh số ổn định: 6 vùng ngoài (1-6), 3 vùng trong (7-9), trung tâm (10), xếp theo góc."""
    mid = NAV / 2
    yy, xx = np.mgrid[0:NAV, 0:NAV]
    dist = {i: float(np.median(np.hypot(xx[lab == i] - mid, yy[lab == i] - mid))) for i in keep}
    by_r = sorted(keep, key=dist.get)
    angle = lambda i: math.atan2(cent[i][1] - mid, cent[i][0] - mid) % (2 * math.pi)
    center, inner, outer = by_r[:1], sorted(by_r[1:4], key=angle), sorted(by_r[4:], key=angle)
    return outer, inner, center


def touching(mask, grid):
    ring = cv2.dilate(mask.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    ids, count = np.unique(grid[ring & ~mask], return_counts=True)
    return {int(i): int(c) for i, c in zip(ids, count) if 0 < i < PASS_ID}


def build(png=HERE / "ban-do.png", names=HERE / "names.json"):
    bgr = cv2.imread(str(png))
    if bgr is None:
        raise MapError(f"Không đọc được {png}")
    if bgr.shape[:2] != (SIZE_PX, SIZE_PX):
        raise MapError(f"Ảnh phải là {SIZE_PX} x {SIZE_PX}, đang là {bgr.shape[1]} x {bgr.shape[0]}")
    names = json.loads(Path(names).read_text("utf-8"))
    kind = fill_specks(classify(bgr[:, :, ::-1].copy()))
    passes, sites = blobs(kind == PASS, 6 * PX * PX), blobs(kind == SITE, 4 * PX * PX)
    grid, pass_grid, lab, stats, cent, keep, _ = build_nav(kind, passes)
    got = {"regions": len(keep), "passes": len(passes), "sites": len(sites)}
    if got != EXPECT:
        raise MapError(f"Bản đồ cần {EXPECT}, đang có {got}")

    outer, inner, center = order_regions(lab, cent, keep)
    regions = []
    for ring, ids in (("outer", outer), ("inner", inner), ("center", center)):
        for j, i in enumerate(ids):
            rid = len(regions) + 1
            grid[lab == i] = rid
            # Tâm nhãn: điểm nằm sâu nhất trong vùng, không rơi vào núi như trọng tâm
            depth = cv2.distanceTransform((lab == i).astype(np.uint8), cv2.DIST_L2, 5)
            y, x = np.unravel_index(depth.argmax(), depth.shape)
            regions.append({"id": rid, "name": names["regions"][ring][j], "ring": ring,
                            "x": round((x + 0.5) * CELL, 1), "z": round((y + 0.5) * CELL, 1),
                            "area": int(stats[i, cv2.CC_STAT_AREA]) * CELL * CELL})

    out_passes = []
    for i, (m, c) in enumerate(passes):
        near = touching(pass_grid == i + 1, grid)
        if len(near) != 2:
            raise MapError(f"Cửa ải tại ({c[0]:.0f}, {c[1]:.0f}) phải chạm đúng 2 vùng, đang chạm {sorted(near)}")
        a, b = sorted(near)
        cells = np.argwhere(pass_grid == i + 1)[:, ::-1]
        ring = (cv2.dilate((pass_grid == i + 1).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0) & (pass_grid == 0)
        ends = [np.argwhere(ring & (grid == q))[:, ::-1].mean(0) for q in (a, b)]
        # Góc lấy từ hình chữ nhật bao nhỏ nhất, rồi chọn cạnh hướng từ vùng này sang vùng kia
        (_, _), (w, h), deg = cv2.minAreaRect(np.argwhere(m)[:, ::-1].astype(np.float32))
        cand = [(math.radians(deg), w), (math.radians(deg + 90), h)]
        d = ends[1] - ends[0]
        ang, length = max(cand, key=lambda t: abs(math.cos(t[0]) * d[0] + math.sin(t[0]) * d[1]))
        side = min(w, h) if length == max(w, h) else max(w, h)
        if math.cos(ang) * d[0] + math.sin(ang) * d[1] < 0:
            ang += math.pi
        around = cv2.dilate(m.astype(np.uint8), np.ones((4 * PX + 1,) * 2, np.uint8)) > 0
        water = ((kind == RIVER) & around).sum() > ((kind == MOUNTAIN) & around).sum()
        out_passes.append({"x": round(float(c[0]), 2), "z": round(float(c[1]), 2), "angle": round(math.atan2(math.sin(ang), math.cos(ang)), 4),
                           "length": round(length / PX, 2), "width": round(side / PX, 2),
                           "type": "bridge" if water else "gate", "links": [a, b], "_cells": cells})
    ringof = {r["id"]: r["ring"] for r in regions}
    rank = lambda p: (sum(ringof[q] != "outer" for q in p["links"]) + (10 in p["links"]) * 5, p["links"])
    out_passes.sort(key=rank)
    for i, p in enumerate(out_passes):
        for x, y in p.pop("_cells"):
            grid[y, x] = PASS_ID + i + 1
        out_passes[i] = {"id": PASS_ID + i + 1, "name": names["passes"][i], **p}

    sites_sorted = sorted((c for _, c in sites), key=lambda c: (round(math.hypot(c[0] - SIZE / 2, c[1] - SIZE / 2) / 12) > 0,
                                                                 math.atan2(c[1] - SIZE / 2, c[0] - SIZE / 2) % (2 * math.pi)))
    out_sites = []
    for i, c in enumerate(sites_sorted):
        rid = int(grid[int(c[1] // CELL), int(c[0] // CELL)])
        if not 0 < rid < PASS_ID:
            raise MapError(f"Danh sơn tại ({c[0]:.0f}, {c[1]:.0f}) không nằm trong vùng nào")
        out_sites.append({"id": 201 + i, "name": names["sites"][i], "x": round(float(c[0]), 2), "z": round(float(c[1]), 2), "region": rid})

    check_links(regions, out_passes)
    height = build_height(kind, out_sites)
    return {"kind": kind, "grid": grid, "regions": regions, "passes": out_passes, "sites": out_sites,
            "height": height, "shade": build_shade(height)}


def check_links(regions, passes):
    """Vùng nào cũng phải có đường qua cửa ải tới trung tâm."""
    adj = {r["id"]: set() for r in regions}
    for p in passes:
        a, b = p["links"]
        adj[a].add(b); adj[b].add(a)
    seen, todo = {10}, [10]
    while todo:
        for q in adj[todo.pop()] - seen:
            seen.add(q); todo.append(q)
    lost = [r["name"] for r in regions if r["id"] not in seen]
    if lost:
        raise MapError(f"Vùng không có đường tới trung tâm: {', '.join(lost)}")


def noise(rng, base, octaves=4):
    out, amp = np.zeros((SIZE_PX, SIZE_PX), np.float32), 1.0
    for o in range(octaves):
        g = rng.uniform(-1, 1, (base * 2**o + 3,) * 2).astype(np.float32)
        out += amp * cv2.resize(g, (SIZE_PX, SIZE_PX), interpolation=cv2.INTER_CUBIC)
        amp *= 0.5
    return out / 1.9


def build_height(kind, sites):
    """Núi cao dần vào giữa, sông lõm xuống, đất gợn nhẹ. Đơn vị: ô thế giới."""
    rng = np.random.default_rng(11)
    dist = lambda m: cv2.distanceTransform(m.astype(np.uint8), cv2.DIST_L2, 5) / PX
    # Cầu bắc qua sông: dưới cầu vẫn là sông
    river = kind == RIVER
    n, lab = cv2.connectedComponents((kind == PASS).astype(np.uint8))
    for i in range(1, n):
        m = lab == i
        edge = cv2.dilate(m.astype(np.uint8), np.ones((4 * PX + 1,) * 2, np.uint8)) > 0
        if (river & edge).sum() > ((kind == MOUNTAIN) & edge).sum():
            ys, xs = np.where(river & edge)
            hull = cv2.convexHull(np.stack([xs, ys], 1).astype(np.int32))
            fill = np.zeros_like(kind); cv2.fillConvexPoly(fill, hull, 1)
            wide = cv2.dilate(m.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
            river = river | (wide & (fill > 0))
    dm, dr = dist(kind == MOUNTAIN), dist(river)
    ridge = 1 - np.abs(noise(rng, 18, 3)) * 1.7
    big = noise(rng, 6, 2)
    mount = 11.5 * (1 - np.exp(-dm / 4.2)) * np.clip(0.62 + 0.55 * ridge + 0.35 * big, 0.35, 1.5)
    land = 0.45 + 0.4 * noise(rng, 20, 3)
    h = land + mount
    h = np.where(river, 0.1 - 1.9 * np.clip(dr / 1.6, 0, 1), h)
    shore = np.clip(dist(~river) / 2.5, 0, 1)
    h = np.where(river, h, h * (0.25 + 0.75 * shore))
    yy, xx = np.mgrid[0:SIZE_PX, 0:SIZE_PX] / PX
    for s in sites:
        d = np.hypot(xx - s["x"], yy - s["z"])
        top = 5.2 if s["region"] == 10 else 3.6
        h = np.maximum(h, h + top * np.clip(1.35 - d / 4.2, 0, 1) ** 0.8)
    h = cv2.GaussianBlur(h.astype(np.float32), (0, 0), 0.55 * PX)
    # Lấy mẫu ở góc ô: 257 x 257
    g = np.linspace(0, SIZE_PX - 1, SIZE + 1, dtype=np.float32)
    mx, my = np.meshgrid(g, g)
    return cv2.remap(h, mx, my, cv2.INTER_LINEAR)


def build_shade(h):
    """Bóng núi đổ theo hướng mặt trời và chỗ trũng tối hơn, tính sẵn để điện thoại không phải tính."""
    yy, xx = np.mgrid[0:SIZE + 1, 0:SIZE + 1].astype(np.float32)
    step = (SUN / np.hypot(SUN[0], SUN[2])).astype(np.float32)
    light = np.ones_like(h)
    for t in np.arange(0.6, 22, 0.6, dtype=np.float32):
        there = cv2.remap(h, xx + step[0] * t, yy + step[2] * t, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        light = np.minimum(light, np.clip(1 - (there - (h + step[1] * t)) * 0.9, 0, 1))
    ao = np.clip(1 - (cv2.GaussianBlur(h, (0, 0), 5) - h) * 0.07, 0.62, 1.1)
    return cv2.GaussianBlur((0.52 + 0.48 * light) * ao, (0, 0), 0.7)


def main():
    m = build()
    data = {
        "size": SIZE, "nav": NAV, "cell": CELL,
        "height": {"min": -2.0, "max": 18.0},
        "regions": m["regions"], "passes": m["passes"], "sites": m["sites"],
        "grid": base64.b64encode(m["grid"].tobytes()).decode(),
    }
    lo, hi = data["height"]["min"], data["height"]["max"]
    q = np.round((np.clip(m["height"], lo, hi) - lo) / (hi - lo) * 65535).astype("<u2")
    kind = cv2.resize(m["kind"], (SIZE, SIZE), interpolation=cv2.INTER_NEAREST)
    out = ROOT / "apps/client/public/map"
    out.mkdir(parents=True, exist_ok=True)
    (out / "height.bin").write_bytes(q.tobytes())
    (out / "kind.bin").write_bytes(kind.tobytes())
    (out / "shade.bin").write_bytes(np.clip(m["shade"] * 200, 0, 255).astype(np.uint8).tobytes())
    head = {k: v for k, v in data.items() if k != "grid"}
    text = json.dumps({**head, "grid": data["grid"]}, ensure_ascii=False, indent=1)
    (ROOT / "packages/core/data").mkdir(parents=True, exist_ok=True)
    (ROOT / "packages/core/data/map.json").write_text(text + "\n", "utf-8")
    bridges = sum(p["type"] == "bridge" for p in m["passes"])
    print(f"Đạt: {len(m['regions'])} vùng, {len(m['passes'])} cửa ải ({bridges} cầu), {len(m['sites'])} danh sơn, "
          f"cao {m['height'].min():.1f} tới {m['height'].max():.1f}")


if __name__ == "__main__":
    try:
        main()
    except MapError as e:
        sys.exit(f"LỖI BẢN ĐỒ: {e}")
