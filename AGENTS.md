---
description: "Bản đồ kiến trúc, test/deploy, Socket.IO chung và mục lục 13 board game của coup-online."
---

# AGENTS.md — `coup-online`

## 1. Tổng quan, Test & Deploy
- **Stack:** Node.js (`>=18.0.0`), Express `^4.21.2`, Socket.IO `^4.8.1`, Vanilla HTML/CSS/JS; state trên RAM.
- **Repo / Live:** `https://github.com/tranthanh070605/coup-online` (`main`) · `https://coup-online-ey26.onrender.com` (`render.yaml`: `node`, `singapore`, `free`, `healthCheckPath: /health`, `autoDeploy: true`).
- **Quy trình:** Chạy test có timeout (vd `timeout 30s node --test` trên `test/*.test.js`), test local `node server.js` (`GET /health` → `{"ok":true}`), `git add . && git commit -m "..." && git push origin main` (Render auto-deploy ~1–2p).
- **Chống treo test (bắt buộc):** Khi chạy test kiểm tra mà phát hiện test bị treo hoặc chạy vô hạn thời gian (hết timeout, timer/socket chưa dọn, vòng lặp vô hạn), **tuyệt đối không chờ mãi bên trong** — dừng ngay tiến trình test và **thông báo ngay cho người dùng** (nêu rõ file/tên test) hoặc **xóa bỏ test bị treo đó** để không chặn quy trình.

## 2. Hạ tầng dùng chung & Thêm game mới
- `server.js`: Static (`public/`), `GET /health`, Socket.IO (`cors: '*'`), tự bind `engine.getRegisteredEvents()` + `game:event` (`{ event, payload }`, bỏ qua broadcast nếu kết quả có `skipBroadcast: true`).
- `game/baseGame.js`, `game/registry.js`, `game/roomManager.js`, `game/serverGuard.js`, `game/fxQueue.js`: `BaseGame`, `createGameRegistry`, phòng tối đa `ROOM_MAX_PLAYERS = 12`, ủy quyền qua `registry.get(room.gameType)`.
- `game/firstPlayerChallenge.js` + `public/games/firstPlayerUi.js`: Đấu trí chọn số `0–9` (8 câu, ưu tiên bấm nhanh) cho Coup (120s), Secret Hitler (15s), Love Letter, Mèo Nổ & King of Tokyo (90s).
- `public/games/roundTable.js`, `tableFx.js`, `tableBase.css`: Bàn tròn & `BaseTableFX`.
- `public/games/registry.js`, `videoGuide.js` (`VideoHuongDanChoi`: `codenames`, `love-letter`, `bang`, `king-of-tokyo`), `cardCatalog.js` (6 game), `public/client.js`, `public/index.html`, `public/style.css`.

**Thêm game mới** (không sửa `server.js`, `roomManager.js`, `client.js`):
1. **Backend:** Tạo `game/games/<game>.js` (`extends BaseGame`: `initRoom`, `updateConfig`, `startGame`, `handleEvent`, `restartToLobby`, `sanitizeLobbyConfig`, `sanitizeStateForPlayer`), đăng ký ở `game/registry.js`.
2. **Frontend:** Tạo `public/games/<game>.js` gọi `window.GameRegistry.register({ id, name, icon, minPlayers, maxPlayers, viewId, lobbyContainerId, renderLobby, getStartStatus, renderGame, updateTimers, getNoteRoles })` (`ctx.emitGameEvent(event, payload)`).
3. **HTML:** Thêm view/config container và `<script src="/games/<game>.js"></script>` vào `public/index.html`.

## 3. 16 Board Games (Đọc theo nhu cầu)
> Chỉ đọc `docs/games/<game>.md` tương ứng khi cần sửa, debug hoặc tra cứu logic/event/gotchas.

| Game | Sĩ số | Code (`game/` & `public/games/`) | Test | Tài liệu |
| :--- | :--- | :--- | :--- | :--- |
| Coup (`coup`) | 2–8 | `games/coup.js`, `{rules,engine}.js`, `coup*.{js,css}` | `engine.test.js` | [coup.md](docs/games/coup.md) |
| Ma Sói (`werewolf`) | 5–10 | `games/werewolf.js`, `werewolf/`, `werewolf*.{js,css}` | `werewolf.test.js` | [werewolf.md](docs/games/werewolf.md) |
| Secret Hitler (`secret-hitler`) | 5–10 | `games/secretHitler.js`, `secretHitler/`, `secretHitler*.{js,css}` | `secretHitler.test.js` | [secret-hitler.md](docs/games/secret-hitler.md) |
| Love Letter (`love-letter`) | 2–8 | `games/loveLetter.js`, `loveLetter/`, `loveLetter*.{js,css}` | `loveLetter.test.js` | [love-letter.md](docs/games/love-letter.md) |
| Mèo Nổ (`exploding-kittens`) | 2–10 | `games/explodingKittens.js`, `explodingKittens/`, `explodingKittens*.{js,css}` | `explodingKittens.test.js` | [exploding-kittens.md](docs/games/exploding-kittens.md) |
| Gián Điệp (`undercover`) | 3–10 | `games/undercover.js`, `undercover/`, `undercover*.{js,css}` | `undercover.test.js` | [undercover.md](docs/games/undercover.md) |
| Codenames (`codenames`) | 4–8 | `games/codenames.js`, `codenames/`, `codenames*.{js,css}` | `codenames.test.js` | [codenames.md](docs/games/codenames.md) |
| BANG! (`bang`) | 4–7 | `games/bang.js`, `bang/`, `bang*.{js,css}` | `bang.test.js` | [bang.md](docs/games/bang.md) |
| Chặn Đường (`blocade`) | 2–8 | `games/blocade.js`, `blocade/`, `blocade*.{js,css}` | `blocade.test.js` | [blocade.md](docs/games/blocade.md) |
| King of Tokyo (`king-of-tokyo`) | 4–8 | `games/kingOfTokyo.js`, `kingOfTokyo/`, `kingOfTokyo*.{js,css}` | `kingOfTokyo.test.js` | [king-of-tokyo.md](docs/games/king-of-tokyo.md) |
| Deception (`deception`) | 4–12 | `games/deception.js`, `deception/`, `deception*.{js,css}` | `deception.test.js` | [deception.md](docs/games/deception.md) |
| Pigeon Agents 3D (`pigeon-agents`) | 2–10 | `games/pigeonAgents.js`, `pigeonAgents/`, `pigeonAgents*.{js,css}` | `pigeonAgents.test.js` | [pigeon-agents.md](docs/games/pigeon-agents.md) |
| Đoán Con Vật (`animal-guess`) | 2–12 | `games/animalGuess.js`, `animalGuess/`, `animalGuess*.{js,css}` | `animalGuess.test.js` | [animal-guess.md](docs/games/animal-guess.md) |
| We Gotta Go 3D (`we-gotta-go`) | 1–8 | `games/weGottaGo.js`, `weGottaGo/`, `weGottaGo*.{js,css}` | `weGottaGo.test.js`, `weGottaGoMapGen.test.js` | [we-gotta-go.md](docs/games/we-gotta-go.md) |
| Sói Vẽ Bậy (`scribble-wolf`) | 1–10 | `games/scribbleWolf.js`, `scribbleWolf/`, `scribbleWolf*.{js,css}` | `scribbleWolf.test.js`, `scribbleWolfShared.test.js` | [scribble-wolf.md](docs/games/scribble-wolf.md) |
| Figure Me Out 3D (`figure-me-out`) | 1–12 | `games/figureMeOut.js`, `figureMeOut/`, `figureMeOut*.{js,css}` | `figureMeOut.test.js` | [figure-me-out.md](docs/games/figure-me-out.md) |

## 4. Socket.IO chung (`server.js` ↔ `public/client.js`)
- **Client → Server** (ack `{ ok, error? }`): `room:create`, `room:join`, `room:reconnect`, `room:leave`, `lobby:kick`, `lobby:selectGame` (`{ gameType }`), `lobby:updateConfig`, `game:start`, `game:restart`, `game:event` (`{ event, payload }`).
- **Server → Client:** `game:state` (đã sanitize theo player & `gameType`), `room:kicked`. Event riêng từng game xem `docs/games/<game>.md`.

## 5. Gotchas chung & Giữ file gọn
- Hằng số vai trò/lá bài/timer khai báo song song ở backend (`game/*/rules.js`, `game/rules.js`) và frontend (`public/games/*.js`) → sửa phải đồng bộ cả 2 phía.
- **Hợp đồng Plugin bắt buộc** (luôn đối chiếu `public/client.js` & `public/games/tableFx.js`, không tự đoán tên hàm/payload):
  - `getStartStatus(state, isHost)` phải trả về `{ canStart, label }` (không dùng `{ disabled }`) và kiểm tra `isHost`.
  - `sanitizeStateForPlayer` phải expose `timerEndsAt` (và `serverNow`) ở top-level state thì vòng lặp `updateTimers` chung mới chạy.
  - `lobby:updateConfig` truyền object cấu hình phẳng (`{ key: val }`), **không** bọc thêm `{ patch: { ... } }`.
  - `BaseTableFX` chỉ có `enqueue(state.fxEvents, { replayAll })` (gọi trong `renderGame`), `setEnabled(loadPreference())`, `isEnabled()`, `reset()` — **không tồn tại** `fx.sync()` hay `fx.bindToggleButton()`.
- **Asset SVG/XML & Review luật:** Script sinh SVG phải escape XML entities (`&` → `&amp;`, `<`, `>`, `"`, `'`) và có test kiểm tra parse SVG hợp lệ. Khi thêm game/vai mới, bắt buộc viết test phủ cả **hợp đồng plugin frontend** (`init`, `getStartStatus`, `lobby:updateConfig`, `renderGame`, `updateTimers`) lẫn **edge-case luật** (thứ tự challenge/block, tương tác nhiều vai cùng pha, `firstPlayerChallenge`).
- **Chuẩn giao diện Game 3D (Mobile + PC, giống `pigeon-agents` & `we-gotta-go`):** Mọi game 3D **bắt buộc** hiển thị sẵn bộ điều khiển MOBA trên **cả điện thoại lẫn PC** (không ẩn joystick/nút cảm ứng bằng `@media (pointer: coarse)`): **Joystick ảo + nút Nhảy/Cúi/Chạy** góc dưới-trái, **cụm nút kỹ năng hình quạt** (và bàn phím cảm ứng nếu có) góc dưới-phải, **Minimap** góc trên-trái, **vùng kéo xoay góc nhìn (`aim-zone`)** phủ toàn màn hình hoạt động cho cả chạm cảm ứng lẫn kéo chuột (nút `🎯` / nhấp đúp mới bật Pointer Lock PC), nút `⛶` toàn màn hình, nhắc xoay ngang cho mobile dọc, và media query thu gọn tại `@media (max-width: 900px), (max-height: 500px)`.
- Phòng tối đa `ROOM_MAX_PLAYERS = 12`; state trên RAM nên restart/redeploy hoặc Render Free sleep sau 15p sẽ xóa phòng ([docs/ops.md](docs/ops.md)).
- Thêm/sửa chi tiết game ghi vào `docs/games/<game>.md`, giữ `AGENTS.md` gọn (~6–7 KB, tránh chạm trần 24 KB).
