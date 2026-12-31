"""Bốn động tác của hiệp khách, viết bằng khung chính: hông, ngực, đầu, vũ khí, hai tay, hai chân.

Mỗi khung chính: (giây, kiểu chuyển, bộ điều khiển). Khung sau thừa hưởng khung trước.
Kiểu chuyển vào khung: em = êm hai đầu, nhanh = tăng tốc (ra đòn), ham = hãm dần.
"gay" là hướng trục vũ khí trong tay phải, dù là gậy, kiếm, ô hay hồ lô.
Mỗi thế võ trong nhan_vat.py ("the") có một thế đứng, một cách chạy, một đòn đánh và một tuyệt kỹ.
"""
import numpy as np

from nhan_vat import KINDS

FPS = 30
EASE = {"em": lambda t: t * t * (3 - 2 * t), "nhanh": lambda t: t**2.4, "ham": lambda t: 1 - (1 - t) ** 2.4, "deu": lambda t: t}
NAMES = ("dung", "chay", "danh", "tuyet_ky")

# Thế đứng: gậy chống bên phải, tay trái dựng chưởng trước ngực
STAND = {
    "hong": (0, 0, -.004), "hong_xoay": (0, 0, 0), "nguc": (0, 0, 0), "dau": (-14, 0, 0), "xoay": 0, "nhay": 0,
    "chan_T": (.082, -.012, 0, 14, 0), "chan_P": (-.082, .012, 0, -14, 0),
    "tay_P": (-.280, -.105, .367), "gay": (0, .03, 1), "khuyu_P": (-.7, .5, -.5),
    "tay_T": (.085, -.200, .430), "huong_T": (0, -1, .25), "ngon_T": (-.22, -.12, 1), "khuyu_T": (.9, .1, -.5), "bam": 0, "bam_o": -.17,
}
HIP = {"tay_T": (.205, -.045, .335), "huong_T": (.1, -1, 0), "ngon_T": (-.75, -.35, -.35), "khuyu_T": (1, .35, .1)}          # tay trái chống hông
GUARD = {"hong": (0, .01, -.028), "chan_T": (.085, -.075, 0, 6, 0), "chan_P": (-.090, .085, 0, -34, 0)}
LUNGE = {"hong": (.010, -.075, -.056), "chan_T": (.088, -.185, 0, 4, 0), "chan_P": (-.090, .105, .006, -34, 14)}
WIDE = {"chan_T": (.130, -.03, 0, 24, 0), "chan_P": (-.130, .03, 0, -24, 0)}
AIR = {"chan_T": (.080, -.06, .075, 10, 26), "chan_P": (-.075, .07, .030, -10, 38)}
STANCE = {
    "gay": STAND,
    # Kiếm chĩa chếch xuống trước, tay trái bắt kiếm quyết
    "kiem": {**STAND, "nguc": (0, 8, 0), "dau": (-14, -8, 0), "tay_P": (-.290, -.085, .345), "gay": (-.42, -.72, -.34), "khuyu_P": (-.8, .6, -.2), "tay_T": (.060, -.215, .445)},
    # Ô mở gác lên vai phải, tay trái chống hông
    "o": {**STAND, "nguc": (0, 6, 2), "dau": (-14, -6, 3), "tay_P": (-.262, -.125, .430), "gay": (-.14, .74, .66), "khuyu_P": (-.8, .3, -.6), **HIP},
    # Tung hứng quả bom, tay trái chống hông
    "nem": {**STAND, "nguc": (0, 8, 0), "dau": (-14, -8, -4), "tay_P": (-.225, -.185, .445), "gay": (-.12, -.20, .97), "khuyu_P": (-.8, .3, -.6), **HIP},
    # Say rượu: người ngả ra sau, hồ lô xách bên phải
    "say": {**STAND, "hong": (.012, -.012, -.010), "nguc": (-7, 6, -5), "dau": (-10, -4, 8), "tay_P": (-.285, -.120, .400), "gay": (-.18, -.22, -.95), "khuyu_P": (-.9, .4, -.2),
            "tay_T": (.150, -.170, .355), "huong_T": (0, -.4, .9), "ngon_T": (-.9, -.4, .1), "khuyu_T": (.9, .3, -.2)},
    # Quạt mo phe phẩy trước ngực, tay trái nâng tay áo
    "quat": {**STAND, "nguc": (0, 4, 0), "dau": (-14, -4, 3), "tay_P": (-.205, -.200, .395), "gay": (.10, -.18, .97), "khuyu_P": (-.9, .3, -.4),
             "tay_T": (.120, -.190, .365), "huong_T": (.6, -.7, .2), "ngon_T": (-.7, -.7, .15), "khuyu_T": (.9, .3, -.3)},
}


def keyed(keys, base):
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


# ---------------------------------------------------------------- Đứng

def idle(the):
    T, S = 2.4, STANCE[the]
    amp = 2.2 if the == "say" else 1                         # người say đung đưa nhiều hơn

    def at(t):
        s, c = np.sin(2 * np.pi * t / T), np.cos(2 * np.pi * t / T)
        p = dict(S)
        A = lambda n, *d: tuple(np.array(S[n], float) + d)
        p["hong"] = A("hong", .004 * c * amp * amp, 0, -.004 * s - .002)
        p["nguc"] = A("nguc", 1.2 - 1.6 * s, 0, 2 * (amp - 1) * c)
        p["dau"] = A("dau", -1 + 1.8 * s, 3 * c, 0)
        p["tay_T"] = A("tay_T", 0, 0, .006 * s)
        if the == "nem":
            p["tay_P"] = A("tay_P", 0, 0, .016 * s)
        if the == "quat":                                    # phe phẩy
            p["gay"] = A("gay", .10 * np.sin(4 * np.pi * t / T), -.16 * np.sin(4 * np.pi * t / T), 0)
        if the == "say":
            p["gay"] = A("gay", .14 * c, .10 * s, 0)
        return p
    return at, T


# ---------------------------------------------------------------- Chạy

def run(the):
    T, S = .64, STANCE[the]

    def at(t):
        a = 2 * np.pi * t / T
        p = dict(S)
        p["hong"] = (0, -.01, -.020 + .036 * abs(np.cos(a)))
        p["hong_xoay"] = (10, 10 * np.sin(a), 4 * np.cos(a))
        p["nguc"] = (6, -22 * np.sin(a), 0)
        p["dau"] = (-26, 11 * np.sin(a), 0)
        for s, k, ph in (("_T", 1, a), ("_P", -1, a + np.pi)):
            fwd, up = np.sin(ph), max(0, np.cos(ph))
            p["chan" + s] = (k * .066, -.20 * fwd + .015, .080 * up ** 1.2 + (.045 if fwd > 0 else .085) * fwd * fwd, k * 4, 48 * max(0, -np.sin(ph - .35)) - 16 * max(0, fwd))
        sw = np.sin(a)
        p["tay_T"] = (.225 - .05 * max(0, -sw), .015 + .150 * sw, .345 + .055 * abs(sw))
        p["huong_T"] = (-.25, -.9, .3 - .5 * sw)
        p["khuyu_T"] = (.5, .9, -.2)
        p["ngon_T"] = (-.1, -.6, .5 - .9 * sw)
        p["khuyu_P"] = (-.6, .8, .1)
        if the == "gay":                                     # gậy cặp nách phải, mũi hơi chếch lên phía sau
            p["tay_P"] = (-.245, -.02 - .075 * sw, .345 + .015 * abs(sw))
            p["gay"] = (-.10 + .05 * sw, -.95, .26 + .05 * np.cos(2 * a))
        elif the == "kiem":                                  # kiếm kéo sau lưng
            p["tay_P"] = (-.270, .045 - .060 * sw, .345 + .015 * abs(sw))
            p["gay"] = (-.36, .88, .10 + .06 * np.cos(2 * a))
        elif the == "o":                                     # ô vẫn gác vai, che lưng
            p["tay_P"] = (-.262, -.120 - .02 * sw, .425)
            p["gay"] = (-.14 + .04 * sw, .74, .66 + .05 * np.cos(2 * a))
            p["khuyu_P"] = STAND["khuyu_P"]
            p["nguc"] = (6, -12 * np.sin(a), 0)
        elif the == "quat":
            p["tay_P"] = (-.235, -.150 - .035 * sw, .385)
            p["gay"] = (-.25, -.25, .93)
            p["nguc"] = (6, -12 * np.sin(a), 0)
        else:                                                # tay phải vung cùng quả bom hoặc hồ lô
            p["tay_P"] = (-.250 + .04 * max(0, sw), .015 - .150 * sw, .360 + .055 * abs(sw))
            p["gay"] = (-.25, -.30 - .3 * sw, .90) if the == "nem" else (-.20, -.25 - .55 * sw, -.85)
        if the == "say":                                     # chạy loạng choạng
            p["hong_xoay"] = (6, 10 * np.sin(a), 8 * np.sin(a))
            p["dau"] = (-20, 8 * np.sin(a), 8 * np.cos(a))
        return p
    return at, T


# ---------------------------------------------------------------- Đánh

def strike(the):
    S = STANCE[the]
    if the == "gay":                                         # vung gậy từ sau vai bổ thẳng xuống trước mặt
        keys = [
            (.26, "em", {**GUARD, "hong": (-.012, .035, -.030), "hong_xoay": (-5, -20, 0), "nguc": (-9, -26, 0), "dau": (-6, 36, 0),
                         "tay_P": (-.275, .040, .640), "gay": (-.22, .62, .75), "khuyu_P": (-.8, .5, -.3),
                         "tay_T": (-.05, -.20, .52), "bam": 1, "bam_o": -.20, "khuyu_T": (.5, -.6, -.6), "huong_T": (-.6, -.2, .6)}),
            (.34, "em", {"tay_P": (-.275, .055, .650), "gay": (-.24, .70, .68)}),
            (.46, "nhanh", {"hong": (.012, -.060, -.052), "hong_xoay": (8, 14, 0), "nguc": (9, 6, 0), "dau": (-30, -14, 0),
                            "chan_T": (.090, -.150, 0, 4, 0), "tay_P": (-.158, -.300, .360), "gay": (.12, -.97, -.17), "khuyu_P": (-.9, .1, -.4),
                            "bam_o": -.11, "khuyu_T": (.9, -.1, -.5)}),
            (.52, "ham", {"tay_P": (-.158, -.295, .345), "gay": (.12, -.96, -.22), "hong": (.012, -.060, -.060)}),
            (.68, "em", {"tay_P": (-.158, -.295, .352), "gay": (.12, -.965, -.19)}),
        ]
    elif the == "kiem":                                      # đâm thẳng rồi vạt ngang
        keys = [
            (.24, "em", {**GUARD, "hong_xoay": (0, -22, 0), "nguc": (-3, -20, 0), "dau": (-12, 32, 0), "tay_P": (-.300, .060, .430), "gay": (.10, -.98, .10), "khuyu_P": (-.6, .9, .1), "tay_T": (.02, -.290, .470), "ngon_T": (0, -1, .35)}),
            (.36, "nhanh", {**LUNGE, "hong_xoay": (8, 24, 0), "nguc": (6, 14, 0), "dau": (-26, -26, 0), "tay_P": (-.060, -.365, .450), "gay": (.05, -1, .03), "khuyu_P": (-.7, .1, -.6), "tay_T": (.300, .110, .420), "huong_T": (0, -.3, 1), "ngon_T": (.7, .7, .1), "khuyu_T": (.6, .6, -.4)}),
            (.46, "ham", {"hong": (.010, -.082, -.060)}),
            (.62, "nhanh", {"hong_xoay": (6, -8, 0), "nguc": (6, -16, 0), "dau": (-22, 18, 0), "tay_P": (-.310, -.220, .420), "gay": (-.86, -.50, .04)}),
            (.70, "ham", {"tay_P": (-.330, -.190, .415), "gay": (-.95, -.30, .02)}),
        ]
    elif the == "o":                                         # đẩy ô ra trước như khiên rồi đâm mũi ô
        keys = [
            (.26, "em", {**GUARD, "hong_xoay": (-2, -18, 0), "nguc": (-4, -18, 0), "dau": (-10, 30, 0), "tay_P": (-.270, -.030, .420), "gay": (.02, -.80, .60), "khuyu_P": (-.7, .8, -.2), "tay_T": (.120, -.220, .400), "huong_T": (0, -.2, 1), "ngon_T": (-.2, -1, .2), "khuyu_T": (.9, .2, -.4)}),
            (.40, "nhanh", {**LUNGE, "hong_xoay": (6, 20, 0), "nguc": (6, 12, 0), "dau": (-24, -20, 0), "tay_P": (-.090, -.350, .440), "gay": (.04, -.99, .10), "khuyu_P": (-.8, .1, -.5), "tay_T": (.290, .090, .420), "ngon_T": (.7, .7, .1), "khuyu_T": (.6, .6, -.4)}),
            (.48, "ham", {"tay_P": (-.085, -.355, .435)}),
            (.66, "em", {"gay": (-.10, -.97, .22)}),
        ]
    elif the == "nem":                                       # ném qua đầu
        keys = [
            (.26, "em", {**GUARD, "hong": (-.010, .040, -.030), "hong_xoay": (-6, -26, 0), "nguc": (-10, -26, 0), "dau": (-4, 44, 0), "tay_P": (-.260, .110, .600), "gay": (-.15, .45, .88), "khuyu_P": (-.9, .2, -.3), "tay_T": (.070, -.300, .520), "huong_T": (-1, 0, .2), "ngon_T": (0, -1, .35), "khuyu_T": (.8, .1, -.6)}),
            (.34, "em", {"tay_P": (-.260, .125, .605)}),
            (.46, "nhanh", {**LUNGE, "hong_xoay": (12, 24, 0), "nguc": (12, 16, 0), "dau": (-34, -26, 0), "tay_P": (-.050, -.345, .470), "gay": (.05, -.95, -.25), "khuyu_P": (-.8, .0, -.4), "tay_T": (.260, .080, .380), "huong_T": (0, -.4, .9), "ngon_T": (.6, .8, -.2), "khuyu_T": (.7, .7, -.2)}),
            (.56, "ham", {"tay_P": (-.020, -.330, .370), "gay": (.15, -.80, -.55)}),
        ]
    elif the == "say":                                       # vung hồ lô một vòng ngang, chân loạng choạng
        keys = [
            (.28, "em", {**GUARD, "hong": (-.030, .040, -.034), "hong_xoay": (-8, -30, -8), "nguc": (-8, -26, -6), "dau": (0, 46, 10), "tay_P": (-.310, .090, .440), "gay": (-.70, .60, -.30), "khuyu_P": (-.8, .5, .2), "tay_T": (.120, -.260, .440), "ngon_T": (0, -.8, .6)}),
            (.42, "nhanh", {**LUNGE, "hong_xoay": (12, 26, 10), "nguc": (10, 22, 6), "dau": (-30, -34, -8), "tay_P": (-.030, -.350, .430), "gay": (.38, -.92, .06), "khuyu_P": (-.8, .1, -.3), "tay_T": (.300, .070, .440), "huong_T": (0, -.3, 1), "ngon_T": (.8, .5, .2), "khuyu_T": (.6, .6, -.4)}),
            (.54, "ham", {"hong": (.045, -.075, -.050), "nguc": (10, 34, 10), "tay_P": (.040, -.330, .420), "gay": (.78, -.62, .05)}),
            (.74, "em", {"hong": (-.030, -.020, -.020), "hong_xoay": (0, 4, -8), "nguc": (-6, 4, -6), "dau": (-10, -4, 12), "chan_T": (.095, -.060, 0, 14, 0), "chan_P": (-.105, .030, 0, -20, 0)}),
        ]
    else:                                                    # quạt: gạt một luồng gió từ trái sang phải
        keys = [
            (.28, "em", {**GUARD, "hong_xoay": (0, 20, 0), "nguc": (2, 22, 0), "dau": (-16, -34, 0), "tay_P": (.030, -.270, .420), "gay": (.75, -.45, .48), "khuyu_P": (-.7, -.2, -.7), "tay_T": (.220, -.060, .350)}),
            (.42, "nhanh", {**LUNGE, "hong_xoay": (6, -14, 0), "nguc": (4, -20, 0), "dau": (-22, 26, 0), "tay_P": (-.310, -.215, .480), "gay": (-.62, -.72, .30), "khuyu_P": (-.8, .5, -.3), "tay_T": (.280, .020, .400), "ngon_T": (.8, -.2, .3)}),
            (.52, "ham", {"tay_P": (-.335, -.170, .485), "gay": (-.80, -.50, .32)}),
            (.66, "em", {}),
        ]
    return keyed([(0, "em", {}), *keys, (1.0, "em", S)], S)


# ---------------------------------------------------------------- Tuyệt kỹ

def ultimate(the):
    S = STANCE["gay" if the == "thien" else the]
    end = {**S, "xoay": -360}
    if the == "gay":                                         # xoay gậy một vòng trên không, dộng xuống đất và đẩy chưởng
        level = {"tay_P": (-.145, -.265, .440), "gay": (-.93, -.36, .06), "bam": 1, "bam_o": -.20, "khuyu_P": (-.7, .2, -.6), "khuyu_T": (.8, .2, -.5)}
        air = {"chan_T": (.090, -.06, .075, 10, 26), "chan_P": (-.085, .07, .030, -10, 38)}
        keys = [
            (.34, "em", {**WIDE, **level, "hong": (0, .01, -.066), "hong_xoay": (4, 28, 0), "nguc": (6, 26, 0), "dau": (-18, -42, 0)}),
            (.50, "ham", {"hong": (0, .01, -.072), "nguc": (8, 30, 0)}),
            (.66, "nhanh", {**air, "nhay": .14, "xoay": -80, "hong": (0, 0, 0), "hong_xoay": (0, 0, 0), "nguc": (-4, -10, 0), "dau": (-6, -14, 0),
                            "tay_P": (-.170, -.260, .470), "gay": (-.96, -.24, .10)}),
            (.94, "deu", {"nhay": .30, "xoay": -300, "nguc": (-6, -10, 0), "tay_P": (-.170, -.260, .480), "gay": (-.96, -.24, .06)}),
            (1.08, "deu", {"nhay": .26, "xoay": -360, "hong_xoay": (-6, -8, 0), "nguc": (-10, -12, 0), "dau": (0, 16, 0),
                           "tay_P": (-.265, -.130, .660), "gay": (-.06, .12, 1), "khuyu_P": (-.9, .3, -.3), "bam": 0,
                           "tay_T": (.200, -.120, .400), "huong_T": (0, -.3, 1), "ngon_T": (.1, -1, .2), "khuyu_T": (.7, .7, -.3)}),
            (1.20, "nhanh", {**WIDE, "nhay": 0, "hong": (0, -.01, -.078), "hong_xoay": (6, -16, 0), "nguc": (6, -20, 0), "dau": (-26, 30, 0),
                             "tay_P": (-.300, -.110, .363), "gay": (-.02, .02, 1), "khuyu_P": (-.9, .3, .3),
                             "tay_T": (.075, -.330, .455), "huong_T": (-1, 0, .25), "ngon_T": (0, -.35, 1), "khuyu_T": (.8, .2, -.6)}),
            (1.28, "ham", {"hong": (0, -.01, -.070), "tay_T": (.070, -.338, .465)}),
            (1.66, "em", {}),
        ]
    elif the == "thien":                                     # nhập định bay lên, rồi hạ xuống phóng chưởng
        end = S
        keys = [
            (.40, "em", {"hong": (0, 0, -.050), "nguc": (6, 0, 0), "dau": (4, 0, 0), "chan_T": (.090, -.01, 0, 20, 0), "chan_P": (-.090, .01, 0, -20, 0)}),
            (.80, "em", {"nhay": .24, "hong": (0, 0, 0), "nguc": (-2, 0, 0), "dau": (-4, 0, 0), "chan_T": (.050, -.03, .050, 14, 30), "chan_P": (-.050, .03, .050, -14, 34),
                         "tay_P": (-.300, -.080, .500), "gay": (-.10, -.02, 1), "tay_T": (.040, -.225, .470)}),
            (1.30, "deu", {"nhay": .28, "dau": (-8, 0, 0), "nguc": (-5, 0, 0), "tay_T": (.040, -.225, .480)}),
            (1.46, "nhanh", {**WIDE, "nhay": 0, "hong": (0, -.02, -.076), "hong_xoay": (6, -14, 0), "nguc": (8, -20, 0), "dau": (-28, 28, 0), "tay_P": (-.300, -.110, .363), "gay": (-.02, .02, 1), "khuyu_P": (-.9, .3, .3),
                             "tay_T": (.060, -.345, .455), "huong_T": (-1, 0, .25), "ngon_T": (0, -.35, 1), "khuyu_T": (.8, .2, -.6)}),
            (1.56, "ham", {"hong": (0, -.02, -.068), "tay_T": (.055, -.352, .465)}),
            (1.90, "em", {}),
        ]
    elif the == "kiem":                                      # hạc múa: xoay người giữa trời, kiếm vạch một vòng, đáp xuống đâm tới
        keys = [
            (.30, "em", {**WIDE, "hong": (0, .01, -.068), "hong_xoay": (6, 26, 0), "nguc": (6, 26, 0), "dau": (-20, -40, 0), "tay_P": (.010, -.280, .400), "gay": (.85, -.45, -.10), "khuyu_P": (-.7, -.2, -.6), "tay_T": (.260, .040, .400), "ngon_T": (.8, .3, .3)}),
            (.42, "ham", {"hong": (0, .01, -.074)}),
            (.60, "nhanh", {**AIR, "nhay": .18, "xoay": -90, "hong": (0, 0, 0), "hong_xoay": (0, -10, 0), "nguc": (-4, -18, 0), "dau": (-8, 10, 0), "tay_P": (-.345, -.090, .500), "gay": (-.97, -.20, .12), "khuyu_P": (-.6, .7, -.3), "tay_T": (.330, .020, .520), "huong_T": (0, -1, .2), "ngon_T": (1, .1, .3), "khuyu_T": (.5, .7, -.4)}),
            (.92, "deu", {"nhay": .32, "xoay": -310, "tay_P": (-.345, -.060, .510)}),
            (1.06, "deu", {"nhay": .25, "xoay": -360, "hong_xoay": (-6, -12, 0), "nguc": (-10, -14, 0), "dau": (-2, 22, 0), "tay_P": (-.255, .030, .680), "gay": (-.10, .55, .83), "khuyu_P": (-.9, .3, -.2)}),
            (1.20, "nhanh", {**LUNGE, "nhay": 0, "hong": (0, -.080, -.078), "hong_xoay": (10, 20, 0), "nguc": (10, 16, 0), "dau": (-34, -26, 0), "tay_P": (-.055, -.365, .420), "gay": (.04, -.99, -.12), "khuyu_P": (-.7, .1, -.6), "tay_T": (.300, .120, .460), "ngon_T": (.7, .7, .3)}),
            (1.30, "ham", {"hong": (0, -.080, -.070)}),
            (1.62, "em", {}),
        ]
    elif the == "o":                                         # giương ô bay lên, xoay tung mưa ám khí, đáp xuống chĩa ô
        up = {"tay_P": (-.120, -.170, .640), "gay": (.06, .04, 1), "khuyu_P": (-.9, -.1, -.3)}
        keys = [
            (.32, "em", {**WIDE, "hong": (0, .01, -.070), "hong_xoay": (4, 20, 0), "nguc": (4, 16, 0), "dau": (-14, -30, 0), "tay_P": (-.170, -.220, .520), "gay": (-.05, -.10, 1), "khuyu_P": (-.9, .1, -.4), "tay_T": (.230, -.070, .330), "ngon_T": (.3, -.5, -.7)}),
            (.50, "nhanh", {**AIR, **up, "nhay": .20, "xoay": -60, "hong": (0, 0, 0), "hong_xoay": (0, 0, 0), "nguc": (-3, 0, 0), "dau": (-6, 0, 0), "tay_T": (.330, -.060, .520), "huong_T": (0, -.3, 1), "ngon_T": (1, -.2, .2), "khuyu_T": (.5, .7, -.4)}),
            (1.10, "deu", {"nhay": .34, "xoay": -330}),
            (1.24, "em", {"nhay": .24, "xoay": -360, "tay_P": (-.240, -.080, .520), "gay": (0, -.70, .70), "khuyu_P": (-.7, .7, -.2)}),
            (1.38, "nhanh", {**LUNGE, "nhay": 0, "hong_xoay": (8, 20, 0), "nguc": (8, 12, 0), "dau": (-30, -22, 0), "tay_P": (-.090, -.350, .430), "gay": (.04, -.99, .06), "khuyu_P": (-.8, .1, -.5), "tay_T": (.300, .090, .440), "ngon_T": (.7, .7, .2)}),
            (1.48, "ham", {"hong": (.010, -.080, -.060)}),
            (1.74, "em", {}),
        ]
    elif the == "nem":                                       # nhảy lùi lên cao, xoay một vòng rải bom, ném quả cuối xuống đất
        keys = [
            (.30, "em", {**WIDE, "hong": (0, .02, -.072), "nguc": (12, 0, 0), "dau": (-26, 0, 0), "tay_P": (-.170, -.230, .360), "gay": (0, -.6, .7), "tay_T": (.170, -.230, .360), "ngon_T": (-.2, -.9, .1), "khuyu_T": (.9, .3, -.2)}),
            (.48, "nhanh", {**AIR, "nhay": .20, "xoay": -90, "hong": (0, 0, 0), "nguc": (-8, 0, 0), "dau": (-2, 0, 0), "tay_P": (-.330, -.060, .560), "gay": (-.8, -.2, .6), "khuyu_P": (-.6, .6, -.4), "tay_T": (.330, -.060, .560), "huong_T": (0, -.3, 1), "ngon_T": (.9, -.2, .5), "khuyu_T": (.6, .6, -.4)}),
            (.90, "deu", {"nhay": .34, "xoay": -330}),
            (1.02, "deu", {"nhay": .28, "xoay": -360, "hong_xoay": (-8, -16, 0), "nguc": (-12, -18, 0), "dau": (2, 28, 0), "tay_P": (-.230, .060, .670), "gay": (-.10, .30, .95), "khuyu_P": (-.9, .2, -.2), "tay_T": (.080, -.290, .500), "ngon_T": (0, -1, 0)}),
            (1.16, "nhanh", {**LUNGE, "nhay": 0, "hong": (0, -.060, -.076), "hong_xoay": (14, 20, 0), "nguc": (14, 14, 0), "dau": (-42, -24, 0), "tay_P": (-.050, -.330, .330), "gay": (.05, -.80, -.60), "khuyu_P": (-.8, 0, -.2), "tay_T": (.290, .100, .450), "ngon_T": (.6, .8, .2)}),
            (1.26, "ham", {"hong": (0, -.060, -.068)}),
            (1.58, "em", {}),
        ]
    elif the == "say":                                       # tu một hơi, lảo đảo xoay một vòng rồi nện hồ lô
        keys = [
            (.34, "em", {"hong": (0, .020, -.012), "hong_xoay": (-6, 0, 0), "nguc": (-14, 0, 0), "dau": (-26, 0, 0), "chan_T": (.100, -.03, 0, 16, 0), "chan_P": (-.100, .05, 0, -20, 0),
                         "tay_P": (-.035, -.255, .650), "gay": (-.10, -.62, .78), "khuyu_P": (-.9, -.2, -.3), **HIP}),
            (.74, "em", {"tay_P": (-.035, -.245, .660), "gay": (-.08, -.50, .86), "dau": (-30, 0, 0)}),
            (.94, "em", {**WIDE, "hong": (-.040, .010, -.060), "hong_xoay": (4, -24, -10), "nguc": (4, -22, -8), "dau": (-12, 34, 10), "tay_P": (-.320, .040, .420), "gay": (-.80, .40, -.35), "khuyu_P": (-.7, .6, .1), "tay_T": (.260, -.120, .440), "huong_T": (0, -.4, .9), "ngon_T": (.7, -.6, .3), "khuyu_T": (.7, .6, -.3)}),
            (1.10, "nhanh", {**AIR, "nhay": .10, "xoay": -140, "hong": (0, 0, 0), "hong_xoay": (0, 0, 10), "nguc": (0, 0, 8), "dau": (-10, 0, 4), "tay_P": (-.340, -.100, .480), "gay": (-.97, -.20, .10)}),
            (1.34, "deu", {"nhay": .20, "xoay": -360, "hong_xoay": (-8, -10, 0), "nguc": (-12, -14, 0), "dau": (0, 22, 0), "tay_P": (-.250, .030, .680), "gay": (-.15, .60, .78), "khuyu_P": (-.9, .3, -.2)}),
            (1.48, "nhanh", {**LUNGE, "nhay": 0, "hong": (0, -.060, -.080), "hong_xoay": (14, 16, 0), "nguc": (14, 10, 0), "dau": (-42, -18, 0), "tay_P": (-.090, -.330, .350), "gay": (.05, -.93, -.36), "khuyu_P": (-.9, .1, -.2), "tay_T": (.300, .080, .470), "ngon_T": (.8, .5, .3)}),
            (1.58, "ham", {"hong": (0, -.060, -.070)}),
            (1.86, "em", {}),
        ]
    else:                                                    # quạt: gọi gió, xoay nhẹ một vòng, tỏa hơi thuốc ra bốn phía
        keys = [
            (.36, "em", {"hong": (0, 0, -.050), "nguc": (6, 14, 0), "dau": (-10, -14, 0), "chan_T": (.095, -.01, 0, 20, 0), "chan_P": (-.095, .01, 0, -20, 0), "tay_P": (-.060, -.270, .360), "gay": (.55, -.75, .10), "khuyu_P": (-.8, -.1, -.4), "tay_T": (.100, -.270, .340), "ngon_T": (-.3, -.9, .1)}),
            (.62, "em", {**AIR, "nhay": .16, "xoay": -80, "hong": (0, 0, 0), "nguc": (-5, 0, 0), "dau": (-10, 0, 0), "tay_P": (-.300, -.070, .640), "gay": (-.45, -.10, .90), "khuyu_P": (-.8, .5, -.3), "tay_T": (.310, -.060, .620), "huong_T": (0, -.3, 1), "ngon_T": (.6, -.1, .8), "khuyu_T": (.7, .5, -.4)}),
            (1.16, "deu", {"nhay": .22, "xoay": -360}),
            (1.36, "nhanh", {**WIDE, "nhay": 0, "hong": (0, -.01, -.066), "nguc": (8, 0, 0), "dau": (-26, 0, 0), "tay_P": (-.290, -.230, .430), "gay": (-.50, -.82, .25), "tay_T": (.290, -.230, .430), "huong_T": (.4, -.4, .8), "ngon_T": (.5, -.85, .1)}),
            (1.46, "ham", {"hong": (0, -.01, -.058)}),
            (1.76, "em", {}),
        ]
    return keyed([(0, "em", {}), *keys, (keys[-1][0] + .44, "em", end)], S)


def clip(name, kind):
    who = KINDS[kind]
    if name == "tuyet_ky":
        return ultimate(who["tuyet_ky"] or who["the"])
    return {"dung": idle, "chay": run, "danh": strike}[name](who["the"])


def sample(name, kind):
    """Các mốc giây và bộ điều khiển tại từng khung hình."""
    at, total = clip(name, kind)
    n = round(total * FPS)
    return [(i * total / n, at(i * total / n)) for i in range(n + 1)]


# ---------------------------------------------------------------- Tư thế cố định của đệ tử

def disciple_pose(kind):
    """Vũ khí giữ sẵn trong tay phải, tay trái buông hơi co để vung khi đi."""
    base = {**STAND, "hong": (0, 0, 0), "dau": (-13, 0, 0), "chan_T": (.0727, 0, 0, 0, 0), "chan_P": (-.0727, 0, 0, 0, 0),
            "tay_P": (-.262, -.120, .367), "gay": (-.03, .05, 1), "tay_T": (.262, -.055, .285), "huong_T": (-.1, -1, .1), "ngon_T": (.1, -.25, -1), "khuyu_T": (.6, .8, 0), "khuyu_P": (-.7, .7, -.2)}
    more = {
        "gay": {},
        "kiem": {"tay_P": (-.262, -.150, .360), "gay": (-.46, -.40, .80)},                                  # kiếm chĩa chếch lên trước
        "no": {"tay_P": (-.090, -.235, .395), "gay": (.06, -1, .06), "khuyu_P": (-.9, .3, -.4), "bam": 1, "bam_o": .150, "khuyu_T": (.9, .1, -.5)},   # hai tay bưng nỏ
        "dao": {"tay_P": (-.250, -.165, .415), "gay": (-.22, .60, .77), "khuyu_P": (-.9, .5, -.4)},          # đao vác vai
    }
    return {**base, **more[KINDS[kind]["vu_khi"]]}


def portrait_pose(kind):
    """Dáng chụp chân dung: thế đứng, đầu hơi nghiêng."""
    who = KINDS[kind]
    if who["quan"]:
        return {**disciple_pose(kind), "dau": (-2, 0, 3)}
    S = STANCE[who["the"]]
    more = {"gay": {"nguc": (0, -4, 0), "tay_T": (.075, -.215, .425)}, "o": {"tay_P": (-.262, -.105, .455), "gay": (-.18, .80, .58)}, "kiem": {"tay_P": (-.235, -.190, .400), "gay": (-.16, -.12, .98)},
            "say": {"tay_P": (-.215, -.190, .560), "gay": (-.12, -.20, -.97)}, "nem": {"tay_P": (-.215, -.190, .480)}, "quat": {"tay_P": (-.190, -.205, .455), "gay": (-.18, -.05, .98)}}
    return {**S, "dau": (-3, 4, 3), **more[who["the"]]}
