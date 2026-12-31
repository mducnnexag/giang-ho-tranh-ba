import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

// Đo mọi bảng lớn bằng máy: chữ nằm gọn trong nút, dải nền chỉ cao một dòng, không gạch chân, không tràn, nút vừa ngón tay.

const check = (page: Page) => page.evaluate(() => {
  const bad: string[] = [], root = document.querySelector("#hud .khung .bang")!, zoom = Number(getComputedStyle(document.querySelector("#hud .khung")!).zoom) || 1;
  const name = (e: Element) => `${e.tagName.toLowerCase()}.${[...e.classList].join(".")} "${(e.getAttribute("aria-label") ?? e.textContent ?? "").trim().slice(0, 30)}"`;
  const lines = (e: Element) => { const out: DOMRect[] = [], w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode()); ) if (!n.parentElement!.closest(".sr")) { const r = document.createRange(); r.selectNodeContents(n); out.push(...[...r.getClientRects()].filter((q) => q.width > 1)); } return out; };
  const frame = root.getBoundingClientRect();
  for (const e of root.querySelectorAll<HTMLElement>("*")) {
    const s = getComputedStyle(e), r = e.getBoundingClientRect();
    if (!r.width || !r.height || s.visibility === "hidden" || e.closest(".sr")) continue;
    if (/underline/.test(s.textDecorationLine)) bad.push(`gạch chân: ${name(e)}`);
    for (const p of ["", "::before", "::after"]) {
      const q = getComputedStyle(e, p || null);
      if ((!p || q.content !== "none") && /the-chon|dai-ten/.test(q.backgroundImage + q.borderImageSource) && (p ? parseFloat(q.height) : e.offsetHeight) > 60) bad.push(`dải nền quá cao: ${name(e)}`);
    }
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
    if (own && parseFloat(s.fontSize) < 12) bad.push(`chữ nhỏ: ${name(e)}`);
    if (own && !e.closest(".dong-tin") && lines(e).some((q) => q.left < frame.left || q.right > frame.right)) bad.push(`chữ ra ngoài bảng: ${name(e)}`);
    if (s.overflowX === "auto" && e.scrollWidth > e.clientWidth + 2) bad.push(`cuộn ngang: ${name(e)}`);
    // Nút lặp lại của hình ngay bên cạnh thì hình là chỗ bấm chính
    if (!e.matches("button:not([aria-hidden])")) continue;
    const text = lines(e), tap = getComputedStyle(e, "::after"), more = e.matches(".cham, .co") && tap.position === "absolute";
    // Hoa văn hai đầu nút ăn vào 12 tới 19 px, chữ phải đứng cách ra
    const art = e.matches(".hep, .chu-nut") ? 21 : e.matches(".nut") ? 27 : -2;
    if (text.length && !e.matches(".dong-tin") && Math.min(...text.map((q) => Math.min(q.left - r.left, r.right - q.right))) / zoom < art) bad.push(`chữ sát mép nút: ${name(e)}`);
    if (Math.max(r.width, more ? parseFloat(tap.width) * zoom : 0) < 43.5 || Math.max(r.height, more ? parseFloat(tap.height) * zoom : 0) < 43.5) bad.push(`nút nhỏ hơn 44 px: ${name(e)}`);
  }
  const taps = [...root.querySelectorAll("button")].filter((e) => e.getClientRects().length && !e.closest(".cuon")).map((e) => ({ e, r: e.getBoundingClientRect() }));
  taps.forEach((a, i) => taps.slice(i + 1).forEach((b) => { if (Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 4 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 4) bad.push(`hai nút đè nhau: ${name(a.e)} và ${name(b.e)}`); }));
  return [...new Set(bad)];
});

/** Chờ bảng mở xong rồi mới đo, đang nở ra thì cái gì cũng nhỏ hơn thật */
const settled = async (page: Page) => { await page.waitForTimeout(300); return check(page); };

/** Nút mở bảng trên màn chính, rồi các thẻ trong bảng đó */
const PANELS: [RegExp, string[]][] = [
  [/^Tổng đàn/, ["Luyện quân", "Y Quán", "Hiệp khách", "Kỳ Nhân"]],
  [/^Võ học/, ["Kinh mạch"]],
  [/^Bang hội/, []],
  [/^Báo cáo/, []],
  [/^Mùa giải/, ["Chính Tà", "Truy nã", "Xếp hạng", "Danh hiệu"]],
  [/^Nam - Bắc/, []],
];

for (const [width, height] of [[844, 390], [390, 844], [1280, 720]] as const) {
  test.describe(`bảng ${width}x${height}`, () => {
    test.use({ viewport: { width, height } });
    test("mọi bảng gọn gàng, chữ không tràn", async ({ page }) => {
      await open(page);
      for (const [button, tabs] of PANELS) {
        await page.locator(".man-chinh").getByRole("button", { name: button }).first().click();
        const panel = page.locator(".khung .bang");
        await expect(panel).toBeVisible();
        expect.soft(await settled(page), String(button)).toEqual([]);
        for (const tab of tabs) {
          await panel.locator("nav button", { hasText: tab }).click();
          expect.soft(await settled(page), `${button} ${tab}`).toEqual([]);
        }
        await panel.locator(".close").click();
        await expect(panel).toHaveCount(0);
      }
    });
  });
}
