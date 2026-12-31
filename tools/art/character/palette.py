"""Bảng màu, kích thước và ngưỡng dùng chung cho quy trình nhân vật.

Bạn tự vẽ ảnh concept thì tô gần các màu này là đủ, bước đo sẽ lấy màu thật trong ảnh.
"""

W, H = 1024, 1280        # cỡ ảnh concept, nhân vật cao ít nhất 1024 điểm ảnh
MIN_TALL = 1024
BG = (244, 240, 229)     # nền trơn màu giấy

# Màu mẫu (RGB). Tên vai trò dùng xuyên suốt: đo, dựng khối, chấm. Người nào khác màu thì ghi ở nhan_vat.py.
ROLES = {
    "da": (240, 203, 160),      # da
    "ao": (228, 126, 38),       # áo chùng cam
    "ca_sa": (150, 42, 36),     # cà sa, viền áo
    "dai": (84, 58, 48),        # đai lưng
    "hat": (134, 84, 40),       # tràng hạt gỗ
    "vai": (226, 224, 216),     # xà cạp trắng
    "muc": (36, 32, 38),        # nét mực, giày, mắt, mày
    "vang": (236, 184, 72),     # vàng: viền cà sa, hạt lớn, đầu gậy
    "ma": (238, 150, 120),      # má hồng, không bắt buộc
    "toc": (76, 58, 56),        # tóc hoặc mũ trùm
    "rau": (110, 84, 70),       # râu, mày bạc
    "bang": (204, 50, 40),      # băng đầu
}
OPTIONAL = {"ma", "vang", "hat"}

# Ngưỡng đạt ở SPEC mục 7.2 bước B5 và mục 6.3
IOU_FRONT, IOU_SIDE = 0.90, 0.85
MAX_TRIS = {"gan": 300, "nhe": 80, "hiep_khach": 3000}
BONES = 15
CLIPS = ("dung", "chay", "danh", "tuyet_ky")
MAX_BYTES = 3 * 1024 * 1024   # tổng models/ và portraits/
