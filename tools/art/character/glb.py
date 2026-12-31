"""Đọc .glb bằng numpy, đủ cho bước chấm: tam giác lúc nghỉ, xương, động tác. Hiểu cả tệp đã lượng tử hóa."""
import json
import struct
from pathlib import Path

import numpy as np

DTYPE = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
SIZE = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


class Glb:
    def __init__(self, path):
        raw = Path(path).read_bytes()
        if raw[:4] != b"glTF":
            raise ValueError(f"{path} không phải tệp .glb")
        n = struct.unpack("<I", raw[12:16])[0]
        self.j = json.loads(raw[20:20 + n])
        self.bin = raw[28 + n:]
        self.bytes = len(raw)
        nodes = self.j["nodes"]
        self.world = [None] * len(nodes)
        kids = {c for q in nodes for c in q.get("children", [])}
        for i in range(len(nodes)):
            if i not in kids:
                self._walk(i, np.eye(4))

    def _walk(self, i, parent):
        q = self.j["nodes"][i]
        if "matrix" in q:
            m = np.array(q["matrix"], float).reshape(4, 4).T
        else:
            x, y, z, w = q.get("rotation", (0, 0, 0, 1))
            m = np.eye(4)
            m[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                                  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                                  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * np.array(q.get("scale", (1, 1, 1)))
            m[:3, 3] = q.get("translation", (0, 0, 0))
        self.world[i] = parent @ m
        for c in q.get("children", []):
            self._walk(c, self.world[i])

    def data(self, i):
        a = self.j["accessors"][i]
        v = self.j["bufferViews"][a["bufferView"]]
        t, k = np.dtype(DTYPE[a["componentType"]]), SIZE[a["type"]]
        start = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        step = v.get("byteStride", t.itemsize * k)
        raw = np.frombuffer(self.bin, np.uint8, step * (a["count"] - 1) + t.itemsize * k, start)
        rows = np.lib.stride_tricks.as_strided(raw, (a["count"], t.itemsize * k), (step, 1)).copy()
        out = rows.view(t).reshape(a["count"], k)
        if a.get("normalized"):
            out = np.maximum(out / float(np.iinfo(t).max), -1)
        return out

    def meshes(self):
        """{tên: (tam giác (n,3,3) theo tọa độ glTF, màu (n,4), số tam giác)} ở tư thế nghỉ."""
        out = {}
        for i, q in enumerate(self.j["nodes"]):
            if "mesh" not in q:
                continue
            tri, col = [], []
            for p in self.j["meshes"][q["mesh"]]["primitives"]:
                a = p["attributes"]
                pos = np.c_[self.data(a["POSITION"]).astype(float), np.ones(self.j["accessors"][a["POSITION"]]["count"])]
                if "skin" in q:
                    s = self.j["skins"][q["skin"]]
                    inv = self.data(s["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
                    mats = np.stack([self.world[b] @ m for b, m in zip(s["joints"], inv)])
                    w = self.data(a["WEIGHTS_0"]).astype(float)
                    w /= w.sum(1, keepdims=True)
                    pos = np.einsum("nk,nkij,nj->ni", w, mats[self.data(a["JOINTS_0"]).astype(int)], pos)[:, :3]
                else:
                    pos = (pos @ self.world[i].T)[:, :3]
                idx = self.data(p["indices"]).ravel().astype(int) if "indices" in p else np.arange(len(pos))
                tri.append(pos[idx].reshape(-1, 3, 3))
                c = self.data(a["COLOR_0"]).astype(float) if "COLOR_0" in a else np.ones((len(pos), 4))
                col.append((c if c.shape[1] == 4 else np.c_[c, np.ones(len(c))])[idx].reshape(-1, 3, 4).mean(1))
            out[q.get("name", str(i))] = (np.concatenate(tri), np.concatenate(col))
        return out

    @property
    def joints(self):
        return max((len(s["joints"]) for s in self.j.get("skins", [])), default=0)

    @property
    def clips(self):
        return {a["name"]: max(self.j["accessors"][s["input"]]["max"][0] for s in a["samplers"]) for a in self.j.get("animations", [])}
