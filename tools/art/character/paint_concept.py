"""B1. Vẽ ảnh concept hai mặt bằng code: chính diện và nghiêng 90 độ, tay dang xéo, không cầm vũ khí.

Đơn vị vẽ: 1 = chiều cao từ chân tới đỉnh đầu, gốc ở giữa hai chân.
Muốn dùng tranh vẽ tay thì thay hai ảnh trong concept/ và chạy build_character.py --giu-anh.
"""
from pathlib import Path

import cv2
import numpy as np

from nhan_vat import KINDS, roles
from palette import BG, H, W

HERE = Path(__file__).parent
SS = 2                    # vẽ to gấp đôi rồi thu nhỏ cho nét mịn
SCALE, GROUND = 1130, 1222  # điểm ảnh cho 1 đơn vị, hàng mặt đất
INK = 5.5                 # bề dày nét mực, điểm ảnh

def spline(pts, closed=False, n=14):
    """Đường cong mềm đi qua mọi điểm (Catmull-Rom)."""
    p = np.asarray(pts, float)
    ext = np.vstack([p[-1], p, p[:2]]) if closed else np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(len(p) if closed else len(p) - 1):
        a, b, c, d = ext[i:i + 4]
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3))
    return np.array(out if closed else out + [p[-1]])


def mirror(pts):
    """Nửa phải từ trên xuống, ghép thêm nửa trái thành hình kín."""
    p = np.asarray(pts, float)
    return np.vstack([p, p[::-1] * [-1, 1]])


def tint(c, k):
    return tuple(int(round(v * k)) for v in c)


class Sheet:
    def __init__(self, kind):
        k = KINDS[kind]
        self.im = np.full((H * SS, W * SS, 3), BG, np.uint8)
        self.roles = roles(kind)
        # Màu bóng của từng mảng, dùng cho nếp gấp và nét chỉ
        self.shade = {n: tint(c, .88) for n, c in self.roles.items()} | {"da": tint(self.roles["da"], .90)}
        # Có búi tóc nhô lên thì thu nhỏ cả người cho vừa khung
        top = max([1.0] + [b["z"] + b["rz"] for b in k["bui"]]) + (.012 if k["toc"] else 0)
        self.scale = SCALE / top

    def px(self, pts):
        p = np.asarray(pts, float).reshape(-1, 2)
        q = np.stack([W / 2 + p[:, 0] * self.scale, GROUND - p[:, 1] * self.scale], 1) * SS
        return np.round(q * 16).astype(np.int32)

    def fill(self, pts, role, ink=INK, clip=None):
        """Tô một mảng màu phẳng, có viền mực. clip = chỉ tô bên trong hình này."""
        color = self.roles[role] if isinstance(role, str) else role
        q = self.px(pts)
        if clip is None:
            cv2.fillPoly(self.im, [q], color, cv2.LINE_AA, 4)
            if ink:
                cv2.polylines(self.im, [q], True, self.roles["muc"], round(ink * SS), cv2.LINE_AA, 4)
            return
        layer = self.im.copy()
        cv2.fillPoly(layer, [q], color, cv2.LINE_AA, 4)
        if ink:
            cv2.polylines(layer, [q], True, self.roles["muc"], round(ink * SS), cv2.LINE_AA, 4)
        m = np.zeros(self.im.shape[:2], np.uint8)
        cv2.fillPoly(m, [self.px(clip)], 255, cv2.LINE_8, 4)
        self.im[m > 0] = layer[m > 0]

    def line(self, pts, ink=INK * 0.7, role="muc", smooth=True):
        q = self.px(spline(pts) if smooth and len(pts) > 2 else pts)
        cv2.polylines(self.im, [q], False, self.roles[role] if isinstance(role, str) else role, max(1, round(ink * SS)), cv2.LINE_AA, 4)

    def outline(self, pts):
        cv2.polylines(self.im, [self.px(pts)], True, self.roles["muc"], round(INK * SS), cv2.LINE_AA, 4)

    def oval(self, x, y, rx, ry, role, deg=0, ink=INK):
        a = np.linspace(0, 2 * np.pi, 48, endpoint=False)
        c, s = np.cos(np.radians(deg)), np.sin(np.radians(deg))
        u, v = rx * np.cos(a), ry * np.sin(a)
        self.fill(np.stack([x + u * c - v * s, y + u * s + v * c], 1), role, ink)

    def done(self):
        return cv2.resize(self.im, (W, H), interpolation=cv2.INTER_AREA)[:, :, ::-1].copy()


def about(pts, k, y0):
    """Phóng to quanh một độ cao, giữ đỉnh đầu ở mức 1."""
    p = np.asarray(pts, float)
    return np.stack([p[:, 0] * k, 1 - (1 - p[:, 1]) * k], 1)


SKULL_F = [(0, 1.0), (.085, .990), (.160, .950), (.208, .880), (.226, .795), (.224, .715), (.204, .645), (.158, .588), (.088, .556), (0, .548)]
SKULL_S = [(0, 1.0), (.095, .987), (.168, .938), (.203, .862), (.211, .785), (.209, .715), (.200, .652), (.165, .592), (.09, .556), (0, .552),
           (-.075, .575), (-.150, .622), (-.205, .695), (-.226, .785), (-.212, .872), (-.165, .945), (-.09, .989)]
ROBE_F = [(.052, .548), (.105, .524), (.140, .480), (.146, .430), (.138, .380), (.133, .340), (.146, .295), (.170, .240), (.196, .188), (.210, .152)]
ROBE_S = ([(.045, .548), (.088, .512), (.110, .460), (.112, .410), (.105, .350), (.114, .300), (.134, .240), (.156, .188), (.166, .152)],
          [(-.048, .548), (-.088, .515), (-.106, .460), (-.104, .405), (-.100, .350), (-.113, .300), (-.138, .235), (-.158, .188), (-.170, .152)])


# Mép tóc: phần đầu nằm trên đường này là tóc. truoc = (x, cao) ở ảnh chính diện, ben = (ra trước, cao) ở ảnh nghiêng.
HAIRLINE = {
    "nam": dict(truoc=[(-.27, .655), (-.206, .690), (-.190, .790), (-.115, .866), (-.015, .872), (.040, .884), (.125, .862), (.190, .790), (.206, .690), (.27, .655)],
                ben=[(.30, .880), (.190, .872), (.130, .812), (.078, .792), (.064, .690), (.030, .680), (.028, .800), (-.045, .800), (-.052, .660), (-.10, .608), (-.30, .585)]),
    "mai": dict(truoc=[(-.27, .600), (-.196, .618), (-.186, .775), (-.150, .818), (-.085, .826), (-.020, .846), (.030, .826), (.100, .822), (.155, .812), (.186, .775), (.196, .618), (.27, .600)],
                ben=[(.30, .832), (.180, .830), (.120, .800), (.100, .640), (.050, .625), (.034, .800), (-.045, .800), (-.052, .650), (-.10, .590), (-.30, .570)]),
    "roi": dict(truoc=[(-.27, .650), (-.205, .672), (-.196, .765), (-.150, .842), (-.112, .824), (-.070, .866), (-.018, .836), (.036, .872), (.084, .830), (.130, .856), (.196, .765), (.205, .672), (.27, .650)],
                ben=[(.30, .856), (.186, .846), (.150, .866), (.118, .790), (.075, .790), (.062, .665), (.030, .655), (.028, .800), (-.045, .800), (-.052, .640), (-.10, .580), (-.30, .565)]),
    "trum": dict(truoc=[(-.27, .690), (-.176, .700), (-.166, .775), (-.112, .826), (0, .838), (.112, .826), (.166, .775), (.176, .700), (.27, .690)],
                 ben=[(.30, .836), (.170, .830), (.128, .775), (.118, .690), (.100, .500), (-.30, .500)]),
}
MASK_TOP = .662            # mép trên khăn che mặt


def grow(pts, k=1.05, y0=.62):
    """Tóc dày hơn da đầu một chút, càng lên đỉnh càng dày."""
    p = np.asarray(pts, float)
    t = np.clip((p[:, 1] - y0) / .14, 0, 1)[:, None]
    return p + (p - [0, .78]) * (k - 1) * t


def strands(s, f, lines):
    for p in lines:
        s.line(f(p), 3.2, tint(s.roles["toc"], .74))


def head_front(s, k):
    f = lambda p: about(p, k["head"], 1)
    pt = lambda x, y: tuple(f([(x, y)])[0])
    z = k["head"]
    if k["tai"]:
        for d in (-1, 1):
            ear = spline([(d * .215, .775), (d * .245, .790), (d * .268, .765), (d * .264, .715), (d * .250, .668), (d * .228, .665), (d * .212, .70)], True)
            s.fill(f(ear), "da")
            s.line(f([(d * .238, .765), (d * .250, .745), (d * .243, .715)]), 3, s.shade["da"])
    base = mirror(spline(SKULL_F))
    skull = f(grow(base) if k["toc"] else base)
    s.fill(skull, "da", 0)
    s.fill(f(mirror(spline([(0, .578), (.10, .590), (.17, .635), (.21, .70), (.24, .70), (.24, .54), (0, .53)]))), s.shade["da"], 0, clip=skull)
    s.outline(skull)
    for d in (-1, 1):
        if not k["mat_na"]:
            s.oval(*pt(d * .150, .655), .030 * z, .017 * z, "ma", 0, 0)      # má hồng
        e = 1.08 if k["nu"] else 1
        s.oval(*pt(d * .092, .712), .0255 * z * e, .036 * z * e, "muc", 0, 0)               # mắt
        s.oval(*pt(d * .092 + .009, .727), .0085 * z, .0115 * z, (250, 250, 246), 0, 0)
        if k["nu"]:                                                                 # mi cong ở đuôi mắt
            s.fill(f([(d * .100, .748), (d * .118, .738), (d * .140, .752), (d * .118, .728), (d * .110, .728)]), "muc", 0)
        w = k["brow"]                                                               # mày rậm, hơi xếch
        c = k["calm"]                                                               # đầu mày nâng lên thì mặt hiền
        s.fill(f(spline([(d * .050, .764 + c), (d * .085, .782 + c * .6), (d * .132, .789 - c * .5), (d * .140, .797 + .006 * w - c * .5), (d * .085, .790 + .012 * w + c * .6), (d * .046, .772 + .009 * w + c)], True)), k["may"], 0 if k["may"] == "muc" else 2.6)
    if not k["mat_na"]:
        s.line(f([(-.012, .672), (0, .666), (.012, .672)]), 3.4, (188, 128, 92))
        if k["nu"]:
            s.fill(f(spline([(-.022, .632), (0, .626), (.022, .632), (0, .614)], True)), (188, 78, 70), 3)
        else:
            s.line(f([(-.034, .628), (-.012, .619), (.014, .619), (.036, .630)]), 5)
    if k["cham_gioi"]:
        for i in range(3):                                                          # sáu chấm giới
            for y in (.905, .945):
                s.oval(*pt((i - 1) * (.052 if y < .92 else .044), y), .0098 * z, .0085 * z, (150, 92, 66), 0, 0)
    if k["mat_na"]:
        s.fill(f([(-.3, MASK_TOP + .012), (-.12, MASK_TOP), (0, MASK_TOP + .012), (.12, MASK_TOP), (.3, MASK_TOP + .012), (.3, .50), (-.3, .50)]), "toc", 4.5, clip=skull)
        strands(s, f, ([(-.10, .640), (-.03, .610), (.05, .612)], [(-.12, .600), (-.04, .580)]))
        s.outline(skull)
    if k["rau"] == "ram":                                                           # râu quai nón
        s.fill(f([(-.215, .690), (-.170, .640), (-.090, .648), (-.045, .636), (0, .648), (.045, .636), (.090, .648), (.170, .640), (.215, .690), (.26, .60), (.12, .520), (-.12, .520), (-.26, .60)]), "rau", 4, clip=skull)
        s.outline(skull)
        s.fill(f(spline([(-.030, .622), (0, .616), (.030, .622), (0, .604)], True)), (150, 62, 52), 3)
    if k["rau"] == "dai":                                                           # râu bạc dài và ria
        s.fill(f(spline([(-.110, .622), (-.040, .618), (.040, .618), (.110, .622), (.105, .560), (.062, .490), (0, .438), (-.062, .490), (-.105, .560)], True)), "rau", 4.5)
        for d in (-1, 1):
            s.fill(f(spline([(d * -.004, .652), (d * .045, .650), (d * .100, .618), (d * .108, .594), (d * .060, .612), (d * -.004, .618)], True)), "rau", 3.6)
            s.line(f([(d * .035, .590), (d * .030, .540), (d * .012, .490)]), 3, tint(s.roles["rau"], .84))
    if k["toc"]:
        line = HAIRLINE[k["toc"]]["truoc"]
        edge = spline(line, n=6) if k["toc"] != "roi" else np.array(line)
        s.fill(f(np.vstack([edge, [(.4, .6), (.4, 1.2), (-.4, 1.2), (-.4, .6)]])), "toc", 4.5, clip=skull)
        if k["toc"] != "trum":
            strands(s, f, ([(-.03, .990), (-.10, .950), (-.165, .870)], [(.03, .990), (.10, .950), (.165, .870)], [(0, .985), (.005, .945), (.02, .905)]))
        s.outline(skull)
    if k["bang"]:
        y = k["bang"]
        s.fill(f([(-.3, y - .012), (0, y - .026), (.3, y - .012), (.3, y + .026), (0, y + .012), (-.3, y + .026)]), "bang", 4.5, clip=skull)
        s.outline(skull)


def skirt(p, k):
    """Kéo gấu áo tới độ cao k["gau"] và xòe ra theo k["xoe"]."""
    p = np.asarray(p, float).copy()
    low = p[:, 1] < .34
    t = (.34 - p[low, 1]) / (.34 - .152)
    p[low, 1] = .34 - t * (.34 - k["gau"])
    p[low, 0] *= 1 + (k["xoe"] - 1 + (.152 - k["gau"]) * .8) * np.clip(t, 0, 1)
    return p


def front(kind):
    k, s = KINDS[kind], Sheet(kind)
    w, z = k["wide"], k["head"]
    f = lambda p: about(p, z, 1)
    X = lambda pts: np.asarray(pts, float) * [w, 1]
    V = lambda pts: X(skirt(pts, k))
    if k["xoa"]:                                             # tóc dài sau lưng
        y = k["xoa"]
        s.fill(mirror(spline([(0, .70), (.170 * z, .68), (.166 * z, .56), (.150, .47), (.128, (y + .44) / 2), (.085, y + .02), (0, y)])), "toc")
    for b in k["bui"]:                                       # búi và đuôi ngựa nằm sau đầu
        x, y = about([(b["x"], b["z"])], z, 1)[0]
        s.oval(x, y, b["rx"], b["rz"], "toc")
        s.line([(x - b["rx"] * .5, y + b["rz"] * .3), (x, y + b["rz"] * .55), (x + b["rx"] * .5, y + b["rz"] * .2)], 3.2, tint(s.roles["toc"], .74))
    for d in (-1, 1):
        s.fill(X([(d * .026, .20), (d * .128, .20), (d * .120, .045), (d * .034, .045)]), "vai")
        for y in (.075, .105, .135):
            s.line(X([(d * .034, y), (d * .122, y + .014)]), 3, s.shade["vai"], False)
        s.fill(X(spline([(d * .020, .012), (d * .024, .045), (d * .045, .062), (d * .108, .062), (d * .132, .045), (d * .137, .012), (d * .128, 0), (d * .028, 0)], True)), "muc")
        s.line(X([(d * .034, .016), (d * .124, .016)]), 5, (226, 224, 216), False)
    s.fill(mirror(X([(.056, .60), (.060, .50)])), "toc" if k["mat_na"] else "da")
    a, b = np.array([.112, .487]), np.array([.312, .288])   # vai và cổ tay
    u = (b - a) / np.hypot(*(b - a)); n = np.array([-u[1], u[0]])
    L = float(np.hypot(*(b - a)))
    fat = lambda t: 1 + (k["sleeve"] - 1) * np.clip(t * 1.25, 0, 1)      # tay áo rộng dần về cổ tay
    arm = lambda t, r: a + u * L * t + n * r * (fat(t) if t <= 1.001 and abs(r) > .049 else 1)
    for d in (-1, 1):
        M = lambda pts: X(np.asarray(pts) * [d, 1])
        s.fill(M(spline([arm(.9, .034), arm(1.04, .044), arm(1.22, .036), arm(1.30, 0), arm(1.22, -.036), arm(1.04, -.044), arm(.9, -.034)], True)), "da")
        s.fill(M(spline([arm(1.01, .030), arm(1.08, .054), arm(1.19, .052), arm(1.17, .032), arm(1.08, .026)], True)), "da", 4)
        up = spline([arm(-.12, .012), arm(-.04, .036), arm(.2, .054), arm(.5, .062), arm(.8, .074), arm(1.0, .086)])
        lo = spline([arm(1.0, -.092), arm(.8, -.080), arm(.5, -.062), arm(.2, -.050), arm(-.05, -.040), arm(-.12, -.012)])
        sleeve = np.vstack([up, lo])
        s.fill(M(sleeve), "ao", 0)
        s.fill(M(np.vstack([spline([arm(1.0, -.03), arm(.7, -.034), arm(.3, -.02)]), lo + n * -.02])), s.shade["ao"], 0, clip=M(sleeve))
        s.fill(M([arm(.90, .081) + n * .02, arm(1.0, .087) + n * .02, arm(1.0, -.093) - n * .02, arm(.90, -.087) - n * .02]), "ca_sa", 4, clip=M(sleeve))
        s.outline(M(sleeve))
        s.line(M([arm(.66, .03), arm(.40, .022), arm(.24, .03)]), 3.4)
    half = V(spline(ROBE_F))
    hem = V(spline([(.210, .152), (.150, .140), (.085, .146), (.03, .138), (-.03, .143), (-.09, .138), (-.15, .146), (-.210, .152)]))
    robe = np.vstack([half, hem, (half * [-1, 1])[::-1]])
    g = k["gau"]
    s.fill(robe, "ao", 0)
    s.fill(V([(-.25, .33), (-.128, .33), (-.10, .24), (-.115, .12), (-.25, .12)]), s.shade["ao"], 0, clip=robe)
    s.fill(V([(.02, .33), (.06, .33), (.10, .12), (.045, .12)]), s.shade["ao"], 0, clip=robe)
    s.fill(X([(-.35, g + .020), (0, g + .010), (.35, g + .020), (.35, g - .05), (-.35, g - .05)]), "ca_sa", 4, clip=robe)
    if k["ca_sa"]:
        # Cà sa vắt từ vai trái sang hông phải, viền vàng
        s.fill(X(np.vstack([spline([(.030, .565), (.0, .505), (-.06, .455), (-.155, .418)]), [(-.17, .30), (.050, .30)], spline([(.050, .30), (.105, .385), (.152, .445)]), [(.17, .55)]])), "ca_sa", 0, clip=robe)
        for edge in ([(.030, .565), (.0, .505), (-.06, .455), (-.155, .418)], [(.050, .30), (.105, .385), (.152, .445)]):
            s.line(X(edge), 15); s.line(X(edge), 8.5, "vang")
    else:
        for d in (1, -1):                                    # cổ áo chéo
            s.fill(X([(d * .034, .565), (d * .066, .555), (d * -.012, .345), (d * -.050, .345)]), "ca_sa", 4, clip=robe)
    s.outline(robe)
    s.line(V([(.075, .300), (.092, .24), (.100, .18)])); s.line(V([(-.085, .300), (-.100, .24), (-.112, .18)]))
    s.fill(X(np.vstack([spline([(-.137, .368), (0, .358), (.137, .368)]), spline([(.136, .318), (0, .306), (-.136, .318)])])), "dai")
    s.line(X([(-.13, .345), (0, .334), (.13, .345)]), 3, tint(s.roles["dai"], .80))
    for d in (-1, 1):                                        # hai dải đai buông
        s.fill(X(spline([(.052, .330), (.052 + d * .030, .26), (.052 + d * .040, .205), (.052 + d * .012, .200), (.045, .27)], True)), "dai", 4.5)
    s.oval(.052 * w, .334, .026, .024, "dai", 0, 4.5)
    r = k["bead_r"]
    for i in range(k["beads"]):                              # tràng hạt
        t = np.pi * (1 + (i + .5) / k["beads"])
        s.oval(.092 * np.cos(t), .522 + .108 * np.sin(t), r, r, k["bead"], 0, 3.6)
    head_front(s, k)
    return s.done()


def side(kind):
    k, s = KINDS[kind], Sheet(kind)
    z = k["head"]
    f = lambda p: about(p, z, 1)
    V = lambda pts: skirt(pts, k)
    s.fill([(-.050, .20), (.046, .20), (.040, .045), (-.046, .045)], "vai")
    for y in (.075, .105, .135):
        s.line([(-.046, y + .012), (.042, y)], 3, s.shade["vai"], False)
    s.fill(spline([(-.062, .012), (-.060, .045), (-.040, .064), (.030, .062), (.075, .046), (.105, .030), (.108, .010), (.095, 0), (-.052, 0)], True), "muc")
    s.line([(-.052, .016), (.098, .016)], 5, (226, 224, 216), False)
    s.fill([(-.055, .62), (.045, .62), (.050, .50), (-.058, .50)], "toc" if k["mat_na"] else "da")
    fr, bk = V(spline(ROBE_S[0])), V(spline(ROBE_S[1]))
    hem = V(spline([(.166, .152), (.09, .140), (.0, .147), (-.09, .140), (-.170, .152)]))
    robe = np.vstack([fr, hem, bk[::-1]])
    g = k["gau"]
    s.fill(robe, "ao", 0)
    s.fill(V([(-.35, .33), (-.055, .33), (-.075, .24), (-.085, .12), (-.35, .12)]), s.shade["ao"], 0, clip=robe)
    s.fill([(-.35, g + .022), (0, g + .012), (.35, g + .022), (.35, g - .05), (-.35, g - .05)], "ca_sa", 4, clip=robe)
    if k["ca_sa"]:
        s.fill([(.14, .425), (-.14, .455), (-.14, .30), (.14, .30)], "ca_sa", 0, clip=robe)
        s.line([(.112, .424), (-.106, .452)], 15); s.line([(.112, .424), (-.106, .452)], 8.5, "vang")
    else:
        s.fill([(.030, .57), (.055, .57), (.125, .44), (.125, .395)], "ca_sa", 4, clip=robe)
    s.outline(robe)
    s.line(V([(.06, .300), (.078, .24), (.088, .18)])); s.line(V([(-.03, .300), (-.035, .24), (-.045, .18)]))
    s.fill(np.vstack([spline([(-.106, .366), (0, .360), (.110, .366)]), spline([(.110, .316), (0, .310), (-.106, .316)])]), "dai")
    s.fill(spline([(.108, .345), (.128, .345), (.134, .33), (.146, .24), (.140, .205), (.122, .215), (.110, .30)], True), "dai", 4.5)
    r = k["bead_r"]
    m = (k["beads"] + 1) // 2
    for i in range(m):
        t = (i + .5) / m
        s.oval(-.02 + .142 * np.sin(t * np.pi / 2), .522 - .108 * np.sin(t * np.pi / 2) ** 1.6, r, r, k["bead"], 0, 3.6)
    if k["xoa"]:
        y = k["xoa"]
        s.fill(spline([(-.040, .66), (-.030, .56), (-.062, .50), (-.082, .42), (-.092, y + .03), (-.120, y), (-.156, y + .03), (-.176, .42), (-.186, .52), (-.200, .66)], True), "toc")
        strands(s, lambda p: np.asarray(p, float), ([(-.10, .54), (-.125, .44), (-.125, y + .05)],))
    # Tay dang ngang nên nhìn nghiêng thấy cả cánh tay buông trước thân
    e = k["sleeve"]
    s.oval(0, .272, .038, .040, "da")
    S = lambda pts: np.asarray(pts, float) * [1, 1] * np.stack([1 + (e - 1) * np.clip((.50 - np.asarray(pts, float)[:, 1]) / .16, 0, 1), np.ones(len(pts))], 1)
    sleeve = np.vstack([S(spline([(.030, .515), (.052, .47), (.062, .40), (.080, .325), (.086, .292)])), S(spline([(-.090, .292), (-.082, .325), (-.062, .40), (-.050, .47), (-.030, .515)]))])
    s.fill(sleeve, "ao", 0)
    s.fill([(-.13, .28), (-.034, .28), (-.02, .42), (-.03, .53), (-.13, .53)], s.shade["ao"], 0, clip=sleeve)
    s.fill([(-.15, .316), (.15, .316), (.15, .27), (-.15, .27)], "ca_sa", 4, clip=sleeve)
    s.outline(sleeve)
    for b in k["bui"]:
        x, y = about([(b["y"], b["z"])], z, 1)[0]
        s.oval(x, y, b["ry"], b["rz"], "toc")
        s.line([(x - b["ry"] * .5, y + b["rz"] * .2), (x, y + b["rz"] * .5), (x + b["ry"] * .5, y + b["rz"] * .3)], 3.2, tint(s.roles["toc"], .74))
    base = spline(SKULL_S, True)
    skull = f(grow(base) if k["toc"] else base)
    if not k["mat_na"]:
        s.fill(f(spline([(.196, .705), (.222, .690), (.224, .674), (.196, .662)], True)), "da")   # mũi
    s.fill(skull, "da", 0)
    s.fill(f([(-.25, .80), (-.17, .80), (-.13, .66), (.03, .60), (.17, .585), (.17, .53), (-.25, .53)]), s.shade["da"], 0, clip=skull)
    s.outline(skull)
    if not k["mat_na"]:
        s.fill(f(spline([(.198, .700), (.216, .690), (.217, .676), (.198, .668)], True)), "da", 0)
        s.oval(*f([(.105, .655)])[0], .030 * z, .017 * z, "ma", 0, 0)
    s.oval(*f([(.158, .712)])[0], .015 * z, .036 * z, "muc", 0, 0)
    s.oval(*f([(.164, .727)])[0], .005 * z, .0115 * z, (250, 250, 246), 0, 0)
    w, c = k["brow"], k["calm"]
    s.fill(f(spline([(.182, .766 + c), (.150, .782 + c * .6), (.118, .789 - c * .5), (.112, .797 + .006 * w - c * .5), (.150, .790 + .012 * w + c * .6), (.186, .774 + .008 * w + c)], True)), k["may"], 0 if k["may"] == "muc" else 2.6)
    if k["mat_na"]:
        s.fill(f([(.3, MASK_TOP + .012), (.10, MASK_TOP), (-.02, .66), (-.02, .50), (.3, .50)]), "toc", 4.5, clip=skull)
        s.outline(skull)
    elif not k["rau"]:
        s.line(f([(.196, .628), (.178, .620), (.160, .624)]), 5)
    if k["rau"] == "ram":
        s.fill(f([(.26, .640), (.130, .648), (.060, .650), (.045, .690), (.010, .690), (.000, .600), (.10, .520), (.26, .520)]), "rau", 4, clip=skull)
        s.outline(skull)
    if k["rau"] == "dai":
        s.fill(f(spline([(.200, .652), (.210, .600), (.196, .530), (.160, .438), (.130, .490), (.100, .560), (.090, .622), (.150, .640)], True)), "rau", 4.5)
        s.line(f([(.165, .600), (.170, .540), (.160, .490)]), 3, tint(s.roles["rau"], .84))
    if k["toc"]:
        line = HAIRLINE[k["toc"]]["ben"]
        s.fill(f(np.vstack([np.array(line), [(-.4, .5), (-.4, 1.2), (.4, 1.2), (.4, .88)]])), "toc", 4.5, clip=skull)
        if k["toc"] != "trum":
            strands(s, f, ([(.10, .975), (-.02, .940), (-.13, .840)], [(.04, .990), (-.10, .960), (-.19, .860)], [(-.06, .720), (-.12, .690), (-.18, .700)]))
        s.outline(skull)
    if k["bang"]:
        y = k["bang"]
        s.fill(f([(-.3, y - .040), (0, y - .030), (.3, y - .022), (.3, y + .016), (0, y + .008), (-.3, y - .002)]), "bang", 4.5, clip=skull)
        s.outline(skull)
    if k["tai"]:
        s.fill(f(spline([(-.030, .790), (.008, .795), (.022, .765), (.010, .715), (-.004, .668), (-.028, .668), (-.040, .72)], True)), "da")
        s.line(f([(-.012, .770), (.006, .755), (-.004, .715)]), 3, s.shade["da"])
    if k["cham_gioi"]:
        for x, y in ((.090, .950), (.040, .972), (.135, .920)):
            s.oval(*f([(x, y)])[0], .0070 * z, .0085 * z, (150, 92, 66), 0, 0)
    return s.done()


def main(kinds=KINDS):
    out = HERE / "concept"
    out.mkdir(exist_ok=True)
    for kind in kinds:
        cv2.imwrite(str(out / f"{kind}-chinh-dien.png"), front(kind))
        cv2.imwrite(str(out / f"{kind}-nghieng.png"), side(kind))


if __name__ == "__main__":
    main()
