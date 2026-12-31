# Figure Me Out 3D (`figure-me-out`) — Tài liệu tham chiếu

## 1. Tổng quan & Files
- **Class:** `FigureMeOutGame extends BaseGame` (`id: 'figure-me-out'`, `1–12` người chơi; chơi đơn với `botCount = 0` tự động kèm `3` Bot AI).
- **Nhân vật 3D:** Dùng lại đúng **12 thú bông 3D từ Sảnh chờ** (`Room3DCatalog`), đeo **băng trán LED hiển thị mã số** gắn riêng mặt trước (`THREE.FrontSide`), kèm khăn màu Đỏ/Xanh ở chế độ Đấu Đội.
- **Asset 3D thật (CC0 1.0):** `public/assets/models/santorini/` (`fountain.glb`, `market_stall.glb`, `gallery_bench.glb`, `planter.glb`, `plaza_lamp.glb`, `shop_a.glb`, `shop_b.glb`, tổng ~558 KB, kèm `LICENSE.txt`) nạp qua `GLTFLoader` cùng `ACESFilmicToneMapping`, `HemisphereLight`, Sky Dome gradient, Bump Map, biển Aegean cuộn sóng, 3 thuyền buồm, tia nước đài phun và cánh hoa giấy bay.
- **Files chính:**
  - Shared UMD: `public/games/figureMeOutMaps.js` (3 bản đồ 44×44m, `resolveMovement`, `getGroundHeightAt`, `raycastWorld`, `isSegmentBlockedBySmoke`).
  - Backend: `game/games/figureMeOut.js`, `game/figureMeOut/{rules,ai,engine}.js`.
  - Frontend: `public/games/figureMeOut{Audio,3d,}.js`, `public/games/figureMeOut.css`.
  - Test: `test/figureMeOut.test.js`.

## 2. Chế độ, Pha & Cấu hình sảnh
- **3 Chế độ:**
  - `survival` (*Sinh Tử*): Loại trực tiếp, chọn `1` hoặc `3` hiệp (hạ `+3đ`, sống sót `+2đ`).
  - `team` (*Đấu Đội*): Chia 2 phe Đỏ (`1`) / Xanh (`2`), đồng đội ẩn số trán (`TEAM`), không thể gõ nhầm đồng đội.
  - `deathmatch` (*Đấu Điểm*): Hồi sinh sau `3.5s` kèm **mã số trán mới**; đầu tiên đạt `8` mạng hoặc cao điểm nhất khi hết giờ thắng (cưỡng bức `1` hiệp).
- **Các pha:** `LOBBY` → `FMO_COUNTDOWN` (`4s`) → `FMO_PLAYING` (`120 / 180 / 240s`) → `FMO_ROUND_END` (`5s`) → … → `FMO_GAME_OVER`.
- **Cấu hình phẳng (`lobby:updateConfig`):** `mode`, `mapId` (`santorini` | `office` | `warehouse` | `plaza`, mặc định `santorini`), `digitCount` (`3|4|5|6`), `rounds` (`1|3`), `roundDurationSec` (`120|180|240`), `antiCampSec` (`0|10|15|25|40`, mặc định `15`), `botCount` (`0|2|4|6|8`), `botDifficulty` (`easy|normal|hard`).

## 3. Cơ chế cốt lõi & Trang bị
- **Gõ mã & Phạt sai:** Gõ đủ `digitCount` chữ số tự gửi ngay (PC: `0–9` / Numpad, `Backspace`; Mobile: bàn phím số `3×4` nổi). Gõ sai bị **khóa gõ `2.5s`** (`typeLockUntil`) + **lộ vị trí `2.0s`** (`exposedUntil`, vòng sóng đỏ 3D & chấm đỏ minimap).
- **Sẵn có:** Ống nhòm (`Chuột phải` / `V`, zoom `FOV 22°`, tốc độ `×0.55`), Máy ảnh (`Chuột trái` / `R`, CD `12s`, chụp frame WebGL hiện tại thành ảnh Polaroid ghim `5.0s`), khởi đầu `1 Khói (Q)` + `1 Flashbang (E)`.
- **Vật phẩm rơi trên map** (rơi sẵn `6` món đầu hiệp, tối đa `8`, sinh mỗi `10s`): ưu tiên `smoke` (bom khói), `flash` (bom sáng) — cộng dồn tối đa `3`/ô, cùng `visor` (**Mặt nạ che trán `4s`**, bấm `F`) và `reroll` (**Đổi số trán mới**, bấm `F`).
- **Phạt núp góc / úp mặt vào tường (`antiCampSec`):** Đứng úp mặt sát tường hoặc trốn góc ngoài quá giới hạn (mặc định `15s`, cảnh báo trước `5s`) → **bị cưỡng bức xoay 180° hướng ra tâm map** kèm khóa xoay `1.5s` và lộ vòng đỏ `3s`.
- **Hiệu ứng Khói & Flashbang 3D:** Khói nhiều lớp `DoubleSide` kèm màn sương mờ khi đứng trong khói (`me.inSmoke`); Flashbang nổ lõi sáng, vòng sóng xung kích, tia lửa và `PointLight` lóe sáng; lựu đạn bay có đuôi khói/tia lửa.
- **Bo thu hẹp:** Ở `45s` cuối của `survival`/`team`, tâm bo ngẫu nhiên thu dần (`30m → 2.5m`, overtime `1.2m`); ngoài bo tụt `zoneHp` (`18/s`).
- **Bot AI công bằng:** Chỉ đọc số khi địch trong `22m`, FOV `±50°`, LOS rõ, không bị khói/mặt nạ che, bot không bị choáng Flash, và trán mục tiêu hướng về bot (`dot > 0.15`).

## 4. Socket.IO Events & Realtime Tuple
- Realtime `game:realtime` (`15 Hz`, `volatile.emit`):
  - Input client → server: `fmo:input` (`{ moveX, moveZ, yaw, pitch, sprint, crouch, jump, zooming }`).
  - Player tuple: `[id, name, x, y, z, yaw, pitch, flags, teamCode, avatarId, displayCode]`.
  - **Bảo mật:** `displayCode` luôn rỗng (`""`) đối với chính bản thân khi còn sống, đồng đội ở `team`, hoặc người đang bật `visor`. `myRevealedCode` chỉ trả về khi đã bị loại hoặc ở `FMO_ROUND_END` / `FMO_GAME_OVER`. Khi bị loại ở `survival`/`team`, minimap chỉ hiện toàn bộ địch nếu phòng bật `godModeSpectate`.
- Reliable events: `fmo:submitCode`, `fmo:cameraSnap`, `fmo:throwSmoke`, `fmo:throwFlash`, `fmo:useUtility`, `fmo:hostEndGame`.

## 5. Gotchas
- Đồng bộ `FMO_PHASES`, `FMO_FLAGS` (gồm `PRONE = 1024`), tư thế `stand / crouch / prone`, và thông số vật lý giữa `game/figureMeOut/rules.js` và `public/games/figureMeOut.js` / `figureMeOut3d.js`.
- `client.js` bọc input realtime thành `{ event: 'fmo:input', payload: { ... } }` → `handleRealtimeInput` bắt buộc phải unwrap `rawPayload.payload` trước khi đọc `moveX/moveZ/yaw/pitch/stance/jump`.
- Camera & character forward convention khớp cả 2 phía: `forward = (Math.sin(yaw), 0, Math.cos(yaw))`, `right = (-Math.cos(yaw), 0, Math.sin(yaw))`.
- `onStateChange` của frontend phải tự gọi `onLeaveView()` khi về `LOBBY` hoặc đổi game vì `public/client.js` không bị chỉnh sửa.
