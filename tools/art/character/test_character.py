"""Ảnh concept bẩn và model lệch phải bị từ chối với lỗi rõ ràng. Không cần Blender.  Chạy: python3 -m unittest"""
import json
import tempfile
import unittest
from pathlib import Path

import cv2
import numpy as np

import animate
import measure as ms
import score
from glb import Glb
from nhan_vat import HIEP_KHACH, KINDS, QUAN
from palette import BG, ROLES
from rig import Rig

HERE = Path(__file__).parent
MODELS = HERE.parents[2] / "apps/client/public/models"
art = lambda kind, view: ms.read(HERE / f"concept/{kind}-{view}.png")
FRONT, SIDE = art("thach_tam", "chinh-dien"), art("thach_tam", "nghieng")
measure = lambda front, side: ms.measure(front, side, "thach_tam")
bgr = lambda rgb: tuple(int(v) for v in rgb[::-1])


def repaint(im, role, rgb):
    """Đổi một màu vai trò sang màu khác."""
    im = im.copy()
    near = np.linalg.norm(ms.lab(im) - ms.lab(np.array([[bgr(ROLES[role])]]))[0, 0], axis=2) < 12
    im[near] = bgr(rgb)
    return im


class Measure(unittest.TestCase):
    def test_ok(self):
        d = measure(FRONT, SIDE)
        self.assertEqual((len(d["mat"]), len(d["may"]), len(d["cham_gioi"]), len(d["hat"])), (2, 2, 6, 9))
        self.assertEqual((d["hat_mau"], d["ca_sa"]), ("vang", True))
        self.assertLess(d["gau"], d["dai"][0])
        self.assertLess(d["dai"][1], d["co"])

    def test_saved_profile_matches_art(self):
        """Hồ sơ trong kho phải đúng là số đo của ảnh trong kho."""
        for kind in KINDS:
            old = json.loads((HERE / f"ho-so/{kind}.json").read_text("utf-8"))
            new = ms.measure(art(kind, "chinh-dien"), art(kind, "nghieng"), kind)
            for key in ("dau", "than", "chan", "mat"):
                np.testing.assert_allclose(new[key], old[key], atol=.004, err_msg=f"{kind} {key}")

    def test_paper_grain_still_works(self):
        rng = np.random.default_rng(1)
        noisy = [np.clip(im + rng.normal(0, 3, im.shape), 0, 255).astype(np.uint8) for im in (FRONT, SIDE)]
        a, b = measure(FRONT, SIDE), measure(*noisy)
        np.testing.assert_allclose(np.array(a["than"])[:, 1], np.array(b["than"])[:, 1], atol=.006)

    def test_spot_on_background(self):
        im = FRONT.copy()
        cv2.circle(im, (120, 200), 9, (90, 90, 90), -1)
        with self.assertRaisesRegex(ms.ArtError, "chính diện: nền bẩn, có 1 mảng lạ"):
            measure(im, SIDE)

    def test_shadow_on_background(self):
        """Ảnh chụp giấy bị tối một góc."""
        im = SIDE.astype(float)
        im *= np.linspace(.75, 1, im.shape[1])[None, :, None]
        with self.assertRaisesRegex(ms.ArtError, "nghiêng: nền bẩn"):
            measure(FRONT, im.astype(np.uint8))

    def test_figure_cut_by_edge(self):
        im = np.roll(FRONT, 330, axis=1)
        im[:, :300] = bgr(BG)
        with self.assertRaisesRegex(ms.ArtError, "chạm mép"):
            measure(im, SIDE)

    def test_heights_differ(self):
        h, w = SIDE.shape[:2]
        m = np.array([[.95, 0, w * .025], [0, .95, h * .025]])
        with self.assertRaisesRegex(ms.ArtError, "không cùng chiều cao"):
            measure(FRONT, cv2.warpAffine(SIDE, m, (w, h), borderValue=bgr(BG)))

    def test_too_small(self):
        h, w = SIDE.shape[:2]
        m = np.array([[.6, 0, w * .2], [0, .6, h * .2]])
        with self.assertRaisesRegex(ms.ArtError, "cần ít nhất 1024"):
            measure(*(cv2.warpAffine(im, m, (w, h), borderValue=bgr(BG)) for im in (FRONT, SIDE)))

    def test_arms_against_body(self):
        """Tay dính thân thì không tách được cánh tay."""
        im = FRONT.copy()
        for x in (300, 594):                                 # chỉ lấp khe hai bên, chừa đai ở giữa
            cv2.rectangle(im, (x, 640), (x + 130, 960), bgr(ROLES["ao"]), -1)
        with self.assertRaisesRegex(ms.ArtError, "Hai tay phải dang xéo và tách khỏi thân"):
            measure(im, SIDE)

    def test_no_belt(self):
        """Tô mất đai: vài điểm viền còn sót không được tính là đai."""
        with self.assertRaisesRegex(ms.ArtError, "Không thấy đai lưng|Thiếu màu trong ảnh: dai"):
            measure(repaint(FRONT, "dai", ROLES["ao"]), SIDE)

    def test_missing_color(self):
        im = repaint(FRONT, "ao", (60, 120, 200))
        with self.assertRaisesRegex(ms.ArtError, "Thiếu màu trong ảnh: ao"):
            measure(im, SIDE)


class Score(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.file = Glb(MODELS / "thach_tam.glb")
        cls.body = score.body_only(*cls.file.meshes()["thach_tam"])

    def check(self, tris):
        with tempfile.TemporaryDirectory() as d:
            try:
                return score.check("thach_tam", tris, FRONT, SIDE, d)
            finally:
                self.assertTrue((Path(d) / "thach_tam.png").exists(), "phải luôn có ảnh tô chỗ lệch")

    def test_shipped_model_passes(self):
        front, side = self.check(self.body)
        self.assertGreater(front, score.IOU_FRONT)
        self.assertGreater(side, score.IOU_SIDE)

    def test_shifted_model(self):
        with self.assertRaisesRegex(ms.ArtError, "chính diện 0.*< 0.90"):
            self.check(self.body + [.08, 0, 0])

    def test_fat_model(self):
        with self.assertRaisesRegex(ms.ArtError, "model lệch"):
            self.check(self.body * [1.25, 1, 1])

    def test_flat_model(self):
        """Chính diện đúng nhưng mỏng như tờ giấy: ảnh nghiêng phải bắt được."""
        with self.assertRaisesRegex(ms.ArtError, r"\(nghiêng 0"):
            self.check(self.body * [1, 1, .3])

    def test_facing_backwards(self):
        """Quay lưng: bóng chính diện vẫn khớp, bóng nghiêng thấp hơn hẳn."""
        good, bad = (score.judge("x", self.body * [1, 1, k], FRONT, SIDE)[0][1] for k in (1, -1))
        self.assertLess(bad, good - .03)

    def test_diff_colors(self):
        """Đỏ = thiếu, xanh = thừa."""
        _, pic = score.judge("x", self.body + [.08, 0, 0], FRONT, SIDE)
        half = pic[:, :pic.shape[1] // 2]
        for color in ((40, 30, 225), (215, 120, 30)):
            self.assertGreater((half == color).all(2).sum(), 5000)

    def test_limits(self):
        n = len(self.file.meshes()["thach_tam"][0])
        score.limits("thach_tam", {"hiep_khach": n}, self.file.joints, self.file.clips)
        for kind in KINDS:                                   # mọi tệp trong kho đều phải trong giới hạn
            f = Glb(MODELS / f"{kind}.glb")
            sizes = {k: len(t) for k, (t, _) in f.meshes().items()}
            if kind in QUAN:
                self.assertEqual(set(sizes), {"gan", "nhe"})
                score.limits(kind, sizes)
            else:
                score.limits(kind, {"hiep_khach": sizes[kind]}, f.joints, f.clips)
        with self.assertRaisesRegex(ms.ArtError, "301 tam giác, tối đa 300"):
            score.limits("thieu_lam", {"gan": 301})
        with self.assertRaisesRegex(ms.ArtError, "14 xương"):
            score.limits("thach_tam", {}, 14, self.file.clips)
        with self.assertRaisesRegex(ms.ArtError, "động tác"):
            score.limits("thach_tam", {}, 15, {"dung": 1})

    def test_robe_is_pure_white(self):
        """Shader chỉ nhuộm màu phái vào phần trắng thuần (tổng ba kênh trên 2,9)."""
        for kind in QUAN:
            for name, (_, color) in Glb(MODELS / f"{kind}.glb").meshes().items():
                white = color[:, :3].sum(1) > 2.9
                self.assertGreater(white.sum(), 10, f"{kind} {name}")
                self.assertLess(color[~white, :3].sum(1).max(), 2.85, f"{kind} {name}: có màu quá gần trắng, sẽ bị nhuộm nhầm")


class Motion(unittest.TestCase):
    """Động tác không được làm gãy dáng: tay rời gậy, chân lún đất, vòng lặp bị giật."""

    @classmethod
    def setUpClass(cls):
        cls.rigs = {k: Rig(json.loads((HERE / f"ho-so/{k}.json").read_text("utf-8"))) for k in HIEP_KHACH}

    def poses(self, kind, clip):
        return [(t, c, *self.rigs[kind].solve(c)) for t, c in animate.sample(clip, kind)]

    def test_left_hand_stays_on_staff(self):
        for kind in (k for k in HIEP_KHACH if KINDS[k]["the"] == "gay"):
            rig, held = self.rigs[kind], 0
            for clip in ("danh", "tuyet_ky"):
                for t, c, R, P in self.poses(kind, clip):
                    if float(c.get("bam", 0)) < 1:
                        continue
                    held += 1
                    staff = R["ban_tay_P"] @ [0, -1, 0]
                    gap = rig._at(R, P, "ban_tay_T", rig.grip["_T"]) - rig._at(R, P, "ban_tay_P", rig.grip["_P"])
                    self.assertLess(np.linalg.norm(gap - staff * (gap @ staff)), .045, f"{kind} {clip} tại {t:.2f}s: tay trái rời gậy")
            self.assertGreater(held, 10, kind)

    def test_feet_above_ground(self):
        for kind, rig in self.rigs.items():
            for clip in animate.NAMES:
                for t, c, R, P in self.poses(kind, clip):
                    for s in ("_T", "_P"):
                        sole = [rig._at(R, P, "ban_chan" + s, rig.head["ban_chan" + s] * [1, 0, 0] + [0, y, 0])[2] for y in (-.10, .05)]
                        self.assertGreater(min(sole), -.02, f"{kind} {clip} tại {t:.2f}s: chân lún đất")

    def test_loops_and_returns(self):
        """dung, chay khép vòng; danh, tuyet_ky kết thúc ở đúng thế đứng, để chuyển động tác không bị giật."""
        for kind, rig in self.rigs.items():
            stand = rig.solve(animate.STANCE[KINDS[kind]["the"]])[0]
            for clip in animate.NAMES:
                p = self.poses(kind, clip)
                goal = p[0][2] if clip in ("dung", "chay") else stand
                for b in rig.bones:
                    np.testing.assert_allclose(p[-1][2][b], goal[b], atol=.02, err_msg=f"{kind} {clip} {b}")


if __name__ == "__main__":
    unittest.main()
