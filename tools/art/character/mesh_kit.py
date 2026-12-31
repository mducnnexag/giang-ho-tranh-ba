"""Hộp đồ dựng lưới: gom đỉnh, mặt, màu, trọng số xương. Chỉ dùng numpy."""
import numpy as np


def linear(rgb):
    """Màu sRGB 0-255 hoặc '#rrggbb' sang màu tuyến tính 0-1."""
    if isinstance(rgb, str):
        rgb = [int(rgb[i:i + 2], 16) for i in (1, 3, 5)]
    c = np.asarray(rgb, float) / 255
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def section(a, half, front, back, p=2.0):
    """Điểm trên mặt cắt ngang. a: 0 = bên trái, 90 độ = phía trước, 180 = bên phải."""
    c, s = np.cos(a), np.sin(a)
    c, s = (0 if abs(c) < 1e-9 else c), (0 if abs(s) < 1e-9 else s)
    e = 2 / p
    return half * np.sign(c) * abs(c)**e, -(front if s > 0 else back) * np.sign(s) * abs(s)**e


class Kit:
    def __init__(self):
        self.v, self.w, self.limb = [], [], []
        self.f, self.c, self.soft, self.extra = [], [], [], []
        self.spare, self.swing = False, (0, 0)        # đang dựng phụ kiện, độ vung mặc định của đỉnh mới

    def verts(self, pts, weight, limb=None):
        """Thêm đỉnh. weight, limb là giá trị chung hoặc hàm theo tọa độ."""
        i0 = len(self.v)
        for p in pts:
            p = tuple(float(q) for q in p)
            self.v.append(p)
            w = weight(p) if callable(weight) else weight
            w = {weight: 1.0} if isinstance(w, str) else {k: float(q) for k, q in w.items() if q > .004}
            tot = sum(w.values())
            self.w.append({k: q / tot for k, q in w.items()})
            self.limb.append(limb(p) if callable(limb) else self.swing if limb is None else limb)
        return list(range(i0, len(self.v)))

    def face(self, idx, color, soft=True, extra=False):
        self.f.append(tuple(idx)); self.c.append(np.asarray(color, float)); self.soft.append(soft); self.extra.append(extra or self.spare)

    def strip(self, a, b, color, closed=True, soft=True, extra=False):
        """Nối hai vòng đỉnh. color là một màu hoặc hàm theo số thứ tự ô."""
        n = len(a)
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            self.face((a[i], a[j], b[j], b[i]), color(i) if callable(color) else color, soft, extra)

    def fan(self, ring, tip, color, flip=False, soft=True, extra=False, closed=True):
        n = len(ring)
        for i in range(n if closed else n - 1):
            t = (ring[i], ring[(i + 1) % n], tip)
            self.face(t[::-1] if flip else t, color(i) if callable(color) else color, soft, extra)

    def loft(self, rings, colors, weight, limb=None, top=None, bottom=None, soft=True, extra=False, skip=()):
        """rings: danh sách vòng điểm từ trên xuống. colors[i]: màu dải giữa vòng i và i+1. top, bottom: chóp đóng."""
        ids = [self.verts(r, weight, limb) for r in rings]
        for i in range(len(ids) - 1):
            if i not in skip:
                self.strip(ids[i], ids[i + 1], colors[i] if isinstance(colors, list) else colors, soft=soft, extra=extra)
        if top is not None:
            self.fan(ids[0], self.verts([top], weight, limb)[0], colors[0] if isinstance(colors, list) else colors, flip=True, soft=soft, extra=extra)
        if bottom is not None:
            self.fan(ids[-1], self.verts([bottom], weight, limb)[0], colors[-1] if isinstance(colors, list) else colors, soft=soft, extra=extra)
        return ids

    def ball(self, center, axes, color, weight, seg=6, rows=4, limb=None, soft=True, extra=False):
        """Khối bầu dục. axes: 3 vector bán trục (ngang, sâu, cao)."""
        ax = np.asarray(axes, float)
        if ax.ndim == 1:
            ax = np.diag(ax)
        c = np.asarray(center, float)
        rings = []
        for j in range(1, rows):
            t = np.pi * j / rows
            rings.append([c + ax[2] * np.cos(t) + np.sin(t) * (ax[0] * np.cos(a) - ax[1] * np.sin(a)) for a in 2 * np.pi * np.arange(seg) / seg])
        return self.loft(rings, color, weight, limb, top=c + ax[2], bottom=c - ax[2], soft=soft, extra=extra)

    def bead(self, c, r, color, weight):
        """Hạt tròn 20 mặt."""
        g = (1 + 5**.5) / 2
        p = np.array([(-1, g, 0), (1, g, 0), (-1, -g, 0), (1, -g, 0), (0, -1, g), (0, 1, g), (0, -1, -g), (0, 1, -g), (g, 0, -1), (g, 0, 1), (-g, 0, -1), (-g, 0, 1)]) / np.hypot(1, g)
        i = self.verts(np.asarray(c, float) + p * r, weight)
        for t in ((0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
                  (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)):
            self.face([i[q] for q in t], color)

    def tube(self, path, radii, side, seg, colors, weight, **kw):
        """Ống chạy theo đường path. radii[i] = (rx, ry): bán kính theo hướng side và hướng vuông góc với nó."""
        path, side = np.asarray(path, float), np.asarray(side, float)
        rings = []
        for i, c in enumerate(path):
            down = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
            down /= np.linalg.norm(down)
            u = side - down * np.dot(side, down)
            u /= np.linalg.norm(u)
            w = np.cross(-down, u)
            rx, ry = radii[i] if np.ndim(radii[i]) else (radii[i],) * 2
            rings.append([c + u * rx * np.cos(a) - w * ry * np.sin(a) for a in 2 * np.pi * (np.arange(seg) + kw.get("turn", 0)) / seg])
        kw.pop("turn", None)
        return self.loft(rings, colors, weight, **kw)

    @property
    def tris(self):
        return sum(len(f) - 2 for f in self.f)

    def triangles(self, only_body=False):
        """Mảng (n, 3, 3) các tam giác, dùng cho bước soi và chấm."""
        v = np.array(self.v)
        t = [(f[0], f[i], f[i + 1]) for f, e in zip(self.f, self.extra) if not (only_body and e) for i in range(1, len(f) - 1)]
        return v[np.array(t)]
