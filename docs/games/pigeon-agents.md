# Pigeon Agents 3D (`pigeon-agents`) — Tài liệu tham chiếu

## 1. Tổng quan & Files
- **Class:** `PigeonAgentsGame extends BaseGame` (`id: 'pigeon-agents'`, `2–10` người + đàn `20 / 28 / 36` bồ câu NPC).
- **Model 3D thật (CC0 1.0):** `public/assets/models/city-pigeon.glb` (`1.67 MB`, PBR BaseColor + MetallicRoughness + Normal, xem `LICENSE.txt`). Three.js được phục vụ nội bộ từ `node_modules/three` qua `/vendor/three/` & `/vendor/three/addons/`.
- **Files chính:**
  - Backend: `game/games/pigeonAgents.js`, `game/pigeonAgents/{rules,maps,ai,engine}.js`
  - Frontend: `public/games/pigeonAgents{Maps,Audio,3d,}.js`, `public/games/pigeonAgents.css`
  - Test: `test/pigeonAgents.test.js`

## 2. Cơ chế cốt lõi
- **3 Chế độ chơi:** `mission` (*Điệp Vụ Mật* — hạ hết hoặc hoàn thành 3 Bánh Vàng bí mật), `elimination` (*Sinh Tử Thuần* — 45s cuối random tâm bo thu hẹp, hết giờ vẫn đấu overtime đến khi còn **1 người sống sót**, chạm bo sẽ lộ vị trí ngay trên minimap), `points_3r` (*Đấu 3 Hiệp* — hạ `+3đ`, sống sót `+2đ`).
- **3 Bản đồ 3D:** `park` (*Quảng Trường Công Viên*), `rooftop` (*Sân Thượng Đô Thị*), `station` (*Sân Ga Tàu Điện*).
- **2 HP & 3 Vũ khí (chọn bí mật 10s `PA_LOADOUT`):** `pistol` (1 HP, 6 viên), `shotgun` (5 tia, ≤8.5m 2 HP, 2 viên), `sniper` (zoom 3.2x, 2 HP, 2 viên) + Ống nhòm (zoom 2.5x không lộ súng).
- **Phạt bắn nhầm NPC (không trừ HP):** Toàn bộ đàn bồ câu NPC hoảng loạn bay lên trong `4s` (`panicUntil`), ai không kịp bay lên cùng sẽ lộ vị trí dưới đất; người bắn bị **khóa súng `5s`** (`gunLockedUntil`).
- **Thể lực bay & Ăn bánh vụn:** Bay/chạy nhanh tốn thể lực (`0–100`), **không tự hồi**. Đứng gần mẩu bánh vụn bấm giữ skill **Ăn bánh (`E`)** để hồi `+35` thể lực.
- **Tối ưu 3D, Map & Mobile:** `THREE.InstancedMesh` cho toàn bộ đàn bồ câu (`city-pigeon.glb`) và bánh vụn (giảm mạnh draw call & triangle shadow pass), static shadow baking (`shadowMap.autoUpdate = false`), dự đoán chuyển động 60 FPS cục bộ (`resolveMovementClient`) + ngoại suy nhẹ cho chim khác. Đã xử lý triệt để Z-fighting ở khớp nối tường/cỏ/cầu và thêm texture thủ tục giàu chi tiết cho cả 3 map. Trên điện thoại tự kích hoạt toàn màn hình + khóa xoay ngang khi vào trận / chọn vũ khí / chạm đầu tiên kèm overlay nhắc xoay ngang cho iOS Safari.

## 3. Socket.IO, Chống hack & Tối ưu Băng thông
- Realtime `game:realtime` (`15 Hz`, no-ack, `volatile.emit`, giới hạn riêng `guard.allowRealtime`: 45 gói/s).
- Mảng `birds[]` nén dạng tuple 10 phần tử `[id, x, y, z, headYaw, headPitch, animCode, wpCode, flags, bodyYaw]` trộn lẫn người chơi và NPC dưới mã ẩn danh `eid` xáo trộn mỗi hiệp — **không có `playerId`, `name` hay `isNpc`**. Phần tử `bodyYaw` kết hợp shader uốn cổ trên `THREE.InstancedMesh` giúp tách biệt hướng thân và hướng đầu (`±75°` ngang, `±40°` dọc): khi di chuyển/bay cả đầu lẫn thân cùng hướng theo chiều di chuyển (đầu hơi dẫn trước thân khi rẽ + gật gù nhẹ khi đi bộ/chạy), khi dừng giữ nguyên tư thế cho tới khi xoay góc nhìn, và chỉ ngoái cổ theo camera khi đứng yên (hoặc rút súng/ngắm); đàn NPC đồng nhất lúc đi và ngoái đầu ngẫu nhiên khi đứng yên/mổ bánh. Chỉ gửi `crumbs` (`[id, x, y, z]`) khi `crumbsVersion` thay đổi (ăn bánh / rơi thêm bánh / reconnect) → tiết kiệm ~80% băng thông trên Render Free.
- **UAV quét bản đồ & 6 Vật phẩm đột biến** (công tắc `enableExtras`, mặc định **Bật** ở cả 3 chế độ):
  - **UAV:** Bay mỗi `28–38s` (tạm dừng khi bo 45s cuối của Sinh Tử bật), báo trước đường bay `2.5s` trên minimap rồi chiếu vòng tròn `r = 8.5m`. Bị quét lộ chấm đỏ trên minimap + lưu dấu `2.5s`; né bằng chạy thoát vòng, núp dưới tán cây (`park`), cầu gỗ (`rooftop`), cầu vượt (`station`), khói hoặc gây nhiễu.
  - **Hòm Bí Ẩn (`?`):** Rơi tối đa `3` hòm trên map (chấm tím trên minimap). Đi ngang tự nhặt nếu túi trống, bấm `E` gần hòm để đổi món. Cả 6 món dùng qua nút `🎒 Dùng đồ` / phím `G`: **🛡️ Khiên** (`30s`, chặn 1 phát bắn kể cả Súng tỉa), **📢 Còi** (loạn đàn 4s không khóa súng), **💨 Khói** (`r=5m`, `6s`, miễn nhiễm UAV/Bo), **⚡ Tăng lực** (100 thể lực +35% tốc độ `7s`), **📡 Bù nhìn** (chấm đỏ giả & miễn nhiễm UAV `10s`), **🔭 Radar** (quét `r=14m`, `3s`, riêng người dùng).
- Events: `pa:pickWeapon`, `pa:shoot`, `pa:eat`, `pa:useItem`, `pa:reload`, `pa:chat`, `pa:hostEndGame`.
