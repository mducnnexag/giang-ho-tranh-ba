# Giang Hồ Tranh Bá

Game chiến thuật online trên web: khung chơi kiểu Rise of Kingdoms, linh hồn võ lâm.
Thiết kế đầy đủ nằm trong [SPEC.txt](SPEC.txt).

**Đang ở:** xong Giai đoạn 0 (khung dự án), 1 (bản đồ) và 2 (tài khoản, tổng đàn, hành quân online). Tiếp theo là Giai đoạn 3 (đánh nhau).

## Chạy trên máy

Cần Node 22 trở lên.

```bash
npm install
npm run preview
```

Mở http://localhost:8787, mã mời là `giangho`. Lệnh này chạy đúng máy chủ sẽ dùng thật (Worker + Durable Object).
Muốn thử hai người trên một máy thì mở thêm một cửa sổ ẩn danh.
Dữ liệu thử nằm trong `apps/server/.wrangler`, xóa thư mục đó là có thế giới mới.

Khi sửa giao diện, chạy hai cửa sổ để thấy thay đổi ngay: `npm run dev:server` và `npm run dev`.

## Kiểm thử

```bash
npm run check
```

Gồm kiểm tra kiểu, luật chơi, bản dựng, và trình duyệt thật: hai người thấy quân của nhau, đổi hướng, rớt mạng,
tải lại trang, máy chủ ngủ rồi thức, máy chủ tắt đột ngột.
Lần đầu cần `npx playwright install chromium`.

## Sửa bản đồ

1. Tô lại `tools/art/map/ban-do.png` bằng 5 màu trong `tools/art/map/palette.py`.
2. Chạy:

```bash
pip install -r tools/art/requirements.txt
npm run map
```

Tô sai cấu trúc (thiếu cửa ải, vùng bị cô lập...) thì lệnh báo lỗi và giữ nguyên bản đồ cũ.
Tên vùng, cửa ải, danh sơn nằm trong `tools/art/map/names.json`.

## Đưa lên mạng (miễn phí)

1. Tạo tài khoản Cloudflare gói miễn phí.
2. Tạo API token với mẫu **Edit Cloudflare Workers**, và lấy **Account ID**.
3. Trong GitHub: Settings → Secrets and variables → Actions, thêm `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`,
   và `MA_MOI` là mã mời do bạn tự đặt. Chưa có `MA_MOI` thì không ai lập phái mới được.
4. Đẩy code lên nhánh `main`. GitHub kiểm thử rồi tự triển khai.
5. Mời bạn bè bằng link `https://địa-chỉ-game/#moi=MÃ-MỜI`, mã sẽ được điền sẵn.

Tài khoản không có email hay mật khẩu. Mỗi người giữ một mã khôi phục 26 ký tự, máy chủ chỉ lưu bản băm nên
không ai lấy lại giúp được, kể cả bạn.

## Thư mục

| Thư mục | Nội dung |
|---|---|
| `packages/core` | Luật chơi và dữ liệu bản đồ, dùng chung cho máy chủ và trình duyệt. `realm.ts` là toàn bộ thế giới |
| `packages/protocol` | Tin nhắn giữa trình duyệt và máy chủ |
| `apps/client` | Three.js + Preact |
| `apps/server` | Cloudflare Worker + Durable Object |
| `tools/art` | OpenCV: ảnh tô màu thành bản đồ |
| `e2e` | Kiểm thử bằng trình duyệt thật |
