"""Mô tả từng nhân vật: màu, dáng, tóc, vũ khí, thế võ. Muốn thêm người thì thêm một mục ở đây.

Tên mục trùng với mã phái (đệ tử) hoặc mã hiệp khách trong packages/core/src/heroes.ts.
"""
from palette import ROLES

BASE = dict(
    ten="", quan=False,          # quan = đệ tử, không xương, vẽ số đông
    cao=1.35,                    # chiều cao trong game, tính bằng ô
    mau={},                      # màu khác với bảng màu chung (RGB)
    head=1.0, wide=1.0,          # đầu to, thân rộng
    sleeve=1.0,                  # tay áo rộng
    gau=.152, xoe=1.0,           # độ cao gấu áo, độ xòe tà áo
    brow=1.0, calm=0, may="muc", # mày rậm, đầu mày nâng, màu mày
    nu=False,                    # nữ: mắt có mi, môi đỏ
    ca_sa=False, beads=0, bead_r=.0150, bead="hat", cham_gioi=False,
    toc=None,                    # kiểu mép tóc: nam, mai, roi, trum
    bui=(),                      # búi, đuôi ngựa: mỗi mục có tâm và cỡ trong ảnh
    xoa=None,                    # tóc dài thả sau lưng: độ cao ngọn tóc
    bang=None,                   # băng đầu, độ cao giữa băng
    rau=None,                    # râu: "dai" hoặc "ram"
    mat_na=False, tai=True,      # khăn che nửa mặt, thấy tai
    vu_khi="gay", deo=(),        # vũ khí tay phải, đồ đeo thêm
    the="gay", tuyet_ky=None,    # thế võ, tuyệt kỹ riêng
)


def K(**kw):
    return {**BASE, **kw}


# Búi tóc trong ảnh: x, z ở ảnh chính diện, y ở ảnh nghiêng (dương = ra trước), bán kính ngang, sâu, cao
def bui(x, y, z, rx, ry, rz):
    return dict(x=x, y=y, z=z, rx=rx, ry=ry, rz=rz)


JADE, LEATHER = (92, 168, 132), (112, 82, 58)
KINDS = {
    # ------------------------------------------------ đệ tử và sơn tặc
    "thieu_lam": K(ten="Đệ tử Thiếu Lâm", quan=True, cao=.98, head=1.06, wide=.95, beads=11, brow=.6, calm=.011, cham_gioi=True),
    "duong_mon": K(ten="Đệ tử Đường Môn", quan=True, cao=.98, head=1.05, wide=.92, sleeve=.86, brow=.9, toc="trum", mat_na=True, tai=False,
                   mau=dict(ao=(98, 80, 158), ca_sa=JADE, dai=LEATHER, vai=(150, 142, 170), toc=(54, 44, 86)),
                   vu_khi="no", deo=("ong_ten",)),
    "con_lon": K(ten="Đệ tử Côn Lôn", quan=True, cao=.98, head=1.04, wide=.94, sleeve=1.05, brow=.7, calm=.006, toc="nam",
                 bui=(bui(0, -.050, 1.035, .058, .056, .062),),
                 mau=dict(ao=(63, 147, 184), ca_sa=(216, 230, 238), dai=(38, 62, 104), vai=(104, 118, 142), toc=(84, 62, 58)),
                 vu_khi="kiem", deo=("bao_kiem",)),
    "son_tac": K(ten="Sơn tặc", quan=True, cao=1.06, head=.97, wide=1.14, sleeve=.80, gau=.176, brow=1.7, toc="roi", bang=.862, rau="ram",
                 mau=dict(da=(218, 166, 118), ao=(158, 116, 74), ca_sa=(104, 72, 48), dai=(66, 80, 62), vai=(186, 170, 140), toc=(82, 60, 50), rau=(110, 82, 66), bang=(204, 50, 40)),
                 vu_khi="dao", deo=("vai_long",)),
    # ------------------------------------------------ hiệp khách
    "thach_tam": K(ten="Thạch Tâm", ca_sa=True, beads=9, bead_r=.0195, bead="vang", brow=1.35, cham_gioi=True),
    "moc_an": K(ten="Mộc An", cao=1.30, wide=.98, sleeve=1.12, gau=.120, ca_sa=True, beads=11, bead_r=.0165, brow=1.5, calm=.012, may="rau", rau="dai", cham_gioi=True,
                mau=dict(ao=(158, 120, 82), ca_sa=(222, 142, 38), dai=(92, 64, 52), hat=(120, 48, 34), vai=(204, 194, 176), rau=(246, 246, 243), vang=(250, 220, 126)),
                vu_khi="thien_truong", tuyet_ky="thien"),
    "duong_lac_vu": K(ten="Đường Lạc Vũ", wide=.96, sleeve=1.10, gau=.118, brow=1.0, toc="nam", xoa=.30, bui=(bui(0, -.060, 1.030, .050, .050, .055),),
                      mau=dict(ao=(82, 62, 132), ca_sa=JADE, dai=(178, 54, 66), vai=(152, 144, 172), toc=(74, 60, 78)),
                      vu_khi="o", deo=("day_buoc",), the="o"),
    "duong_tieu_mach": K(ten="Đường Tiểu Mạch", cao=1.20, head=1.06, wide=.90, sleeve=.90, gau=.165, xoe=1.08, brow=.5, calm=.004, nu=True, toc="mai",
                         bui=(bui(.158, -.030, .992, .066, .064, .064), bui(-.158, -.030, .992, .066, .064, .064)),
                         mau=dict(ao=(156, 118, 196), ca_sa=JADE, dai=(228, 180, 74), vai=(222, 214, 232), toc=(120, 76, 58)),
                         vu_khi="bom", deo=("tui", "no_buoc"), the="nem"),
    "bach_lo": K(ten="Bạch Lộ", cao=1.28, wide=.90, sleeve=1.22, gau=.092, xoe=1.10, brow=.45, calm=.006, nu=True, toc="mai", xoa=.24,
                 bui=(bui(0, -.080, 1.020, .055, .050, .048),),
                 mau=dict(ao=(206, 222, 236), ca_sa=(63, 147, 184), dai=(38, 62, 104), vai=(124, 152, 188), toc=(62, 62, 88)),
                 vu_khi="kiem", deo=("long_vu", "dai_lua"), the="kiem"),
    "han_phong": K(ten="Hàn Phong", cao=1.40, wide=1.04, brow=1.3, gau=.128, toc="nam", bui=(bui(0, -.060, 1.035, .052, .050, .058),),
                   mau=dict(ao=(46, 88, 134), ca_sa=(146, 194, 218), dai=LEATHER, vai=(206, 206, 210), toc=(200, 204, 214)),
                   vu_khi="dai_dao", deo=("ao_choang",)),
    "a_tuu": K(ten="Lữ khách A Tửu", cao=1.34, wide=1.03, sleeve=1.04, gau=.140, brow=1.2, calm=.010, toc="roi", bui=(bui(.015, -.050, 1.030, .056, .054, .052),), rau="ram",
               mau=dict(ao=(98, 134, 114), ca_sa=(182, 144, 92), dai=(132, 58, 42), vai=(196, 180, 152), toc=(76, 58, 56), rau=(112, 86, 72), ma=(236, 122, 98)),
               vu_khi="ho_lo", deo=("non_la",), the="say"),
    "to_diep": K(ten="Nữ y Tô Diệp", cao=1.27, wide=.90, sleeve=1.16, gau=.096, xoe=1.08, brow=.45, calm=.012, nu=True, toc="mai",
                 bui=(bui(0, -.235, .735, .085, .066, .074),),
                 mau=dict(ao=(126, 176, 116), ca_sa=(236, 226, 184), dai=(204, 104, 88), vai=(210, 196, 178), toc=(86, 62, 62)),
                 vu_khi="quat", deo=("gui_thuoc", "la_cai"), the="quat"),
}
QUAN = [k for k, s in KINDS.items() if s["quan"]]
HIEP_KHACH = [k for k, s in KINDS.items() if not s["quan"]]


def roles(kind):
    """Bảng màu của riêng một người: chỉ gồm những màu có mặt trong ảnh."""
    s = KINDS[kind]
    use = {"da", "ao", "ca_sa", "dai", "vai", "muc", "ma"}
    if s["beads"]:
        use.add(s["bead"])
    if s["ca_sa"]:
        use.add("vang")
    use |= {r for r in ("toc", "rau", "bang") if s[r]}
    return {n: s["mau"].get(n, c) for n, c in ROLES.items() if n in use}
