"""B6. Blender chụp chân dung, OpenCV tô bóng hai nấc, cắt khung và viền mực.

Ra apps/client/public/portraits/<ten>.png, 256 x 256, nền trong suốt.
"""
import tempfile
from pathlib import Path

import bpy
import cv2
import numpy as np
from mathutils import Vector

import animate
from build_model import reset, to_mesh

SIZE, BIG = 256, 1024
INK = (38, 32, 36)       # BGR


def passes(ob, cam):
    """Ba lượt chụp: màu phẳng, hướng mặt + độ sâu, sáng tối."""
    sc = bpy.context.scene
    sc.camera = cam
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.use_denoising = False
    sc.cycles.pixel_filter_type = "BOX"
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = BIG
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.image_settings.color_depth = "16"
    sc.view_settings.view_transform = "Raw"
    world = bpy.data.worlds.new("troi"); sc.world = world
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value = (1, 1, 1, 1)
    sun = bpy.data.objects.new("nang", bpy.data.lights.new("nang", "SUN"))
    sun.data.energy, sun.data.angle = 2.6, .02
    sun.rotation_euler = Vector((-.62, -.95, 1.0)).to_track_quat("Z", "Y").to_euler()
    bpy.context.collection.objects.link(sun)

    def mat(build):
        m = bpy.data.materials.new("chup"); m.use_nodes = True
        nt = m.node_tree; nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(build(nt), out.inputs[0])
        return m

    def emit(nt, sock):
        e = nt.nodes.new("ShaderNodeEmission"); nt.links.new(sock, e.inputs[0]); return e.outputs[0]

    def flat(nt):
        a = nt.nodes.new("ShaderNodeVertexColor"); a.layer_name = "Col"
        return emit(nt, a.outputs[0])

    def geo(nt):
        g, c = nt.nodes.new("ShaderNodeNewGeometry"), nt.nodes.new("ShaderNodeCameraData")
        s, j = nt.nodes.new("ShaderNodeSeparateXYZ"), nt.nodes.new("ShaderNodeCombineXYZ")
        nt.links.new(g.outputs["Normal"], s.inputs[0])
        for i in (0, 2):
            m = nt.nodes.new("ShaderNodeMath"); m.operation = "MULTIPLY_ADD"; m.inputs[1].default_value = m.inputs[2].default_value = .5
            nt.links.new(s.outputs[i], m.inputs[0]); nt.links.new(m.outputs[0], j.inputs[i])
        r = nt.nodes.new("ShaderNodeMapRange")
        r.inputs[1].default_value, r.inputs[2].default_value = cam["gan"], cam["xa"]
        nt.links.new(c.outputs["View Z Depth"], r.inputs[0]); nt.links.new(r.outputs[0], j.inputs[1])
        return emit(nt, j.outputs[0])

    def light(nt):
        d = nt.nodes.new("ShaderNodeBsdfDiffuse"); d.inputs[0].default_value = (.8, .8, .8, 1); return d.outputs[0]

    out = []
    with tempfile.TemporaryDirectory() as tmp:
        for name, build, spp, sky, bounce in (("mau", flat, 9, 0, 0), ("khoi", geo, 1, 0, 0), ("sang", light, 12, .35, 0)):
            ob.data.materials[0] = mat(build)
            bg.inputs[1].default_value = sky
            sc.cycles.samples, sc.cycles.max_bounces = spp, bounce
            sc.render.filepath = f"{tmp}/{name}.png"
            bpy.ops.render.render(write_still=True)
            out.append(cv2.imread(sc.render.filepath, cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535)
    return out


def ink(flat, geo, light):
    """Ghép ba lượt chụp thành tranh nét mực."""
    alpha = flat[:, :, 3]
    solid = (geo[:, :, 3] > .5).astype(np.uint8)
    srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.clip(c, 1e-6, None) ** (1 / 2.4) - .055)
    color = srgb(np.clip(flat[:, :, :3] / np.maximum(alpha, 1e-3)[:, :, None], 0, 1)) * 255
    # Bóng hai nấc, mép mềm một chút như màu nước
    lum = cv2.GaussianBlur(light[:, :, 1], (0, 0), 5)
    t = np.clip((lum - .30) / .10, 0, 1)[:, :, None]
    rim = np.clip((lum - .86) / .06, 0, 1)[:, :, None]
    cool = np.array([.90, .76, .74], np.float32)      # bóng ngả lam
    color = color * (cool + (1 - cool) * t) + 14 * rim
    # Nét: chỗ gãy khối, chỗ chênh độ sâu, chỗ đổi màu
    def jump(a, d):
        k = np.ones((d, d), np.uint8)
        return cv2.dilate(a, k) - cv2.erode(a, k)
    depth = jump(geo[:, :, 1], 5) > .030
    fold = (jump(cv2.GaussianBlur(geo[:, :, 0], (0, 0), 1), 5) + jump(cv2.GaussianBlur(geo[:, :, 2], (0, 0), 1), 5)) > .62
    lab = cv2.cvtColor(np.clip(srgb(np.clip(flat[:, :, :3], 0, 1)), 0, 1).astype(np.float32), cv2.COLOR_BGR2LAB)
    lab = cv2.medianBlur(lab, 5)
    paint = sum(jump(lab[:, :, i], 5) for i in range(3)) > 58
    line = ((depth | fold | paint) & (solid > 0)).astype(np.uint8)
    # Bỏ đốm vụn, làm nét liền và tròn
    n, lb, st, _ = cv2.connectedComponentsWithStats(line)
    for i in range(1, n):
        if st[i, cv2.CC_STAT_AREA] < 130:
            line[lb == i] = 0
    line = cv2.GaussianBlur(cv2.dilate(line, np.ones((2, 2), np.uint8)).astype(np.float32), (0, 0), 1.6)
    line = np.clip((line - .35) * 3.2, 0, 1)[:, :, None]
    out = color * (1 - line * .92) + np.array(INK, np.float32) * line * .92
    # Viền ngoài đậm hơn nét trong
    fat = cv2.dilate(solid, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))).astype(np.float32)
    fat = cv2.GaussianBlur(fat, (0, 0), 1.6)
    inside = cv2.erode(solid, np.ones((3, 3), np.uint8)).astype(np.float32)[:, :, None]
    rgb = out * inside + np.array(INK, np.float32) * (1 - inside)
    rgba = np.dstack([rgb * fat[:, :, None], fat * 255])          # nhân trước alpha để thu nhỏ không bị viền sáng
    small = cv2.resize(rgba, (SIZE, SIZE), interpolation=cv2.INTER_AREA)
    a = small[:, :, 3:] / 255
    small[:, :, :3] /= np.maximum(a, 1e-3)
    return np.clip(small, 0, 255).astype(np.uint8)


def portrait(name, kit, rig, out):
    reset()
    v = rig.skin(*rig.solve(animate.portrait_pose(name)), kit.v, kit.w)
    ob = to_mesh(kit, v, name, 1, [1.0] * sum(len(f) for f in kit.f), True, sharp=48)
    look, eye = Vector((.0, -.02, .70)), Vector((.52, -2.9, .98))
    cam = bpy.data.objects.new("may", bpy.data.cameras.new("may"))
    bpy.context.collection.objects.link(cam)
    cam.location = eye
    cam.rotation_euler = (look - eye).to_track_quat("-Z", "Y").to_euler()
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = .80
    cam["gan"], cam["xa"] = 2.4, 3.6
    im = ink(*passes(ob, cam))
    out.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out), im, [cv2.IMWRITE_PNG_COMPRESSION, 9])
    return im
