"""B1. Vẽ ảnh concept hai mặt bằng code: chính diện và nghiêng 90 độ, tay dang xéo, không cầm vũ khí.

Đơn vị vẽ: 1 = chiều cao từ chân tới đỉnh đầu, gốc ở giữa hai chân.
Muốn dùng tranh vẽ tay thì thay hai ảnh trong concept/ và chạy build_character.py --giu-anh.
"""
from pathlib import Path

import cv2
import numpy as np

from palette import BG, H, ROLES, W

HERE = Path(__file__).parent
SS = 2                    # vẽ to gấp đôi rồi thu nhỏ cho nét mịn
SCALE, GROUND = 1130, 1222  # điểm ảnh cho 1 đơn vị, hàng mặt đất
INK = 5.5                 # bề dày nét mực, điểm ảnh

# Khác biệt giữa hai nhân vật. Đệ tử: đầu to hơn, áo đơn giản. Hiệp khách: vai rộng, khoác cà sa.
KINDS = {
    "de-tu": dict(head=1.06, wide=0.95, ca_sa=False, beads=11, bead_r=0.0150, bead="hat", belt="dai", brow=0.6, calm=.011),
    "thach-tam": dict(head=1.0, wide=1.0, ca_sa=True, beads=9, bead_r=0.0195, bead="vang", belt="dai", brow=1.35, calm=0),
}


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


class Sheet:
    def __init__(self):
        self.im = np.full((H * SS, W * SS, 3), BG, np.uint8)

    def px(self, pts):
        p = np.asarray(pts, float).reshape(-1, 2)
        q = np.stack([W / 2 + p[:, 0] * SCALE, GROUND - p[:, 1] * SCALE], 1) * SS
        return np.round(q * 16).astype(np.int32)

    def fill(self, pts, role, ink=INK, clip=None):
        """Tô một mảng màu phẳng, có viền mực. clip = chỉ tô bên trong hình này."""
        color = ROLES[role] if isinstance(role, str) else role
        q = self.px(pts)
        if clip is None:
            cv2.fillPoly(self.im, [q], color, cv2.LINE_AA, 4)
            if ink:
                cv2.polylines(self.im, [q], True, ROLES["muc"], round(ink * SS), cv2.LINE_AA, 4)
            return
        layer = self.im.copy()
        cv2.fillPoly(layer, [q], color, cv2.LINE_AA, 4)
        if ink:
            cv2.polylines(layer, [q], True, ROLES["muc"], round(ink * SS), cv2.LINE_AA, 4)
        m = np.zeros(self.im.shape[:2], np.uint8)
        cv2.fillPoly(m, [self.px(clip)], 255, cv2.LINE_8, 4)
        self.im[m > 0] = layer[m > 0]

    def line(self, pts, ink=INK * 0.7, role="muc", smooth=True):
        q = self.px(spline(pts) if smooth and len(pts) > 2 else pts)
        cv2.polylines(self.im, [q], False, ROLES[role] if isinstance(role, str) else role, max(1, round(ink * SS)), cv2.LINE_AA, 4)

    def outline(self, pts):
        cv2.polylines(self.im, [self.px(pts)], True, ROLES["muc"], round(INK * SS), cv2.LINE_AA, 4)

    def oval(self, x, y, rx, ry, role, deg=0, ink=INK):
        a = np.linspace(0, 2 * np.pi, 48, endpoint=False)
        c, s = np.cos(np.radians(deg)), np.sin(np.radians(deg))
        u, v = rx * np.cos(a), ry * np.sin(a)
        self.fill(np.stack([x + u * c - v * s, y + u * s + v * c], 1), role, ink)

    def done(self):
        return cv2.resize(self.im, (W, H), interpolation=cv2.INTER_AREA)[:, :, ::-1].copy()


SHADE = {"da": (222, 176, 132), "ao": (203, 102, 26), "vai": (201, 201, 200)}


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


def head_front(s, k):
    f = lambda p: about(p, k["head"], 1)
    pt = lambda x, y: tuple(f([(x, y)])[0])
    z = k["head"]
    for d in (-1, 1):
        ear = spline([(d * .215, .775), (d * .245, .790), (d * .268, .765), (d * .264, .715), (d * .250, .668), (d * .228, .665), (d * .212, .70)], True)
        s.fill(f(ear), "da")
        s.line(f([(d * .238, .765), (d * .250, .745), (d * .243, .715)]), 3, SHADE["da"])
    skull = f(mirror(spline(SKULL_F)))
    s.fill(skull, "da", 0)
    s.fill(f(mirror(spline([(0, .578), (.10, .590), (.17, .635), (.21, .70), (.24, .70), (.24, .54), (0, .53)]))), SHADE["da"], 0, clip=skull)
    s.outline(skull)
    for d in (-1, 1):
        s.oval(*pt(d * .150, .655), .030 * z, .017 * z, "ma", 0, 0)      # má hồng
        s.oval(*pt(d * .092, .712), .0255 * z, .036 * z, "muc", 0, 0)               # mắt
        s.oval(*pt(d * .092 + .009, .727), .0085 * z, .0115 * z, (250, 250, 246), 0, 0)
        w = k["brow"]                                                               # mày rậm, hơi xếch
        c = k["calm"]                                                               # đầu mày nâng lên thì mặt hiền
        s.fill(f(spline([(d * .050, .764 + c), (d * .085, .782 + c * .6), (d * .132, .789 - c * .5), (d * .140, .797 + .006 * w - c * .5), (d * .085, .790 + .012 * w + c * .6), (d * .046, .772 + .009 * w + c)], True)), "muc", 0)
    s.line(f([(-.012, .672), (0, .666), (.012, .672)]), 3.4, (188, 128, 92))
    s.line(f([(-.034, .628), (-.012, .619), (.014, .619), (.036, .630)]), 5)
    for i in range(3):                                                              # sáu chấm giới
        for y in (.905, .945):
            s.oval(*pt((i - 1) * (.052 if y < .92 else .044), y), .0098 * z, .0085 * z, (150, 92, 66), 0, 0)


def front(kind):
    k, s = KINDS[kind], Sheet()
    w = k["wide"]
    X = lambda pts: np.asarray(pts, float) * [w, 1]
    for d in (-1, 1):
        s.fill(X([(d * .026, .20), (d * .128, .20), (d * .120, .045), (d * .034, .045)]), "vai")
        for y in (.075, .105, .135):
            s.line(X([(d * .034, y), (d * .122, y + .014)]), 3, SHADE["vai"], False)
        s.fill(X(spline([(d * .020, .012), (d * .024, .045), (d * .045, .062), (d * .108, .062), (d * .132, .045), (d * .137, .012), (d * .128, 0), (d * .028, 0)], True)), "muc")
        s.line(X([(d * .034, .016), (d * .124, .016)]), 5, "vai", False)
    s.fill(mirror(X([(.056, .60), (.060, .50)])), "da")
    a, b = np.array([.112, .487]), np.array([.312, .288])   # vai và cổ tay
    u = (b - a) / np.hypot(*(b - a)); n = np.array([-u[1], u[0]])
    L = float(np.hypot(*(b - a)))
    arm = lambda t, r: a + u * L * t + n * r
    for d in (-1, 1):
        M = lambda pts: X(np.asarray(pts) * [d, 1])
        c = arm(1.08, 0)
        s.fill(M(spline([arm(.9, .034), arm(1.04, .044), arm(1.22, .036), arm(1.30, 0), arm(1.22, -.036), arm(1.04, -.044), arm(.9, -.034)], True)), "da")
        s.fill(M(spline([arm(.98, .030), arm(1.08, .054), arm(1.19, .052), arm(1.17, .032), arm(1.08, .026)], True)), "da", 4)
        up = spline([arm(-.12, .012), arm(-.04, .036), arm(.2, .054), arm(.5, .062), arm(.8, .074), arm(1.0, .086)])
        lo = spline([arm(1.0, -.092), arm(.8, -.080), arm(.5, -.062), arm(.2, -.050), arm(-.05, -.040), arm(-.12, -.012)])
        sleeve = np.vstack([up, lo])
        s.fill(M(sleeve), "ao", 0)
        s.fill(M(np.vstack([spline([arm(1.0, -.03), arm(.7, -.034), arm(.3, -.02)]), lo + n * -.02])), SHADE["ao"], 0, clip=M(sleeve))
        s.fill(M([arm(.90, .081), arm(1.0, .087), arm(1.0, -.093), arm(.90, -.087)]), "ca_sa", 4)
        s.outline(M(sleeve))
        s.line(M([arm(.66, .03), arm(.40, .022), arm(.24, .03)]), 3.4)
    half = X(spline(ROBE_F))
    hem = X(spline([(.210, .152), (.150, .140), (.085, .146), (.03, .138), (-.03, .143), (-.09, .138), (-.15, .146), (-.210, .152)]))
    robe = np.vstack([half, hem, (half * [-1, 1])[::-1]])
    s.fill(robe, "ao", 0)
    s.fill(X([(-.25, .33), (-.128, .33), (-.10, .24), (-.115, .12), (-.25, .12)]), SHADE["ao"], 0, clip=robe)
    s.fill(X([(.02, .33), (.06, .33), (.10, .12), (.045, .12)]), SHADE["ao"], 0, clip=robe)
    s.fill(X([(-.25, .172), (0, .162), (.25, .172), (.25, .10), (-.25, .10)]), "ca_sa", 4, clip=robe)
    if k["ca_sa"]:
        # Cà sa vắt từ vai trái sang hông phải, viền vàng
        s.fill(X(np.vstack([spline([(.030, .565), (.0, .505), (-.06, .455), (-.155, .418)]), [(-.17, .30), (.050, .30)], spline([(.050, .30), (.105, .385), (.152, .445)]), [(.17, .55)]])), "ca_sa", 0, clip=robe)
        for edge in ([(.030, .565), (.0, .505), (-.06, .455), (-.155, .418)], [(.050, .30), (.105, .385), (.152, .445)]):
            s.line(X(edge), 15); s.line(X(edge), 8.5, "vang")
    else:
        for d in (1, -1):                                    # cổ áo chéo
            s.fill(X([(d * .034, .565), (d * .066, .555), (d * -.012, .345), (d * -.050, .345)]), "ca_sa", 4, clip=robe)
    s.outline(robe)
    s.line(X([(.075, .300), (.092, .24), (.100, .18)])); s.line(X([(-.085, .300), (-.100, .24), (-.112, .18)]))
    s.fill(X(np.vstack([spline([(-.137, .368), (0, .358), (.137, .368)]), spline([(.136, .318), (0, .306), (-.136, .318)])])), k["belt"])
    s.line(X([(-.13, .345), (0, .334), (.13, .345)]), 3, (120, 90, 74))
    for d in (-1, 1):                                        # hai dải đai buông
        s.fill(X(spline([(.052, .330), (.052 + d * .030, .26), (.052 + d * .040, .205), (.052 + d * .012, .200), (.045, .27)], True)), k["belt"], 4.5)
    s.oval(.052 * w, .334, .026, .024, k["belt"], 0, 4.5)
    r = k["bead_r"]
    for i in range(k["beads"]):                              # tràng hạt
        t = np.pi * (1 + (i + .5) / k["beads"])
        s.oval(.092 * np.cos(t), .522 + .108 * np.sin(t), r, r, k["bead"], 0, 3.6)
    head_front(s, k)
    return s.done()


def side(kind):
    k, s = KINDS[kind], Sheet()
    z = k["head"]
    f = lambda p: about(p, z, 1)
    s.fill([(-.050, .20), (.046, .20), (.040, .045), (-.046, .045)], "vai")
    for y in (.075, .105, .135):
        s.line([(-.046, y + .012), (.042, y)], 3, SHADE["vai"], False)
    s.fill(spline([(-.062, .012), (-.060, .045), (-.040, .064), (.030, .062), (.075, .046), (.105, .030), (.108, .010), (.095, 0), (-.052, 0)], True), "muc")
    s.line([(-.052, .016), (.098, .016)], 5, "vai", False)
    s.fill([(-.055, .62), (.045, .62), (.050, .50), (-.058, .50)], "da")
    fr, bk = spline(ROBE_S[0]), spline(ROBE_S[1])
    hem = spline([(.166, .152), (.09, .140), (.0, .147), (-.09, .140), (-.170, .152)])
    robe = np.vstack([fr, hem, bk[::-1]])
    s.fill(robe, "ao", 0)
    s.fill([(-.25, .33), (-.055, .33), (-.075, .24), (-.085, .12), (-.25, .12)], SHADE["ao"], 0, clip=robe)
    s.fill([(-.25, .174), (0, .164), (.25, .174), (.25, .10), (-.25, .10)], "ca_sa", 4, clip=robe)
    if k["ca_sa"]:
        s.fill([(.14, .425), (-.14, .455), (-.14, .30), (.14, .30)], "ca_sa", 0, clip=robe)
        s.line([(.112, .424), (-.106, .452)], 15); s.line([(.112, .424), (-.106, .452)], 8.5, "vang")
    else:
        s.fill([(.030, .57), (.055, .57), (.125, .44), (.125, .395)], "ca_sa", 4, clip=robe)
    s.outline(robe)
    s.line([(.06, .300), (.078, .24), (.088, .18)]); s.line([(-.03, .300), (-.035, .24), (-.045, .18)])
    s.fill(np.vstack([spline([(-.106, .366), (0, .360), (.110, .366)]), spline([(.110, .316), (0, .310), (-.106, .316)])]), k["belt"])
    s.fill(spline([(.108, .345), (.128, .345), (.134, .33), (.146, .24), (.140, .205), (.122, .215), (.110, .30)], True), k["belt"], 4.5)
    r = k["bead_r"]
    m = (k["beads"] + 1) // 2
    for i in range(m):
        t = (i + .5) / m
        s.oval(-.02 + .142 * np.sin(t * np.pi / 2), .522 - .108 * np.sin(t * np.pi / 2) ** 1.6, r, r, k["bead"], 0, 3.6)
    # Tay dang ngang nên nhìn nghiêng thấy cả cánh tay buông trước thân
    s.oval(0, .272, .038, .040, "da")
    sleeve = np.vstack([spline([(.030, .515), (.052, .47), (.062, .40), (.080, .325), (.086, .292)]), spline([(-.090, .292), (-.082, .325), (-.062, .40), (-.050, .47), (-.030, .515)])])
    s.fill(sleeve, "ao", 0)
    s.fill([(-.10, .28), (-.034, .28), (-.02, .42), (-.03, .53), (-.10, .53)], SHADE["ao"], 0, clip=sleeve)
    s.fill([(-.12, .316), (.12, .316), (.12, .27), (-.12, .27)], "ca_sa", 4, clip=sleeve)
    s.outline(sleeve)
    skull = f(spline(SKULL_S, True))
    s.fill(f(spline([(.196, .705), (.222, .690), (.224, .674), (.196, .662)], True)), "da")   # mũi
    s.fill(skull, "da", 0)
    s.fill(f([(-.25, .80), (-.17, .80), (-.13, .66), (.03, .60), (.17, .585), (.17, .53), (-.25, .53)]), SHADE["da"], 0, clip=skull)
    s.outline(skull)
    s.fill(f(spline([(.198, .700), (.216, .690), (.217, .676), (.198, .668)], True)), "da", 0)
    s.oval(*f([(.105, .655)])[0], .030 * z, .017 * z, "ma", 0, 0)
    s.oval(*f([(.158, .712)])[0], .015 * z, .036 * z, "muc", 0, 0)
    s.oval(*f([(.164, .727)])[0], .005 * z, .0115 * z, (250, 250, 246), 0, 0)
    w, c = k["brow"], k["calm"]
    s.fill(f(spline([(.182, .766 + c), (.150, .782 + c * .6), (.118, .789 - c * .5), (.112, .797 + .006 * w - c * .5), (.150, .790 + .012 * w + c * .6), (.186, .774 + .008 * w + c)], True)), "muc", 0)
    s.line(f([(.196, .628), (.178, .620), (.160, .624)]), 5)
    s.fill(f(spline([(-.030, .790), (.008, .795), (.022, .765), (.010, .715), (-.004, .668), (-.028, .668), (-.040, .72)], True)), "da")
    s.line(f([(-.012, .770), (.006, .755), (-.004, .715)]), 3, SHADE["da"])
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
