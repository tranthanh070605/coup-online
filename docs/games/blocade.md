# Chặn Đường / Blocade (`blocade`) — Tài liệu tham chiếu

## 1. Tổng quan & Files
- **Class:** `BlocadeGame extends BaseGame`
- **Sĩ số:** `2–8` người (`BL_LIMITS`)
- **Files chính:**
  - Backend: `game/games/blocade.js`, `game/blocade/maps.js`, `game/blocade/rules.js`, `game/blocade/engine.js`
  - Frontend: `public/games/blocade.js`, `public/games/blocadeFx.js`, `public/games/blocade.css`
  - Test: `test/blocade.test.js`

## 2. Bản đồ động (2–8 người) & Chướng ngại vật công bằng
- **2p (`SQUARE_DUEL`):** Vuông `9×9`, đua sang bờ đối diện (`OPPOSITE_EDGE`), khoảng cách 8 bước, 10 tường/người.
- **3–4p (`SQUARE_3`, `SQUARE_4`):** Vuông `11×11`, đua vào Vương miện `(5,5)` (`CENTER_CROWN`), khoảng cách 5 bước, 6 tường/người.
- **5–8p (`PENTAGON_5`, `HEXAGON_6`, `HEPTAGON_7`, `OCTAGON_8`):** Lưới ô vuông cắt dáng đa giác, đua vào Vương miện trung tâm, mọi đỉnh xuất phát cách tâm bằng nhau tuyệt đối (`7`, `6`, `7`, `6` bước).
- **Random chướng ngại vật (`NONE`/`LOW`/`MEDIUM`/`HIGH`):** Kết hợp ô cột đá + tường đá cố định (không thể phá), sinh theo quỹ đạo đối xứng (`ROT180`, `ROT90`, `MIRROR_XY`, `MIRROR_X`) và kiểm định BFS: mọi người chơi có đường ngắn nhất bằng nhau 100% và không tạo ô cô lập.

## 3. Vật phẩm chức năng & Giao diện
- **6 vật phẩm rơi ngẫu nhiên:**
  - `EXTRA_WALL` (`🧱`): +1 tường ngay, không tốn ô túi.
  - `SHIELD` (`🛡️`): Tự kích hoạt ngay khi nhặt (không tốn ô túi), chặn `FREEZE` trong **3 lượt** của chủ sở hữu.
  - 4 món cất túi (tối đa 2 ô túi, dùng tối đa 1 món/lượt): `DOUBLE_STEP` (`⚡`), `PHASE_WALK` (`👻`), `WALL_BREAKER` (`🔨`, trước khi đi/đặt tường), `FREEZE` (`❄️`, trước khi đi/đặt tường; nạn nhân có 1 lượt miễn nhiễm sau khi rã băng).
- **Giao diện Mobile Zero-Scroll:** `#view-blocade.active` khóa chiều cao `100dvh`, bàn cờ SVG tự co giãn vừa khung, tên người chơi hiển thị trực tiếp trên đầu mỗi quân cờ (`PAD_TOP = 32` chống cắt chữ ở hàng 0).

## 4. Hợp đồng Socket.IO (`bl:*`)
- `bl:move` (`{ r, c }`)
- `bl:placeWall` (`{ r, c, orientation: 'H'|'V' }`)
- `bl:usePowerup` (`{ slotIndex, wallId?, targetPlayerId? }`)
- `bl:cancelPowerup` (`{}`)
- `bl:chat` (`{ text }`)
- `bl:react` (`{ emoji }`)

## 5. Gotchas
- `LOBBY_MAP_PRESETS`, `BL_PLAYER_COLORS` và `BL_POWERUPS` khai báo song song ở backend (`game/blocade/{maps,rules}.js`) và frontend (`public/games/blocade.js`) → sửa hình dáng map/vật phẩm phải đồng bộ cả 2 phía.
- `ROT90` xoay tường cần đổi hướng `H ↔ V` tại `(c, N - 2 - r)` để bảo toàn đối xứng 90° trên bàn `4p` và `8p`.
