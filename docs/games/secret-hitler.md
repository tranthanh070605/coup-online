# Secret Hitler (`secret-hitler`) — Tài liệu tham chiếu

## 1. Tổng quan & Files
- **Class:** `SecretHitlerGame extends BaseGame`
- **Sĩ số:** `5–10` người (`SH_LIMITS`)
- **Files chính:**
  - Backend: `game/games/secretHitler.js`, `game/secretHitler/rules.js`, `game/secretHitler/engine.js`
  - Frontend: `public/games/secretHitler.js`, `public/games/secretHitlerFx.js`, `public/games/secretHitler.css`
  - Test: `test/secretHitler.test.js`

## 2. Cơ chế & Giao diện
- **Bộ bài & Bảng:** 17 lá Chính sách (6 Tự do, 11 Phát xít), 3 bảng Phát xít chuẩn (`5–6` / `7–8` / `9–10`, xem trước đủ 3 bảng ở Lobby).
- **Đầu ván:** nhận diện đầu ván (`5–6p` Hitler biết Phát xít, `7–10p` chỉ Phát xít biết Hitler) rồi đấu trí 15s chọn số `0–9` tìm Tổng thống đầu tiên (`firstPlayerChallenge`).
- **Bầu cử & Lập pháp:** bầu cử hẹn giờ cấu hình (`30/45/60/90s`), Theo dõi bầu cử 3 lần → Hỗn loạn, `3→2→1` Lập pháp + Phủ quyết sau 5 Chính sách Phát xít.
- **4 quyền Tổng thống:** Xem trước 3 lá, Điều tra Thẻ Phe, Bầu cử đặc biệt, Hành hình.
- **Chat & Reaction:** 2 kênh chat (`table` khóa Tổng thống/Thủ tướng khi Lập pháp, `dead` cho người bị hành hình), reaction ghế `👍 Tin tưởng` / `🤨 Nghi ngờ` (`sh:react`) + bong bóng chat trên đầu ghế.
- **Giao diện:** Layout B — 2 bảng Chính sách ở trên + bàn tròn Nghị trường cổ điển ở dưới (`secretHitlerFx.js` + `secretHitler.css`, kế thừa `BaseTableFX`).

## 3. Hợp đồng Socket.IO (Secret Hitler trong ván)
- `sh:skipReveal`
- `sh:firstPresidentPick` (`{ number }`)
- `sh:skipFirstPresidentResult`
- `sh:nominate` (`{ targetId }`)
- `sh:vote` (`{ choice: 'JA'|'NEIN' }`)
- `sh:skipVoteResult`
- `sh:presidentDiscard` (`{ cardIndex }`)
- `sh:chancellorEnact` (`{ cardIndex }`)
- `sh:chancellorVeto`
- `sh:presidentVetoDecision` (`{ approve }`)
- `sh:execAction` (`{ targetId }`)
- `sh:execDone`
- `sh:chat` (`{ channel: 'table'|'dead', text }`)
- `sh:react` (`{ targetId, reaction: 'TRUST'|'SUSPECT' }`)

## 4. Gotchas
- `SH_ROLES`, `SH_PHASE_DURATIONS_MS` được khai báo song song ở backend (`game/secretHitler/rules.js`) và frontend (`public/games/secretHitler.js`) → sửa vai trò/timer phải cập nhật cả 2 phía.
