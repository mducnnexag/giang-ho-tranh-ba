/** Khoảng thời gian, hai đơn vị lớn nhất: "3 ngày 4 giờ", "12 phút 5 giây". */
export function span(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000)), units = [[86400, "ngày"], [3600, "giờ"], [60, "phút"], [1, "giây"]] as const;
  const i = Math.max(0, units.findIndex(([n]) => s >= n)), [n, name] = s ? units[i]! : units[3];
  const next = units[units.indexOf(units.find((u) => u[0] === n)!) + 1], rest = next ? Math.floor((s % n) / next[0]) : 0;
  return `${Math.floor(s / n)} ${name}${rest && next ? ` ${rest} ${next[1]}` : ""}`;
}

/** Đồng hồ đếm ngược dạng 12:05. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
