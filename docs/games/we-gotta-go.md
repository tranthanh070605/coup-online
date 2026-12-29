# We Gotta Go 3D (`we-gotta-go`) — Tài liệu tham chiếu

## 1. Tổng quan & Files
- **Class:** `WeGottaGoGame extends BaseGame` (`id: 'we-gotta-go'`, `1–8` người chơi — hỗ trợ chơi đơn luyện tập & co-op/troll).
- **Files chính:**
  - Backend: `game/games/weGottaGo.js`, `game/weGottaGo/{rules,maps,ai,engine}.js`
  - Frontend: `public/games/weGottaGo{Maps,Audio,3d,}.js`, `public/games/weGottaGo.css`
  - Test: `test/weGottaGo.test.js`

## 2. Cơ chế cốt lõi
- **3 Bản đồ lớn (`84m × 84m`, trần `5.8m`):** `mansion` (*Biệt Thự Ma Ám* — mặc định, gồm Sảnh chính thảm đỏ, Thư viện ma, Phòng ăn lớn, Bếp, Hầm mộ & Phòng Ngai Sứ WC), `mall` (*Siêu Thị & Hầm Mộ*), `school` (*Trường Học Đêm*).
- **Quái vật:** Xác Ướp Giấy Vệ Sinh (**TP Mummy**) có dải giấy bay theo chuyển động + Bóng Ma Ectoplasm (quái thứ 2 ở độ khó Khó).
- **3 Độ khó:** `easy` (2 khóa, 1 quái, `k=0.85`, 3 bồn cầu đơn), `normal` (3 khóa, 1 quái, `k=1.0`, 2 bồn cầu đơn), `hard` (4 khóa, 2 quái, `k=1.15`, 2 bồn cầu đơn).
- **Vòng lặp & Thoát hiểm:** Nhặt đủ Chìa khóa mở từng ổ khóa tím trên cửa Nhà Vệ Sinh Công Cộng → kích hoạt pha `WGG_ESCAPING` (45s). Tất cả người sống sót ngồi kịp lên hàng bồn cầu (thắng ngay) hoặc ít nhất 1 người ngồi thành công khi hết 45s → Thắng (xếp hạng S/A/B/C).
- **Hệ thống Đường ruột 2 lớp:** `solidLevel` (nâu/tím sẫm) + `gasLevel` (xanh lá); `critical` khi `>= 85%`.
- **Giữ `F` (Nhịn / Clench) vs Nhấn nhanh `F` (Rặn xả áp):**
  - Công thức sự cố: `clamp((solidLevel / 100) * k - (gasLevel >= 20 ? 0.05 : 0), 0.05, 0.95)`.
  - **Đệm an toàn 0.6s (`CLENCH_GRACE_MS = 600`):** Khi tự nhả nút **Nhịn** (trong khi vẫn còn stamina), bảo vệ chống tràn được giữ thêm `0.6s` để người chơi Mobile kịp bấm sang Nhặt/Mở khóa mà không bị nổ oan. Bị Ám sát nghìn năm / Jumpscare sẽ xóa ngay đệm này.
  - Trên **MOBA HUD**, nút **😖 NHỊN** là nút **to nhất** ở góc dưới phải.
- **4 ô đồ & 6 vật phẩm:** `key`, `jar`, `spare_pants`, `flashlight`, `plunger`, `stick` + Bồn cầu đơn (`3s`, 1 người/lần).
- **Sabotage (`allowSabotage`) & Hồn Ma:** Đá/đẩy (`V`), Ám sát nghìn năm (`R` / Chuột phải — kiểm tra dot product sau lưng `±65°`), Ném đồ (`G`). Bị loại rơi toàn bộ đồ tại tọa độ walkable & thành Hồn Ma bay tự do kèm kỹ năng `👻 Hù nhẹ` (CD `12s`).

## 3. Socket.IO Events
- Realtime: `game:realtime` (`15 Hz`, `volatile.emit`, unwrap `data.payload || data`).
- Events: `wgg:selectSlot`, `wgg:grab`, `wgg:use`, `wgg:throw`, `wgg:fart`, `wgg:kick`, `wgg:poke`, `wgg:interact`, `wgg:ghostSpook`, `wgg:hostEndGame`.
