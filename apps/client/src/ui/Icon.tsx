const FILES = import.meta.glob<string>("./skin/icon/*.webp", { eager: true, query: "?url", import: "default" });

/** Tên icon theo tools/art/ui/QUY-TAC-ICON.md, ví dụ "res-luong". Cỡ chỉ được là một trong các cỡ ở đó. */
export function Icon({ ten, co, chu = "" }: { ten: string; co: 16 | 20 | 28 | 32 | 56 | 112; chu?: string }) {
  return <img class={`i${co}`} src={FILES[`./skin/icon/${ten}.webp`]} width={co} height={co} alt={chu} draggable={false} />;
}
