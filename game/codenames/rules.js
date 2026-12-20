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
const CN_ALLOWED_CLUE_CHAR_LIMITS = [10, 20, 30, 40];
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

// Từ ngắn 2 ký tự không phải danh từ cốt lõi — so khớp có dấu chính xác để KHÔNG chặn oan từ như "bò", "cá", "gà", "hổ", "lá", "mẹ"
const VI_SHORT_STOPWORDS_EXACT = new Set([
  'và',
  'của',
  'là',
  'có',
  'đi',
  'ra',
  'về',
  'từ',
  'bị',
  'vì',
  'ở',
  'đồ',
  'củ',
  'tờ',
  'bộ',
]);

const LEET_CHAR_MAP = {
  '0': 'o',
  '3': 'e',
  '4': 'a',
  '@': 'a',
  '5': 's',
  '$': 's',
  '7': 't',
  '8': 'b',
  '!': 'i',
};

function decodeLeetVariants(rawStr) {
  const base = String(rawStr || '').toLowerCase();
  const baseNorm = normalizeText(base);
  const mapped = base.replace(/[034@5$78!]/g, (ch) => LEET_CHAR_MAP[ch] || ch);
  const variants = new Set();
  if (baseNorm) variants.add(baseNorm);
  if (mapped.includes('1')) {
    const vL = normalizeText(mapped.replace(/1/g, 'l'));
    const vI = normalizeText(mapped.replace(/1/g, 'i'));
    if (vL) variants.add(vL);
    if (vI) variants.add(vI);
  } else {
    const vM = normalizeText(mapped);
    if (vM) variants.add(vM);
  }
  return Array.from(variants);
}

function collapseRepeats(str) {
  return String(str || '').replace(/(.)\1+/g, '$1');
}

function reverseStr(str) {
  return String(str || '').split('').reverse().join('');
}

function isAdjacentSwap(a, b) {
  if (!a || !b || a.length !== b.length || a.length < 5 || a === b) return false;
  const diffs = [];
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      diffs.push(i);
      if (diffs.length > 2) return false;
    }
  }
  return (
    diffs.length === 2 &&
    diffs[1] === diffs[0] + 1 &&
    a[diffs[0]] === b[diffs[1]] &&
    a[diffs[1]] === b[diffs[0]]
  );
}

function isSingleInsertOrDelete(a, b) {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) !== 1) return false;
  const shorter = lenA < lenB ? a : b;
  const longer = lenA < lenB ? b : a;
  let i = 0;
  let j = 0;
  let skipped = 0;
  while (i < shorter.length && j < longer.length) {
    if (shorter[i] === longer[j]) {
      i += 1;
      j += 1;
    } else {
      skipped += 1;
      if (skipped > 1) return false;
      j += 1;
    }
  }
  return true;
}

function isSingleEditDistance(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    let diffs = 0;
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) {
        diffs += 1;
        if (diffs > 1) return false;
      }
    }
    return diffs <= 1;
  }
  return isSingleInsertOrDelete(a, b);
}

function isSingleEditBypass(ct, target) {
  if (!ct || !target || ct === target) return false;
  const minLen = Math.min(ct.length, target.length);
  const maxLen = Math.max(ct.length, target.length);
  if (minLen >= 6 && isSingleEditDistance(ct, target)) {
    return true;
  }
  if (maxLen >= 5 && minLen >= 4 && isSingleInsertOrDelete(ct, target)) {
    return true;
  }
  return false;
}

function collectContiguousSlices(tokens, maxSpan = 6) {
  const slices = [];
  for (let i = 0; i < tokens.length; i += 1) {
    let acc = tokens[i];
    let allSingle = tokens[i].length === 1;
    for (let j = i + 1; j < tokens.length && j - i < maxSpan; j += 1) {
      acc += tokens[j];
      if (tokens[j].length !== 1) allSingle = false;
      slices.push({ text: acc, allSingle });
    }
  }
  return slices;
}

function checkMetaPositionClue(clean, clueNorm) {
  const metaPatterns = [
    // Tọa độ ô kiểu bàn cờ: A1..G7 hoặc 1A..7G
    /\b[a-g]\s*[1-7]\b/,
    /\b[1-7]\s*[a-g]\b/,
    // Hàng / cột / dòng / ô / thẻ + số hoặc hướng
    /\b(?:hang|cot|dong|o|the)\s*(?:so\s*)?(?:[1-9]|mot|hai|ba|bon|nam|sau|bay|tam|chin|dau|cuoi|giua|tren|duoi|trai|phai|ngang|doc|cheo)\b/,
    /\b(?:dau|cuoi|giua|tren|duoi|trai|phai|ngang|doc|cheo)\s+(?:hang|cot|dong|o|bang|ban|goc)\b/,
    /\b(?:[1-9]|mot|hai|ba|bon|nam|sau|bay)\s+(?:cai|o|the|tu)\s+(?:dau|cuoi|tren|duoi|trai|phai|goc|hang|cot|ngang|doc)\b/,
    /\b(?:cai|o|the|tu)\s+(?:cuoi|dau)\b/,
    // Góc, mép, cạnh, đường chéo, vị trí bàn
    /\b(?:o\s+goc|tai\s+goc|goc\s+(?:trai|phai|tren|duoi|bang|ban|cuoi|dau|man\s*hinh|vuong)|(?:2|3|4|hai|ba|bon)\s+goc|\bgoc\s*$)/,
    /\b(?:tren\s+cung|duoi\s+cung|trai\s+cung|phai\s+cung|ben\s+trai|ben\s+phai|phia\s+trai|phia\s+phai|phia\s+tren|phia\s+duoi|mep\s+(?:trai|phai|tren|duoi)|sat\s+mep|duong\s+cheo|o\s+giua|chinh\s+giua|giua\s+(?:bang|ban)|tren\s+(?:trai|phai)|duoi\s+(?:trai|phai)|(?:trai|phai)\s+(?:tren|duoi))\b/,
    // Vị trí bàn tiếng Anh
    /\b(?:row|col|column|corner|diagonal|top\s+left|top\s+right|bottom\s+left|bottom\s+right|left\s+side|right\s+side|last\s+row|first\s+row|middle\s+row|first\s+column|last\s+column|center\s+card)\b/,
    // Gợi ý hình dạng / chữ cái / đánh vần
    /\bchu\s+[a-z]\b/,
    /\b(?:chu\s+cai|chu\s+dau|chu\s+cuoi|am\s+dau|van\s+dau|bat\s+dau\s+bang|ket\s+thuc\s+bang|hinh\s+chu\s+[a-z]|chu\s+nguoc|hinh\s+nguoc|letter\s+[a-z]|starts?\s+with|ends?\s+with)\b/,
  ];

  for (const re of metaPatterns) {
    if (re.test(clueNorm)) {
      return {
        ok: false,
        code: 'FORBIDDEN_META',
        error: `Từ gợi ý "${clean}" bị chặn: không được gợi ý bằng vị trí ô/hàng/cột/góc bàn hoặc hình dạng/chữ cái!`,
      };
    }
  }
  return null;
}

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
      const lowTok = rawTok.toLowerCase();
      if (
        nt.length >= 2 &&
        !VI_CLASSIFIER_STOPWORDS.has(nt) &&
        !VI_SHORT_STOPWORDS_EXACT.has(lowTok)
      ) {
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

  // Rule D: Chặn gợi ý vị trí bàn (hàng/cột/ô/góc/tọa độ A1-G7) & hình dạng/chữ cái
  const metaErr = checkMetaPositionClue(clean, clueNorm);
  if (metaErr) return metaErr;

  const clueVariants = decodeLeetVariants(clean);
  const clueTokensSet = new Set();
  const clueCompacts = [];
  const joinedNormSlices = [];

  for (const vNorm of clueVariants) {
    const toks = vNorm.split(' ').filter(Boolean);
    for (const t of toks) clueTokensSet.add(t);
    clueCompacts.push(vNorm.replace(/\s+/g, ''));
    for (const sl of collectContiguousSlices(toks, 6)) {
      joinedNormSlices.push(sl.text);
    }
  }
  const clueTokens = Array.from(clueTokensSet);

  const clueLowerTokens = clean
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const lowerSingleSlices = collectContiguousSlices(clueLowerTokens, 6)
    .filter((sl) => sl.allSingle)
    .map((sl) => sl.text);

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
    const enCompact = enNorm.replace(/\s+/g, '');
    const viCompact = viNorm.replace(/\s+/g, '');
    const enCollapsed = collapseRepeats(enCompact);
    const enReversed = reverseStr(enCompact);

    // Rule A: Trùng nguyên thẻ (tính cả leetspeak, dính liền, tách chữ)
    for (let viIdx = 0; viIdx < clueVariants.length; viIdx += 1) {
      const vNorm = clueVariants[viIdx];
      const vCompact = clueCompacts[viIdx];
      if (enNorm && (vNorm === enNorm || vCompact === enCompact)) {
        return failCard(card, card.en, `Từ gợi ý "${clean}" trùng với thẻ [${card.en}] chưa lật trên bàn!`);
      }
      if (viNorm && (vNorm === viNorm || vCompact === viCompact)) {
        return failCard(card, card.vi || card.en, `Từ gợi ý "${clean}" trùng với thẻ [${card.vi}] chưa lật trên bàn!`);
      }
      if (viCompact.length >= 4 && vCompact.includes(viCompact)) {
        return failCard(card, card.vi || card.en, `Từ gợi ý "${clean}" chứa nghĩa tiếng Việt [${card.vi}] của thẻ chưa lật!`);
      }
    }

    // Rule B: Khớp từ tiếng Anh / biến thể ghép / tách chữ / lặp chữ / đảo chữ / viết ngược / sai 1 chữ
    if (enCompact) {
      for (const ct of clueTokens) {
        if (ct === enCompact || ct === enNorm) {
          return failCard(card, card.en, `Từ gợi ý "${clean}" trùng với từ tiếng Anh [${card.en}] đang úp trên bàn!`);
        }
        if (enCompact.length >= 3 && ct.includes(enCompact)) {
          return failCard(
            card,
            card.en,
            `Từ gợi ý "${clean}" chứa gốc từ tiếng Anh [${card.en}] đang úp trên bàn!`,
          );
        }
        if (ct.length >= 4 && enCompact.startsWith(ct) && enCompact.length - ct.length <= 3) {
          return failCard(
            card,
            card.en,
            `Từ gợi ý "${clean}" quá giống gốc từ tiếng Anh [${card.en}] đang úp trên bàn!`,
          );
        }
        if (ct.length >= 4 && enCompact.length >= 5 && enCompact.includes(ct) && enCompact.length - ct.length <= 2) {
          return failCard(
            card,
            card.en,
            `Từ gợi ý "${clean}" cắt ngắn từ tiếng Anh [${card.en}] đang úp trên bàn!`,
          );
        }
        if (enCompact.length >= 4 && ct.length >= enCompact.length && collapseRepeats(ct) === enCollapsed) {
          return failCard(
            card,
            card.en,
            `Từ gợi ý "${clean}" lặp ký tự để lách thẻ [${card.en}] đang úp trên bàn!`,
          );
        }
        if (enCompact.length >= 5 && ct === enReversed) {
          return failCard(
            card,
            card.en,
            `Từ gợi ý "${clean}" viết ngược thẻ [${card.en}] đang úp trên bàn!`,
          );
        }
        if (isAdjacentSwap(ct, enCompact)) {
          return failCard(
            card,
            card.en,
            `Từ gợi ý "${clean}" đảo chữ thẻ [${card.en}] đang úp trên bàn!`,
          );
        }
        if (isSingleEditBypass(ct, enCompact)) {
          return failCard(
            card,
            card.en,
            `Từ gợi ý "${clean}" quá gần giống thẻ [${card.en}] đang úp trên bàn!`,
          );
        }
      }

      // Chặn tách chữ kiểu "A p p l e", "Ap.ple", "Aaa pple"
      for (const sl of joinedNormSlices) {
        if (enCompact.length >= 3 && sl === enCompact) {
          return failCard(
            card,
            card.en,
            `Từ gợi ý "${clean}" tách chữ để lách thẻ [${card.en}] đang úp trên bàn!`,
          );
        }
        if (enCompact.length >= 4 && sl.length >= enCompact.length && collapseRepeats(sl) === enCollapsed) {
          return failCard(
            card,
            card.en,
            `Từ gợi ý "${clean}" tách/lặp chữ để lách thẻ [${card.en}] đang úp trên bàn!`,
          );
        }
      }
    }

    // Rule C: Khớp cụm nghĩa tiếng Việt & từ khóa tiếng Việt của thẻ chưa lật
    if (viNorm.length >= 3 && clueVariants.some((v) => v.includes(viNorm))) {
      return failCard(
        card,
        card.vi || card.en,
        `Từ gợi ý "${clean}" trùng nghĩa tiếng Việt [${card.vi}] của thẻ chưa lật!`,
      );
    }
    if (viCompact.length >= 3 && joinedNormSlices.includes(viCompact)) {
      return failCard(
        card,
        card.vi || card.en,
        `Từ gợi ý "${clean}" tách/ghép chữ trùng nghĩa [${card.vi}] của thẻ chưa lật!`,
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
      const singleCollapsed = collapseRepeats(singleNorm);
      if (singleNorm.length >= 3) {
        if (
          clueTokens.includes(singleNorm) ||
          joinedNormSlices.includes(singleNorm) ||
          clueTokens.some((ct) => ct.length >= singleNorm.length && collapseRepeats(ct) === singleCollapsed)
        ) {
          return failCard(
            card,
            card.vi || card.en,
            `Từ gợi ý "${clean}" trùng từ khóa tiếng Việt [${card.vi}] trên thẻ chưa lật!`,
          );
        }
      }
      if (
        singleNorm.length === 2 &&
        (clueLowerTokens.includes(singleLower) || lowerSingleSlices.includes(singleLower))
      ) {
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
        const rawVtLower = rawVt.toLowerCase();
        if (vt.length < 2 || VI_CLASSIFIER_STOPWORDS.has(vt) || VI_SHORT_STOPWORDS_EXACT.has(rawVtLower)) {
          continue;
        }
        if (vt.length === 2) {
          if (clueLowerTokens.includes(rawVtLower) || lowerSingleSlices.includes(rawVtLower)) {
            return failCard(
              card,
              rawVt,
              `Từ gợi ý "${clean}" trùng từ khóa tiếng Việt "${rawVt}" của thẻ [${card.en} • ${card.vi}] chưa lật!`,
            );
          }
          continue;
        }
        const vtCollapsed = collapseRepeats(vt);
        if (
          joinedNormSlices.includes(vt) ||
          clueTokens.some(
            (ct) =>
              ct.length >= 3 &&
              !VI_CLASSIFIER_STOPWORDS.has(ct) &&
              (ct === vt || (ct.length >= vt.length && collapseRepeats(ct) === vtCollapsed)),
          )
        ) {
          return failCard(
            card,
            rawVt,
            `Từ gợi ý "${clean}" trùng từ khóa tiếng Việt "${rawVt}" của thẻ [${card.en} • ${card.vi}] chưa lật!`,
          );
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
  VI_SHORT_STOPWORDS_EXACT,
  checkMetaPositionClue,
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
