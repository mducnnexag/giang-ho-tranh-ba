import { expect, test } from "@playwright/test";
import { visit } from "./helpers";

// Bộ latin nạp sau bộ tiếng Việt thì trình duyệt tách "ả" thành "a" và dấu hỏi rời, dấu lệch sang chữ bên cạnh.
// Vẽ cùng một chữ bằng phông của game và bằng phông chỉ có bộ tiếng Việt: hai hình phải giống nhau từng điểm.
test("dấu tiếng Việt đứng đúng chỗ ở mọi phông", async ({ page }) => {
  await visit(page);
  const result = await page.evaluate(async () => {
    const TEXT = "ảủĩũỷỳửổẩạậ", faces: { family: string; weight: string; src: string }[] = [];
    for (const sheet of document.styleSheets) {
      for (const r of sheet.cssRules) {
        if (!(r instanceof CSSFontFaceRule) || !/U\+1EA0-1EF9/i.test(r.style.getPropertyValue("unicode-range"))) continue;
        const src = r.style.getPropertyValue("src").replace(/url\("?([^")]+)"?\)/, (_, u: string) => `url("${new URL(u, sheet.href!)}")`);
        faces.push({ family: r.style.getPropertyValue("font-family").replace(/"/g, ""), weight: r.style.getPropertyValue("font-weight"), src });
      }
    }
    const draw = (font: string) => {
      const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      c.canvas.width = 700; c.canvas.height = 90; c.font = font; c.fillText(TEXT, 10, 60);
      return c.getImageData(0, 0, 700, 90).data;
    };
    const out: { name: string; ink: number; diff: number }[] = [];
    for (const [i, f] of faces.entries()) {
      document.fonts.add(await new FontFace(`rieng${i}`, f.src, { weight: f.weight }).load());
      await document.fonts.load(`${f.weight} 48px "${f.family}"`, TEXT + "aui");
      const game = draw(`${f.weight} 48px "${f.family}"`), alone = draw(`${f.weight} 48px rieng${i}`);
      let ink = 0, diff = 0;
      for (let k = 3; k < game.length; k += 4) { if (alone[k]) ink++; if (game[k] !== alone[k]) diff++; }
      out.push({ name: `${f.family} ${f.weight}`, ink, diff });
    }
    return out;
  });
  expect(result.map((r) => r.name)).toEqual(expect.arrayContaining(["Alegreya Sans 700", "Alegreya Sans 800", "Philosopher 700"]));
  for (const r of result) {
    expect(r.ink, `${r.name} có vẽ ra chữ`).toBeGreaterThan(2000);
    expect(r.diff, `${r.name} bị lệch dấu, xem lại thứ tự nạp phông trong main.tsx`).toBe(0);
  }
});
