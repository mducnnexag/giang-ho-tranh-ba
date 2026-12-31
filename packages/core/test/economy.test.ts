import { describe, expect, it } from "vitest";
import {
  BUILDING_IDS, ECONOMY, HERO_IDS, HERO_MAX_LEVEL, RESOURCE_IDS, TIERS, TROOP_IDS, TUTORIAL,
  addWounded, advanceEconomy, affordableIn, armyCapacity, armySlots, cancelUpgrade, claimQuest, countTroops, createRng, grant, heal, healPlan, heroPrice, heroSeats,
  infirmaryBeds, isBigQuest, isQuestDone, loseTroops, newEconomy, nextEconomyEvent, nextQuestDay, noTroops, noteQuest, outputAt, plannedLevel, plunder, questCredits,
  questGoal, questReward, recruit, resourcesAt, returnTroops, safeStock, setBuildSpeed, speedUp, storage, swapQuest, takeTroops, train, trainBatch, trainCost, trainTime, troopsOf,
  upgrade, upgradeCost, upgradeNeeds, upgradeTime, woundedCount,
  type BuildingId, type Economy, type Tier, type Troops,
} from "../src";

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const copy = (e: Economy): Economy => JSON.parse(JSON.stringify(e));
/** Môn phái đã tới cấp này ở mọi công trình, kho đầy */
function grown(cap: number): Economy {
  const e = newEconomy("thieu_lam", 0, 1);
  for (const ct of BUILDING_IDS) e.cap[ct] = cap;
  e.kho = storage(e);
  return e;
}
const rich = (e: Economy) => { e.kho = { luong: 1e6, go: 1e6, sat: 1e6 }; return e; };

describe("bảng số trong bản đặc tả", () => {
  it("khởi đầu", () => {
    const e = newEconomy("con_lon", 5, 1);
    expect(resourcesAt(e, 5)).toEqual({ luong: 800, go: 800, sat: 500 });
    expect(e.quan).toEqual(troopsOf("khinh", [600, 0, 0]));
    expect(nextEconomyEvent(e)).toBeNull();
  });
  it("giá và thời gian nâng cấp", () => {
    expect(upgradeCost("tong_dan", 2)).toEqual({ luong: 192, go: 192, sat: 115 });
    expect(upgradeCost("nong_trang", 2)).toEqual({ luong: 84, go: 84, sat: 50 });
    expect(upgradeTime("luyen_vo", 2)).toBe(72_000);
    expect(upgradeTime("tong_dan", 10) / HOUR).toBeCloseTo(35.2, 1);
  });
  it("sản lượng, kho, đạo quân", () => {
    expect([outputAt(1), outputAt(2)]).toEqual([180, 256]);
    expect(storage(grown(1)).luong).toBe(180 * 14 + 3000);
    expect([1, 3, 4, 7, 8, 10].map((c) => armySlots(grown(c)))).toEqual([1, 1, 2, 2, 3, 3]);
    expect([armyCapacity(grown(1)), armyCapacity(grown(10))]).toEqual([600, 6000]);
    expect(armyCapacity(newEconomy("con_lon", 0, 1))).toBe(552);
  });
});

describe("tài nguyên", () => {
  it("tăng theo giờ rồi dừng khi đầy kho", () => {
    const e = newEconomy("thieu_lam", 0, 1);
    expect(resourcesAt(e, 2 * HOUR).luong).toBeCloseTo(800 + 360, 6);
    expect(resourcesAt(e, 100 * DAY)).toEqual(storage(e));
    expect(resourcesAt(e, -HOUR)).toEqual(e.kho);
  });
  it("báo đúng lúc nào đủ trả, và khi kho không chứa nổi", () => {
    const e = newEconomy("thieu_lam", 0, 1), gia = { luong: 1000, go: 900, sat: 100 }, ms = affordableIn(e, gia, 0)!;
    expect(resourcesAt(e, ms).luong).toBeGreaterThanOrEqual(1000);
    expect(resourcesAt(e, ms - 1000).luong).toBeLessThan(1000);
    expect(affordableIn(e, gia, ms)).toBe(0);
    expect(affordableIn(e, { ...gia, sat: 99_999 }, 0)).toBeNull();
  });
  it("thưởng không làm tràn kho, và không lấy bớt phần đang vượt kho", () => {
    const e = grown(1), room = storage(e);
    grant(e, { luong: 1e9, go: 5, danhVong: 7 }, 0);
    expect(e.kho).toEqual(room);
    expect(e.danhVong).toBe(7);
    e.kho.luong = room.luong + 500;
    grant(e, { luong: 100 }, 0);
    expect(e.kho.luong).toBe(room.luong + 500);
  });
  it("bị cướp thì chỉ mất phần ngoài kho kín, số lấy luôn nguyên", () => {
    const e = grown(3), safe = safeStock(e), before = resourcesAt(e, 0), got = plunder(e, 0, 0.25);
    for (const id of RESOURCE_IDS) {
      expect(got[id]).toBe(Math.floor((before[id] - safe[id]) * 0.25));
      expect(e.kho[id]).toBe(before[id] - got[id]);
    }
    expect(plunder(newEconomy("thieu_lam", 0, 1), 0, 1)).toEqual({ luong: 0, go: 0, sat: 0 });
    plunder(e, 0, 99);
    expect(e.kho).toEqual(safe);
    expect(plunder(rich(e), 0, NaN)).toEqual({ luong: 0, go: 0, sat: 0 });
    expect(safeStock(grown(10)).luong).toBeGreaterThan(safeStock(grown(1)).luong * 5);
  });
});

describe("xây dựng", () => {
  it("nâng xong thì lên cấp, và sản lượng mới tính từ đúng lúc xong", () => {
    const e = grown(2), done = upgradeTime("nong_trang", 3), left = 1000 - upgradeCost("nong_trang", 3).luong;
    e.cap.tong_dan = 3;
    e.kho = { luong: 1000, go: 1000, sat: 1000 };
    expect(upgrade(e, "nong_trang", 0)).toBeNull();
    expect(nextEconomyEvent(e)).toBe(done);
    advanceEconomy(e, done + HOUR);
    expect(e.cap.nong_trang).toBe(3);
    expect(resourcesAt(e, done + HOUR).luong).toBeCloseTo(left + (outputAt(2) * done) / HOUR + outputAt(3), 6);
  });
  it("hai thợ, hai việc chờ, việc chờ tự khởi công khi máy chủ đang ngủ", () => {
    const e = rich(grown(3)), four = ["y_quan", "tuu_quan", "lam_truong", "mo_sat"] as const;
    e.cap.tong_dan = 4;
    for (const ct of four) expect(upgrade(e, ct, 0)).toBeNull();
    expect(upgrade(e, "nong_trang", 0)).toBe("hang_cho_day");
    expect([e.xay.length, e.cho.length]).toEqual([2, 2]);
    advanceEconomy(e, DAY);
    expect([e.xay.length, e.cho.length, ...four.map((c) => e.cap[c])]).toEqual([0, 0, 4, 4, 4, 4]);
  });
  it("xếp trước được việc còn đợi Tổng Đàn xong", () => {
    const e = newEconomy("thieu_lam", 0, 1), t = upgradeTime("tong_dan", 2);
    expect(upgrade(e, "nong_trang", 0)).toBe("thieu_dieu_kien");
    expect(upgradeNeeds(e, "nong_trang")).toEqual([{ ct: "tong_dan", cap: 2 }]);
    upgrade(e, "tong_dan", 0);
    expect(upgrade(e, "nong_trang", 0)).toBeNull();
    expect([e.xay.length, e.cho.length]).toEqual([1, 1]);
    advanceEconomy(e, t);
    expect(e.xay).toEqual([{ ct: "nong_trang", cap: 2, t0: t, t1: t + upgradeTime("nong_trang", 2) }]);
  });
  it("Tổng Đàn cần Luyện Võ Trường, Tàng Kinh Các và Nông Trang bằng cấp", () => {
    const e = rich(grown(3));
    e.cap.tang_kinh = 2;
    expect(upgradeNeeds(e, "tong_dan")).toEqual([{ ct: "tang_kinh", cap: 3 }]);
    expect(upgrade(e, "tong_dan", 0)).toBe("thieu_dieu_kien");
    expect(upgrade(e, "tang_kinh", 0)).toBeNull();
    expect(upgrade(e, "tong_dan", 0)).toBeNull();
  });
  it("hủy việc chờ thì hoàn đủ, việc cần tới nó cũng hủy theo", () => {
    const e = grown(3);
    e.kho = { ...storage(e) };
    const before = { ...e.kho };
    e.cap.tang_kinh = e.cap.y_quan = e.cap.tuu_quan = 2;
    e.xay = [{ ct: "y_quan", cap: 3, t0: 0, t1: HOUR }, { ct: "tuu_quan", cap: 3, t0: 0, t1: HOUR }];
    expect(upgrade(e, "tang_kinh", 0)).toBeNull();
    expect(upgrade(e, "tong_dan", 0)).toBeNull();
    expect(e.cho.map((j) => j.ct)).toEqual(["tang_kinh", "tong_dan"]);
    expect(cancelUpgrade(e, "y_quan", 0)).toBe("khong_co_viec_xay");
    expect(cancelUpgrade(e, "tang_kinh", 0)).toBeNull();
    expect(e.cho).toEqual([]);
    expect(e.kho).toEqual(before);
  });
  it("hủy việc chờ khi kho đã đầy lại thì chỉ hoàn tới sức chứa, nên hàng chờ không làm kho kín được", () => {
    const e = grown(3), room = storage(e);
    e.kho = { ...room };
    e.cap.tang_kinh = e.cap.y_quan = e.cap.tuu_quan = 2;
    e.xay = [{ ct: "y_quan", cap: 3, t0: 0, t1: HOUR }, { ct: "tuu_quan", cap: 3, t0: 0, t1: HOUR }];
    expect(upgrade(e, "tang_kinh", 0)).toBeNull();
    expect(e.kho.luong).toBeLessThan(room.luong);
    e.kho = { ...room, luong: room.luong - 10 };
    expect(cancelUpgrade(e, "tang_kinh", 0)).toBeNull();
    expect(e.kho).toEqual(room);
  });
  it("tốc độ xây chỉ áp dụng cho việc khởi công sau đó, kể cả việc chờ", () => {
    const e = rich(grown(3)), one = upgradeTime("y_quan", 4);
    e.cap.tong_dan = 4;
    for (const ct of ["y_quan", "tuu_quan", "tang_kinh"] as const) upgrade(e, ct, 0);
    setBuildSpeed(e, 3, 1000);
    expect(e.xay.map((j) => j.t1)).toEqual([one, one]);
    advanceEconomy(e, one);
    expect(e.xay[0]!.t1 - e.xay[0]!.t0).toBe(upgradeTime("tang_kinh", 4, 3));
    expect(upgradeTime("tang_kinh", 4, 3)).toBe(Math.round(one / 3));
    for (const bad of [0, -1, NaN, Infinity]) setBuildSpeed(e, bad, one);
    expect(e.tocXay).toBe(3);
  });
  it("giúp nhau thì xong sớm hơn, giúp quá tay thì xong luôn", () => {
    const e = newEconomy("thieu_lam", 0, 1), t = upgradeTime("tong_dan", 2);
    upgrade(e, "tong_dan", 0);
    expect(speedUp(e, 0, 10_000, 1000)).toBeNull();
    expect(nextEconomyEvent(e)).toBe(t - 10_000);
    expect(speedUp(e, 1, 10_000, 1000)).toBe("khong_co_viec_xay");
    speedUp(e, 0, 1e12, 2000);
    expect([e.cap.tong_dan, e.xay.length]).toEqual([2, 0]);
  });
});

describe("quân", () => {
  it("luyện xong thì quân về nhà", () => {
    const e = rich(newEconomy("thieu_lam", 0, 1));
    expect(train(e, "am", 0, 100, 0)).toBeNull();
    expect(e.kho.luong).toBe(1e6 - trainCost(0, 100).luong);
    advanceEconomy(e, trainTime(e, 0, 100) - 1);
    expect(e.quan.am[0]).toBe(0);
    advanceEconomy(e, trainTime(e, 0, 100));
    expect(e.quan.am[0]).toBe(100);
  });
  it("ra khỏi nhà rồi về, tổng số không đổi", () => {
    const e = newEconomy("thieu_lam", 0, 1);
    expect(takeTroops(e, troopsOf("quyen", [400, 0, 0]))).toBeNull();
    expect(takeTroops(e, troopsOf("quyen", [201, 0, 0]))).toBe("khong_du_quan");
    for (const bad of [0, -5, 1.5, NaN]) expect(takeTroops(e, troopsOf("quyen", [bad, 0, 0]))).toBe("khong_hop_le");
    returnTroops(e, troopsOf("quyen", [400, 0, 0]));
    expect(countTroops(e.quan)).toBe(600);
  });
  it("Y Quán đầy thì phần dư thành quân khỏe, người đang được chữa vẫn chiếm chỗ", () => {
    const e = rich(newEconomy("thieu_lam", 0, 1)), beds = infirmaryBeds(e);
    addWounded(e, troopsOf("quyen", [beds + 70, 0, 0]));
    expect([woundedCount(e), e.quan.quyen[0]]).toEqual([beds, 670]);
    heal(e, 100, 0);
    addWounded(e, troopsOf("am", [50, 0, 0]));
    expect([woundedCount(e), e.quan.am[0]]).toEqual([beds, 50]);
  });
  it("chữa thương: bậc cao trước, rẻ hơn luyện mới, xong thì về nhà", () => {
    const e = rich(grown(8));
    e.quan = noTroops();
    addWounded(e, { quyen: [100, 0, 20], khinh: [0, 10, 0], am: [0, 0, 0] });
    const plan = healPlan(e, 40);
    expect(plan.quan).toEqual({ quyen: [10, 0, 20], khinh: [0, 10, 0], am: [0, 0, 0] });
    expect(plan.gia.luong).toBeLessThan(trainCost(2, 20).luong + trainCost(1, 10).luong + trainCost(0, 10).luong);
    expect(heal(e, 40, 0)).toBeNull();
    expect(countTroops(e.thuong)).toBe(90);
    advanceEconomy(e, plan.ms);
    expect(e.quan).toEqual(plan.quan);
    expect(woundedCount(e)).toBe(90);
  });
  it("tổng đàn bị công thì mất đúng phần chết, phần nặng vào Y Quán, không bao giờ âm", () => {
    const e = newEconomy("thieu_lam", 0, 1);
    loseTroops(e, troopsOf("quyen", [200, 0, 0]), troopsOf("quyen", [50, 0, 0]));
    expect([e.quan.quyen[0], woundedCount(e)]).toEqual([350, 200]);
    loseTroops(e, troopsOf("quyen", [900, 5, 0]), troopsOf("quyen", [300, 0, 9]));
    expect([e.quan.quyen[0], woundedCount(e)]).toEqual([0, 250]);
  });
});

describe("hiệp khách và Danh Vọng", () => {
  it("mời đích danh, người sau đắt hơn người trước", () => {
    const e = grown(10);
    e.danhVong = 5000;
    let paid = 0;
    for (const id of HERO_IDS) { paid += heroPrice(e)!; expect(recruit(e, id, 0)).toBeNull(); }
    expect([heroPrice(e), heroSeats(e), e.danhVong]).toEqual([null, 8, 5000 - paid]);
    // 200 người thì phần này vẫn vừa giới hạn mỗi dòng lưu trữ
    expect(JSON.stringify(e).length).toBeLessThan(2000);
  });
  it("kinh nghiệm chỉ cho người ra trận, Tàng Kinh Các cao thì học nhanh hơn", () => {
    const learn = (cap: number) => {
      const e = grown(cap);
      e.cap.tuu_quan = 10;
      e.danhVong = 5000;
      recruit(e, "moc_an", 0);
      recruit(e, "a_tuu", 0);
      grant(e, { kinhNghiem: 20, hiepKhach: ["moc_an"] }, 0);
      return e.hiepKhach.map((h) => h.kinhNghiem);
    };
    expect(learn(1)).toEqual([20, 0]);
    expect(learn(5)).toEqual([24, 0]);
  });
});

describe("Kỳ Nhân", () => {
  it("mỗi ngày thêm 10 lượt vào nửa đêm giờ Việt Nam, tối đa 30", () => {
    const start = Date.UTC(2027, 0, 5, 10), e = newEconomy("thieu_lam", start, 1), night = nextQuestDay(start);
    expect(new Date(night).toISOString()).toBe("2027-01-05T17:00:00.000Z");
    e.viec.luot = 4;
    expect([night - 1, night, night + DAY, night + 9 * DAY].map((t) => questCredits(e, t))).toEqual([4, 14, 24, 30]);
  });
  it("việc khởi công nhìn vào trạng thái, nên làm trước rồi vẫn tính", () => {
    const e = newEconomy("thieu_lam", 0, 1);
    upgrade(e, "tong_dan", 0);
    const r = questReward(e), before = resourcesAt(e, 0);
    expect(claimQuest(e, 0)).toBeNull();
    expect([e.kho.luong, e.danhVong, e.viec.so, e.viec.dang.loai]).toEqual([before.luong + r.luong, r.danhVong, 1, "hanh_quan"]);
  });
  it("chỉ ghi nhận đúng loại việc, trại phải đủ cấp", () => {
    const e = newEconomy("thieu_lam", 0, 1);
    e.viec.dang = { loai: "dep_trai", cap: 3, can: 2 };
    noteQuest(e, { loai: "hanh_quan" });
    noteQuest(e, { loai: "dep_trai", cap: 2 });
    noteQuest(e, { loai: "dep_trai", cap: NaN });
    expect(e.viec.tienDo).toBe(0);
    for (let i = 0; i < 5; i++) noteQuest(e, { loai: "dep_trai", cap: 4 });
    expect([e.viec.tienDo, isQuestDone(e)]).toEqual([2, true]);
  });
  it("luyện và xây tự ghi nhận khi xong", () => {
    const e = rich(newEconomy("thieu_lam", 0, 1));
    e.viec.dang = { loai: "luyen", can: 30 };
    train(e, "quyen", 0, 30, 0);
    expect(isQuestDone(e)).toBe(false);
    advanceEconomy(e, HOUR);
    expect(isQuestDone(e)).toBe(true);
    e.viec = { ...e.viec, dang: { loai: "xay", can: 1 }, tienDo: 0 };
    upgrade(e, "tong_dan", HOUR);
    advanceEconomy(e, 2 * HOUR);
    expect(isQuestDone(e)).toBe(true);
  });
  it("cứ 10 việc có một thưởng lớn, đổi việc thì mất lượt mà không có thưởng", () => {
    const e = newEconomy("thieu_lam", 0, 1), plain = questReward(e);
    e.viec.xong = 9;
    expect(isBigQuest(e)).toBe(true);
    expect(questReward(e).danhVong).toBe(plain.danhVong + ECONOMY.quest.bigFame);
    expect(swapQuest(e, 0)).toBeNull();
    expect([e.viec.xong, e.viec.luot, e.danhVong]).toEqual([9, ECONOMY.start.quests - 1, 0]);
  });
  it("việc hằng ngày hợp với cấp Tổng Đàn, và cùng hạt giống thì giống nhau", () => {
    for (let cap = 1; cap <= 10; cap++) {
      const a = grown(cap), b = copy(a), seen = new Set<string>();
      for (let i = 0; i < 80; i++) {
        a.viec.luot = b.viec.luot = 5;
        swapQuest(a, 0);
        swapQuest(b, 0);
        const q = a.viec.dang;
        expect(q).toEqual(b.viec.dang);
        if (a.viec.so < TUTORIAL.length) continue;
        seen.add(q.loai);
        expect(questGoal(q)).toBeGreaterThan(0);
        if (q.loai === "dep_trai") expect(q.cap >= 1 && q.cap <= 10).toBe(true);
        if (q.loai === "xay") expect(cap).toBeLessThanOrEqual(6);
      }
      expect(seen.size).toBeGreaterThan(2);
    }
  });
});

it("mười lăm phút đầu: làm đúng theo lời Kỳ Nhân thì không lúc nào bị kẹt", () => {
  let now = 0;
  const e = newEconomy("con_lon", now, 1), log: number[] = [];
  /** Đợi tới khi lệnh được nhận, vì đang bận thợ hay thiếu tài nguyên */
  const until = (f: () => unknown) => { while (f() !== null) { now += 1000; expect(now).toBeLessThan(HOUR); } };
  while (e.viec.so < TUTORIAL.length) {
    const q = e.viec.dang;
    if (q.loai === "khoi_cong") until(() => (plannedLevel(e, q.ct) >= q.cap ? null : upgrade(e, q.ct, now)));
    else if (q.loai === "chieu_mo") until(() => recruit(e, "bach_lo", now));
    else if (q.loai === "luyen") until(() => train(e, "khinh", 0, q.can, now));
    else {
      now += 20_000;
      // Đi, đánh rồi về mất chừng ba phút
      for (let i = 0; q.loai === "dep_trai" && i < q.can; i++) { now += 3 * MIN; noteQuest(e, { loai: "dep_trai", cap: q.cap }); }
      noteQuest(e, { loai: "hanh_quan" });
    }
    until(() => claimQuest(e, now));
    log.push(now / MIN);
  }
  expect(log[0]).toBe(0);
  expect(log[4]!).toBeLessThan(8);
  expect(now / MIN).toBeLessThan(18);
  expect(e.viec.xong).toBe(10);
});

/** Mọi thứ phải luôn đúng, dù người chơi làm gì. */
function check(e: Economy, now: number): string[] {
  const bad: string[] = [], need = (ok: boolean, what: string) => { if (!ok) bad.push(what); };
  const have = resourcesAt(e, now), count = (n: number) => Number.isSafeInteger(n) && n >= 0;
  for (const id of RESOURCE_IDS) need(e.kho[id] >= 0 && Number.isFinite(have[id]) && have[id] >= 0, `tài nguyên ${id}`);
  for (const h of TROOP_IDS) need(e.quan[h].every(count) && e.thuong[h].every(count), `quân ${h}`);
  need([e.danhVong, e.viec.luot, e.viec.tienDo].every(count), "danh vọng, lượt");
  need(e.hiepKhach.every((h) => h.cap >= 1 && h.cap <= HERO_MAX_LEVEL && count(h.kinhNghiem)), "hiệp khách");
  need(e.xay.length <= 2 && e.cho.length <= 2, "hàng chờ");
  need(woundedCount(e) <= infirmaryBeds(e), "Y Quán");
  need(BUILDING_IDS.every((ct) => e.cap[ct] <= (ct === "tong_dan" ? 10 : e.cap.tong_dan)), "cấp");
  need((nextEconomyEvent(e) ?? Infinity) > now, "việc quá giờ");
  return bad;
}

/** Một việc bất kỳ, kể cả việc vô lý. Trả về hàm để áp dụng y hệt lên nhiều bản. */
function anything(rng: () => number, now: number): (e: Economy) => unknown {
  const of = <T>(a: readonly T[]): T => a[Math.floor(rng() * a.length)]!;
  const he = of(TROOP_IDS), bac = of([0, 0, 1, 2] as Tier[]), ct = of(BUILDING_IDS), id = of(HERO_IDS);
  const n = of([-3, 0, 1.5, NaN, 1, 20, 90, 400, 1500, Infinity]), k = rng();
  const pack = troopsOf(he, [Math.floor(rng() * 400), Math.floor(rng() * 40), Math.floor(rng() * 20)]);
  const event = of([{ loai: "dep_trai", cap: 10 }, { loai: "do_tham" }, { loai: "hanh_quan" }] as const);
  switch (Math.floor(rng() * 18)) {
    case 0: case 1: case 2: case 3: case 4: return (e) => upgrade(e, ct, now);
    case 5: return (e) => cancelUpgrade(e, ct, now);
    case 6: case 7: return (e) => train(e, he, bac, n, now);
    case 8: return (e) => heal(e, n, now);
    case 9: return (e) => claimQuest(e, now);
    case 10: return (e) => recruit(e, id, now);
    case 11: return (e) => grant(e, { luong: n, go: k * 900, sat: 50, danhVong: n, kinhNghiem: k * 300 }, now);
    case 12: return (e) => (k < 0.2 ? swapQuest(e, now) : noteQuest(e, event));
    case 13: return (e) => takeTroops(e, pack);
    case 14: return (e) => (k < 0.5 ? returnTroops(e, pack) : addWounded(e, pack));
    case 15: return (e) => loseTroops(e, pack, troopsOf(he, [30, 3, 1]));
    case 16: return (e) => (k < 0.3 ? setBuildSpeed(e, 1 + k * 3, now) : speedUp(e, Math.floor(k * 3), n * 1000, now));
    default: return (e) => plunder(e, now, k / 3);
  }
}

it("ngủ bao lâu, thức lúc nào cũng ra kết quả giống hệt", { timeout: 30_000 }, () => {
  for (const seed of [3, 14, 159]) {
    const rng = createRng(seed);
    let now = 1_798_700_000_000;
    const awake = newEconomy("con_lon", now, seed);
    let sleepy = copy(awake), built = 0;
    for (let step = 0; step < 500; step++) {
      const until = now + Math.floor(rng() ** 6 * 20 * HOUR), before = BUILDING_IDS.reduce((s, c) => s + awake.cap[c], 0);
      // Bản thức: chạy từng giây. Bản ngủ: chỉ dậy khi có lệnh, và mỗi lần dậy đều đọc lại từ ổ đĩa
      for (; now < until; now += 1000) advanceEconomy(awake, now);
      now = until;
      built += BUILDING_IDS.reduce((s, c) => s + awake.cap[c], 0) - before;
      sleepy = copy(sleepy);
      const act = anything(rng, now);
      // Quân ra vào nhà không cần giờ, nên máy chủ phải cho chạy tới lúc đó trước
      for (const e of [sleepy, awake]) advanceEconomy(e, now);
      expect(act(sleepy)).toEqual(act(awake));
      expect(JSON.stringify(sleepy)).toBe(JSON.stringify(awake));
    }
    expect(built).toBeGreaterThan(15);
  }
});

it("hàng nghìn lệnh ngẫu nhiên không làm tài nguyên hay số quân âm, lẻ, hoặc hỏng", () => {
  for (let seed = 1; seed <= 6; seed++) {
    const rng = createRng(seed), e = newEconomy("duong_mon", 0, seed);
    let now = 0;
    for (let i = 0; i < 2000; i++) {
      now += Math.floor(rng() ** 4 * 3 * HOUR);
      advanceEconomy(e, now);
      const before = JSON.stringify(e), r = anything(rng, now)(e);
      // Lệnh bị từ chối thì không đổi gì
      if (typeof r === "string") expect(JSON.stringify(e)).toBe(before);
      expect(check(e, now)).toEqual([]);
    }
  }
});

describe("mã lỗi", () => {
  const poor = () => ({ ...newEconomy("thieu_lam", 0, 1), kho: { luong: 0, go: 0, sat: 0 } });
  const hurt = (e: Economy) => { addWounded(e, troopsOf("quyen", [50, 0, 0])); return e; };
  it("khong_hop_le", () => {
    const e = rich(newEconomy("thieu_lam", 0, 1));
    expect(upgrade(e, "toString" as BuildingId, 0)).toBe("khong_hop_le");
    expect(train(e, "ma" as "am", 0, 5, 0)).toBe("khong_hop_le");
    expect(train(e, "am", 7 as Tier, 5, 0)).toBe("khong_hop_le");
    for (const n of [0, -1, 0.5, NaN, Infinity]) expect([train(e, "am", 0, n, 0), heal(e, n, 0)]).toEqual(["khong_hop_le", "khong_hop_le"]);
    expect(recruit(e, "constructor" as "a_tuu", 0)).toBe("khong_hop_le");
  });
  it("thieu_tai_nguyen", () => {
    expect([upgrade(poor(), "tong_dan", 0), train(poor(), "am", 0, 5, 0), heal(hurt(poor()), 5, 0)]).toEqual(Array(3).fill("thieu_tai_nguyen"));
  });
  it("cap_toi_da", () => expect(upgrade(rich(grown(10)), "tong_dan", 0)).toBe("cap_toi_da"));
  it("thieu_dieu_kien", () => expect(upgrade(rich(grown(2)), "mo_sat", 0)).toBe("thieu_dieu_kien"));
  it("hang_cho_day", () => {
    const e = rich(newEconomy("thieu_lam", 0, 1));
    for (const ct of ["tong_dan", "mo_sat", "y_quan"] as const) upgrade(e, ct, 0);
    expect(upgrade(e, "tuu_quan", 0)).toBe("hang_cho_day");
  });
  it("khong_co_viec_xay", () => expect(cancelUpgrade(grown(2), "mo_sat", 0)).toBe("khong_co_viec_xay"));
  it("bac_chua_mo, đúng cấp mở", () => {
    for (const bac of [1, 2] as const) {
      expect(train(rich(grown(TIERS[bac].unlock - 1)), "am", bac, 5, 0)).toBe("bac_chua_mo");
      expect(train(rich(grown(TIERS[bac].unlock)), "am", bac, 5, 0)).toBeNull();
    }
  });
  it("dang_luyen, dang_chua", () => {
    const e = hurt(rich(newEconomy("thieu_lam", 0, 1)));
    train(e, "am", 0, 5, 0);
    heal(e, 5, 0);
    expect([train(e, "am", 0, 5, 0), heal(e, 5, 0)]).toEqual(["dang_luyen", "dang_chua"]);
  });
  it("qua_dong", () => {
    const e = hurt(rich(newEconomy("thieu_lam", 0, 1)));
    expect([train(e, "am", 0, trainBatch(e) + 1, 0), heal(e, 51, 0)]).toEqual(["qua_dong", "qua_dong"]);
  });
  it("khong_co_thuong_binh", () => expect(heal(grown(2), 5, 0)).toBe("khong_co_thuong_binh"));
  it("thieu_danh_vong, tuu_quan_day, da_co_hiep_khach", () => {
    const e = newEconomy("thieu_lam", 0, 1);
    expect(recruit(e, "a_tuu", 0)).toBe("thieu_danh_vong");
    e.danhVong = 999;
    recruit(e, "a_tuu", 0);
    expect([recruit(e, "a_tuu", 0), recruit(e, "moc_an", 0)]).toEqual(["da_co_hiep_khach", "tuu_quan_day"]);
  });
  it("viec_chua_xong, het_luot_viec", () => {
    const e = newEconomy("thieu_lam", 0, 1);
    expect(claimQuest(e, 0)).toBe("viec_chua_xong");
    upgrade(e, "tong_dan", 0);
    e.viec.luot = 0;
    expect([claimQuest(e, 0), swapQuest(e, 0)]).toEqual(["het_luot_viec", "het_luot_viec"]);
    expect(claimQuest(e, DAY)).toBeNull();
  });
  it("khong_du_quan", () => expect(takeTroops(grown(1), troopsOf("am", [1, 0, 0]))).toBe("khong_du_quan"));
});
