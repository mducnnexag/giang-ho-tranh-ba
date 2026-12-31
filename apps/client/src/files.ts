/** Đọc tệp nhị phân trong thư mục public (bản đồ, model). Mọi chỗ cần .bin hay .glb đều phải đi qua đây. */
export async function readFile(path: string): Promise<ArrayBuffer> {
  // Bản chơi thử mang sẵn tệp trong mã, bản chạy thật thì danh sách này rỗng
  const { default: inside } = await import("virtual:kem-tep");
  const packed = inside[path];
  if (packed) return Uint8Array.from(atob(packed), (c) => c.charCodeAt(0)).buffer;
  const res = await fetch(`${import.meta.env.BASE_URL}${path}`);
  if (!res.ok) throw new Error(`Không tải được ${path} (${res.status})`);
  return res.arrayBuffer();
}
