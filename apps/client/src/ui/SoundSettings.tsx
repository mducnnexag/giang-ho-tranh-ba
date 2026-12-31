import { useState } from "preact/hooks";
import { sound } from "../audio/sound";
import "./sound-settings.css";

/** Nút Âm thanh ở cột phải, bấm vào thì mở bảng bật tắt và hai thanh trượt. */
export function SoundSettings() {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState({ ...sound.settings });
  const change = (act: () => void) => {
    act();
    setNow({ ...sound.settings });
  };
  const slider = (label: string, key: "music" | "effects") => (
    <label>
      <span>{label}<b aria-hidden="true">{Math.round(now[key] * 100)}</b></span>
      <input
        type="range" min="0" max="100" step="5" disabled={!now.on} value={Math.round(now[key] * 100)}
        onInput={(e) => {
          const v = Number(e.currentTarget.value) / 100;
          change(() => (key === "music" ? sound.setVolume(v, now.effects) : sound.setVolume(now.music, v)));
        }}
        // Buông tay thì nghe thử một tiếng cho biết to nhỏ
        onChange={() => key === "effects" && sound.play("tinNhan")}
      />
    </label>
  );
  return (
    <div class="sound">
      <button type="button" class="pill" aria-expanded={open} aria-pressed={open} onClick={() => setOpen(!open)}>Âm thanh</button>
      {open && (
        <section class="sound-panel" aria-label="Âm thanh">
          <button type="button" class="ghost" onClick={() => change(() => sound.toggle())}>{now.on ? "Tắt âm thanh" : "Bật âm thanh"}</button>
          {slider("Nhạc nền", "music")}
          {slider("Hiệu ứng", "effects")}
        </section>
      )}
    </div>
  );
}
