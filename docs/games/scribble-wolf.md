# Sói Vẽ Bậy — Scribble Wolf (`scribble-wolf`)

## 1. Tổng quan & Files
- **Class:** `ScribbleWolfGame extends BaseGame` (`id: 'scribble-wolf'`, `minPlayers: 1`, `maxPlayers: 10`).
- **Chế độ chơi:**
  - **Chơi mạng (`4–10` người):** số Sói `auto` (4–6 → 1, 7–10 → 2) hoặc host chỉnh `1–3` (Sói < Người tốt).
  - **Luyện tập đơn (`1` người + `5` Bot NPC):** tự bật khi phòng đúng `1` người (`practiceMode: true`); host chọn `practiceRole: 'wolf' | 'good'` ở Lobby. Bot chỉ nằm trong `room.sw.players` (`bot_1..bot_5`, **không** ghi vào `room.players`). Phòng `2–3` người không start được.
- **Files chính:**
  - Shared UMD: `public/games/scribbleWolfShared.js` (hằng số, `SW_MAP_DESK`, `resolveMove` + nhảy nhẹ, `hasLineOfSight`, `raycastVision`, `TRACE_TEMPLATES`, `scoreTraceCoverage`).
  - Backend: `game/games/scribbleWolf.js`, `game/scribbleWolf/{rules,images,tasks,bots,engine}.js`.
  - Frontend: `public/games/scribbleWolf{DrawPad,Audio,3d,}.js`, `public/games/scribbleWolf.css`.
  - Assets: `public/assets/scribble-wolf/presets/{1..8}.svg`, `public/assets/scribble-wolf/decals/{1..3}.svg`.
  - Tests: `test/scribbleWolfShared.test.js`, `test/scribbleWolf.test.js`.

## 2. Cơ chế cốt lõi & Pha chơi
`LOBBY → DRAW (90/120s) → ROLE_REVEAL (4s) → PLAYING ↔ MEETING_DISCUSS (60s) → MEETING_VOTE (30s) → MEETING_RESULT (5s) → GAME_OVER → LOBBY`.

- **Tự vẽ Avatar:** Canvas `256×256` trong suốt (bút, tẩy, flood-fill scanline `Uint32Array`, 4 cỡ nét, Undo/Redo 20 bước, 20 màu). Hết giờ nhận avatar mẫu `p:1..8`; ván sau được giữ hình cũ.
- **Họa Bì (Sói):** Chọn 1 người còn sống vẽ nhái (ảnh gốc hiện **bên cạnh**, không tô đè; 45s đứng im; hồi 30s). Bật/tắt hóa trang khi **không người sống ngoài Sói có LOS** (1.5s đứng im, **đổi `eid` mới** sau khi biến hình). Tự gỡ khi vào họp.
- **Lời trăn trối (Decal):** Nạn nhân bị chém mở bảng vẽ mực đỏ `15s` (Bot tự dán `d:1..3` sau `1.5s`), dán xuống mặt bàn đúng tọa độ tử vong (`PlaneGeometry(2.2,2.2)` với `polygonOffset`). Sau đó thành hồn ma.
- **Nhiệm vụ & Bom hẹn giờ:** 3 loại (`fetch`, `hold` giữ E 3s, `trace` tô nét chấm ≥ 70% trong ≥ 2.5s). Tiến độ chung loại bỏ nhiệm vụ chưa làm của Người tốt đã chết/rời phòng. Sói có Bom hẹn giờ (`40s`, rơi ngẫu nhiên khắp mặt bàn trừ mọi đồ vật & đĩa trung tâm, giữ E 3s gỡ; ai sống cũng gỡ được).
- **Họp & Chat viết/vẽ tay:** Mặc định `chatMode: 'handwriting'` (PNG `256×96`/`128×48` ≤ 16 KB); host bật được `'both'` (gõ chữ ≤ 60 ký tự + câu nhanh). Tin hồn ma không lộ cho người sống.
- **Góc nhìn & Di chuyển:** Góc nhìn thứ 3 nghiêng ~55° chuẩn bản gốc Steam (không FPS), **nhảy nhẹ** `Space` vượt vật thấp (`h < 0.6`), sương mù 180 tia, **nút Mosaic cục bộ** (`mosaicRefs` + `mosaicAll`) cho từng người chơi.

## 3. Socket.IO Events & Snapshot
- **Events (`game:event`):** `sw:submitDrawing`, `sw:keepAvatar`, `sw:fetchImages` (`skipBroadcast: true`, tối đa 6 ref), `sw:startSkinDraw`, `sw:cancelSkinDraw`, `sw:toggleDisguise`, `sw:kill`, `sw:report`, `sw:emergency`, `sw:sabotage`, `sw:taskAction`, `sw:submitTrace`, `sw:chat` (qua guard chat), `sw:emote`, `sw:vote`, `sw:hostHideImage`, `sw:endPractice`.
- **Realtime (`game:realtime`, 15 Hz, `volatile.emit`):**
  - Client → server: `sw:input` (`{ mx, mz, interact, jump, seq }`).
  - Server → client: `{ t, me: { x, y, z, face, seq, alive, ghost, carrying, holdPct, morphPct, canKill, canReport, canEmergency, nearBomb, nearTaskId, cds }, e: [[eid, x, y, z, face, anim, skinRef, flags, emote]], b, d, fx }`.
  - `anim`: 0 idle, 1 walk, 2 slash, 3 morph, 4 draw, 5 jump. `flags`: 1 carrying, 2 holding, 4 disconnected.

## 4. Gotchas
- Ảnh PNG nhị phân kiểm chữ ký + `IHDR` + dung lượng (`avatar`/`skin`/`decal`: `≤ 48 KB` `256×256`/`128×128`; `chat`: `≤ 16 KB` `256×96`/`128×48`), kho phòng tối đa **150 ảnh**.
- `runRoomAction` ở `server.js` bỏ qua `broadcastRoom` khi kết quả có `skipBroadcast: true`.
- Đổi `eid` mới mỗi round và mỗi lần bật/tắt hóa trang; snapshot không bao giờ chứa `playerId` hay `name`.
- Hằng số chỉ khai báo trong `public/games/scribbleWolfShared.js`; `game/scribbleWolf/rules.js` chỉ re-export.
- Bot luôn bị dọn sạch trong `restartToLobby` / `sw:endPractice` / `destroyRoom`.
