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

const CN_ALLOWED_TIMERS = [0, 60, 90, 120];
const CN_REACTIONS = ['NICE', 'THINK', 'SCARED'];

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

  let balanceNote = `${redCount}v${blueCount} cân bằng — đội đi trước tìm 9 từ, đội sau 8 từ.`;
  if (redCount !== blueCount) {
    const bigger = redCount > blueCount ? 'Đội Đỏ' : 'Đội Xanh';
    const smaller = redCount > blueCount ? 'Đội Xanh' : 'Đội Đỏ';
    balanceNote = `Sĩ số lẻ (${redCount}v${blueCount}): ${bigger} đi trước tìm 9 từ, ${smaller} đi sau chỉ cần tìm 8 từ!`;
  }

  return {
    ok: true,
    redCount,
    blueCount,
    balanceNote,
  };
}

function validateClueWord(rawWord, board = []) {
  const trimmed = String(rawWord || '').trim().replace(/\s+/g, ' ');
  if (!trimmed) {
    return { ok: false, error: 'Vui lòng nhập từ gợi ý.' };
  }
  if (trimmed.length > 28) {
    return { ok: false, error: 'Từ gợi ý tối đa 28 ký tự.' };
  }
  const rawTokens = trimmed.split(' ').filter(Boolean);
  if (rawTokens.length > 3) {
    return { ok: false, error: 'Gợi ý tối đa 3 từ (1 từ tiếng Anh hoặc 1 cụm ngắn tiếng Việt).' };
  }

  const clueNorm = normalizeText(trimmed);
  if (!clueNorm) {
    return { ok: false, error: 'Từ gợi ý không hợp lệ.' };
  }
  const clueTokens = clueNorm.split(' ').filter(Boolean);

  for (const card of board) {
    if (!card || card.revealed) continue;
    const enNorm = normalizeText(card.en);
    const viNorm = normalizeText(card.vi);

    if (clueNorm === enNorm || clueNorm === viNorm) {
      return {
        ok: false,
        error: `Từ gợi ý "${trimmed}" trùng với một thẻ chưa lật trên bàn!`,
      };
    }

    // Kiểm tra trùng gốc từ / tiền tố-hậu tố lộ liễu với thẻ tiếng Anh
    if (enNorm.length >= 3 && clueNorm.length >= 3) {
      if (enNorm.includes(clueNorm) || clueNorm.includes(enNorm)) {
        return {
          ok: false,
          error: `Từ gợi ý "${trimmed}" chứa hoặc trùng gốc từ tiếng Anh đang úp trên bàn!`,
        };
      }
    }
    for (const ct of clueTokens) {
      if (ct.length >= 3 && enNorm.length >= 3 && (enNorm.includes(ct) || ct.includes(enNorm))) {
        return {
          ok: false,
          error: `Từ gợi ý "${trimmed}" quá giống một từ tiếng Anh đang úp trên bàn!`,
        };
      }
    }

    // Kiểm tra trùng cụm tiếng Việt hoặc từ khóa chính của thẻ tiếng Việt chưa lật
    if (viNorm.length >= 3 && clueNorm.length >= 3) {
      if (viNorm.includes(clueNorm) || clueNorm.includes(viNorm)) {
        return {
          ok: false,
          error: `Từ gợi ý "${trimmed}" trùng với nghĩa tiếng Việt của thẻ chưa lật!`,
        };
      }
    }
    const viTokens = viNorm.split(' ').filter(Boolean);
    for (const ct of clueTokens) {
      if (ct.length < 3 || VI_CLASSIFIER_STOPWORDS.has(ct)) continue;
      for (const vt of viTokens) {
        if (vt.length < 3 || VI_CLASSIFIER_STOPWORDS.has(vt)) continue;
        if (vt === ct || (vt.length >= 4 && ct.length >= 4 && (vt.includes(ct) || ct.includes(vt)))) {
          return {
            ok: false,
            error: `Từ gợi ý "${trimmed}" trùng từ khóa tiếng Việt trên thẻ chưa lật!`,
          };
        }
      }
    }
  }

  return { ok: true, cleanWord: trimmed };
}

function sanitizeConfigPatch(currentConfig, patch = {}) {
  const next = { ...currentConfig };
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
  CN_ALLOWED_TIMERS,
  CN_REACTIONS,
  createDefaultCNConfig,
  getCardArtUrl,
  syncTeamAssignments,
  randomizeTeamAssignments,
  determineStartingTeam,
  validateCNConfig,
  validateClueWord,
  sanitizeConfigPatch,
};
