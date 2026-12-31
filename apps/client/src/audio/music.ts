import { createRng } from "@giang-ho/core";
import { pitch } from "./effects";
import { Kit, pluckBuffer, valley, whiteNoise } from "./synth";

export type Mood = "yen" | "chien";

/** Mẫu đàn tính ở tần số thấp cho nhẹ: dây tơ hầu như không có gì trên 9 kHz. */
const RATE = 22050;
/** Bậc âm có mẫu. Nốt khác thì phát mẫu gần nhất nhanh hoặc chậm hơn */
const SAMPLED = [-5, -1, 3, 7, 11];
/** Một bước của trống trận, và số bước mỗi ô nhịp */
const STEP = 0.2, BAR = 8;

/** Các kiểu tiết tấu cho nửa câu nhạc, tính bằng phách. */
const RHYTHMS = [[1, 1, 2], [1.5, 0.5, 2], [0.5, 0.5, 1, 2], [1, 0.5, 0.5, 3], [2, 1, 1], [0.5, 0.5, 0.5, 0.5, 2], [3, 1], [1.5, 0.5, 1, 1, 3], [1, 2, 1]];
const BIG = ["x..x..x.", "x...x.x.", "x.xx..x.", "x..x.x.."], SMALL = ["..o...oo", ".o.o..o.", "..o.oo.o", "....o.o."];
const OSTINATO = [[0, 0, 3, 0, 5, 3, 0, 3], [0, 3, 0, 5, 0, 3, 5, 3], [0, 0, 5, 0, 3, 0, 5, 3]];

interface Note { step: number; beats: number }

export interface Band { strings: AudioBuffer[]; big: AudioBuffer; small: AudioBuffer; air: AudioBuffer }

/** Vòng gió suối dài chừng này giây. Mọi nhịp lên xuống đều chia hết cho nó nên chỗ nối không nghe thấy */
const AIR = 16;

/** Gió qua rặng thông và con suối ở xa. Vẽ sẵn một vòng, vì lọc trực tiếp suốt buổi tốn CPU hơn cả bản nhạc. */
function renderAir(): Promise<AudioBuffer> {
  const c = new OfflineAudioContext(1, RATE * (AIR + 2), RATE);
  const layer = (freq: number, q: number, vol: number, sways: [target: "f" | "g", turns: number, depth: number][]) => {
    const f = c.createBiquadFilter(), g = c.createGain();
    f.type = "bandpass";
    f.frequency.value = freq;
    f.Q.value = q;
    g.gain.value = vol;
    f.connect(g).connect(c.destination);
    // Hai vòng ồn 2 giây chạy lệch tốc độ, phải 16 giây mới lặp lại
    for (const rate of [7 / 8, 9 / 8]) {
      const s = c.createBufferSource();
      s.buffer = whiteNoise(RATE);
      s.loop = true;
      s.playbackRate.value = rate;
      s.connect(f);
      s.start();
    }
    for (const [target, turns, depth] of sways) {
      const o = c.createOscillator(), d = c.createGain();
      o.frequency.value = turns / AIR;
      d.gain.value = depth;
      o.connect(d).connect(target === "f" ? f.frequency : g.gain);
      o.start();
    }
  };
  layer(360, 0.9, 0.036, [["f", 1, 170], ["g", 2, 0.013], ["g", 3, 0.007]]);
  layer(1500, 1.3, 0.01, [["f", 6, 260], ["g", 37, 0.0028], ["g", 59, 0.0021]]);
  return c.startRendering();
}

/** Tính sẵn đàn, trống, gió suối. Đàn kèm thùng đàn và độ vang, thành tiếng nổi hai loa. */
export async function renderBand(): Promise<Band> {
  const strings: AudioBuffer[] = [];
  // Làm từng dây một để không chặn luồng vẽ hình quá vài mili giây
  for (const step of SAMPLED) {
    const c = new OfflineAudioContext(2, RATE * 4.6, RATE), s = c.createBufferSource();
    s.buffer = pluckBuffer(pitch(step), 4.4, RATE, 0.3);
    const body = c.createBiquadFilter(), room = c.createConvolver(), wet = c.createGain();
    body.type = "peaking";
    body.frequency.value = 330;
    body.Q.value = 0.8;
    body.gain.value = 5;
    room.buffer = valley(RATE, 2, 2.2);
    wet.gain.value = 0.35;
    s.connect(body).connect(c.destination);
    body.connect(room).connect(wet).connect(c.destination);
    s.start();
    strings.push(await c.startRendering());
  }
  const drum = (freq: number, decay: number) => {
    const c = new OfflineAudioContext(1, Math.ceil(RATE * decay * 1.8), RATE);
    new Kit(c, c.destination, createRng(5)).drum(0, 0.6, freq, decay);
    return c.startRendering();
  };
  return { strings, big: await drum(66, 0.6), small: await drum(150, 0.16), air: await renderAir() };
}

/**
 * Nhạc nền tự nghĩ ra trong lúc chơi: câu nhạc ngũ cung, có nhắc lại và biến tấu, nghỉ giữa các câu.
 * Ai gọi pump đều đặn thì nhạc chạy. Không dùng đồng hồ riêng nên kiểm thử được bằng OfflineAudioContext.
 */
export class Music {
  private readonly rnd: () => number;
  private readonly melody: GainNode;
  private readonly tint: BiquadFilterNode;
  private readonly war: GainNode;
  private readonly air: GainNode;
  private readonly voice: Kit;
  private readonly horn: Kit;
  private queue: { t: number; play: (t: number) => void }[] = [];
  private motifs: Note[][] = [];
  /** Âm chủ của điệu đang chơi, là một trong năm bậc */
  private tonic = 0;
  private phrases = 0;
  private next: number;
  private bar = 0;
  /** Bốn ô nhịp này đánh kiểu gì: đủ cả, chỉ trống, hay chủ yếu là dây */
  private pattern: "du" | "trong" | "day" = "du";
  private nextBar = Infinity;
  private warUntil = 0;
  private mood: Mood = "yen";
  private night = 0;

  constructor(private readonly c: BaseAudioContext, out: AudioNode, private readonly band: Band, seed: number) {
    this.rnd = createRng(seed);
    const gain = (v: number, to: AudioNode) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    this.tint = c.createBiquadFilter();
    this.tint.type = "lowpass";
    this.tint.frequency.value = 9000;
    this.tint.Q.value = 0.3;
    this.tint.connect(out);
    this.melody = gain(1, this.tint);
    this.war = gain(0, out);
    this.air = gain(1, out);
    // Vang xa: hai đường trễ đan chéo, rẻ hơn nhiều so với tích chập khi phát liên tục
    const send = gain(0.32, this.tint), back = c.createGain(), a = c.createDelay(1), b = c.createDelay(1), dull = c.createBiquadFilter();
    a.delayTime.value = 0.31;
    b.delayTime.value = 0.43;
    back.gain.value = 0.38;
    dull.type = "lowpass";
    dull.frequency.value = 1800;
    this.melody.connect(a).connect(b).connect(dull).connect(back).connect(a);
    a.connect(send);
    dull.connect(send);
    this.voice = new Kit(c, this.melody, this.rnd);
    this.horn = new Kit(c, this.war, this.rnd);
    this.next = c.currentTime + 1;
    const wind = c.createBufferSource();
    wind.buffer = band.air;
    wind.loop = true;
    wind.loopStart = 2; // hai giây đầu bộ lọc còn chưa ổn định
    wind.loopEnd = 2 + AIR;
    wind.connect(this.air);
    wind.start(0, 2);
  }

  setMood(m: Mood): void {
    if (m === this.mood) return;
    this.mood = m;
    const now = this.c.currentTime, war = m === "chien";
    this.fade(this.war.gain, war ? 1 : 0, war ? 1.1 : 1.6);
    this.fade(this.air.gain, war ? 0.5 : 1, 1.5);
    // Câu đang chơi dở thì bỏ phần sau. Nốt đã gảy vẫn ngân hết nên không nghe thấy chỗ cắt
    this.queue = [];
    if (war) {
      if (this.nextBar === Infinity) { this.nextBar = now + 0.25; this.bar = 0; }
      this.warUntil = Infinity;
      this.next = this.nextBar + BAR * STEP;
    } else {
      this.warUntil = now + 6;
      this.next = now + 3.2;
    }
    this.motifs = [];
    this.retune();
  }

  /** Đêm: trầm hơn, thưa hơn, tiếng đàn tối lại. 0 = ngày, 1 = đêm. */
  setNight(v: number): void {
    if (v === this.night) return;
    this.night = v;
    this.fade(this.tint.frequency, 9000 - 6200 * v, 3);
  }

  private fade(p: AudioParam, to: number, tau: number): void {
    p.cancelScheduledValues(this.c.currentTime);
    p.setTargetAtTime(to, this.c.currentTime, tau);
  }

  /** Xếp lịch mọi nốt trước mốc until. */
  pump(until: number): void {
    // Máy khựng lâu quá thì bỏ các nốt đã lỡ, đừng dồn lại phát một lúc
    const now = this.c.currentTime;
    if (this.next < now) this.next = now + 0.1;
    if (this.nextBar < now) this.nextBar = now + 0.1;
    while (this.nextBar < until) {
      if (this.nextBar > this.warUntil) this.nextBar = Infinity;
      else this.warBar();
    }
    for (;;) {
      if (!this.queue.length) {
        if (this.next >= until) return;
        this.phrase();
      }
      const n = this.queue[0]!;
      if (n.t >= until) return;
      this.queue.shift();
      if (n.t >= now) n.play(n.t);
    }
  }

  private pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.rnd() * list.length)]!;
  }

  /** Đổi điệu: ngày sáng (cung, chủy), đêm và lúc đánh nhau thì buồn hơn (vũ, thương). */
  private retune(): void {
    this.tonic = this.mood === "chien" || this.rnd() < this.night * 0.8 ? this.pick([4, 4, 1]) : this.pick([0, 3, 0, 1, 4]);
  }

  /** Một câu mới: đi từng bước, thỉnh thoảng nhảy quãng, luôn bị kéo về giữa tầm. */
  private invent(center: number): Note[] {
    const notes: Note[] = [];
    let step = center + Math.floor(this.rnd() * 5) - 2;
    for (const beats of [...this.pick(RHYTHMS), ...this.pick(RHYTHMS)]) {
      notes.push({ step, beats });
      const r = this.rnd(), size = r < 0.66 ? 1 : r < 0.86 ? 2 : r < 0.94 ? 3 : 0;
      step += this.rnd() < 0.5 + (center - step) * 0.11 ? size : -size;
    }
    return notes;
  }

  /** Nhắc lại câu cũ nhưng đổi đi một chút: dời bậc, soi gương, hoặc thay đoạn cuối. */
  private vary(m: Note[], center: number): Note[] {
    const r = this.rnd(), shift = this.pick([-2, -1, 1, 2]);
    if (r < 0.4) return m.map((n) => ({ ...n, step: n.step + shift }));
    if (r < 0.6) return m.map((n) => ({ ...n, step: 2 * m[0]!.step - n.step }));
    return [...m.slice(0, Math.ceil(m.length / 2)), ...this.invent(center).slice(-Math.floor(m.length / 2))];
  }

  private phrase(): void {
    const war = this.mood === "chien", rnd = this.rnd;
    if (this.phrases++ % 4 === 3) this.retune();
    const center = (war ? 7 : 8) - Math.round(4 * this.night);
    const beat = war ? STEP * 2 : 0.66 + 0.16 * this.night + 0.05 * Math.sin(this.phrases * 0.9);
    const old = this.motifs.length > 0 && rnd() < 0.55;
    const notes = old ? this.vary(this.pick(this.motifs), center) : this.invent(center);
    if (!old) this.motifs = [...this.motifs.slice(-2), notes];
    // Câu nào cũng về âm chủ, hoặc lửng ở quãng năm rồi câu sau mới về
    const end = notes.at(-1)!, home = this.phrases % 2 ? this.tonic + 3 : this.tonic;
    notes[notes.length - 1] = { step: home + 5 * Math.round((end.step - home) / 5), beats: Math.max(3, end.beats) };

    const flute = !war && rnd() < 0.42, t0 = this.next;
    let at = 0;
    notes.forEach((n, i) => {
      const step = Math.min(center + 6, Math.max(center - 7, n.step)), dur = n.beats * beat;
      const vol = (i === 0 ? 0.9 : 0.62 + 0.3 * rnd()) * (war ? 0.9 : 1), r = rnd();
      // Người đánh không bao giờ đều như máy
      const t = t0 + at * beat + (war ? 0.004 : 0.018) * rnd();
      if (flute) this.add(t, (w) => this.voice.flute(w, pitch(step), dur * 0.94, 0.15 * vol));
      else {
        this.add(t, (w) => this.pluck(w, step, 0.5 * vol, r < 0.2 ? "nhan" : n.beats >= 2 && r < 0.6 ? "rung" : undefined));
        if (r > 0.86) this.add(t + 0.02, (w) => this.pluck(w, step - 5, 0.26 * vol));
      }
      at += n.beats;
    });
    // Dây trầm đỡ phía dưới: đầu câu, và rải nhẹ khi sáo thổi
    if (!war) {
      this.add(t0, (w) => this.pluck(w, this.tonic - 5, 0.42));
      if (flute) for (let b = 2; b < at; b += 2 + Math.floor(rnd() * 3)) {
        const step = this.tonic + this.pick([0, 3, 5]);
        this.add(t0 + b * beat, (w) => this.pluck(w, step, 0.2));
      } else if (rnd() < 0.6) this.add(t0 + Math.floor(at / 2) * beat, (w) => this.pluck(w, this.tonic - 2, 0.3));
    }
    this.queue.sort((a, b) => a.t - b.t);
    const rest = war ? 8 - (at % 8) + (rnd() < 0.4 ? 8 : 0) : 2 + Math.floor(rnd() * (4 + 3 * this.night));
    this.next = t0 + (at + rest) * beat;
  }

  private add(t: number, play: (t: number) => void): void {
    this.queue.push({ t, play });
  }

  /** Gảy một dây. nhan = vuốt từ nốt dưới lên, rung = rung dây lúc đang ngân. */
  private pluck(t: number, step: number, vol: number, ornament?: "nhan" | "rung"): void {
    this.string(t, step, vol, this.melody, ornament);
  }

  private string(t: number, step: number, vol: number, out: AudioNode, ornament?: "nhan" | "rung", mute = 0): void {
    const near = SAMPLED.reduce((best, s, i) => (Math.abs(s - step) < Math.abs(SAMPLED[best]! - step) ? i : best), 0);
    const s = this.c.createBufferSource(), g = this.c.createGain(), rate = pitch(step) / pitch(SAMPLED[near]!);
    s.buffer = this.band.strings[near]!;
    s.playbackRate.setValueAtTime(rate, t);
    if (ornament === "nhan") {
      s.playbackRate.setValueAtTime(rate * pitch(step - 1) / pitch(step), t);
      s.playbackRate.setValueAtTime(rate * pitch(step - 1) / pitch(step), t + 0.07);
      s.playbackRate.linearRampToValueAtTime(rate, t + 0.19);
    } else if (ornament === "rung") {
      for (let i = 1; i <= 12; i++) s.playbackRate.linearRampToValueAtTime(rate * (1 + (i % 2 ? 0.007 : -0.005) * (1 - i / 14)), t + 0.3 + i * 0.085);
      s.playbackRate.linearRampToValueAtTime(rate, t + 1.5);
    }
    g.gain.setValueAtTime(vol, t);
    s.connect(g).connect(out);
    s.start(t);
    if (mute) {
      g.gain.setTargetAtTime(0, t + mute, 0.07);
      s.stop(t + mute + 0.5);
    }
  }

  private hit(t: number, drum: AudioBuffer, vol: number): void {
    const s = this.c.createBufferSource(), g = this.c.createGain();
    s.buffer = drum;
    g.gain.value = vol;
    s.connect(g).connect(this.war);
    s.start(t);
  }

  /** Một ô nhịp trống trận và dây trầm chạy đều. Cứ bốn ô đổi cách đánh, để nghe lâu không mỏi. */
  private warBar(): void {
    const t0 = this.nextBar, fill = this.bar % 4 === 3, big = this.pick(BIG), small = this.pick(SMALL), run = this.pick(OSTINATO), root = this.tonic - 5;
    if (this.bar % 4 === 0) this.pattern = this.bar ? this.pick(["du", "du", "trong", "day"] as const) : "du";
    const drums = this.pattern !== "day", strings = this.pattern !== "trong";
    for (let i = 0; i < BAR; i++) {
      const t = t0 + i * STEP + this.rnd() * 0.005;
      if (drums ? big[i] === "x" : i === 0) this.hit(t, this.band.big, i ? 0.52 : 0.74);
      if (drums ? small[i] === "o" || (fill && i > 3) : i % 2) this.hit(t, this.band.small, 0.16 + (fill ? i * 0.03 : this.rnd() * 0.06));
      if (strings) this.string(t, root + run[i]!, i % 4 ? 0.2 : 0.34, this.war, undefined, 0.24);
    }
    if (this.bar % 8 === 4) this.horn.horn(t0, pitch(this.tonic - 5), BAR * STEP * 0.9, 0.09);
    this.bar++;
    this.nextBar = t0 + BAR * STEP;
  }
}
