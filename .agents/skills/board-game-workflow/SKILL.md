---
name: board-game-workflow
description: Quy trình gọn cho coup-online khi thêm board game mới, sửa luật chơi/cơ chế lớn, refactor nhiều file, hoặc debug lỗi logic/đồng bộ Socket.IO phức tạp. Không dùng cho chỉnh sửa CSS, text hoặc thay đổi nhỏ.
---

# Board Game Workflow (`coup-online`)

Checklist thực chiến thay cho việc bật cả gói Superpowers. Luôn bám sát [AGENTS.md](../../../AGENTS.md) và chỉ đọc `docs/games/<game>.md` liên quan.

## 1. Thêm game mới / Sửa luật lớn

### Chốt thiết kế trước khi code
- Xác định rõ: **sĩ số** (`minPlayers`–`maxPlayers`, trần `ROOM_MAX_PLAYERS = 12`), **các pha & chuyển pha**, **timer từng pha**, **điều kiện thắng / hòa**.
- Liệt kê **edge-case luật** ngay từ đầu: thứ tự challenge/block, tương tác nhiều vai cùng pha, bỏ lượt khi hết giờ, người chơi mất kết nối giữa ván, `restartToLobby`, và `firstPlayerChallenge` (nếu có).
- Xác định dữ liệu mật cần giấu trong `sanitizeStateForPlayer(room, playerId)` (không rò rỉ vai trò/lá bài/đáp án của người chơi khác).

### Kiến trúc & Hợp đồng Plugin (không sửa lõi chung khi thêm game)
- **Không sửa** `server.js`, `game/roomManager.js`, `public/client.js` khi thêm game mới.
- **Backend:** tạo `game/games/<game>.js` (`extends BaseGame`: `initRoom`, `updateConfig`, `startGame`, `handleEvent`, `restartToLobby`, `sanitizeLobbyConfig`, `sanitizeStateForPlayer`) + tách `game/<game>/rules.js`, `engine.js` nếu dài; đăng ký ở `game/registry.js`.
- **Frontend:** tạo `public/games/<game>.js` gọi `window.GameRegistry.register(...)`; thêm view/config container và `<script src="/games/<game>.js">` vào `public/index.html`.
- Đối chiếu trực tiếp `public/client.js` và `public/games/tableFx.js` (không tự đoán tên hàm/payload):
  - `getStartStatus(state, isHost)` trả về `{ canStart, label }` (không dùng `{ disabled }`) và phải kiểm tra `isHost`.
  - `sanitizeStateForPlayer` phải expose `timerEndsAt` (và `serverNow`) ở top-level để `updateTimers` chung chạy đúng.
  - `lobby:updateConfig` truyền object cấu hình phẳng (`{ key: val }`), không bọc `{ patch: { ... } }`.
  - `BaseTableFX` chỉ có `enqueue(state.fxEvents, { replayAll })`, `setEnabled(loadPreference())`, `isEnabled()`, `reset()` — không có `fx.sync()` hay `fx.bindToggleButton()`.
- **Đồng bộ 2 phía:** hằng số vai trò/lá bài/timer ở backend (`game/`) và frontend (`public/games/`) phải khớp nhau.
- **Chuẩn giao diện Game 3D (Mobile + PC, bắt buộc):** giống `pigeon-agents` & `we-gotta-go` — luôn hiển thị (không ẩn trên desktop) **Joystick ảo + nút phụ** góc dưới-trái, **cụm kỹ năng MOBA hình quạt** (+ bàn phím cảm ứng nếu có) góc dưới-phải, **Minimap** góc trên-trái, **`aim-zone` kéo xoay** hỗ trợ cả touch lẫn mouse drag (nút `🎯` / nhấp đúp bật Pointer Lock PC), nút `⛶` toàn màn hình, overlay nhắc xoay ngang cho mobile dọc, và CSS thu gọn `@media (max-width: 900px), (max-height: 500px)`.

### TDD & Test bắt buộc (`node:test` + `assert/strict` + `vm`)
Viết `test/<game>.test.js` (xem mẫu `test/animalGuess.test.js`) phủ đủ:
1. **Happy path** đủ 1 vòng chơi đến `GAME_OVER` và `restartToLobby`.
2. **Edge-case luật:** challenge/block, nhiều vai cùng pha, timeout, disconnect/reconnect, input lỗi (sai pha, không phải lượt, payload quá giới hạn).
3. **Bảo mật state:** `sanitizeStateForPlayer` thực sự giấu thông tin mật theo từng `playerId`.
4. **Hợp đồng plugin frontend** (load qua `vm`): `init`, `getStartStatus`, `lobby:updateConfig`, `renderGame`, `updateTimers`.
5. **Asset SVG** (nếu có script sinh SVG): escape XML entities (`&`, `<`, `>`, `"`, `'`) và test parse SVG hợp lệ.

### Cập nhật tài liệu gọn
- Ghi chi tiết luật, Socket.IO events và gotchas vào `docs/games/<game>.md`.
- Chỉ thêm/cập nhật 1 dòng ngắn trong bảng của `AGENTS.md` (giữ `AGENTS.md` gọn ~6–7 KB).

## 2. Debug có hệ thống

1. Đọc `docs/games/<game>.md` của game đang lỗi trước khi đụng code.
2. Viết **test tái hiện lỗi** (chạy phải fail đúng triệu chứng) trước khi sửa.
3. Kiểm tra các nguyên nhân phổ biến của repo:
   - `sanitizeStateForPlayer` lộ/thiếu field (đặc biệt `timerEndsAt`, `serverNow`, thông tin mật).
   - Lệch hằng số / tên event chuỗi giữa `game/` và `public/games/`.
   - Timer không clear khi chuyển pha / `restartToLobby` / disconnect.
   - Thứ tự xử lý event Socket.IO hoặc race condition khi nhiều người bấm cùng lúc.
4. Sửa gọn đúng root cause — tránh vá triệu chứng.

## 3. Verify trước khi báo hoàn thành

- Chạy test có timeout:
  ```bash
  timeout 30s node --test test/<game>.test.js
  ```
  (Nếu có sửa lõi chung `server.js`, `roomManager.js`, `registry.js`, `baseGame.js`, chạy thêm `timeout 30s node --test test/server.test.js`.)
- **Chống treo test (bắt buộc):** nếu test hết timeout / chạy vô hạn (chưa dọn timer/socket hoặc vòng lặp vô hạn), dừng ngay tiến trình test và báo rõ file/tên test bị treo — không chờ mãi.
- Chỉ báo hoàn thành khi có output **PASS** thực tế từ lệnh vừa chạy (và kiểm tra `GET /health` → `{"ok":true}` nếu có sửa `server.js`).
