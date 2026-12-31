"""Luật icon HUD, theo QUY-TAC-ICON.md. Bộ xuất và máy đo cùng đọc tệp này."""
import cv2
import numpy as np

MAU = {   # S = nền sáng, C = chủ đạo, N = nhấn, R = son
    "d": dict(S="#FBF3E0", C="#3F84B8", N="#D9A441", R="#C8402F"),
    "e": dict(S="#EAF6F0", C="#3E9C86", N="#D9B25A", R="#C24A3E"),
    "f": dict(S="#FFF8F2", C="#5FA9D4", N="#F0A38F", R="#D0483A"),
}
TAI_NGUYEN = {"res-luong": "#E3B341", "res-go": "#A9744A", "res-sat": "#8FA6B8", "res-danh-vong": None}   # Danh Vọng: màu chủ đạo của kiểu
TEN = """res-luong res-go res-sat res-danh-vong
menu-tong-dan menu-hiep-khach menu-vo-hoc menu-bang-hoi menu-bao-cao menu-tro-chuyen menu-cai-dat
sk-bi-kip sk-nam-bac sk-mua-giai sk-dao-kinh sk-ky-nhan
hd-danh hd-do-tham hd-hoi-quan hd-dieu-quan hd-rut-quan hd-dat-bay hd-giu hd-lay-sach hd-chi-tiet hd-ve-nha hd-chon-quan
tt-di tt-danh tt-ve tt-giu tt-khien
he-quyen he-kiem he-am
ct-tong_dan ct-nong_trang ct-lam_truong ct-mo_sat ct-luyen_vo ct-y_quan ct-tang_kinh ct-tuu_quan
vh-noi-cong vh-chieu-thuc vh-khinh-cong vh-tuyet-ky
phe-chinh phe-ta""".split()
HINH = [t + "-hinh" for t in TEN if t[:3] in ("hd-", "tt-")]   # bản chỉ có hình sáng, cho nút đã có đĩa sẵn
CO_HIEN = {"res": 20, "menu": 32, "sk": 28, "hd": 44, "tt": 16, "he": 28, "ct": 56, "vh": 32, "phe": 28}
SON = ("hd-danh", "tt-danh")               # chỉ hai chỗ này được dùng son

DAC = (38., 48.); LECH_NHOM = 6.; TAM = 5.; NGOAI = 3.; AN_TOAN = 16; BONG = .25
VUONG, DAI, TY = (136, 144), (152, 160), 1.12   # cạnh dài; coi là cao hoặc dẹt khi cạnh dài / cạnh ngắn từ TY
TI_LE = dict(S=(60, 12), C=(30, 12), N=(10, 12)); TI_LE_NHA = dict(S=(45, 12), C=(45, 12), N=(10, 12))   # công trình: mái vốn lớn nên được nới
HINH_DIA = (54, 72)                        # bề dài hình so với đĩa, luật ghi 60%

nha = lambda ten: ten.startswith("ct-") or ten == "menu-tong-dan"
nhom = lambda ten: ten.split("-")[0]
rgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255

def sac_do(h):
    """Ba sắc độ của một màu: tối, giữa, sáng."""
    c = rgb(h); light = float(c @ [.3, .59, .11]) > .85
    if light: return np.stack([c * np.array([.80, .79, .78], np.float32), c, c + (1 - c) * .75])
    return np.stack([c * np.array([.72, .74, .77], np.float32), c, c + (1 - c) * .38])

def bang(ten, k):
    """Các màu icon này được phép dùng."""
    m = MAU[k]
    if ten.endswith("-hinh"): return {"S": m["S"]}
    if ten == "res-danh-vong": return {"C": m["C"], "S": m["S"]}     # được dùng hai màu cho khỏi chìm
    if nhom(ten) == "res": return {"T": TAI_NGUYEN[ten] or m["C"]}
    if nhom(ten) in ("hd", "tt"): return {"S": m["S"], **({"R": m["R"]} if ten in SON else {"C": m["C"]})}
    return {q: m[q] for q in "SCN"}

lab = lambda c: cv2.cvtColor(np.asarray(c, np.float32).reshape(1, -1, 3), cv2.COLOR_RGB2LAB)[0]
