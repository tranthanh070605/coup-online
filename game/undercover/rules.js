'use strict';

const { normalizeVietnamese, getCandidatePairs, resolveSelectedTopicIds } = require('./words');

const UC_LIMITS = {
  MIN: 3,
  MAX: 10,
};

const UC_ROLES = {
  CIVILIAN: {
    id: 'CIVILIAN',
    name: 'Dân thường',
    icon: '🧑',
    team: 'CIVILIAN',
    description: 'Nhận từ khóa A. Mô tả khéo để tìm đồng đội nhưng đừng lộ quá rõ cho Gián điệp & Thám tử.',
  },
  SPY: {
    id: 'SPY',
    name: 'Gián điệp',
    icon: '🕵️',
    team: 'SPY',
    description: 'Nhận từ khóa B gần nghĩa với Dân thường. Nghe gợi ý, hòa nhập và sống sót tới cuối!',
  },
  DETECTIVE: {
    id: 'DETECTIVE',
    name: 'Thám tử',
    icon: '⬜',
    team: 'DETECTIVE',
    description: 'Biết mình là Thám tử; nhận Trường từ vựng gợi ý hoặc Từ khóa trắng (tùy chế độ). Diễn khéo và đoán ra từ khóa Dân thường!',
  },
};

const UC_CLUE_MODES = {
  SEQUENTIAL: 'sequential',
  SIMULTANEOUS: 'simultaneous',
};

const UC_DETECTIVE_MODES = {
  HINT: 'hint',
  BLANK: 'blank',
};

const UC_PHASES = {
  UC_WORD_REVEAL: 'UC_WORD_REVEAL',
  UC_CLUE_TURN: 'UC_CLUE_TURN',
  UC_CLUE_SIMUL: 'UC_CLUE_SIMUL',
  UC_VOTING: 'UC_VOTING',
  UC_DETECTIVE_GUESS: 'UC_DETECTIVE_GUESS',
  UC_DETECTIVE_JUDGE: 'UC_DETECTIVE_JUDGE',
  GAME_OVER: 'GAME_OVER',
};

const UC_PHASE_DURATIONS_MS = {
  UC_WORD_REVEAL: 12000,
  UC_CLUE_TURN: 45000,
  UC_CLUE_SIMUL: 45000,
  UC_VOTING: 90000,
  UC_DETECTIVE_GUESS: 30000,
  UC_DETECTIVE_JUDGE: 20000,
};

const UC_ALLOWED_CLUE_SECONDS = [30, 45, 60];
const UC_ALLOWED_VOTE_SECONDS = [60, 90, 120];

function getRecommendedRoleCounts(playerCount) {
  const n = Math.max(UC_LIMITS.MIN, Math.min(UC_LIMITS.MAX, Number(playerCount) || UC_LIMITS.MIN));
  let spies = 1;
  let detectives = 1;
  if (n <= 3) {
    spies = 1;
    detectives = 0;
  } else if (n <= 6) {
    spies = 1;
    detectives = 1;
  } else if (n <= 9) {
    spies = 2;
    detectives = 1;
  } else {
    spies = 2;
    detectives = 2;
  }
  return {
    spies,
    detectives,
    civilians: n - spies - detectives,
  };
}

function createDefaultUCConfig() {
  const rec = getRecommendedRoleCounts(4);
  return {
    roleMode: 'recommended',
    spies: rec.spies,
    detectives: rec.detectives,
    detectiveMode: UC_DETECTIVE_MODES.HINT,
    clueMode: UC_CLUE_MODES.SEQUENTIAL,
    clueDurationSec: 45,
    voteDurationSec: 90,
    topics: ['all'],
    revealRoleOnElim: true,
  };
}

function validateUCConfig(config, playerCount) {
  const n = Number(playerCount) || 0;
  if (n < UC_LIMITS.MIN || n > UC_LIMITS.MAX) {
    return {
      ok: false,
      error: `Ai Là Gián Điệp cần từ ${UC_LIMITS.MIN} đến ${UC_LIMITS.MAX} người chơi.`,
    };
  }

  const spies = Number(config?.spies);
  const detectives = Number(config?.detectives);
  if (!Number.isInteger(spies) || spies < 0 || spies > 3) {
    return { ok: false, error: 'Số Gián điệp phải từ 0 đến 3.' };
  }
  if (!Number.isInteger(detectives) || detectives < 0 || detectives > 2) {
    return { ok: false, error: 'Số Thám tử (từ khóa trắng) phải từ 0 đến 2.' };
  }
  if (spies + detectives < 1) {
    return { ok: false, error: 'Phải có ít nhất 1 Gián điệp hoặc 1 Thám tử.' };
  }

  const civilians = n - spies - detectives;
  if (civilians < 2) {
    return { ok: false, error: 'Cần ít nhất 2 Dân thường để từ khóa A có nghĩa.' };
  }
  if (civilians <= spies) {
    return { ok: false, error: 'Số Dân thường phải nhiều hơn số Gián điệp.' };
  }

  const resolvedTopics = resolveSelectedTopicIds(config?.topics);
  const pairs = getCandidatePairs(resolvedTopics);
  if (pairs.length === 0) {
    return { ok: false, error: 'Vui lòng chọn ít nhất 1 chủ đề từ khóa hợp lệ.' };
  }

  return {
    ok: true,
    civilians,
    spies,
    detectives,
    pairCount: pairs.length,
  };
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractWordVariants(word) {
  if (typeof word !== 'string') return [];
  const variants = new Set();
  const full = normalizeVietnamese(word);
  if (full) variants.add(full);

  const parenMatch = word.match(/^(.*?)\((.*?)\)/);
  if (parenMatch) {
    const before = normalizeVietnamese(parenMatch[1]);
    const inside = normalizeVietnamese(parenMatch[2]);
    if (before && before.length >= 2) variants.add(before);
    if (inside && inside.length >= 2) variants.add(inside);
  }
  return Array.from(variants);
}

function isWordLeakedInClue(clueText, secretWord) {
  if (!secretWord) return false;
  const normClue = normalizeVietnamese(clueText);
  if (!normClue) return false;

  const variants = extractWordVariants(secretWord);
  for (const v of variants) {
    if (normClue === v) return true;
    const re = new RegExp(`(?:^|\\s)${escapeRegExp(v)}(?:$|\\s)`, 'i');
    if (re.test(normClue)) return true;
  }
  return false;
}

function evaluateDetectiveGuess(guessText, civilianWord) {
  const normGuess = normalizeVietnamese(guessText);
  if (!normGuess) return 'EMPTY';
  const variants = extractWordVariants(civilianWord);
  if (variants.includes(normGuess)) {
    return 'EXACT_MATCH';
  }
  return 'NEEDS_JUDGE';
}

module.exports = {
  UC_LIMITS,
  UC_ROLES,
  UC_CLUE_MODES,
  UC_DETECTIVE_MODES,
  UC_PHASES,
  UC_PHASE_DURATIONS_MS,
  UC_ALLOWED_CLUE_SECONDS,
  UC_ALLOWED_VOTE_SECONDS,
  getRecommendedRoleCounts,
  createDefaultUCConfig,
  validateUCConfig,
  isWordLeakedInClue,
  evaluateDetectiveGuess,
};
