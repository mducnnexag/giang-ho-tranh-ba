import { MARTIAL, MARTIALS, MARTIAL_IDS, SECTS, SECT_IDS, addMods, armyMartial, martialEffect, meridianEffect, type MartialSlots, type Mods } from "../../packages/core/src";
import { allBuilds, allMeridians, backfireText, efficiency, meanMods, meridianName, powerOf, relative, type Power } from "./martial-lab";

/**
 * Cân bằng võ học và kinh mạch. Chạy:
 *   npx esbuild tools/sim/martial.ts --bundle --platform=node --format=esm | node --input-type=module
 * Thước đo hiệu quả nằm ở martial-lab.ts. Tuyệt kỹ hiệp khách để trống, để chỉ đo phần võ học.
 */
const start = Date.now(), SIZES = [500, 2000, 5000, 20000];
const pct = (x: number) => `${x >= 1 ? "+" : "−"}${Math.abs((x - 1) * 100).toFixed(1).replace(".", ",")}%`;
const name = (s: MartialSlots) => s.map((id) => MARTIALS[id!].ten).join(" + ");
const half = (m: Mods): Mods => { const h = { ...m }; for (const k in h) h[k as keyof Mods] *= MARTIAL.companion; return h; };
const top = (e: readonly number[]) => e.reduce((b, x, i) => (x > e[b]! ? i : b), 0);
const low = (e: readonly number[]) => e.reduce((b, x, i) => (x < e[b]! ? i : b), 0);
let bad = 0;
const check = (ok: boolean, text: string) => { console.log(`${ok ? "ĐẠT  " : "HỎNG "} ${text}`); if (!ok) bad++; };

const builds = allBuilds(), powers = builds.map(powerOf), kinds = builds.map(martialEffect);
console.log(`${builds.length} cách ghép đủ 4 ô, tẩu hỏa nhập ma ${backfireText}. Số ghi so với mức trung bình.\n`);

/** Hạng tốt nhất của từng cách ghép qua mọi tình huống: 0 = đứng đầu, 1 = đứng chót */
const rank = builds.map(() => 1);
const note = (e: readonly number[]) => e.map((_, i) => i).sort((a, b) => e[b]! - e[a]!).forEach((i, r) => { rank[i] = Math.min(rank[i]!, r / e.length); });
let cao = 0, thap = 2;
const main: Record<number, number[]> = {};
for (const sect of SECT_IDS) for (const n of SIZES) {
  const e = relative(sect, n, powers, { seeds: 8 }), hi = top(e), lo = low(e);
  if (sect === "duong_mon") main[n] = e;
  note(e);
  cao = Math.max(cao, e[hi]!); thap = Math.min(thap, e[lo]!);
  console.log(`${SECTS[sect].name.padEnd(10)} ${String(n).padStart(6)} quân   cao ${pct(e[hi]!)} ${name(builds[hi]!)}\n${" ".repeat(26)}thấp ${pct(e[lo]!)} ${name(builds[lo]!)}`);
}
console.log();
check(cao <= 1.15, `cách ghép mạnh nhất vượt trung bình ${pct(cao)}, giới hạn +15%`);
check(thap >= 0.85, `cách ghép yếu nhất ${pct(thap)}, giới hạn −15%`);
check(cao ** 1.75 <= 1.15, `đo kiểu gắt hơn, tính bằng công x thủ x máu chứ không bằng số quân: mạnh nhất ${pct(cao ** 1.75)}`);

console.log("\nTheo lối ghép (Đường Môn, 5.000 quân)      số cách   trung bình   cao nhất");
const groups: [string, (i: number) => boolean][] = [
  ["Thuận tính và cộng hưởng", (i) => kinds[i]!.thuanTinh && !!kinds[i]!.congHuong],
  ["Thuận tính", (i) => kinds[i]!.thuanTinh && !kinds[i]!.congHuong],
  ["Cộng hưởng", (i) => !kinds[i]!.thuanTinh && !!kinds[i]!.congHuong],
  ["Nội công Hòa", (i) => MARTIALS[builds[i]![0]!].tinh === "hoa"],
  ["Âm Dương lẫn lộn", (i) => MARTIALS[builds[i]![0]!].tinh !== "hoa" && !kinds[i]!.thuanTinh && !kinds[i]!.tauHoa],
  ["Tẩu hỏa nhập ma", (i) => kinds[i]!.tauHoa],
];
const e5 = main[5000]!, best: number[] = [];
for (const [ten, is] of groups) {
  const v = e5.filter((_, i) => is(i));
  best.push(Math.max(...v));
  console.log(`  ${ten.padEnd(38)}${String(v.length).padStart(7)}${pct(v.reduce((s, x) => s + x, 0) / v.length).padStart(13)}${pct(Math.max(...v)).padStart(11)}`);
}
check(Math.max(...best) - Math.min(...best) <= 0.05, "cách tốt nhất của lối ghép nào cũng kém cách đứng đầu không quá 5%");

/** Hai người trong một đạo quân không dùng chung món nào. */
const order = e5.map((_, i) => i).sort((a, b) => e5[b]! - e5[a]!);
const duo = order.slice(0, 200).map((i) => armyMartial(builds[i]!, builds[order.find((j) => !builds[j]!.some((id) => builds[i]!.includes(id)))!]!));
const vsDuo = SIZES.map((n) => Math.max(...duo.map((p) => efficiency("duong_mon", n, p, addMods(meanMods(powers.map((x) => x.mods)), half(meanMods(powers.map((x) => x.mods))))))));
check(Math.max(...vsDuo) <= 1.15, `chủ tướng và người đồng hành đều mang bộ mạnh nhất: ${pct(Math.max(...vsDuo))} so với hai bộ trung bình`);

/** Hành quân: mỗi 1% tốc độ đáng giá chừng 0,45% quân, vì đuổi kịp và rút kịp cũng là thắng. */
note(e5.map((x, i) => x * (1 + 0.45 * powers[i]!.mods.toc)));
console.log("\nTừng món: cách ghép tốt nhất có món đó đứng ở tốp mấy phần trăm (mọi phái, mọi cỡ quân, có tính tốc độ)");
let te = 0;
for (const id of MARTIAL_IDS) {
  const best = Math.min(...rank.filter((_, i) => builds[i]!.includes(id))), avg = e5.filter((_, i) => builds[i]!.includes(id));
  te = Math.max(te, best);
  console.log(`  ${MARTIALS[id].ten.padEnd(24)} tốp ${(best * 100).toFixed(1).replace(".", ",").padStart(4)}%   trung bình ${pct(avg.reduce((s, x) => s + x, 0) / avg.length)}`);
}
check(te <= 0.15, `món nào cũng có mặt trong tốp 15% ở ít nhất một tình huống (tệ nhất: tốp ${(te * 100).toFixed(1).replace(".", ",")}%)`);

const mer = allMeridians(), merMods = mer.map((m) => meridianEffect(m).mods);
const pick = (e: readonly number[]) => { const o = e.map((_, i) => i).sort((a, b) => e[a]! - e[b]!); return [o[0]!, o[Math.floor(o.length / 2)]!, o.at(-1)!]; };
const withMer = (p: Power, m: Mods): Power => ({ mods: addMods(p.mods, m), tauHoa: p.tauHoa });
console.log(`\nKinh mạch 20 điểm: ${mer.length} cách rải (Công/Thủ/Hành), ghép trên cách võ học yếu nhất, giữa, mạnh nhất`);
let lech = 0;
for (const sect of SECT_IDS) for (const n of [500, 5000, 20000]) for (const i of pick(e5)) {
  const e = relative(sect, n, merMods.map((m) => withMer({ mods: powers[i]!.mods, tauHoa: false }, m)));
  const hi = top(e), lo = low(e);
  lech = Math.max(lech, e[hi]! - e[lo]!);
  if (n === 5000 && i === pick(e5)[1]) console.log(`  ${SECTS[sect].name.padEnd(10)} cao ${meridianName(mer[hi]!)} ${pct(e[hi]!)}, thấp ${meridianName(mer[lo]!)} ${pct(e[lo]!)}`);
}
check(lech <= 0.1, `chênh lệch giữa cách rải điểm mạnh nhất và yếu nhất ${(lech * 100).toFixed(1).replace(".", ",")}%, giới hạn 10%`);

const both = powers.flatMap((p) => merMods.map((m) => withMer({ mods: p.mods, tauHoa: false }, m)));
const all = relative("duong_mon", 5000, both, { rounds: 1 });
check(all[top(all)]! <= 1.15, `cộng dồn võ học với kinh mạch, ${both.length} cách: cao nhất ${pct(all[top(all)]!)}, thấp nhất ${pct(all[low(all)]!)}`);

console.log(`\n${bad ? `${bad} tiêu chí HỎNG` : "Đạt mọi tiêu chí"}. Chạy ${((Date.now() - start) / 1000).toFixed(1)} giây.`);
process.exitCode = bad ? 1 : 0;
