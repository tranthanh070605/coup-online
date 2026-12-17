# Ai Là Gián Điệp (`undercover`) — Tài liệu tham chiếu

## 1. Tổng quan & Files
- **Class:** `UndercoverGame extends BaseGame`
- **Sĩ số:** `3–10` người (`UC_LIMITS`)
- **Files chính:**
  - Backend: `game/games/undercover.js`, `game/undercover/words.js`, `game/undercover/rules.js`, `game/undercover/engine.js`
  - Frontend: `public/games/undercover.js`, `public/games/undercoverFx.js`, `public/games/undercover.css`
  - Test: `test/undercover.test.js`

## 2. Cơ chế & Giao diện
- **Kho từ khóa:** **560 cặp từ khóa tiếng Việt** kèm trường từ vựng gợi ý chia 12 chủ đề + chế độ Tổng hợp (`all`) không lặp lại trong cùng phòng (`game/undercover/words.js`).
- **2 chế độ ghi gợi ý:** `sequential` (random hoàn toàn cả Thám tử đi đầu) & `simultaneous` (gửi ẩn mở cùng lúc), mặc định 45s có thể chỉnh `30/45/60s`.
- **Thám tử (2 chế độ):** `hint` (nhận Trường từ vựng gợi ý — mặc định) & `blank` (nhận Từ khóa trắng cổ điển); luôn biết mình là Thám tử và đoán lật kèo khi bị loại hoặc Top 2 với Gián điệp; tự khớp không dấu hoặc Dân thường xác nhận đúng nghĩa.
- **Hòa phiếu PK:** Cho 2+ người hòa ghi thêm từ khóa và vote loại trực tiếp tới khi loại 1 người.
- **Tương tác & Giao diện:** Chat bàn/khán giả chống lộ từ khóa & reaction ghế (`TRUST`/`SUSPECT`/`BLANK`, `uc:react`); sân khấu 2 cột ghế & bong bóng thoại xanh dương kèm bảng Thẩm phán/Chat (`undercoverFx.js` + `undercover.css`, kế thừa `BaseTableFX`).

## 3. Hợp đồng Socket.IO (Ai Là Gián Điệp trong ván)
- `uc:ready`
- `uc:skipReveal`
- `uc:submitClue` (`{ text }`)
- `uc:vote` (`{ targetId, lock }`)
- `uc:hostFinishVote`
- `uc:detectiveTriggerGuess`
- `uc:detectiveGuess` (`{ guess }`)
- `uc:detectiveJudge` (`{ approve }`)
- `uc:chat` (`{ channel: 'table'|'dead', text }`)
- `uc:react` (`{ targetId, reaction: 'TRUST'|'SUSPECT'|'BLANK' }`)

## 4. Gotchas
- `UC_PHASE_DURATIONS_MS` được khai báo song song ở backend (`game/undercover/rules.js`) và frontend (`public/games/undercover.js`) → sửa timer phải cập nhật cả 2 phía.
