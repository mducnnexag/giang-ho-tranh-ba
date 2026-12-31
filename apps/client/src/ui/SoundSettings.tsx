import { useState } from "preact/hooks";
import { sound } from "../audio/sound";
import "./sound-settings.css";

/** Bật tắt âm thanh và hai thanh trượt. Nằm trong bảng Cài đặt. */
export function SoundSettings() {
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
    <div class="sound-panel">
      <h3 class="vua-chu">Âm thanh</h3>
      {slider("Nhạc nền", "music")}
      {slider("Hiệu ứng", "effects")}
      <button type="button" class="nut" onClick={() => change(() => sound.toggle())}>{now.on ? "Tắt âm thanh" : "Bật âm thanh"}</button>
    </div>
  );
}
