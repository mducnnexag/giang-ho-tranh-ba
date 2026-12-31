"""Vẽ ảnh bản đồ mẫu ban-do.png: 6 vùng ngoài, 3 vùng trong, 1 trung tâm.

Chỉ cần chạy khi muốn sinh bản đồ mới. Nếu sửa ban-do.png bằng tay thì đừng chạy lại file này,
vì nó sẽ ghi đè lên ảnh.
"""
import math
import sys
from pathlib import Path

import cv2
import numpy as np

from palette import COLORS, LAND, MOUNTAIN, PASS, PX, RIVER, SITE, SIZE, SIZE_PX

HERE = Path(__file__).parent
SEED = 7
R_CENTER, R_INNER, R_OUTER = 27, 70, 117   # bán kính các vòng tường núi
PHASE = 12                                 # xoay cả bản đồ cho bớt đối xứng (độ)


def fbm(rng, base, octaves=4):
    """Nhiễu mượt trong khoảng [-1, 1]."""
    out, amp, total = np.zeros((SIZE_PX, SIZE_PX), np.float32), 1.0, 0.0
    for o in range(octaves):
        n = base * 2**o
        g = rng.uniform(-1, 1, (n + 3, n + 3)).astype(np.float32)
        out += amp * cv2.resize(g, (SIZE_PX, SIZE_PX), interpolation=cv2.INTER_CUBIC)
        total += amp
        amp *= 0.5
    return out / total


def main(seed=SEED):
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:SIZE_PX, 0:SIZE_PX].astype(np.float32) / PX
    wx, wy = xx + 15 * fbm(rng, 5), yy + 15 * fbm(rng, 5)
    dx, dy = wx - SIZE / 2, wy - SIZE / 2
    r = np.hypot(dx, dy)
    square_r = (np.abs(dx) ** 5 + np.abs(dy) ** 5) ** 0.2
    theta = np.degrees(np.arctan2(dy, dx)) - PHASE
    rough = fbm(rng, 14)

    def ray(step):
        """Khoảng cách tới tia gần nhất và số thứ tự tia."""
        k = np.round(theta / step)
        return np.abs(r * np.sin(np.radians(theta - k * step))), k.astype(int) % round(360 / step)

    img = np.full((SIZE_PX, SIZE_PX), LAND, np.uint8)
    d6, k6 = ray(60)
    d3, _ = ray(120)
    # Dãy núi rời trong từng vùng, cho địa hình bớt trống
    walls = np.minimum.reduce([np.abs(r - R_CENTER), np.abs(r - R_INNER), np.where(r > R_INNER, d6, 99),
                               np.where((r > R_CENTER) & (r < R_INNER), d3, 99), np.maximum(R_OUTER - square_r, 0)])
    img[(fbm(rng, 9, 3) > 0.40) & (walls > 11)] = MOUNTAIN
    img[(fbm(rng, 8, 2) > 0.52) & (walls > 13)] = RIVER

    thick = 4.6 + 2.6 * rough
    img[np.abs(r - R_CENTER) < thick - 0.6] = MOUNTAIN
    img[np.abs(r - R_INNER) < thick + 0.4] = MOUNTAIN
    img[(r > R_INNER) & (d6 < thick) & (k6 % 2 == 1)] = MOUNTAIN
    img[square_r > R_OUTER + 2.5 * rough] = MOUNTAIN
    # Ba con sông chảy từ núi trung tâm ra rìa, chia đôi các vùng
    img[(r > R_CENTER) & (d3 < 3.5 + 1.1 * rough)] = RIVER

    blocked = lambda x, y: img[int(np.clip(y * PX, 0, SIZE_PX - 1)), int(np.clip(x * PX, 0, SIZE_PX - 1))] in (MOUNTAIN, RIVER)

    def polar(rad, deg):
        a = math.radians(deg + PHASE)
        return SIZE / 2 + rad * math.cos(a), SIZE / 2 + rad * math.sin(a)

    def cut_pass(path, expect):
        """Tìm đoạn tường chắn trên đường đi rồi tô cửa ải đỏ xuyên qua."""
        hit = [i for i, p in enumerate(path) if blocked(*p)]
        mid = min(hit, key=lambda i: abs(i - expect))
        a = b = mid
        while a - 1 >= 0 and blocked(*path[a - 1]): a -= 1
        while b + 1 < len(path) and blocked(*path[b + 1]): b += 1
        (x0, y0), (x1, y1) = path[a], path[b]
        L = math.hypot(x1 - x0, y1 - y0) or 1
        ux, uy = (x1 - x0) / L, (y1 - y0) / L
        x0, y0, x1, y1 = x0 - ux * 1.5, y0 - uy * 1.5, x1 + ux * 1.5, y1 + uy * 1.5
        w = 3.4
        quad = np.array([(x0 - uy * w, y0 + ux * w), (x1 - uy * w, y1 + ux * w), (x1 + uy * w, y1 - ux * w), (x0 + uy * w, y0 - ux * w)])
        # Dọn sạch chướng ngại ngay trước và sau cửa
        for (cx, cy) in ((x0, y0), (x1, y1)):
            clear = (np.hypot(xx - cx, yy - cy) < 5.5) & ~wall_core
            img[clear] = LAND
        cv2.fillPoly(img, [np.round(quad * PX).astype(np.int32)], PASS)

    wall_core = np.isin(img, (MOUNTAIN, RIVER)) & (walls < 9)
    n = 160
    for k in range(6):
        mid_r = (R_INNER + R_OUTER) / 2 + (4 if k % 2 else -4)
        cut_pass([polar(mid_r, 60 * k - 16 + 32 * i / n) for i in range(n + 1)], n / 2)
        cut_pass([polar(R_INNER - 14 + 28 * i / n, 60 * k + 30) for i in range(n + 1)], n / 2)
    for k in range(3):
        cut_pass([polar(R_CENTER - 13 + 26 * i / n, 120 * k + 60) for i in range(n + 1)], n / 2)

    spots = [(SIZE / 2, SIZE / 2)] + [polar(49, 120 * k + 60 + s) for k in range(3) for s in (-33, 33)]
    for x, y in spots:
        img[np.hypot(xx - x, yy - y) < 7] = LAND
        cv2.circle(img, (round(x * PX), round(y * PX)), round(2.6 * PX), SITE, -1)

    rgb = np.zeros((SIZE_PX, SIZE_PX, 3), np.uint8)
    for c, color in COLORS.items():
        rgb[img == c] = color
    cv2.imwrite(str(HERE / "ban-do.png"), rgb[:, :, ::-1])
    print("Đã vẽ", HERE / "ban-do.png")


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else SEED)
