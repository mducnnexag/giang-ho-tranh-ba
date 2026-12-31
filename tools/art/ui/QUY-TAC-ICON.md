# QUY TẮC ICON HUD (chủ dự án yêu cầu: có quy tắc màu sắc và diện tích chiếm, ít màu thôi)

Áp dụng cho cả D, E, F. Đè lên mọi câu trái với nó ở các đề bài trước. Icon nào không qua máy đo thì chưa được giao.

## 1. Màu: mỗi kiểu chỉ có 3 màu, mỗi màu một nghĩa
| | Nền sáng (khối chính) | Chủ đạo | Nhấn | Son (chỉ cho đánh và chấm báo) |
|---|---|---|---|---|
| D Thanh Phong | ngà #FBF3E0 | lam #3F84B8 | vàng kim #D9A441 | #C8402F |
| E Bạch Ngọc | ngọc trắng #EAF6F0 | ngọc xanh #3E9C86 | vàng kim #D9B25A | #C24A3E |
| F Vân Lụa | trắng lụa #FFF8F2 | xanh trời #5FA9D4 | hồng đào #F0A38F | #D0483A |

- Một icon tối đa 3 màu trong bảng của kiểu, mỗi màu tối đa 3 sắc độ (sáng, giữa, tối) để có khối. Không thêm màu nào khác: không da người, không xanh lá, không tím, không nâu gỗ.
- Tỉ lệ diện tích trong icon: nền sáng khoảng 60%, chủ đạo khoảng 30%, nhấn khoảng 10% (mỗi phần lệch tối đa 12 điểm phần trăm).
- Màu theo NHÓM CHỨC NĂNG, không theo đồ vật:
  - menu-*, sk-*, ct-*, bc-*, hq-*: đúng tỉ lệ 60/30/10 ở trên. Công trình (ct-* và menu-tong-dan) được 45/45/10 vì mái vốn lớn: thân sáng, mái chủ đạo, chi tiết nhấn. Mọi công trình cùng một màu mái, phân biệt bằng DÁNG.
  - hd-* (hành động): hình một màu sáng, đặt trên đĩa tròn. Đĩa chủ đạo cho mọi việc, đĩa son CHỈ cho Đánh.
  - tt-* (trạng thái đạo quân): một màu sáng trên chấm chủ đạo; đang đánh thì chấm son.
  - he-* (binh chủng): hình sáng, chi tiết nhấn, trên nền HÌNH THOI chủ đạo (đĩa tròn là của hành động và trạng thái).
- NGOẠI LỆ DUY NHẤT, tài nguyên: mỗi món đúng 1 màu riêng, 3 sắc độ, để liếc là biết: Lương #E3B341, Gỗ #A9744A, Sắt #8FA6B8, Danh Vọng = chủ đạo cộng nền sáng của kiểu. Không dùng ba màu này ở icon khác.
- Người (Hiệp khách, Bang hội, Kỳ Nhân): vẽ thành dáng người khối đơn giản, không mặt, theo 3 màu. Chân dung thật chỉ dùng ở ô chân dung.

## 2. Diện tích
- Khung chuẩn 192x192, vùng an toàn 160x160 ở giữa (lề 16).
- Hình vuông hoặc tròn: cao và rộng 136-144. Hình cao hoặc dẹt: cạnh dài 152-160.
- Điểm ảnh đặc (alpha > 50%) chiếm 38-48% khung. Icon trong cùng một nhóm lệch nhau tối đa 6 điểm phần trăm, để không cái nào trông to hơn cái nào.
- Trọng tâm điểm ảnh lệch tâm khung tối đa 5 px mỗi chiều.
- Mỗi icon tối đa 5 khối chính. Khối nhỏ nhất và khe nhỏ nhất: từ 10 px ở khung 192 (tức từ 1,7 px khi hiện 32 px).
- Bóng đổ: một kiểu cho cả bộ, mềm, alpha tối đa 25%, không tính vào diện tích.

## 3. Cỡ hiện và diện tích trên màn hình (844x390)
| Nhóm | Cỡ hiện | Vùng chạm |
|---|---|---|
| Tài nguyên | 20 | cả dải |
| Trạng thái đạo quân | 16 | không |
| Sự kiện | 28 | 44 |
| Menu | 32 | 48 |
| Hành động | đĩa 44, Đánh 56; hình chiếm 60% đĩa | bằng đĩa, tối thiểu 44 |
| Công trình trong bảng | 56, mục đang chọn 112 | cả dòng |
Chỉ dùng các cỡ này. Tổng diện tích ô icon trên màn chính tối đa 4% màn hình.

## 4. Màu của cả HUD
Màn chính (trừ chân dung, bản đồ và nhãn bản đồ) chỉ có: chữ trắng, 3 màu của kiểu, son cho chấm báo, và 3 màu tài nguyên. Chữ vàng chỉ khi cần chú ý (kho sắp đầy, sắp hết giờ).
Trong bảng lớn: chữ đậm một màu, chữ phụ một màu nhạt hơn cùng tông, nút chính chủ đạo, nút phụ nhấn, son chỉ cho "thiếu".

## 5. Máy đo: icon/dung/kiem-icon.py (họa sĩ viết, OpenCV)
Với từng icon in ra: diện tích đặc %, hộp bao, độ lệch trọng tâm, tỉ lệ từng màu (gán điểm ảnh vào màu gần nhất của bảng trong không gian Lab, so theo sắc và độ đậm chứ không theo độ sáng),
phần trăm điểm ảnh ngoài bảng màu (tối đa 3%). Vượt thì ghi SAI và thoát mã 1. Kèm tờ to-<kiểu>.png: cả bộ ở đúng cỡ hiện, một hàng ảnh xám để xem độ đậm có đều không.
