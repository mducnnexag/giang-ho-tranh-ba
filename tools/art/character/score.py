"""B5. OpenCV chấm: chiếu model lên hai mặt phẳng rồi so bóng với ảnh concept.

Đạt khi độ trùng (IoU) từ 0,90 chính diện và 0,85 nghiêng, và không vượt giới hạn tam giác, xương, dung lượng.
Không đạt thì báo lỗi kèm ảnh cham/<ten>.png: đỏ = ảnh có mà model thiếu, xanh = model thừa ra.
"""
from pathlib import Path

import cv2
import numpy as np

from measure import ArtError, silhouette
from palette import BONES, CLIPS, IOU_FRONT, IOU_SIDE, MAX_TRIS

HERE = Path(__file__).parent


def project(tris, axis, mask):
    """Bóng của model trên khung ảnh. axis 0 = chính diện, 2 = nghiêng (mặt quay về bên phải ảnh).

    Chỉ co giãn theo chiều cao và đặt chân trùng chân, trùng trục đứng của ảnh. Không căn chỉnh gì thêm để khỏi che lỗi.
    """
    ys, xs = np.where(mask)
    top, foot = ys.min(), ys.max() + 1
    s = (foot - top) / (tris[:, :, 1].max() - min(0.0, tris[:, :, 1].min()))
    ankle = np.where(mask[int(foot - .066 * (foot - top))])[0]      # cổ chân, dưới mọi gấu áo
    cx = (ankle.min() + ankle.max()) / 2
    p = np.stack([cx + tris[:, :, axis] * s, foot - tris[:, :, 1] * s], 2)
    out = np.zeros(mask.shape, np.uint8)
    for t in np.round(p * 16).astype(np.int32):
        cv2.fillConvexPoly(out, t, 1, cv2.LINE_8, 4)
    return out


def iou(a, b):
    a, b = a > 0, b > 0
    return float((a & b).sum() / max(1, (a | b).sum()))


def diff_image(bgr, want, got):
    """Tô đỏ chỗ model thiếu, xanh chỗ model thừa, phần khớp để mờ."""
    im = cv2.addWeighted(bgr, .35, np.full_like(bgr, 255), .65, 0)
    im[(want > 0) & (got == 0)] = (40, 30, 225)
    im[(want == 0) & (got > 0)] = (215, 120, 30)
    return im


def judge(name, tris, front, side):
    """Chấm một model. tris: tam giác tư thế dang tay, không kèm vũ khí. Trả về hai điểm IoU, ảnh so."""
    pics, marks = [], []
    for bgr, axis, label in ((front, 0, "ảnh chính diện"), (side, 2, "ảnh nghiêng")):
        want = silhouette(bgr, f"{name}, {label}")
        got = project(tris, axis, want)
        marks.append(iou(want, got))
        pics.append(diff_image(bgr, want, got))
    return marks, np.hstack(pics)


def check(name, tris, front, side, out=HERE / "cham"):
    marks, pic = judge(name, tris, front, side)
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    path = out / f"{name}.png"
    cv2.imwrite(str(path), cv2.resize(pic, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA))
    bad = [f"{t} {m:.3f} < {need:.2f}" for t, m, need in (("chính diện", marks[0], IOU_FRONT), ("nghiêng", marks[1], IOU_SIDE)) if m < need]
    if bad:
        raise ArtError(f"{name}: model lệch so với ảnh concept ({'; '.join(bad)}). Xem chỗ tô đỏ ở {path}")
    return marks


def body_only(tris, colors):
    """Bỏ gậy: phụ kiện được đánh dấu bằng alpha 0."""
    return tris[colors[:, 3] > .5]


def limits(name, counts, joints=None, clips=None):
    """Giới hạn ở SPEC mục 6.3. counts: {mức: số tam giác}."""
    for k, n in counts.items():
        if n > MAX_TRIS[k]:
            raise ArtError(f"{name} ({k}): {n} tam giác, tối đa {MAX_TRIS[k]}")
    if joints is not None and joints != BONES:
        raise ArtError(f"{name}: {joints} xương, cần đúng {BONES}")
    if clips is not None and set(clips) != set(CLIPS):
        raise ArtError(f"{name}: động tác {sorted(clips)}, cần {sorted(CLIPS)}")
