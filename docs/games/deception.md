# Deception: Kỳ Án Hồng Kông (`deception`) — Tài liệu tham chiếu

## 1. Tổng quan & Files
- **Class:** `DeceptionGame extends BaseGame`
- **Sĩ số:** `4–12` người (`DC_LIMITS`, nâng trần phòng `ROOM_MAX_PLAYERS = 12`)
- **Files chính:**
  - Backend: `game/games/deception.js`, `game/deception/cards.js`, `game/deception/rules.js`, `game/deception/engine.js`
  - Frontend: `public/games/deception.js`, `public/games/deceptionFx.js`, `public/games/deception.css`
  - Test: `test/deception.test.js`

## 2. Cơ chế, Vai trò & Mở rộng
- **Kho bài thuần Tiếng Việt:** `100` Hung khí (Đỏ), `210` Tang vật (Xanh), `1` bảng Nguyên nhân tử vong, `4` bảng Địa điểm, `22` bảng Hiện trường thường & `7` Thẻ Sự kiện (`game/deception/cards.js`). Mặc định `4+4` thẻ/nghi phạm (tùy chọn `3/4/5`).
- **Chọn Pháp y:** Mặc định ngẫu nhiên hoặc Chủ phòng chỉ định đích danh (`host_pick`).
- **Vai trò bản gốc + *Undercover Allies*:**
  - `FORENSIC` (Pháp y), `MURDERER` (Sát thủ), `INVESTIGATOR` (Cảnh sát), `ACCOMPLICE` (Đồng phạm 6+), `WITNESS` (Nhân chứng 6+ — thấy cặp Sát thủ + Đồng phạm/Tinh ranh, không thấy Nội gián).
  - `CLEVER_ACCOMPLICE` (Đồng phạm tinh ranh — thay thế Đồng phạm, cài 1 cặp Đáp án giả; đoán trúng bẫy → Phe Sát thủ thắng ngay).
  - `LAB_TECH` (Kỹ thuật viên 7+ — Đêm 0 soi bí mật 1 thẻ xem có thuộc đáp án không).
  - `INSIDE_MAN` (Nội gián 8+ — Đêm 0 tước Huy hiệu của 1 nghi phạm, công khai khi vào điều tra).
- **Nhịp chơi tối ưu Voice:** Thời gian mặc định `∞ Tự do` (hoặc `3/5/10 phút`). Cứ **2 lượt đoán sai** → Pháp y bốc **thêm 1 bảng Hiện trường mới** (giữ nguyên toàn bộ bảng cũ!). Khi toàn bộ Phe Cảnh sát hết Huy hiệu → Phe Sát thủ thắng ngay.
- **Săn Nhân chứng (`DC_WITNESS_HUNT`):** Khi Cảnh sát đoán đúng và có Nhân chứng, Sát thủ + Đồng phạm (+ Nội gián) mở kênh mật (`dc:evilChat`) + đề xuất (`dc:witnessSuggest`) để Sát thủ chốt bắn (`dc:witnessHunt`).
- **7 Thẻ Sự kiện (trộn từ đợt 2):** `PERFECT_CRIME` (*Vụ Án Hoàn Hảo* — lá kế là Sự kiện → Pháp y đổi phe Sát thủ, bí mật tới `GAME_OVER`), `SECRET_CLUE` (+1 bảng thưởng), `CLEARED_SUSPICION` (gạch bỏ 1 thẻ vô tội), `REINVESTIGATION` (khôi phục 1 Huy hiệu), `PLOT_TWIST` (Sát thủ đổi 1 lá đáp án, Pháp y dời tối đa 2 đạn), `MISDIRECTION` (gỡ 1 bảng thường), `FRESH_EYES` (dời 1 viên đạn bất kỳ).
- **Ô Ghi chú gợi ý Pháp y (tùy chọn Lobby):** Tắt mặc định; khi bật cho phép tối đa `25`/`30` ký tự, 1 lần/đợt gợi ý (`clueWave`), lọc chống lộ giống Codenames (`validateForensicNote`): chặn tên thẻ/cụm 2 từ/từ khóa gốc, tên nghi phạm, vị trí/tọa độ/số ghế/màu thẻ, vai trò, lách dấu, leetspeak, lặp chữ, đảo chữ, viết ngược & sai 1 ký tự.
- **Giao diện 2 khu vực:** Bảng Hiện trường ghim trái/trên + Lưới Hồ sơ Nghi phạm phải/dưới + 3 chế độ bấm thẻ (`Phá án`, `Đánh dấu cá nhân ⭐/✕`, `Ping 5s` cooldown 3s khóa Pháp y).

## 3. Hợp đồng Socket.IO
- `dc:ready`, `dc:skipReveal`
- `dc:murderPick` (`{ meansId, clueId }`)
- `dc:cleverPick` (`{ targetPlayerId, meansId, clueId }`)
- `dc:labInspect` (`{ targetPlayerId, cardType, cardId }`)
- `dc:insideManStrip` (`{ targetPlayerId }`)
- `dc:forensicSetup` (`{ bullets: [{ tileId, optionIndex }] }`)
- `dc:forensicAddClue` (`{ optionIndex }`)
- `dc:eventAction` (tùy sự kiện)
- `dc:accuse` (`{ targetPlayerId, meansId, clueId }`)
- `dc:witnessSuggest` (`{ targetPlayerId }`), `dc:witnessHunt` (`{ targetPlayerId }`)
- `dc:hostEndGame`, `dc:forensicNote` (`{ text }`), `dc:pingCard` (`{ targetPlayerId, cardType, cardId }`), `dc:chat` (`{ text }`), `dc:evilChat` (`{ text }`).

## 4. Gotchas
- `DC_PHASE_DURATIONS_MS` và `previewValidateForensicNote` được khai báo song song giữa `game/deception/rules.js` và `public/games/deception.js` → sửa luật chống lộ hoặc timer phải đồng bộ cả 2 phía.
- Pháp y luôn bị khóa `dc:chat`, `dc:pingCard`, `dc:evilChat` ngay cả khi bật `enableForensicNote` hoặc khi Pháp y đổi phe do *Vụ Án Hoàn Hảo*.
