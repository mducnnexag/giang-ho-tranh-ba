"""Một lệnh cho cả quy trình nhân vật, bước B1 tới B6 ở SPEC mục 7.2.

  python tools/art/character/build_character.py                     làm lại cả 4 loại quân và 8 hiệp khách
  python tools/art/character/build_character.py bach_lo son_tac     chỉ làm lại vài người
  python tools/art/character/build_character.py --giu-anh           dùng ảnh đang có trong concept/ (tranh bạn tự vẽ)

Ra:
  tools/art/character/ho-so/*.json           số đo, bảng màu, kết quả chấm
  tools/art/character/cham/*.png             ảnh so model với concept
  apps/client/public/models/*.glb            model cho game
  apps/client/public/portraits/*.png         chân dung hiệp khách cho giao diện

Muốn thêm người: thêm một mục trong nhan_vat.py.
Ảnh gộp cho chủ dự án duyệt: node tools/art/character/duyet/duyet.mjs
Bước nào không đạt thì dừng với lỗi rõ, model cũ trong game giữ nguyên.
Cần: pip install -r tools/art/requirements-character.txt và npm ci.
"""
import json
import os
import shutil
import subprocess
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context
from pathlib import Path

HERE = Path(__file__).parent
ROOT = HERE.parents[2]
PUBLIC = ROOT / "apps/client/public"


def make(kind, keep_art):
    """B1, B2, B3, B6 của một người. Mỗi người chạy ở một tiến trình riêng vì Blender chỉ mở được một cảnh."""
    import body
    import build_model
    import measure
    import paint_concept
    import portrait
    from nhan_vat import KINDS

    sys.stdout = open(os.devnull, "w")                   # Blender in rất nhiều dòng khi xuất tệp
    os.dup2(os.open(os.devnull, os.O_WRONLY), 1)
    if not keep_art:
        paint_concept.main([kind])
    d = measure.run(kind)
    rig = build_model.build(kind, d)[1]
    if not KINDS[kind]["quan"]:                          # chân dung dùng lưới mịn gấp đôi cho nét vẽ tròn
        portrait.portrait(kind, body.hero(d, fine=2), rig, HERE / f"out/chan-dung/{kind}.png")
    return kind


def main(kinds=(), keep_art=False):
    import measure
    import score
    from glb import Glb
    from nhan_vat import KINDS
    from palette import MAX_BYTES

    wrong = [k for k in kinds if k not in KINDS]
    if wrong:
        raise measure.ArtError(f"Không có nhân vật {', '.join(wrong)}. Tên đúng: {', '.join(KINDS)}")
    t0 = time.time()
    step = lambda s: print(f"[{time.time() - t0:5.1f}s] {s}", flush=True)
    todo = list(kinds) or list(KINDS)
    with ProcessPoolExecutor(min(len(todo), os.cpu_count() or 1), mp_context=get_context("spawn")) as pool:
        for k in pool.map(make, todo, [keep_art] * len(todo)):
            step(f"{k}: vẽ, đo, dựng xong")
    pairs = [str(HERE / f"out/{d}/{n}.glb") for n in todo for d in ("tho", "nen")]
    subprocess.run(["node", str(HERE / "compress.mjs"), *pairs], check=True, stdout=subprocess.DEVNULL)
    step("B4 nén xong")

    book = HERE / "ho-so/ket-qua.json"
    report = json.loads(book.read_text("utf-8")) if kinds and book.exists() else {}
    for n in todo:
        quan = KINDS[n]["quan"]
        final = Glb(HERE / f"out/nen/{n}.glb")
        counts = {("hiep_khach" if k == n else k): len(t) for k, (t, _) in final.meshes().items()}
        score.limits(n, counts, *((final.joints, final.clips) if final.joints else ()))
        # Đệ tử trong game đã vào tư thế cầm vũ khí, nên chấm bằng bản dang tay như ảnh
        tris, colors = (Glb(HERE / f"out/tho/{n}-dang-tay.glb").meshes()["gan"] if quan else final.meshes()[n])
        marks = score.check(n, score.body_only(tris, colors), *(measure.read(HERE / f"concept/{n}-{v}.png") for v in ("chinh-dien", "nghieng")))
        report[n] = {"iou": [round(m, 3) for m in marks], "tam_giac": counts, "kb": round(final.bytes / 1024, 1), "xuong": final.joints,
                     "dong_tac": {k: round(float(v), 2) for k, v in final.clips.items()}}
        print(f"        {n:16s} chính diện {marks[0]:.3f}, nghiêng {marks[1]:.3f}, tam giác {', '.join(map(str, counts.values()))}, {final.bytes / 1024:.1f} KB")
    book.write_text(json.dumps({k: report[k] for k in KINDS if k in report}, ensure_ascii=False, indent=1) + "\n", "utf-8")
    step("B5 chấm đạt")

    # Cân trước rồi mới chép, để hỏng giữa chừng thì game vẫn còn đủ model cũ
    new = {PUBLIC / sub / f"{n}.{ext}": HERE / f"out/{d}/{n}.{ext}" for n in todo for sub, d, ext in (("models", "nen", "glb"), ("portraits", "chan-dung", "png"))}
    new = {to: src for to, src in new.items() if src.exists()}
    kept = [f for s in ("models", "portraits") if (PUBLIC / s).exists() for f in (PUBLIC / s).iterdir() if f not in new]
    total = sum(f.stat().st_size for f in [*new.values(), *kept])
    if total > MAX_BYTES:
        raise measure.ArtError(f"Model và chân dung nặng {total / 1024:.0f} KB, tối đa {MAX_BYTES / 1024:.0f} KB")
    for to, src in new.items():
        to.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, to)
    step(f"B6 xong, model và chân dung nặng tổng cộng {total / 1024:.0f} KB")


if __name__ == "__main__":
    from measure import ArtError
    try:
        main([a for a in sys.argv[1:] if not a.startswith("-")], "--giu-anh" in sys.argv)
    except ArtError as e:
        sys.exit(f"LỖI NHÂN VẬT: {e}")
