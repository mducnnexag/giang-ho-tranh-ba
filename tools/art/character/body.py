"""B3, phần hình học: dựng lưới nhân vật từ hồ sơ đo. Chỉ dùng numpy và BVH của Blender để dán chi tiết lên mặt."""
import bpy  # noqa: F401  phải nạp trước thì mới có mathutils
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from mesh_kit import Kit, linear, section, smooth

STAFF = (-.365, .945)      # hai đầu gậy tính từ chỗ tay phải nắm


class Body:
    """Các con số và hàm dùng chung cho mọi mức chi tiết."""

    def __init__(self, d, tint=False):
        self.d = d
        self.head = np.array(d["dau"])[::-1]
        self.torso = np.array(d["than"])[::-1]
        self.legs = np.array(d["chan"])[::-1]
        m = {k: linear(v) for k, v in d["mau"].items()}
        self.skin, self.trim, self.belt, self.white, self.ink = (m[k] for k in ("da", "ca_sa", "dai", "vai", "muc"))
        self.robe = np.ones(3) if tint else m["ao"]      # trắng thuần = phần sẽ nhuộm màu phái
        self.gold = m.get("vang", linear("#ecb848"))
        self.wood = m.get("hat", linear("#865428"))
        self.cheek = m.get("ma", self.skin)
        self.bead = m[d["hat_mau"]] if d["hat_mau"] else self.wood
        self.kit = Kit()

    def at(self, prof, z):
        return [float(np.interp(z, prof[:, 0], prof[:, i])) for i in (1, 2, 3)]

    def head_ring(self, z, seg, grow=0, turn=0):
        h, f, b = self.at(self.head, z)
        return [(*section(a, h + grow, f + grow, b + grow, 2.12), z) for a in 2 * np.pi * (np.arange(seg) + turn) / seg]

    def torso_at(self, a, z, grow=0):
        h, f, b = self.at(self.torso, z)
        return (*section(a, h + grow, f + grow, b + grow, 2.2), z)

    def torso_ring(self, z, seg, grow=0, pleat=0, turn=0):
        out = []
        for i in range(seg):
            g = grow + (pleat if i % 2 else -pleat)
            out.append(self.torso_at(2 * np.pi * (i + turn) / seg, z, g))
        return out

    def skirt_w(self, p):
        """Tà áo bám hông, càng xuống gấu càng đi theo hai đùi."""
        hip, hem = self.d["dai"][0], self.d["gau"]
        k = .82 * float(smooth(hip, hem, p[2]))
        s = float(smooth(-.11, .11, p[0]))
        return {"hong": 1 - k, "dui_T": k * s, "dui_P": k * (1 - s)}

    def bvh(self):
        k = self.kit
        return BVHTree.FromPolygons([Vector(p) for p in k.v], k.f)


def put(tree, x, z, off=.004, start=(-2, 1)):
    """Bắn tia từ trước mặt vào, trả về điểm chạm nhô ra một chút và pháp tuyến."""
    hit, n, _, _ = tree.ray_cast(Vector((x, start[0], z)), Vector((0, start[1], 0)))
    if hit is None:
        hit, n, _, _ = tree.find_nearest(Vector((x, start[0] * .2, z)))
    if n.y * start[1] > 0:
        n = -n
    return np.array(hit) + np.array(n) * off, np.array(n)


def oval2d(x, z, rx, rz, n, deg=0):
    a = 2 * np.pi * np.arange(n) / n
    c, s = np.cos(np.radians(deg)), np.sin(np.radians(deg))
    u, v = rx * np.cos(a), rz * np.sin(a)
    return [(x + p * c - q * s, z + p * s + q * c) for p, q in zip(u, v)]


def decal(kit, tree, pts, color, weight, off=.004, limb=(0, 0), center=True):
    """Dán một mảng phẳng ôm theo bề mặt."""
    v = [put(tree, x, z, off)[0] for x, z in pts]
    ids = kit.verts(v, weight, limb)
    if center and len(pts) > 4:
        cx, cz = np.mean(pts, 0)
        kit.fan(ids, kit.verts([put(tree, cx, cz, off)[0]], weight, limb)[0], color, soft=True)
    else:
        kit.face(ids, color)


def disc(kit, tree, x, z, r, n, color, weight, off=.003):
    """Chấm tròn áp lên da đầu, tròn đều dù mặt dốc."""
    c, nor = put(tree, x, z, 0)
    u = np.cross(nor, (0, 0, 1.)); u /= np.linalg.norm(u); w = np.cross(u, nor)
    pts = []
    for a in 2 * np.pi * np.arange(n) / n:
        q, m, _, _ = tree.find_nearest(Vector(c + r * (u * np.cos(a) + w * np.sin(a))))
        pts.append(np.array(q) + nor * off)
    ids = kit.verts(pts, weight)
    if n > 4:
        kit.fan(ids, kit.verts([c + nor * off], weight)[0], color)
    else:
        kit.face(ids, color)


# ---------------------------------------------------------------- Hiệp khách

def hero(d, fine=1):
    """Bản có xương, tối đa 3.000 tam giác. fine = 2 cho lưới mịn gấp đôi, chỉ dùng để vẽ chân dung."""
    b = Body(d)
    k = b.kit
    seg = 16 * fine
    # Đầu
    zs = [.984, .952, .905, .845, .775, .705, .640, .592, .565]
    if fine > 1:
        zs = [.776 + .218 * np.cos(np.pi * t) for t in np.linspace(.05, .98, 22)]
    k.loft([b.head_ring(z, seg) for z in zs], b.skin, "dau", top=(0, 0, .998), bottom=(0, .0, .553))
    skull = b.bvh()
    ex, ez, ew, eh = d["tai"]
    for s in (1, -1):
        cx = s * (abs(ex) - .014)
        k.ball((cx, .012, ez), [(s * .034, .010, 0), (0, .036, .006), (s * .006, .010, eh)], b.skin, "dau", 8 * fine, 5 * fine)
        k.ball((cx - s * .006, -.006, ez - eh * .72), (.017, .019, .024), b.skin, "dau", 6 * fine, 4 * fine)   # dái tai dài
        pts = [(cx + s * (.010 + x), -.027 + .012 * abs(q), ez + q * eh) for x, q in ((-.010, .55), (.008, .50), (.012, .05), (.004, -.45), (-.010, -.35))]
        k.face(k.verts(pts, "dau")[::s], b.skin * .62)
    nx, nz, nw, nh = d["mui"][0] if d["mui"] else (0, .68, .01, .018)
    p, _ = put(skull, 0, nz, 0)
    k.ball(p + (0, .002, 0), (.017, .019, .015), b.skin, "dau", 6 * fine, 4 * fine)
    for x, z, w, h in d["mat"]:
        s = np.sign(x)
        decal(k, skull, oval2d(x, z, w, h, 12 * fine), b.ink, "dau", .0035)
        decal(k, skull, oval2d(x + .008, z + h * .40, w * .36, h * .33, 6 * fine), linear("#fbfaf2"), "dau", .0065)
        decal(k, skull, oval2d(x - .006, z - h * .45, w * .20, h * .18, 5), linear("#b9b2b8"), "dau", .0065)
    for x, z, w, th, slope in d["may"]:                      # mày cong, đầu dày đuôi nhọn
        s = np.sign(x)
        us = np.linspace(-1, 1, 4 * fine)
        line = [z + slope * u * w + .010 * (.45 - u * u) for u in us]
        fat = [th * 1.15 * (1.0 - .30 * max(u, 0) - .25 * (u < -.9)) for u in us]
        a, c = (k.verts([put(skull, x + s * (u * w - .05 * w * g), m + g * t, off)[0] for u, m, t in zip(us, line, fat)], "dau") for g, off in ((-1, .006), (1, .009)))
        k.strip(a, c, b.ink, closed=False)
    for x, z, w, h in d["ma"]:
        decal(k, skull, oval2d(x, z, w, h, 10 * fine), b.cheek * .55 + b.skin * .45, "dau", .003)
    if d["mieng"]:
        x, z, w, h = d["mieng"]
        xs = np.linspace(-1, 1, 5)
        a = k.verts([put(skull, x + u * w * .9, z - .004 + .011 * u * u, .004)[0] for u in xs], "dau")
        c = k.verts([put(skull, x + u * w * .9, z + .004 + .009 * u * u, .004)[0] for u in xs], "dau")
        k.strip(a, c, linear("#7a3a30"), closed=False)
    for x, z, w, h in d["cham_gioi"]:
        disc(k, skull, x * 1.05, z, .0125, 6 * fine, linear("#8a4a34"), "dau")

    neck = d["co"]
    k.loft([[(.060 * np.cos(a), -.058 * np.sin(a), z) for a in 2 * np.pi * np.arange(10) / 10] for z in (.585, .525)], b.skin * .8, lambda p: {"dau": 1 if p[2] > .56 else 0, "nguc": 0 if p[2] > .56 else 1})

    # Thân áo và tà áo xếp nếp
    belt_lo, belt_hi, hem = *d["dai"], d["gau"]
    ts = 20 * fine
    trim_top = hem + max(d["vien_gau"], .014) + .010
    up = [neck, .527, .497, .455, .405, belt_hi - .004]
    down = [belt_lo + .004, .262, .215, trim_top, hem]
    rings = [b.torso_ring(z, ts) for z in up]
    rings[0] = b.torso_ring(neck, ts, -.018)
    waist = lambda p: {"nguc": float(smooth(belt_hi - .012, belt_hi + .05, p[2])), "hong": 1 - float(smooth(belt_hi - .012, belt_hi + .05, p[2]))}
    k.loft(rings, b.robe, waist)
    pleat = {down[1]: .004, down[2]: .009, trim_top: .012, hem: .013}
    k.loft([b.torso_ring(z, ts, pleat=pleat.get(z, 0)) for z in down], [b.robe] * 3 + [b.trim], b.skirt_w)
    cloth = b.bvh()

    # Cà sa vắt vai trái, viền vàng
    if d["ca_sa"]:
        col = 2 * np.pi * np.arange(ts) / ts
        ang = np.degrees(np.minimum(col, 2 * np.pi - col))
        hi = np.interp(ang, [0, 62, 78, 92, 118, 180], [neck - .004, neck - .004, .545, .508, .460, .425])
        lo = np.interp(ang, [0, 40, 66, 180], [.446, .392, belt_hi - .012, belt_hi - .012])
        # Sau lưng mép trên chạy thẳng từ vai xuống hông
        hi = np.where(np.sin(col) < -.01, np.interp(ang, [0, 58, 90, 180], [neck - .004, neck - .004, .528, .425]), hi)
        row = lambda t, g: [b.torso_at(a, l + (h - l) * t, g) for a, l, h in zip(col, lo, hi)]
        k.loft([row(1, .012), row(.74, .014), row(.42, .014), row(0, .012)], b.trim, waist)
        edge = lambda base, dz, g: [b.torso_at(a, z + dz, g) for a, z in zip(col, base)]
        k.loft([edge(hi, .002, .010), edge(hi, -.005, .018), edge(hi, -.012, .014)], b.gold * .8, waist)
        keep = [i for i in range(ts) if ang[i] < 70 and ang[(i + 1) % ts] < 70]
        A, B = (k.verts(edge(lo, dz, g), waist) for dz, g in ((.009, .016), (-.002, .018)))
        for i in keep:
            j = (i + 1) % ts
            k.face((A[i], A[j], B[j], B[i]), b.gold * .8)
    else:
        cross_collar(b, cloth)

    # Đai lưng, nút thắt và hai dải buông
    mid = (belt_lo + belt_hi) / 2
    k.loft([b.torso_ring(belt_hi + .006, ts, -.002), b.torso_ring(mid + .012, ts, .017), b.torso_ring(mid - .012, ts, .017), b.torso_ring(belt_lo - .004, ts, .012)],
           [b.belt, b.belt * 1.5, b.belt], "hong")
    front = b.bvh()
    kx, kz = .050, mid - .002
    p, _ = put(front, kx, kz, .004)
    k.ball(p, (.027, .020, .024), b.belt * 1.35, "hong", 8, 4)
    for s, (dx, L) in ((1, (.036, .125)), (-1, (-.020, .110))):
        path = []
        for t in (0, .35, .7, 1):
            q, _ = put(front, kx + dx * t, kz - .012 - L * t, .010 + .004 * (s > 0))
            path.append(q)
        k.tube(path, [(.010, .006), (.014, .007), (.016, .007), (.015, .006)], (1, 0, 0), 4, b.belt * 1.35, b.skirt_w, bottom=path[-1] + (0, 0, -.006), turn=.5)

    # Tràng hạt: nửa trước theo ảnh, nửa sau vòng qua gáy
    front = b.bvh()
    r = float(np.median([q[2] for q in d["hat"]])) * 1.38
    bead = lambda c: k.bead(c, r, b.bead, "nguc") if fine == 1 else k.ball(c, (r, r, r), b.bead, "nguc", 12, 8)
    for x, z, w, h in d["hat"]:
        p, _ = put(front, x, z, r * .55)
        bead(p)
    x0 = max(q[0] for q in d["hat"])
    n = 8
    for i in range(1, n):
        a = -np.pi * i / n
        x, y = x0 * np.cos(a) * (1 + .06 * abs(np.sin(a))), .100 * abs(np.sin(a)) - .02 * abs(np.cos(a))
        hit, _, _, _ = front.ray_cast(Vector((x, y, .56)), Vector((0, 0, -1)))
        z = hit.z + r * .55 if hit else .51
        bead((x, y, min(z, .545)))

    for s, suf in ((1, "_T"), (-1, "_P")):
        arm(b, s, suf, 10 * fine, [0, .10, .28, .42, .5, .58, .74, .90, 1.0])
        leg(b, s, suf)
    hands(b, fine)
    staff(b, 7 * fine, "ban_tay_P", .0165)
    return k


def cross_collar(b, tree, soft=True, limb=(0, 0), steps=5):
    """Cổ áo chéo hai vạt."""
    top, low = b.d["co"] - .006, b.d["dai"][1] - .004
    for s in (1, -1):
        x0, x1, w = s * .052, -s * .016, .019
        zs = np.linspace(top, low, steps)
        A = b.kit.verts([put(tree, x0 + (x1 - x0) * t - w, z, .005 + .003 * (s > 0))[0] for t, z in zip(np.linspace(0, 1, steps), zs)], "nguc", limb)
        B = b.kit.verts([put(tree, x0 + (x1 - x0) * t + w, z, .005 + .003 * (s > 0))[0] for t, z in zip(np.linspace(0, 1, steps), zs)], "nguc", limb)
        b.kit.strip(A, B, b.trim, closed=False, soft=soft)


def arm_axis(b, s):
    t = b.d["tay"]
    a, c, h = (np.array([s * q[0], 0, q[1]]) for q in (t["vai"], t["co_tay"], t["ban_tay"]))
    return a, c, h


def arm_w(suf, t):
    """Trọng số theo vị trí t dọc cánh tay: 0 = vai, 0.5 = khuỷu, 1 = cổ tay."""
    e = float(smooth(.36, .64, t))
    c = .55 * (1 - float(smooth(-.08, .12, t)))
    return {"nguc": c, "tay_tren" + suf: (1 - c) * (1 - e), "tay_duoi" + suf: (1 - c) * e}


def arm(b, s, suf, seg, ts):
    a, c, h = arm_axis(b, s)
    u = (c - a) / np.linalg.norm(c - a)
    up = np.array([-u[2] * s, 0, u[0] * s])                  # hướng lên, vuông góc với cánh tay
    prof = np.array(b.d["tay"]["ong_tay"])
    w = lambda p: arm_w(suf, float(np.dot(np.array(p) - a, u) / np.linalg.norm(c - a)))
    path = [a + (c - a) * t for t in ts]
    rad = [(r * .97, r * .80) for r in np.interp(ts, prof[:, 0], prof[:, 1])]
    rad[0] = (.026, .024)
    cuff = ts.index(.90)
    k = b.kit
    ids = k.tube(path, rad, up, seg, [b.trim if i >= cuff else b.robe for i in range(len(ts) - 1)], w, top=a - u * .012)
    # Miệng tay áo rộng: gấp vào trong rồi khép lại quanh cổ tay
    R = rad[-1]
    inner = k.tube([c - u * .002, c - u * .045], [(R[0] * .93, R[1] * .93), (.030, .030)], up, seg, b.robe * .30, w)
    k.strip(ids[-1], inner[0], b.trim * .8)
    k.tube([c - u * .05, c + u * .02], [.027, .025], up, 7, b.skin * .92, lambda p: {"tay_duoi" + suf: 1})


def hands(b, fine=1):
    """Tay phải nắm gậy, tay trái xòe để đứng thế đơn chưởng."""
    k = b.kit
    r = b.d["tay"]["r_ban_tay"] * 1.12
    fwd = np.array([0, -1., 0])
    for s, suf in ((1, "_T"), (-1, "_P")):
        a, c, h = arm_axis(b, s)
        u = (c - a) / np.linalg.norm(c - a)
        n = np.array([-u[2] * s, 0, u[0] * s])               # mu bàn tay hướng ra ngoài
        bone = "ban_tay" + suf
        if s < 0:
            k.ball(h, [n * r * .95, fwd * -r, u * r * -1.0], b.skin, bone, 8 * fine, 5 * fine)
            k.ball(h + fwd * r * .62 - u * r * .10 - n * r * .66, [n * r * .40, fwd * -r * .42, u * r * -.60], b.skin, bone, 6 * fine, 3 * fine)
        else:
            k.ball(h + u * r * .15, [n * r * .50, fwd * -r * .98, u * r * -1.35], b.skin, bone, 8 * fine, 5 * fine)
            k.ball(h + fwd * r * .92 - u * r * .25 - n * r * .25, [n * r * .36, (fwd * .75 - u * .5) * -r * .42, (u * .8 + fwd * .55) * r * -.68], b.skin, bone, 6 * fine, 3 * fine)


def leg(b, s, suf):
    k, d = b.kit, b.d
    top = d["co_giay"]
    x = float(np.interp(.1, b.legs[:, 0], b.legs[:, 1])) * s
    wt = lambda p: {"dui" + suf: float(smooth(.150, .195, p[2])), "cang" + suf: (1 - float(smooth(.150, .195, p[2]))) * float(smooth(.052, .075, p[2])), "ban_chan" + suf: 1 - float(smooth(.052, .075, p[2]))}
    hw = lambda z: self_leg(b, z)
    ring = lambda z, g=0: [(x + (hw(z)[1] + g) * np.cos(a), -(hw(z)[1] + g) * np.sin(a), z) for a in 2 * np.pi * np.arange(10) / 10]
    # Quần trong tà áo, rồi xà cạp trắng quấn từng vòng
    k.loft([[(x + r * np.cos(a), -r * np.sin(a), z) for a in 2 * np.pi * np.arange(10) / 10] for z, r in ((.265, .036), (.20, .042), (.158, .047))], b.robe * .45, wt)
    zs = np.linspace(.158, top - .004, 4)
    for i in range(3):
        k.loft([ring(zs[i], .001), ring(zs[i + 1], .003)], b.white * (.96 if i % 2 else .80), wt)
    # Giày: chồng các vòng theo bề ngang ở ảnh trước và bề dài ở ảnh nghiêng
    rings = []
    for z, g in ((top + .004, .002), (.052, .002), (.036, 0), (.022, 0), (.021, .004), (.0, .002)):
        cx, w, f, r = self_leg(b, z)
        rings.append([(x + sx, y, z) for sx, y in (section(a, w + g, f + g, r + g, 2.4) for a in 2 * np.pi * np.arange(10) / 10)])
    sole = linear("#b9b4aa")
    k.loft(rings, [b.ink * 1.6, b.ink * 1.6, b.ink * 1.6, sole, sole], "ban_chan" + suf)


def self_leg(b, z):
    return [float(np.interp(z, b.legs[:, 0], b.legs[:, i])) for i in (1, 2, 3, 4)]


def staff(b, seg, bone, r, limb=(0, 0), detail=True, soft=True):
    """Gậy nằm dọc theo trục nắm của tay phải (lúc nghỉ chĩa ra trước)."""
    _, _, h = arm_axis(b, -1)
    a, c = STAFF
    k = b.kit
    at = lambda t: h + np.array([0, -t, 0])
    if detail:
        ts = [a, a + .012, a + .10, a + .105, a + .125, a + .13, c - .13, c - .125, c - .105, c - .10, c - .012, c]
        rs = [r * .8, r * 1.35, r * 1.35, r * 1.7, r * 1.7, r, r, r * 1.7, r * 1.7, r * 1.35, r * 1.35, r * .8]
        cs = [b.gold] * 5 + [b.wood * .8] + [b.gold] * 5
    else:
        ts, rs = [a, a + .13, c - .13, c], [r * 1.15, r, r, r * 1.15]
        cs = [b.gold, b.wood * .8, b.gold]
    k.tube([at(t) for t in ts], rs, (1, 0, 0), seg, cs, bone, limb=limb, top=at(ts[0]) if detail else None, bottom=at(ts[-1]) if detail else None, soft=soft, extra=True)


# ---------------------------------------------------------------- Đệ tử, không xương

LEG, ARM_T, ARM_P = .62, .50, .10     # biên độ vung (radian): chân, tay trái, tay cầm gậy


def disciple(d):
    """Bản gần, tối đa 300 tam giác."""
    b = Body(d, tint=True)
    k = b.kit
    sh, hip = d["tay"]["vai"][1], d["dai"][0] - .02
    seg = 8
    k.loft([b.head_ring(z, seg, .005) for z in (.955, .825, .640, .545)], b.skin, "dau", top=(0, .005, 1.0))
    skull = b.bvh()
    ex, ez, ew, eh = d["tai"]
    for s in (1, -1):                                        # tai: miếng mỏng hơi xoay ra trước
        o, i = abs(ex) + .032, abs(ex) - .050
        q = [(i, .015, eh * .70), (o - .022, .030, eh * 1.0), (o, .034, eh * .40), (o - .012, .028, -eh * .55), (i + .008, .015, -eh * 1.15)]
        k.face(k.verts([(s * x, y, ez + z) for x, y, z in q], "dau")[::s], b.skin * .93, soft=False)
    for x, z, w, h in d["mat"]:                              # mắt to tròn, có đốm sáng
        w, h = w * 1.12, h * 1.12
        decal(k, skull, [(x + w * p, z + h * q) for p, q in ((-.95, .35), (-.90, -.50), (-.25, -1), (.60, -.85), (.98, .10), (.35, 1), (-.45, .95))], b.ink, "dau", .006, center=False)
        decal(k, skull, [(x + w * p, z + h * q) for p, q in ((-.05, .30), (.62, .25), (.25, .80))], linear("#fbfaf2"), "dau", .011)
    for x, z, w, th, slope in d["may"]:
        s = np.sign(x)
        decal(k, skull, [(x + s * u * w, z + .010 + (slope - .16) * u * w + q * th) for u, q in ((-1, -1.1), (1, -.9), (.95, .9), (-.92, 1.3))], b.ink, "dau", .006)
    if d["mieng"]:                                           # miệng cười: hai mảnh chụm giữa
        x, z, w, h = d["mieng"]
        p = [put(skull, x + u * w, z + q, .005)[0] for u, q in ((-1.05, .008), (0, -.010), (1.05, .008), (0, .001))]
        i = k.verts(p, "dau")
        k.face((i[0], i[1], i[3]), linear("#7a3a30")); k.face((i[1], i[2], i[3]), linear("#7a3a30"))
    for x, z, w, h in d["cham_gioi"]:
        disc(k, skull, x * 1.25, z - .008, .0165, 4, linear("#8a4a34"), "dau", .006)

    lo, hi, hem = *d["dai"], d["gau"]
    skirt = lambda p: ((1 if p[0] > .02 else -1 if p[0] < -.02 else 0) * LEG * .30 * float(smooth(hip, hem, p[2])), hip)
    k.loft([b.torso_ring(d["co"] + .004, seg, -.035), b.torso_ring(.485, seg), b.torso_ring(hi, seg, .002)], b.robe, "nguc", soft=False)
    k.loft([b.torso_ring(hi + .010, seg, .001), b.torso_ring(lo - .004, seg, .017)], b.belt * 1.25, "hong", soft=False)
    k.loft([b.torso_ring(lo, seg, .004), b.torso_ring(hem + .030, seg, .004), b.torso_ring(hem, seg, .008)], [b.robe, b.trim], b.skirt_w, limb=skirt, soft=False)
    front = b.bvh()
    for s in (1, -1):                                        # cổ áo chéo
        zs, xs = (.486, hi + .008), (s * .048, s * .017)
        q = [put(front, x + e, z, .004 + .003 * (s > 0))[0] for z, x in zip(zs, xs) for e in (-.017, .017)]
        k.face([k.verts(q, "nguc")[i] for i in (0, 1, 3, 2)], b.trim, soft=False)
    # Tràng hạt: mỗi hạt là một chóp bốn mặt
    front = b.bvh()
    xs, zs = np.array([[q[0], q[1]] for q in d["hat"]]).T
    r = .028
    for t in np.linspace(.2, len(xs) - 1.2, 7):
        c, n = put(front, float(np.interp(t, range(len(xs)), xs)), float(np.interp(t, range(len(xs)), zs)), .002)
        q = k.verts([c + (-r, 0, 0), c + (0, 0, -r), c + (r, 0, 0), c + (0, 0, r)], "nguc")
        k.fan(q, k.verts([c + n * r], "nguc")[0], b.bead, soft=False)

    for s, suf, amp in ((1, "_T", -ARM_T), (-1, "_P", ARM_P)):
        a, c, h = arm_axis(b, s)
        u = (c - a) / np.linalg.norm(c - a)
        up = np.array([-u[2] * s, 0, u[0] * s])
        prof = dict(d["tay"]["ong_tay"])
        lm = (amp, sh)
        w = lambda p: {k_: v for k_, v in arm_w(suf, float(np.dot(np.array(p) - a, u) / np.linalg.norm(c - a))).items() if k_ != "nguc"}
        k.tube([a - u * .01, a + (c - a) * .84, c], [(.056, .046), (prof[.8] * 1.36, prof[.8] * 1.05), (prof[1.0] * 1.36, prof[1.0] * 1.08)], up, 4, [b.robe, b.trim], w, limb=lm, soft=False, turn=.5)
        r = d["tay"]["r_ban_tay"] * 1.12
        k.tube([h - u * r * 1.2, h + u * r * 1.0], [(r * 1.25, r * 1.15), (r * 1.0, r * .95)], up, 4, b.skin, "ban_tay" + suf, limb=lm, soft=False, turn=.5)
        if s < 0:                                            # đầu bàn tay trái chúc xuống đất, không ai thấy
            k.face([len(k.v) - 4 + i for i in range(4)], b.skin, soft=False)
        # chân
        x, wd, _, _ = self_leg(b, .10)
        x *= s
        lm = (s * LEG, hip)
        leg_w = "dui" + suf
        k.tube([(x, 0, .20), (x, 0, .050)], [(.054, .068), (.052, .066)], (1, 0, 0), 3, b.white, leg_w, limb=lm, soft=False, turn=.75)
        _, w0, f, bk = self_leg(b, .02)
        z1 = d["co_giay"]
        base = k.verts([(x - s * w0 * .9, -f, 0), (x + s * w0 * .9, -f, 0), (x + s * w0, bk, 0), (x - s * w0, bk, 0)], leg_w, lm)
        top = k.verts([(x - s * w0 * .8, -f * .55, z1 * .95), (x + s * w0 * .8, -f * .55, z1 * .95), (x + s * w0 * .9, bk * .9, z1), (x - s * w0 * .9, bk * .9, z1)], leg_w, lm)
        k.strip(top, base, b.ink * 1.5, soft=False)
    staff(b, 3, "ban_tay_P", .0175, limb=(ARM_P, sh), detail=False, soft=False)
    return k


def disciple_lite(d):
    """Bản nhẹ, tối đa 80 tam giác: chỉ giữ những mảng màu còn thấy được từ xa."""
    b = Body(d, tint=True)
    k = b.kit
    sh, hip = d["tay"]["vai"][1], d["dai"][0] - .02
    k.loft([b.head_ring(z, 6) for z in (.93, .76, .575)], b.skin, "dau", top=(0, 0, 1.0))
    lo, hi, hem = *d["dai"], d["gau"]
    k.loft([b.torso_ring(.545, 5, -.03, turn=.25), b.torso_ring(.474, 5, .012, turn=.25)], b.bead * .9, "nguc", soft=False)
    k.loft([b.torso_ring(z, 5, g, turn=.25) for z, g in ((.478, .005), (hi, .006), (lo, .008), (hem - .01, .012))], [b.robe, b.belt * 1.2, b.robe], "hong", soft=False)
    for s, suf, amp in ((1, "_T", -ARM_T), (-1, "_P", ARM_P)):
        a, c, h = arm_axis(b, s)
        u = (c - a) / np.linalg.norm(c - a)
        up = np.array([-u[2] * s, 0, u[0] * s])
        r = d["tay"]["ong_tay"][-1][1]
        lm = (amp, sh)
        w = lambda p: {k_: v for k_, v in arm_w(suf, float(np.dot(np.array(p) - a, u) / np.linalg.norm(c - a))).items() if k_ != "nguc"}
        q = k.verts([a + up * .03, a - up * .03, c + up * r - (0, r * .5, 0), c - up * r], w, lm)
        k.face((q[0], q[1], q[3], q[2])[::s], b.robe, soft=False)
        x, wd, f, bk = self_leg(b, .02)
        x *= s
        lm = (s * LEG, hip)
        k.face(k.verts([(x - wd * 1.2, -.05, 0), (x + wd * 1.2, -.05, 0), (x, -.03, .24)], "dui" + suf, lm), b.ink * 2, soft=False)
    _, _, h = arm_axis(b, -1)
    r, (a, c) = .019, STAFF
    lm = (ARM_P, sh)
    for v in ((r, 0, 0), (0, 0, r)):
        v = np.array(v)
        q = [h + np.array([0, -a, 0]) - v, h + np.array([0, -a, 0]) + v, h + np.array([0, -c, 0]) + v, h + np.array([0, -c, 0]) - v]
        k.face(k.verts(q, "ban_tay_P", lm), b.wood * .8, soft=False, extra=True)
    return k
