'use strict';

const { CN_TOPICS, CN_LEVELS, normalizeText, resolveTopicIds } = require('./words');

const CN_LIMITS = {
  MIN: 4,
  MAX: 8,
};

const CN_TEAMS = {
  RED: 'RED',
  BLUE: 'BLUE',
};

const CN_ROLES = {
  SPYMASTER: 'SPYMASTER',
  OPERATIVE: 'OPERATIVE',
};

const CN_CARD_TYPES = {
  RED: 'RED',
  BLUE: 'BLUE',
  NEUTRAL: 'NEUTRAL',
  ASSASSIN: 'ASSASSIN',
};

const CN_CARD_ART = {
  RED: ['red-agent-1.webp', 'red-agent-2.webp', 'red-agent-3.webp'],
  BLUE: ['blue-agent-1.webp', 'blue-agent-2.webp', 'blue-agent-3.webp'],
  NEUTRAL: ['bystander-1.webp', 'bystander-2.webp'],
  ASSASSIN: ['assassin.webp'],
};

const CN_LANGUAGE_MODES = {
  BILINGUAL: 'bilingual',
  MIXED: 'mixed',
  VI: 'vi',
};

const CN_MEANING_ASSISTS = {
  SHOW: 'show',
  PEEK: 'peek',
  OFF: 'off',
};

const CN_PHASES = {
  LOBBY: 'LOBBY',
  CN_CLUE: 'CN_CLUE',
  CN_GUESS: 'CN_GUESS',
  GAME_OVER: 'GAME_OVER',
};

const CN_PHASE_DURATIONS_MS = {
  CN_CLUE: 90000,
  CN_GUESS: 90000,
};

const CN_BOARD_PRESETS = {
  5: { size: 5, totalCards: 25, firstTeam: 9, secondTeam: 8, neutral: 7, assassin: 1 },
  6: { size: 6, totalCards: 36, firstTeam: 12, secondTeam: 11, neutral: 11, assassin: 2 },
  7: { size: 7, totalCards: 49, firstTeam: 15, secondTeam: 14, neutral: 18, assassin: 2 },
};
const CN_ALLOWED_BOARD_SIZES = [5, 6, 7];
const CN_ALLOWED_CLUE_CHAR_LIMITS = [20, 30, 40];
const CN_ALLOWED_TIMERS = [0, 60, 90, 120, 180];
const CN_REACTIONS = ['NICE', 'THINK', 'SCARED'];

function getBoardPreset(boardSize) {
  return CN_BOARD_PRESETS[Number(boardSize)] || CN_BOARD_PRESETS[5];
}

function cleanClueText(rawWord) {
  return String(rawWord || '').normalize('NFC').trim().replace(/\s+/g, ' ');
}

const VI_CLASSIFIER_STOPWORDS = new Set([
  'con',
  'cai',
  'qua',
  'chiec',
  'ngon',
  'cay',
  'nguoi',
  'mau',
  'su',
  'dieu',
  'mon',
  'khu',
]);

function createDefaultCNConfig() {
  return {
    boardSize: 5,
    clueCharLimit: 30,
    languageMode: CN_LANGUAGE_MODES.BILINGUAL,
    meaningAssist: CN_MEANING_ASSISTS.SHOW,
    topics: ['all'],
    level: 'all',
    clueTimerSec: 90,
    guessTimerSec: 90,
    assignments: {},
  };
}

function getCardArtUrl(color, variantIndex = 0) {
  const pool = CN_CARD_ART[color] || CN_CARD_ART.NEUTRAL;
  const idx = Math.abs(Number(variantIndex) || 0) % pool.length;
  return `/assets/codenames/${pool[idx]}`;
}

function syncTeamAssignments(players, config) {
  if (!config || typeof config !== 'object') return {};
  if (!config.assignments || typeof config.assignments !== 'object') {
    config.assignments = {};
  }

  const validIds = new Set((players || []).map((p) => p.id));
  for (const pid of Object.keys(config.assignments)) {
    if (!validIds.has(pid)) {
      delete config.assignments[pid];
    }
  }

  const countTeam = (team) =>
    (players || []).filter((p) => config.assignments[p.id]?.team === team).length;

  for (const p of players || []) {
    const cur = config.assignments[p.id];
    if (!cur || (cur.team !== CN_TEAMS.RED && cur.team !== CN_TEAMS.BLUE)) {
      const redCount = countTeam(CN_TEAMS.RED);
      const blueCount = countTeam(CN_TEAMS.BLUE);
      const team = redCount <= blueCount ? CN_TEAMS.RED : CN_TEAMS.BLUE;
      config.assignments[p.id] = { team, role: CN_ROLES.OPERATIVE };
    } else if (cur.role !== CN_ROLES.SPYMASTER && cur.role !== CN_ROLES.OPERATIVE) {
      cur.role = CN_ROLES.OPERATIVE;
    }
  }

  // Đảm bảo mỗi đội có đúng 1 Đội trưởng (nếu có >= 1 người trong đội)
  for (const team of [CN_TEAMS.RED, CN_TEAMS.BLUE]) {
    const members = (players || []).filter((p) => config.assignments[p.id]?.team === team);
    if (members.length === 0) continue;
    const spymasters = members.filter((p) => config.assignments[p.id]?.role === CN_ROLES.SPYMASTER);
    if (spymasters.length === 0) {
      config.assignments[members[0].id].role = CN_ROLES.SPYMASTER;
    } else if (spymasters.length > 1) {
      for (let i = 1; i < spymasters.length; i += 1) {
        config.assignments[spymasters[i].id].role = CN_ROLES.OPERATIVE;
      }
    }
  }

  return config.assignments;
}

function randomizeTeamAssignments(players, rng = Math.random) {
  const shuffled = (players || []).slice();
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const assignments = {};
  const split = Math.ceil(shuffled.length / 2);
  const redMembers = shuffled.slice(0, split);
  const blueMembers = shuffled.slice(split);

  redMembers.forEach((p, idx) => {
    assignments[p.id] = {
      team: CN_TEAMS.RED,
      role: idx === 0 ? CN_ROLES.SPYMASTER : CN_ROLES.OPERATIVE,
    };
  });
  blueMembers.forEach((p, idx) => {
    assignments[p.id] = {
      team: CN_TEAMS.BLUE,
      role: idx === 0 ? CN_ROLES.SPYMASTER : CN_ROLES.OPERATIVE,
    };
  });

  return assignments;
}

function determineStartingTeam(redCount, blueCount, rng = Math.random) {
  if (redCount > blueCount) return CN_TEAMS.RED;
  if (blueCount > redCount) return CN_TEAMS.BLUE;
  return rng() < 0.5 ? CN_TEAMS.RED : CN_TEAMS.BLUE;
}

function validateCNConfig(playerCount, config, players = []) {
  const n = Number(playerCount) || 0;
  if (n < CN_LIMITS.MIN || n > CN_LIMITS.MAX) {
    return {
      ok: false,
      error: `Codenames cần từ ${CN_LIMITS.MIN} đến ${CN_LIMITS.MAX} người chơi (hiện có ${n}).`,
      redCount: 0,
      blueCount: 0,
      balanceNote: '',
    };
  }

  const assignments = (config && config.assignments) || {};
  const redMembers = players.filter((p) => assignments[p.id]?.team === CN_TEAMS.RED);
  const blueMembers = players.filter((p) => assignments[p.id]?.team === CN_TEAMS.BLUE);
  const redCount = redMembers.length;
  const blueCount = blueMembers.length;

  if (redCount < 2 || blueCount < 2) {
    return {
      ok: false,
      error: 'Mỗi đội Đỏ & Xanh cần ít nhất 2 người (1 Đội trưởng + 1 Điệp viên).',
      redCount,
      blueCount,
      balanceNote: '',
    };
  }

  if (Math.abs(redCount - blueCount) > 1) {
    return {
      ok: false,
      error: `Hai đội đang chênh lệch (${redCount} vs ${blueCount}). Hãy chia chênh nhau tối đa 1 người.`,
      redCount,
      blueCount,
      balanceNote: '',
    };
  }

  const redSpies = redMembers.filter((p) => assignments[p.id]?.role === CN_ROLES.SPYMASTER);
  const blueSpies = blueMembers.filter((p) => assignments[p.id]?.role === CN_ROLES.SPYMASTER);
  if (redSpies.length !== 1 || blueSpies.length !== 1) {
    return {
      ok: false,
      error: 'Mỗi đội cần đúng 1 Đội trưởng (Spymaster).',
      redCount,
      blueCount,
      balanceNote: '',
    };
  }

  const preset = getBoardPreset(config && config.boardSize);
  let balanceNote = `Bàn ${preset.size}×${preset.size} (${redCount}v${blueCount}) cân bằng — đội đi trước tìm ${preset.firstTeam} từ, đội sau ${preset.secondTeam} từ (${preset.assassin} Sát thủ).`;
  if (redCount !== blueCount) {
    const bigger = redCount > blueCount ? 'Đội Đỏ' : 'Đội Xanh';
    const smaller = redCount > blueCount ? 'Đội Xanh' : 'Đội Đỏ';
    balanceNote = `Bàn ${preset.size}×${preset.size} • Sĩ số lẻ (${redCount}v${blueCount}): ${bigger} đi trước tìm ${preset.firstTeam} từ, ${smaller} đi sau tìm ${preset.secondTeam} từ (${preset.assassin} Sát thủ)!`;
  }

  return {
    ok: true,
    redCount,
    blueCount,
    balanceNote,
  };
}

function extractForbiddenTerms(card) {
  if (!card) {
    return { en: '', enNorm: '', vi: '', viNorm: '', viKeywords: [], displayTerms: [] };
  }
  const en = String(card.en || '').normalize('NFC').trim();
  const vi = String(card.vi || '').normalize('NFC').trim();
  const enNorm = normalizeText(en);
  const viNorm = normalizeText(vi);
  const viRawTokens = vi
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const viKeywords = [];
  if (viRawTokens.length === 1) {
    const nt = normalizeText(viRawTokens[0]);
    if (nt.length >= 2) {
      viKeywords.push(viRawTokens[0]);
    }
  } else {
    for (const rawTok of viRawTokens) {
      const nt = normalizeText(rawTok);
      if (nt.length >= 3 && !VI_CLASSIFIER_STOPWORDS.has(nt)) {
        viKeywords.push(rawTok);
      }
    }
  }

  const displayTerms = [];
  const seen = new Set();
  const pushTerm = (term) => {
    const clean = String(term || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    displayTerms.push(clean);
  };

  pushTerm(en);
  pushTerm(vi);
  for (const kw of viKeywords) {
    pushTerm(kw);
  }

  return {
    en,
    enNorm,
    vi,
    viNorm,
    viKeywords,
    displayTerms,
  };
}

function validateClueWord(rawWord, board = [], options = {}) {
  const clean = cleanClueText(rawWord);
  if (!clean) {
    return { ok: false, code: 'EMPTY', error: 'Vui lòng nhập từ gợi ý.' };
  }
  const optLimit = Number(options && options.maxChars);
  const maxChars = CN_ALLOWED_CLUE_CHAR_LIMITS.includes(optLimit) ? optLimit : 30;
  if (clean.length > maxChars) {
    return {
      ok: false,
      code: 'TOO_LONG',
      error: `Từ gợi ý tối đa ${maxChars} ký tự (hiện có ${clean.length}).`,
    };
  }

  const clueNorm = normalizeText(clean);
  if (!clueNorm) {
    return { ok: false, code: 'INVALID', error: 'Từ gợi ý không hợp lệ.' };
  }
  const clueTokens = clueNorm.split(' ').filter(Boolean);
  const clueLowerTokens = clean
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const failCard = (card, matchedTerm, error) => ({
    ok: false,
    code: 'FORBIDDEN_CARD',
    error,
    matchedCard: {
      index: card.index,
      en: card.en,
      vi: card.vi || '',
      color: card.color || null,
    },
    matchedTerm,
  });

  for (const card of board) {
    if (!card || card.revealed) continue;
    const enNorm = normalizeText(card.en);
    const viNorm = normalizeText(card.vi);

    // Rule A: Trùng nguyên thẻ
    if (enNorm && clueNorm === enNorm) {
      return failCard(card, card.en, `Từ gợi ý "${clean}" trùng với thẻ [${card.en}] chưa lật trên bàn!`);
    }
    if (viNorm && clueNorm === viNorm) {
      return failCard(card, card.vi || card.en, `Từ gợi ý "${clean}" trùng với thẻ [${card.vi}] chưa lật trên bàn!`);
    }

    // Rule B: Khớp từ tiếng Anh / biến thể ghép (không chặn oan từ Việt ngắn nằm lọt giữa từ Anh)
    if (enNorm) {
      for (const ct of clueTokens) {
        if (ct === enNorm) {
          return failCard(card, card.en, `Từ gợi ý "${clean}" trùng với từ tiếng Anh [${card.en}] đang úp trên bàn!`);
        }
        if (enNorm.length >= 3 && ct.includes(enNorm)) {
          return failCard(
            card,
            card.en,
            `Từ gợi ý "${clean}" chứa gốc từ tiếng Anh [${card.en}] đang úp trên bàn!`,
          );
        }
        if (ct.length >= 4 && enNorm.startsWith(ct) && enNorm.length - ct.length <= 3) {
          return failCard(
            card,
            card.en,
            `Từ gợi ý "${clean}" quá giống gốc từ tiếng Anh [${card.en}] đang úp trên bàn!`,
          );
        }
      }
    }

    // Rule C: Khớp cụm nghĩa tiếng Việt & từ khóa tiếng Việt của thẻ chưa lật
    if (viNorm.length >= 3 && clueNorm.includes(viNorm)) {
      return failCard(
        card,
        card.vi || card.en,
        `Từ gợi ý "${clean}" trùng nghĩa tiếng Việt [${card.vi}] của thẻ chưa lật!`,
      );
    }

    const viRawTokens = String(card.vi || '')
      .normalize('NFC')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const viTokens = viRawTokens.map((t) => normalizeText(t)).filter(Boolean);

    if (viTokens.length === 1) {
      const singleNorm = viTokens[0];
      const singleLower = viRawTokens[0].toLowerCase();
      if (singleNorm.length >= 3 && clueTokens.includes(singleNorm)) {
        return failCard(
          card,
          card.vi || card.en,
          `Từ gợi ý "${clean}" trùng từ khóa tiếng Việt [${card.vi}] trên thẻ chưa lật!`,
        );
      }
      if (singleNorm.length === 2 && clueLowerTokens.includes(singleLower)) {
        return failCard(
          card,
          card.vi || card.en,
          `Từ gợi ý "${clean}" trùng từ khóa tiếng Việt [${card.vi}] trên thẻ chưa lật!`,
        );
      }
    } else if (viTokens.length > 1) {
      for (let i = 0; i < viTokens.length; i += 1) {
        const vt = viTokens[i];
        const rawVt = viRawTokens[i] || vt;
        if (vt.length < 3 || VI_CLASSIFIER_STOPWORDS.has(vt)) continue;
        for (const ct of clueTokens) {
          if (ct.length < 3 || VI_CLASSIFIER_STOPWORDS.has(ct)) continue;
          if (ct === vt) {
            return failCard(
              card,
              rawVt,
              `Từ gợi ý "${clean}" trùng từ khóa tiếng Việt "${rawVt}" của thẻ [${card.en} • ${card.vi}] chưa lật!`,
            );
          }
        }
      }
    }
  }

  return { ok: true, cleanWord: clean, charCount: clean.length, maxChars };
}

function sanitizeConfigPatch(currentConfig, patch = {}) {
  const next = { ...currentConfig };
  if (patch.boardSize !== undefined) {
    const size = Number(patch.boardSize);
    if (CN_ALLOWED_BOARD_SIZES.includes(size)) {
      next.boardSize = size;
    }
  }
  if (patch.clueCharLimit !== undefined) {
    const limit = Number(patch.clueCharLimit);
    if (CN_ALLOWED_CLUE_CHAR_LIMITS.includes(limit)) {
      next.clueCharLimit = limit;
    }
  }
  if (
    patch.languageMode &&
    Object.values(CN_LANGUAGE_MODES).includes(patch.languageMode)
  ) {
    next.languageMode = patch.languageMode;
  }
  if (
    patch.meaningAssist &&
    Object.values(CN_MEANING_ASSISTS).includes(patch.meaningAssist)
  ) {
    next.meaningAssist = patch.meaningAssist;
  }
  if (patch.topics !== undefined) {
    if (patch.topics === 'all' || (Array.isArray(patch.topics) && patch.topics.includes('all'))) {
      next.topics = ['all'];
    } else if (Array.isArray(patch.topics)) {
      const valid = resolveTopicIds(patch.topics);
      next.topics = valid.length === CN_TOPICS.length ? ['all'] : valid;
    }
  }
  if (patch.level !== undefined) {
    const validLevels = CN_LEVELS.map((l) => l.id);
    if (validLevels.includes(patch.level)) {
      next.level = patch.level;
    }
  }
  if (patch.clueTimerSec !== undefined) {
    const sec = Number(patch.clueTimerSec);
    if (CN_ALLOWED_TIMERS.includes(sec)) {
      next.clueTimerSec = sec;
    }
  }
  if (patch.guessTimerSec !== undefined) {
    const sec = Number(patch.guessTimerSec);
    if (CN_ALLOWED_TIMERS.includes(sec)) {
      next.guessTimerSec = sec;
    }
  }
  return next;
}

module.exports = {
  CN_LIMITS,
  CN_TEAMS,
  CN_ROLES,
  CN_CARD_TYPES,
  CN_CARD_ART,
  CN_LANGUAGE_MODES,
  CN_MEANING_ASSISTS,
  CN_PHASES,
  CN_PHASE_DURATIONS_MS,
  CN_BOARD_PRESETS,
  CN_ALLOWED_BOARD_SIZES,
  CN_ALLOWED_CLUE_CHAR_LIMITS,
  CN_ALLOWED_TIMERS,
  CN_REACTIONS,
  VI_CLASSIFIER_STOPWORDS,
  getBoardPreset,
  cleanClueText,
  createDefaultCNConfig,
  getCardArtUrl,
  syncTeamAssignments,
  randomizeTeamAssignments,
  determineStartingTeam,
  validateCNConfig,
  extractForbiddenTerms,
  validateClueWord,
  sanitizeConfigPatch,
};
