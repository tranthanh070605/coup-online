# Đoán Con Vật (`animal-guess`)

- **Sĩ số:** 2–12 người.
- **Files:**
  - Backend: `game/games/animalGuess.js`, `game/animalGuess/animals.js`, `game/animalGuess/rules.js`, `game/animalGuess/engine.js`
  - Frontend: `public/games/animalGuess.js`, `public/games/animalGuess3d.js`, `public/games/animalGuess.css`
  - Test: `test/animalGuess.test.js`
- **Assets:** `public/assets/animal-guess/<id>.webp` (256×256 sticker; thiếu ảnh tự fallback emoji).

## Luật chơi & Pha
- Hỗ trợ **2 chủ đề** (`topic` chọn ở sảnh):
  - `animals` (**Động vật & Thần thoại**): **165 con thật + 50 sinh vật thần thoại** (215 con), sticker chibi AI.
  - `fruits` (**Trái cây & Rau củ**): **120 loại** (**60 trái cây + 60 rau củ/hạt/nấm**, tự chia đều 50/50 mỗi bảng & ưu tiên không lặp giữa các vòng; 40 loại dùng **Microsoft Fluent Emoji 3D** có sẵn + 80 loại vẽ AI 3D lưới 3×3), kèm 12 câu hỏi nhanh riêng.
- File catalog: `game/animalGuess/animals.js`, `game/animalGuess/fruits.js`.
- Mỗi vòng bốc ngẫu nhiên bảng **16 / 24 / 32** con (mặc định 24). Mỗi người đeo 1 thẻ con vật khác nhau trên đầu nằm trong bảng; server sanitize giấu `animalId` của chính người xem cho tới khi đoán đúng hoặc kết thúc vòng.
- **Vòng lượt:** `ASK` (45/60/90s, mặc định 60s) → `ANSWER` (20s, tất cả người khác bấm `yes` / `no` / `unsure`, đủ phiếu chuyển sớm) → `GUESS` (20s, bấm ô đoán hoặc `ag:skip`).
- Hết giờ hỏi → mất lượt (`turnsUsed += 1`). Hết giờ đoán → tự bỏ qua.
- **Tối đa 2 lượt hỏi/người/vòng.** Đoán sai không trừ điểm.
- **Sao:** Người đúng thứ 1 = **3★**, thứ 2 = **2★**, thứ 3+ = **1★**. Đoán đúng ngay lượt hỏi đầu tiên: **+1★**.
- Kết thúc vòng khi mọi người đều đã đoán đúng hoặc hết 2 lượt (`ROUND_END` 6s lật toàn bộ thẻ), sang vòng mới hoặc `GAME_OVER` sau 1 / 3 / 5 vòng.

## Socket.IO Events
- `ag:ask` `{ text }` (≤ 80 ký tự, trim, từ chối rỗng)
- `ag:answer` `{ value: 'yes' | 'no' | 'unsure' }` (người hỏi không tự trả lời được)
- `ag:guess` `{ tileId }` (phải nằm trong bảng)
- `ag:skip` `{}`

## 3D & Fallback
- Tái dùng `CozyRoom3D` (`Lobby3D.getOrInitScene()`) với `setTableMode('animal-guess')` (bàn tròn, thảm tím `#a072ab`, viền kem `#f7e1bc`).
- Thẻ lơ lửng trên đầu từng thú bông; lưới bảng thẻ dựng đứng ở giữa bàn; bóng trả lời `Có / Không / Không chắc` qua `updateSeatOverlay`; phản ứng `nod` / `shake` / `celebrate` / `hit` qua `room3dCharacters.js`.
- Công tắc `3D ↔ 2D` lưu `localStorage['ag_view_mode']`, tự fallback 2D khi lỗi WebGL.
- Ghi chú gạch mờ lưu `sessionStorage['ag_notes_<code>_r<round>']`.
