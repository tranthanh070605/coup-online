'use strict';

const DC_LIMITS = {
  MIN: 4,
  MAX: 12,
};

const DC_ROLES = {
  FORENSIC: 'FORENSIC',
  MURDERER: 'MURDERER',
  INVESTIGATOR: 'INVESTIGATOR',
  ACCOMPLICE: 'ACCOMPLICE',
  CLEVER_ACCOMPLICE: 'CLEVER_ACCOMPLICE',
  WITNESS: 'WITNESS',
  LAB_TECH: 'LAB_TECH',
  INSIDE_MAN: 'INSIDE_MAN',
};

const DC_ROLE_META = {
  FORENSIC: { label: 'Pháp y', icon: '🧑‍🔬', team: 'POLICE' },
  MURDERER: { label: 'Sát thủ', icon: '🔪', team: 'MURDERER' },
  INVESTIGATOR: { label: 'Cảnh sát', icon: '👮', team: 'POLICE' },
  ACCOMPLICE: { label: 'Đồng phạm', icon: '🤝', team: 'MURDERER' },
  CLEVER_ACCOMPLICE: { label: 'Đồng phạm tinh ranh', icon: '🦊', team: 'MURDERER' },
  WITNESS: { label: 'Nhân chứng', icon: '👁️', team: 'POLICE' },
  LAB_TECH: { label: 'Kỹ thuật viên', icon: '🧪', team: 'POLICE' },
  INSIDE_MAN: { label: 'Nội gián', icon: '🕵️', team: 'MURDERER' },
};

const DC_TEAMS = {
  POLICE: 'POLICE',
  MURDERER: 'MURDERER',
};

const DC_PHASES = {
  LOBBY: 'LOBBY',
  DC_ROLE_REVEAL: 'DC_ROLE_REVEAL',
  DC_MURDER_PICK: 'DC_MURDER_PICK',
  DC_CLEVER_PICK: 'DC_CLEVER_PICK',
  DC_ALLIES_ACTION: 'DC_ALLIES_ACTION',
  DC_FORENSIC_SETUP: 'DC_FORENSIC_SETUP',
  DC_INVESTIGATE: 'DC_INVESTIGATE',
  DC_EVENT_RESOLVE: 'DC_EVENT_RESOLVE',
  DC_FORENSIC_ADD_CLUE: 'DC_FORENSIC_ADD_CLUE',
  DC_WITNESS_HUNT: 'DC_WITNESS_HUNT',
  GAME_OVER: 'GAME_OVER',
};

const DC_PHASE_DURATIONS_MS = {
  DC_ROLE_REVEAL: 10000,
  DC_MURDER_PICK: 60000,
  DC_CLEVER_PICK: 45000,
  DC_ALLIES_ACTION: 45000,
  DC_FORENSIC_SETUP: 90000,
  DC_FORENSIC_ADD_CLUE: 60000,
  DC_EVENT_RESOLVE: 45000,
  DC_WITNESS_HUNT: 90000,
};

const DC_ALLOWED_CARDS_PER_TYPE = [3, 4, 5];
const DC_ALLOWED_ROUND_SEC = [0, 180, 300, 600];
const DC_ALLOWED_NOTE_CHAR_LIMITS = [25, 30];
const DC_ROLE_PRESETS = ['recommended', 'classic', 'allies', 'custom'];

function getRecommendedConfigForCount(playerCount) {
  const n = Number(playerCount) || 4;
  if (n <= 5) {
    return {
      enableAccomplice: false,
      enableCleverAccomplice: false,
      enableWitness: false,
      enableLabTech: false,
      enableInsideMan: false,
      enableEvents: false,
    };
  }
  if (n === 6) {
    return {
      enableAccomplice: true,
      enableCleverAccomplice: false,
      enableWitness: true,
      enableLabTech: false,
      enableInsideMan: false,
      enableEvents: false,
    };
  }
  if (n === 7) {
    return {
      enableAccomplice: true,
      enableCleverAccomplice: false,
      enableWitness: true,
      enableLabTech: true,
      enableInsideMan: false,
      enableEvents: true,
    };
  }
  return {
    enableAccomplice: true,
    enableCleverAccomplice: false,
    enableWitness: true,
    enableLabTech: true,
    enableInsideMan: true,
    enableEvents: true,
  };
}

function getPresetConfig(preset, playerCount) {
  const n = Number(playerCount) || 4;
  if (preset === 'classic') {
    const hasPair = n >= 6;
    return {
      enableAccomplice: hasPair,
      enableCleverAccomplice: false,
      enableWitness: hasPair,
      enableLabTech: false,
      enableInsideMan: false,
      enableEvents: false,
    };
  }
  if (preset === 'allies') {
    return {
      enableAccomplice: false,
      enableCleverAccomplice: n >= 6,
      enableWitness: n >= 6,
      enableLabTech: n >= 7,
      enableInsideMan: n >= 8,
      enableEvents: true,
    };
  }
  return getRecommendedConfigForCount(n);
}

function createDefaultDCConfig() {
  return {
    forensicMode: 'random',
    forensicPlayerId: null,
    cardsPerType: 4,
    roundDurationSec: 0,
    enableForensicNote: false,
    forensicNoteCharLimit: 30,
    rolePreset: 'recommended',
    enableAccomplice: false,
    enableCleverAccomplice: false,
    enableWitness: false,
    enableLabTech: false,
    enableInsideMan: false,
    enableEvents: false,
  };
}

function countRoleDistribution(config, playerCount) {
  const n = Number(playerCount) || 0;
  const totalSuspects = Math.max(0, n - 1);
  const hasAccomplice = Boolean(config.enableAccomplice);
  const hasClever = Boolean(config.enableCleverAccomplice);
  const hasWitness = Boolean(config.enableWitness);
  const hasLabTech = Boolean(config.enableLabTech);
  const hasInsideMan = Boolean(config.enableInsideMan);

  const evilSuspects = 1 + (hasAccomplice || hasClever ? 1 : 0) + (hasInsideMan ? 1 : 0);
  const specialPolice = (hasWitness ? 1 : 0) + (hasLabTech ? 1 : 0);
  const specialSuspects = evilSuspects + specialPolice;
  const investigators = totalSuspects - specialSuspects;
  const policeSuspects = investigators + specialPolice;

  return {
    totalPlayers: n,
    totalSuspects,
    evilSuspects,
    specialPolice,
    investigators,
    policeSuspects,
    specialSuspects,
  };
}

function validateDCConfig(config, playerCount, players = []) {
  const n = Number(playerCount) || 0;
  if (!config || typeof config !== 'object') {
    return { ok: false, error: 'Cấu hình Deception không hợp lệ.', counts: countRoleDistribution({}, n) };
  }

  const counts = countRoleDistribution(config, n);

  if (n < DC_LIMITS.MIN) {
    return { ok: false, error: `Cần tối thiểu ${DC_LIMITS.MIN} người để chơi Deception (${n}/${DC_LIMITS.MIN}).`, counts };
  }
  if (n > DC_LIMITS.MAX) {
    return { ok: false, error: `Deception chỉ hỗ trợ tối đa ${DC_LIMITS.MAX} người (${n}/${DC_LIMITS.MAX}).`, counts };
  }

  if (config.enableAccomplice && config.enableCleverAccomplice) {
    return {
      ok: false,
      error: 'Không thể bật đồng thời Đồng phạm và Đồng phạm tinh ranh (hãy chọn 1 trong 2).',
      counts,
    };
  }

  if (config.forensicMode === 'host_pick' && config.forensicPlayerId) {
    const exists = Array.isArray(players) && players.some((p) => p.id === config.forensicPlayerId);
    if (!exists) {
      return {
        ok: false,
        error: 'Người chơi được chỉ định làm Pháp y không còn trong phòng.',
        counts,
      };
    }
  }

  if (counts.investigators < 1) {
    return {
      ok: false,
      error: `Số vai đặc biệt quá nhiều (${counts.specialSuspects} vai / ${counts.totalSuspects} nghi phạm). Cần ít nhất 1 Cảnh sát thường.`,
      counts,
    };
  }

  if (counts.policeSuspects < 2) {
    return {
      ok: false,
      error: 'Cần ít nhất 2 người thuộc Phe Cảnh sát (không tính Pháp y).',
      counts,
    };
  }

  if (counts.evilSuspects >= counts.policeSuspects) {
    return {
      ok: false,
      error: `Mất cân bằng: Phe Sát thủ (${counts.evilSuspects}) phải ít hơn Phe Cảnh sát (${counts.policeSuspects}).`,
      counts,
    };
  }

  return { ok: true, error: null, counts };
}

// ============================================================================
// Bộ lọc chống lộ cho Ô Ghi chú gợi ý tự do của Pháp y (tham chiếu Codenames)
// ============================================================================

const VI_CLASSIFIER_STOPWORDS = new Set([
  'cua',
  'va',
  'bi',
  'da',
  'co',
  'khong',
  'tren',
  'duoi',
  'bang',
  'cai',
  'con',
  'chiec',
  'soi',
  'manh',
  'vet',
  'dau',
  'tam',
  'cuon',
  'to',
  'doi',
  'hop',
  'tui',
  'chai',
  'lo',
  'vien',
  'qua',
  'cay',
  'nguoi',
  'mau',
  'nho',
  'lon',
  'cu',
  'moi',
  'mot',
  'hai',
  'cho',
  'trong',
  'ngoai',
  'hinh',
  'dang',
  'chua',
  'dinh',
  'gay',
  'nut',
  'vo',
  'rach',
  'ban',
  'sach',
  'uon',
  'hep',
  'nhe',
  'nang',
  'day',
  'mong',
  'dai',
  'ngan',
  'den',
  'trang',
  'do',
  'xanh',
  'vang',
  'xam',
  'nau',
  'bac',
  'dong',
  'nhua',
  'giay',
  'vai',
  'sat',
  'thep',
  'kim',
  'loai',
  'nha',
]);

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
  'cũ',
  'đỏ',
  'tờ',
  'bộ',
  'vỏ',
  'lọ',
  'đã',
  'bề',
  'dư',
  'bơ',
  'nó',
  'nữ',
  'tú',
  'in',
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

function cleanNoteText(raw) {
  return String(raw || '').normalize('NFC').trim().replace(/\s+/g, ' ');
}

function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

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

function checkMetaPositionNote(clean, noteNorm) {
  const metaPatterns = [
    // Tọa độ bàn cờ kiểu A1..G7 hoặc 1A..7G
    /\b[a-g]\s*[1-7]\b/,
    /\b[1-7]\s*[a-g]\b/,
    // Hàng / cột / dòng / ô / thẻ + số hoặc hướng
    /\b(?:hang|cot|dong|o|the)\s*(?:so\s*)?(?:[1-9]|1[0-2]|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi|dau|cuoi|giua|tren|duoi|trai|phai|ngang|doc|cheo)\b/,
    /\b(?:dau|cuoi|giua|tren|duoi|trai|phai|ngang|doc|cheo)\s+(?:hang|cot|dong|o|bang|ban|goc)\b/,
    /\b(?:[1-9]|mot|hai|ba|bon|nam|sau|bay)\s+(?:cai|o|the|tu)\s+(?:dau|cuoi|tren|duoi|trai|phai|goc|hang|cot|ngang|doc)\b/,
    /\b(?:cai|o|the|tu)\s+(?:cuoi|dau)\b/,
    // Góc / mép / hướng bàn
    /\b(?:o\s+goc|tai\s+goc|goc\s+(?:trai|phai|tren|duoi|bang|ban|cuoi|dau|man\s*hinh|vuong)|(?:2|3|4|hai|ba|bon)\s+goc|\bgoc\s*$)/,
    /\b(?:tren\s+cung|duoi\s+cung|trai\s+cung|phai\s+cung|ben\s+trai|ben\s+phai|phia\s+trai|phia\s+phai|phia\s+tren|phia\s+duoi|mep\s+(?:trai|phai|tren|duoi)|sat\s+mep|duong\s+cheo|o\s+giua|chinh\s+giua|giua\s+(?:bang|ban)|tren\s+(?:trai|phai)|duoi\s+(?:trai|phai)|(?:trai|phai)\s+(?:tren|duoi))\b/,
    // Tiếng Anh vị trí
    /\b(?:row|col|column|corner|diagonal|top\s+left|top\s+right|bottom\s+left|bottom\s+right|left\s+side|right\s+side|last\s+row|first\s+row|middle\s+row|first\s+column|last\s+column|center\s+card)\b/,
    // Chữ cái / đánh vần
    /\bchu\s+[a-z]\b/,
    /\b(?:chu\s+cai|chu\s+dau|chu\s+cuoi|am\s+dau|van\s+dau|bat\s+dau\s+bang|ket\s+thuc\s+bang|hinh\s+chu\s+[a-z]|chu\s+nguoc|hinh\s+nguoc|letter\s+[a-z]|starts?\s+with|ends?\s+with)\b/,
    // Deception-specific: thứ tự ghế / nghi phạm / số
    /\b(?:nguoi|ghe|nghi\s*pham|ho\s*so|ban|ong|ba)\s*(?:so|thu)?\s*(?:[1-9]|1[0-2]|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi|dau|cuoi|giua)\b/,
    /\bso\s*(?:[1-9]|1[0-2])\b/,
    // Deception-specific: vị trí / màu thẻ Hung khí / Tang vật
    /\b(?:la|the|cot|hang|o)\s*(?:do|xanh|hung\s*khi|tang\s*vat)\b/,
    /\b(?:hung\s*khi|tang\s*vat)\s*(?:so|thu|dau|cuoi)\b/,
    /\b(?:la|the)\s*(?:thu|so)?\s*(?:[1-5]|mot|hai|ba|bon|nam|dau|cuoi)\b/,
    // Deception-specific: lộ vai trực tiếp
    /\b(?:sat\s*thu\s+la|hung\s*thu\s+la|dong\s*pham|nhan\s*chung|noi\s*gian|ky\s*thuat\s*vien)\b/,
  ];

  for (const re of metaPatterns) {
    if (re.test(noteNorm)) {
      return {
        ok: false,
        code: 'FORBIDDEN_META',
        error: `Ghi chú "${clean}" bị chặn: không được gợi ý vị trí, số ghế, màu/thứ tự lá, chữ cái hoặc vai trò!`,
      };
    }
  }
  return null;
}

function validateForensicNote(rawText, context = {}) {
  const clean = cleanNoteText(rawText);
  if (!clean) {
    return { ok: false, code: 'EMPTY', error: 'Vui lòng nhập nội dung ghi chú gợi ý.' };
  }

  const reqLimit = Number(context.maxChars);
  const maxChars = DC_ALLOWED_NOTE_CHAR_LIMITS.includes(reqLimit) ? reqLimit : 30;
  if (clean.length > maxChars) {
    return {
      ok: false,
      code: 'TOO_LONG',
      error: `Ghi chú Pháp y tối đa ${maxChars} ký tự (hiện có ${clean.length}).`,
    };
  }

  const noteNorm = normalizeText(clean);
  if (!noteNorm) {
    return { ok: false, code: 'INVALID', error: 'Ghi chú gợi ý không hợp lệ.' };
  }

  // Rule A: Chặn meta vị trí / tọa độ / màu thẻ / thứ tự ghế / lộ vai
  const metaErr = checkMetaPositionNote(clean, noteNorm);
  if (metaErr) return metaErr;

  const noteVariants = decodeLeetVariants(clean);
  const noteTokensSet = new Set();
  const noteCompacts = [];
  const joinedNormSlices = [];

  for (const vNorm of noteVariants) {
    const toks = vNorm.split(' ').filter(Boolean);
    for (const t of toks) noteTokensSet.add(t);
    noteCompacts.push(vNorm.replace(/\s+/g, ''));
    for (const sl of collectContiguousSlices(toks, 6)) {
      joinedNormSlices.push(sl.text);
    }
  }
  const noteTokens = Array.from(noteTokensSet);

  const noteLowerTokens = clean
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const lowerSingleSlices = collectContiguousSlices(noteLowerTokens, 6)
    .filter((sl) => sl.allSingle)
    .map((sl) => sl.text);

  // Rule B: Chặn tên nghi phạm
  const suspects = Array.isArray(context.suspects) ? context.suspects : [];
  for (const sup of suspects) {
    if (!sup || !sup.name) continue;
    const rawName = String(sup.name).normalize('NFC').trim();
    const sNorm = normalizeText(rawName);
    const sCompact = sNorm.replace(/\s+/g, '');
    if (!sCompact) continue;

    if (
      (sNorm.length >= 2 && noteVariants.some((v) => v === sNorm || (sNorm.length >= 3 && ` ${v} `.includes(` ${sNorm} `)))) ||
      (sCompact.length >= 3 && (noteCompacts.some((c) => c.includes(sCompact)) || joinedNormSlices.includes(sCompact)))
    ) {
      return {
        ok: false,
        code: 'FORBIDDEN_SUSPECT',
        matchedTerm: rawName,
        error: `Ghi chú "${clean}" bị chặn: chứa tên nghi phạm [${rawName}]!`,
      };
    }

    const sRawTokens = rawName.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
    const sTokens = sRawTokens.map((t) => normalizeText(t)).filter(Boolean);
    for (let i = 0; i < sTokens.length; i += 1) {
      const st = sTokens[i];
      const rawSt = sRawTokens[i] || st;
      const rawStLower = rawSt.toLowerCase();
      if (st.length < 2) continue;
      if (st.length === 2) {
        if (noteLowerTokens.includes(rawStLower) || lowerSingleSlices.includes(rawStLower)) {
          return {
            ok: false,
            code: 'FORBIDDEN_SUSPECT',
            matchedTerm: rawName,
            error: `Ghi chú "${clean}" bị chặn: trùng tên nghi phạm [${rawName}]!`,
          };
        }
        continue;
      }
      const stCollapsed = collapseRepeats(st);
      const stReversed = reverseStr(st);
      if (
        joinedNormSlices.includes(st) ||
        noteTokens.some(
          (nt) =>
            nt === st ||
            (nt.length >= st.length && collapseRepeats(nt) === stCollapsed) ||
            (st.length >= 5 && nt === stReversed) ||
            isAdjacentSwap(nt, st) ||
            (st.length >= 4 && isSingleEditBypass(nt, st)),
        )
      ) {
        return {
          ok: false,
          code: 'FORBIDDEN_SUSPECT',
          matchedTerm: rawName,
          error: `Ghi chú "${clean}" bị chặn: trùng hoặc gần giống tên nghi phạm [${rawName}]!`,
        };
      }
    }
  }

  // Rule C: Chặn tên thẻ Hung khí / Tang vật, cụm 2 từ liên tiếp & từ khóa gốc trên bàn
  const cards = Array.isArray(context.cards) ? context.cards : [];
  const failCard = (card, matchedTerm, error) => ({
    ok: false,
    code: 'FORBIDDEN_CARD',
    error,
    matchedCard: {
      id: card.id,
      name: card.name,
      cardType: card.cardType || null,
      ownerId: card.ownerId || null,
      ownerName: card.ownerName || null,
    },
    matchedTerm,
  });

  for (const card of cards) {
    if (!card || !card.name) continue;
    const rawCard = String(card.name).normalize('NFC').trim();
    const cNorm = normalizeText(rawCard);
    const cCompact = cNorm.replace(/\s+/g, '');
    const cCollapsed = collapseRepeats(cCompact);
    if (!cCompact) continue;

    // 1. Trùng nguyên tên thẻ (kể cả bỏ dấu, dính liền, tách chữ, leetspeak)
    for (let i = 0; i < noteVariants.length; i += 1) {
      const vNorm = noteVariants[i];
      const vCompact = noteCompacts[i];
      if (
        (cNorm.length >= 3 && (vNorm === cNorm || vNorm.includes(cNorm))) ||
        (cCompact.length >= 4 && vCompact.includes(cCompact))
      ) {
        return failCard(card, rawCard, `Ghi chú "${clean}" bị chặn: trùng/chứa tên thẻ [${rawCard}] trên bàn!`);
      }
    }
    if (
      cCompact.length >= 4 &&
      (joinedNormSlices.includes(cCompact) ||
        joinedNormSlices.some((sl) => sl.length >= cCompact.length && collapseRepeats(sl) === cCollapsed))
    ) {
      return failCard(card, rawCard, `Ghi chú "${clean}" bị chặn: tách/lặp chữ lách thẻ [${rawCard}] trên bàn!`);
    }

    const cRawTokens = rawCard.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
    const cTokens = cRawTokens.map((t) => normalizeText(t)).filter(Boolean);

    // 2. Cụm 2 từ liên tiếp (ví dụ: "dao gam", "van tay", "nhan cuoi")
    if (cTokens.length >= 2) {
      for (let i = 0; i < cTokens.length - 1; i += 1) {
        const pairCompact = cTokens[i] + cTokens[i + 1];
        if (pairCompact.length < 4) continue;
        const pairCollapsed = collapseRepeats(pairCompact);
        const pairReversed = reverseStr(pairCompact);
        const pairRaw = `${cRawTokens[i]} ${cRawTokens[i + 1]}`;
        if (
          noteCompacts.some((nc) => nc.includes(pairCompact)) ||
          joinedNormSlices.includes(pairCompact) ||
          noteTokens.some(
            (nt) =>
              nt === pairCompact ||
              (nt.length >= pairCompact.length && collapseRepeats(nt) === pairCollapsed) ||
              (pairCompact.length >= 5 && nt === pairReversed) ||
              isAdjacentSwap(nt, pairCompact) ||
              isSingleEditBypass(nt, pairCompact),
          )
        ) {
          return failCard(
            card,
            pairRaw,
            `Ghi chú "${clean}" bị chặn: trùng cụm từ "${pairRaw}" của thẻ [${rawCard}]!`,
          );
        }
      }
    }

    // 3. Từ khóa gốc ý nghĩa riêng lẻ
    for (let i = 0; i < cTokens.length; i += 1) {
      const vt = cTokens[i];
      const rawVt = cRawTokens[i] || vt;
      const rawVtLower = rawVt.toLowerCase();
      if (vt.length < 2) continue;
      if (VI_CLASSIFIER_STOPWORDS.has(vt) || VI_SHORT_STOPWORDS_EXACT.has(rawVtLower)) continue;

      if (vt.length === 2) {
        if (noteLowerTokens.includes(rawVtLower) || lowerSingleSlices.includes(rawVtLower)) {
          return failCard(
            card,
            rawVt,
            `Ghi chú "${clean}" bị chặn: trùng từ khóa "${rawVt}" của thẻ [${rawCard}]!`,
          );
        }
        continue;
      }

      const vtCollapsed = collapseRepeats(vt);
      const vtReversed = reverseStr(vt);
      if (
        joinedNormSlices.includes(vt) ||
        noteTokens.some(
          (nt) =>
            nt.length >= 3 &&
            !VI_CLASSIFIER_STOPWORDS.has(nt) &&
            (nt === vt ||
              (nt.length >= vt.length && collapseRepeats(nt) === vtCollapsed) ||
              (vt.length >= 5 && nt === vtReversed) ||
              isAdjacentSwap(nt, vt) ||
              (vt.length >= 5 && isSingleEditBypass(nt, vt))),
        )
      ) {
        return failCard(
          card,
          rawVt,
          `Ghi chú "${clean}" bị chặn: trùng hoặc gần giống từ khóa "${rawVt}" của thẻ [${rawCard}]!`,
        );
      }
    }
  }

  return { ok: true, clean };
}

module.exports = {
  DC_LIMITS,
  DC_ROLES,
  DC_ROLE_META,
  DC_TEAMS,
  DC_PHASES,
  DC_PHASE_DURATIONS_MS,
  DC_ALLOWED_CARDS_PER_TYPE,
  DC_ALLOWED_ROUND_SEC,
  DC_ALLOWED_NOTE_CHAR_LIMITS,
  DC_ROLE_PRESETS,
  getRecommendedConfigForCount,
  getPresetConfig,
  createDefaultDCConfig,
  countRoleDistribution,
  validateDCConfig,
  cleanNoteText,
  normalizeText,
  validateForensicNote,
};
