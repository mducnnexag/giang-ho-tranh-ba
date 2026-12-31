import { vnAt, vnDay } from "@giang-ho/core";
import { expect, it } from "vitest";
import { appoint, dayPart } from "../src/ui/time";

/** Thứ Tư 7/1/2026, giờ Việt Nam */
const day = vnDay(Date.UTC(2026, 0, 7, 3)), at = (d: number, h: number, m = 0) => vnAt(day + d, h, m);

it("sau nửa đêm mà sắp tới thì là khuya nay, còn lâu thì là sáng mai", () => {
  expect(appoint(at(1, 1, 11), at(0, 21, 51))).toBe("01:11 khuya nay");
  expect(dayPart(at(1, 4, 59), at(0, 17))).toBe("khuya nay");
  expect(dayPart(at(1, 1), at(0, 13))).toBe("sáng mai");
  expect(dayPart(at(0, 3), at(0, 0, 30))).toBe("khuya nay");
  expect(dayPart(at(1, 5), at(0, 23))).toBe("sáng mai");
});

it("chia buổi theo giờ", () => {
  const part = (h: number) => dayPart(at(0, h), at(0, 0));
  expect([5, 10, 11, 13, 14, 17, 18, 23].map(part)).toEqual(["sáng nay", "sáng nay", "trưa nay", "trưa nay", "chiều nay", "chiều nay", "tối nay", "tối nay"]);
});

it("xa hơn thì gọi thứ, từ một tuần thì gọi ngày", () => {
  expect(appoint(at(1, 20), at(0, 22))).toBe("20:00 tối mai");
  expect(dayPart(at(3, 20), at(0, 22))).toBe("tối thứ Bảy");
  expect(dayPart(at(4, 9), at(0, 22))).toBe("sáng Chủ nhật");
  expect(dayPart(at(7, 20), at(0, 22))).toBe("tối 14/1");
});
