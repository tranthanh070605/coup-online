# Ma Sói (`werewolf`) — Tài liệu tham chiếu

## 1. Tổng quan & Files
- **Class:** `WerewolfGame extends BaseGame`
- **Sĩ số:** `5–10` người (`WW_LIMITS`)
- **Files chính:**
  - Backend: `game/games/werewolf.js`, `game/werewolf/rules.js`, `game/werewolf/engine.js`
  - Frontend: `public/games/werewolf.js`, `public/games/werewolfFx.js`, `public/games/werewolf.css`, `public/games/werewolfVoice.js`
  - Test: `test/werewolf.test.js`

## 2. Cơ chế & Giao diện
- **2 chế độ chơi (`playMode`):** `'online'` & `'in_person'` — Trực tiếp Quản trò giọng nói tiếng Việt qua `public/games/werewolfVoice.js`, đệm `WW_NIGHT_SLEEP_INTRO` / `WW_NIGHT_SLEEP_GAP`, màn hình tối chống lộ ban đêm, nút Chủ phòng `ww:hostStartVote`.
- **Ban đêm:** gọi đêm tuần tự, ngụy trang thời gian khi Ẩn vai, hòa phiếu Sói +30s → không cắn, Phù thủy 2 bình/đêm, hỗ trợ các vai Sói Nguyền, Sói Tiên Tri, Sói Ẩn Mình, Phù thủy câm, Thợ săn, Thằng Ngố.
- **Ban ngày:** thảo luận 5p + nút dừng >50%, bỏ phiếu ban ngày 2 bước (chọn + nút `Đồng ý bỏ phiếu` chốt khi >50% hoặc đủ người).
- **Tương tác & Hiệu ứng:** 3 kênh chat phân quyền (`village` / `wolves` / `dead`) nổi bong bóng trên đầu ghế người nói, reaction ghế ban ngày (`👍 Tin Dân` / `🐺 Nghi Sói` / `🎯 Kêu gọi treo`, `ww:react`), và hiệu ứng đêm/ngày phân quyền theo `_audience` (`ALL` / `WOLVES` / `PLAYER`).
- **Giao diện:** Bàn tròn Rừng Đêm & Bình Minh Lửa Trại (`werewolfFx.js` + `werewolf.css`, kế thừa `BaseTableFX` từ `roundTable.js` / `tableFx.js`).

## 3. Hợp đồng Socket.IO (Ma Sói trong ván)
- `ww:skipReveal`
- `ww:wolfVote` (`{ targetId, lock }`)
- `ww:nightAction` (`{ targetId?, skip?, done?, decision?, save?, poisonTargetId? }`)
- `ww:toggleStopDiscussion`
- `ww:hostStartVote`
- `ww:dayVote` (`{ targetId, lock }`)
- `ww:hunterShoot` (`{ targetId }`)
- `ww:chat` (`{ channel, text }`)
- `ww:react` (`{ targetId, reaction: 'TRUST'|'SUSPECT'|'LYNCH' }`)

## 4. Gotchas
- `WW_ROLES`, `WW_ROLE_LIST`, `WW_PHASE_DURATIONS_MS` được khai báo song song ở backend (`game/werewolf/rules.js`) và frontend (`public/games/werewolf.js`) → sửa vai trò/timer phải cập nhật cả 2 phía.
