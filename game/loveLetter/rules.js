'use strict';

const LL_LIMITS = Object.freeze({
  MIN: 2,
  MAX: 8,
});

const LL_DECK_MODES = Object.freeze({
  AUTO: 'AUTO',
  PREMIUM_32: 'PREMIUM_32',
});

const LL_TURN_TIMEOUT_OPTIONS = Object.freeze([60, 90, 120]);

const LL_PHASES = Object.freeze({
  LL_FIRST_PLAYER_PICK: 'LL_FIRST_PLAYER_PICK',
  LL_FIRST_PLAYER_RESULT: 'LL_FIRST_PLAYER_RESULT',
  LL_PLAY_CARD: 'LL_PLAY_CARD',
  LL_RESOLVE_CARD: 'LL_RESOLVE_CARD',
  LL_ROUND_OVER: 'LL_ROUND_OVER',
});

const LL_DEFAULT_TIMERS_MS = Object.freeze({
  FIRST_PLAYER_PICK: 90000,
  FIRST_PLAYER_RESULT: 4500,
  PLAY_CARD: 90000,
  RESOLVE_CARD: 25000,
  ROUND_OVER: 12000,
});

const LL_REACTIONS = Object.freeze({
  TRUST: 'TRUST',
  SUSPECT: 'SUSPECT',
});

const LL_REACTION_COOLDOWN_MS = 2000;

const LL_CARDS = Object.freeze({
  ASSASSIN: Object.freeze({
    id: 'ASSASSIN',
    value: 0,
    name: 'Sát Thủ',
    copies16: 0,
    copies32: 1,
    targetRule: 'NONE',
    needsGuess: false,
    shortDesc: 'Nếu bị Lính Canh nhắm, kẻ đánh Lính Canh bị loại; bạn bỏ Sát Thủ và rút lá mới.',
  }),
  JESTER: Object.freeze({
    id: 'JESTER',
    value: 0,
    name: 'Chú Hề',
    copies16: 0,
    copies32: 1,
    targetRule: 'OTHER_ONE',
    needsGuess: false,
    shortDesc: 'Đặt Dấu Chú Hề lên 1 người khác; nếu họ thắng vòng, bạn nhận +1 Trái Tim.',
  }),
  GUARD: Object.freeze({
    id: 'GUARD',
    value: 1,
    name: 'Lính Canh',
    copies16: 5,
    copies32: 8,
    targetRule: 'OTHER_ONE',
    needsGuess: true,
    shortDesc: 'Chọn 1 người khác và đoán số (≠ 1). Đoán đúng, họ bị loại khỏi vòng.',
  }),
  PRIEST: Object.freeze({
    id: 'PRIEST',
    value: 2,
    name: 'Linh Mục',
    copies16: 2,
    copies32: 2,
    targetRule: 'OTHER_ONE',
    needsGuess: false,
    shortDesc: 'Chọn 1 người khác và bí mật xem lá bài trên tay họ.',
  }),
  CARDINAL: Object.freeze({
    id: 'CARDINAL',
    value: 2,
    name: 'Hồng Y',
    copies16: 0,
    copies32: 2,
    targetRule: 'TWO_ANY',
    needsGuess: false,
    shortDesc: 'Chọn 2 người (có thể gồm mình) tráo bài, rồi xem bài mới của 1 trong 2 người.',
  }),
  BARON: Object.freeze({
    id: 'BARON',
    value: 3,
    name: 'Nam Tước',
    copies16: 2,
    copies32: 2,
    targetRule: 'OTHER_ONE',
    needsGuess: false,
    shortDesc: 'Bí mật so bài với 1 người khác; người có số nhỏ hơn bị loại.',
  }),
  BARONESS: Object.freeze({
    id: 'BARONESS',
    value: 3,
    name: 'Nữ Nam Tước',
    copies16: 0,
    copies32: 2,
    targetRule: 'ONE_OR_TWO_OTHERS',
    needsGuess: false,
    shortDesc: 'Chọn 1 hoặc 2 người chơi khác và bí mật xem lá bài trên tay họ.',
  }),
  HANDMAID: Object.freeze({
    id: 'HANDMAID',
    value: 4,
    name: 'Hầu Gái',
    copies16: 2,
    copies32: 2,
    targetRule: 'NONE',
    needsGuess: false,
    shortDesc: 'Miễn nhiễm mọi hiệu ứng chọn mục tiêu cho đến đầu lượt tiếp theo của bạn.',
  }),
  SYCOPHANT: Object.freeze({
    id: 'SYCOPHANT',
    value: 4,
    name: 'Kẻ Nịnh Bợ',
    copies16: 0,
    copies32: 2,
    targetRule: 'ANY_ONE',
    needsGuess: false,
    shortDesc: 'Chọn 1 người: lá kế tiếp có chọn mục tiêu bắt buộc phải nhắm vào người này.',
  }),
  PRINCE: Object.freeze({
    id: 'PRINCE',
    value: 5,
    name: 'Hoàng Tử',
    copies16: 2,
    copies32: 2,
    targetRule: 'ANY_ONE',
    needsGuess: false,
    shortDesc: 'Chọn 1 người (có thể là mình) bỏ bài trên tay và rút 1 lá mới.',
  }),
  COUNT: Object.freeze({
    id: 'COUNT',
    value: 5,
    name: 'Bá Tước',
    copies16: 0,
    copies32: 2,
    targetRule: 'NONE',
    needsGuess: false,
    shortDesc: 'Mỗi lá Bá Tước trong chồng bài đã bỏ cộng +1 điểm khi so bài cuối vòng.',
  }),
  KING: Object.freeze({
    id: 'KING',
    value: 6,
    name: 'Nhà Vua',
    copies16: 1,
    copies32: 1,
    targetRule: 'OTHER_ONE',
    needsGuess: false,
    shortDesc: 'Chọn 1 người chơi khác và đổi lá bài trên tay với họ.',
  }),
  CONSTABLE: Object.freeze({
    id: 'CONSTABLE',
    value: 6,
    name: 'Cảnh Sát Trưởng',
    copies16: 0,
    copies32: 1,
    targetRule: 'NONE',
    needsGuess: false,
    shortDesc: 'Nếu đã nằm trong chồng bài bỏ khi bạn bị loại, bạn nhận ngay +1 Trái Tim.',
  }),
  COUNTESS: Object.freeze({
    id: 'COUNTESS',
    value: 7,
    name: 'Nữ Bá Tước',
    copies16: 1,
    copies32: 1,
    targetRule: 'NONE',
    needsGuess: false,
    shortDesc: 'Bắt buộc phải đánh nếu trên tay cầm cùng Nhà Vua (6) hoặc Hoàng Tử (5).',
  }),
  DOWAGER_QUEEN: Object.freeze({
    id: 'DOWAGER_QUEEN',
    value: 7,
    name: 'Thái Hậu',
    copies16: 0,
    copies32: 1,
    targetRule: 'OTHER_ONE',
    needsGuess: false,
    shortDesc: 'Bí mật so bài với 1 người khác; người có số cao hơn bị loại.',
  }),
  PRINCESS: Object.freeze({
    id: 'PRINCESS',
    value: 8,
    name: 'Công Chúa',
    copies16: 1,
    copies32: 1,
    targetRule: 'NONE',
    needsGuess: false,
    shortDesc: 'Nếu đánh hoặc bị ép bỏ lá này, bạn bị loại ngay. Cuối vòng thắng Giám Mục (9).',
  }),
  BISHOP: Object.freeze({
    id: 'BISHOP',
    value: 9,
    name: 'Giám Mục',
    copies16: 0,
    copies32: 1,
    targetRule: 'OTHER_ONE',
    needsGuess: true,
    shortDesc: 'Đoán số trên tay 1 người khác (≠ 1). Đúng: +1 Tim, họ chọn giữ hoặc đổi bài.',
  }),
});

const LL_CARD_LIST = Object.freeze(
  Object.values(LL_CARDS).sort((a, b) => a.value - b.value || a.id.localeCompare(b.id)),
);

function getTargetTokens(playerCount) {
  if (playerCount <= 2) return 7;
  if (playerCount === 3) return 5;
  return 4;
}

function getEffectiveDeckSize(playerCount, deckMode) {
  if (Number(playerCount) >= 5) return 32;
  return deckMode === LL_DECK_MODES.PREMIUM_32 ? 32 : 16;
}

function shuffle(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function createDeck(deckSize = 16) {
  const is32 = Number(deckSize) === 32;
  const cards = [];
  let seq = 1;
  for (const def of LL_CARD_LIST) {
    const count = is32 ? def.copies32 : def.copies16;
    for (let i = 0; i < count; i += 1) {
      cards.push({
        uid: `ll-${def.id.toLowerCase()}-${seq}`,
        id: def.id,
        value: def.value,
        name: def.name,
      });
      seq += 1;
    }
  }
  return shuffle(cards);
}

function createDefaultLLConfig() {
  return {
    deckMode: LL_DECK_MODES.AUTO,
    turnTimeoutSec: 90,
  };
}

function validateLLConfig(patch, playerCount = 2) {
  const next = createDefaultLLConfig();
  if (patch && typeof patch === 'object') {
    if (patch.deckMode !== undefined) {
      if (patch.deckMode !== LL_DECK_MODES.AUTO && patch.deckMode !== LL_DECK_MODES.PREMIUM_32) {
        return { ok: false, error: 'Chế độ bộ bài Love Letter không hợp lệ.' };
      }
      next.deckMode = patch.deckMode;
    }
    if (patch.turnTimeoutSec !== undefined) {
      const sec = Number(patch.turnTimeoutSec);
      if (!LL_TURN_TIMEOUT_OPTIONS.includes(sec)) {
        return { ok: false, error: 'Thời gian mỗi lượt phải là 60, 90 hoặc 120 giây.' };
      }
      next.turnTimeoutSec = sec;
    }
  }
  if (Number(playerCount) >= 5 && next.deckMode === LL_DECK_MODES.AUTO) {
    next.deckMode = LL_DECK_MODES.AUTO;
  }
  return { ok: true, config: next };
}

function mustDiscardCountess(hand) {
  if (!Array.isArray(hand) || hand.length < 2) return false;
  const hasCountess = hand.some((c) => c && c.id === 'COUNTESS');
  if (!hasCountess) return false;
  return hand.some((c) => c && (c.id === 'KING' || c.id === 'PRINCE'));
}

function getValidGuessValues(deckSize = 16) {
  return Number(deckSize) === 32 ? [0, 2, 3, 4, 5, 6, 7, 8, 9] : [2, 3, 4, 5, 6, 7, 8];
}

function getLegalTargetsForCard(cardId, actorId, players, sycophantTargetId = null) {
  const def = LL_CARDS[cardId];
  const mode = def ? def.targetRule : 'NONE';
  if (mode === 'NONE') {
    return {
      mode: 'NONE',
      eligibleIds: [],
      forcedTargetId: null,
      canPlayWithNoTarget: true,
    };
  }

  const list = Array.isArray(players) ? players : [];
  const otherUnprotected = list
    .filter((p) => p.alive && p.id !== actorId && !p.protected)
    .map((p) => p.id);
  const anySelectable = list
    .filter((p) => p.alive && (p.id === actorId || !p.protected))
    .map((p) => p.id);

  let eligibleIds = [];
  let canPlayWithNoTarget = false;

  if (mode === 'OTHER_ONE' || mode === 'ONE_OR_TWO_OTHERS') {
    eligibleIds = otherUnprotected;
    canPlayWithNoTarget = eligibleIds.length === 0;
  } else if (mode === 'ANY_ONE') {
    eligibleIds = anySelectable;
    canPlayWithNoTarget = eligibleIds.length === 0;
  } else if (mode === 'TWO_ANY') {
    eligibleIds = anySelectable;
    canPlayWithNoTarget = eligibleIds.length < 2;
  }

  const forcedTargetId =
    sycophantTargetId && !canPlayWithNoTarget && eligibleIds.includes(sycophantTargetId)
      ? sycophantTargetId
      : null;

  return {
    mode,
    eligibleIds,
    forcedTargetId,
    canPlayWithNoTarget,
  };
}

function resolveShowdownWinners(survivors) {
  const list = Array.isArray(survivors) ? survivors : [];
  if (list.length === 0) {
    return { winners: [], scores: [] };
  }

  const scores = list.map((s) => {
    const handCard = Array.isArray(s.hand) && s.hand[0] ? s.hand[0] : null;
    const baseValue = handCard ? handCard.value : 0;
    const discards = Array.isArray(s.discards) ? s.discards : [];
    const countBonus = discards.filter((c) => c && c.id === 'COUNT').length;
    const effectiveValue = baseValue + countBonus;
    const discardSum = discards.reduce((sum, c) => sum + (c ? c.value : 0), 0);
    return {
      playerId: s.id,
      cardId: handCard ? handCard.id : null,
      baseValue,
      countBonus,
      effectiveValue,
      discardSum,
      isPrincess: Boolean(handCard && handCard.id === 'PRINCESS'),
      isBishop: Boolean(handCard && handCard.id === 'BISHOP'),
      raw: s,
    };
  });

  const princessScores = scores.filter((sc) => sc.isPrincess).map((sc) => sc.effectiveValue);
  const hasPrincess = princessScores.length > 0;
  const maxPrincessScore = hasPrincess ? Math.max(...princessScores) : -1;

  for (const sc of scores) {
    sc.rankValue = hasPrincess && sc.isBishop ? maxPrincessScore - 0.5 : sc.effectiveValue;
  }

  const maxRank = Math.max(...scores.map((sc) => sc.rankValue));
  const topByRank = scores.filter((sc) => sc.rankValue === maxRank);
  const maxDiscardSum = Math.max(...topByRank.map((sc) => sc.discardSum));
  const topWinners = topByRank.filter((sc) => sc.discardSum === maxDiscardSum);

  return {
    winners: topWinners.map((sc) => sc.raw),
    scores: scores.map(({ raw: _raw, isPrincess: _ip, isBishop: _ib, rankValue: _rv, ...rest }) => rest),
  };
}

module.exports = {
  LL_LIMITS,
  LL_DECK_MODES,
  LL_TURN_TIMEOUT_OPTIONS,
  LL_PHASES,
  LL_DEFAULT_TIMERS_MS,
  LL_REACTIONS,
  LL_REACTION_COOLDOWN_MS,
  LL_CARDS,
  LL_CARD_LIST,
  getTargetTokens,
  getEffectiveDeckSize,
  createDeck,
  createDefaultLLConfig,
  validateLLConfig,
  mustDiscardCountess,
  getValidGuessValues,
  getLegalTargetsForCard,
  resolveShowdownWinners,
};
