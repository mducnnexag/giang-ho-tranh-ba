import { describe, expect, it } from "vitest";
import { DAY_MS, inWarHours, nextVnHour, nextWarEnd, nextWarStart, vnAt, vnDay, vnTime, vnWeekday } from "../src";

const at = (iso: string) => Date.parse(`${iso}+07:00`);

describe("giờ Việt Nam", () => {
  it("đổi ngày đúng nửa đêm", () => {
    const a = at("2027-01-04T23:59:59.999"), b = at("2027-01-05T00:00:00");
    expect(vnDay(b)).toBe(vnDay(a) + 1);
    expect(vnTime(a)).toEqual({ day: vnDay(a), weekday: 1, hour: 23, minute: 59, second: 59 });
    expect(vnTime(b)).toEqual({ day: vnDay(a) + 1, weekday: 2, hour: 0, minute: 0, second: 0 });
  });
  it("không nhầm với ngày UTC", () => {
    expect(vnDay(Date.parse("2027-01-04T17:00:00Z"))).toBe(vnDay(Date.parse("2027-01-04T16:59:59Z")) + 1);
  });
  it("thứ trong tuần khớp với Date suốt 3 năm, kể cả năm nhuận và trước 1970", () => {
    for (let i = 0; i < 1100; i++) for (const from of ["2027-01-01T12:00:00", "1968-12-01T12:00:00"]) {
      const t = at(from) + i * DAY_MS;
      expect(vnWeekday(t)).toBe(new Date(t).getUTCDay());
    }
  });
  it("vnAt là phép ngược của vnTime", () => {
    const t = at("2027-02-28T20:30:00"), v = vnTime(t);
    expect(vnAt(v.day, v.hour, v.minute)).toBe(t);
  });
});

describe("khung giờ tranh đoạt", () => {
  it.each([
    ["19:59:59.999", false], ["20:00:00.000", true], ["21:59:59.999", true], ["22:00:00.000", false], ["00:00:00.000", false],
  ])("lúc %s", (h, want) => expect(inWarHours(at(`2027-01-05T${h}`))).toBe(want));

  it.each([
    ["2027-01-05T19:59:59.999", "2027-01-05T20:00:00", "2027-01-05T22:00:00"],
    ["2027-01-05T20:00:00.000", "2027-01-06T20:00:00", "2027-01-05T22:00:00"],
    ["2027-01-05T21:59:59.999", "2027-01-06T20:00:00", "2027-01-05T22:00:00"],
    ["2027-01-05T22:00:00.000", "2027-01-06T20:00:00", "2027-01-06T22:00:00"],
    ["2027-01-05T23:59:59.999", "2027-01-06T20:00:00", "2027-01-06T22:00:00"],
    ["2027-01-06T00:00:00.000", "2027-01-06T20:00:00", "2027-01-06T22:00:00"],
  ])("từ %s", (now, start, end) => {
    expect(nextWarStart(at(now))).toBe(at(start));
    expect(nextWarEnd(at(now))).toBe(at(end));
  });
  it("nextVnHour nhận cả phút", () => expect(nextVnHour(at("2027-01-05T21:15:00"), 21, 30)).toBe(at("2027-01-05T21:30:00")));
});
