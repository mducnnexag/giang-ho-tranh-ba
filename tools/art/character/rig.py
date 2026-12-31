"""Bộ xương 15 khúc và bộ giải tư thế, chỉ dùng numpy.

Trục: x = bên trái nhân vật, -y = phía trước mặt, z = lên trời. Đơn vị: 1 = chiều cao nhân vật.
Đuôi _T = tay chân trái, _P = phải. Gậy gắn cứng vào bàn tay phải.
"""
import numpy as np

V = lambda *a: np.array(a, float)
FWD = V(0, -1, 0)


def unit(v):
    v = np.asarray(v, float)
    n = np.linalg.norm(v)
    return v / n if n > 1e-9 else v


def rot(pitch=0, yaw=0, roll=0):
    """Độ. pitch dương = cúi tới trước, yaw dương = quay sang trái, roll dương = nghiêng sang trái."""
    a, b, c = np.radians([pitch, yaw, roll])
    rx = np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])
    rz = np.array([[np.cos(b), -np.sin(b), 0], [np.sin(b), np.cos(b), 0], [0, 0, 1]])
    ry = np.array([[np.cos(c), 0, np.sin(c)], [0, 1, 0], [-np.sin(c), 0, np.cos(c)]])
    return rz @ rx @ ry


def frame(a, b):
    """Hệ trục có cột đầu là a, cột hai là phần của b vuông góc với a."""
    a = unit(a)
    b = np.asarray(b, float) - a * np.dot(a, b)
    if np.linalg.norm(b) < 1e-4:
        b = np.cross(a, V(.31, .57, .76))
    b = unit(b)
    return np.stack([a, b, np.cross(a, b)], 1)


class Rig:
    def __init__(self, d):
        """Đặt khớp theo hồ sơ đo."""
        sh, wr, ha = d["tay"]["vai"], d["tay"]["co_tay"], d["tay"]["ban_tay"]
        leg = d["chan"][0][1]
        hip, knee, ankle = d["dai"][0] - .020, .168, d["co_giay"] - .006
        waist, neck = d["dai"][1] + .005, d["co"] + .005
        b = {"hong": (None, (0, 0, hip), (0, 0, waist)), "nguc": ("hong", (0, 0, waist), (0, 0, neck)), "dau": ("nguc", (0, 0, neck), (0, 0, 1))}
        for s, k in (("_T", 1), ("_P", -1)):
            p = lambda q: (k * q[0], 0, q[1])
            el = [(sh[0] + wr[0]) / 2, (sh[1] + wr[1]) / 2]
            b["tay_tren" + s] = ("nguc", p(sh), p(el))
            b["tay_duoi" + s] = ("tay_tren" + s, p(el), p(wr))
            b["ban_tay" + s] = ("tay_duoi" + s, p(wr), p(ha))
            b["dui" + s] = ("hong", (k * leg, 0, hip), (k * leg, 0, knee))
            b["cang" + s] = ("dui" + s, (k * leg, 0, knee), (k * leg, 0, ankle))
            b["ban_chan" + s] = ("cang" + s, (k * leg, 0, ankle), (k * leg, -.07, .012))
        self.bones = {n: (par, V(*h), V(*t)) for n, (par, h, t) in b.items()}
        self.head = {n: v[1] for n, v in self.bones.items()}
        self.grip = {s: V(k * ha[0], 0, ha[1]) for s, k in (("_T", 1), ("_P", -1))}
        self.rest = {s: V(*(self.grip[s])) for s in ("_T", "_P")}

    def _at(self, R, P, bone, x):
        return R[bone] @ (np.asarray(x) - self.head[bone]) + P[bone]

    def _limb(self, R, P, up, low, target, pole, rest_pole):
        """Hai khúc duỗi tới đích, khuỷu hướng theo pole."""
        par = self.bones[up][0]
        a = self._at(R, P, par, self.head[up])
        h1, h2, t2 = self.head[up], self.head[low], self.bones[low][2]
        d1, d2 = h2 - h1, t2 - h2
        l1, l2 = np.linalg.norm(d1), np.linalg.norm(d2)
        u = target - a
        dist = np.clip(np.linalg.norm(u), abs(l1 - l2) + 1e-3, (l1 + l2) * .9985)
        u = unit(u)
        x = (l1**2 + dist**2 - l2**2) / (2 * dist)
        q = frame(u, pole)[:, 1]
        mid = a + u * x + q * np.sqrt(max(l1**2 - x**2, 0))
        end = a + u * dist
        n = np.cross(u, q)
        n0 = np.cross(unit(d1), frame(d1, rest_pole)[:, 1])
        R[up] = frame(mid - a, n) @ frame(d1, n0).T
        R[low] = frame(end - mid, n) @ frame(d2, n0).T
        P[up], P[low] = a, mid
        return unit(end - mid)

    def solve(self, c):
        """Từ bộ điều khiển c ra ma trận xoay và vị trí khớp của cả 15 xương."""
        R, P = {}, {}
        spin = rot(0, c.get("xoay", 0))
        lift = V(0, 0, c.get("nhay", 0))
        to = lambda p: spin @ np.asarray(p, float) + lift
        R["hong"] = spin @ rot(*c.get("hong_xoay", (0, 0, 0)))
        P["hong"] = spin @ (self.head["hong"] * [0, 0, 1] + np.asarray(c.get("hong", (0, 0, 0)), float)) + lift
        R["nguc"] = R["hong"] @ rot(*c.get("nguc", (0, 0, 0)))
        P["nguc"] = self._at(R, P, "hong", self.head["nguc"])
        R["dau"] = R["nguc"] @ rot(*c.get("dau", (0, 0, 0)))
        P["dau"] = self._at(R, P, "nguc", self.head["dau"])
        for s, k in (("_T", 1), ("_P", -1)):
            foot = c.get("chan" + s, (k * self.head["dui_T"][0], 0, 0, 0, 0))      # x, y, cao, xoay, gập
            Rf = spin @ rot(foot[4], foot[3])
            ankle = to(foot[:3]) + Rf @ (V(0, 0, self.head["ban_chan" + s][2]))
            self._limb(R, P, "dui" + s, "cang" + s, ankle, spin @ rot(0, foot[3]) @ V(k * .12, -1, 0), FWD)
            R["ban_chan" + s], P["ban_chan" + s] = Rf, self._at(R, P, "cang" + s, self.head["ban_chan" + s])
        # Tay phải cầm gậy, tay trái đặt lên gậy hoặc để tự do
        staff = unit(spin @ np.asarray(c["gay"], float))
        self._hand(R, P, "_P", to(c["tay_P"]), staff, spin @ np.asarray(c.get("khuyu_P", (-.5, .6, -.5)), float))
        hold = self._at(R, P, "ban_tay_P", self.grip["_P"])
        w = float(c.get("bam", 0))                                                   # 1 = tay trái bám gậy
        free, along = to(c["tay_T"]), hold + staff * c.get("bam_o", -.18)
        g = unit(spin @ np.asarray(c.get("huong_T", FWD), float) * (1 - w) + staff * w)
        finger = spin @ np.asarray(c["ngon_T"], float) * (1 - w) if "ngon_T" in c and w < 1 else None
        self._hand(R, P, "_T", free * (1 - w) + along * w, g, spin @ np.asarray(c.get("khuyu_T", (.5, .6, -.5)), float), finger, 1 - w)
        return R, P

    def _hand(self, R, P, s, target, axis, pole, finger=None, bend=0):
        """Đưa tâm bàn tay tới đích, trục nắm trùng với axis. finger: hướng ngón tay khi gập cổ tay."""
        arm = unit(self.head["ban_tay" + s] - self.head["tay_tren" + s])
        reach = np.linalg.norm(self.grip[s] - self.head["ban_tay" + s])
        par = self._at(R, P, "nguc", self.head["tay_tren" + s])
        fore = unit(target - par)
        for _ in range(4):                                                           # cổ tay lùi lại một đoạn bằng bàn tay
            aim = fore if finger is None else fore * (1 - bend) + unit(finger) * bend
            f = frame(axis, aim)[:, 1]
            fore = self._limb(R, P, "tay_tren" + s, "tay_duoi" + s, target - f * reach, pole, V(0, 1, 0))
        R["ban_tay" + s] = frame(axis, aim) @ frame(FWD, arm).T
        P["ban_tay" + s] = self._at(R, P, "tay_duoi" + s, self.head["ban_tay" + s])

    def skin(self, R, P, verts, weights):
        """Kéo lưới theo xương (dùng để nướng tư thế đệ tử và để soi lưới)."""
        v = np.asarray(verts, float)
        out = np.zeros_like(v)
        for b in self.bones:
            w = np.array([q.get(b, 0.0) for q in weights])[:, None]
            if w.any():
                out += w * ((v - self.head[b]) @ R[b].T + P[b])
        return out
