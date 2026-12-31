"""B3, phần Blender: đưa lưới vào Blender, tô bóng khuất theo đỉnh, gắn xương, ghi động tác, xuất .glb.

Ra out/tho/<ten>.glb (chưa nén). Quy ước tệp: nhìn về +Z, chân ở gốc tọa độ.
"""
import math
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

import animate
import body
from rig import Rig

HERE = Path(__file__).parent
HEIGHT = {"de-tu": .98, "thach-tam": 1.35}   # chiều cao trong game, tính bằng ô


def dirs(n):
    """n hướng rải đều trên nửa cầu, dày hơn ở gần đỉnh."""
    i = np.arange(n) + .5
    r, a = np.sqrt(i / n), np.pi * (1 + 5**.5) * i
    return np.stack([r * np.cos(a), r * np.sin(a), np.sqrt(1 - i / n)], 1)


HEMI = dirs(28)


def shade(kit, verts, reach=.30, strength=.5):
    """Độ khuất sáng tại từng góc mặt, 1 = thoáng. Tính sẵn nên lúc chơi không tốn gì."""
    v = [Vector(p) for p in verts]
    ground = [Vector(p) for p in ((-9, -9, -.001), (9, -9, -.001), (9, 9, -.001), (-9, 9, -.001))]
    n = len(v)
    tree = BVHTree.FromPolygons(v + ground, [*kit.f, (n, n + 1, n + 2, n + 3)])
    me = bpy.data.meshes.new("tam"); me.from_pydata(v, [], kit.f); me.update()
    out, cache = [], {}
    for p in me.polygons:
        for i in p.vertices:
            nor = me.vertices[i].normal if kit.soft[p.index] else p.normal
            key = (i, round(nor.x, 2), round(nor.y, 2), round(nor.z, 2))
            if key not in cache:
                c = sum((v[j] for j in p.vertices), Vector()) / len(p.vertices)
                o = v[i].lerp(c, .12) + nor * .006
                q = nor.to_track_quat("Z", "Y").to_matrix()
                far = 0.0
                for h in HEMI:
                    hit = tree.ray_cast(o, q @ Vector(h), reach)[3]
                    far += 1 if hit is None else (hit / reach) ** .7
                # Da (mặt, tai, bàn tay trong ống tay rộng) giữ sáng để còn thấy rõ
                bare = any(b == "dau" or b.startswith("ban_tay") for b in kit.w[i])
                cache[key] = 1 - strength * (.4 if bare else 1) * (1 - far / len(HEMI))
            out.append(cache[key])
    bpy.data.meshes.remove(me)
    return out


def to_mesh(kit, verts, name, scale, ao, bake_ao, sharp=None):
    """bake_ao: nhân thẳng vào màu. Không thì cất ở kênh alpha để shader nhân sau khi nhuộm màu phái."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([Vector(p) * scale for p in verts], [], kit.f)
    me.update()
    ca = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
    i = 0
    for p in me.polygons:
        p.use_smooth = kit.soft[p.index]
        for _ in p.vertices:
            c, a = kit.c[p.index], ao[i]
            # hiệp khách: alpha 0 đánh dấu phụ kiện (gậy) để bước chấm bỏ qua
            ca.data[i].color = (*(np.clip(c * a, 0, 1) if bake_ao else c), (0.0 if kit.extra[p.index] else 1.0) if bake_ao else a)
            i += 1
    if sharp:
        me.set_sharp_from_angle(angle=math.radians(sharp))
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(material())
    return ob


def material():
    m = bpy.data.materials.get("mau_dinh")
    if m:
        return m
    m = bpy.data.materials.new("mau_dinh")
    m.use_nodes = True
    m.use_backface_culling = False
    nt = m.node_tree
    a = nt.nodes.new("ShaderNodeVertexColor"); a.layer_name = "Col"
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = 1
    nt.links.new(a.outputs[0], bsdf.inputs["Base Color"])
    return m


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = animate.FPS


def export(path, **kw):
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                              export_yup=True, export_attributes=True, export_extras=False, **kw)


def build_hero(name, d):
    reset()
    kit, rig, k = body.hero(d), Rig(d), HEIGHT[name]
    ao = shade(kit, kit.v)
    ob = to_mesh(kit, kit.v, name, k, ao, True, sharp=48)
    for b in rig.bones:
        g = ob.vertex_groups.new(name=b)
        for i, w in enumerate(kit.w):
            if w.get(b):
                g.add([i], w[b], "REPLACE")
    arm = bpy.data.objects.new("xuong", bpy.data.armatures.new("xuong"))
    bpy.context.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    for n, (par, h, t) in rig.bones.items():
        e = arm.data.edit_bones.new(n)
        e.head, e.tail = Vector(h) * k, Vector(t) * k
        e.parent = arm.data.edit_bones[par] if par else None
    bpy.ops.object.mode_set(mode="OBJECT")
    ob.parent = arm
    ob.modifiers.new("xuong", "ARMATURE").object = arm
    rest = {n: np.array(arm.data.bones[n].matrix_local.to_3x3()) for n in rig.bones}
    arm.animation_data_create()
    for clip in animate.CLIPS:
        act = bpy.data.actions.new(clip)
        arm.animation_data.action = act
        last = {}
        for t, c in animate.sample(clip):
            R, P = rig.solve(c)
            f = t * animate.FPS
            for n, (par, h, _) in rig.bones.items():
                pb = arm.pose.bones[n]
                local = (R[par].T if par else np.eye(3)) @ R[n]
                q = Matrix(rest[n].T @ local @ rest[n]).to_quaternion()
                if n in last and q.dot(last[n]) < 0:
                    q.negate()
                last[n] = q
                pb.rotation_quaternion = q
                pb.keyframe_insert("rotation_quaternion", frame=f)
                if not par:
                    pb.location = Vector(rest[n].T @ (P[n] - h) * k)
                    pb.keyframe_insert("location", frame=f)
    export(HERE / f"out/tho/{name}.glb", export_animations=True, export_animation_mode="ACTIONS", export_force_sampling=True, export_optimize_animation_size=True,
           export_skins=True, export_def_bones=False, export_rest_position_armature=True)
    return kit, rig


def build_disciple(name, d):
    """Hai bản đệ tử trong một tệp, và một tệp dáng dang tay chỉ để chấm với ảnh concept."""
    rig = Rig(d)
    kits = {"gan": body.disciple(d), "nhe": body.disciple_lite(d)}
    k = HEIGHT[name]
    for file, posed in ((f"out/tho/{name}-dang-tay.glb", False), (f"out/tho/{name}.glb", True)):
        reset()
        for part, kit in kits.items():
            v = rig.skin(*rig.solve(animate.disciple_pose()), kit.v, kit.w) if posed else np.array(kit.v)
            ob = to_mesh(kit, v, part, k, shade(kit, v, strength=.5), not posed)
            a = ob.data.attributes.new("_limb", "FLOAT_VECTOR", "POINT")
            for i, (amp, pivot) in enumerate(kit.limb):
                a.data[i].vector = (amp, pivot * k, 0)
        export(HERE / file, export_animations=False)
    return kits, rig


def build(name, d):
    return build_disciple(name, d) if name == "de-tu" else build_hero(name, d)
