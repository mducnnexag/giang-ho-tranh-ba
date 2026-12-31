import { expect, it } from "vitest";
import { Bucket, MAX_STRIKES, QUIET_MS, quietAlarm, savePeriod, seasonOptions, today } from "../src/guard";

it("cho dồn lệnh một chút rồi giữ đúng 5 lệnh mỗi giây", () => {
  const b = new Bucket(5, 10, 0);
  expect(Array.from({ length: 12 }, () => b.take(0)).filter(Boolean)).toHaveLength(10);
  let ok = 0;
  for (let t = 1; t <= 10_000; t += 20) if (b.take(t)) ok++;
  expect(ok).toBeGreaterThanOrEqual(49);
  expect(ok).toBeLessThanOrEqual(51);
});

it("bấm nhanh rồi nghỉ thì không sao, gửi dồn dập mãi thì tới lúc bị ngắt", () => {
  const flood = (perSecond: number, seconds: number) => {
    const b = new Bucket(5, 15, 0);
    for (let i = 0; i < perSecond * seconds; i++) { b.take((i * 1000) / perSecond); if (b.flooding) return i; }
    return null;
  };
  expect(flood(1000, 1)).toBeLessThanOrEqual(15 + MAX_STRIKES + 10);
  expect(flood(60, 5)).not.toBeNull();
  // Một cú bấm loạn 40 lệnh trong một lúc, hay đều đều 15 lệnh mỗi giây, thì chỉ bị từ chối
  const b = new Bucket(5, 15, 0);
  for (let i = 0; i < 40; i++) b.take(0);
  expect(b.flooding).toBe(false);
  expect(flood(15, 600)).toBeNull();
});

it("bộ đếm IP tự xóa khi sang ngày mới", () => {
  const c = today(undefined, 0);
  c.tao.x = 5;
  expect(today(c, 86_399_999).tao.x).toBe(5);
  expect(today(c, 86_400_000).tao.x).toBeUndefined();
});

it("gần hết hạn mức ghi thì ghi thưa lại", () => {
  // Đầu ngày dùng ít thì nhịp thường, dùng nhiều thì chia đều phần còn lại, hết phần thì đợi nửa đêm UTC
  expect([0, 29_999, 35_000, 95_000].map((w) => savePeriod(15, w, 40, 14_400_000))).toEqual([15, 15, 48, 72_001]);
  expect(savePeriod(15, 60_000, 4, 14_400_000)).toBe(15); // ghi ít dòng thì vẫn nhịp thường
});

it("vắng người thì cứ 5 phút mới thức một lần, việc còn xa thì chờ đúng giờ", () => {
  expect(quietAlarm(1000, 900)).toBe(QUIET_MS);
  expect(quietAlarm(QUIET_MS + 5, QUIET_MS)).toBe(2 * QUIET_MS);
  expect(quietAlarm(9 * QUIET_MS + 7, QUIET_MS)).toBe(9 * QUIET_MS + 7);
});

it("tốc độ mùa: gõ sai thì chạy mùa thật, 0 là mở hết ngay", () => {
  expect([undefined, "", "1", "abc", "-5", "0.5", "999999"].map((t) => seasonOptions(t))).toEqual(Array(7).fill({ mua: { tocDo: 1 } }));
  expect([seasonOptions("672"), seasonOptions("0")]).toEqual([{ mua: { tocDo: 672 } }, { mua: { tuan: 3 } }]);
});
