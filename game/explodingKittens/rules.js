'use strict';

const EK_LIMITS = Object.freeze({
  MIN: 2,
  MAX: 10,
});

const EK_TURN_TIMEOUT_OPTIONS = Object.freeze([45, 60, 90]);

const EK_PHASES = Object.freeze({
  EK_FIRST_PLAYER_PICK: 'EK_FIRST_PLAYER_PICK',
  EK_FIRST_PLAYER_RESULT: 'EK_FIRST_PLAYER_RESULT',
  EK_PLAY_TURN: 'EK_PLAY_TURN',
  EK_NOPE_WINDOW: 'EK_NOPE_WINDOW',
  EK_RESOLVE_DEFUSE: 'EK_RESOLVE_DEFUSE',
  EK_RESOLVE_IMPLODING_INSERT: 'EK_RESOLVE_IMPLODING_INSERT',
  EK_RESOLVE_ACTION: 'EK_RESOLVE_ACTION',
  GAME_OVER: 'GAME_OVER',
});

const EK_DEFAULT_TIMERS_MS = Object.freeze({
  FIRST_PLAYER_PICK: 90000,
  FIRST_PLAYER_RESULT: 4500,
  PLAY_TURN: 60000,
  NOPE_WINDOW: 7000,
  NOPE_CHAIN_RESET: 5000,
  RESOLVE_DEFUSE: 25000,
  RESOLVE_IMPLODING_INSERT: 20000,
  RESOLVE_ACTION: 25000,
});

const EK_REACTIONS = Object.freeze({
  TRUST: 'TRUST',
  SUSPECT: 'SUSPECT',
  PANIC: 'PANIC',
});

const EK_REACTION_COOLDOWN_MS = 2000;

const EK_EXPANSIONS = Object.freeze([
  Object.freeze({
    id: 'imploding',
    name: 'Imploding Kittens',
    shortName: 'Mèo Nổ Sập',
    icon: '🌀',
    badgeColor: '#e879f9',
    cardCount: 20,
    tagline: 'Bom không thể gỡ khi ngửa, Đảo Chiều, Rút Đáy & Mèo Hoang.',
    highlights: ['Mèo Nổ Sập (×1)', 'Tấn Công Chỉ Định (×3)', 'Đổi Tương Lai (×4)', 'Đảo Chiều (×4)', 'Rút Từ Đáy (×4)', 'Mèo Hoang Vạn Năng (×4)'],
  }),
  Object.freeze({
    id: 'streaking',
    name: 'Streaking Kittens',
    shortName: 'Mèo Thả Rong',
    icon: '🍑',
    badgeColor: '#fb7185',
    cardCount: 16,
    tagline: 'Cầm lén 1 Mèo Nổ trên tay, Bom Nguyên Tử & Lời Nguyền Mông Mèo.',
    highlights: ['Streaking Kitten (×1)', 'Bom Nguyên Tử (×1)', 'Siêu Bỏ Qua (×1)', 'Đánh Dấu (×3)', 'Mù Bài (×2)', 'Thu Gom Rác (×2)', 'Tiên Tri 5x (×3)', 'Đổi Đỉnh–Đáy (×2)'],
  }),
  Object.freeze({
    id: 'barking',
    name: 'Barking Kittens',
    shortName: 'Mèo Sủa',
    icon: '🐶',
    badgeColor: '#fbbf24',
    cardCount: 20,
    tagline: 'Đấu kèo Mèo Sủa cướp nửa tay, Tháp Quyền Lực & Bẫy rút bài.',
    highlights: ['Mèo Sủa (×2)', 'Tháp Quyền Lực (×1)', 'Tự Hủy ×3 (×4)', 'Ta Lấy Cái Này (×4)', 'Chôn Vùi (×2)', 'Chia Sẻ Tương Lai (×2)', 'Tiệc Chung (×2)', 'Đổi Tương Lai NGAY (×3)'],
  }),
  Object.freeze({
    id: 'zombie',
    name: 'Zombie Kittens',
    shortName: 'Mèo Xác Sống',
    icon: '🧟',
    badgeColor: '#4ade80',
    cardCount: 18,
    tagline: 'Nổ thành Xác Sống vẫn phá game và chờ được hồi sinh.',
    highlights: ['Mèo Xác Sống Gỡ & Hồi Sinh (×5)', 'Đội Quân Xác Sống (×3)', 'Hiến Tế Xác Sống (×3)', 'Đào Mộ (×2)', 'Đào Sâu Hơn (×3)', 'Thấu Thị Bom (×2)'],
  }),
  Object.freeze({
    id: 'good_vs_evil',
    name: 'Good vs. Evil',
    shortName: 'Thiện & Ác',
    icon: '😇',
    badgeColor: '#facc15',
    cardCount: 16,
    tagline: 'Thảm Thiện–Ác với Mèo Chúa vạn năng, Mèo Quỷ nổ tung & Armageddon.',
    highlights: ['Armageddon (×3)', 'Mèo Chúa & Mèo Quỷ (Thảm)', 'Khuấy Đảo Địa Ngục (×3)', 'Hé Lộ Tương Lai (×4)', 'Hỗ trợ Attack/Nope/Favor (+6)'],
  }),
  Object.freeze({
    id: 'timebomb',
    name: 'Timebomb Kittens',
    shortName: 'Bom Hẹn Giờ',
    icon: '⏱️',
    badgeColor: '#fb923c',
    cardCount: 14,
    tagline: 'Bom đếm ngược 3 lượt, Chuyền Bom Nóng, Kìm Cắt Dây & Kích Nổ.',
    highlights: ['Bom Hẹn Giờ (×2)', 'Chuyền Bom Nóng (×4)', 'Kìm Cắt Dây (×4)', 'Kích Nổ Sớm (×4)'],
  }),
  Object.freeze({
    id: 'attack_defend',
    name: 'Attacking & Defending',
    shortName: 'Công & Thủ',
    icon: '🥊',
    badgeColor: '#38bdf8',
    cardCount: 16,
    tagline: 'Tát cộng dồn lượt, Khóa Bài đối thủ, Cấm Xáo Bài & Móc Túi.',
    highlights: ['Tát Cộng Dồn (×4)', 'Khóa Bài Annoy (×4)', 'Cấm Xáo Bài (×4)', 'Móc Túi Chớp Nhoáng (×4)'],
  }),
]);

const EK_EXPANSION_IDS = Object.freeze(EK_EXPANSIONS.map((e) => e.id));
const EK_EXPANSION_MAP = Object.freeze(
  Object.fromEntries(EK_EXPANSIONS.map((e) => [e.id, e])),
);

const EK_CARDS = Object.freeze({
  // ---- CORE ----
  EXPLODING_KITTEN: Object.freeze({
    id: 'EXPLODING_KITTEN',
    name: 'Mèo Nổ',
    icon: '💣',
    expansion: 'core',
    category: 'BOMB',
    copies: 0,
    targetRule: 'NONE',
    canBeNoped: false,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Rút trúng phải Gỡ Bom ngay lập tức, nếu không sẽ phát nổ!',
  }),
  DEFUSE: Object.freeze({
    id: 'DEFUSE',
    name: 'Gỡ Bom',
    icon: '🛠️',
    expansion: 'core',
    category: 'DEFUSE',
    copies: 6,
    targetRule: 'NONE',
    canBeNoped: false,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Vô hiệu hóa Mèo Nổ hoặc Bom Hẹn Giờ rồi giấu bí mật vào chồng rút.',
  }),
  NOPE: Object.freeze({
    id: 'NOPE',
    name: 'NOPE!',
    icon: '🚫',
    expansion: 'core',
    category: 'NOPE',
    copies: 5,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: true,
    playableByZombie: true,
    shortDesc: 'Chặn đứng lá/combo vừa đánh (trừ Bom & Gỡ Bom). Đánh 2 Nope thành Yep!',
  }),
  ATTACK: Object.freeze({
    id: 'ATTACK',
    name: 'Tấn Công',
    icon: '⚔️',
    expansion: 'core',
    category: 'ACTION',
    copies: 4,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: true,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Kết thúc lượt không cần rút bài và ép người kế tiếp đi 2 lượt (hoặc +2 nếu đang bị dồn).',
  }),
  SKIP: Object.freeze({
    id: 'SKIP',
    name: 'Bỏ Qua',
    icon: '⏭️',
    expansion: 'core',
    category: 'ACTION',
    copies: 4,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: true,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Kết thúc ngay 1 lượt hiện tại mà không phải rút bài.',
  }),
  FAVOR: Object.freeze({
    id: 'FAVOR',
    name: 'Xin Xỏ',
    icon: '🙏',
    expansion: 'core',
    category: 'ACTION',
    copies: 4,
    targetRule: 'OTHER_WITH_CARDS',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Ép 1 đối thủ phải tự chọn và đưa cho bạn 1 lá bài trên tay họ.',
  }),
  SHUFFLE: Object.freeze({
    id: 'SHUFFLE',
    name: 'Xáo Bài',
    icon: '🔀',
    expansion: 'core',
    category: 'ACTION',
    copies: 4,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Xáo trộn hoàn toàn chồng bài rút cho đến khi bạn hài lòng.',
  }),
  SEE_THE_FUTURE: Object.freeze({
    id: 'SEE_THE_FUTURE',
    name: 'Nhìn Tương Lai',
    icon: '🔮',
    expansion: 'core',
    category: 'ACTION',
    copies: 5,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Bí mật xem trước 3 lá bài trên cùng của chồng bài rút.',
  }),
  CAT_TACO: Object.freeze({
    id: 'CAT_TACO',
    name: 'Mèo Taco',
    icon: '🌮',
    expansion: 'core',
    category: 'CAT',
    copies: 4,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Lá Mèo Thường: ghép đôi cướp ngẫu nhiên, bộ 3 đoán tên lá, hoặc bộ 5 khác nhau.',
  }),
  CAT_MELON: Object.freeze({
    id: 'CAT_MELON',
    name: 'Mèo Dưa Hấu',
    icon: '🍉',
    expansion: 'core',
    category: 'CAT',
    copies: 4,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Lá Mèo Thường: ghép đôi cướp ngẫu nhiên, bộ 3 đoán tên lá, hoặc bộ 5 khác nhau.',
  }),
  CAT_POTATO: Object.freeze({
    id: 'CAT_POTATO',
    name: 'Mèo Khoai Tây',
    icon: '🥔',
    expansion: 'core',
    category: 'CAT',
    copies: 4,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Lá Mèo Thường: ghép đôi cướp ngẫu nhiên, bộ 3 đoán tên lá, hoặc bộ 5 khác nhau.',
  }),
  CAT_BEARD: Object.freeze({
    id: 'CAT_BEARD',
    name: 'Mèo Râu Rậm',
    icon: '🧔',
    expansion: 'core',
    category: 'CAT',
    copies: 4,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Lá Mèo Thường: ghép đôi cướp ngẫu nhiên, bộ 3 đoán tên lá, hoặc bộ 5 khác nhau.',
  }),
  CAT_RAINBOW: Object.freeze({
    id: 'CAT_RAINBOW',
    name: 'Mèo Cầu Vồng',
    icon: '🌈',
    expansion: 'core',
    category: 'CAT',
    copies: 4,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Lá Mèo Thường: ghép đôi cướp ngẫu nhiên, bộ 3 đoán tên lá, hoặc bộ 5 khác nhau.',
  }),

  // ---- 1. IMPLODING KITTENS (+20) ----
  IMPLODING_KITTEN: Object.freeze({
    id: 'IMPLODING_KITTEN',
    name: 'Mèo Nổ Sập',
    icon: '🌀',
    expansion: 'imploding',
    category: 'BOMB',
    copies: 1,
    targetRule: 'NONE',
    canBeNoped: false,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Úp: lật ngửa và nhét lại vào chồng rút. Ngửa: NỔ NGAY LẬP TỨC (không thể Gỡ Bom)!',
  }),
  REVERSE: Object.freeze({
    id: 'REVERSE',
    name: 'Đảo Chiều',
    icon: '🔄',
    expansion: 'imploding',
    category: 'ACTION',
    copies: 4,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: true,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Đảo ngược chiều vòng chơi và kết thúc 1 lượt hiện tại không cần rút bài.',
  }),
  DRAW_FROM_BOTTOM: Object.freeze({
    id: 'DRAW_FROM_BOTTOM',
    name: 'Rút Từ Đáy',
    icon: '⬇️',
    expansion: 'imploding',
    category: 'ACTION',
    copies: 4,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: true,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Kết thúc 1 lượt bằng cách rút lá bài ở dưới đáy chồng rút thay vì trên cùng.',
  }),
  TARGETED_ATTACK: Object.freeze({
    id: 'TARGETED_ATTACK',
    name: 'Tấn Công Chỉ Định',
    icon: '🎯',
    expansion: 'imploding',
    category: 'ACTION',
    copies: 3,
    targetRule: 'OTHER_ALIVE',
    canBeNoped: true,
    endsTurn: true,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Kết thúc lượt và chỉ định bất kỳ ai phải nhận ngay 2 lượt (cộng dồn nếu đang bị dồn).',
  }),
  ALTER_THE_FUTURE: Object.freeze({
    id: 'ALTER_THE_FUTURE',
    name: 'Đổi Tương Lai',
    icon: '✨',
    expansion: 'imploding',
    category: 'ACTION',
    copies: 4,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Bí mật xem và sắp xếp lại thứ tự 3 lá trên cùng của chồng bài rút.',
  }),
  FERAL_CAT: Object.freeze({
    id: 'FERAL_CAT',
    name: 'Mèo Hoang',
    icon: '🦝',
    expansion: 'imploding',
    category: 'CAT',
    copies: 4,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Lá Mèo Vạn Năng: thay thế bất kỳ lá Mèo Thường nào để ghép combo 2 hoặc 3 lá!',
  }),

  // ---- 2. STREAKING KITTENS (+15 + 1 Exploding) ----
  STREAKING_KITTEN: Object.freeze({
    id: 'STREAKING_KITTEN',
    name: 'Mèo Thả Rong',
    icon: '🏃',
    expansion: 'streaking',
    category: 'PASSIVE',
    copies: 1,
    targetRule: 'NONE',
    canBeNoped: false,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Nội tại trên tay: cho phép giữ bí mật 1 lá Mèo Nổ mà không nổ! Mất lá này là nổ ngay.',
  }),
  SUPER_SKIP: Object.freeze({
    id: 'SUPER_SKIP',
    name: 'Siêu Bỏ Qua',
    icon: '⚡',
    expansion: 'streaking',
    category: 'ACTION',
    copies: 1,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: true,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Bỏ qua TOÀN BỘ số lượt bạn đang phải đi (kể cả khi bị dồn 2x, 4x, 6x)!',
  }),
  SWAP_TOP_BOTTOM: Object.freeze({
    id: 'SWAP_TOP_BOTTOM',
    name: 'Đổi Đỉnh & Đáy',
    icon: '🔃',
    expansion: 'streaking',
    category: 'ACTION',
    copies: 2,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Hoán đổi lá trên cùng và lá dưới đáy của chồng bài rút (không được xem).',
  }),
  CATOMIC_BOMB: Object.freeze({
    id: 'CATOMIC_BOMB',
    name: 'Bom Nguyên Tử',
    icon: '☢️',
    expansion: 'streaking',
    category: 'ACTION',
    copies: 1,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: true,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Gom tất cả Mèo Nổ trong chồng rút đặt lên ĐỈNH, xáo phần còn lại, và kết thúc lượt!',
  }),
  MARK: Object.freeze({
    id: 'MARK',
    name: 'Đánh Dấu',
    icon: '👁️',
    expansion: 'streaking',
    category: 'ACTION',
    copies: 3,
    targetRule: 'OTHER_WITH_CARDS',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Chọn 1 đối thủ và lật ngửa công khai 1 lá ngẫu nhiên trên tay họ cho cả bàn thấy.',
  }),
  CURSE_CAT_BUTT: Object.freeze({
    id: 'CURSE_CAT_BUTT',
    name: 'Lời Nguyền Mù Bài',
    icon: '🍑',
    expansion: 'streaking',
    category: 'ACTION',
    copies: 2,
    targetRule: 'OTHER_ALIVE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Nguyền đối thủ khiến họ không nhìn thấy bài trên tay đến khi rút được 1 lá an toàn.',
  }),
  GARBAGE_COLLECTION: Object.freeze({
    id: 'GARBAGE_COLLECTION',
    name: 'Thu Gom Rác',
    icon: '🗑️',
    expansion: 'streaking',
    category: 'ACTION',
    copies: 2,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Mọi người còn bài phải nhét bí mật 1 lá vào lại chồng rút, rồi xáo trộn chồng rút!',
  }),
  SEE_THE_FUTURE_5X: Object.freeze({
    id: 'SEE_THE_FUTURE_5X',
    name: 'Tiên Tri 5 Lá',
    icon: '🔭',
    expansion: 'streaking',
    category: 'ACTION',
    copies: 3,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Bí mật xem trước tới 5 lá bài trên cùng của chồng bài rút.',
  }),

  // ---- 3. BARKING KITTENS (+20) ----
  BARKING_KITTEN: Object.freeze({
    id: 'BARKING_KITTEN',
    name: 'Mèo Sủa',
    icon: '🐶',
    expansion: 'barking',
    category: 'ACTION',
    copies: 2,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Đặt Mèo Sủa lên bàn; nếu ai đó cũng cầm Mèo Sủa, người kia mất nửa tay rồi bạn trả lại đúng số lá!',
  }),
  TOWER_OF_POWER: Object.freeze({
    id: 'TOWER_OF_POWER',
    name: 'Tháp Quyền Lực',
    icon: '👑',
    expansion: 'barking',
    category: 'ACTION',
    copies: 1,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Nhận 4 lá kho báu an toàn vào Vương Miện: ai cướp bài bạn sẽ bị chặn vào kho báu này trước!',
  }),
  PERSONAL_ATTACK: Object.freeze({
    id: 'PERSONAL_ATTACK',
    name: 'Tự Hủy ×3',
    icon: '🤪',
    expansion: 'barking',
    category: 'ACTION',
    copies: 4,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Tự nhận thêm +2 lượt liên tiếp cho chính bản thân (tổng 3 lượt)!',
  }),
  ILL_TAKE_THAT: Object.freeze({
    id: 'ILL_TAKE_THAT',
    name: 'Ta Lấy Cái Này',
    icon: '🧲',
    expansion: 'barking',
    category: 'ACTION',
    copies: 4,
    targetRule: 'OTHER_ALIVE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Đặt bẫy trước mặt 1 đối thủ: lá tiếp theo họ rút sẽ bay thẳng vào tay bạn (kể cả Bom)!',
  }),
  BURY: Object.freeze({
    id: 'BURY',
    name: 'Chôn Vùi',
    icon: '🕳️',
    expansion: 'barking',
    category: 'ACTION',
    copies: 2,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: true,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Xem lá trên cùng chồng rút rồi tự chọn vị trí chôn nó xuống (không kích nổ) & kết thúc lượt!',
  }),
  SHARE_THE_FUTURE: Object.freeze({
    id: 'SHARE_THE_FUTURE',
    name: 'Chia Sẻ Tương Lai',
    icon: '🤝',
    expansion: 'barking',
    category: 'ACTION',
    copies: 2,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Xem và đổi thứ tự 3 lá trên cùng, sau đó cho người kế tiếp xem kết quả!',
  }),
  POTLUCK: Object.freeze({
    id: 'POTLUCK',
    name: 'Tiệc Chung',
    icon: '🍲',
    expansion: 'barking',
    category: 'ACTION',
    copies: 2,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Tất cả người chơi còn bài phải chọn 1 lá đặt bí mật lên đỉnh chồng rút theo thứ tự vòng.',
  }),
  ALTER_THE_FUTURE_NOW: Object.freeze({
    id: 'ALTER_THE_FUTURE_NOW',
    name: 'Đổi Tương Lai NGAY',
    icon: '⚡',
    expansion: 'barking',
    category: 'NOW',
    copies: 3,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: true,
    playableByZombie: true,
    shortDesc: 'Đánh BẤT CỨ LÚC NÀO (kể cả ngoài lượt / khi là Zombie) để xem & đổi thứ tự 3 lá đầu!',
  }),

  // ---- 4. ZOMBIE KITTENS (+18) ----
  ZOMBIE_KITTEN: Object.freeze({
    id: 'ZOMBIE_KITTEN',
    name: 'Mèo Xác Sống',
    icon: '🧟',
    expansion: 'zombie',
    category: 'DEFUSE',
    copies: 5,
    targetRule: 'NONE',
    canBeNoped: false,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Dùng như Gỡ Bom; nếu có người chơi đang là Xác Sống, hồi sinh 1 người trở lại cuộc chơi!',
  }),
  ATTACK_OF_THE_DEAD: Object.freeze({
    id: 'ATTACK_OF_THE_DEAD',
    name: 'Đội Quân Xác Sống',
    icon: '💀',
    expansion: 'zombie',
    category: 'ACTION',
    copies: 3,
    targetRule: 'OTHER_ALIVE',
    canBeNoped: true,
    endsTurn: true,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Kết thúc lượt & ép 1 đối thủ nhận số lượt bằng (Số người đã nổ × 2, tối thiểu 2 lượt)!',
  }),
  FEED_THE_DEAD: Object.freeze({
    id: 'FEED_THE_DEAD',
    name: 'Hiến Tế Xác Sống',
    icon: '🍖',
    expansion: 'zombie',
    category: 'ACTION',
    copies: 3,
    targetRule: 'OTHER_ZOMBIE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Chọn 1 Xác Sống (hoặc khi chưa có ai chết thì mất hiệu lực): mọi người còn sống phải đưa 1 lá cho họ!',
  }),
  GRAVE_ROBBER: Object.freeze({
    id: 'GRAVE_ROBBER',
    name: 'Đào Mộ',
    icon: '🪦',
    expansion: 'zombie',
    category: 'ACTION',
    copies: 2,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Mỗi Xác Sống phải chọn 1 lá trên tay mình để xáo vào lại chồng bài rút.',
  }),
  DIG_DEEPER: Object.freeze({
    id: 'DIG_DEEPER',
    name: 'Đào Sâu Hơn',
    icon: '⛏️',
    expansion: 'zombie',
    category: 'ACTION',
    copies: 3,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: true,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Xem lá trên cùng: chọn lấy luôn HOẶC bỏ qua để rút lá thứ 2 (kết thúc 1 lượt)!',
  }),
  CLAIRVOYANCE: Object.freeze({
    id: 'CLAIRVOYANCE',
    name: 'Thấu Thị Bom',
    icon: '👁️‍🗨️',
    expansion: 'zombie',
    category: 'NOW',
    copies: 2,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: true,
    playableByZombie: true,
    shortDesc: 'Đánh NGAY sau khi ai đó vừa nhét bom để xem chính xác vị trí bom vừa được giấu!',
  }),

  // ---- 5. GOOD VS. EVIL (+16 + Mat) ----
  ARMAGEDDON: Object.freeze({
    id: 'ARMAGEDDON',
    name: 'Armageddon',
    icon: '⚖️',
    expansion: 'good_vs_evil',
    category: 'ACTION',
    copies: 3,
    targetRule: 'OTHER_ALIVE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Bạn giấu bí mật Mèo Chúa & Mèo Quỷ vào 2 ô A/B, rồi ép đối thủ chọn 1 ô!',
  }),
  GODCAT: Object.freeze({
    id: 'GODCAT',
    name: 'Mèo Chúa',
    icon: '😇',
    expansion: 'good_vs_evil',
    category: 'SPECIAL',
    copies: 1,
    targetRule: 'NONE',
    canBeNoped: false,
    endsTurn: false,
    playableOutOfTurn: true,
    playableByZombie: false,
    shortDesc: 'Lá Thần Thánh (không thể bị NOPE): dùng làm Gỡ Bom, làm NOPE, hoặc biến thành lá bất kỳ!',
  }),
  DEVILCAT: Object.freeze({
    id: 'DEVILCAT',
    name: 'Mèo Quỷ',
    icon: '😈',
    expansion: 'good_vs_evil',
    category: 'BOMB',
    copies: 1,
    targetRule: 'NONE',
    canBeNoped: false,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Nằm trên Thảm Thiện–Ác: rút trúng trong Armageddon là NỔ NGAY nếu không có Gỡ Bom!',
  }),
  RAISING_HECK: Object.freeze({
    id: 'RAISING_HECK',
    name: 'Khuấy Đảo Địa Ngục',
    icon: '🔥',
    expansion: 'good_vs_evil',
    category: 'ACTION',
    copies: 3,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Lật ngửa 2 lá trên cùng cho cả bàn xem rồi đặt lại theo thứ tự ngược nhau!',
  }),
  REVEAL_THE_FUTURE: Object.freeze({
    id: 'REVEAL_THE_FUTURE',
    name: 'Hé Lộ Tương Lai',
    icon: '🔦',
    expansion: 'good_vs_evil',
    category: 'ACTION',
    copies: 4,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Công khai 3 lá trên cùng chồng bài rút cho tất cả người chơi cùng xem!',
  }),

  // ---- 6. TIMEBOMB KITTENS (+14) ----
  TIMEBOMB_KITTEN: Object.freeze({
    id: 'TIMEBOMB_KITTEN',
    name: 'Bom Hẹn Giờ',
    icon: '⏱️',
    expansion: 'timebomb',
    category: 'BOMB',
    copies: 2,
    targetRule: 'NONE',
    canBeNoped: false,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Rút trúng sẽ gắn đồng hồ đếm ngược 3 lượt trước mặt bạn — về 0 là phát nổ!',
  }),
  HOT_POTATO: Object.freeze({
    id: 'HOT_POTATO',
    name: 'Chuyền Bom Nóng',
    icon: '🥔',
    expansion: 'timebomb',
    category: 'ACTION',
    copies: 4,
    targetRule: 'OTHER_ALIVE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Chuyển 1 Bom Hẹn Giờ đang đếm ngược trên người bạn sang 1 đối thủ khác!',
  }),
  WIRE_CUTTER: Object.freeze({
    id: 'WIRE_CUTTER',
    name: 'Kìm Cắt Dây',
    icon: '✂️',
    expansion: 'timebomb',
    category: 'ACTION',
    copies: 4,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Phá hủy 1 Bom Hẹn Giờ đang gắn trên bạn hoặc kéo dài thêm +2 lượt cho đồng hồ.',
  }),
  DETONATOR: Object.freeze({
    id: 'DETONATOR',
    name: 'Kích Nổ Sớm',
    icon: '🧨',
    expansion: 'timebomb',
    category: 'ACTION',
    copies: 4,
    targetRule: 'OTHER_WITH_TIMEBOMB',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Giảm ngay -2 lượt trên Bom Hẹn Giờ của 1 đối thủ (về ≤ 0 sẽ ép Gỡ Bom ngay)!',
  }),

  // ---- 7. ATTACKING & DEFENDING (+16) ----
  SLAP: Object.freeze({
    id: 'SLAP',
    name: 'Tát Cộng Dồn',
    icon: '👋',
    expansion: 'attack_defend',
    category: 'ACTION',
    copies: 4,
    targetRule: 'OTHER_ALIVE',
    canBeNoped: true,
    endsTurn: true,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Kết thúc lượt & tát 1 đối thủ bất kỳ nhận +2 lượt cộng dồn (hoặc +1 nếu dùng tự vệ).',
  }),
  ANNOY: Object.freeze({
    id: 'ANNOY',
    name: 'Khóa Bài',
    icon: '💢',
    expansion: 'attack_defend',
    category: 'ACTION',
    copies: 4,
    targetRule: 'OTHER_ALIVE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Khóa đối thủ: trong lượt kế tiếp họ không thể đánh lá Chức năng (trừ Gỡ Bom / Nope)!',
  }),
  ANTI_SHUFFLE: Object.freeze({
    id: 'ANTI_SHUFFLE',
    name: 'Cấm Xáo Bài',
    icon: '🔒',
    expansion: 'attack_defend',
    category: 'NOW',
    copies: 4,
    targetRule: 'NONE',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: true,
    playableByZombie: true,
    shortDesc: 'Đánh NGAY khi ai đó Xáo Bài/Bom Nguyên Tử để hủy xáo bài và rút an toàn 1 lá từ đáy!',
  }),
  BLIND_STEAL: Object.freeze({
    id: 'BLIND_STEAL',
    name: 'Móc Túi Chớp Nhoáng',
    icon: '🥷',
    expansion: 'attack_defend',
    category: 'ACTION',
    copies: 4,
    targetRule: 'OTHER_WITH_CARDS',
    canBeNoped: true,
    endsTurn: false,
    playableOutOfTurn: false,
    playableByZombie: false,
    shortDesc: 'Đánh 1 lá đơn lẻ để cướp ngay 1 lá bài ngẫu nhiên từ tay 1 đối thủ!',
  }),
});

const EK_CARD_LIST = Object.freeze(Object.values(EK_CARDS));

const EK_RECOMMENDATION_PRESETS = Object.freeze([
  Object.freeze({
    minPlayers: 2,
    maxPlayers: 3,
    label: '2–3 người',
    recommendedCount: 1,
    expansions: ['imploding'],
    reason: 'Gọn nhịp, giữ combo Mèo rõ nét; thêm Mèo Nổ Sập, Đảo Chiều & Mèo Hoang.',
  }),
  Object.freeze({
    minPlayers: 4,
    maxPlayers: 5,
    label: '4–5 người',
    recommendedCount: 2,
    expansions: ['imploding', 'streaking'],
    reason: 'Độ dày chồng bài vừa chuẩn; thêm Streaking giữ bom lén & Lời Nguyền Mù Bài.',
  }),
  Object.freeze({
    minPlayers: 6,
    maxPlayers: 7,
    label: '6–7 người',
    recommendedCount: 4,
    expansions: ['imploding', 'streaking', 'barking', 'zombie'],
    reason: 'Khoảng ~120 lá cho bàn đông; Zombie Kittens giúp người nổ sớm vẫn chơi & hồi sinh.',
  }),
  Object.freeze({
    minPlayers: 8,
    maxPlayers: 9,
    label: '8–9 người',
    recommendedCount: 6,
    expansions: ['imploding', 'streaking', 'barking', 'zombie', 'good_vs_evil', 'timebomb'],
    reason: 'Tăng chiều sâu chiến thuật với Thảm Thiện–Ác & Bom Hẹn Giờ cho 8–9 người.',
  }),
  Object.freeze({
    minPlayers: 10,
    maxPlayers: 10,
    label: '10 người',
    recommendedCount: 7,
    expansions: [...EK_EXPANSION_IDS],
    reason: 'Đại tiệc 10 người trộn đủ cả 7 bản mở rộng (~170+ lá), thêm Tát Cộng Dồn & Cấm Xáo.',
  }),
]);

function normalizeExpansions(raw) {
  if (!Array.isArray(raw)) return [];
  const valid = new Set(EK_EXPANSION_IDS);
  const seen = new Set();
  const out = [];
  for (const id of raw) {
    const clean = String(id || '').trim();
    if (valid.has(clean) && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

function getRecommendedSetup(playerCount) {
  const n = Math.max(EK_LIMITS.MIN, Math.min(EK_LIMITS.MAX, Number(playerCount) || EK_LIMITS.MIN));
  const preset =
    EK_RECOMMENDATION_PRESETS.find((p) => n >= p.minPlayers && n <= p.maxPlayers) ||
    EK_RECOMMENDATION_PRESETS[EK_RECOMMENDATION_PRESETS.length - 1];
  return {
    playerCount: n,
    label: preset.label,
    recommendedCount: preset.recommendedCount,
    expansions: preset.expansions.slice(),
    reason: preset.reason,
  };
}

function getRecommendationTable() {
  return EK_RECOMMENDATION_PRESETS.map((p) => ({
    label: p.label,
    minPlayers: p.minPlayers,
    maxPlayers: p.maxPlayers,
    recommendedCount: p.recommendedCount,
    expansions: p.expansions.slice(),
    expansionNames: p.expansions.map((id) => EK_EXPANSION_MAP[id]?.shortName || id),
    reason: p.reason,
  }));
}

/**
 * Đếm số lá playable (chia bài + rút thường) và bom theo danh sách bản mở rộng.
 * Lưu ý: TIMEBOMB_KITTEN chỉ chèn vào chồng rút sau khi chia bài.
 */
function buildPlayablePoolCards(playerCount, enabledExpansions) {
  const activeSet = new Set(normalizeExpansions(enabledExpansions));
  const cards = [];
  let seq = 1;

  const pushCopies = (cardId, count) => {
    const def = EK_CARDS[cardId];
    if (!def || count <= 0) return;
    for (let i = 0; i < count; i += 1) {
      cards.push({
        uid: `ek-${cardId.toLowerCase()}-${seq}`,
        id: def.id,
        name: def.name,
        expansion: def.expansion,
      });
      seq += 1;
    }
  };

  for (const def of EK_CARD_LIST) {
    if (
      def.id === 'EXPLODING_KITTEN' ||
      def.id === 'IMPLODING_KITTEN' ||
      def.id === 'TIMEBOMB_KITTEN' ||
      def.id === 'DEFUSE' ||
      def.id === 'GODCAT' ||
      def.id === 'DEVILCAT'
    ) {
      continue;
    }
    if (def.expansion === 'core' || activeSet.has(def.expansion)) {
      pushCopies(def.id, def.copies);
    }
  }

  // Good vs Evil thêm 6 lá hành động hỗ trợ cho mật độ bàn đông
  if (activeSet.has('good_vs_evil')) {
    pushCopies('ATTACK', 2);
    pushCopies('NOPE', 2);
    pushCopies('FAVOR', 2);
  }

  // Cân bằng nhịp phản đòn khi bật nhiều bản mở rộng hoặc chơi từ 7 người
  if (activeSet.size >= 4 || playerCount >= 7) {
    pushCopies('NOPE', 2);
  }

  return cards;
}

function getBombCounts(playerCount, enabledExpansions) {
  const n = Math.max(EK_LIMITS.MIN, Math.min(EK_LIMITS.MAX, Number(playerCount) || EK_LIMITS.MIN));
  const activeSet = new Set(normalizeExpansions(enabledExpansions));
  const hasImploding = activeSet.has('imploding');
  const hasStreaking = activeSet.has('streaking');
  const hasTimebomb = activeSet.has('timebomb');

  const implodingCount = hasImploding ? 1 : 0;
  let explodingCount = hasImploding ? Math.max(1, n - 2) : Math.max(1, n - 1);
  if (hasStreaking) {
    explodingCount += 1;
  }
  const timebombCount = hasTimebomb ? EK_CARDS.TIMEBOMB_KITTEN.copies : 0;
  const extraDefuses = n <= 6 ? 2 : 3;

  return {
    explodingCount,
    implodingCount,
    timebombCount,
    extraDefuses,
  };
}

function evaluateExpansionSetup(playerCount, enabledExpansions = []) {
  const n = Math.max(EK_LIMITS.MIN, Math.min(EK_LIMITS.MAX, Number(playerCount) || EK_LIMITS.MIN));
  const normalized = normalizeExpansions(enabledExpansions);
  const recommended = getRecommendedSetup(n);
  const starterHandSize = 7;

  const pool = buildPlayablePoolCards(n, normalized);
  const bombs = getBombCounts(n, normalized);
  const dealtCards = n * starterHandSize;
  const remainingNormal = pool.length - dealtCards;
  const totalDeckAfterDeal =
    Math.max(0, remainingNormal) +
    bombs.extraDefuses +
    bombs.explodingCount +
    bombs.implodingCount +
    bombs.timebombCount;
  const totalCardsAll = pool.length + n + bombs.extraDefuses + bombs.explodingCount + bombs.implodingCount + bombs.timebombCount;
  const minDrawRequired = Math.max(8, n * 2);

  let health = 'OPTIMAL';
  let warningText = '';

  if (remainingNormal < 4) {
    health = 'INSUFFICIENT';
    const deficit = 4 - remainingNormal;
    warningText = `Không đủ bài chia cho ${n} người (còn thiếu ~${deficit} lá sau khi chia mỗi người 8 lá). Hãy bật ít nhất ${recommended.recommendedCount} bản mở rộng như đề xuất!`;
  } else if (totalDeckAfterDeal < minDrawRequired) {
    health = 'THIN';
    warningText = `Chồng bài rút hơi mỏng (${totalDeckAfterDeal} lá cho ${n} người). Đề xuất bật thêm bản mở rộng (mức gợi ý: ${recommended.recommendedCount} bản).`;
  } else if (normalized.length > recommended.recommendedCount + 2) {
    health = 'RICH';
    warningText = `Bộ bài rất dày (${totalCardsAll} lá, trộn ${normalized.length} bản) — ván đấu sẽ dài và nhiều biến số hơn.`;
  }

  const summaryText = `Tổng ${totalCardsAll} lá • Chia ${n}×8 lá • Chồng rút khởi đầu ${totalDeckAfterDeal} lá`;

  return {
    canStart: health !== 'INSUFFICIENT',
    health,
    summaryText,
    warningText,
    recommended,
    stats: {
      playerCount: n,
      enabledCount: normalized.length,
      playablePoolCount: pool.length,
      dealtCards,
      totalDeckAfterDeal,
      totalCardsAll,
      ...bombs,
    },
  };
}

function createDefaultEKConfig() {
  const rec = getRecommendedSetup(EK_LIMITS.MIN);
  return {
    mode: 'recommended',
    expansions: rec.expansions.slice(),
    turnTimeoutSec: 60,
  };
}

function validateEKConfig(rawConfig = {}, playerCount = EK_LIMITS.MIN) {
  const mode = rawConfig.mode === 'custom' ? 'custom' : 'recommended';
  const turnTimeoutSec = EK_TURN_TIMEOUT_OPTIONS.includes(Number(rawConfig.turnTimeoutSec))
    ? Number(rawConfig.turnTimeoutSec)
    : 60;
  const expansions =
    mode === 'recommended'
      ? getRecommendedSetup(playerCount).expansions
      : normalizeExpansions(rawConfig.expansions);

  return {
    ok: true,
    config: {
      mode,
      expansions,
      turnTimeoutSec,
    },
  };
}

function shuffle(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildGameSetup(playerCount, enabledExpansions = []) {
  const n = Math.max(EK_LIMITS.MIN, Math.min(EK_LIMITS.MAX, Number(playerCount) || EK_LIMITS.MIN));
  const normalized = normalizeExpansions(enabledExpansions);
  const activeSet = new Set(normalized);
  const bombs = getBombCounts(n, normalized);

  const pool = shuffle(buildPlayablePoolCards(n, normalized));
  const hands = [];
  let defuseSeq = 1;

  for (let i = 0; i < n; i += 1) {
    const hand = pool.splice(0, 7);
    hand.push({
      uid: `ek-defuse-${defuseSeq++}`,
      id: 'DEFUSE',
      name: EK_CARDS.DEFUSE.name,
      expansion: 'core',
    });
    hands.push(hand);
  }

  const drawPile = pool.slice();

  for (let i = 0; i < bombs.extraDefuses; i += 1) {
    drawPile.push({
      uid: `ek-defuse-${defuseSeq++}`,
      id: 'DEFUSE',
      name: EK_CARDS.DEFUSE.name,
      expansion: 'core',
    });
  }

  for (let i = 0; i < bombs.explodingCount; i += 1) {
    drawPile.push({
      uid: `ek-exploding_kitten-${i + 1}`,
      id: 'EXPLODING_KITTEN',
      name: EK_CARDS.EXPLODING_KITTEN.name,
      expansion: 'core',
    });
  }

  if (bombs.implodingCount > 0) {
    drawPile.push({
      uid: 'ek-imploding_kitten-1',
      id: 'IMPLODING_KITTEN',
      name: EK_CARDS.IMPLODING_KITTEN.name,
      expansion: 'imploding',
      faceUp: false,
    });
  }

  for (let i = 0; i < bombs.timebombCount; i += 1) {
    drawPile.push({
      uid: `ek-timebomb_kitten-${i + 1}`,
      id: 'TIMEBOMB_KITTEN',
      name: EK_CARDS.TIMEBOMB_KITTEN.name,
      expansion: 'timebomb',
    });
  }

  const mat = activeSet.has('good_vs_evil')
    ? {
        enabled: true,
        godcatAvailable: true,
        devilcatAvailable: true,
      }
    : {
        enabled: false,
        godcatAvailable: false,
        devilcatAvailable: false,
      };

  return {
    expansions: normalized,
    hands,
    drawPile: shuffle(drawPile),
    mat,
  };
}

function isCatLikeCardId(cardId) {
  return (
    cardId === 'CAT_TACO' ||
    cardId === 'CAT_MELON' ||
    cardId === 'CAT_POTATO' ||
    cardId === 'CAT_BEARD' ||
    cardId === 'CAT_RAINBOW' ||
    cardId === 'FERAL_CAT'
  );
}

/**
 * Kiểm tra bộ chỉ số `cardIndices` có hợp lệ để đánh 1 lá hoặc combo 2 / 3 / 5 lá hay không.
 */
function validateComboPlay(hand, rawIndices) {
  if (!Array.isArray(hand) || !Array.isArray(rawIndices) || rawIndices.length === 0) {
    return { ok: false, error: 'Chưa chọn lá bài nào.' };
  }
  const indices = [];
  const seenIdx = new Set();
  for (const r of rawIndices) {
    if (r === null || r === undefined || r === '' || typeof r === 'boolean') {
      return { ok: false, error: 'Chỉ số lá bài không hợp lệ.' };
    }
    const idx = Number(r);
    if (!Number.isInteger(idx) || idx < 0 || idx >= hand.length || seenIdx.has(idx)) {
      return { ok: false, error: 'Chỉ số lá bài không hợp lệ hoặc bị trùng.' };
    }
    seenIdx.add(idx);
    indices.push(idx);
  }

  const cards = indices.map((i) => hand[i]);
  if (cards.some((c) => c.id === 'EXPLODING_KITTEN' || c.id === 'STREAKING_KITTEN')) {
    if (cards.length > 1) {
      return { ok: false, error: 'Không thể ghép Mèo Nổ hoặc Mèo Thả Rong vào combo.' };
    }
  }

  if (cards.length === 1) {
    return { ok: true, mode: 'SINGLE', cards, indices };
  }

  if (cards.length === 2 || cards.length === 3) {
    const nonWild = cards.filter((c) => c.id !== 'FERAL_CAT');
    const allWild = nonWild.length === 0;
    const baseId = allWild ? 'FERAL_CAT' : nonWild[0].id;
    const allMatch = nonWild.every((c) => c.id === baseId);
    if (!allMatch) {
      return { ok: false, error: `Combo ${cards.length} lá phải là các lá giống nhau (hoặc ghép cùng Mèo Hoang).` };
    }
    // Mèo Hoang chỉ thay được cho lá Mèo Thường hoặc ghép toàn Mèo Hoang
    if (nonWild.length > 0 && cards.some((c) => c.id === 'FERAL_CAT') && !isCatLikeCardId(baseId)) {
      return { ok: false, error: 'Mèo Hoang chỉ ghép cùng được với các lá Mèo Thường!' };
    }
    if (baseId === 'EXPLODING_KITTEN' || baseId === 'STREAKING_KITTEN') {
      return { ok: false, error: 'Không thể đánh combo bằng lá này.' };
    }
    return {
      ok: true,
      mode: cards.length === 2 ? 'COMBO_2' : 'COMBO_3',
      cards,
      indices,
      baseId,
    };
  }

  if (cards.length === 5) {
    const nonWild = cards.filter((c) => c.id !== 'FERAL_CAT');
    const uniqueNonWildIds = new Set(nonWild.map((c) => c.id));
    if (uniqueNonWildIds.size !== nonWild.length) {
      return { ok: false, error: 'Combo 5 lá yêu cầu các lá (ngoài Mèo Hoang) phải KHÁC loại nhau.' };
    }
    return { ok: true, mode: 'COMBO_5', cards, indices };
  }

  return { ok: false, error: 'Chỉ hỗ trợ đánh 1 lá đơn, hoặc combo 2, 3, 5 lá.' };
}

function getActiveCardDefinitions(enabledExpansions = []) {
  const activeSet = new Set(normalizeExpansions(enabledExpansions));
  return EK_CARD_LIST.filter(
    (def) => def.expansion === 'core' || activeSet.has(def.expansion),
  );
}

module.exports = {
  EK_LIMITS,
  EK_TURN_TIMEOUT_OPTIONS,
  EK_PHASES,
  EK_DEFAULT_TIMERS_MS,
  EK_REACTIONS,
  EK_REACTION_COOLDOWN_MS,
  EK_EXPANSIONS,
  EK_EXPANSION_IDS,
  EK_EXPANSION_MAP,
  EK_CARDS,
  EK_CARD_LIST,
  EK_RECOMMENDATION_PRESETS,
  normalizeExpansions,
  getRecommendedSetup,
  getRecommendationTable,
  buildPlayablePoolCards,
  getBombCounts,
  evaluateExpansionSetup,
  createDefaultEKConfig,
  validateEKConfig,
  shuffle,
  buildGameSetup,
  isCatLikeCardId,
  validateComboPlay,
  getActiveCardDefinitions,
};
