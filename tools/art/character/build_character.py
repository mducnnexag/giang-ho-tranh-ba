"""Một lệnh cho cả quy trình nhân vật, bước B1 tới B6 ở SPEC mục 7.2.

  python tools/art/character/build_character.py              vẽ lại ảnh concept rồi làm hết
  python tools/art/character/build_character.py --giu-anh    dùng ảnh đang có trong concept/ (tranh bạn tự vẽ)

Ra:
  tools/art/character/ho-so/*.json           số đo, bảng màu, kết quả chấm
  tools/art/character/cham/*.png             ảnh so model với concept
  apps/client/public/models/*.glb            model cho game
  apps/client/public/portraits/*.png         chân dung cho giao diện

Ảnh gộp cho chủ dự án duyệt: node tools/art/character/duyet/duyet.mjs
Bước nào không đạt thì dừng với lỗi rõ, model cũ trong game giữ nguyên.
Cần: pip install -r tools/art/requirements-character.txt và npm ci.
"""
import json
import shutil
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).parent
ROOT = HERE.parents[2]
PUBLIC = ROOT / "apps/client/public"
# tên: (tệp trong game, tệp để chấm, phần lưới đem chấm)
JOBS = {
    "de-tu": ("de-tu-thieu-lam.glb", "out/tho/de-tu-dang-tay.glb", "gan"),
    "thach-tam": ("thach-tam.glb", "out/nen/thach-tam.glb", "thach-tam"),
}


def main(keep_art=False):
    import body
    import build_model
    import measure
    import paint_concept
    import portrait
    import score
    from glb import Glb
    from palette import MAX_BYTES

    t0 = time.time()
    step = lambda s: print(f"[{time.time() - t0:5.1f}s] {s}", flush=True)
    if not keep_art:
        paint_concept.main()
        step("B1 vẽ xong ảnh concept")
    data = {n: measure.run(n) for n in JOBS}
    step("B2 đo xong: " + ", ".join(f"{n} {len(d['mau'])} màu" for n, d in data.items()))
    rigs = {}
    for n, d in data.items():
        rigs[n] = build_model.build(n, d)[1]
    step("B3 dựng xong khối, xương, động tác")
    pairs = [str(HERE / f"out/{k}/{n}.glb") for n in JOBS for k in ("tho", "nen")]
    subprocess.run(["node", str(HERE / "compress.mjs"), *pairs], check=True, stdout=subprocess.DEVNULL)
    step("B4 nén xong")

    total, report = 0, {}
    for n, (_, graded, part) in JOBS.items():
        final = Glb(HERE / f"out/nen/{n}.glb")
        total += final.bytes
        meshes = final.meshes()
        counts = {("hiep_khach" if k == n else k): len(t) for k, (t, _) in meshes.items()}
        score.limits(n, counts, *((final.joints, final.clips) if final.joints else ()))
        tris, colors = Glb(HERE / graded).meshes()[part]
        marks = score.check(n, score.body_only(tris, colors), *(measure.read(HERE / f"concept/{n}-{v}.png") for v in ("chinh-dien", "nghieng")))
        report[n] = {"iou": [round(m, 3) for m in marks], "tam_giac": counts, "kb": round(final.bytes / 1024, 1), "xuong": final.joints,
                     "dong_tac": {k: round(float(v), 2) for k, v in final.clips.items()}}
        print(f"        {n}: chính diện {marks[0]:.3f}, nghiêng {marks[1]:.3f}, tam giác {counts}, {final.bytes / 1024:.1f} KB"
              + (f", {final.joints} xương, động tác " + ", ".join(f"{k} {v:.2f}s" for k, v in final.clips.items()) if final.joints else ""))
    if total > MAX_BYTES:
        raise measure.ArtError(f"Tổng model {total / 1024:.0f} KB, tối đa {MAX_BYTES / 1024:.0f} KB")
    (HERE / "ho-so/ket-qua.json").write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n", "utf-8")
    step("B5 chấm đạt")

    (PUBLIC / "models").mkdir(parents=True, exist_ok=True)
    for n, (name, _, _) in JOBS.items():
        shutil.copyfile(HERE / f"out/nen/{n}.glb", PUBLIC / "models" / name)
        # Chân dung dùng lưới mịn gấp đôi cho nét vẽ tròn
        portrait.portrait(n, body.hero(data[n], fine=2), rigs[n], PUBLIC / f"portraits/{n}.png")
    step("B6 chụp xong chân dung")


if __name__ == "__main__":
    from measure import ArtError
    try:
        main("--giu-anh" in sys.argv)
    except ArtError as e:
        sys.exit(f"LỖI NHÂN VẬT: {e}")
