"""Ảnh tô sai phải bị báo lỗi rõ ràng, ảnh tô hơi lệch màu vẫn phải nhận.  Chạy: python3 -m unittest"""
import tempfile
import unittest
from pathlib import Path

import cv2
import numpy as np

import build_map as bm
from palette import COLORS, LAND, MOUNTAIN, PASS, SITE

SRC = cv2.imread(str(bm.HERE / "ban-do.png"))
bgr = lambda k: COLORS[k][::-1]


class BuildMap(unittest.TestCase):
    def run_on(self, img):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "m.png"
            cv2.imwrite(str(p), img)
            return bm.build(p)

    def paint_blob(self, kind, to):
        """Tô đè mảng đầu tiên của một màu bằng màu khác."""
        img = SRC.copy()
        _, lab = cv2.connectedComponents(cv2.inRange(img, bgr(kind), bgr(kind)))
        img[cv2.dilate((lab == 1).astype(np.uint8), np.ones((5, 5))) > 0] = bgr(to)
        return img

    def test_ok(self):
        m = self.run_on(SRC)
        self.assertEqual((len(m["regions"]), len(m["passes"]), len(m["sites"])), (10, 15, 7))

    def test_colors_slightly_off(self):
        noisy = np.clip(SRC.astype(int) + np.random.default_rng(1).integers(-14, 15, SRC.shape), 0, 255).astype(np.uint8)
        a, b = self.run_on(SRC), self.run_on(noisy)
        self.assertEqual([p["links"] for p in a["passes"]], [p["links"] for p in b["passes"]])

    def test_missing_pass(self):
        with self.assertRaisesRegex(bm.MapError, "'passes': 14"):
            self.run_on(self.paint_blob(PASS, MOUNTAIN))

    def test_missing_site(self):
        with self.assertRaisesRegex(bm.MapError, "'sites': 6"):
            self.run_on(self.paint_blob(SITE, LAND))

    def test_hole_in_wall(self):
        """Tô nhầm cửa ải thành đất: hai vùng dính vào nhau."""
        with self.assertRaisesRegex(bm.MapError, "'regions': 9"):
            self.run_on(self.paint_blob(PASS, LAND))

    def test_wrong_size(self):
        with self.assertRaisesRegex(bm.MapError, "1024 x 1024"):
            self.run_on(SRC[:512])


if __name__ == "__main__":
    unittest.main()
