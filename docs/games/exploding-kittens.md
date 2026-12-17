# Mèo Nổ (`exploding-kittens`) — Tài liệu tham chiếu

## 1. Tổng quan & Files
- **Class:** `ExplodingKittensGame extends BaseGame`
- **Sĩ số:** `2–10` người (`EK_LIMITS`)
- **Files chính:**
  - Backend: `game/games/explodingKittens.js`, `game/explodingKittens/rules.js`, `game/explodingKittens/engine.js`
  - Frontend: `public/games/explodingKittens.js`, `public/games/explodingKittensFx.js`, `public/games/explodingKittens.css`
  - Assets & Catalog: `public/assets/exploding-kittens/` (**55 hình lá bài**: 14 ảnh AI `.jpg` + 41 comic SVG `.svg` 3:4), `public/games/cardCatalog.js`
  - Test: `test/explodingKittens.test.js` (+ `test/cardCatalog.test.js`)

## 2. Cơ chế & Giao diện
- **Bộ bài & Mở rộng:** Bộ Gốc + đủ **7 bản mở rộng** (`imploding`, `streaking`, `barking`, `zombie`, `good_vs_evil`, `timebomb`, `attack_defend`, tổng 54 loại lá).
- **Cân bằng theo sĩ số:** Đề xuất tự động số bản mở rộng theo sĩ số phòng (`2–3p` 1 bản, `4–5p` 2 bản, `6–7p` 4 bản, `8–9p` 6 bản, `10p` đủ 7 bản) + kiểm tra sức khỏe bộ bài.
- **Đầu ván & Lối chơi:** Đấu trí 90s đầu ván (`firstPlayerChallenge`), chuỗi `NOPE` + `ANTI_SHUFFLE`, combo 2/3/5 lá, Tháp Quyền Lực, Xác Sống hồi sinh, Thảm Thiện–Ác & Armageddon, Bom Hẹn Giờ đếm ngược.
- **Tương tác & Giao diện:** Chat & reaction ghế (`TRUST`/`SUSPECT`/`PANIC`, `ek:react`); bàn tròn Học Viện Mèo Nổ + thẻ bài 3:4 (`explodingKittensFx.js` + `explodingKittens.css`, kế thừa `BaseTableFX`).

## 3. Hợp đồng Socket.IO (Mèo Nổ trong ván)
- `ek:firstPlayerPick` (`{ number }`)
- `ek:firstPlayerSkipResult`
- `ek:playCard` (`{ cardIndices, useStash?, targetId?, guessCardId? }`)
- `ek:drawCard`
- `ek:playNope` (`{ cardId? }`)
- `ek:passNope`
- `ek:playNow` (`{ cardId }`)
- `ek:defuse` (`{ defuseCardId?, position?, reviveTargetId? }`)
- `ek:implodingInsert` (`{ position }`)
- `ek:resolveAction`
- `ek:chat` (`{ text }`)
- `ek:react` (`{ targetId, reaction: 'TRUST'|'SUSPECT'|'PANIC' }`)

## 4. Gotchas
- `EK_CARDS`, `EK_PHASE_DURATIONS_MS` được khai báo song song ở backend (`game/explodingKittens/rules.js`) và frontend (`public/games/explodingKittens.js`) → sửa vai trò/timer phải cập nhật cả 2 phía.
