"""Xuất ba kiểu D, E, F theo luật màu và diện tích.  python xuat.py [d e f] [đầu tên...]
Blender chỉ cho hai thứ: vai màu của từng điểm và độ sáng tối. Màu do bảng của kiểu quyết định, nên không thể lạc ra ngoài bảng.
Ảnh ra ở ra/<kiểu>/, hoặc thư mục trong biến ICON_RA. Cỡ, diện tích đặc và trọng tâm được chỉnh tự động lúc xuất."""
import atexit
import os
import shutil
import sys
import tempfile
import time
import bpy
import cv2
import numpy as np
from mathutils import Matrix, Vector
import khoi
import hinh_icon
from hinh_icon import ICON, POSE
from luat import *

OUT = os.environ.get("ICON_RA") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "ra")
TAM_DIR = tempfile.mkdtemp(prefix="icon-"); atexit.register(shutil.rmtree, TAM_DIR, True)
PX = 384     # cỡ chụp, sau đó thu về 192
DICH = 43.   # diện tích đặc nhắm tới, phần trăm
VAI = {"S": (1, 0, 0), "T": (1, 0, 0), "C": (0, 1, 0), "R": (0, 1, 0), "N": (0, 0, 1)}
ALB = {"": .66, "+": .86, "-": .46}
blur = lambda a, s: cv2.GaussianBlur(a, (0, 0), s)
buoc = lambda t, a, b: (lambda u: u * u * (3 - 2 * u))(np.clip((t - a) / (b - a), 0, 1))

def san():
    """Sân chụp trống: Cycles trên CPU, 2 nhân, nền trong suốt."""
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
    sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.use_denoising = False; sc.render.threads_mode = "FIXED"; sc.render.threads = 2; sc.render.film_transparent = True
    im = sc.render.image_settings; im.file_format = "PNG"; im.color_mode = "RGBA"; im.color_depth = "16"
    cam = bpy.data.objects.new("may", bpy.data.cameras.new("may")); cam.data.type = "ORTHO"; sc.collection.objects.link(cam); sc.camera = cam
    sc.world = bpy.data.worlds.new("troi"); sc.world.use_nodes = True; return sc, cam

def chat(dung):
    m = bpy.data.materials.new("chat"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); dung(nt, nt.nodes.new("ShaderNodeOutputMaterial").inputs[0]); return m

def phang(nt, to):
    """Màu phẳng theo màu của vật, để đọc vai màu."""
    o, e = nt.nodes.new("ShaderNodeObjectInfo"), nt.nodes.new("ShaderNodeEmission"); nt.links.new(o.outputs["Color"], e.inputs[0]); nt.links.new(e.outputs[0], to)

def mot_tam(sc, obs, mat, path, spp, bounce):
    for o in obs: o.data.materials.clear(); o.data.materials.append(mat)
    sc.render.resolution_x = sc.render.resolution_y = PX; sc.cycles.samples, sc.cycles.max_bounces = spp, bounce; sc.cycles.pixel_filter_type = "BLACKMAN_HARRIS"; sc.cycles.filter_width = 1.4
    sc.view_settings.view_transform = "Raw"; sc.view_settings.look = "None"; sc.render.filepath = path; bpy.ops.render.render(write_still=True)

def dat_set(bo_goc):
    """Đất sét trắng, bo mềm cạnh trong ánh sáng."""
    def f(nt, to):
        o, d, b = nt.nodes.new("ShaderNodeObjectInfo"), nt.nodes.new("ShaderNodeBsdfDiffuse"), nt.nodes.new("ShaderNodeBevel")
        b.samples = 3; b.inputs["Radius"].default_value = bo_goc; nt.links.new(o.outputs["Color"], d.inputs["Color"]); nt.links.new(b.outputs[0], d.inputs["Normal"]); nt.links.new(d.outputs[0], to)
    return chat(f)

def bong(bo_goc):
    def f(nt, to):
        d, b = nt.nodes.new("ShaderNodeBsdfAnisotropic"), nt.nodes.new("ShaderNodeBevel"); d.inputs["Roughness"].default_value = .22; d.inputs["Color"].default_value = (1, 1, 1, 1)
        b.samples = 3; b.inputs["Radius"].default_value = bo_goc; nt.links.new(b.outputs[0], d.inputs["Normal"]); nt.links.new(d.outputs[0], to)
    return chat(f)

def troi(sc, kieu):
    nt = sc.world.node_tree; nt.nodes.clear(); out, bg = nt.nodes.new("ShaderNodeOutputWorld"), nt.nodes.new("ShaderNodeBackground"); nt.links.new(bg.outputs[0], out.inputs[0])
    tc, dot, r = nt.nodes.new("ShaderNodeTexCoord"), nt.nodes.new("ShaderNodeVectorMath"), nt.nodes.new("ShaderNodeMapRange"); dot.operation = "DOT_PRODUCT"; r.interpolation_type = "SMOOTHSTEP"
    nt.links.new(tc.outputs["Generated"], dot.inputs[0]); nt.links.new(dot.outputs["Value"], r.inputs[0]); nt.links.new(r.outputs[0], bg.inputs[0])
    d, a, b, lo, hi = {"set": ((-.25, -.15, 1), -.9, 1., .12, .95), "bong": ((-.42, -.62, .72), .86, .97, 0, 1.)}[kieu]
    dot.inputs[1].default_value = Vector(d).normalized()
    for i, v in enumerate((a, b, lo, hi)): r.inputs[i + 1].default_value = v
    bg.inputs[1].default_value = 1.

def chup(name, ks):
    """Trả về vai màu (H,W,3), độ sáng theo hai cỡ bo góc, vệt bóng, độ đặc."""
    sc, cam = san(); khoi.PARTS.clear(); khoi.STACK[:] = [Matrix()]; goc = name.removesuffix("-hinh"); hinh_icon.KHONG_DIA[0] = goc != name; turn, tip = POSE[goc]
    with khoi.at(rx=tip, rz=turn): ICON[goc]()
    back = Vector((0, -1, .24)).normalized(); cam.rotation_euler = back.to_track_quat("Z", "Y").to_euler(); bpy.context.view_layer.update()
    R = cam.matrix_world.to_3x3(); dg = bpy.context.evaluated_depsgraph_get(); rx, ux = np.array(R.col[0]), np.array(R.col[1]); obs = list(khoi.PARTS)
    P = np.concatenate([np.array([(o.matrix_world @ v.co)[:] for v in o.evaluated_get(dg).data.vertices]) for o in obs]); r, u = P @ rx, P @ ux; size = max(np.ptp(r), np.ptp(u))
    cam.location = R @ Vector(((r.min() + r.max()) / 2, (u.min() + u.max()) / 2, 0)) + back * 20; cam.data.ortho_scale = size / .9
    l = bpy.data.objects.new("nang", bpy.data.lights.new("nang", "SUN")); l.data.angle = .6; l.rotation_euler = Vector((-.62, -.60, .80)).to_track_quat("Z", "Y").to_euler(); sc.collection.objects.link(l)
    ra = []
    def anh(mat, spp, bounce, ten):
        p = f"{TAM_DIR}/{name}-{ten}.png"; mot_tam(sc, obs, mat, p, spp, bounce)
        im = cv2.imread(p, cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535; os.remove(p); return im[..., 2::-1], im[..., 3]   # tệp PNG đã chia sẵn cho độ đặc
    for o in obs: o.color = (*VAI[o["vai"][0]], 1)
    troi(sc, "set"); l.data.energy = 0; vai, a = anh(chat(phang), 32, 0, "vai")
    for o in obs: o.color = (*[ALB[o["vai"][1:]]] * 3, 1)
    l.data.energy = 1.5; ra = [anh(dat_set(size * g), 20, 1, "set")[0][..., 0] if set(ks) & set(u) else None for g, u in ((.014, "de"), (.040, "ef"))]
    troi(sc, "bong"); l.data.energy = 0; vet = anh(bong(size * .03), 12, 0, "bong")[0][..., 0] if "e" in ks else None
    return vai, ra, vet, a

def to_mau(name, k, vai, sets, vet, a):
    """Vai màu và độ sáng tối thành màu. D ba nấc gọn, E bóng như ngọc, F mịn như lụa."""
    m = MAU[k]; q = bang(name, k); hai = {"S": q.get("T") or m["S"], "C": q.get("R") or m["C"], "N": m["N"]}
    t = sets[0] if k == "d" else sets[1] if k == "f" else (sets[0] + sets[1]) / 2
    (a0, a1), (b0, b1) = {"d": ((.36, .50), (.70, .84)), "e": ((.30, .56), (.66, .92)), "f": ((.24, .58), (.62, 1.0))}[k]
    s = {"d": .8, "e": 1.2, "f": 2.0}[k]; t = blur(t * a, s) / np.maximum(blur(a, s), 1e-3)   # làm mịn mà không lẫn nền trống
    t = np.where(a > .5, t, 0); d = (a > .5).astype(np.float32); t = np.where(a > .5, t, blur(t, 1.5) / np.maximum(blur(d, 1.5), 1e-3))
    lo, hi = buoc(t, a0, a1)[..., None], buoc(t, b0, b1)[..., None]; col = 0; w = vai / np.maximum(vai.sum(2, keepdims=True), 1e-3)
    for i, c in enumerate("SCN"):
        d, g, s = sac_do(hai[c]); x = d + (g - d) * lo + (s - g) * hi
        if k == "e": x = x + (sac_do(hai[c])[2] - x) * np.clip(blur(vet, 1.2) * .9, 0, 1)[..., None]
        col = col + w[..., i:i + 1] * x
    return np.clip(col, 0, 1)

def chuan(col, a, bo=0.):
    """Phóng để cạnh dài và diện tích đặc rơi vào khoảng cho phép, rồi kéo trọng tâm về giữa khung."""
    ys, xs = np.where(a > .5); w, h = np.ptp(xs) + 1, np.ptp(ys) + 1; dai = max(w, h); lo, hi = DAI if dai / min(w, h) >= TY + .004 else VUONG
    dt = lambda c: 100 * len(xs) * (c / dai) ** 2 / 192 ** 2
    bx, by = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
    lech = lambda c: max(abs(xs.mean() - bx) * c / dai - (158.6 - w * c / dai) / 2, abs(ys.mean() - by) * c / dai - (158.6 - h * c / dai) / 2)   # phần lệch tâm không kéo về được vì chạm vùng an toàn
    c = min(np.arange(lo + 1, hi - .9, .5), key=lambda c: abs(dt(c) - DICH) + 4 * max(0, lech(c) - 4)); s = c / dai
    def ra(cx, cy):
        M = np.array([[s, 0, 95.5 - s * cx], [0, s, 95.5 - s * cy]], np.float32); p = np.dstack([col * a[..., None], a]); p = blur(p, .42 / s); return cv2.warpAffine(p, M, (192, 192), flags=cv2.INTER_LINEAR)
    ho = lambda n: max(0., (158.6 - n * s) / 2) / s   # còn xê dịch được bao nhiêu trong vùng an toàn
    p = ra(bx + np.clip(xs.mean() - bx, -ho(w), ho(w)), by + np.clip(ys.mean() - by, -ho(h), ho(h)))
    al = np.clip(p[..., 3], 0, 1); return np.clip(p[..., :3] / np.maximum(p[..., 3:], 1e-3), 0, 1), al

def ghi(path, col, a, k):
    """Một kiểu bóng đổ cho cả bộ: mềm, hơi xuống dưới, đậm nhất 25%."""
    tint = {"d": "#1d3850", "e": "#17463c", "f": "#24475e"}[k]
    sh = np.clip(np.maximum(blur(cv2.dilate(a, np.ones((3, 3))), 1.6) * .22, np.roll(blur(a, 4.), 4, 0) * .24), 0, .24)
    al = a + sh * (1 - a); c = (col * a[..., None] + rgb(tint) * (sh * (1 - a))[..., None]) / np.maximum(al[..., None], 1e-3)
    os.makedirs(os.path.dirname(path), exist_ok=True); cv2.imwrite(path, (np.dstack([c[..., ::-1], al]) * 255 + .5).clip(0, 255).astype(np.uint8), [cv2.IMWRITE_PNG_COMPRESSION, 9])

def main(args):
    ks = [a for a in args if a in MAU] or list(MAU)
    loc = [a for a in args if a not in MAU]
    for name in [t for t in TEN + HINH if any(t.startswith(a) for a in loc)] if loc else TEN + HINH:
        t0 = time.time(); vai, sets, vet, a = chup(name, ks)
        if name.endswith("-hinh"): a = a * (1 - np.clip(vai[..., 1], 0, 1))     # chi tiết màu đĩa thành lỗ, để lộ đĩa của nút
        for k in ks: ghi(f"{OUT}/{k}/{name}.png", *chuan(to_mau(name, k, vai, sets, vet, a), a), k)
        print(f"{name}: {len(khoi.PARTS)} mảnh, {time.time() - t0:.1f}s", flush=True)

if __name__ == "__main__": main(sys.argv[1:])
