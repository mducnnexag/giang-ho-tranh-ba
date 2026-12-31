// B4. Nén .glb: bỏ dữ liệu thừa, bỏ khung hình trùng, lượng tử hóa đỉnh.
// Không dùng Draco hay Meshopt: tệp chỉ vài chục KB, thêm bộ giải nén vào trang còn nặng hơn phần tiết kiệm được.
// Chạy: node compress.mjs vao.glb ra.glb [vao2.glb ra2.glb ...]
import { NodeIO } from "@gltf-transform/core";
import { KHRONOS_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, prune, quantize, resample, weld } from "@gltf-transform/functions";
import { mkdirSync, statSync } from "node:fs";
import path from "node:path";

const io = new NodeIO().registerExtensions(KHRONOS_EXTENSIONS);
const jobs = process.argv.slice(2);
if (!jobs.length || jobs.length % 2) throw new Error("Cần từng cặp: tệp vào, tệp ra");
for (let i = 0; i < jobs.length; i += 2) {
  const [from, to] = [jobs[i], jobs[i + 1]];
  const doc = await io.read(from);
  // Chỉ lượng tử hóa thuộc tính chuẩn. _LIMB (trục và biên độ vung) giữ nguyên số thực.
  const pattern = /^(POSITION|NORMAL|COLOR|JOINTS|WEIGHTS)(_\d+)?$/;
  await doc.transform(dedup(), weld(), resample({ tolerance: 1e-4 }), prune({ keepAttributes: true }), quantize({ pattern, quantizePosition: 14, quantizeNormal: 8, quantizeColor: 8, quantizeWeight: 8, cleanup: true }));
  doc.getRoot().getAsset().generator = "giang-ho tools/art/character";
  mkdirSync(path.dirname(to), { recursive: true });
  await io.write(to, doc);
  console.log(`${path.basename(to)}: ${(statSync(from).size / 1024).toFixed(1)} KB -> ${(statSync(to).size / 1024).toFixed(1)} KB`);
}
