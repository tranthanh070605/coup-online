# King of Tokyo (`king-of-tokyo`) — Tài liệu tham chiếu

## 1. Tổng quan & Files
- **Class:** `KingOfTokyoGame extends BaseGame`
- **Sĩ số:** `4–8` người (`KOT_LIMITS`)
- **Files chính:**
  - Backend: `game/games/kingOfTokyo.js`, `game/kingOfTokyo/rules.js`, `game/kingOfTokyo/engine.js`
  - Frontend: `public/games/kingOfTokyo.js`, `public/games/kingOfTokyoFx.js`, `public/games/kingOfTokyo.css`
  - Assets & Scripts & Guide/Catalog: `public/assets/king-of-tokyo/` (**44 ảnh SVG 2.5D** sinh bởi `scripts/generate-kot-svgs.js`: 8 Quái thú + 36 Thẻ Power), `public/games/cardCatalog.js`, `public/games/videoGuide.js` (`PvgQh6qV_c0`)
  - Test: `test/kingOfTokyo.test.js` (+ `test/cardCatalog.test.js`, `test/videoGuide.test.js`)

## 2. Cơ chế cân bằng 4–8 người
- **Đầu ván:** Đấu trí chọn số `0–9` tìm người đi đầu (`firstPlayerChallenge.js`), bù Năng lượng khởi điểm theo thứ tự ghế `[0, 0, 1, 1, 2, 2, 3, 3]`, sau đó mọi người tự chọn Quái thú (`KOT_PICK_MONSTER`, có nút chọn ngẫu nhiên). Không giới hạn thời gian trong lượt.
- **2 chế độ Lobby (`gameMode`):**
  - `classic` (Mặc định — Sinh tồn): Thắng ở `20⭐` hoặc Quái thú sống sót cuối cùng.
  - `respawn` (Hồi sinh Đua điểm): Không loại giữa ván; thắng ở `20⭐` (4–6p) hoặc `25⭐` (7–8p). Tụt `0❤️` rời Tokyo, mất `-2⭐` và hồi sinh `6❤️` (miễn nhiễm sát thương phần còn lại của lượt). Kẻ hạ gục ăn Bounty `+2⭐ +2⚡` chỉ khi nạn nhân có `≥ 4⭐` hoặc đang đứng trong Tokyo.
- **Kỹ năng Quái thú (`monsterPowers`):** Mặc định `false` (đồng chỉ số 100%); bật để kích hoạt 8 nội tại cân bằng nhẹ.
- **Cân bằng động theo sĩ số (`getScalingRules`):**
  - **4p:** `10❤️`, `20⭐`, chỉ `CITY`, `+2⭐` đầu lượt, Chợ 3 thẻ / đổi `2⚡`.
  - **5p:** `10❤️`, `20⭐`, `CITY + BAY`, đánh cả 2 ô, `+2⭐` đầu lượt, Chợ 3 thẻ / đổi `2⚡`.
  - **6p:** `10❤️`, `20⭐`, `CITY + BAY`, đánh cả 2 ô, **Tick VP** (+1⭐ mỗi 2 lượt đối thủ, tối đa +3⭐/vòng), Chợ 4 thẻ / đổi `2⚡`.
  - **7–8p:** **`12❤️`**, `20⭐`/`25⭐`, `CITY + BAY`, **chọn 1 ô đánh (`RESOLVE_TARGET`)**, **Tick VP**, Chợ 4 thẻ / đổi **`1⚡`**.

## 3. Hợp đồng Socket.IO (`kot:*`)
- `kot:firstPlayerPick` (`{ number }`), `kot:firstPlayerSkip`
- `kot:pickMonster` (`{ monsterId?, random? }`)
- `kot:roll`, `kot:toggleKeep` (`{ index }`), `kot:modifyDie` (`{ index, face }`), `kot:confirmRoll`
- `kot:selectTarget` (`{ zone: 'CITY'|'BAY' }`), `kot:yieldDecision` (`{ yield: boolean }`)
- `kot:buyCard` (`{ cardId }`), `kot:sweepShop`, `kot:useKeep` (`{ cardId }`), `kot:endTurn`
- `kot:chat` (`{ text }`), `kot:seatReact` (`{ targetId, reaction: 'CHEER'|'TARGET'|'FEAR' }`)

## 4. Gotchas
- `KOT_MONSTERS` và `KOT_CARDS` được khai báo song song ở backend (`game/kingOfTokyo/rules.js`) và frontend (`public/games/kingOfTokyo.js` + `public/games/cardCatalog.js`) → sửa thẻ/quái thú phải đồng bộ cả 2 phía.
- Tự sát bằng thẻ Discard (`JET_FIGHTERS`, `TANK_BATTALION`, `NATIONAL_GUARD`, `HIGH_ALTITUDE_BOMBING`) áp dụng sát thương trước `checkWin()` nên tụt `0❤️` ở `classic` sẽ bị loại thay vì thắng dù vừa chạm mốc `20⭐`.
- `#view-king-of-tokyo` khóa cứng `height: 100dvh; overflow: hidden` để toàn bộ bàn chơi, xúc xắc, chợ thẻ không cần cuộn trang.
