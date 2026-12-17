# BANG! (`bang`) — Tài liệu tham chiếu

## 1. Tổng quan & Files
- **Class:** `BangGame extends BaseGame`
- **Sĩ số:** `4–7` người (`BANG_LIMITS`)
- **Files chính:**
  - Backend: `game/games/bang.js`, `game/bang/rules.js`, `game/bang/engine.js`
  - Frontend: `public/games/bang.js`, `public/games/bangFx.js`, `public/games/bang.css`
  - Assets & Scripts & Guide/Catalog: `public/assets/bang/` (bộ **43 ảnh vector SVG** sinh bởi `scripts/generate-bang-svgs.js`), `public/games/cardCatalog.js`, `public/games/videoGuide.js` (`class VideoHuongDanChoi`)
  - Test: `test/bang.test.js` (+ `test/cardCatalog.test.js`, `test/videoGuide.test.js`)

## 2. Cơ chế & Giao diện
- **Vai trò & Bộ bài:** 4 vai trò chuẩn (Cảnh sát trưởng +1 máu, Cảnh sát phó, Tội phạm, Kẻ phản bội), bộ bài 80 lá chuẩn kèm chất/số phán xét, 16 nhân vật kinh điển (chọn 1/2 đầu ván, bật/tắt ở Lobby).
- **2 chế độ luật:** `classic` (Chuẩn) & `house` (Luật Nhà: rút 3/lượt, 2 BANG!/lượt, Bia ở 2 người, thưởng hạ Tội phạm +1 Máu, đổi bài 2→1).
- **Lá bài đặc biệt:** Thùng Rượu / Nhà Tù / Thuốc Nổ, Gatling / Indians! / Duel / General Store.
- **Tương tác & Giao diện:** Chat Saloon & reaction ghế (`TRUST`/`SUSPECT`/`SHOOT`, `bang:seatReact`); bàn tròn Saloon Miền Tây (`bangFx.js` + `bang.css`, kế thừa `BaseTableFX`).

## 3. Hợp đồng Socket.IO (BANG! trong ván)
- `bang:pickCharacter` (`{ characterId }`)
- `bang:drawChoice` (`{ source?, targetId?, returnCardUid? }`)
- `bang:playCard` (`{ cardUid, targetId?, targetZone?, targetEquipUid? }`)
- `bang:react` (`{ action, cardUid?, index? }`)
- `bang:discard` (`{ cardUids }`)
- `bang:endTurn`
- `bang:sidHeal` (`{ cardUids }`)
- `bang:houseExchange` (`{ cardUids }`)
- `bang:chat` (`{ text }`)
- `bang:seatReact` (`{ targetId, reaction: 'TRUST'|'SUSPECT'|'SHOOT' }`)

## 4. Gotchas
- `BANG_CARDS`, `BANG_CHARACTERS`, `BANG_ROLES`, `BANG_PHASE_DURATIONS_MS` được khai báo song song ở backend (`game/bang/rules.js`) và frontend (`public/games/bang.js`) → sửa vai trò/lá bài/timer phải cập nhật cả 2 phía.
