# Love Letter Premium (`love-letter`) — Tài liệu tham chiếu

## 1. Tổng quan & Files
- **Class:** `LoveLetterGame extends BaseGame`
- **Sĩ số:** `2–8` người (`LL_LIMITS`)
- **Files chính:**
  - Backend: `game/games/loveLetter.js`, `game/loveLetter/rules.js`, `game/loveLetter/engine.js`
  - Frontend: `public/games/loveLetter.js`, `public/games/loveLetterFx.js`, `public/games/loveLetter.css`
  - Assets & Catalog/Guide: `public/assets/love-letter/` (18 ảnh chân dung/mặt lưng AI), `public/games/cardCatalog.js`, `public/games/videoGuide.js` (`class VideoHuongDanChoi`)
  - Test: `test/loveLetter.test.js` (+ `test/cardCatalog.test.js`, `test/videoGuide.test.js`)

## 2. Cơ chế & Giao diện
- **Bộ bài:** Đủ 17 nhân vật (`16` lá cơ bản cho `2–4p` mặc định; `32` lá cho `5–8p` tự động hoặc tùy chọn Lobby cho `2–4p`).
- **Thứ tự đi đầu:** Đấu trí 90s chọn số `0–9` tìm người đi đầu vòng 1 (`firstPlayerChallenge`); vòng 2+ người thắng vòng trước đi đầu.
- **Pha xử lý & Nội tại:** Các pha xử lý riêng tư (`PRIEST_PEEK`, `BARONESS_PEEK`, `CARDINAL_PEEK_PICK`/`SHOW`, `BISHOP_DECIDE`), nội tại `ASSASSIN` / `CONSTABLE` / `COUNT` / `JESTER` / `SYCOPHANT` & Công Chúa (`8`) thắng Giám Mục (`9`).
- **Tương tác:** Chat bàn (tạm khóa khi bị loại giữa vòng), reaction ghế (`TRUST`/`SUSPECT`, `ll:react`), và bảng đếm bộ bài còn lại.
- **Giao diện:** Bàn tròn Cung Điện Thư Tình + khung bài 3:4 (`loveLetterFx.js` + `loveLetter.css`, kế thừa `BaseTableFX`).

## 3. Hợp đồng Socket.IO (Love Letter trong ván)
- `ll:firstPlayerPick` (`{ number }`)
- `ll:skipFirstPlayerResult`
- `ll:playCard` (`{ cardIndex, targetIds?, guessValue? }`)
- `ll:resolveAction` (`{ action: 'ACK'|'PEEK_PICK'|'BISHOP_KEEP'|'BISHOP_REDRAW', targetId? }`)
- `ll:nextRound`
- `ll:chat` (`{ text }`)
- `ll:react` (`{ targetId, reaction: 'TRUST'|'SUSPECT' }`)

## 4. Gotchas
- `LL_CARDS`, `LL_PHASE_DURATIONS_MS` được khai báo song song ở backend (`game/loveLetter/rules.js`) và frontend (`public/games/loveLetter.js`) → sửa vai trò/timer phải cập nhật cả 2 phía.
