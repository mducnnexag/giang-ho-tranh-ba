"""Hộp khối: dựng từng mảnh hình bằng số, mỗi mảnh mang một vai màu. Mặt trước hướng về -Y, cao là +Z."""
import math
import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

PARTS = []          # các mảnh của icon đang dựng
STACK = [Matrix()]  # phép đặt đang áp dụng


class at:
    """with at(x, y, z, rx, ry, rz, s): mọi mảnh bên trong được dời, xoay (độ), phóng theo."""
    def __init__(self, x=0, y=0, z=0, rx=0, ry=0, rz=0, s=1):
        s = (s, s, s) if np.isscalar(s) else s
        self.m = Matrix.Translation((x, y, z)) @ Euler([math.radians(q) for q in (rx, ry, rz)]).to_matrix().to_4x4() @ Matrix.Diagonal((*s, 1))

    def __enter__(self): STACK.append(STACK[-1] @ self.m)
    def __exit__(self, *a): STACK.pop()

def part(v, f, mat, bevel=0., smooth=False, seg=2, thick=0., sub=0):
    me = bpy.data.meshes.new("m")
    me.from_pydata([tuple(map(float, p)) for p in v], [], [tuple(q) for q in f])
    me.validate(); me.update()
    ob = bpy.data.objects.new(mat, me)
    bpy.context.collection.objects.link(ob)
    ob.matrix_world = STACK[-1]
    b = bmesh.new(); b.from_mesh(me); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(me); b.free()
    if thick:
        q = ob.modifiers.new("d", "SOLIDIFY"); q.thickness = thick; q.offset = 0
    if bevel:
        q = ob.modifiers.new("v", "BEVEL"); q.width = bevel; q.segments = seg; q.limit_method = "ANGLE"; q.angle_limit = math.radians(35)
    if sub:
        q = ob.modifiers.new("m", "SUBSURF"); q.levels = q.render_levels = sub
    for p in me.polygons: p.use_smooth = smooth
    if bevel and not smooth:
        for p in me.polygons: p.use_smooth = False
    ob["vai"] = mat
    PARTS.append(ob)
    return ob

def arc(cx, cz, r, a0, a1, n=16, rz=None):
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cz + (rz or r) * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]

def circle(r, n=24, cx=0, cz=0): return arc(cx, cz, r, 0, 360, n)[:-1]

def star(n, r1, r2, turn=90):
    return [((r1 if i % 2 == 0 else r2) * math.cos(math.radians(turn + 180 * i / n)), (r1 if i % 2 == 0 else r2) * math.sin(math.radians(turn + 180 * i / n))) for i in range(2 * n)]

def soft(pts, k=2):
    """Bo tròn góc đa giác."""
    for _ in range(k):
        out = []
        for i, p in enumerate(pts):
            q = pts[(i + 1) % len(pts)]
            out += [(p[0] * .75 + q[0] * .25, p[1] * .75 + q[1] * .25), (p[0] * .25 + q[0] * .75, p[1] * .25 + q[1] * .75)]
        pts = out
    return pts

def box(x, y, z, w, d, h, mat, bevel=.03, **kw):
    v = [(x + i * w / 2, y + j * d / 2, z + k * h / 2) for k in (-1, 1) for j in (-1, 1) for i in (-1, 1)]
    return part(v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], mat, bevel, **kw)

def plate(pts, y, d, mat, bevel=.03, **kw):
    """Đa giác (x, z) dày d, mặt trước ở y."""
    n = len(pts)
    v = [(x, y, z) for x, z in pts] + [(x, y + d, z) for x, z in pts]
    return part(v, [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], mat, bevel, **kw)

def lathe(prof, mat, seg=28, smooth=True, bevel=0., arc_to=360, **kw):
    """Tiện tròn quanh trục Z. prof: (bán kính, cao) từ dưới lên."""
    v, f = [], []
    n = len(prof)
    for i in range(seg):
        a = 2 * math.pi * i / seg
        v += [(r * math.cos(a), r * math.sin(a), z) for r, z in prof]
    for i in range(seg):
        j = (i + 1) % seg
        f += [(i * n + k, j * n + k, j * n + k + 1, i * n + k + 1) for k in range(n - 1)]
    f += [tuple(i * n for i in range(seg))[::-1], tuple(i * n + n - 1 for i in range(seg))]
    ob = part(v, f, mat, bevel, smooth, **kw)
    if smooth:
        q = ob.modifiers.new("canh", "EDGE_SPLIT"); q.split_angle = math.radians(38)
    return ob

def ball(x, y, z, rx, ry, rz, mat, seg=24, rows=14):
    v, f = [(0, 0, -1)], []
    for j in range(1, rows):
        t = math.pi * j / rows - math.pi / 2
        v += [(math.cos(t) * math.cos(2 * math.pi * i / seg), math.cos(t) * math.sin(2 * math.pi * i / seg), math.sin(t)) for i in range(seg)]
    v.append((0, 0, 1))
    k = lambda j, i: 1 + (j - 1) * seg + i % seg
    for i in range(seg):
        f += [(0, k(1, i + 1), k(1, i)), (len(v) - 1, k(rows - 1, i), k(rows - 1, i + 1))]
        f += [(k(j, i), k(j, i + 1), k(j + 1, i + 1), k(j + 1, i)) for j in range(1, rows - 1)]
    return part([(x + p[0] * rx, y + p[1] * ry, z + p[2] * rz) for p in v], f, mat, smooth=True)

def tube(path, r, mat, seg=10, flat=1., smooth=True, caps=True):
    """Ống chạy theo đường 3D. r là số hoặc danh sách theo điểm. flat < 1 thì dẹt theo chiều sâu."""
    P = [Vector(p) for p in path]; n = len(P)
    R = [r] * n if np.isscalar(r) else list(r)
    v, f = [], []
    for i, p in enumerate(P):
        t = (P[min(i + 1, n - 1)] - P[max(i - 1, 0)]).normalized()
        side = t.cross(Vector((0, 1, 0)))
        side = side.normalized() if side.length > 1e-4 else Vector((1, 0, 0))
        up = side.cross(t).normalized()
        v += [p + side * R[i] * math.cos(2 * math.pi * k / seg) + up * R[i] * flat * math.sin(2 * math.pi * k / seg) for k in range(seg)]
    for i in range(n - 1):
        f += [(i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k) for k in range(seg)]
    if caps: f += [tuple(range(seg)), tuple((n - 1) * seg + k for k in range(seg))[::-1]]
    return part(v, f, mat, smooth=smooth)

def ring(R, r, mat, seg=36, x=0, y=0, z=0, flat=1.):
    """Vòng xuyến đứng, quay mặt ra trước."""
    v, f, m = [], [], 12
    for i in range(seg):
        a = 2 * math.pi * i / seg
        v += [(x + (R + r * math.cos(2 * math.pi * k / m)) * math.cos(a), y + r * flat * math.sin(2 * math.pi * k / m), z + (R + r * math.cos(2 * math.pi * k / m)) * math.sin(a)) for k in range(m)]
    for i in range(seg):
        f += [(i * m + k, ((i + 1) % seg) * m + k, ((i + 1) % seg) * m + (k + 1) % m, i * m + (k + 1) % m) for k in range(m)]
    return part(v, f, mat, smooth=True)

def roof(w, d, h, z, mat, lift=.16, top=.32, trim=None, ridge=True, depth_top=.04, n=6, m=8, curve=1.7):
    """Mái đao cong, bốn góc hếch."""
    rows = []
    for i in range(n + 1):
        t = i / n
        hw, hd = w / 2 * (top + (1 - top) * t), d / 2 * (depth_top + (1 - depth_top) * t)
        zz = z + h * (1 - t) ** curve
        row = []
        per = [(-1 + 2 * k / m, -1) for k in range(m)] + [(1, -1 + 2 * k / m) for k in range(m)] + [(1 - 2 * k / m, 1) for k in range(m)] + [(-1, 1 - 2 * k / m) for k in range(m)]
        for px, py in per:
            c = (min(abs(px), abs(py))) ** 3 * t ** 2.2
            row.append((px * hw * (1 + .06 * c), py * hd * (1 + .06 * c), zz + lift * c))
        rows.append(row)
    v = [p for r in rows for p in r]; k = len(rows[0])
    f = [(i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j) for i in range(n) for j in range(k)] + [tuple(range(k))]
    part(v, f, mat, smooth=False, thick=.045)
    if trim:
        e = [(p[0], p[1], p[2] - .035) for p in rows[-1]]
        tube(e + e[:1], .035, trim, seg=6, caps=False)
    if ridge:
        tw = w / 2 * top
        tube([(-tw * 1.12, 0, z + h + .10), (-tw * .9, 0, z + h + .02), (0, 0, z + h + .02), (tw * .9, 0, z + h + .02), (tw * 1.12, 0, z + h + .10)], [.03, .055, .05, .055, .03], trim or mat, seg=8)
