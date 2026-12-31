import { createRng } from "@giang-ho/core";

/** Các nhạc cụ, dựng từ sóng cơ bản và tiếng ồn. Dùng chung cho hiệu ứng (kết xuất sẵn) và nhạc nền (phát ngay). */

const cache = new Map<string, AudioBuffer>();
function cached(key: string, make: () => AudioBuffer): AudioBuffer {
  let b = cache.get(key);
  if (!b) cache.set(key, (b = make()));
  return b;
}

/** Hai giây tiếng ồn trắng. Gió, suối, hơi sáo, tiếng gõ đều lọc ra từ đây. */
export const whiteNoise = (rate: number): AudioBuffer =>
  cached(`on ${rate}`, () => {
    const b = new AudioBuffer({ length: rate * 2, sampleRate: rate, numberOfChannels: 1 }), d = b.getChannelData(0), rnd = createRng(7);
    for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
    return b;
  });

/** Độ vang của thung lũng: tiếng ồn nhỏ dần, càng về sau càng trầm. */
export const valley = (rate: number, channels: number, seconds: number): AudioBuffer =>
  cached(`vang ${rate} ${channels} ${seconds}`, () => {
    const b = new AudioBuffer({ length: Math.ceil(rate * seconds), sampleRate: rate, numberOfChannels: channels });
    for (let ch = 0; ch < channels; ch++) {
      const d = b.getChannelData(ch), rnd = createRng(31 + ch);
      for (let i = 0, y = 0; i < d.length; i++) {
        const k = i / d.length;
        y += (rnd() * 2 - 1 - y) * (0.6 - 0.5 * k);
        d[i] = y * 10 ** (-3 * k) * Math.min(1, i / (rate * 0.012));
      }
    }
    return b;
  });

/**
 * Một nốt đàn dây theo thuật toán Karplus-Strong: tiếng ồn chạy vòng trong một đoạn trễ có lọc.
 * bright: 0 = tơ trầm kiểu cổ cầm, 1 = dây thép kiểu đàn tranh.
 */
export function pluckBuffer(freq: number, seconds: number, rate: number, bright: number): AudioBuffer {
  return cached(`day ${freq} ${seconds} ${rate} ${bright}`, () => {
    const b = new AudioBuffer({ length: Math.ceil(seconds * rate), sampleRate: rate, numberOfChannels: 1 }), out = b.getChannelData(0);
    const damp = 0.42 - 0.3 * bright;
    const period = rate / freq - damp, n = Math.floor(period), frac = period - n;
    const line = new Float32Array(n), rnd = createRng(Math.round(freq * 10));
    // Gảy ở 1/6 dây: lấy tiếng ồn trừ đi chính nó lùi 1/6 vòng, vài họa âm sẽ mất như dây thật
    const raw = Float32Array.from({ length: n }, () => rnd() * 2 - 1), back = Math.max(1, Math.round(n / 6));
    for (let i = 0, y = 0; i < n * 2; i++) {
      y += (raw[i % n]! - raw[(i + n - back) % n]! - y) * (0.22 + 0.5 * bright);
      line[i % n] = y;
    }
    const mean = line.reduce((s, v) => s + v, 0) / n, peak = line.reduce((m, v) => Math.max(m, Math.abs(v - mean)), 0);
    // Dây trầm ngân lâu hơn dây cao
    const loss = 10 ** ((-3 / freq) / Math.min(seconds, 5.5 * (150 / freq) ** 0.35));
    for (let i = 0, p = 0, last = 0, x1 = 0, y1 = 0; i < out.length; i++) {
      const v = i < n ? (line[i]! - mean) / peak : line[p]!;
      const low = ((1 - damp) * v + damp * last) * loss;
      last = v;
      // Lọc thông tất bù phần lẻ của chu kỳ, để nốt cao không bị chênh
      const c = (1 - frac) / (1 + frac), y = c * low + x1 - c * y1;
      x1 = low; y1 = y;
      line[p] = y;
      p = (p + 1) % n;
      out[i] = v * Math.min(1, i / (rate * 0.002)) * Math.min(1, (out.length - i) / (rate * 0.08));
    }
    return b;
  });
}

interface ToneOptions { type?: OscillatorType; to?: number; glide?: number; attack?: number; hold?: number }
interface NoiseOptions { type?: BiquadFilterType; to?: number; q?: number; attack?: number; hold?: number }

/** Họa âm của ống trúc: nốt gốc rất rõ, họa âm bậc hai vừa, còn lại chỉ thoáng qua. */
const BAMBOO = [0, 1, 0.34, 0.13, 0.05, 0.02];
/** Chuông và chiêng ngân lệch họa âm, đó là thứ làm tai nghe ra kim loại. */
const GONG = [[0.5, 0.5, 1.3], [1, 1, 1], [1.19, 0.6, 0.9], [1.56, 0.45, 0.7], [2, 0.5, 0.6], [2.66, 0.3, 0.4], [3.36, 0.2, 0.3], [4.1, 0.12, 0.2]] as const;
const BLADE = [[1, 1, 1], [1.48, 0.7, 0.8], [2.13, 0.8, 0.7], [2.76, 0.5, 0.5], [3.58, 0.45, 0.4], [4.62, 0.3, 0.3]] as const;

/** Bộ nhạc cụ gắn vào một nơi nhận tiếng. Mọi giờ tính bằng giây của context đó. */
export class Kit {
  private bamboo: PeriodicWave | null = null;
  constructor(readonly c: BaseAudioContext, readonly out: AudioNode, readonly rnd: () => number) {}

  /** Tiếng lên trong attack giây, giữ hold giây, rồi tắt dần trong khoảng decay giây. */
  private shape(src: AudioScheduledSourceNode, t: number, vol: number, attack: number, hold: number, decay: number, last: AudioNode = src): GainNode {
    const g = this.c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.setTargetAtTime(0, t + attack + hold, decay / 4);
    last.connect(g).connect(this.out);
    src.start(t);
    src.stop(t + attack + hold + decay * 1.7);
    return g;
  }

  private filter(type: BiquadFilterType, freq: number, q: number): BiquadFilterNode {
    const f = this.c.createBiquadFilter();
    f.type = type;
    f.frequency.value = Math.min(freq, this.c.sampleRate * 0.45);
    f.Q.value = q;
    return f;
  }

  tone(t: number, freq: number, decay: number, vol: number, { type = "sine", to = freq, glide = decay, attack = 0.003, hold = 0 }: ToneOptions = {}): void {
    const o = this.c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, t + glide);
    this.shape(o, t, vol, attack, hold, decay);
  }

  noise(t: number, freq: number, decay: number, vol: number, { type = "bandpass", to = freq, q = 1, attack = 0.002, hold = 0 }: NoiseOptions = {}): void {
    const s = this.c.createBufferSource(), f = this.filter(type, freq, q);
    s.buffer = whiteNoise(this.c.sampleRate);
    s.loop = true;
    s.loopStart = this.rnd();
    if (to !== freq) {
      f.frequency.setValueAtTime(freq, t);
      f.frequency.exponentialRampToValueAtTime(to, t + attack + hold + decay * 0.7);
    }
    s.connect(f);
    this.shape(s, t, vol, attack, hold, decay, f);
  }

  /** Trống da lớn. Có thêm tiếng dùi ở quãng trung vì loa điện thoại không phát được tiếng trầm. */
  drum(t: number, vol: number, freq = 68, decay = 0.75): void {
    this.tone(t, freq * 2.3, decay, vol * 0.8, { to: freq, glide: 0.07 });
    this.tone(t, freq * 5, decay * 0.4, vol * 0.45, { type: "triangle", to: freq * 3.1, glide: 0.05 });
    this.noise(t, 620, 0.12, vol * 1.3, { q: 0.8 });
    this.noise(t, 1900, 0.03, vol * 0.35, { q: 0.7 });
  }

  /** Tiếng gõ gỗ: mõ, sanh, đẽo cột. */
  wood(t: number, vol: number, freq = 820): void {
    this.tone(t, freq * 1.15, 0.09, vol, { to: freq, glide: 0.02, attack: 0.001 });
    this.tone(t, freq * 2.7, 0.04, vol * 0.4, { attack: 0.001 });
    this.noise(t, freq * 2, 0.025, vol * 0.7, { attack: 0.001 });
  }

  gong(t: number, vol: number, freq: number, decay: number, attack = 0.004): void {
    for (const [k, a, d] of GONG) this.tone(t, freq * k * (1 + (this.rnd() - 0.5) * 0.006), decay * d, vol * a * 0.4, { attack });
  }

  /** Lưỡi thép chạm nhau. */
  blade(t: number, vol: number, freq: number, decay: number): void {
    for (const [k, a, d] of BLADE) this.tone(t, freq * k * (1 + (this.rnd() - 0.5) * 0.03), decay * d, vol * a * 0.3, { attack: 0.001 });
    this.noise(t, 4200, 0.045, vol * 0.8, { type: "highpass", q: 0.5, attack: 0.001 });
  }

  /** Tù và: hai lưỡi cưa lệch nhau một chút, thổi mạnh dần nên tiếng sáng dần. */
  horn(t: number, freq: number, dur: number, vol: number): void {
    const f = this.filter("lowpass", freq * 2, 1.2);
    f.frequency.setValueAtTime(freq * 1.5, t);
    f.frequency.linearRampToValueAtTime(freq * 7, t + dur * 0.45);
    f.frequency.linearRampToValueAtTime(freq * 3, t + dur + 0.25);
    for (const cents of [-6, 7]) {
      const o = this.c.createOscillator();
      o.type = "sawtooth";
      o.detune.value = cents;
      o.frequency.setValueAtTime(freq * 0.93, t);
      o.frequency.exponentialRampToValueAtTime(freq, t + 0.16);
      o.connect(f);
      if (cents > 0) this.shape(o, t, vol * 0.5, 0.12, Math.max(0, dur - 0.12), 0.28, f);
      else { o.start(t); o.stop(t + dur + 0.6); }
    }
  }

  /** Sáo trúc: một sóng có họa âm của ống trúc, rung hơi về cuối, thêm chút hơi thở. */
  flute(t: number, freq: number, dur: number, vol: number): void {
    this.bamboo ??= this.c.createPeriodicWave(new Float32Array(BAMBOO.length), new Float32Array(BAMBOO));
    const o = this.c.createOscillator(), lfo = this.c.createOscillator(), depth = this.c.createGain();
    o.setPeriodicWave(this.bamboo);
    o.frequency.value = freq;
    o.detune.setValueAtTime(-45, t);
    o.detune.linearRampToValueAtTime(0, t + 0.09);
    lfo.frequency.value = 4.6 + this.rnd() * 0.8;
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(0, t + Math.min(0.35, dur * 0.4));
    depth.gain.linearRampToValueAtTime(14, t + Math.max(0.5, dur));
    lfo.connect(depth).connect(o.detune);
    lfo.start(t);
    lfo.stop(t + dur + 0.6);
    this.shape(o, t, vol, 0.08, Math.max(0, dur - 0.08), 0.22);
    this.noise(t, freq * 2, 0.2, vol * 0.16, { q: 2.5, attack: 0.05, hold: Math.max(0, dur - 0.1) });
    this.noise(t, 2600, 0.07, vol * 0.1, { attack: 0.015 });
  }

  /** Một nốt đàn dây. Mỗi quãng tám chỉ tính một mẫu, nốt khác thì phát mẫu đó nhanh hoặc chậm hơn. */
  string(t: number, freq: number, vol: number, silk = false): void {
    const s = this.c.createBufferSource(), base = 293.66 * 2 ** Math.round(Math.log2(freq / 293.66));
    s.buffer = pluckBuffer(base, 2.6, 24000, silk ? 0.2 : 0.75);
    s.playbackRate.value = freq / base;
    this.shape(s, t, vol, 0.001, 2.6, 0.05);
  }
}
