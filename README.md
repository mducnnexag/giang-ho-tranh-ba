# Giang Hồ Tranh Bá

Game chiến thuật online trên web: khung chơi kiểu Rise of Kingdoms, linh hồn võ lâm.
Thiết kế đầy đủ nằm trong [SPEC.txt](SPEC.txt).

**Đang ở:** code của Giai đoạn 0 tới 9 đã xong và chạy được trên máy. Còn chờ: đưa lên mạng, đo trên điện thoại thật,
và một tuần chơi với người thật. Danh sách đầy đủ ở cuối mục 8 của SPEC.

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

Gồm kiểm tra kiểu, luật chơi, bản dựng, và trình duyệt thật: hai người thấy quân của nhau, đánh nhau, người thứ ba
nhảy vào, bẫy không lộ, đổi hướng, rớt mạng, tải lại trang, máy chủ ngủ rồi thức, máy chủ tắt đột ngột.
Lần đầu cần `npx playwright install chromium`.

Thử tải với nhiều người chơi giả, trên một máy chủ riêng ở máy này (đừng bắn vào server thật, sẽ cháy hạn mức):

```bash
npm run load -- --nguoi 50 --phut 30
```

Kết quả ghi vào `tools/load/ket-qua.json`.

## Sửa bản đồ

1. Tô lại `tools/art/map/ban-do.png` bằng 5 màu trong `tools/art/map/palette.py`.
2. Chạy:

```bash
pip install -r tools/art/requirements.txt
npm run map
```

Tô sai cấu trúc (thiếu cửa ải, vùng bị cô lập...) thì lệnh báo lỗi và giữ nguyên bản đồ cũ.
Tên vùng, cửa ải, danh sơn nằm trong `tools/art/map/names.json`.

## Sửa nhân vật

Dáng, màu áo, kiểu tóc, binh khí của từng người nằm trong `tools/art/character/nhan_vat.py`. Sửa xong chạy:

```bash
pip install -r tools/art/requirements-character.txt
npm run character              # cả 12 người, hoặc: npm run character -- bach_lo han_phong
```

Model lệch bản vẽ, quá số tam giác hoặc quá nặng thì lệnh báo lỗi và giữ nguyên model cũ.
Xem lại bằng ảnh: `node tools/art/character/duyet/duyet.mjs`. Nhà cửa và trại nằm trong `apps/client/src/scene/houses.ts`.

## Sửa giao diện và icon

Mọi màu, khung, nút, phông chữ của HUD nằm trong `apps/client/src/ui/skin/`: đổi màu thì sửa các biến ở đầu `kit.css`.
Icon phải theo luật trong [QUY-TAC-ICON.md](tools/art/ui/QUY-TAC-ICON.md): tối đa 3 màu, hình đặc chiếm 38 tới 48% ô.

1. Dựng lại icon bằng Blender: xem [tools/art/ui/dung/README.md](tools/art/ui/dung/README.md).
2. Nén vào game rồi đo lại:

```bash
python3 tools/art/ui/xuat_icon.py tools/art/ui/dung/ra/d apps/client/src/ui/skin/icon
```

Bài kiểm `e2e/hud.spec.ts` và `e2e/bang.spec.ts` đo màn hình thật: HUD che tối đa 15%, ô giữa trống, nút từ 44 px, chữ đủ rõ.

## Đưa lên mạng (miễn phí)

1. Tạo tài khoản Cloudflare gói miễn phí.
2. Tạo API token với mẫu **Edit Cloudflare Workers**, và lấy **Account ID**.
3. Trong GitHub: Settings → Secrets and variables → Actions, thêm `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`,
   và `MA_MOI` là mã mời do bạn tự đặt. Chưa có `MA_MOI` thì không ai lập phái mới được.
   Muốn có trang quản trị thì thêm `KHOA_QUAN_TRI`, ít nhất 16 ký tự, không dấu, không dấu cách.
4. Đẩy code lên nhánh `main`. GitHub kiểm thử rồi tự triển khai.
5. Mời bạn bè bằng link `https://địa-chỉ-game/#moi=MÃ-MỜI`, mã sẽ được điền sẵn.

Tài khoản không có email hay mật khẩu. Mỗi người giữ một mã khôi phục 26 ký tự, máy chủ chỉ lưu bản băm nên
không ai lấy lại giúp được, kể cả bạn.

## Quản trị

Mở `https://địa-chỉ-game/quan-tri` và nhập `KHOA_QUAN_TRI`. Ở đó bạn:

- tải bản sao lưu cả thế giới về máy, và nạp lại khi cần (nạp sẽ ghi đè, nên phải gõ chữ xác nhận);
- xem số người online và số dòng đã ghi trong ngày so với hạn mức miễn phí;
- khóa hoặc mở khóa một người chơi, gửi thông báo cho mọi người.

Sai khóa 5 lần thì phải chờ 15 phút. Chưa đặt khóa thì trang này không tồn tại.
Nên tải một bản sao lưu mỗi tuần và trước mỗi lần đổi luật chơi.

## Chỉnh máy chủ

Các biến này đều có sẵn giá trị mặc định, chỉ đặt khi cần (trong `vars` của `apps/server/wrangler.jsonc`):

| Biến | Ý nghĩa | Mặc định |
|---|---|---|
| `BAO_HO_GIO` | Người mới được bảo hộ bao nhiêu giờ. Chơi thử với bạn bè thì đặt `0` | 24 |
| `GIOI_HAN_IP` | Mỗi mạng lập được bao nhiêu tài khoản mới một ngày | 5 |
| `NHIP_LUU` | Bao nhiêu giây ghi ổ đĩa một lần | 15 |
| `BOT` | `0` là tắt mười môn phái máy | bật |
| `BI_KIP_NGAY` | `1` là bí kíp hiện sau 5 giây và khung tranh đoạt mở cả ngày, chỉ để thử. Không đặt `MUA_TOC_DO` thì mở luôn mọi thứ | tắt |
| `MUA_TOC_DO` | Tốc độ mùa giải. `0` là mở hết mọi thứ ngay, bắt đầu từ tuần 3. `672` là 4 tuần nén còn 1 giờ | 1 |

## Thư mục

| Thư mục | Nội dung |
|---|---|
| `packages/core` | Luật chơi và dữ liệu bản đồ, dùng chung cho máy chủ và trình duyệt. `realm.ts` là toàn bộ thế giới |
| `packages/protocol` | Tin nhắn giữa trình duyệt và máy chủ |
| `apps/client` | Three.js + Preact |
| `apps/server` | Cloudflare Worker + Durable Object |
| `tools/art` | OpenCV và Blender: ảnh tô màu thành bản đồ, bản vẽ thành nhân vật 3D |
| `tools/sim` | Mô phỏng cân bằng và tốc độ phát triển |
| `tools/load` | Thử tải nhiều người chơi giả |
| `e2e` | Kiểm thử bằng trình duyệt thật |
