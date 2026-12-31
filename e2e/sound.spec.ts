import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { build } from "vite";
import type * as Sound from "../apps/client/src/audio/sound";

/** Đo bằng số chứ không bằng tai: không vỡ tiếng, không im lặng, tiếng nào to hơn tiếng nào. Không cần máy chủ. */

declare const A: typeof Sound;
declare const measure: (b: AudioBuffer) => Promise<{ peak: number; loud: number; mean: number; hush: number }>;

let bundle = "";
test.beforeAll(async () => {
  const entry = resolve(import.meta.dirname, "../apps/client/src/audio/sound.ts");
  const out = await build({ configFile: false, logLevel: "silent", build: { write: false, minify: false, lib: { entry, formats: ["iife"], name: "A" } } });
  bundle = (out as { output: { code: string }[] }[])[0]!.output[0]!.code;
});

/** Độ to theo ITU-R BS.1770: cửa sổ 400 ms, đơn vị LUFS. hush = quãng gần như im lâu nhất, giây. */
const MEASURE = `async function measure(b) {
  const c = new OfflineAudioContext(b.numberOfChannels, b.length, b.sampleRate), s = c.createBufferSource(), shelf = c.createBiquadFilter(), high = c.createBiquadFilter();
  s.buffer = b; shelf.type = "highshelf"; shelf.frequency.value = 1681; shelf.gain.value = 4; high.type = "highpass"; high.frequency.value = 38; high.Q.value = -6;
  s.connect(shelf).connect(high).connect(c.destination); s.start();
  const k = await c.startRendering(), hop = Math.round(b.sampleRate * 0.1), sums = [];
  const chans = Array.from({ length: b.numberOfChannels }, (_, i) => i);
  const peak = Math.max(...chans.map((i) => b.getChannelData(i).reduce((m, v) => Math.max(m, Math.abs(v)), 0)));
  for (let i = 0; i < b.length; i += hop) sums.push(chans.reduce((t, ch) => t + k.getChannelData(ch).subarray(i, i + hop).reduce((e, v) => e + v * v, 0), 0) * (chans.length === 1 ? 2 : 1) / hop);
  const db = (v) => 10 * Math.log10(v + 1e-12) - 0.691, win = sums.map((_, i) => db((sums[i] + (sums[i + 1] ?? 0) + (sums[i + 2] ?? 0) + (sums[i + 3] ?? 0)) / 4));
  let hush = 0, run = 0; for (const v of sums) { run = db(v) < -60 ? run + 0.1 : 0; hush = Math.max(hush, run); }
  return { peak, loud: Math.max(...win), mean: db(sums.reduce((x, y) => x + y, 0) / sums.length), hush };
}`;

async function open(page: Page): Promise<void> {
  await page.addScriptTag({ content: bundle });
  await page.addScriptTag({ content: MEASURE });
}

/** Độ to mong muốn khi thanh trượt ở mức cao nhất. Báo động to nhất, chạm nút nhỏ nhất. */
const TARGET: Record<Sound.SoundName, number> = {
  cham: -28, tinNhan: -23, xayXong: -20, biKip: -19, giaoTranh: -19, xuatQuan: -17, "tuyetKy.thieu_lam": -16, "tuyetKy.duong_mon": -17, "tuyetKy.con_lon": -17, thang: -15, thua: -17, biCong: -14,
};

test("mọi hiệu ứng nghe được, không vỡ tiếng, độ to đúng thứ bậc", async ({ page }) => {
  await open(page);
  const got = await page.evaluate(async () => {
    const out: [string, number, number][] = [];
    for (const name of A.SOUND_NAMES)
      for (let v = 0; v < A.EFFECTS[name].variants; v++) {
        const m = await measure(await A.renderEffect(name, v, 48000));
        out.push([name, m.peak, m.loud]);
      }
    return out;
  });
  for (const [name, peak, loud] of got) {
    console.log(`${name.padEnd(18)} đỉnh ${peak.toFixed(2)}  độ to ${loud.toFixed(1)} LUFS`);
    expect(peak, name).toBeLessThan(0.98);
    expect(Math.abs(loud - TARGET[name as Sound.SoundName]), `${name} lệch độ to`).toBeLessThan(2);
  }
});

test("nhạc nền 30 giây: không vỡ, không đứt quãng, lúc đánh nhau dồn dập hơn, đêm trầm hơn", async ({ page }) => {
  await open(page);
  const got = await page.evaluate(async () => {
    const band = await A.renderBand();
    const play = async (seed: number, setup: (m: Sound.Music) => void, noise = false) => {
      const c = new OfflineAudioContext(2, 48000 * 30, 48000), mixer = new A.Mixer(c), music = new A.Music(c, mixer.music, band, seed);
      const bank = noise ? await Promise.all(A.SOUND_NAMES.map((n) => A.renderEffect(n, 0, 48000))) : [];
      setup(music);
      music.pump(1.2);
      // Dừng giữa chừng để xếp lịch tiếp, đúng như lúc chơi thật
      for (let i = 1; i < 75; i++) void c.suspend(i * 0.4).then(() => {
        music.pump(c.currentTime + 1.2);
        for (let k = 0; k < (noise ? 4 : 0); k++) mixer.play(bank[(i * 7 + k * 5) % bank.length]!, 1, 1, 1);
        return c.resume();
      });
      const b = await c.startRendering();
      // Phần năng lượng nằm dưới 300 Hz, để so đêm với ngày
      const f = new OfflineAudioContext(1, b.length, 48000), src = f.createBufferSource(), low = f.createBiquadFilter();
      src.buffer = b;
      low.frequency.value = 300;
      src.connect(low).connect(f.destination);
      src.start();
      const power = (x: AudioBuffer) => x.getChannelData(0).reduce((s, v) => s + v * v, 0);
      return { ...(await measure(b)), deep: power(await f.startRendering()) / power(b) };
    };
    const day = [], night = [];
    for (const seed of [1, 2, 3, 4]) { day.push(await play(seed, () => {})); night.push(await play(seed, (m) => m.setNight(1))); }
    return { day, night, war: await play(5, (m) => m.setMood("chien")), all: await play(6, (m) => m.setMood("chien"), true) };
  });
  console.log(JSON.stringify(got, (_, v: unknown) => (typeof v === "number" ? +v.toFixed(3) : v)));
  for (const m of [...got.day, ...got.night, got.war, got.all]) {
    expect(m.peak).toBeLessThan(0.98);
    expect(m.mean).toBeGreaterThan(-26);
    expect(m.hush).toBeLessThan(1.5);
  }
  const deep = (list: { deep: number }[]) => list.reduce((s, m) => s + m.deep, 0) / list.length;
  expect(deep(got.night)).toBeGreaterThan(deep(got.day) * 1.3);
  expect(got.war.mean).toBeGreaterThan(Math.max(...got.day.map((m) => m.mean)));
});

test("chỉ chạy sau cú chạm đầu, ngưng khi ẩn tab, nhớ lựa chọn", async ({ page }) => {
  await page.route("http://am-thanh.test/", (r) => r.fulfill({ contentType: "text/html", body: "<button>Chạm</button>" }));
  await page.addInitScript(() => {
    const seen: AudioContext[] = [], Real = AudioContext;
    Object.assign(window, { seen, AudioContext: class extends Real { constructor(o?: AudioContextOptions) { super(o); seen.push(this); } } });
  });
  const states = () => page.evaluate(() => (window as unknown as { seen: AudioContext[] }).seen.map((c) => c.state));
  const hide = (v: boolean) => page.evaluate((h) => {
    Object.defineProperty(document, "hidden", { value: h, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, v);
  await page.goto("http://am-thanh.test/");
  await open(page);
  await page.evaluate(() => { A.sound.init(); A.sound.mood("chien"); A.sound.play("thang"); });
  expect(await states()).toEqual([]);
  await page.getByRole("button").click();
  await expect.poll(states).toEqual(["running"]);
  await hide(true);
  await expect.poll(states).toEqual(["suspended"]);
  await hide(false);
  await expect.poll(states).toEqual(["running"]);
  await page.evaluate(() => { A.sound.setVolume(0.2, 0.9); A.sound.toggle(false); });
  await expect.poll(states).toEqual(["suspended"]);
  await page.reload();
  await open(page);
  expect(await page.evaluate(() => A.sound.settings)).toEqual({ on: false, music: 0.2, effects: 0.9 });
  // Đang tắt thì chạm cũng không mở đường âm thanh, bật lại mới mở
  await page.evaluate(() => { A.sound.init(); document.querySelector("button")!.onclick = () => A.sound.toggle(true); });
  await page.keyboard.press("a");
  expect(await states()).toEqual([]);
  await page.getByRole("button").click();
  await expect.poll(states).toEqual(["running"]);
});

test("localStorage bị chặn thì vẫn chạy", async ({ page }) => {
  await open(page); // about:blank không cho dùng localStorage
  expect(await page.evaluate(() => { try { return !!localStorage; } catch { return false; } })).toBe(false);
  expect(await page.evaluate(() => { A.sound.init(); A.sound.setVolume(0.3, 5); A.sound.toggle(false); return A.sound.settings; })).toEqual({ on: false, music: 0.3, effects: 0.8 });
});
