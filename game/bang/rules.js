'use strict';

const BANG_LIMITS = {
  MIN: 4,
  MAX: 7,
};

const BANG_PHASES = {
  LOBBY: 'LOBBY',
  BANG_CHAR_SELECT: 'BANG_CHAR_SELECT',
  BANG_DRAW_CHOICE: 'BANG_DRAW_CHOICE',
  BANG_PLAY: 'BANG_PLAY',
  BANG_REACT: 'BANG_REACT',
  BANG_DISCARD: 'BANG_DISCARD',
  GAME_OVER: 'GAME_OVER',
};

const BANG_PHASE_DURATIONS_MS = {
  BANG_CHAR_SELECT: 35000,
  BANG_DRAW_CHOICE: 22000,
  BANG_PLAY: 60000,
  BANG_REACT: 22000,
  BANG_DISCARD: 25000,
};

const BANG_ROLES = {
  SHERIFF: {
    id: 'SHERIFF',
    name: 'Cảnh sát trưởng',
    team: 'LAW',
    icon: '⭐',
    goal: 'Tiêu diệt hết Tội phạm và Kẻ phản bội (công khai vai trò +1 Máu tối đa).',
    image: '/assets/bang/role_sheriff.svg',
  },
  DEPUTY: {
    id: 'DEPUTY',
    name: 'Cảnh sát phó',
    team: 'LAW',
    icon: '🛡️',
    goal: 'Bảo vệ Cảnh sát trưởng và tiêu diệt hết Tội phạm cùng Kẻ phản bội.',
    image: '/assets/bang/role_deputy.svg',
  },
  OUTLAW: {
    id: 'OUTLAW',
    name: 'Tội phạm',
    team: 'OUTLAW',
    icon: '💀',
    goal: 'Hạ gục Cảnh sát trưởng (kể cả khi chỉ còn Kẻ phản bội sống chung nếu Cảnh sát trưởng chết).',
    image: '/assets/bang/role_outlaw.svg',
  },
  RENEGADE: {
    id: 'RENEGADE',
    name: 'Kẻ phản bội',
    team: 'RENEGADE',
    icon: '🎭',
    goal: 'Là người duy nhất sống sót cuối cùng (giết hết Tội phạm & Cảnh sát phó trước rồi mới hạ Cảnh sát trưởng).',
    image: '/assets/bang/role_renegade.svg',
  },
};

const BANG_ROLE_DISTRIBUTION = {
  4: ['SHERIFF', 'OUTLAW', 'OUTLAW', 'RENEGADE'],
  5: ['SHERIFF', 'DEPUTY', 'OUTLAW', 'OUTLAW', 'RENEGADE'],
  6: ['SHERIFF', 'DEPUTY', 'OUTLAW', 'OUTLAW', 'OUTLAW', 'RENEGADE'],
  7: ['SHERIFF', 'DEPUTY', 'DEPUTY', 'OUTLAW', 'OUTLAW', 'OUTLAW', 'RENEGADE'],
};

const BANG_RULE_MODES = {
  classic: {
    id: 'classic',
    name: 'Chuẩn (Truyền thống)',
    summary:
      'Rút 2 lá/lượt • Tối đa 1 BANG!/lượt • Bia không dùng được khi chỉ còn 2 người • Thưởng hạ Tội phạm: +3 lá.',
    drawCount: 2,
    maxBangsPerTurn: 1,
    beerAtTwoPlayers: false,
    outlawKillHeal: false,
    houseExchangeEnabled: false,
  },
  house: {
    id: 'house',
    name: 'Luật Nhà (Cao Bồi Máu Lửa)',
    summary:
      'Rút 3 lá/lượt • Tối đa 2 BANG!/lượt • Bia vẫn cứu & hồi máu khi còn 2 người • Hạ Tội phạm: +3 lá & +1 Máu • Đổi bài 2→1 một lần/lượt.',
    drawCount: 3,
    maxBangsPerTurn: 2,
    beerAtTwoPlayers: true,
    outlawKillHeal: true,
    houseExchangeEnabled: true,
  },
};

const BANG_CHARACTERS = {
  BART_CASSIDY: {
    id: 'BART_CASSIDY',
    name: 'Bart Cassidy',
    hp: 4,
    shortDesc: 'Mỗi khi mất 1 Máu (do bất kỳ nguồn nào), rút ngay 1 lá bài từ bộ bài.',
    image: '/assets/bang/char_bart_cassidy.svg',
  },
  BLACK_JACK: {
    id: 'BLACK_JACK',
    name: 'Black Jack',
    hp: 4,
    shortDesc: 'Lật công khai lá bài thứ 2 khi rút đầu lượt: nếu là ♥ hoặc ♦, rút thêm 1 lá nữa.',
    image: '/assets/bang/char_black_jack.svg',
  },
  CALAMITY_JANET: {
    id: 'CALAMITY_JANET',
    name: 'Calamity Janet',
    hp: 4,
    shortDesc: 'Được dùng lá BANG! thay cho Trượt (Missed!) và ngược lại (kể cả Đấu tay đôi & Da đỏ).',
    image: '/assets/bang/char_calamity_janet.svg',
  },
  EL_GRINGO: {
    id: 'EL_GRINGO',
    name: 'El Gringo',
    hp: 3,
    shortDesc: 'Mỗi khi bị người chơi khác gây sát thương, rút ngẫu nhiên 1 lá trên tay kẻ tấn công.',
    image: '/assets/bang/char_el_gringo.svg',
  },
  JESSE_JONES: {
    id: 'JESSE_JONES',
    name: 'Jesse Jones',
    hp: 4,
    shortDesc: 'Đầu lượt được chọn rút lá đầu tiên ngẫu nhiên từ tay 1 người chơi khác thay vì từ bộ bài.',
    image: '/assets/bang/char_jesse_jones.svg',
  },
  JOURDONNAIS: {
    id: 'JOURDONNAIS',
    name: 'Jourdonnais',
    hp: 4,
    shortDesc: 'Luôn có hiệu ứng Thùng Rượu bẩm sinh (cộng dồn nếu trang bị thêm Thùng Rượu).',
    image: '/assets/bang/char_jourdonnais.svg',
  },
  KIT_CARLSON: {
    id: 'KIT_CARLSON',
    name: 'Kit Carlson',
    hp: 4,
    shortDesc: 'Đầu lượt xem nhiều hơn 1 lá từ đầu bộ bài, chọn giữ phần rút của mình và trả 1 lá lại đầu bộ bài.',
    image: '/assets/bang/char_kit_carlson.svg',
  },
  LUCKY_DUKE: {
    id: 'LUCKY_DUKE',
    name: 'Lucky Duke',
    hp: 4,
    shortDesc: 'Mỗi khi phải rút Phán xét (Thùng Rượu, Nhà Tù, Thuốc Nổ), lật 2 lá và chọn 1 lá làm kết quả.',
    image: '/assets/bang/char_lucky_duke.svg',
  },
  PAUL_REGRET: {
    id: 'PAUL_REGRET',
    name: 'Paul Regret',
    hp: 3,
    shortDesc: 'Mọi người chơi khác luôn nhìn bạn ở khoảng cách xa thêm +1 (cộng dồn với Ngựa Mustang).',
    image: '/assets/bang/char_paul_regret.svg',
  },
  PEDRO_RAMIREZ: {
    id: 'PEDRO_RAMIREZ',
    name: 'Pedro Ramirez',
    hp: 4,
    shortDesc: 'Đầu lượt được chọn lấy lá đầu tiên từ Chồng bỏ thay vì từ bộ bài.',
    image: '/assets/bang/char_pedro_ramirez.svg',
  },
  ROSE_DOOLAN: {
    id: 'ROSE_DOOLAN',
    name: 'Rose Doolan',
    hp: 4,
    shortDesc: 'Bạn luôn nhìn mọi người chơi khác ở khoảng cách gần hơn -1 (cộng dồn với Ống nhòm).',
    image: '/assets/bang/char_rose_doolan.svg',
  },
  SID_KETCHUM: {
    id: 'SID_KETCHUM',
    name: 'Sid Ketchum',
    hp: 4,
    shortDesc: 'Trong lượt của mình, có thể bỏ 2 lá trên tay để hồi +1 Máu (không vượt máu tối đa).',
    image: '/assets/bang/char_sid_ketchum.svg',
  },
  SLAB_THE_KILLER: {
    id: 'SLAB_THE_KILLER',
    name: 'Slab the Killer',
    hp: 4,
    shortDesc: 'Mục tiêu cần tới 2 lá Trượt (hoặc 2 lần né ♥ Thùng Rượu) để tránh 1 lá BANG! của bạn.',
    image: '/assets/bang/char_slab_the_killer.svg',
  },
  SUZY_LAFAYETTE: {
    id: 'SUZY_LAFAYETTE',
    name: 'Suzy Lafayette',
    hp: 4,
    shortDesc: 'Ngay khi trên tay hết sạch bài, lập tức rút thêm 1 lá từ bộ bài.',
    image: '/assets/bang/char_suzy_lafayette.svg',
  },
  VULTURE_SAM: {
    id: 'VULTURE_SAM',
    name: 'Vulture Sam',
    hp: 4,
    shortDesc: 'Mỗi khi có người bị loại khỏi cuộc chơi, lập tức thu toàn bộ bài trên tay & trang bị của họ.',
    image: '/assets/bang/char_vulture_sam.svg',
  },
  WILLY_THE_KID: {
    id: 'WILLY_THE_KID',
    name: 'Willy the Kid',
    hp: 4,
    shortDesc: 'Được đánh không giới hạn số lá BANG! trong mỗi lượt của mình.',
    image: '/assets/bang/char_willy_the_kid.svg',
  },
};

const BANG_CARDS = {
  // 12 Brown Cards (63 total)
  BANG: {
    id: 'BANG',
    name: 'BANG!',
    color: 'brown',
    copies: 25,
    isWeapon: false,
    range: null,
    unlimitedBang: false,
    needsTarget: true,
    targetRule: 'OTHER_IN_RANGE',
    shortDesc: 'Bắn 1 người chơi trong tầm súng. Họ phải dùng Trượt (hoặc Thùng Rượu) để né, nếu không mất 1 Máu.',
    image: '/assets/bang/bang.svg',
  },
  MISSED: {
    id: 'MISSED',
    name: 'Trượt (Missed!)',
    color: 'brown',
    copies: 12,
    isWeapon: false,
    range: null,
    unlimitedBang: false,
    needsTarget: false,
    targetRule: 'REACTION',
    shortDesc: 'Né 1 phát đạn BANG! hoặc Gatling. (Calamity Janet có thể dùng như BANG! trong lượt).',
    image: '/assets/bang/missed.svg',
  },
  BEER: {
    id: 'BEER',
    name: 'Bia (Beer)',
    color: 'brown',
    copies: 6,
    isWeapon: false,
    range: null,
    unlimitedBang: false,
    needsTarget: false,
    targetRule: 'NONE',
    shortDesc: 'Hồi +1 Máu (hoặc tự động cứu khi về 0 Máu). Luật Chuẩn: vô hiệu khi chỉ còn 2 người.',
    image: '/assets/bang/beer.svg',
  },
  PANIC: {
    id: 'PANIC',
    name: 'Hoảng loạn (Panic!)',
    color: 'brown',
    copies: 4,
    isWeapon: false,
    range: null,
    unlimitedBang: false,
    needsTarget: true,
    targetRule: 'OTHER_DIST_1_WITH_CARD',
    shortDesc: 'Cướp 1 lá trên tay (ngẫu nhiên) hoặc 1 trang bị trước mặt của người ở khoảng cách ≤ 1.',
    image: '/assets/bang/panic.svg',
  },
  CAT_BALOU: {
    id: 'CAT_BALOU',
    name: 'Cat Balou',
    color: 'brown',
    copies: 4,
    isWeapon: false,
    range: null,
    unlimitedBang: false,
    needsTarget: true,
    targetRule: 'OTHER_ANY_WITH_CARD',
    shortDesc: 'Ép 1 người bất kỳ (không kể khoảng cách) bỏ 1 lá trên tay hoặc 1 trang bị trước mặt.',
    image: '/assets/bang/cat_balou.svg',
  },
  STAGECOACH: {
    id: 'STAGECOACH',
    name: 'Xe Ngựa (Stagecoach)',
    color: 'brown',
    copies: 2,
    isWeapon: false,
    range: null,
    unlimitedBang: false,
    needsTarget: false,
    targetRule: 'NONE',
    shortDesc: 'Rút ngay 2 lá bài từ bộ bài.',
    image: '/assets/bang/stagecoach.svg',
  },
  WELLS_FARGO: {
    id: 'WELLS_FARGO',
    name: 'Wells Fargo',
    color: 'brown',
    copies: 1,
    isWeapon: false,
    range: null,
    unlimitedBang: false,
    needsTarget: false,
    targetRule: 'NONE',
    shortDesc: 'Rút ngay 3 lá bài từ bộ bài.',
    image: '/assets/bang/wells_fargo.svg',
  },
  GATLING: {
    id: 'GATLING',
    name: 'Súng máy Gatling',
    color: 'brown',
    copies: 1,
    isWeapon: false,
    range: null,
    unlimitedBang: false,
    needsTarget: false,
    targetRule: 'ALL_OTHERS',
    shortDesc: 'Bắn tất cả người chơi khác (bỏ qua tầm bắn, không tính vào giới hạn BANG!/lượt).',
    image: '/assets/bang/gatling.svg',
  },
  INDIANS: {
    id: 'INDIANS',
    name: 'Tộc Da Đỏ (Indians!)',
    color: 'brown',
    copies: 2,
    isWeapon: false,
    range: null,
    unlimitedBang: false,
    needsTarget: false,
    targetRule: 'ALL_OTHERS',
    shortDesc: 'Tất cả người chơi khác phải đánh ra 1 lá BANG! (không thể né bằng Trượt/Thùng) hoặc mất 1 Máu.',
    image: '/assets/bang/indians.svg',
  },
  DUEL: {
    id: 'DUEL',
    name: 'Đấu Tay Đôi (Duel)',
    color: 'brown',
    copies: 3,
    isWeapon: false,
    range: null,
    unlimitedBang: false,
    needsTarget: true,
    targetRule: 'OTHER_ANY',
    shortDesc: 'Thách đấu 1 người bất kỳ: hai bên lần lượt đánh BANG! (bắt đầu từ nạn nhân), ai hết mất 1 Máu.',
    image: '/assets/bang/duel.svg',
  },
  GENERAL_STORE: {
    id: 'GENERAL_STORE',
    name: 'Tiệm Tạp Hóa (General Store)',
    color: 'brown',
    copies: 2,
    isWeapon: false,
    range: null,
    unlimitedBang: false,
    needsTarget: false,
    targetRule: 'ALL_ALIVE',
    shortDesc: 'Lật số lá bài bằng số người còn sống; bắt đầu từ bạn theo chiều kim đồng hồ, mỗi người chọn 1 lá.',
    image: '/assets/bang/general_store.svg',
  },
  SALOON: {
    id: 'SALOON',
    name: 'Quán Rượu (Saloon)',
    color: 'brown',
    copies: 1,
    isWeapon: false,
    range: null,
    unlimitedBang: false,
    needsTarget: false,
    targetRule: 'NONE',
    shortDesc: 'Tất cả người chơi còn sống (kể cả bạn) hồi +1 Máu (không vượt máu tối đa).',
    image: '/assets/bang/saloon.svg',
  },

  // 10 Blue Equipment Cards (17 total)
  VOLCANIC: {
    id: 'VOLCANIC',
    name: 'Volcanic (Tầm 1 • ∞)',
    color: 'blue',
    copies: 2,
    isWeapon: true,
    range: 1,
    unlimitedBang: true,
    needsTarget: false,
    targetRule: 'SELF_EQUIP',
    shortDesc: 'Súng tầm bắn 1, cho phép bắn không giới hạn lá BANG! trong lượt.',
    image: '/assets/bang/volcanic.svg',
  },
  SCHOFIELD: {
    id: 'SCHOFIELD',
    name: 'Schofield (Tầm 2)',
    color: 'blue',
    copies: 3,
    isWeapon: true,
    range: 2,
    unlimitedBang: false,
    needsTarget: false,
    targetRule: 'SELF_EQUIP',
    shortDesc: 'Súng lục nâng tầm bắn lên 2.',
    image: '/assets/bang/schofield.svg',
  },
  REMINGTON: {
    id: 'REMINGTON',
    name: 'Remington (Tầm 3)',
    color: 'blue',
    copies: 1,
    isWeapon: true,
    range: 3,
    unlimitedBang: false,
    needsTarget: false,
    targetRule: 'SELF_EQUIP',
    shortDesc: 'Súng trường nâng tầm bắn lên 3.',
    image: '/assets/bang/remington.svg',
  },
  REV_CARABINE: {
    id: 'REV_CARABINE',
    name: 'Rev. Carabine (Tầm 4)',
    color: 'blue',
    copies: 1,
    isWeapon: true,
    range: 4,
    unlimitedBang: false,
    needsTarget: false,
    targetRule: 'SELF_EQUIP',
    shortDesc: 'Súng trường nâng tầm bắn lên 4.',
    image: '/assets/bang/rev_carabine.svg',
  },
  WINCHESTER: {
    id: 'WINCHESTER',
    name: 'Winchester (Tầm 5)',
    color: 'blue',
    copies: 1,
    isWeapon: true,
    range: 5,
    unlimitedBang: false,
    needsTarget: false,
    targetRule: 'SELF_EQUIP',
    shortDesc: 'Súng trường tầm bắn xa nhất: 5.',
    image: '/assets/bang/winchester.svg',
  },
  BARREL: {
    id: 'BARREL',
    name: 'Thùng Rượu (Barrel)',
    color: 'blue',
    copies: 2,
    isWeapon: false,
    range: null,
    unlimitedBang: false,
    needsTarget: false,
    targetRule: 'SELF_EQUIP',
    shortDesc: 'Khi bị bắn BANG!/Gatling, lật phán xét 1 lá: nếu ra ♥ (Cơ) thì né được 1 phát đạn.',
    image: '/assets/bang/barrel.svg',
  },
  MUSTANG: {
    id: 'MUSTANG',
    name: 'Ngựa Mustang',
    color: 'blue',
    copies: 2,
    isWeapon: false,
    range: null,
    unlimitedBang: false,
    needsTarget: false,
    targetRule: 'SELF_EQUIP',
    shortDesc: 'Người khác luôn nhìn bạn ở khoảng cách xa thêm +1.',
    image: '/assets/bang/mustang.svg',
  },
  SCOPE: {
    id: 'SCOPE',
    name: 'Ống Nhòm (Scope)',
    color: 'blue',
    copies: 1,
    isWeapon: false,
    range: null,
    unlimitedBang: false,
    needsTarget: false,
    targetRule: 'SELF_EQUIP',
    shortDesc: 'Bạn luôn nhìn tất cả người chơi khác ở khoảng cách gần hơn -1.',
    image: '/assets/bang/scope.svg',
  },
  JAIL: {
    id: 'JAIL',
    name: 'Nhà Tù (Jail)',
    color: 'blue',
    copies: 3,
    isWeapon: false,
    range: null,
    unlimitedBang: false,
    needsTarget: true,
    targetRule: 'OTHER_NON_SHERIFF_NO_JAIL',
    shortDesc: 'Đặt trước mặt 1 người (trừ Cảnh sát trưởng). Đầu lượt họ phải rút ra ♥ mới thoát, không thì mất lượt.',
    image: '/assets/bang/jail.svg',
  },
  DYNAMITE: {
    id: 'DYNAMITE',
    name: 'Thuốc Nổ (Dynamite)',
    color: 'blue',
    copies: 1,
    isWeapon: false,
    range: null,
    unlimitedBang: false,
    needsTarget: false,
    targetRule: 'SELF_EQUIP',
    shortDesc: 'Đặt trước mặt mình. Đầu lượt rút ra 2–9 ♠ → nổ mất 3 Máu! Không nổ thì chuyền theo chiều kim đồng hồ.',
    image: '/assets/bang/dynamite.svg',
  },
};

const SUITS = ['S', 'H', 'D', 'C'];
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const DYNAMITE_RANKS = new Set(['2', '3', '4', '5', '6', '7', '8', '9']);

function shuffleArray(arr, rng = Math.random) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function buildStandardDeck(rng = Math.random) {
  const deck = [];
  let idx = 0;
  for (const def of Object.values(BANG_CARDS)) {
    for (let c = 0; c < def.copies; c += 1) {
      const suit = SUITS[idx % SUITS.length];
      const rank = RANKS[Math.floor(idx / SUITS.length) % RANKS.length];
      idx += 1;
      deck.push({
        uid: `bg_${idx}`,
        cardId: def.id,
        suit,
        rank,
      });
    }
  }
  return shuffleArray(deck, rng);
}

function isHeart(card) {
  return Boolean(card && card.suit === 'H');
}

function isRedSuit(card) {
  return Boolean(card && (card.suit === 'H' || card.suit === 'D'));
}

function isDynamiteExplosion(card) {
  return Boolean(card && card.suit === 'S' && DYNAMITE_RANKS.has(card.rank));
}

function getWeaponRange(ps) {
  if (!ps || !Array.isArray(ps.equipment)) return 1;
  const weapon = ps.equipment.find((c) => BANG_CARDS[c.cardId]?.isWeapon);
  return weapon ? BANG_CARDS[weapon.cardId].range : 1;
}

function hasUnlimitedBang(ps, useCharacters = true) {
  if (!ps) return false;
  if (useCharacters && ps.characterId === 'WILLY_THE_KID') return true;
  return Array.isArray(ps.equipment) && ps.equipment.some((c) => BANG_CARDS[c.cardId]?.unlimitedBang);
}

function computeEffectiveDistance(aliveOrder, playerStates, fromId, toId, useCharacters = true) {
  if (!Array.isArray(aliveOrder) || aliveOrder.length === 0) return 99;
  if (fromId === toId) return 0;
  const fromIdx = aliveOrder.indexOf(fromId);
  const toIdx = aliveOrder.indexOf(toId);
  if (fromIdx === -1 || toIdx === -1) return 99;

  const n = aliveOrder.length;
  const cw = (toIdx - fromIdx + n) % n;
  const ccw = (fromIdx - toIdx + n) % n;
  let dist = Math.min(cw, ccw);

  const attacker = playerStates[fromId];
  const target = playerStates[toId];

  if (target) {
    if (Array.isArray(target.equipment) && target.equipment.some((c) => c.cardId === 'MUSTANG')) {
      dist += 1;
    }
    if (useCharacters && target.characterId === 'PAUL_REGRET') {
      dist += 1;
    }
  }

  if (attacker) {
    if (Array.isArray(attacker.equipment) && attacker.equipment.some((c) => c.cardId === 'SCOPE')) {
      dist -= 1;
    }
    if (useCharacters && attacker.characterId === 'ROSE_DOOLAN') {
      dist -= 1;
    }
  }

  return Math.max(1, dist);
}

function createDefaultBangConfig() {
  return {
    ruleMode: 'classic',
    useCharacters: true,
    turnTimeSec: 60,
  };
}

function validateBangConfig(cfg) {
  const mode = cfg?.ruleMode === 'house' ? 'house' : 'classic';
  const useCharacters = cfg?.useCharacters !== undefined ? Boolean(cfg.useCharacters) : true;
  const turnTimeSec = [45, 60, 90].includes(Number(cfg?.turnTimeSec)) ? Number(cfg.turnTimeSec) : 60;
  return {
    ok: true,
    config: {
      ruleMode: mode,
      useCharacters,
      turnTimeSec,
    },
  };
}

module.exports = {
  BANG_LIMITS,
  BANG_PHASES,
  BANG_PHASE_DURATIONS_MS,
  BANG_ROLES,
  BANG_ROLE_DISTRIBUTION,
  BANG_RULE_MODES,
  BANG_CHARACTERS,
  BANG_CARDS,
  SUITS,
  RANKS,
  shuffleArray,
  buildStandardDeck,
  isHeart,
  isRedSuit,
  isDynamiteExplosion,
  getWeaponRange,
  hasUnlimitedBang,
  computeEffectiveDistance,
  createDefaultBangConfig,
  validateBangConfig,
};
