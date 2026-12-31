import { EFFECTS, SOUND_NAMES, renderEffect, type SoundName } from "./effects";
import { Music, renderBand, type Mood } from "./music";

export * from "./effects";
export * from "./music";

export interface SoundSettings {
  on: boolean;
  /** 0-1, đúng như thanh trượt */
  music: number;
  effects: number;
}

const STORE = "giang-ho.am-thanh";
const DEFAULTS: SoundSettings = { on: true, music: 0.5, effects: 0.8 };
/** Số hiệu ứng tối đa cùng lúc. Nhiều hơn thì chỉ còn là tiếng ồn, mà điện thoại lại nóng */
const MAX_VOICES = 10;
/** Nhạc được xếp lịch trước chừng này giây, và cứ mỗi nhịp thì xếp tiếp */
const AHEAD = 1.2, PUMP_MS = 400;

const unit = (v: unknown, fallback: number): number => (typeof v === "number" && v >= 0 && v <= 1 ? v : fallback);

/** localStorage có thể bị chặn. Khi đó lựa chọn chỉ có tác dụng trong lần mở này. */
function recall(): SoundSettings {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? "{}") as Partial<SoundSettings>;
    return { on: s.on !== false, music: unit(s.music, DEFAULTS.music), effects: unit(s.effects, DEFAULTS.effects) };
  } catch {
    return { ...DEFAULTS };
  }
}

/** Tai nghe theo cấp số nhân, nên thanh trượt ở giữa phải nhỏ hơn một nửa. */
const loudness = (v: number): number => v * v;

/** Độ gần (0-1) của một chỗ cách camera chừng này ô. Nhìn gần nghe rõ, nhìn cả bản đồ thì gần như im. */
export const nearness = (distance: number): number => Math.min(1, Math.max(0, 1 - (distance - 30) / 190));

/** Bàn trộn: nhạc và hiệu ứng đi riêng, rồi qua một bộ nén và một đường cong chặn, nên không bao giờ vỡ tiếng. */
export class Mixer {
  readonly music: GainNode;
  readonly effects: GainNode;
  readonly master: GainNode;
  private voices: { priority: number; end: number; gain: GainNode; src: AudioBufferSourceNode }[] = [];

  constructor(private readonly c: BaseAudioContext) {
    this.music = c.createGain();
    this.effects = c.createGain();
    this.master = c.createGain();
    const press = c.createDynamicsCompressor(), trim = c.createGain(), limit = c.createWaveShaper();
    press.threshold.value = -14;
    press.knee.value = 10;
    press.ratio.value = 6;
    press.attack.value = 0.003;
    press.release.value = 0.2;
    // Chia đôi vì đường cong chặn nhận tới mức 2
    trim.gain.value = 0.8 / 2;
    const curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) {
      const u = (i / 1024 - 1) * 2, a = Math.abs(u);
      curve[i] = Math.sign(u) * (a < 0.6 ? a : 0.6 + 0.35 * Math.tanh((a - 0.6) / 0.35));
    }
    limit.curve = curve;
    this.music.connect(this.master);
    this.effects.connect(this.master);
    this.master.connect(press).connect(trim).connect(limit).connect(c.destination);
  }

  volume(s: SoundSettings): void {
    this.music.gain.setTargetAtTime(loudness(s.music), this.c.currentTime, 0.05);
    this.effects.gain.setTargetAtTime(loudness(s.effects), this.c.currentTime, 0.05);
  }

  /** Phát một tiếng đã vẽ sẵn. Hết chỗ thì tắt tiếng kém quan trọng nhất, hoặc thôi không phát. */
  play(buffer: AudioBuffer, priority: number, near: number, rate: number): boolean {
    const { c } = this, now = c.currentTime;
    this.voices = this.voices.filter((v) => v.end > now);
    if (this.voices.length >= MAX_VOICES) {
      const weakest = this.voices.reduce((a, b) => (b.priority < a.priority ? b : a));
      if (weakest.priority > priority) return false;
      weakest.gain.gain.setTargetAtTime(0, now, 0.01);
      weakest.src.stop(now + 0.06);
      this.voices.splice(this.voices.indexOf(weakest), 1);
    }
    const src = c.createBufferSource(), gain = c.createGain();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    gain.gain.value = near ** 1.6;
    if (near < 0.95) {
      // Ở xa thì mất tiếng sắc, chỉ còn tiếng trầm vọng lại
      const air = c.createBiquadFilter();
      air.type = "lowpass";
      air.frequency.value = 700 * 20 ** near;
      air.Q.value = 0.4;
      src.connect(air).connect(gain);
    } else src.connect(gain);
    gain.connect(this.effects);
    src.start(now);
    this.voices.push({ priority, end: now + buffer.duration / rate, gain, src });
    return true;
  }
}

/** Toàn bộ âm thanh của game. Không tải tệp nào, mọi tiếng đều tính ra trên máy người chơi. */
class Sound {
  readonly settings = recall();
  private ctx: AudioContext | null = null;
  private mixer: Mixer | null = null;
  private tune: Music | null = null;
  private readonly bank = new Map<SoundName, AudioBuffer[]>();
  private readonly last = new Map<SoundName, number>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private wantMood: Mood = "yen";
  private wantNight: number | null = null;
  private armed = false;

  /** Gọi một lần lúc mở trang. Âm thanh chỉ thật sự chạy sau cú chạm đầu tiên, vì trình duyệt bắt vậy. */
  init(): void {
    if (this.armed) return;
    this.armed = true;
    // Nghe suốt chứ không chỉ lần đầu: có cuộc gọi đến thì điện thoại ngắt tiếng, chạm lại là có tiếng
    for (const e of ["pointerdown", "pointerup", "keydown"]) addEventListener(e, () => this.wake(), { capture: true, passive: true });
    document.addEventListener("visibilitychange", () => this.sync());
    // Nút nào cũng có tiếng gõ, khỏi phải nhớ gọi ở từng nút
    document.addEventListener("click", (e) => { if (e.target instanceof Element && e.target.closest("button")) this.play("cham"); }, { capture: true });
  }

  private wake(): void {
    if (!this.settings.on || (this.ctx && this.ctx.state === "running")) return;
    if (navigator.userActivation && !navigator.userActivation.isActive) return;
    if (!this.ctx && !this.open()) return;
    this.sync();
  }

  private open(): boolean {
    try {
      this.ctx = new AudioContext({ latencyHint: "balanced" });
    } catch {
      return false; // máy không có đường ra âm thanh thì chơi không tiếng
    }
    this.mixer = new Mixer(this.ctx);
    this.mixer.volume(this.settings);
    this.mixer.master.gain.value = 0;
    void this.prepare(this.ctx, this.mixer).catch((e: unknown) => console.warn("Không dựng được âm thanh", e));
    return true;
  }

  /** Vẽ sẵn mọi tiếng, cái nào hay dùng thì trước. Mất chừng nửa giây, rải ra để không giật hình. */
  private async prepare(c: AudioContext, m: Mixer): Promise<void> {
    await this.load("cham", c.sampleRate);
    const band = await renderBand();
    this.tune = new Music(c, m.music, band, crypto.getRandomValues(new Uint32Array(1))[0]!);
    this.tune.setMood(this.wantMood);
    for (const name of SOUND_NAMES) await this.load(name, c.sampleRate);
  }

  private async load(name: SoundName, rate: number): Promise<void> {
    const list = this.bank.get(name) ?? [];
    this.bank.set(name, list);
    while (list.length < EFFECTS[name].variants) list.push(await renderEffect(name, list.length, rate));
  }

  /** Chạy hay ngưng cho khớp với nút bật tắt và việc tab có đang hiện hay không. */
  private sync(): void {
    const { ctx, mixer } = this;
    if (!ctx || !mixer) return;
    if (this.settings.on && !document.hidden) {
      ctx.resume().catch(() => {}); // chưa được phép thì đợi cú chạm sau
      mixer.master.gain.setTargetAtTime(1, ctx.currentTime, 0.25);
      this.timer ??= setInterval(() => this.pump(), PUMP_MS);
    } else {
      clearInterval(this.timer);
      this.timer = undefined;
      ctx.suspend().catch(() => {});
    }
  }

  private pump(): void {
    if (this.ctx?.state !== "running" || !this.tune || !this.settings.music) return;
    this.tune.setNight(this.darkness());
    this.tune.pump(this.ctx.currentTime + AHEAD);
  }

  /** Phát một hiệu ứng. gan: 1 = ngay trước mặt, 0 = không nghe thấy. */
  play(name: SoundName, { gan = 1 }: { gan?: number } = {}): void {
    const { ctx, mixer } = this, list = this.bank.get(name);
    if (!ctx || !mixer || ctx.state !== "running" || !list?.length || !(gan > 0.03) || !this.settings.effects) return;
    const e = EFFECTS[name], now = ctx.currentTime;
    if (now - (this.last.get(name) ?? -Infinity) < e.gap) return;
    const buffer = list[Math.floor(Math.random() * list.length)]!;
    if (mixer.play(buffer, e.priority, Math.min(1, gan), e.variants > 1 ? 0.92 + Math.random() * 0.16 : 1)) this.last.set(name, now);
  }

  /** Nhạc nền chuyển dần, mất chừng ba giây. Gọi lại nhiều lần với cùng giá trị cũng không sao. */
  mood(m: Mood): void {
    this.wantMood = m;
    this.tune?.setMood(m);
  }

  /** 0 = ngày, 1 = đêm. Không gọi, hoặc truyền null, thì theo đồng hồ của máy người chơi. */
  night(v: number | null): void {
    this.wantNight = v;
  }

  private darkness(): number {
    const h = new Date().getHours();
    return this.wantNight ?? (h >= 19 || h < 5 ? 1 : 0);
  }

  setVolume(nhac: number, hieuUng: number): void {
    Object.assign(this.settings, { music: unit(nhac, this.settings.music), effects: unit(hieuUng, this.settings.effects) });
    this.mixer?.volume(this.settings);
    this.remember();
  }

  /** Bật hoặc tắt hết. Không truyền gì thì đảo lại. */
  toggle(on = !this.settings.on): void {
    this.settings.on = on;
    this.remember();
    if (on) this.wake();
    // Nhỏ dần rồi mới ngưng cho khỏi nghe tiếng bụp
    else if (this.ctx && this.mixer) {
      this.mixer.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
      setTimeout(() => this.sync(), 180);
    }
  }

  private remember(): void {
    try { localStorage.setItem(STORE, JSON.stringify(this.settings)); } catch { /* vẫn có tác dụng trong lần mở này */ }
  }
}

export const sound = new Sound();
