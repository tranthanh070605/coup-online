# AGENTS.md — Tài liệu tham chiếu nhanh cho `coup-online`

> File này tóm tắt kiến trúc, logic game và quy trình bảo trì để các phiên làm việc sau nắm bắt ngay mà không cần đọc lại toàn bộ ~3.000 dòng code.

## 1. Tổng quan & Quy trình Deploy
- **Stack:** Node.js (`>=18.0.0`), Express `^4.21.2`, Socket.IO `^4.8.1`, Vanilla HTML/CSS/JS. State lưu hoàn toàn trên RAM (không database).
- **Repo GitHub:** `https://github.com/tranthanh070605/coup-online` (nhánh `main`).
- **URL Live (Render):** `https://coup-online-ey26.onrender.com`
- **Deploy Render:** Cấu hình qua `render.yaml` (`runtime: node`, `region: singapore`, `plan: free`, `healthCheckPath: /health`, `autoDeploy: true`).
- **Quy trình bảo trì / thêm tính năng:**
  1. Sửa code & kiểm tra local (`node server.js`, test `GET /health`).
  2. `git add . && git commit -m "..." && git push origin main`.
  3. Render tự động build và cập nhật bản live sau ~1–2 phút.

## 2. Bản đồ File (File Map)
- `server.js` (319 dòng): Express static (`public/`), `GET /health` (`{"ok":true}`), Socket.IO (`cors: '*'`), lưu `rooms` (`Map<code, room>`) và `socketMeta` (`Map<socketId, {roomCode, playerId}>`). `broadcastRoom()` gửi `sanitizeStateForPlayer()` riêng cho từng người. Dọn phòng vắng mỗi 60s (5 phút nếu `LOBBY`, 30 phút nếu đang chơi).
- `game/rules.js` (478 dòng): Hằng số & hàm kiểm tra luật thuần túy (pure functions): `PLAYER_LIMITS` (2–8), `ROLES` (6 vai), `ROLE_MODES` (5 hoặc 6 vai), `FACTIONS`, `PHASES` (9 pha), `DEFAULT_TIMERS_MS`, `ACTIONS` (12 hành động), `buildDeck`/`shuffle`, `isAllAliveSameFaction`, `canTargetHostile`, `canBlockForeignAid`, `getValidBlockRoles`, `getValidTargetsForAction`, `validateAction`, `getAvailableActionsForPlayer`.
- `game/engine.js` (1286 dòng): State machine điều phối phòng & ván đấu (`createGameEngine(onStateChange, timersOverride)`). Quản lý timer, khóa chống race condition (`_stepSeq`/`bumpStep`), callback nối pha (`_continuation`), và lọc dữ liệu mật (`sanitizeStateForPlayer`, `sanitizePendingForPlayer`).
- `public/client.js` (948 dòng): IIFE vanilla JS, kết nối `io()`, tự reconnect bằng `localStorage['coup_session']`, ghi chú cá nhân client-only ở `localStorage['coup_notes_<CODE>']`, đồng bộ đếm ngược bằng `serverOffsetMs`, render 3 view (`home`/`lobby`/`game`), sticky `reaction-banner`, modal chọn mục tiêu/luật, drawer ghi chú.
- `public/index.html` (223 dòng) & `public/style.css` (921 dòng): Giao diện responsive mobile + desktop.

## 3. State & State Machine (`game/engine.js`)
- **Schema `room`:** `code`, `hostId`, `phase`, `config` (`roleMode: 5|6`, `copiesPerRole: 3|4`, `manualCopies`, `reformation`), `players`, `deck`, `treasury`, `currentTurnIndex`, `pending`, `winnerId`, `logs` (giữ tối đa 80, gửi client 30), `timerEndsAt`, `_timerHandle`, `_stepSeq`, `_continuation`.
- **Schema `player`:** `id`, `token`, `socketId`, `name` (max 20 ký tự), `coins`, `faction` (`LOYALIST` | `REFORMIST` | `null`), `cards` (`[{ role, revealed }]`), `alive`, `connected`.
- **9 `PHASES` & Timeout mặc định:**
  - `LOBBY`: Chờ đủ 2–8 người, chủ phòng chỉnh config, kick, bắt đầu.
  - `WAITING_ACTION` (30s): Hết giờ tự `COUP` mục tiêu hợp lệ đầu tiên nếu `>= 10` xu, ngược lại tự `INCOME`.
  - `REACTION_CHALLENGE` (7s): Thách thức hành động hoặc thách thức pha chặn; hết giờ hoặc tất cả `eligibleIds` bấm `pass` → `resolveUnchallenged()`.
  - `REACTION_BLOCK` (7s): Chặn `FOREIGN_AID` / `ASSASSINATE` / `STEAL`; hết giờ hoặc tất cả pass → `executeAction()`.
  - `RESOLVE_LOSE_CARD` (15s): Nạn nhân chọn lá úp để lật (tự lật ngay nếu chỉ còn 1 lá úp), xong gọi `_continuation()`.
  - `RESOLVE_EXCHANGE` (15s): Đại sứ (rút 2) / Thanh tra (rút 1) chọn giữ đúng `keepCount` lá từ `pool`; hết giờ giữ nguyên bài cũ.
  - `RESOLVE_EXAMINE_PICK` (15s): Mục tiêu của `EXAMINE` chọn 1 lá úp đưa ra (bỏ qua sang bước sau nếu chỉ còn 1 lá úp).
  - `RESOLVE_EXAMINE_DECIDE` (15s): Thanh tra xem bài và chọn `KEEP` | `FORCE_EXCHANGE` | `SWAP_HAND`; hết giờ mặc định `KEEP`.
  - `GAME_OVER`: Còn <= 1 người sống sót; chủ phòng có thể `game:restart` về `LOBBY`.
- **Phân loại 12 `ACTIONS`:**
  - Thực thi ngay (không challenge/block): `INCOME` (+1), `CONVERT_SELF` (-1 vào `treasury`), `CONVERT_OTHER` (-2 vào `treasury`, được phép chọn cả người cùng phe), `COUP` (-7, bắt buộc khi `>= 10` xu).
  - Chỉ Block: `FOREIGN_AID` (+2, mọi người sống khác phe có thể chặn bằng `DUKE`).
  - Challenge → Block: `ASSASSINATE` (-3, `CONTESSA` của target chặn; **hoàn 3 xu nếu bị challenge thua**, **mất luôn 3 xu nếu bị chặn**), `STEAL` (tối đa 2 xu từ target có `>= 1` xu, target chặn bằng `CAPTAIN`/`AMBASSADOR`/`INQUISITOR`). Nếu chính `target` thách thức `ASSASSINATE`/`STEAL` và thua, `target` bị loại khỏi `REACTION_BLOCK` (riêng `ASSASSINATE`, `target` thua thách thức Sát thủ thật hoặc bị bắt bài chặn láo `CONTESSA` khi còn 2 lá úp sẽ mất ngay cả 2 lá qua `resolveAssassinateDoubleLoss`).
  - Chỉ Challenge: `TAX` (+3, `DUKE`), `EXCHANGE_AMBASSADOR`, `EXCHANGE_INQUISITOR` (chỉ `roleMode === 6`), `EXAMINE` (`INQUISITOR`, chỉ `roleMode === 6`), `EMBEZZLE` (chỉ khi bật `reformation` & `treasury > 0`; `reverseChallenge: true` khai `NO_DUKE`: có Duke thì tự lật Duke & giữ nguyên Quỹ; không có Duke thì lật cả tay đổi bài mới + lấy hết Quỹ + kẻ thách thức mất 1 lá).
- **Invariants quan trọng:**
  - Mọi chuyển pha/xử lý bất đồng bộ đều gọi `bumpStep(room)` để tăng `_stepSeq` và hủy timer cũ, chống double-challenge/timer trễ.
  - Sau khi `promptLoseCard` xong, `handleLoseCard` kiểm tra `checkWinner` rồi mới chạy `_continuation()`.
  - `sanitizeStateForPlayer` & `sanitizePendingForPlayer` **ẩn toàn bộ thông tin mật**: `cards[].role` chưa lật của người khác (`null`), `exchange.pool` (chỉ chủ sở hữu thấy), `examine.examinedRole` (chỉ Thanh tra thấy ở pha `RESOLVE_EXAMINE_DECIDE`), `player.token`, và `room.deck`.

## 4. Hợp đồng Socket.IO (`server.js` ↔ `public/client.js`)
- **Client → Server** (đều trả ack `{ ok, error? }`):
  - Phòng/Lobby: `room:create`, `room:join`, `room:reconnect`, `room:leave`, `lobby:kick`, `lobby:updateConfig`, `game:start`, `game:restart`.
  - Trong ván: `game:action` (`{ actionId, targetId }`), `game:challenge`, `game:block` (`{ blockRole }`), `game:pass`, `game:loseCard` (`{ cardIndex }`), `game:exchange` (`{ keptIndices }`), `game:examinePick` (`{ cardIndex }`), `game:examineDecide` (`{ decision, actorCardIndex }`).
- **Server → Client:** `game:state` (state đã sanitize theo từng player), `room:kicked`.

## 5. Điểm dễ vấp khi sửa code (Gotchas)
- `ROLES`, `FACTIONS`, `PHASE_DURATIONS_MS` đang khai báo song song ở cả `game/rules.js` và `public/client.js` → thêm vai trò, phe hoặc đổi timer phải sửa cả 2 file.
- Giới hạn `2–8` người có trong `PLAYER_LIMITS` (`game/rules.js`), `MIN_PLAYERS`/`MAX_PLAYERS` (`public/client.js`) và phần hiển thị ở `public/index.html`.
- State nằm trên RAM nên server restart/redeploy (hoặc Render Free sleep sau 15 phút không có ai truy cập) sẽ xóa các phòng đang mở.

## 6. Nhật ký phiên 2026-12-10
- Thử tunnel tạm từ máy cá nhân: Cloudflare Quick Tunnel bị rate-limit HTTP 429; `localhost.run` free bị bóp băng thông 60s/phút và xoay domain sau ~3 phút (`502 Bad Gateway`); chuyển tạm sang Pinggy (giới hạn 60 phút/phiên).
- Chốt phương án ổn định lâu dài **GitHub + Render Free**: đã thêm `.gitignore`, `render.yaml`, `engines.node` vào `package.json`, khởi tạo Git và push lên `tranthanh070605/coup-online`. Render Blueprint đã deploy live thành công tại `https://coup-online-ey26.onrender.com` (đã xác nhận `/health` và Socket.IO hoạt động).
