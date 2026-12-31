"""Kho phụ kiện dùng chung: tóc, râu, khăn (dựng theo số đo), vũ khí và đồ đeo (hình có sẵn).

Vũ khí và đồ đeo không có trong ảnh concept, nên được đánh dấu extra để bước chấm bỏ qua.
"""
import numpy as np

from mesh_kit import linear, section, smooth
from measure import ANGLES

V = lambda *a: np.array(a, float)
STEEL, STRAW, BAMBOO, LEAF = linear("#c3d3dc"), linear("#dcb768"), linear("#b98d52"), linear("#5f9a4a")
IRON, WHITE, RED = linear("#6b7480"), linear("#f2f3ee"), linear("#c2392f")


def theta(a):
    """Góc trên vòng cắt ngang (0 = bên trái, 90 độ = trước) sang góc quanh đầu (0 = trước, 180 = sau gáy)."""
    t = abs(np.degrees(a) - 90) % 360
    return min(t, 360 - t)


def head_at(b, a, z, g):
    h, f, r = b.at(b.head, z)
    return (*section(a, h + g, f + g, r + g, 2.12), z)


# ---------------------------------------------------------------- Tóc, khăn, râu: theo số đo

def hair_cap(b, seg, tops=(.950, .870), steps=3, g=.012, soft=True, color=None):
    """Mái tóc hoặc mũ trùm: từ đỉnh đầu xuống tới mép đo được ở từng góc."""
    k, edge = b.kit, b.d["mep_toc"]
    ang = 2 * np.pi * np.arange(seg) / seg
    low = [float(np.interp(theta(a), ANGLES, edge)) for a in ang]
    rings = [[head_at(b, a, z, g) for a in ang] for z in tops]
    for t in np.linspace(0, 1, steps + 1)[1:]:
        rings.append([head_at(b, a, tops[-1] + (e - tops[-1]) * t, g + (.006 if t == 1 else .002)) for a, e in zip(ang, low)])
    k.loft(rings, color or (lambda i: b.hair * (1 if i % 3 else .86)), "dau", top=(0, 0, b.head[-1, 0] + g * .6), soft=soft)


def veil(b, seg, steps=2, g=.010, soft=True):
    """Khăn che nửa mặt, hai bên giấu dưới mũ trùm."""
    k = b.kit
    ang = 2 * np.pi * np.arange(seg) / seg
    hi = [min(float(np.interp(theta(a), ANGLES, b.d["mep_khan"])), .655) for a in ang]
    bot = b.d["co"] + .018
    rings = [[head_at(b, a, h + (bot - h) * t, g) for a, h in zip(ang, hi)] for t in np.linspace(0, 1, steps + 1)]
    k.loft(rings, b.hair * 1.25, "dau", bottom=(0, 0, bot - .004), soft=soft)


def buns(b, seg, rows, soft=True, tie=True):
    """Búi tóc. Ảnh chỉ thấy phần nhô ra, nên lùi tâm vào trong đầu cho đủ tròn."""
    k = b.kit
    for q in b.d["bui"]:
        x, y, z, rx, ry, rz = (q[n] for n in ("x", "y", "z", "rx", "ry", "rz"))
        if z > .9:
            R = max(rx, ry, rz)
            c = V(x, -y, z + rz - R)
            k.ball(c, (rx, max(ry, rx * .9), R), b.hair, "dau", seg, rows, soft=soft)
            if tie:                                          # dây buộc quanh chân búi
                top = b.head[-1, 0]
                n = V(x, -y, 0) * .35 + V(0, 0, 1); n /= np.linalg.norm(n)
                p = c - n * R * .72
                k.tube([p - n * .014, p + n * .012], [rx * .84, rx * .84], (1, 0, 0), max(6, seg), b.belt, "dau", soft=soft)
        else:
            R = max(rx, rz)
            k.ball(V(x, -y + ry - R, z), (rx, R, rz), b.hair, "dau", seg, rows, soft=soft)


def long_hair(b, seg, rows, soft=True):
    """Tóc thả sau lưng, theo mép trong và mép ngoài ở ảnh nghiêng."""
    k = b.kit
    q = np.array(b.d["xoa"], float)[::-1]
    zs = np.linspace(q[-1, 0] + .035, q[0, 0] + .012, rows)
    rings = []
    for z in zs:
        half, inner, outer = (float(np.interp(z, q[:, 0], q[:, i])) for i in (1, 2, 3))
        inner = min(inner, -.055) if z > .5 else inner
        cy, d = -(inner + outer) / 2, (inner - outer) / 2
        rings.append([(half * np.cos(a), cy - d * np.sin(a), z) for a in 2 * np.pi * np.arange(seg) / seg])
    w = lambda p: {"dau": float(smooth(.40, .58, p[2])), "nguc": (1 - float(smooth(.40, .58, p[2]))) * float(smooth(.22, .40, p[2])), "hong": (1 - float(smooth(.40, .58, p[2]))) * (1 - float(smooth(.22, .40, p[2])))}
    last = q[0]
    k.loft(rings, lambda i: b.hair * (.95 if i % 2 else .82), w, bottom=(0, -(last[2] + last[3]) / 2, last[0] - .004), soft=soft)


def band(b, seg, g=.020, soft=True, thin=False):
    """Băng đầu, thắt nút sau gáy."""
    k, q = b.kit, b.d["bang"]
    color = b.mau["bang"]
    ang = 2 * np.pi * np.arange(seg) / seg
    mid = [q["truoc"] + (q["sau"] - q["truoc"]) * theta(a) / 180 for a in ang]
    k.loft([[head_at(b, a, z + s * q["day"] * 1.25, g) for a, z in zip(ang, mid)] for s in (1, -1)], color, "dau", soft=soft)
    back = V(0, b.at(b.head, q["sau"])[2] + g, q["sau"])
    for s in (1, -1):
        if thin:
            i = k.verts([back + (0, 0, -.004), back + (s * .080, .070, -.120), back + (s * .125, .055, -.080)], "dau")
        else:
            i = k.verts([back + (0, 0, .012), back + (0, .004, -.014), back + (s * .070, .070, -.105), back + (s * .115, .055, -.080)], "dau")
        k.face(i, color, soft=False)


def beard(b, tree, put, cols, rows, off=.014, soft=True):
    k, q = b.kit, b.d["rau"]
    cot = np.array(q["cot"]); prof = np.array(sorted(q["nhin_ngang"]))
    chin = b.d["co"] + .035
    grid = []
    for x in np.linspace(cot[0, 0], cot[-1, 0], cols):
        hi, lo = (float(np.interp(x, cot[:, 0], cot[:, i])) for i in (1, 2))
        col = []
        for t in np.linspace(0, 1, rows):
            z = hi + (lo - hi) * t
            on = put(tree, x, max(z, chin), off if 0 < t else off * .5)[0]
            if z < chin:                                     # phần râu thả dưới cằm, theo mép ở ảnh nghiêng
                y = -float(np.interp(z, prof[:, 0], prof[:, 1])) * (1 - 1.6 * abs(x))
                on = V(x, min(y, on[1] * .8), z)
            elif t > 0 and "dai" == b.who["rau"]:
                on = on + (0, -.010 * t, 0)
            col.append(on)
        grid.append(k.verts(col, "dau"))
    for i, (p, r) in enumerate(zip(grid, grid[1:])):
        k.strip(p, r, b.mau["rau"] * (1 if i % 2 else .90), closed=False, soft=soft)


# ---------------------------------------------------------------- Vũ khí. Trục nắm tay phải lúc nghỉ chĩa ra trước (0, -1, 0)

def bar(k, p, q, r0, r1, seg, color, w, side=(1, 0, 0), cap=True, limb=(0, 0), soft=True, turn=0):
    p, q = V(*p), V(*q)
    k.tube([p, q], [r0, r1], side, seg, color, w, limb=limb, soft=soft, turn=turn, top=p if cap else None, bottom=q if cap else None)


def blade(k, pts, thick, color, w, spine=None):
    """Lưỡi mỏng: đa giác trong mặt phẳng dọc trục nắm, sống dày ở giữa."""
    p = [V(*q) for q in pts]
    mid = sum(p) / len(p) if spine is None else V(*spine)
    ids = k.verts(p, w)
    for s, c in ((1, 1.0), (-1, .82)):
        k.fan(ids, k.verts([mid + (s * thick, 0, 0)], w)[0], color * c, flip=s < 0, soft=False)


def weapon(b, name, h, fine, staff):
    """h: tâm bàn tay phải."""
    k, w = b.kit, "ban_tay_P"
    at = lambda t, x=0, z=0: h + V(x, -t, z)
    n = 6 * fine
    if name == "gay":
        return staff(b, 7 * fine, w, .0165)
    if name == "thien_truong":                               # thiền trượng: vòng đồng và khuyên treo
        bar(k, at(-.365), at(.76), .0155, .0155, 7 * fine, b.wood * .9, w)
        bar(k, at(-.375), at(-.27), .021, .021, 7 * fine, b.gold, w)
        for t in (.72, .76):
            k.ball(at(t), (.027, .016, .027), b.gold, w, 6 * fine, 3)
        c, m = at(.865), 10 * fine
        ring = [(c + V(0, -np.cos(a) * .100, np.sin(a) * .088 * (1 - .25 * np.cos(a)))) for a in 2 * np.pi * np.arange(m) / m]
        ids = [k.verts([p + V(.012, 0, 0), p + (c - p) * .16, p - V(.012, 0, 0), p - (c - p) * .06], w) for p in ring]
        for i in range(m):
            k.strip(ids[i], ids[(i + 1) % m], b.gold)
        k.ball(at(.975), (.018, .040, .018), b.gold, w, 5, 3)
        for s in (1, -1):
            for t in (.835, .885):
                q = at(t, 0, s * .092)
                i = k.verts([q + V(x, y, s * z) for x, y, z in ((.004, -.012, -.01), (.004, .012, -.01), (.0, .020, .036), (.0, 0, .052), (.0, -.020, .036))], w)
                k.face(i, b.gold * 1.15, soft=False)
        return
    if name == "dai_dao":                                    # đại đao cán dài
        bar(k, at(-.365), at(.50), .0155, .0155, 7 * fine, linear("#3b4a63"), w)
        bar(k, at(-.40), at(-.34), .008, .022, 6 * fine, STEEL, w)
        k.ball(at(.50), (.034, .020, .036), b.gold, w, 8 * fine, 4)
        blade(k, [at(.51, 0, -.020), at(.58, 0, -.050), at(.70, 0, -.078), at(.82, 0, -.070), at(.955, 0, .050), at(.84, 0, .040), at(.76, 0, .046), at(.73, 0, .080), at(.69, 0, .044), at(.58, 0, .030), at(.51, 0, .020)], .013, STEEL, w, at(.70, 0, -.012))
        k.tube([at(.47), at(.44, .02, -.05), at(.43, .03, -.11)], [.014, .022, .006], (1, 0, 0), 5, RED, w)
        return
    if name == "kiem":
        bar(k, at(-.070), at(.055), .0125, .0125, n, b.belt * 1.2, w)
        k.ball(at(-.075), (.018, .016, .018), b.gold, w, 6, 4)
        blade(k, [at(.050, 0, -.052), at(.072, 0, -.058), at(.078, 0, .058), at(.050, 0, .052)], .016, b.gold, w)
        blade(k, [at(.070, 0, -.020), at(.60, 0, -.015), at(.665), at(.60, 0, .015), at(.070, 0, .020)], .009, STEEL * 1.1, w)
        k.tube([at(-.085), at(-.105, .01, -.04), at(-.110, .02, -.105)], [.005, .011, .015], (1, 0, 0), 5, b.trim, w, bottom=at(-.110, .02, -.115))
        return
    if name == "o":                                          # ô giấy dầu mở
        bar(k, at(-.09), at(.60), .010, .009, n, b.wood * .7, w)
        k.ball(at(-.095), (.015, .020, .015), b.gold, w, 6, 4)
        m = 12 * fine
        ring = lambda t, r: [at(t, r * np.cos(a), r * np.sin(a)) for a in 2 * np.pi * np.arange(m) / m]
        rim, purple = linear("#b8323e"), linear("#7a63b4")
        k.loft([ring(.575, .045), ring(.545, .165), ring(.490, .275), ring(.462, .312)], [lambda i: (purple if i % 2 else purple * .80), lambda i: (purple if i % 2 else purple * .80), rim], w, top=at(.590), soft=False)
        k.ball(at(.600), (.014, .022, .014), b.gold, w, 6, 4)
        return
    if name == "bom":                                        # bom khói: quả cầu sắt có ngòi cháy
        c = at(.055, 0, .012)
        k.ball(c, (.062, .062, .062), linear("#3d4350"), w, 8 * fine, 5 * fine)
        k.tube([c + V(0, -.040, .040), c + V(0, -.056, .058)], [.018, .018], (1, 0, 0), 6, b.gold, w, bottom=c + V(0, -.058, .060))
        k.tube([c + V(0, -.056, .056), c + V(.012, -.066, .080), c + V(.004, -.078, .104)], [.005, .005, .005], (1, 0, 0), 4, STRAW, w)
        k.bead(c + V(.004, -.080, .112), .018, linear("#ff9a2e"), w)
        return
    if name == "ho_lo":                                      # hồ lô rượu, nắm ở cổ
        clay = linear("#cf8440")
        k.ball(at(.180), (.088, .092, .088), clay, w, 10 * fine, 7 * fine)
        k.ball(at(.062), (.054, .058, .054), clay * 1.1, w, 9 * fine, 6 * fine)
        bar(k, at(-.012), at(-.042), .018, .016, n, RED, w)
        k.tube([at(.110), at(.124)], [.043, .043], (1, 0, 0), 9 * fine, RED, w)
        k.tube([at(.12, .040, -.01), at(.10, .060, -.05), at(.09, .060, -.11)], [.006, .010, .014], (1, 0, 0), 4, RED, w, bottom=at(.09, .060, -.115))
        return
    if name == "quat":                                       # quạt mo
        bar(k, at(-.050), at(.115), .010, .009, n, BAMBOO, w)
        m = 14 * fine
        pts = [at(.225 - .125 * np.cos(a) * (1.0 if np.cos(a) < 0 else .90), 0, .125 * np.sin(a) * (1 - .15 * np.cos(a))) for a in 2 * np.pi * np.arange(m) / m]
        i = k.verts(pts, w)
        for s in (1, -1):
            k.fan(i, k.verts([at(.150, s * .010)], w)[0], STRAW * (1.05 if s > 0 else .92), flip=s < 0, soft=False)
        for a in (-.75, -.25, .25, .75):                     # gân quạt
            tip = at(.150 + .165 * np.cos(a), 0, .165 * np.sin(a) * .62)
            for s in (1, -1):
                k.face(k.verts([at(.125, s * .012, -.004), at(.125, s * .012, .004), tip + V(s * .005, 0, 0)], w), BAMBOO * .8, soft=False)
        return
    raise KeyError(name)


# ---------------------------------------------------------------- Đồ đeo

def back_y(b, z, g=0):
    return b.at(b.torso, z)[2] + g


def chest(p):
    """Trọng số cho đồ đeo trên thân: trên theo ngực, dưới theo hông."""
    t = float(smooth(.30, .42, p[2]))
    return {"nguc": t, "hong": 1 - t}


def strap(b, a, c, r, color):
    """Quai chéo ôm thân từ a tới c, mỗi điểm là (góc quanh thân tính bằng độ từ bên trái, độ cao)."""
    path = []
    for t in np.linspace(0, 1, 7):
        ang, z = a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t
        path.append(V(*b.torso_at(np.radians(ang), z, .012)))
    ids = [b.kit.verts([p + V(0, 0, r), p - V(0, 0, r)], chest) for p in path]
    for p, q in zip(ids, ids[1:]):
        b.kit.face((p[0], p[1], q[1], q[0]), color)


def wear(b, name):
    k, d = b.kit, b.d
    neck, (belt_lo, belt_hi), hem = d["co"], d["dai"], d["gau"]
    if name == "day_buoc":                                   # hai dải lụa buộc búi tóc
        for s in (1, -1):
            pts = [V(*head_at(b, np.radians(270 + s * a), z, g)) for a, z, g in ((4, .985, .012), (10, .940, .020), (15, .860, .024), (19, .760, .030), (22, .660, .048))]
            ids = [k.verts([p - (.014, 0, 0), p + (.014, 0, 0)], "dau") for p in pts]
            for p, r in zip(ids, ids[1:]):
                k.face((p[0], p[1], r[1], r[0]), b.belt * 1.1)
        return
    if name == "no_buoc":                                    # nơ ở chân hai búi
        for q in d["bui"]:
            s = np.sign(q["x"]); c = V(q["x"] * .93, -q["y"] - q["ry"] - .045, q["z"] - .040)
            for e in (1, -1):
                k.face(k.verts([c, c + (e * .052, -.010, .030), c + (e * .060, -.004, -.026)], "dau"), b.belt * 1.15, soft=False)
                k.face(k.verts([c + (0, .004, 0), c + (e * .010, .002, -.070), c + (e * .034, .004, -.060)], "dau"), b.belt, soft=False)
            k.bead(c + (0, -.008, 0), .014, b.belt * 1.3, "dau")
        return
    if name == "tui":                                        # túi đồ nghề bên hông trái
        hide = linear("#9a6a40")
        strap(b, (200, neck - .045), (370, belt_hi + .008), .010, hide * .7)
        strap(b, (200, neck - .045), (10, belt_hi + .008), .010, hide * .7)
        c = V(b.at(b.torso, belt_lo)[0] + .040, 0, belt_lo - .030)
        k.ball(c, (.040, .075, .060), hide, "hong", 7, 4)
        k.loft([[c + V(.046 * np.cos(a), .080 * np.sin(a), .030 - .046 * t) for a in 2 * np.pi * np.arange(8) / 8] for t in (0, 1)], hide * .72, "hong", top=c + (0, 0, .058))
        k.bead(c + (.050, 0, -.012), .012, b.gold, "hong")
        for y, h, col in ((-.035, .070, STEEL), (.0, .085, BAMBOO), (.038, .065, RED)):       # đồ nghề thò ra ngoài
            bar(k, c + (0, y, .040), c + (.010, y * 1.2, .040 + h), .010, .008, 4, col, "hong")
        return
    if name == "long_vu":                                    # trâm lông cò trắng
        for i, (dx, dz, L) in enumerate(((.060, .115, .24), (.100, .060, .21))):
            p = V(.120, .085, .945); t = V(dx, .070, dz); t = t / np.linalg.norm(t) * L
            n = np.cross(t, (0, 1, 0)); n = n / np.linalg.norm(n) * .026
            ids = k.verts([p, p + t * .35 + n, p + t * .75 + n * .8, p + t, p + t * .75 - n * .8, p + t * .35 - n], "dau")
            k.face(ids, WHITE * (1 if i else .93), soft=False)
            k.face(k.verts([p + t * .70 + n * .82 + (0, -.002, 0), p + t * 1.0 + (0, -.002, 0), p + t * .70 - n * .82 + (0, -.002, 0)], "dau"), linear("#39424f"), soft=False)
        k.bead((.118, .075, .940), .020, b.trim, "dau")
        return
    if name == "dai_lua":                                    # dải lụa thả sau lưng áo
        w = lambda p: {"hong": 1 - .6 * float(smooth(belt_lo, hem, p[2])), "dui_T": .3 * float(smooth(belt_lo, hem, p[2])), "dui_P": .3 * float(smooth(belt_lo, hem, p[2]))}
        y0 = back_y(b, belt_hi, .020)
        for s in (1, -1):
            pts = [V(s * .006, y0, belt_hi - .02), V(s * .045, y0 + .055, belt_lo - .02), V(s * .080, y0 + .100, (belt_lo + hem) / 2), V(s * .088, y0 + .125, hem + .02)]
            ids = [k.verts([p + V(-.022, 0, 0), p + V(.022, .004, 0)], w) for p in pts]
            for p, r in zip(ids, ids[1:]):
                k.face((p[0], p[1], r[1], r[0]), b.trim * 1.1)
        k.ball((0, y0 + .008, belt_hi - .022), (.034, .020, .026), b.trim * 1.1, "hong", 7, 4)
        return
    if name == "ao_choang":                                  # áo choàng và cổ lông
        cloth, m = linear("#22405f"), 13
        ang = np.radians(np.linspace(196, 344, m))           # vòng sau lưng, từ vai phải sang vai trái
        zs = [neck - .012, .47, .38, .27, hem + .045, hem + .012]
        flare = [.018, .032, .052, .078, .112, .118]
        w = lambda p: {**{n: v * (1 - .55 * float(smooth(.34, hem, p[2]))) for n, v in chest(p).items()}, "dui_T": .55 * float(smooth(.34, hem, p[2])) * float(smooth(-.12, .12, p[0])), "dui_P": .55 * float(smooth(.34, hem, p[2])) * (1 - float(smooth(-.12, .12, p[0])))}
        rows = []
        for j, (z, g) in enumerate(zip(zs, flare)):
            wide = 1 + .10 * j / 5
            rows.append(k.verts([V(*b.torso_at(a, max(z, .20), g + (.010 if i % 2 else -.004) * min(j, 3) / 3)) * [wide, wide, 0] + [0, 0, z] for i, a in enumerate(ang)], w))
        for j, (p, q) in enumerate(zip(rows, rows[1:])):
            k.strip(p, q, b.trim if j == 4 else cloth, closed=False)
        m = 14
        fur = lambda z, g: [V(*b.torso_at(2 * np.pi * i / m, z, g + (.010 if i % 2 else -.004))) for i in range(m)]
        z = neck - .020
        k.loft([fur(z + .030, .000), fur(z + .022, .046), fur(z - .014, .058), fur(z - .040, .024)], [WHITE, WHITE * .92, WHITE * .82], "nguc", soft=False)
        return
    if name == "non_la":                                     # nón lá đeo sau lưng
        m, c, n = 12, V(0, back_y(b, .40, .055), .385), V(0, .93, .22)
        n = n / np.linalg.norm(n); u = V(1, 0, 0); v = np.cross(n, u)
        ring = lambda r, t: [c + (u * np.cos(a) + v * np.sin(a)) * r + n * t for a in 2 * np.pi * np.arange(m) / m]
        k.loft([ring(.060, .078), ring(.125, .038), ring(.192, .0)], [lambda i: STRAW * (1.05 if i % 2 else .92), lambda i: STRAW * (.98 if i % 2 else .84)], chest, top=c + n * .115, soft=False)
        k.loft([ring(.192, .0), ring(.10, .020)], STRAW * .55, chest, soft=False)
        strap(b, (195, neck - .030), (345, neck - .030), .005, RED)
        return
    if name == "gui_thuoc":                                  # gùi tre đựng lá thuốc
        y, m = back_y(b, .42, .088), 8
        ring = lambda z, r: [V(r * np.cos(a), y + r * .82 * np.sin(a), z) for a in 2 * np.pi * (np.arange(m) + .5) / m]
        k.loft([ring(.520, .108), ring(.500, .110), ring(.450, .102), ring(.385, .092), ring(.310, .078)], [BAMBOO * .75, lambda i: BAMBOO * (1.05 if i % 2 else .86), lambda i: BAMBOO * (.86 if i % 2 else 1.05), lambda i: BAMBOO * (1.05 if i % 2 else .86)], "nguc", bottom=(0, y, .305), soft=False)
        k.loft([ring(.512, .098)], LEAF * .6, "nguc", top=(0, y, .530), soft=False)
        rng = np.random.default_rng(5)
        for i in range(9):                                   # lá thuốc thò ra ngoài
            a = 2 * np.pi * i / 9 + .2
            p = V(np.cos(a) * .050, y + np.sin(a) * .042, .515)
            t = V(np.cos(a) * .55, np.sin(a) * .45, 1.0) * (.085 + .045 * rng.random())
            s = V(-np.sin(a), np.cos(a), 0) * .026
            k.face(k.verts([p, p + t * .5 + s, p + t, p + t * .5 - s], "nguc"), LEAF * (1.25 if i % 2 else .9), soft=False)
        for i in range(3):
            k.bead((-.03 + .03 * i, y - .01 + .012 * (i % 2), .560 + .012 * (i % 2)), .017, RED, "nguc")
        for s in (1, -1):
            strap(b, (90 - s * 48, neck - .050), (90 - s * 80, belt_hi + .030), .008, BAMBOO * .6)
        return
    if name == "la_cai":                                     # trâm hình lá
        for dx, dz in ((.075, .050), (.055, -.030)):
            p = V(.165, -.085, .870); t = V(dx, -.012, dz)
            n = V(-dz, 0, dx) * .42
            k.face(k.verts([p, p + t * .55 + n, p + t * 1.2, p + t * .55 - n], "dau"), LEAF * 1.2, soft=False)
        k.bead((.165, -.092, .872), .016, RED, "dau")
        return
    raise KeyError(name)


# ---------------------------------------------------------------- Bản ít tam giác cho đệ tử

def flat(k, pts, color, w, twist=0):
    """Một mảnh phẳng, hai mặt đều thấy. twist: thêm mảnh thứ hai bẻ ngang để nhìn cạnh vẫn có bề dày."""
    k.face(k.verts(pts, w), color, soft=False)
    if twist:
        p = [V(*q) for q in pts]
        k.face(k.verts([p[0] - (twist, 0, 0), p[0] + (twist, 0, 0), p[len(p) // 2]], w), color * .85, soft=False)


def light_weapon(b, name, h, lite):
    k, w = b.kit, "ban_tay_P"
    at = lambda t, x=0, z=0: h + V(x, -t, z)
    if name == "gay":
        a, c, r = -.365, .945, .019
        for v in (V(r, 0, 0), V(0, 0, r)):
            k.face(k.verts([at(a) - v, at(a) + v, at(c) + v, at(c) - v], w), b.wood * .8, soft=False)
    elif name == "kiem":
        if lite:
            flat(k, [at(-.06, 0, -.022), at(.52, 0, -.018), at(.60), at(-.06, 0, .022)], STEEL, w, .020)
            return
        bar(k, at(-.085), at(.055), .017, .015, 3, b.belt * 1.3, w, cap=False, soft=False)
        flat(k, [at(.045, 0, -.070), at(.045, 0, .070), at(.075, 0, .055), at(.075, 0, -.055)], b.gold, w)
        flat(k, [at(.06, -.055), at(.045, .055), at(.075, .055), at(.075, -.055)], b.gold * .8, w)
        flat(k, [at(.07, 0, -.028), at(.54, 0, -.022), at(.625), at(.54, 0, .022), at(.07, 0, .028)], STEEL * 1.1, w, .017)
    elif name == "dao":                                      # đao to bản, mũi vát
        edge = [at(.06, 0, -.030), at(.24, 0, -.040), at(.44, 0, -.075), at(.56, 0, .012), at(.40, 0, .034), at(.06, 0, .026)]
        if lite:
            flat(k, [at(-.08, 0, -.02), at(.44, 0, -.075), at(.56, 0, .012), at(-.08, 0, .02)], STEEL, w, .020)
            return
        bar(k, at(-.105), at(.055), .016, .016, 3, b.mau.get("bang", b.belt), w, cap=False, soft=False)
        flat(k, [at(.045, -.045, -.05), at(.045, .045, -.05), at(.065, .045, .05), at(.065, -.045, .05)], IRON, w)
        for s, c in ((.009, 1.1), (-.009, .9)):
            k.face(k.verts([p + V(s, 0, 0) for p in edge], w), STEEL * c, soft=False)
    elif name == "no":                                       # nỏ: báng gỗ, cánh sắt, mũi tên
        wood = linear("#8a5a34")
        # Nỏ có trên dưới rõ ràng: khi hai tay bưng trước ngực, cánh tay phải thành phương ngang
        a, c = b.d["tay"]["vai"], b.d["tay"]["co_tay"]
        side = V(-(c[0] - a[0]), 0, c[1] - a[1]); side = side / np.linalg.norm(side)
        up = np.cross((0, -1, 0), side)
        on = lambda t, x=0, z=0: h + V(0, -t, 0) + side * x + up * z
        if lite:
            flat(k, [on(-.12, 0, -.022), on(.24, 0, -.018), on(.24, 0, .018), on(-.12, 0, .030)], wood, w)
            for s in (1, -1):
                k.face(k.verts([on(.225, 0, .02), on(.12, s * .245, .02), on(.150, 0, .02)], w), IRON * 1.2, soft=False)
            return
        bar(k, at(-.14), at(.235), .024, .021, 3, wood, w, cap=False, soft=False, turn=.25)
        for s in (1, -1):
            tip, root = on(.115, s * .245, .022), on(.215, 0, .022)
            k.tube([root, (root + tip) / 2 + V(0, -.028, 0), tip], [.017, .015, .008], up, 3, IRON * 1.2, w, soft=False)
        k.face(k.verts([on(.10, -.012, .034), on(.10, .012, .034), on(.32, 0, .034)], w), STEEL, soft=False)
        k.face(k.verts([on(.02, 0, .034), on(.10, -.022, .040), on(.10, .022, .040)], w), RED, soft=False)
    else:
        raise KeyError(name)


def light_wear(b, name, lite):
    k, d = b.kit, b.d
    lo, hi = d["dai"]
    if name == "ong_ten":                                    # ống tên chéo sau lưng
        a, c = V(-.115, back_y(b, .50, .060), .575), V(.075, back_y(b, .34, .065), .300)
        hide = linear("#7a4e30")
        if lite:
            k.tube([a, c], [.050, .038], (1, 0, 0), 3, hide, "nguc", soft=False)
            return
        k.tube([a, c], [.052, .040], (1, 0, 0), 4, hide, "nguc", soft=False)
        u = (a - c) / np.linalg.norm(a - c)
        for i, (x, y) in enumerate(((-.018, .012), (.020, -.004), (.004, .030))):
            p = a + V(x, y, 0)
            k.face(k.verts([p - V(.020, 0, .012), p + V(.020, 0, .012), p + u * .080 + V(.022, 0, .010), p + u * .080 - V(.022, 0, .010)], "nguc"), (WHITE if i else b.trim), soft=False)
    elif name == "bao_kiem":                                 # vỏ kiếm bên hông trái
        a, c = V(.150, -.055, hi - .005), V(.185, .260, lo - .110)
        if lite:
            k.face(k.verts([a, a - (0, 0, .040), c], "hong"), b.belt * 1.4, soft=False)
            return
        k.tube([a, c], [.021, .017], (1, 0, 0), 3, b.belt * 1.3, "hong", soft=False)
    elif name == "vai_long":                                 # mảnh lông thú trên vai trái
        fur = linear("#cbb9a0")
        if lite:
            k.face(k.verts([(.015, -.060, .520), (.015, .075, .520), (.215, .010, .435)], "nguc"), fur, soft=False)
            return
        rim = [(-.005, -.030, .545), (.040, -.120, .465), (.140, -.085, .418), (.200, .010, .398), (.140, .100, .420), (.030, .115, .480)]
        k.fan(k.verts(rim, "nguc"), k.verts([(.105, .005, .532)], "nguc")[0], lambda i: fur * (1 if i % 2 else .82), soft=False)
    else:
        raise KeyError(name)
