'use strict';

const WW_LIMITS = {
  MIN: 5,
  MAX: 10,
};

const WW_TEAMS = {
  WOLF: 'WOLF',
  VILLAGE: 'VILLAGE',
  FOOL: 'FOOL',
};

const WW_ROLES = {
  WEREWOLF: {
    id: 'WEREWOLF',
    name: 'Ma Sói',
    icon: '🐺',
    team: WW_TEAMS.WOLF,
    seerResult: WW_TEAMS.WOLF,
    power: -6,
    shortDesc: 'Cùng bầy chọn 1 người để cắn mỗi đêm.',
    detailDesc:
      'Thuộc Phe Sói. Mỗi đêm cùng đồng đội chọn 1 người không thuộc phe Sói để cắn. Nếu các Sói chọn khác nhau và hòa phiếu, có thêm 30 giây quyết định; hết 30s vẫn hòa thì đêm đó không cắn được ai.',
  },
  WOLF_SEER: {
    id: 'WOLF_SEER',
    name: 'Sói Tiên Tri',
    icon: '👁️',
    team: WW_TEAMS.WOLF,
    seerResult: WW_TEAMS.WOLF,
    power: -8,
    shortDesc: 'Cắn cùng bầy & soi chính xác chức năng 1 người mỗi đêm.',
    detailDesc:
      'Thuộc Phe Sói. Ngoài việc đi săn cùng bầy Sói, Sói Tiên Tri có lượt riêng mỗi đêm để soi 1 người và biết chính xác vai trò thật của họ (VD: Tiên tri, Phù thủy, Bảo vệ...).',
  },
  CURSED_WOLF: {
    id: 'CURSED_WOLF',
    name: 'Sói Nguyền',
    icon: '🩸',
    team: WW_TEAMS.WOLF,
    seerResult: WW_TEAMS.WOLF,
    power: -9,
    shortDesc: '1 lần/trận nguyền nạn nhân bị Sói cắn biến thành Ma Sói.',
    detailDesc:
      'Thuộc Phe Sói. Một lần duy nhất trong cả trận, ở lượt riêng sau pha Sói cắn, có thể chọn nguyền nạn nhân vừa bị cắn (nếu chưa bị Bảo vệ chặn) để biến họ thành Ma Sói thay vì giết chết.',
  },
  STEALTH_WOLF: {
    id: 'STEALTH_WOLF',
    name: 'Sói Ẩn Mình',
    icon: '🌫️',
    team: WW_TEAMS.WOLF,
    seerResult: WW_TEAMS.VILLAGE,
    power: -8,
    shortDesc: 'Cắn cùng bầy; bị Tiên tri soi sẽ hiện kết quả là Phe Dân.',
    detailDesc:
      'Thuộc Phe Sói. Đi săn cùng bầy Sói vào ban đêm, nhưng sở hữu nội tại ẩn thân: khi Tiên tri soi sẽ nhận được kết quả là Phe Dân.',
  },
  VILLAGER: {
    id: 'VILLAGER',
    name: 'Dân làng',
    icon: '🧑‍🌾',
    team: WW_TEAMS.VILLAGE,
    seerResult: WW_TEAMS.VILLAGE,
    power: 1,
    shortDesc: 'Không có kỹ năng đêm; suy luận và bỏ phiếu ban ngày.',
    detailDesc:
      'Thuộc Phe Dân. Không thức dậy vào ban đêm. Dùng khả năng quan sát, lập luận ban ngày và lá phiếu treo cổ để tìm ra bầy Sói.',
  },
  GUARD: {
    id: 'GUARD',
    name: 'Bảo vệ',
    icon: '🛡️',
    team: WW_TEAMS.VILLAGE,
    seerResult: WW_TEAMS.VILLAGE,
    power: 3,
    shortDesc: 'Bảo vệ 1 người khỏi Sói cắn (không 2 đêm liên tiếp cùng 1 người).',
    detailDesc:
      'Thuộc Phe Dân. Mỗi đêm chọn 1 người để che chắn khỏi nanh Sói (và ngăn Sói Nguyền nguyền người đó). Không được bảo vệ cùng 1 người 2 đêm liên tiếp. Có thể tự bảo vệ mình nếu chủ phòng bật tùy chọn.',
  },
  SEER: {
    id: 'SEER',
    name: 'Tiên tri',
    icon: '🔮',
    team: WW_TEAMS.VILLAGE,
    seerResult: WW_TEAMS.VILLAGE,
    power: 7,
    shortDesc: 'Soi 1 người mỗi đêm, chỉ biết Phe Dân hay Phe Sói.',
    detailDesc:
      'Thuộc Phe Dân. Mỗi đêm chọn 1 người để soi, Quản trò chỉ báo họ thuộc Phe Sói hay Phe Dân (không biết chức năng cụ thể). Lưu ý: Sói Ẩn Mình và Thằng Ngố soi ra Phe Dân.',
  },
  WITCH: {
    id: 'WITCH',
    name: 'Phù thủy',
    icon: '🧪',
    team: WW_TEAMS.VILLAGE,
    seerResult: WW_TEAMS.VILLAGE,
    power: 5,
    shortDesc: 'Có 1 bình Cứu & 1 bình Độc (được dùng cả 2 trong cùng 1 đêm).',
    detailDesc:
      'Thuộc Phe Dân. Sở hữu 1 bình Cứu (thấy ai đang bị Sói cắn để cứu, được tự cứu mình) và 1 bình Độc (giết 1 người bất kỳ). Phù thủy được phép dùng cả 2 bình trong cùng một đêm.',
  },
  HUNTER: {
    id: 'HUNTER',
    name: 'Thợ săn',
    icon: '🎯',
    team: WW_TEAMS.VILLAGE,
    seerResult: WW_TEAMS.VILLAGE,
    power: 3,
    shortDesc: 'Khi chết được mở pha nổ súng kéo theo 1 người.',
    detailDesc:
      'Thuộc Phe Dân. Dù chết vào ban đêm hay bị treo cổ ban ngày, Thợ săn lập tức có 30 giây để chọn 1 người còn sống chết cùng mình.',
  },
  MUTE_WITCH: {
    id: 'MUTE_WITCH',
    name: 'Phù thủy câm',
    icon: '🤐',
    team: WW_TEAMS.VILLAGE,
    seerResult: WW_TEAMS.VILLAGE,
    power: 2,
    shortDesc: 'Khóa miệng 1 người suốt ngày hôm sau (không 2 đêm liên tiếp).',
    detailDesc:
      'Thuộc Phe Dân. Mỗi đêm chọn 1 người bị câm suốt ngày hôm sau: bị khóa Chat Làng và gắn nhãn Câm (vẫn được bỏ phiếu). Không được chọn cùng 1 người 2 đêm liên tiếp.',
  },
  FOOL: {
    id: 'FOOL',
    name: 'Thằng Ngố',
    icon: '🤡',
    team: WW_TEAMS.FOOL,
    seerResult: WW_TEAMS.VILLAGE,
    power: 0,
    shortDesc: 'Phe thứ 3: thắng ngay lập tức nếu bị treo cổ ban ngày.',
    detailDesc:
      'Thuộc Phe thứ 3 (độc lập). Nếu bị cả làng bỏ phiếu treo cổ vào ban ngày, Thằng Ngố thắng ngay lập tức. Nếu chết ban đêm thì thua. Tiên tri soi Thằng Ngố ra Phe Dân.',
  },
};

const WW_ROLE_LIST = [
  'WEREWOLF',
  'WOLF_SEER',
  'CURSED_WOLF',
  'STEALTH_WOLF',
  'VILLAGER',
  'GUARD',
  'SEER',
  'WITCH',
  'HUNTER',
  'MUTE_WITCH',
  'FOOL',
];

const WW_PHASES = {
  LOBBY: 'LOBBY',
  WW_ROLE_REVEAL: 'WW_ROLE_REVEAL',
  WW_NIGHT_GUARD: 'WW_NIGHT_GUARD',
  WW_NIGHT_WOLVES: 'WW_NIGHT_WOLVES',
  WW_NIGHT_WOLVES_TIEBREAK: 'WW_NIGHT_WOLVES_TIEBREAK',
  WW_NIGHT_CURSED_WOLF: 'WW_NIGHT_CURSED_WOLF',
  WW_NIGHT_WOLF_SEER: 'WW_NIGHT_WOLF_SEER',
  WW_NIGHT_SEER: 'WW_NIGHT_SEER',
  WW_NIGHT_WITCH: 'WW_NIGHT_WITCH',
  WW_NIGHT_MUTE_WITCH: 'WW_NIGHT_MUTE_WITCH',
  WW_HUNTER_SHOT: 'WW_HUNTER_SHOT',
  WW_DAY_DISCUSSION: 'WW_DAY_DISCUSSION',
  WW_DAY_VOTE: 'WW_DAY_VOTE',
  GAME_OVER: 'GAME_OVER',
};

const WW_NIGHT_STEPS = [
  'GUARD',
  'WOLVES',
  'CURSED_WOLF',
  'WOLF_SEER',
  'SEER',
  'WITCH',
  'MUTE_WITCH',
];

const WW_DEFAULT_TIMERS_MS = {
  ROLE_REVEAL: 10000,
  NIGHT_TURN: 45000,
  WOLF_TIEBREAK: 30000,
  HUNTER_SHOT: 30000,
  DAY_DISCUSSION: 300000,
  DAY_VOTE: 45000,
  FAKE_STEP_MIN: 8000,
  FAKE_STEP_MAX: 14000,
  MIN_MASK: 8000,
  INSPECT_READ_MS: 3500,
};

const WW_REACTIONS = {
  TRUST: 'TRUST',
  SUSPECT: 'SUSPECT',
  LYNCH: 'LYNCH',
};

const WW_REACTION_COOLDOWN_MS = 2000;

function isWolfRole(roleId) {
  return Boolean(WW_ROLES[roleId] && WW_ROLES[roleId].team === WW_TEAMS.WOLF);
}

function normalizeRoleCounts(rawCounts = {}) {
  const out = {};
  for (const roleId of WW_ROLE_LIST) {
    const val = Number(rawCounts[roleId]);
    out[roleId] = Number.isInteger(val) && val > 0 ? val : 0;
  }
  return out;
}

function getRecommendedRoleCounts(playerCount) {
  const n = Math.max(WW_LIMITS.MIN, Math.min(WW_LIMITS.MAX, Number(playerCount) || WW_LIMITS.MIN));
  const presets = {
    5: { WEREWOLF: 1, SEER: 1, GUARD: 1, VILLAGER: 2 },
    6: { WEREWOLF: 2, SEER: 1, GUARD: 1, WITCH: 1, VILLAGER: 1 },
    7: { WEREWOLF: 1, WOLF_SEER: 1, SEER: 1, GUARD: 1, WITCH: 1, HUNTER: 1, VILLAGER: 1 },
    8: { WEREWOLF: 1, WOLF_SEER: 1, SEER: 1, GUARD: 1, WITCH: 1, HUNTER: 1, MUTE_WITCH: 1, VILLAGER: 1 },
    9: { WEREWOLF: 1, WOLF_SEER: 1, STEALTH_WOLF: 1, SEER: 1, GUARD: 1, WITCH: 1, HUNTER: 1, MUTE_WITCH: 1, VILLAGER: 1 },
    10: { WEREWOLF: 1, WOLF_SEER: 1, CURSED_WOLF: 1, SEER: 1, GUARD: 1, WITCH: 1, HUNTER: 1, MUTE_WITCH: 1, FOOL: 1, VILLAGER: 1 },
  };
  return normalizeRoleCounts(presets[n]);
}

function createDefaultWWConfig(playerCount = WW_LIMITS.MIN) {
  return {
    mode: 'recommended',
    roleCounts: getRecommendedRoleCounts(playerCount),
    revealRoleOnDeath: false,
    guardSelfProtect: true,
  };
}

function computeBalance(rawCounts = {}) {
  const counts = normalizeRoleCounts(rawCounts);
  let score = 0;
  for (const roleId of WW_ROLE_LIST) {
    score += counts[roleId] * WW_ROLES[roleId].power;
  }
  if (Math.abs(score) <= 4) {
    return { score, level: 'balanced', label: 'Cân bằng tốt' };
  }
  if (score > 4) {
    return { score, level: 'village', label: 'Nghiêng về Phe Dân' };
  }
  return { score, level: 'wolf', label: 'Nghiêng về Phe Sói' };
}

function validateWWConfig(playerCount, wwConfig = {}) {
  const counts = normalizeRoleCounts(wwConfig.roleCounts);
  let totalRoles = 0;
  let wolfCount = 0;
  let nonWolfCount = 0;

  for (const roleId of WW_ROLE_LIST) {
    const c = counts[roleId];
    totalRoles += c;
    if (isWolfRole(roleId)) {
      wolfCount += c;
    } else {
      nonWolfCount += c;
    }
  }

  if (playerCount < WW_LIMITS.MIN) {
    return {
      ok: false,
      error: `Ma Sói cần tối thiểu ${WW_LIMITS.MIN} người chơi (hiện có ${playerCount}).`,
      totalRoles,
      wolfCount,
      nonWolfCount,
    };
  }
  if (playerCount > WW_LIMITS.MAX) {
    return {
      ok: false,
      error: `Ma Sói hỗ trợ tối đa ${WW_LIMITS.MAX} người chơi (hiện có ${playerCount}).`,
      totalRoles,
      wolfCount,
      nonWolfCount,
    };
  }
  if (totalRoles !== playerCount) {
    return {
      ok: false,
      error: `Tổng số vai đã chọn (${totalRoles}) phải bằng số người chơi (${playerCount}).`,
      totalRoles,
      wolfCount,
      nonWolfCount,
    };
  }
  if (wolfCount < 1) {
    return {
      ok: false,
      error: 'Ván Ma Sói phải có ít nhất 1 nhân vật thuộc Phe Sói.',
      totalRoles,
      wolfCount,
      nonWolfCount,
    };
  }
  if (wolfCount >= nonWolfCount) {
    return {
      ok: false,
      error: `Số Sói (${wolfCount}) phải ít hơn số người không phải Sói (${nonWolfCount}).`,
      totalRoles,
      wolfCount,
      nonWolfCount,
    };
  }

  return {
    ok: true,
    totalRoles,
    wolfCount,
    nonWolfCount,
  };
}

module.exports = {
  WW_LIMITS,
  WW_TEAMS,
  WW_ROLES,
  WW_ROLE_LIST,
  WW_PHASES,
  WW_NIGHT_STEPS,
  WW_DEFAULT_TIMERS_MS,
  WW_REACTIONS,
  WW_REACTION_COOLDOWN_MS,
  isWolfRole,
  normalizeRoleCounts,
  getRecommendedRoleCounts,
  createDefaultWWConfig,
  computeBalance,
  validateWWConfig,
};
