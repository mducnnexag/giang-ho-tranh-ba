"""Bốn động tác của Thạch Tâm, viết bằng khung chính: hông, ngực, đầu, gậy, hai tay, hai chân.

Mỗi khung chính: (giây, kiểu chuyển, bộ điều khiển). Khung sau thừa hưởng khung trước.
Kiểu chuyển vào khung: em = êm hai đầu, nhanh = tăng tốc (ra đòn), ham = hãm dần.
"""
import numpy as np

FPS = 30
EASE = {"em": lambda t: t * t * (3 - 2 * t), "nhanh": lambda t: t**2.4, "ham": lambda t: 1 - (1 - t) ** 2.4, "deu": lambda t: t}

# Thế đứng: gậy chống bên phải, tay trái dựng chưởng trước ngực
STAND = {
    "hong": (0, 0, -.004), "hong_xoay": (0, 0, 0), "nguc": (0, 0, 0), "dau": (-14, 0, 0), "xoay": 0, "nhay": 0,
    "chan_T": (.082, -.012, 0, 14, 0), "chan_P": (-.082, .012, 0, -14, 0),
    "tay_P": (-.280, -.105, .367), "gay": (0, .03, 1), "khuyu_P": (-.7, .5, -.5),
    "tay_T": (.085, -.200, .430), "huong_T": (0, -1, .25), "ngon_T": (-.22, -.12, 1), "khuyu_T": (.9, .1, -.5), "bam": 0, "bam_o": -.17,
}


def keyed(keys, base=STAND):
    """Nội suy các khung chính, trả về hàm theo thời gian."""
    full, cur = [], dict(base)
    for t, ease, c in keys:
        cur = {**cur, **c}
        full.append((t, EASE[ease], dict(cur)))

    def at(t):
        t = min(max(t, full[0][0]), full[-1][0])
        for (t0, _, a), (t1, e, b) in zip(full, full[1:]):
            if t <= t1:
                k = e((t - t0) / (t1 - t0))
                return {n: (np.asarray(a[n], float) * (1 - k) + np.asarray(b[n], float) * k) for n in a}
        return full[-1][2]
    return at, full[-1][0]


def idle():
    T = 2.4

    def at(t):
        s, c = np.sin(2 * np.pi * t / T), np.cos(2 * np.pi * t / T)
        p = dict(STAND)
        p["hong"] = (.004 * c, 0, -.006 - .004 * s)
        p["nguc"] = (1.2 - 1.6 * s, 0, 0)
        p["dau"] = (-15 + 1.8 * s, 3 * c, 0)
        p["tay_T"] = np.array(STAND["tay_T"]) + (0, 0, .006 * s)
        return p
    return at, T


def run():
    T = .64

    def at(t):
        a = 2 * np.pi * t / T
        p = dict(STAND)
        p["hong"] = (0, -.01, -.020 + .036 * abs(np.cos(a)))
        p["hong_xoay"] = (10, 10 * np.sin(a), 4 * np.cos(a))
        p["nguc"] = (6, -22 * np.sin(a), 0)
        p["dau"] = (-26, 11 * np.sin(a), 0)
        for s, k, ph in (("_T", 1, a), ("_P", -1, a + np.pi)):
            fwd, up = np.sin(ph), max(0, np.cos(ph))
            p["chan" + s] = (k * .066, -.20 * fwd + .015, .080 * up ** 1.2 + (.045 if fwd > 0 else .085) * fwd * fwd, k * 4, 48 * max(0, -np.sin(ph - .35)) - 16 * max(0, fwd))
        # Gậy cặp nách phải, mũi hơi chếch lên phía sau
        sw = np.sin(a)
        p["tay_P"] = (-.245, -.02 - .075 * sw, .345 + .015 * abs(sw))
        p["gay"] = (-.10 + .05 * sw, -.95, .26 + .05 * np.cos(2 * a))
        p["khuyu_P"] = (-.6, .8, .1)
        p["tay_T"] = (.225 - .05 * max(0, -sw), .015 + .150 * sw, .345 + .055 * abs(sw))
        p["huong_T"] = (-.25, -.9, .3 - .5 * sw)
        p["khuyu_T"] = (.5, .9, -.2)
        p["ngon_T"] = (-.1, -.6, .5 - .9 * sw)
        return p
    return at, T


def strike():
    """Vung gậy từ sau vai bổ thẳng xuống trước mặt."""
    guard = {"hong": (0, .01, -.028), "chan_T": (.085, -.075, 0, 6, 0), "chan_P": (-.090, .085, 0, -34, 0)}
    return keyed([
        (0, "em", {}),
        (.26, "em", {**guard, "hong": (-.012, .035, -.030), "hong_xoay": (-5, -20, 0), "nguc": (-9, -26, 0), "dau": (-6, 36, 0),
                     "tay_P": (-.275, .040, .640), "gay": (-.22, .62, .75), "khuyu_P": (-.8, .5, -.3),
                     "tay_T": (-.05, -.20, .52), "bam": 1, "bam_o": -.20, "khuyu_T": (.5, -.6, -.6), "huong_T": (-.6, -.2, .6)}),
        (.34, "em", {"tay_P": (-.275, .055, .650), "gay": (-.24, .70, .68)}),
        (.46, "nhanh", {"hong": (.012, -.060, -.052), "hong_xoay": (8, 14, 0), "nguc": (9, 6, 0), "dau": (-30, -14, 0),
                        "chan_T": (.090, -.150, 0, 4, 0), "tay_P": (-.158, -.300, .360), "gay": (.12, -.97, -.17), "khuyu_P": (-.9, .1, -.4),
                        "bam_o": -.11, "khuyu_T": (.9, -.1, -.5)}),
        (.52, "ham", {"tay_P": (-.158, -.295, .345), "gay": (.12, -.96, -.22), "hong": (.012, -.060, -.060)}),
        (.68, "em", {"tay_P": (-.158, -.295, .352), "gay": (.12, -.965, -.19)}),
        (1.0, "em", STAND),
    ])


def ultimate():
    """Tuyệt kỹ: hạ tấn gom lực, tung người xoay gậy một vòng, dộng gậy xuống đất và đẩy chưởng."""
    wide = {"chan_T": (.130, -.03, 0, 24, 0), "chan_P": (-.130, .03, 0, -24, 0)}
    air = {"chan_T": (.090, -.06, .075, 10, 26), "chan_P": (-.085, .07, .030, -10, 38)}
    level = {"tay_P": (-.145, -.265, .440), "gay": (-.93, -.36, .06), "bam": 1, "bam_o": -.20, "khuyu_P": (-.7, .2, -.6), "khuyu_T": (.8, .2, -.5)}
    return keyed([
        (0, "em", {}),
        (.34, "em", {**wide, **level, "hong": (0, .01, -.066), "hong_xoay": (4, 28, 0), "nguc": (6, 26, 0), "dau": (-18, -42, 0)}),
        (.50, "ham", {"hong": (0, .01, -.072), "nguc": (8, 30, 0)}),
        (.66, "nhanh", {**air, "nhay": .14, "xoay": -80, "hong": (0, 0, 0), "hong_xoay": (0, 0, 0), "nguc": (-4, -10, 0), "dau": (-6, -14, 0),
                        "tay_P": (-.170, -.260, .470), "gay": (-.96, -.24, .10)}),
        (.94, "deu", {"nhay": .30, "xoay": -300, "nguc": (-6, -10, 0), "tay_P": (-.170, -.260, .480), "gay": (-.96, -.24, .06)}),
        (1.08, "deu", {"nhay": .26, "xoay": -360, "hong_xoay": (-6, -8, 0), "nguc": (-10, -12, 0), "dau": (0, 16, 0),
                       "tay_P": (-.265, -.130, .660), "gay": (-.06, .12, 1), "khuyu_P": (-.9, .3, -.3), "bam": 0,
                       "tay_T": (.200, -.120, .400), "huong_T": (0, -.3, 1), "ngon_T": (.1, -1, .2), "khuyu_T": (.7, .7, -.3)}),
        (1.20, "nhanh", {**wide, "nhay": 0, "hong": (0, -.01, -.078), "hong_xoay": (6, -16, 0), "nguc": (6, -20, 0), "dau": (-26, 30, 0),
                         "tay_P": (-.300, -.110, .363), "gay": (-.02, .02, 1), "khuyu_P": (-.9, .3, .3),
                         "tay_T": (.075, -.330, .455), "huong_T": (-1, 0, .25), "ngon_T": (0, -.35, 1), "khuyu_T": (.8, .2, -.6)}),
        (1.28, "ham", {"hong": (0, -.01, -.070), "tay_T": (.070, -.338, .465)}),
        (1.66, "em", {}),
        (2.1, "em", {**STAND, "xoay": -360}),
    ])


CLIPS = {"dung": idle, "chay": run, "danh": strike, "tuyet_ky": ultimate}


def sample(name):
    """Các mốc giây và bộ điều khiển tại từng khung hình."""
    at, total = CLIPS[name]()
    n = round(total * FPS)
    return [(i * total / n, at(i * total / n)) for i in range(n + 1)]


# Tư thế cố định của đệ tử: gậy dựng bên phải, tay trái buông hơi co để vung khi đi
def disciple_pose():
    return {**STAND, "hong": (0, 0, 0), "dau": (-13, 0, 0), "chan_T": (.0727, 0, 0, 0, 0), "chan_P": (-.0727, 0, 0, 0, 0),
            "tay_P": (-.262, -.120, .367), "gay": (-.03, .05, 1), "tay_T": (.262, -.055, .285), "huong_T": (-.1, -1, .1), "ngon_T": (.1, -.25, -1), "khuyu_T": (.6, .8, 0), "khuyu_P": (-.7, .7, -.2)}


# Dáng chụp chân dung: đầu hơi nghiêng, gậy dựng sau vai
def portrait_pose(name):
    if name == "de-tu":
        return {**disciple_pose(), "dau": (-2, 0, 3)}
    return {**STAND, "dau": (-3, 4, 3), "nguc": (0, -4, 0), "tay_T": (.075, -.215, .425)}
