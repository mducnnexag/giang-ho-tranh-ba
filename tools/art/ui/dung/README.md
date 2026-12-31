# Icon HUD: mã dựng

Cài (Python 3.13, bpy chạy một mình, không cần cài Blender):

    python3.13 -m venv v && v/bin/pip install -r requirements.txt

Chạy:

    python xuat.py d                  # xuất cả bộ kiểu D vào ra/d, 4-5 giây mỗi icon, 2 nhân
    python xuat.py d menu- hd-danh    # chỉ các icon có tên bắt đầu như vậy
    python kiem-icon.py d             # máy đo: sai luật nào ghi luật đó, thoát mã 1
    python to-duyet.py d              # tờ duyệt ra/to-d.png: đúng cỡ hiện, ba nền, ảnh xám

Đổi nơi ghi và nơi đọc bằng biến `ICON_RA`.

| Tệp | Việc |
|---|---|
| luat.py | Bảng màu ba kiểu, tên icon, mọi con số của luật. Xuất và đo cùng đọc tệp này. |
| hinh_icon.py | Hình của từng icon. Mỗi mảnh chỉ mang vai màu: S sáng, C chủ đạo, N nhấn, R son, T tài nguyên. |
| khoi.py | Hộp khối: hộp, tấm, tiện tròn, ống, mái cong. |
| xuat.py | Blender cho vai màu và độ sáng tối, màu do bảng quyết định. Tự chỉnh cỡ, diện tích, trọng tâm. |
| kiem-icon.py, to-duyet.py | Máy đo và tờ duyệt. |

- Bản `-hinh`: chỉ hình sáng, chi tiết màu đĩa thành lỗ, cho nút đã có đĩa. Không xét diện tích và trọng tâm.
- Bản có đĩa: đĩa chiếm 143 trên 192 điểm. Muốn đĩa rộng D thì đặt ảnh rộng D x 1,34.
- Tờ duyệt dùng phông DejaVu Sans của hệ thống (gói fonts-dejavu-core).
- Nguồn: tự dựng bằng code, không dùng hình hay model của ai.
