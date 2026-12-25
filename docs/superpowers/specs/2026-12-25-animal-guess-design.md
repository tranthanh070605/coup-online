# Thiết kế: Đoán Con Vật (`animal-guess`)

- **Ngày:** 2026-12-25
- **Mục tiêu:** Game thứ 13 kiểu Hedbanz 3D trên nền `coup-online`, người chơi hỏi Có/Không để tự đoán con vật trên đầu mình từ bảng 16/24/32 con (kho 210 con gồm 160 thật + 50 thần thoại, tên tiếng Việt).

## Các phương án đã cân nhắc
1. **Tái dùng sân khấu 3D `CozyRoom3D` có sẵn (Đã chọn):** dùng lại 1 WebGL context, thú bông Lobby, hệ thống camera/overlay, thêm mode `'animal-guess'` và reaction `nod`/`shake`, kèm chế độ 2D fallback. Nhẹ, đồng bộ giao diện, không phải dựng lại engine.
2. **Chỉ làm 2D trước, 3D sau:** nhanh hơn nhưng không đáp ứng yêu cầu game 3D theo ảnh mẫu ngay.
3. **Dựng cảnh 3D riêng tách khỏi `CozyRoom3D`:** tốn nhiều công và nặng WebGL context hơn.

## Quyết định đã chốt
- 1 kho chung duy nhất, tên tiếng Việt, có sinh vật thần thoại.
- Hỏi tự do (≤80 ký tự) + câu hỏi nhanh 1 chạm.
- Trả lời: `Có / Không / Không chắc` (20s, đủ phiếu qua sớm).
- Đoán bằng cách bấm ô trên bảng (16/24/32, mặc định 24) hoặc bỏ qua (20s).
- Tối đa 2 lượt hỏi/người/vòng; đoán sai không trừ sao.
- Cấu hình phòng chờ phẳng: `{ rounds: 1|3|5, boardSize: 16|24|32, askSeconds: 45|60|90 }`.
- 2–12 người, người đi đầu vòng 1 ngẫu nhiên.
- Điểm: 3★ / 2★ / 1★ theo thứ tự đúng trong vòng, +1★ nếu đúng ở lượt hỏi đầu tiên.
- Ghi chú riêng bằng chuột phải/nhấn giữ (lưu `sessionStorage`).
- Hình sticker `.webp` tạo bằng AI; con chưa có ảnh tự fallback emoji để game chơi được ngay.
