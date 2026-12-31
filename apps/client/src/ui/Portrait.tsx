import { HEROES, SECTS, type HeroId } from "@giang-ho/core";
import "./portrait.css";

/** Chân dung hiệp khách trong khung tròn màu phái. Để trống id thì vẽ khung chờ. Tên luôn có chữ bên cạnh nên ảnh không cần mô tả. */
export function Portrait({ id, small }: { id: HeroId | null; small?: boolean }) {
  const sect = id && HEROES[id].sect;
  return (
    <span class={`portrait${small ? " small" : ""}${id ? "" : " none"}`} style={sect ? { "--phai": `#${SECTS[sect].color.toString(16).padStart(6, "0")}` } : undefined} aria-hidden="true">
      {id && <img src={`${import.meta.env.BASE_URL}portraits/${id}.png`} alt="" width={256} height={256} loading="lazy" decoding="async" />}
    </span>
  );
}
