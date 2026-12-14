# Tài liệu Thiết kế: Love Letter Premium (Bức Thư Tình)

**Ngày:** 2026-12-14  
**Dự án:** `coup-online` (`BaseGame` + `window.GameRegistry` + `RoundTable` / `BaseTableFX`)  
**Trạng thái:** Chờ người dùng phê duyệt trước khi lập kế hoạch triển khai (`writing-plans`)

---

## 1. Mục tiêu & Lý do (Intent & Why)

Thêm **Love Letter Premium** (2–8 người chơi) làm board game thứ 4 trong hệ thống plugin `coup-online`, đồng bộ chất lượng hình ảnh, hiệu ứng bàn tròn và trải nghiệm mobile + desktop với Coup, Ma Sói và Secret Hitler.

* Hỗ trợ đầy đủ cả **bộ 16 lá cơ bản** (mặc định cho 2–4 người) lẫn **bộ 32 lá Premium mở rộng** (tự động cho 5–8 người, kèm tùy chọn bật cho 2–4 người ở Lobby).
* Cung cấp bộ **17 chân dung nhân vật** (8 cơ bản + 9 mở rộng tạo thành 32 lá) và **1 mặt lưng bài** được sinh ảnh AI đồng bộ phong cách hoàng gia, cắt vào `public/assets/love-letter/` và ghép khung chữ tiếng Việt bằng HTML/CSS để luôn sắc nét, không dính bản quyền ảnh gốc trên mạng.

## 2. Phạm vi: Mục tiêu, Phi mục tiêu & Chống mục tiêu

### Mục tiêu (Goals)
* Cài đặt chính xác 100% luật của toàn bộ **17 nhân vật** (32 lá) theo bản Love Letter Premium (AEG) đối chiếu từ bài hướng dẫn trên `thegioiboardgame.vn`.
* Tích hợp sạch qua plugin `BaseGame` (`game/games/loveLetter.js`) + `window.GameRegistry` (`public/games/loveLetter.js`), **không chỉnh sửa** `server.js` hay `roomManager.js`.
* Giao diện bàn tròn (`RoundTable` + `BaseTableFX`) theo tông **Cung Điện Thư Tình** (nhung đỏ burgundy, vàng đồng cổ, giấy da parchment), có hiệu ứng bay bài/khiên/so bài/trao tim, chat bàn + bong bóng trên đầu ghế, reaction ghế (`👍 Tin tưởng` / `🤨 Nghi ngờ`), bảng đếm bộ bài còn lại, nhật ký ván đấu và tích hợp Ghi chú riêng tư.
* Ván đầu dùng mini-game đấu trí chọn số `0–9` ([firstPlayerChallenge.js](file:///home/minhthanh/coup-online/game/firstPlayerChallenge.js)) với thời gian **1 phút 30 giây (`90.000ms`)**; từ vòng 2 trở đi người thắng vòng trước đi đầu tiên.
* Bộ unit test `node:test` (`test/loveLetter.test.js`) bao phủ toàn bộ 17 lá, các trường hợp biên, bảo mật `sanitizeStateForPlayer`, và điều kiện thắng vòng/thắng chung cuộc.

### Phi mục tiêu (Non-Goals)
* Không thêm database, tài khoản người chơi hay bảng xếp hạng Elo (state lưu trên RAM như các game hiện có).
* Không tải/crawl ảnh bản quyền gốc từ các website bên ngoài.
* Không cho phép tùy biến từng lá bài lẻ ngoài 2 chế độ chuẩn (16 lá / 32 lá).

### Chống mục tiêu (Anti-Goals)
* Tuyệt đối không rò rỉ lá bài trên tay người khác, lá úp bỏ đầu vòng, hoặc nội dung soi bài/so bài riêng tư qua `sanitizeStateForPlayer`.
* Không tự động hóa/bỏ qua các lựa chọn chiến thuật của người chơi (như Hồng Y chọn xem bài 1 trong 2 người, hoặc Giám Mục để nạn nhân tự chọn giữ bài hay bỏ rút lá mới).
* Không nhúng chữ nhỏ khó đọc trực tiếp vào ảnh AI; toàn bộ số, tên và mô tả hiệu ứng render bằng HTML/CSS.

## 3. Các hướng tiếp cận & Lựa chọn

* **Hướng A (Đã chọn):** Bàn tròn đầy đủ (`RoundTable` + `BaseTableFX`) + đầy đủ pha tương tác chiến thuật cho cả 17 nhân vật + bộ ảnh AI sinh theo lưới `2×2` (5–6 lượt tạo ảnh).
  * *Ưu điểm:* Đồng bộ trải nghiệm 100% với Coup / Ma Sói / Secret Hitler, giữ trọn chiều sâu chiến thuật của Hồng Y & Giám Mục, artwork đồng nhất và tối ưu quota tạo ảnh.
  * *Đánh đổi:* Engine cần thêm pha `LL_RESOLVE_CARD` cho các thao tác xem/chọn bài riêng tư.
* **Hướng B (Đã loại):** Bố cục thẻ lưới đơn giản, máy tự chọn giùm bước xem bài Hồng Y và ép giữ/bỏ ở Giám Mục.
  * *Lý do loại:* Lệch tông giao diện với 3 game còn lại và làm mất quyết định chiến thuật đặc trưng của bản Premium.

## 4. Luật chi tiết & Ma trận 17 Nhân vật (32 Lá)

> **Lưu ý cấu trúc bộ bài:** Bộ 32 lá gồm đúng **17 nhân vật (class) khác nhau**: 8 nhân vật cơ bản (16 lá) + 9 nhân vật mới của bản Premium + thêm 3 lá Lính Canh (tổng +16 lá = 32 lá).

### 4.1. Bộ cơ bản — 16 lá (mặc định cho 2–4 người)

| Giá trị | Mã (`id`) | Tên tiếng Việt | SL (16 / 32) | Hiệu ứng & Quy tắc chính xác |
|---|---|---|---|---|
| **1** | `GUARD` | Lính Canh | 5 / 8 | Chọn 1 người chơi khác còn sống, không được Hầu Gái bảo vệ, và đoán 1 **con số** khác `1` (`2–8` ở bộ 16 lá; `0` hoặc `2–9` ở bộ 32 lá). Nếu mục tiêu cầm `ASSASSIN (0)` → người đánh Guard bị loại ngay, mục tiêu bỏ ngửa Sát Thủ và rút 1 lá mới. Ngược lại, nếu giá trị lá trên tay mục tiêu bằng số đoán → mục tiêu bị loại. |
| **2** | `PRIEST` | Linh Mục | 2 / 2 | Chọn 1 người chơi khác không được bảo vệ → bí mật xem lá bài trên tay họ (`LL_RESOLVE_CARD: PRIEST_PEEK`). |
| **3** | `BARON` | Nam Tước | 2 / 2 | Chọn 1 người chơi khác không được bảo vệ → bí mật so **giá trị gốc** lá bài trên tay (không cộng Bá Tước). Ai có số **nhỏ hơn** bị loại ngay; hòa không ai bị loại. Cả 2 nhận thông báo riêng thấy lá bài của nhau. |
| **4** | `HANDMAID` | Hầu Gái | 2 / 2 | Bảo vệ bản thân khỏi bị chọn làm mục tiêu bởi hiệu ứng bài của người khác cho đến đầu lượt tiếp theo của bạn. |
| **5** | `PRINCE` | Hoàng Tử | 2 / 2 | Chọn **bất kỳ** người chơi còn sống nào (gồm cả bản thân; trừ người khác đang có Hầu Gái). Mục tiêu bỏ ngửa lá trên tay (không kích hoạt hiệu ứng lá đó, riêng `PRINCESS (8)` làm mục tiêu bị loại ngay) và rút 1 lá mới (nếu hết chồng bài rút thì rút lá úp bỏ đầu vòng). |
| **6** | `KING` | Nhà Vua | 1 / 1 | Chọn 1 người chơi khác không được bảo vệ → tráo đổi lá bài trên tay giữa bạn và họ. |
| **7** | `COUNTESS` | Nữ Bá Tước | 1 / 1 | Không có hiệu ứng khi đánh. **Bắt buộc** phải đánh lá này nếu trên tay đang cầm cùng `KING (6)` hoặc `PRINCE (5)` *(không áp dụng với `CONSTABLE (6)` hay `COUNT (5)`)*. |
| **8** | `PRINCESS` | Công Chúa | 1 / 1 | Nếu bạn đánh hoặc bị ép bỏ lá này vì bất kỳ lý do nào → bị **loại ngay lập tức** khỏi vòng. Khi so bài cuối vòng do hết chồng rút, Công Chúa thắng Giám Mục (`9`). |

### 4.2. Phần mở rộng Premium — +16 lá (tổng 32 lá cho 5–8 người hoặc tùy chọn 2–4 người)

| Giá trị | Mã (`id`) | Tên tiếng Việt | SL (32) | Hiệu ứng & Quy tắc chính xác |
|---|---|---|---|---|
| **0** | `ASSASSIN` | Sát Thủ | 1 | Đánh ra bình thường không có hiệu ứng. **Bị động:** Khi cầm trên tay và bị người khác dùng `GUARD (1)` chọn làm mục tiêu (bất kể đoán số nào), người đánh Guard bị loại ngay; bạn không bị loại, bỏ ngửa Sát Thủ và rút 1 lá mới (từ chồng rút hoặc lá úp bỏ đầu vòng nếu hết chồng). Không kích hoạt trước `BISHOP (9)`. |
| **0** | `JESTER` | Chú Hề | 1 | Chọn 1 người chơi khác không được bảo vệ → đặt **Dấu Chú Hề** lên người đó. Cuối vòng, nếu người mang dấu thắng vòng (hoặc đồng thắng vòng), người đánh Chú Hề nhận **+1 Trái Tim** (kể cả đã bị loại giữa vòng). *(Mỗi ván chỉ có 1 lá Jester trong bộ 32 lá.)* |
| **2** | `CARDINAL` | Hồng Y | 2 | Chọn **2 người chơi** hợp lệ bất kỳ (có thể gồm bản thân, trừ người khác đang có Hầu Gái). Hai người đó bắt buộc tráo bài cho nhau; sau đó người đánh Hồng Y bí mật xem bài mới của **1 trong 2 người** đó (`CARDINAL_PEEK_PICK` → `CARDINAL_PEEK_SHOW`; nếu chọn bản thân + X thì tự động xem bài mới của X). Nếu không đủ 2 mục tiêu hợp lệ → đánh bỏ không hiệu ứng. |
| **3** | `BARONESS` | Nữ Nam Tước | 2 | Chọn **1 hoặc 2** người chơi khác không được bảo vệ → bí mật xem lá bài trên tay họ (`BARONESS_PEEK`). |
| **4** | `SYCOPHANT` | Kẻ Nịnh Bợ | 2 | Chọn **bất kỳ** người chơi hợp lệ nào (bản thân hoặc người khác không bảo vệ) gắn **Dấu Nịnh Bợ** (`sycophantTargetId`). Nếu lá bài **kế tiếp ngay sau đó** có hiệu ứng chọn ≥ 1 mục tiêu VÀ người mang dấu là mục tiêu hợp lệ của lá đó, người đó **bắt buộc** phải có mặt trong danh sách mục tiêu. Dấu tự xóa ngay khi lá bài kế tiếp được đánh ra (dù lá đó có cần mục tiêu hay không). |
| **5** | `COUNT` | Bá Tước | 2 | Không có hiệu ứng khi đánh. **Bị động cuối vòng:** Khi hết chồng bài rút và phải so bài, mỗi lá Bá Tước nằm trong chồng bài **đã bỏ** của bạn cộng **+1 điểm** vào giá trị lá trên tay (tối đa +2 nếu có cả 2 lá trong chồng bỏ; không cộng khi so `BARON` hoặc `DOWAGER_QUEEN`). |
| **6** | `CONSTABLE` | Cảnh Sát Trưởng | 1 | Không có hiệu ứng khi đánh. **Bị động:** Nếu lá này **đã nằm sẵn** trong chồng bài bỏ của bạn tại thời điểm bạn bị loại khỏi vòng → bạn nhận ngay **+1 Trái Tim**. *(Không kích hoạt nếu bị loại khi đang cầm lá này trên tay.)* |
| **7** | `DOWAGER_QUEEN` | Thái Hậu | 1 | Chọn 1 người chơi khác không được bảo vệ → bí mật so **giá trị gốc** lá bài trên tay. Ai có số **cao hơn** bị loại; hòa không ai bị loại. |
| **9** | `BISHOP` | Giám Mục | 1 | Chọn 1 người chơi khác không được bảo vệ và đoán 1 **con số** khác `1` (`0` hoặc `2–9`). Nếu đoán đúng giá trị lá trên tay mục tiêu: bạn nhận ngay **+1 Trái Tim** (không loại mục tiêu), và mục tiêu được **tự chọn** (`BISHOP_DECIDE`) giữ nguyên bài hoặc bỏ bài để rút 1 lá mới (nếu bỏ Công Chúa sẽ bị loại). **Đặc biệt cuối vòng:** Công Chúa (`8`) thắng Giám Mục (`9`). |

## 5. Trường hợp biên & Điều kiện thắng

### 5.1. Thiết lập mỗi vòng (Round Setup)
* Luôn rút **1 lá bỏ úp** (`burnedHiddenCard`) không cho ai xem.
* **Riêng bàn 2 người:** rút thêm **3 lá bỏ ngửa** (`burnedFaceUpCards`) đặt giữa bàn để cả 2 đều thấy; bàn 3–8 người có `burnedFaceUpCards = []`.
* Chia mỗi người chơi **1 lá úp** trên tay.
* Mục tiêu số Trái Tim thắng chung cuộc (`targetTokens`):
  * 2 người: **7 tim**
  * 3 người: **5 tim**
  * 4 người: **4 tim**
  * 5–8 người: **4 tim**

### 5.2. Khi không có mục tiêu hợp lệ
* Lá chỉ được nhắm **người khác** (`GUARD`, `PRIEST`, `BARON`, `KING`, `JESTER`, `BARONESS`, `DOWAGER_QUEEN`, `BISHOP`): nếu tất cả người còn sống khác đều đang có Hầu Gái bảo vệ, người đánh được phép đánh với `targetIds: []` (đánh bỏ không hiệu ứng).
* `PRINCE` và `SYCOPHANT` cho phép tự chọn bản thân → nếu mọi người khác đều có Hầu Gái, bắt buộc chọn chính mình.
* `CARDINAL` cần 2 mục tiêu khác nhau trong `{bản thân} ∪ {người sống khác không bảo vệ}`; nếu có `< 2` mục tiêu hợp lệ (vd: chỉ còn 2 người sống và người kia có Hầu Gái) thì đánh bỏ không hiệu ứng.

### 5.3. Quy tắc cưỡng chế của Kẻ Nịnh Bợ (`SYCOPHANT`)
* Chỉ áp dụng cho **đúng 1 lá bài được đánh ngay sau lượt `SYCOPHANT`**, sau đó xóa `sycophantTargetId`.
* Nếu `sycophantTargetId` bị loại trước khi tới lượt kế, hoặc đang được Hầu Gái bảo vệ (khi người đánh không phải là chính `sycophantTargetId`), hoặc lá kế tiếp không có khả năng chọn người đó làm mục tiêu (vd: người đánh tự mang dấu `SYCOPHANT` nhưng đánh `GUARD`/`PRIEST`/`BARON`/`KING`..., hoặc đánh `HANDMAID`/`COUNTESS`/`COUNT`/`CONSTABLE`/`ASSASSIN`) → ràng buộc được bỏ qua và dấu bị xóa.
* Nếu người mang dấu là mục tiêu hợp lệ của lá kế tiếp (vd: `PRINCE`, `CARDINAL`, `SYCOPHANT`, hoặc bất kỳ lá tấn công nào khi người mang dấu không có Hầu Gái và không phải người đánh) → bắt buộc phải chọn người mang dấu (với `CARDINAL` là 1 trong 2 mục tiêu; với `BARONESS` là 1 trong 1–2 mục tiêu).

### 5.4. Hết chồng bài khi đang rút thay thế (`PRINCE`, `ASSASSIN`, `BISHOP`)
* Nếu `deck.length > 0`: rút lá trên cùng của `deck`.
* Nếu `deck.length === 0` và `burnedHiddenCard` còn: rút `burnedHiddenCard` (và gán `burnedHiddenCard = null`).

### 5.5. Loại người chơi & Thưởng `CONSTABLE`
* Khi người chơi `P` bị loại trong vòng: toàn bộ bài còn trên tay `P` bị lật ngửa đưa vào chồng bài bỏ của `P` (không kích hoạt hiệu ứng), riêng nếu `CONSTABLE` đã nằm sẵn trong chồng bỏ của `P` từ trước thời điểm bị loại → `P` nhận ngay **+1 Trái Tim**.
* Nếu khi loại `P`, chỉ còn lại đúng 1 người chơi sống sót → kết thúc vòng ngay lập tức.

### 5.6. So bài cuối vòng khi cạn chồng bài rút
* Kích hoạt ngay sau khi lá bài cuối cùng giải quyết xong hiệu ứng (kể cả sau pha `LL_RESOLVE_CARD` của Hồng Y / Giám Mục / Linh Mục / Nữ Nam Tước) nếu `deck.length === 0` và còn `> 1` người sống sót.
* Điểm cuối vòng của mỗi người sống sót: `effectiveValue = handCard.value + countOfCountInDiscardPile`.
* **Quy tắc Công Chúa (`8`) thắng Giám Mục (`9`):**
  * Nếu trong nhóm sống sót có ít nhất 1 người cầm `PRINCESS (8)` và có người cầm `BISHOP (9)`, người cầm `BISHOP` luôn bị xếp **thua** người cầm `PRINCESS` (không được tính giá trị 9 để thắng Công Chúa).
  * Nếu một người cầm lá khác (không phải `BISHOP`) đạt `effectiveValue >= 9` (ví dụ `DOWAGER_QUEEN (7) + 2 COUNT = 9`) thì người đó vẫn thắng theo điểm tổng bình thường; nếu người cầm `PRINCESS` hòa điểm với một người khác không phải `BISHOP` (vd `8` vs `6 + 2 COUNT = 8`) thì phân thắng bằng tiebreaker tổng điểm chồng bỏ.
* **Tiebreaker khi hòa điểm:** Cộng tổng giá trị gốc các lá trong chồng bài đã bỏ của từng người đang đồng hạng nhất; ai cao hơn thắng. Nếu vẫn hòa, tất cả những người đồng hạng nhất đều được tính là thắng vòng và mỗi người nhận **+1 Trái Tim**.

### 5.7. Kết thúc trận đấu (`GAME_OVER`)
* Mỗi lần nhận Trái Tim giữa vòng (`CONSTABLE`, `BISHOP`) kiểm tra ngay: nếu `player.tokens >= targetTokens` → chuyển thẳng sang `GAME_OVER` với `player` là người thắng chung cuộc.
* Cuối vòng: cộng +1 Trái Tim cho người thắng vòng (và +1 Trái Tim cho `jesterOwnerId` nếu `jesterTargetId` nằm trong danh sách thắng vòng).
  * Nếu có **đúng 1 người** đạt `>= targetTokens` và dẫn đầu điểm cao nhất → `GAME_OVER`.
  * Nếu có **từ 2 người trở lên** đồng thời đạt `>= targetTokens` và **bằng điểm nhau** ở ngôi đầu (vd: 1 người đạt mốc qua thắng vòng + 1 người cùng đạt mốc nhờ Jester) → đánh tiếp vòng phụ cho đến khi có người dẫn đầu duy nhất ở mức `>= targetTokens` (ghi rõ vào nhật ký).
  * *(Quyết định thiết kế — có thể điều chỉnh khi duyệt):* Ở **vòng phụ hòa điểm**, **tất cả người chơi trong phòng** vẫn tham gia vòng mới bình thường (giữ nguyên cấu hình 16/32 lá và luật chung của bàn; không tách riêng bàn chỉ còn 2–3 người dẫn đầu).

## 6. State Machine, Timer & Hợp đồng Socket.IO

### 6.1. Các pha (`LL_PHASES`) & Thời gian mặc định
1. `LOBBY`: Chủ phòng cấu hình và bắt đầu ván.
2. `LL_FIRST_PLAYER_PICK` (`90.000ms` — **1p30s** theo yêu cầu người dùng): Đấu trí chọn số `0–9` tìm người đi đầu vòng 1.
3. `LL_FIRST_PLAYER_RESULT` (`4.500ms`): Hiện kết quả chọn người đi đầu (có nút bấm bỏ qua sớm).
4. `LL_PLAY_CARD` (`turnTimeoutSec * 1000`, mặc định `90.000ms`):
   * Khi bắt đầu lượt, hệ thống tự động rút 1 lá cho người đang tới lượt (nên trên tay có 2 lá).
   * Khi hết giờ: tự động chọn lá hợp lệ (ưu tiên `COUNTESS` nếu bắt buộc, ngược lại chọn lá giá trị thấp nhất không phải `PRINCESS`, hoặc bất kỳ nếu cả 2 là Princess/buộc bỏ) cùng mục tiêu hợp lệ ngẫu nhiên và số đoán hợp lệ ngẫu nhiên.
5. `LL_RESOLVE_CARD` (`25.000ms`): Dùng cho các bước tương tác phụ sau khi đánh bài:
   * `PRIEST_PEEK`: Người đánh xem lá bài đối thủ → bấm `Đã xem` (hết giờ tự đóng).
   * `BARONESS_PEEK`: Người đánh xem 1 hoặc 2 lá bài đối thủ → bấm `Đã xem` (hết giờ tự đóng).
   * `CARDINAL_PEEK_PICK`: Hai mục tiêu đã tráo bài; nếu 2 mục tiêu đều là người khác, người đánh chọn xem bài mới của ai (hết giờ tự chọn người đầu tiên).
   * `CARDINAL_PEEK_SHOW`: Người đánh xem lá bài mới vừa chọn → bấm `Đã xem` (hết giờ tự đóng).
   * `BISHOP_DECIDE`: Khi người đánh đoán đúng bằng Giám Mục và nhận +1 tim (nếu chưa đủ tim thắng trận), nạn nhân chọn `Giữ nguyên bài` hoặc `Bỏ bài & Rút lá mới` (hết giờ mặc định `Giữ nguyên bài`).
6. `LL_ROUND_OVER` (`12.000ms`): Lật toàn bộ bài trên tay những người sống sót, hiển thị điểm gốc + điểm cộng `COUNT`, ai thắng vòng, ai được cộng Trái Tim (kể cả Jester). Chủ phòng hoặc tất cả người còn kết nối bấm "Vòng tiếp theo" để chuyển nhanh.
7. `GAME_OVER`: Công bố người thắng chung cuộc, bảng tổng sắp Trái Tim, chủ phòng có thể đưa phòng về Lobby (`game:restart`).

> **Ghi chú so bài `BARON` / `DOWAGER_QUEEN`:** Giải quyết ngay lập tức không chặn cả bàn. Hệ thống lưu `privateNotice` (chỉ gửi cho đúng 2 người tham gia so bài) để hiện hộp thông báo riêng tư có nút đóng, kèm sự kiện FX công khai `LL_COMPARE` giữa 2 ghế.

### 6.2. Cấu hình Lobby (`room.llConfig`)
* `deckMode`: `'AUTO'` *(mặc định: 2–4 người dùng 16 lá, 5–8 người dùng 32 lá)* | `'PREMIUM_32'` *(cho phép 2–4 người chơi bộ 32 lá; với 5–8 người luôn khóa ở 32 lá)*.
* `turnTimeoutSec`: `60` | `90` *(mặc định)* | `120`.

### 6.3. Danh sách Socket Events (`LOVE_LETTER_EVENTS`)
Tất cả chạy qua cơ chế `BaseGame` + `game:event` / đăng ký event tự động trong `server.js`:
* `ll:firstPlayerPick` (`{ number }`)
* `ll:skipFirstPlayerResult`
* `ll:playCard` (`{ cardIndex, targetIds?: string[], guessValue?: number }`)
* `ll:resolveAction` (`{ action: 'ACK' | 'PEEK_PICK' | 'BISHOP_KEEP' | 'BISHOP_REDRAW', targetId?: string }`)
* `ll:nextRound`
* `ll:chat` (`{ text }`)
* `ll:react` (`{ targetId, reaction: 'TRUST' | 'SUSPECT' }`)

> **Quy tắc chống lộ bài (chat & reaction khi bị loại — Quyết định thiết kế, có thể điều chỉnh khi duyệt):** Trong các pha đang chơi (`LL_PLAY_CARD`, `LL_RESOLVE_CARD`), người chơi **đã bị loại khỏi vòng** tạm bị khóa gửi `ll:chat` và `ll:react` (đồng bộ với cơ chế chống spoil ở Ma Sói / Secret Hitler, tránh trường hợp vừa soi bài qua Linh Mục / Nữ Nam Tước / Hồng Y / Nam Tước xong bị loại lại tiết lộ bài đối thủ). Khi sang `LL_ROUND_OVER` hoặc `GAME_OVER`, toàn bộ người chơi được mở khóa chat bình thường.

### 6.4. Quy tắc lọc dữ liệu mật (`sanitizeStateForPlayer`)
* Không bao giờ gửi `deck` thật (chỉ gửi `deckCount`, và bảng đếm các lá **đã lộ** = `burnedFaceUpCards` + chồng bài đã bỏ của tất cả mọi người để người chơi tự suy luận các lá còn ẩn).
* Không gửi `burnedHiddenCard` (chỉ gửi `hasHiddenBurned: boolean`).
* Với người chơi khác: chỉ gửi `handCount` (`0 | 1 | 2`), mảng `discards`, `tokens`, `protected`, `alive`, `jesterMarked`, `sycophantMarked`; **chỉ** lật `hand` thật của người sống sót khi ở pha `LL_ROUND_OVER` hoặc `GAME_OVER`.
* `pendingResolve`: chỉ gửi `revealedCards` / `choices` chi tiết cho đúng `viewerPlayerId === pendingResolve.actorOrDeciderId`; người khác chỉ thấy `{ kind, actorId, targetIds }` để biết bàn đang chờ ai.
* `privateNotices`: lọc chỉ trả lại mảng thông báo mà `viewerPlayerId` nằm trong `notice.viewerIds`.

## 7. Kiến trúc Frontend, Giao diện & Quy trình Tạo Ảnh

### 7.1. Bản đồ File dự kiến
* **Backend:**
  * `game/loveLetter/rules.js` — Định nghĩa 17 lá bài, bộ 16 & 32 lá, số tim mục tiêu theo số người, timer mặc định, helper hợp lệ hóa nước đi.
  * `game/loveLetter/engine.js` — State machine đầy đủ, `fxQueue`, chat, seat reactions, `sanitizeStateForPlayer`.
  * `game/games/loveLetter.js` — `class LoveLetterGame extends BaseGame` (`minPlayers: 2`, `maxPlayers: 8`).
  * `game/registry.js` — Đăng ký `LoveLetterGame`.
* **Frontend:**
  * `public/games/loveLetter.js` — Đăng ký plugin vào `window.GameRegistry` (Lobby config, render bàn tròn, action bar ngữ cảnh, bảng đếm bài còn lại, chat, reaction, notes `getNoteRoles`, `updateTimers`).
  * `public/games/loveLetterFx.js` — `class LoveLetterFX extends window.TableFX.BaseTableFX` với các handler: `LL_DEAL`, `LL_DRAW`, `LL_PLAY_CARD`, `LL_SHIELD`, `LL_PEEK`, `LL_COMPARE`, `LL_SWAP`, `LL_ELIMINATE`, `LL_ASSASSIN_COUNTER`, `LL_HEART_GAIN`, `LL_JESTER_MARK`, `LL_SYCOPHANT_MARK`, `LL_SYCOPHANT_CLEAR`, cùng `SEAT_REACTION` kế thừa.
  * `public/games/loveLetter.css` — Chủ đề **Cung Điện Thư Tình** (nền đỏ rượu vang tối `#2a0c16`, viền vàng cổ `#d4af37`, khung lá bài chuẩn 3:4 responsive).
  * `public/index.html` — Thêm nút chọn game `💌 Love Letter (2–8 người)`, `#lobby-config-love-letter`, `#view-love-letter`, tab luật `#rules-content-love-letter`, drawer chat/nhật ký/bộ bài, và thẻ `<script>`.
  * `public/client.js` — Bổ sung đóng các drawer của Love Letter trong `showView()` khi rời `#view-love-letter` (4 dòng).
* **Assets ảnh (`public/assets/love-letter/`):**
  * 17 file chân dung (`assassin.png`, `jester.png`, `guard.png`, `priest.png`, `cardinal.png`, `baron.png`, `baroness.png`, `handmaid.png`, `sycophant.png`, `prince.png`, `count.png`, `king.png`, `constable.png`, `countess.png`, `dowager_queen.png`, `princess.png`, `bishop.png`) + `card-back.png`.
* **Kiểm thử & Tài liệu:**
  * `test/loveLetter.test.js`
  * Cập nhật `AGENTS.md` sau khi hoàn thiện.

### 7.2. Quy trình tạo ảnh tiết kiệm lượt (`image-generator`)
* Agent chính gọi subagent tích hợp `image-generator` để tạo **4 ảnh lưới 2×2** (16 nhân vật đầu) theo phong cách tranh sơn dầu hoàng gia Phục Hưng, tông đỏ nhung – vàng đồng, không chứa bất kỳ chữ/số/viền thừa nào.
* Tạo thêm **1 ảnh lưới đôi / 2 ảnh** cho nhân vật thứ 17 (`bishop.png`) và mặt lưng thư sáp hoàng gia (`card-back.png`).
* Tổng cộng chỉ tốn **5–6 lượt gọi `image-generator`** cho toàn bộ 18 asset.
* **Cắt & đóng gói asset vào `public/assets/love-letter/`:** Do máy hiện không cài sẵn `Pillow`/`ImageMagick`/`ffmpeg`, việc cắt lưới `2×2` và tối ưu kích thước sẽ chạy bằng script Node.js sử dụng `zlib` chuẩn (hoặc dùng `sharp`/`pngjs` cài tạm ngoài `package.json` ở thư mục scratch nếu cần xử lý định dạng JPEG/WebP) để xuất 18 file riêng rẽ vào `public/assets/love-letter/`, giữ `package.json` sạch không thêm dependency runtime.

### 7.3. Bố cục Bàn Tròn (`view-love-letter`)
* **Thanh trên (Topbar):** Mã phòng, số vòng (`Vòng 2`), chế độ bộ bài (`16 lá` / `32 lá`), mục tiêu tim (`🏆 4 ♥`), đồng hồ đếm ngược, nút mở **🃏 Bộ bài**, **💬 Chat**, **📜 Nhật ký**, **📝 Ghi chú**, **📖 Luật**, **✨ FX**.
* **Sân bàn tròn (`RoundTable`):**
  * Các đối thủ xếp theo chiều kim đồng hồ quanh bàn oval: tên, số Trái Tim (`♥`), badge trạng thái (`🛡️ Hầu Gái`, `🃏 Chú Hề`, `🎯 Bị Nịnh Bợ`, `💀 Đã loại`), lá bài úp trên tay, và dải các lá bài đã đánh (bấm/hover để xem phóng to lá bài + đọc nhanh hiệu ứng).
  * Trung tâm bàn: Chồng bài rút kèm số lá còn lại, vị trí 1 lá bỏ úp đầu vòng, tối đa 3 lá bỏ ngửa (khi chơi 2 người), và ô tiêu điểm hiển thị lá bài vừa được đánh gần nhất.
* **Khu vực người chơi cục bộ (Bottom Dock):**
  * Hiển thị 1–2 lá bài lớn trên tay với chân dung AI + huy hiệu số vàng góc trái + tên & tóm tắt luật tiếng Việt; các lá bị cấm đánh (ví dụ cầm Vua/Hoàng Tử buộc phải đánh Nữ Bá Tước) được làm mờ và ghi chú rõ lý do.
  * Khi chọn 1 lá: mở thanh thao tác ngữ cảnh ngay phía trên tay bài (chọn mục tiêu trực tiếp bằng chip hoặc nhấn lên ghế trên bàn, chọn số đoán `0, 2–9` cho Guard/Bishop, chọn 1 hoặc 2 mục tiêu cho Baroness/Cardinal, xác nhận đánh).
  * Banner thông báo riêng tư (có nút đóng) cho kết quả so bài Baron/Dowager Queen và hộp tương tác nổi khi tới pha `LL_RESOLVE_CARD`.

## 8. Phần để lại cho người triển khai (What's Left to the Builder)
* Chi tiết CSS breakpoint cho màn hình điện thoại nhỏ (`< 640px`), thông số đường cong bezier và thời lượng từng animation trong `loveLetterFx.js`, cách tách hàm helper nội bộ trong `engine.js`, và kích thước/độ nén cụ thể khi cắt ảnh asset (`~360×450px` hoặc `400×400px`).
