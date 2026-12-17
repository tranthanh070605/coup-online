# Coup (`coup`) — Tài liệu tham chiếu

## 1. Tổng quan & Files
- **Class:** `CoupGame extends BaseGame`
- **Sĩ số:** `2–8` người (`PLAYER_LIMITS`)
- **Mở ván:** Đấu trí `120s` (cấu hình chung module `firstPlayerChallenge`, mặc định Coup 120s) chọn số `0–9` quyết định người đi đầu tiên.
- **Files chính:**
  - Backend: `game/games/coup.js`, `game/rules.js`, `game/engine.js`
  - Frontend: `public/games/coup.js`, `public/games/coupFx.js`, `public/games/coup.css`
  - Assets: `public/assets/coup/` (7 ảnh lá bài Neo-Renaissance: 6 nhân vật + mặt lưng)
  - Test: `test/engine.test.js`

## 2. State & State Machine (`game/engine.js`)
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

## 3. Hợp đồng Socket.IO (Coup trong ván)
- `game:firstPlayerPick` (`{ number }`)
- `game:firstPlayerSkipResult`
- `game:action` (`{ actionId, targetId }`)
- `game:challenge`
- `game:block` (`{ blockRole }`)
- `game:pass`
- `game:loseCard` (`{ cardIndex }`)
- `game:exchange` (`{ keptIndices }`)
- `game:examinePick` (`{ cardIndex }`)
- `game:examineDecide` (`{ decision, actorCardIndex }`)

## 4. Gotchas
- `ROLES`, `FACTIONS`, `PHASE_DURATIONS_MS` được khai báo song song ở backend (`game/rules.js`) và frontend (`public/games/coup.js`) → sửa vai trò/timer phải cập nhật cả 2 phía.
