'use strict';

const SH_LIMITS = {
  MIN: 5,
  MAX: 10,
};

const SH_PARTIES = {
  LIBERAL: 'LIBERAL',
  FASCIST: 'FASCIST',
};

const SH_ROLES = {
  LIBERAL: {
    id: 'LIBERAL',
    name: 'Phe Tự do',
    icon: '🕊️',
    party: SH_PARTIES.LIBERAL,
    shortDesc: 'Thuộc Phe Tự do. Ban hành 5 Chính sách Tự do hoặc hành hình Hitler để thắng.',
  },
  FASCIST: {
    id: 'FASCIST',
    name: 'Phe Phát xít',
    icon: '🦅',
    party: SH_PARTIES.FASCIST,
    shortDesc: 'Thuộc Phe Phát xít. Phối hợp ban hành 6 Chính sách Phát xít hoặc đưa Hitler làm Thủ tướng (khi ≥ 3 CS Phát xít).',
  },
  HITLER: {
    id: 'HITLER',
    name: 'Secret Hitler',
    icon: '🕶️',
    party: SH_PARTIES.FASCIST,
    shortDesc: 'Lãnh tụ bí mật của Phe Phát xít. Thẻ Phe vẫn ghi Phát xít; không để bị hành hình và cố lên làm Thủ tướng khi ≥ 3 CS Phát xít.',
  },
};

const SH_POWERS = {
  PEEK: 'PEEK',
  INVESTIGATE: 'INVESTIGATE',
  SPECIAL_ELECTION: 'SPECIAL_ELECTION',
  EXECUTION: 'EXECUTION',
  WIN: 'WIN',
};

const SH_PHASES = {
  LOBBY: 'LOBBY',
  SH_ROLE_REVEAL: 'SH_ROLE_REVEAL',
  SH_FIRST_PRESIDENT_PICK: 'SH_FIRST_PRESIDENT_PICK',
  SH_FIRST_PRESIDENT_RESULT: 'SH_FIRST_PRESIDENT_RESULT',
  SH_NOMINATE: 'SH_NOMINATE',
  SH_VOTE: 'SH_VOTE',
  SH_VOTE_RESULT: 'SH_VOTE_RESULT',
  SH_LEG_PRESIDENT: 'SH_LEG_PRESIDENT',
  SH_LEG_CHANCELLOR: 'SH_LEG_CHANCELLOR',
  SH_LEG_VETO_CONFIRM: 'SH_LEG_VETO_CONFIRM',
  SH_EXEC_PEEK: 'SH_EXEC_PEEK',
  SH_EXEC_INVESTIGATE: 'SH_EXEC_INVESTIGATE',
  SH_EXEC_INVESTIGATE_RESULT: 'SH_EXEC_INVESTIGATE_RESULT',
  SH_EXEC_SPECIAL_ELECTION: 'SH_EXEC_SPECIAL_ELECTION',
  SH_EXEC_KILL: 'SH_EXEC_KILL',
  GAME_OVER: 'GAME_OVER',
};

const SH_ELECTION_TIMER_OPTIONS = [30, 45, 60, 90];

const SH_REACTIONS = {
  TRUST: 'TRUST',
  SUSPECT: 'SUSPECT',
};

const SH_REACTION_COOLDOWN_MS = 2000;

const SH_BOARD_BRACKETS = [
  { key: '5-6', label: '5–6 người', playerCounts: [5, 6] },
  { key: '7-8', label: '7–8 người', playerCounts: [7, 8] },
  { key: '9-10', label: '9–10 người', playerCounts: [9, 10] },
];

const SH_DEFAULT_TIMERS_MS = {
  ROLE_REVEAL: 12000,
  FIRST_PLAYER_PICK: 15000,
  FIRST_PLAYER_RESULT: 4500,
  NOMINATE: 60000,
  VOTE: 60000,
  VOTE_RESULT: 4500,
  LEG_PRESIDENT: 45000,
  LEG_CHANCELLOR: 45000,
  LEG_VETO_CONFIRM: 30000,
  EXEC_ACTION: 45000,
  EXEC_RESULT: 15000,
};

function getRoleDistribution(playerCount) {
  const n = Math.max(SH_LIMITS.MIN, Math.min(SH_LIMITS.MAX, Number(playerCount) || SH_LIMITS.MIN));
  const table = {
    5: { liberal: 3, fascist: 1, hitler: 1 },
    6: { liberal: 4, fascist: 1, hitler: 1 },
    7: { liberal: 4, fascist: 2, hitler: 1 },
    8: { liberal: 5, fascist: 2, hitler: 1 },
    9: { liberal: 5, fascist: 3, hitler: 1 },
    10: { liberal: 6, fascist: 3, hitler: 1 },
  };
  return table[n];
}

function hitlerKnowsFascists(playerCount) {
  return Number(playerCount) <= 6;
}

function getBoardKey(playerCount) {
  const n = Number(playerCount) || SH_LIMITS.MIN;
  if (n <= 6) return '5-6';
  if (n <= 8) return '7-8';
  return '9-10';
}

const POWER_META = {
  [SH_POWERS.PEEK]: { icon: '👁️', label: 'Xem trước 3 CS' },
  [SH_POWERS.INVESTIGATE]: { icon: '🔍', label: 'Điều tra Phe' },
  [SH_POWERS.SPECIAL_ELECTION]: { icon: '🎖️', label: 'Bầu cử đặc biệt' },
  [SH_POWERS.EXECUTION]: { icon: '🔫', label: 'Hành hình' },
  [SH_POWERS.WIN]: { icon: '👑', label: 'Phát xít thắng' },
};

function getFascistTrack(playerCount) {
  const key = getBoardKey(playerCount);
  const tracks = {
    '5-6': [null, null, SH_POWERS.PEEK, SH_POWERS.EXECUTION, SH_POWERS.EXECUTION, SH_POWERS.WIN],
    '7-8': [null, SH_POWERS.INVESTIGATE, SH_POWERS.SPECIAL_ELECTION, SH_POWERS.EXECUTION, SH_POWERS.EXECUTION, SH_POWERS.WIN],
    '9-10': [SH_POWERS.INVESTIGATE, SH_POWERS.INVESTIGATE, SH_POWERS.SPECIAL_ELECTION, SH_POWERS.EXECUTION, SH_POWERS.EXECUTION, SH_POWERS.WIN],
  };

  return tracks[key].map((power, idx) => {
    const slot = idx + 1;
    const meta = power ? POWER_META[power] : null;
    return {
      slot,
      power,
      icon: meta ? meta.icon : '',
      label: meta ? meta.label : 'Không quyền hạn',
      hitlerZone: slot >= 3,
      vetoUnlock: slot === 5,
    };
  });
}

function getAllBoardPreviews() {
  return SH_BOARD_BRACKETS.map((bracket) => {
    const sampleCount = bracket.playerCounts[0];
    return {
      key: bracket.key,
      label: bracket.label,
      playerCounts: bracket.playerCounts.slice(),
      distributions: bracket.playerCounts.map((n) => ({
        players: n,
        ...getRoleDistribution(n),
      })),
      hitlerKnowsFascists: hitlerKnowsFascists(sampleCount),
      fascistTrack: getFascistTrack(sampleCount),
    };
  });
}

function createPolicyDeck() {
  const deck = [];
  for (let i = 0; i < 6; i += 1) deck.push(SH_PARTIES.LIBERAL);
  for (let i = 0; i < 11; i += 1) deck.push(SH_PARTIES.FASCIST);
  return deck;
}

function createDefaultSHConfig() {
  return {
    electionTimerSec: 60,
  };
}

function validateSHConfig(playerCount) {
  if (playerCount < SH_LIMITS.MIN) {
    return {
      ok: false,
      error: `Secret Hitler cần tối thiểu ${SH_LIMITS.MIN} người chơi (hiện có ${playerCount}).`,
    };
  }
  if (playerCount > SH_LIMITS.MAX) {
    return {
      ok: false,
      error: `Secret Hitler hỗ trợ tối đa ${SH_LIMITS.MAX} người chơi (hiện có ${playerCount}).`,
    };
  }
  return { ok: true };
}

module.exports = {
  SH_LIMITS,
  SH_PARTIES,
  SH_ROLES,
  SH_POWERS,
  SH_PHASES,
  SH_ELECTION_TIMER_OPTIONS,
  SH_DEFAULT_TIMERS_MS,
  SH_REACTIONS,
  SH_REACTION_COOLDOWN_MS,
  SH_BOARD_BRACKETS,
  getRoleDistribution,
  hitlerKnowsFascists,
  getBoardKey,
  getFascistTrack,
  getAllBoardPreviews,
  createPolicyDeck,
  createDefaultSHConfig,
  validateSHConfig,
};
