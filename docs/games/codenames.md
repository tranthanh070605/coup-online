# Codenames Anh–Việt (`codenames`) — Tài liệu tham chiếu

## 1. Tổng quan & Files
- **Class:** `CodenamesGame extends BaseGame`
- **Sĩ số:** `4–8` người (`CN_LIMITS`)
- **Files chính:**
  - Backend: `game/games/codenames.js`, `game/codenames/words.js`, `game/codenames/rules.js`, `game/codenames/engine.js`
  - Frontend: `public/games/codenames.js`, `public/games/codenamesFx.js`, `public/games/codenames.css`
  - Assets & Guide: `public/assets/codenames/` (bộ **9 ảnh nhân vật Neo-Noir**: 3 Đỏ, 3 Xanh, 2 Dân thường, 1 Sát thủ), `public/games/videoGuide.js` (`class VideoHuongDanChoi`)
  - Test: `test/codenames.test.js` (+ `test/videoGuide.test.js`)

## 2. Cơ chế & Giao diện
- **Kho từ vựng:** **546 từ vựng Top 1000 tiếng Anh thông dụng** kèm phiên âm IPA, từ loại, nghĩa tiếng Việt, trình độ (`A1`/`A2`/`B1`), câu ví dụ chia 10 chủ đề không trùng lặp giữa các ván (`game/codenames/words.js`).
- **3 kích thước bàn chơi (`boardSize`):**
  - `5×5` (25 ô — mặc định): 9 đi trước / 8 đi sau • 7 Dân thường • 1 Sát thủ.
  - `6×6` (36 ô): 12 đi trước / 11 đi sau • 11 Dân thường • 2 Sát thủ.
  - `7×7` (49 ô): 15 đi trước / 14 đi sau • 18 Dân thường • 2 Sát thủ.
- **Chế độ gợi ý `Words` (`clueCharLimit`):** Chủ phòng chọn `20` / `30` (mặc định) / `40` ký tự NFC (tính cả khoảng trắng & dấu câu, bỏ giới hạn 3 từ), giữ nguyên `+ Số` (`1..9/12/15`, `0`, `∞`).
- **3 chế độ ngôn ngữ & Hỗ trợ nghĩa:** `bilingual` (Anh + Việt), `mixed` (50/50 Anh & Việt), `vi` (Toàn Việt lật ra Anh) + 3 mức hỗ trợ nghĩa (`show`/`peek`/`off`) + mốc timer `0/60/90/120/180s`.
- **Cân bằng đội (4–8 người):** `5p` `3v2` / `7p` `4v3` đội đông hơn đi trước, đội ít hơn đi sau; bảng chọn đội & Đội trưởng ở Lobby.
- **Lối chơi, Từ bị cấm & Học từ:** Bộ lọc gợi ý chống chặn oan từ Việt ngắn nằm trong từ Anh (`một` vs `Mother`...), Drawer **🚫 Từ bị cấm** (kèm ô gõ thử & lọc màu) và cảnh báo đỏ real-time dành riêng cho 2 Đội trưởng, đánh dấu nháp + xác nhận lật chống bấm nhầm, phát âm tiếng Anh Web Speech API & bảng ôn tập 25/36/49 từ sau ván.
- **Giao diện:** Bố cục Spy Intel Desk 3 cột kèm lưới `5×5` / `6×6` / `7×7` (cuộn ngang mượt trên mobile) & bảng ôn tập từ vựng (`codenamesFx.js` + `codenames.css`, kế thừa `BaseTableFX`).

## 3. Hợp đồng Socket.IO (Codenames Anh–Việt trong Lobby & ván)
- `cn:pickSeat` (`{ targetPlayerId?, team, role }`)
- `cn:randomizeTeams`
- `cn:giveClue` (`{ word, count }`)
- `cn:markCard` (`{ cardIndex }`)
- `cn:revealCard` (`{ cardIndex }`)
- `cn:endTurn`
- `cn:chat` (`{ channel: 'all'|'team', text }`)
- `cn:react` (`{ targetId, reaction: 'NICE'|'THINK'|'SCARED' }`)

## 4. Gotchas
- `CN_PHASE_DURATIONS_MS` được khai báo song song ở backend (`game/codenames/rules.js`) và frontend (`public/games/codenames.js`), và logic kiểm duyệt từ cấm (`validateClueWord`, `extractForbiddenTerms`, `VI_CLASSIFIER_STOPWORDS`) được giữ đồng bộ giữa `game/codenames/rules.js` và `public/games/codenames.js` → sửa phải cập nhật cả 2 phía.
