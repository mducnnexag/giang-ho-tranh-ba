"""Bảng màu của ảnh bản đồ. Tô lại ban-do.png bằng đúng 5 màu này rồi chạy build_map.py."""

SIZE_PX = 1024      # cạnh ảnh tô màu
SIZE = 256          # cạnh thế giới, tính bằng ô
PX = SIZE_PX // SIZE  # số điểm ảnh trên một ô

LAND, MOUNTAIN, RIVER, PASS, SITE = range(5)

# Màu RGB
COLORS = {
    LAND: (106, 168, 79),
    MOUNTAIN: (138, 138, 138),
    RIVER: (61, 133, 198),
    PASS: (204, 0, 0),
    SITE: (241, 194, 50),
}
