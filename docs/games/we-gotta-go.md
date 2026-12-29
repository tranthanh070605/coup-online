# We Gotta Go 3D (`we-gotta-go`) — Tài liệu tham chiếu

## 1. Tổng quan & Files
- **Class:** `WeGottaGoGame extends BaseGame` (`id: 'we-gotta-go'`, `1–8` người chơi — hỗ trợ chơi đơn, co-op & hành trình 3 màn).
- **Files chính:**
  - Shared UMD: `public/games/weGottaGoMapGen.js` (bộ sinh map 4×4 theo seed, `mulberry32`, cấm dùng `Math.random`).
  - Backend: `game/games/weGottaGo.js`, `game/weGottaGo/{rules,maps,ai,engine}.js`.
  - Frontend: `public/games/weGottaGo{Maps,Audio,3d,}.js`, `public/games/weGottaGo.css`.
  - Test: `test/weGottaGo.test.js`, `test/weGottaGoMapGen.test.js`.

## 2. Chế độ, Pha & Hành trình
- **2 Chế độ:** `journey` (mặc định: **Biệt Thự Ma Ám → Hầm Mộ Phân → Thánh Địa Poothulu**, có Trạm Xăng giữa các màn) và `single` (chơi 1 map chọn sẵn).
- **Các pha:** `LOBBY` → `WGG_SHOP` (30s đầu / 45s giữa màn) → `WGG_PLAYING` → `WGG_ESCAPING` (45s) → `WGG_LEVEL_CLEAR` (6s, thưởng +3🪙 cho người ngồi kịp) → `WGG_SHOP` … → `WGG_GAME_OVER`.
- **Thời lượng màn:** `ALLOWED_DURATIONS = [0, 180, 240, 300]`, mặc định `0` (∞ không giới hạn; `timerEndsAt = null`).
- **Tương thích ngược:** `mapId` cũ `'mall' → 'crypt'`, `'school' → 'poothulu'`.

## 3. Cơ chế cốt lõi
- **Thanh ruột 2 lớp (`solidLevel` = Mass + `gasLevel` = Gas):**
  - **Mass** tăng khi bị dọa/bị đánh/bẫy (nhân `scareMult` và `0.75` nếu có `kp_iron_gut`). **Gas** tăng khi chạy nhanh, nhảy, vung vũ khí hoặc bế đồng đội.
  - **Nhịn (`C` / nút NHỊN to nhất):** chặn trần `99.5%` kèm đệm an toàn `0.6s` khi nhả.
- **Perfect Fart (`F` giữ & thả):** Tích lực và thả đúng vùng xanh (`winStart..winEnd`, bù trễ mạng `[server-400, server+150]`). `weak` (thả sớm), `perfect` (-45 gas, -6 mass, boost tốc độ 1.5s, lướt 4m nếu có `kp_fartdash`), `strain` (thả muộn hoặc giữ quá 2.6s: +12 mass, dính quần chậm 4s).
- **Cục phân & Hồi sinh:** Chạm `100%` hoặc rơi xuống **hố vực** (`abyss` / `kicked_abyss`) → biến thành **cục phân bò dưới đất** (`p.ghost=true, y=0`), rơi toàn bộ đồ. Đồng đội lau **Quần sạch** (🩲) hồi sinh (`25 mass / 10 gas`), hoặc **bế cục phân** tới bồn cầu bấm `E` xả nước (`0/0`). Đổi mũ mới khi sống lại. Vẫn giữ `wgg:ghostSpook` (Hù nhẹ).
- **Kéo ngón tay (`T` / `wgg:pullFinger`):** Đồng đội trong `2.4m` giảm `-45 gas / -6 mass` (không boost), CD `6s`, dùng được cả khi tắt Sabotage.
- **Vật phẩm & Vũ khí:** `key`, `flashlight`, `plunger`, `poop_knife`, `toilet_paper` (×3 dmg lên `tp_mummy`), `jar` → `jar_full` (lựu đạn mây độc `4m`), `clean_pants`, `gas_meds`, `binder`, `burrito`, `supp_jump`, `supp_sprint`, `bumtek_blaster` (8 phát). **Xu** (`coin`) tự nhặt khi chạm.
- **Quái vật (có HP & tìm đường BFS, tránh hố & không vào WC):**
  - `tp_mummy` (4 HP, túm bất động `1.2s`, hồi sinh `45s`).
  - `turd_mob` (1 HP, ổ sinh theo `turdCap`).
  - `tapeworm` (3 HP, miễn nhiễm khi `BURROWED`, gồng `0.6s` rồi đớp, lộ diện lúc `RETREAT`).
- **Trạm xăng & Kung-Poo:** Mua vật phẩm hoặc 3 chiêu giữ suốt lượt (`kp_kick`, `kp_fartdash`, `kp_iron_gut`). Khi qua màn: giữ đồ (bỏ `key`), xu, chiêu; tự hồi sinh đồng đội.

## 4. Map Generator (UMD) & Gotchas
- Lưới `4×4` ô (`21m/ô`, `84×84m`), `restroom` là ô lá chỉ nối qua cửa thoát.
- **Bất biến hành lang chữ thập:** dải `|lx| ≤ 2.75` hoặc `|lz| ≤ 2.75` luôn trống (không nội thất, không hố).
- **Hiệu năng mobile:** Tối đa `6` đèn chùm phát sáng (`hasLight: true`) + 1 đèn cửa thoát; dispose geometry/material/texture khi dựng lại `worldGroup` qua màn mới.
- **Đồng bộ hằng số:** Hằng số ở `game/weGottaGo/rules.js` và `public/games/weGottaGo.js` phải khớp nhau.

## 5. Socket.IO Events & Snapshot
- Realtime `game:realtime` (15 Hz, `volatile.emit`):
  - Player tuple: `[id, name, x, y, z, yaw, pitch, pressure, flags, heldItem, emote, avatarId, hatId, carriedBy]` (flags mới: `128` grabbed, `256` fartCharging, `512` carrying).
  - Monster tuple: `[id, x, z, yaw, stateCode, type, hpPct, burrowed]`.
  - Item tuple: `[uid, itemId, x, z, value]`.
- Events: `wgg:selectSlot`, `wgg:grab`, `wgg:use`, `wgg:throw`, `wgg:fartStart`, `wgg:fartRelease`, `wgg:kick`, `wgg:poke`, `wgg:interact`, `wgg:pullFinger`, `wgg:ghostSpook`, `wgg:emote`, `wgg:buy`, `wgg:shopReady`, `wgg:hostEndGame`.
