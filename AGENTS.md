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

## 2. Bản đồ File & Kiến trúc Plugin (File Map)
- `server.js`: Express static (`public/`), `GET /health` (`{"ok":true}`), Socket.IO (`cors: '*'`), tự động bind mọi event của các game trong `engine.getRegisteredEvents()` + kênh tổng quát `game:event` (`{ event, payload }`).
- `game/baseGame.js` & `game/registry.js`: Hợp đồng `class BaseGame` và `createGameRegistry` quản lý danh sách plugin game.
- `game/roomManager.js`: Quản lý phòng chung (tối đa `ROOM_MAX_PLAYERS`), không hardcode logic game; mọi thao tác config/start/restart/event/sanitize đều ủy quyền qua `registry.get(room.gameType)`.
- `game/games/coup.js` + `game/rules.js` + `game/engine.js`: Plugin **Coup** (`CoupGame extends BaseGame`, 2–8 người), mở ván bằng đấu trí 15s chọn số `0–9` quyết định người đi đầu tiên, kèm bộ 7 ảnh lá bài Neo-Renaissance (6 nhân vật + mặt lưng) trong `public/assets/coup/`.
- `game/games/werewolf.js` + `game/werewolf/rules.js` + `game/werewolf/engine.js`: Plugin **Ma Sói** (`WerewolfGame extends BaseGame`, 5–10 người): gọi đêm tuần tự, ngụy trang thời gian khi Ẩn vai, hòa phiếu Sói +30s → không cắn, Phù thủy 2 bình/đêm, Sói Nguyền, Sói Tiên Tri, Sói Ẩn Mình, Phù thủy câm, Thợ săn, Thằng Ngố, thảo luận 5p + nút dừng >50%, bỏ phiếu ban ngày 2 bước (chọn + nút `Đồng ý bỏ phiếu` chốt khi >50% hoặc đủ người), 3 kênh chat phân quyền (`village` / `wolves` / `dead`) nổi bong bóng trên đầu ghế người nói, reaction ghế ban ngày (`👍 Tin Dân` / `🐺 Nghi Sói` / `🎯 Kêu gọi treo`, `ww:react`), và hiệu ứng đêm/ngày phân quyền theo `_audience` (`ALL` / `WOLVES` / `PLAYER`).
- `game/games/secretHitler.js` + `game/secretHitler/rules.js` + `game/secretHitler/engine.js`: Plugin **Secret Hitler** (`SecretHitlerGame extends BaseGame`, 5–10 người): 17 lá Chính sách (6 Tự do, 11 Phát xít), 3 bảng Phát xít chuẩn (5–6 / 7–8 / 9–10, xem trước đủ 3 bảng ở Lobby), nhận diện đầu ván (5–6p Hitler biết Phát xít, 7–10p chỉ Phát xít biết Hitler) rồi đấu trí 15s chọn số `0–9` tìm Tổng thống đầu tiên, bầu cử hẹn giờ cấu hình (30/45/60/90s), Theo dõi bầu cử 3 lần → Hỗn loạn, 3→2→1 Lập pháp + Phủ quyết sau 5 CS Phát xít, 4 quyền Tổng thống (Xem trước 3 lá, Điều tra Thẻ Phe, Bầu cử đặc biệt, Hành hình), 2 kênh chat (`table` khóa Tổng thống/Thủ tướng khi Lập pháp, `dead` cho người bị hành hình), và reaction ghế `👍 Tin tưởng` / `🤨 Nghi ngờ` (`sh:react`) + bong bóng chat trên đầu ghế.
- `game/games/loveLetter.js` + `game/loveLetter/rules.js` + `game/loveLetter/engine.js`: Plugin **Love Letter Premium** (`LoveLetterGame extends BaseGame`, 2–8 người): đủ 17 nhân vật (16 lá cơ bản cho 2–4p mặc định; 32 lá cho 5–8p tự động hoặc tùy chọn Lobby cho 2–4p), đấu trí 90s chọn số `0–9` tìm người đi đầu vòng 1 (vòng 2+ người thắng vòng trước đi đầu), 18 ảnh chân dung/mặt lưng AI trong `public/assets/love-letter/`, các pha xử lý riêng tư (`PRIEST_PEEK`, `BARONESS_PEEK`, `CARDINAL_PEEK_PICK`/`SHOW`, `BISHOP_DECIDE`), nội tại `ASSASSIN`/`CONSTABLE`/`COUNT`/`JESTER`/`SYCOPHANT` & Công Chúa (`8`) thắng Giám Mục (`9`), chat bàn (tạm khóa khi bị loại giữa vòng), reaction ghế (`TRUST`/`SUSPECT`, `ll:react`), và bảng đếm bộ bài còn lại.
- `game/fxQueue.js` + `public/games/roundTable.js` + `public/games/tableFx.js` + `public/games/tableBase.css`: Hạ tầng bàn tròn & hiệu ứng kế thừa (`BaseTableFX`) dùng chung cho **Coup** (`coupFx.js`), **Ma Sói** (`werewolfFx.js` + `werewolf.css` Rừng Đêm & Bình Minh Lửa Trại), **Secret Hitler** (`secretHitlerFx.js` + `secretHitler.css` Layout B Nghị trường cổ điển), **Love Letter** (`loveLetterFx.js` + `loveLetter.css` Cung Điện Thư Tình) và các board game sau này.
- `game/firstPlayerChallenge.js` + `public/games/firstPlayerUi.js`: Module mini-game đấu trí 15s (90s ở Love Letter, 120s ở Coup) chọn số `0–9` (8 câu hỏi, ưu tiên bấm nhanh khi hòa, kết thúc sớm khi đủ người chọn, hiện kết quả ~4.5s) dùng chung cho Coup, Secret Hitler & Love Letter.
- `public/games/registry.js`, `public/games/coup.js`, `public/games/werewolf.js`, `public/games/secretHitler.js`, `public/games/loveLetter.js`, `public/client.js`: Frontend theo mô hình plugin (`window.GameRegistry`). `client.js` chỉ lo Home / Lobby shell / Notes / Rules modal; giao diện từng game nằm gọn trong `public/games/<game>.js`.
- `public/index.html` & `public/style.css`: Giao diện responsive mobile + desktop (Secret Hitler dùng Layout B: 2 bảng Chính sách ở trên + bàn tròn Nghị trường cổ điển ở dưới; Ma Sói dùng bàn tròn Rừng Đêm & Bình Minh Lửa Trại; Love Letter dùng bàn tròn Cung Điện Thư Tình + khung bài 3:4).
- `test/engine.test.js`, `test/werewolf.test.js`, `test/secretHitler.test.js`, `test/firstPlayerChallenge.test.js` & `test/loveLetter.test.js`: Bộ test unit `node:test` cho Coup (10 tests), Ma Sói + RoomManager + Plugin Extensibility (19 tests), Secret Hitler (12 tests), mini-game chọn người đi đầu (8 tests), và Love Letter Premium (21 tests).

### Cách thêm 1 board game mới (không cần sửa `server.js`, `roomManager.js`, `client.js`)
1. **Backend:** Tạo `game/games/<ten-game>.js` kế thừa `BaseGame` (`initRoom`, `updateConfig`, `startGame`, `handleEvent`, `restartToLobby`, `sanitizeLobbyConfig`, `sanitizeStateForPlayer`), rồi đăng ký trong `game/registry.js`.
2. **Frontend:** Tạo `public/games/<ten-game>.js` gọi `window.GameRegistry.register({ id, name, icon, minPlayers, maxPlayers, viewId, lobbyContainerId, renderLobby, getStartStatus, renderGame, updateTimers, getNoteRoles })` (dùng `ctx.emitGameEvent(event, payload)` để gửi qua kênh `game:event` có sẵn).
3. **HTML:** Thêm view/config container và `<script src="/games/<ten-game>.js"></script>` vào `public/index.html`.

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

## 4. Hợp đồng Socket.IO (`server.js` ↔ `public/client.js` & `public/games/*`)
- **Client → Server** (đều trả ack `{ ok, error? }`):
  - Phòng/Lobby: `room:create`, `room:join`, `room:reconnect`, `room:leave`, `lobby:kick`, `lobby:selectGame` (`{ gameType }`), `lobby:updateConfig`, `game:start`, `game:restart`, `game:event` (`{ event, payload }`).
  - Coup trong ván: `game:firstPlayerPick` (`{ number }`), `game:firstPlayerSkipResult`, `game:action` (`{ actionId, targetId }`), `game:challenge`, `game:block` (`{ blockRole }`), `game:pass`, `game:loseCard` (`{ cardIndex }`), `game:exchange` (`{ keptIndices }`), `game:examinePick` (`{ cardIndex }`), `game:examineDecide` (`{ decision, actorCardIndex }`).
  - Ma Sói trong ván: `ww:skipReveal`, `ww:wolfVote` (`{ targetId, lock }`), `ww:nightAction` (`{ targetId?, skip?, done?, decision?, save?, poisonTargetId? }`), `ww:toggleStopDiscussion`, `ww:dayVote` (`{ targetId, lock }`), `ww:hunterShoot` (`{ targetId }`), `ww:chat` (`{ channel, text }`), `ww:react` (`{ targetId, reaction: 'TRUST'|'SUSPECT'|'LYNCH' }`).
  - Secret Hitler trong ván: `sh:skipReveal`, `sh:firstPresidentPick` (`{ number }`), `sh:skipFirstPresidentResult`, `sh:nominate` (`{ targetId }`), `sh:vote` (`{ choice: 'JA'|'NEIN' }`), `sh:skipVoteResult`, `sh:presidentDiscard` (`{ cardIndex }`), `sh:chancellorEnact` (`{ cardIndex }`), `sh:chancellorVeto`, `sh:presidentVetoDecision` (`{ approve }`), `sh:execAction` (`{ targetId }`), `sh:execDone`, `sh:chat` (`{ channel: 'table'|'dead', text }`), `sh:react` (`{ targetId, reaction: 'TRUST'|'SUSPECT' }`).
  - Love Letter trong ván: `ll:firstPlayerPick` (`{ number }`), `ll:skipFirstPlayerResult`, `ll:playCard` (`{ cardIndex, targetIds?, guessValue? }`), `ll:resolveAction` (`{ action: 'ACK'|'PEEK_PICK'|'BISHOP_KEEP'|'BISHOP_REDRAW', targetId? }`), `ll:nextRound`, `ll:chat` (`{ text }`), `ll:react` (`{ targetId, reaction: 'TRUST'|'SUSPECT' }`).
- **Server → Client:** `game:state` (state đã sanitize theo từng player và `gameType`), `room:kicked`.

## 5. Điểm dễ vấp khi sửa code (Gotchas)
- `ROLES`, `FACTIONS`, `PHASE_DURATIONS_MS` (Coup), `WW_ROLES`, `WW_ROLE_LIST`, `WW_PHASE_DURATIONS_MS` (Ma Sói), `SH_ROLES`, `SH_PHASE_DURATIONS_MS` (Secret Hitler), và `LL_CARDS`, `LL_PHASE_DURATIONS_MS` (Love Letter) đang khai báo song song ở backend (`game/rules.js`, `game/werewolf/rules.js`, `game/secretHitler/rules.js`, `game/loveLetter/rules.js`) và frontend (`public/games/coup.js`, `public/games/werewolf.js`, `public/games/secretHitler.js`, `public/games/loveLetter.js`) → sửa vai trò/timer phải cập nhật cả 2 phía.
- Giới hạn `2–8` người cho Coup (`PLAYER_LIMITS`) và Love Letter (`LL_LIMITS`), `5–10` người cho Ma Sói (`WW_LIMITS`) và Secret Hitler (`SH_LIMITS`), và tối đa `10` người cho phòng chung (`ROOM_MAX_PLAYERS`).
- State nằm trên RAM nên server restart/redeploy (hoặc Render Free sleep sau 15 phút không có ai truy cập) sẽ xóa các phòng đang mở.

## 6. Nhật ký phiên 2026-12-10
- Thử tunnel tạm từ máy cá nhân: Cloudflare Quick Tunnel bị rate-limit HTTP 429; `localhost.run` free bị bóp băng thông 60s/phút và xoay domain sau ~3 phút (`502 Bad Gateway`); chuyển tạm sang Pinggy (giới hạn 60 phút/phiên).
- Chốt phương án ổn định lâu dài **GitHub + Render Free**: đã thêm `.gitignore`, `render.yaml`, `engines.node` vào `package.json`, khởi tạo Git và push lên `tranthanh070605/coup-online`. Render Blueprint đã deploy live thành công tại `https://coup-online-ey26.onrender.com` (đã xác nhận `/health` và Socket.IO hoạt động).
