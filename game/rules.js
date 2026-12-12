'use strict';

const PLAYER_LIMITS = Object.freeze({
  MIN: 2,
  MAX: 8,
});

const ROLES = Object.freeze({
  DUKE: Object.freeze({
    id: 'DUKE',
    name: 'Công tước',
    color: '#a855f7',
    shortDesc: 'Thu thuế +3 xu; Chặn Viện trợ nước ngoài.',
  }),
  ASSASSIN: Object.freeze({
    id: 'ASSASSIN',
    name: 'Sát thủ',
    color: '#ef4444',
    shortDesc: 'Trả 3 xu để ám sát 1 lá bài của đối thủ.',
  }),
  CAPTAIN: Object.freeze({
    id: 'CAPTAIN',
    name: 'Đại úy',
    color: '#3b82f6',
    shortDesc: 'Cướp tối đa 2 xu; Chặn bị cướp.',
  }),
  AMBASSADOR: Object.freeze({
    id: 'AMBASSADOR',
    name: 'Đại sứ',
    color: '#10b981',
    shortDesc: 'Rút 2 lá đổi bài; Chặn bị cướp.',
  }),
  CONTESSA: Object.freeze({
    id: 'CONTESSA',
    name: 'Bá tước',
    color: '#f59e0b',
    shortDesc: 'Chặn Ám sát nhắm vào bản thân.',
  }),
  INQUISITOR: Object.freeze({
    id: 'INQUISITOR',
    name: 'Thanh tra',
    color: '#06b6d4',
    shortDesc: 'Đổi 1 lá hoặc Kiểm tra & ép đổi/tráo bài đối thủ; Chặn bị cướp.',
  }),
});

const ROLE_MODES = Object.freeze({
  6: Object.freeze(['DUKE', 'ASSASSIN', 'CAPTAIN', 'AMBASSADOR', 'CONTESSA', 'INQUISITOR']),
  5: Object.freeze(['DUKE', 'ASSASSIN', 'CAPTAIN', 'AMBASSADOR', 'CONTESSA']),
});

const FACTIONS = Object.freeze({
  LOYALIST: Object.freeze({
    id: 'LOYALIST',
    name: 'Trung thành',
    color: '#38bdf8',
  }),
  REFORMIST: Object.freeze({
    id: 'REFORMIST',
    name: 'Cải cách',
    color: '#fb7185',
  }),
});

const PHASES = Object.freeze({
  LOBBY: 'LOBBY',
  FIRST_PLAYER_PICK: 'FIRST_PLAYER_PICK',
  FIRST_PLAYER_RESULT: 'FIRST_PLAYER_RESULT',
  WAITING_ACTION: 'WAITING_ACTION',
  REACTION_CHALLENGE: 'REACTION_CHALLENGE',
  REACTION_BLOCK: 'REACTION_BLOCK',
  RESOLVE_LOSE_CARD: 'RESOLVE_LOSE_CARD',
  RESOLVE_EXCHANGE: 'RESOLVE_EXCHANGE',
  RESOLVE_EXAMINE_PICK: 'RESOLVE_EXAMINE_PICK',
  RESOLVE_EXAMINE_DECIDE: 'RESOLVE_EXAMINE_DECIDE',
  GAME_OVER: 'GAME_OVER',
});

const DEFAULT_TIMERS_MS = Object.freeze({
  FIRST_PLAYER_PICK: 120000,
  FIRST_PLAYER_RESULT: 4500,
  WAITING_ACTION: 90000,
  REACTION_CHALLENGE: 90000,
  REACTION_BLOCK: 90000,
  RESOLVE_CARD: 60000,
});

const ACTIONS = Object.freeze({
  INCOME: Object.freeze({
    id: 'INCOME',
    name: 'Thu nhập',
    shortDesc: '+1 xu (không thể chặn/thách thức)',
    cost: 0,
    needsTarget: false,
    hostile: false,
    claimRole: null,
    blockableBy: [],
    reformationOnly: false,
    roleMode6Only: false,
    reverseChallenge: false,
  }),
  FOREIGN_AID: Object.freeze({
    id: 'FOREIGN_AID',
    name: 'Viện trợ',
    shortDesc: '+2 xu (bị Công tước khác phe chặn)',
    cost: 0,
    needsTarget: false,
    hostile: false,
    claimRole: null,
    blockableBy: ['DUKE'],
    reformationOnly: false,
    roleMode6Only: false,
    reverseChallenge: false,
  }),
  COUP: Object.freeze({
    id: 'COUP',
    name: 'Đảo chính',
    shortDesc: 'Trả 7 xu, ép mục tiêu lật 1 lá (không chặn/thách thức)',
    cost: 7,
    needsTarget: true,
    hostile: true,
    claimRole: null,
    blockableBy: [],
    reformationOnly: false,
    roleMode6Only: false,
    reverseChallenge: false,
  }),
  TAX: Object.freeze({
    id: 'TAX',
    name: 'Thu thuế (Công tước)',
    shortDesc: '+3 xu',
    cost: 0,
    needsTarget: false,
    hostile: false,
    claimRole: 'DUKE',
    blockableBy: [],
    reformationOnly: false,
    roleMode6Only: false,
    reverseChallenge: false,
  }),
  ASSASSINATE: Object.freeze({
    id: 'ASSASSINATE',
    name: 'Ám sát (Sát thủ)',
    shortDesc: 'Trả 3 xu, giết 1 lá của mục tiêu (Bá tước chặn)',
    cost: 3,
    needsTarget: true,
    hostile: true,
    claimRole: 'ASSASSIN',
    blockableBy: ['CONTESSA'],
    reformationOnly: false,
    roleMode6Only: false,
    reverseChallenge: false,
  }),
  STEAL: Object.freeze({
    id: 'STEAL',
    name: 'Cướp (Đại úy)',
    shortDesc: 'Cướp tối đa 2 xu (Đại úy/Đại sứ/Thanh tra chặn)',
    cost: 0,
    needsTarget: true,
    hostile: true,
    claimRole: 'CAPTAIN',
    blockableBy: ['CAPTAIN', 'AMBASSADOR', 'INQUISITOR'],
    reformationOnly: false,
    roleMode6Only: false,
    reverseChallenge: false,
  }),
  EXCHANGE_AMBASSADOR: Object.freeze({
    id: 'EXCHANGE_AMBASSADOR',
    name: 'Đổi bài (Đại sứ)',
    shortDesc: 'Rút 2 lá từ chồng bài, giữ lại số lá úp hiện có',
    cost: 0,
    needsTarget: false,
    hostile: false,
    claimRole: 'AMBASSADOR',
    blockableBy: [],
    reformationOnly: false,
    roleMode6Only: false,
    reverseChallenge: false,
  }),
  EXCHANGE_INQUISITOR: Object.freeze({
    id: 'EXCHANGE_INQUISITOR',
    name: 'Đổi bài (Thanh tra)',
    shortDesc: 'Rút 1 lá từ chồng bài, tùy chọn giữ hoặc trả',
    cost: 0,
    needsTarget: false,
    hostile: false,
    claimRole: 'INQUISITOR',
    blockableBy: [],
    reformationOnly: false,
    roleMode6Only: true,
    reverseChallenge: false,
  }),
  EXAMINE: Object.freeze({
    id: 'EXAMINE',
    name: 'Kiểm tra (Thanh tra)',
    shortDesc: 'Soi 1 lá úp của mục tiêu: giữ nguyên / ép đổi / tráo tay',
    cost: 0,
    needsTarget: true,
    hostile: true,
    claimRole: 'INQUISITOR',
    blockableBy: [],
    reformationOnly: false,
    roleMode6Only: true,
    reverseChallenge: false,
  }),
  CONVERT_SELF: Object.freeze({
    id: 'CONVERT_SELF',
    name: 'Tự đổi phe',
    shortDesc: 'Trả 1 xu vào Quỹ dự trữ để đổi phe bản thân',
    cost: 1,
    needsTarget: false,
    hostile: false,
    claimRole: null,
    blockableBy: [],
    reformationOnly: true,
    roleMode6Only: false,
    reverseChallenge: false,
  }),
  CONVERT_OTHER: Object.freeze({
    id: 'CONVERT_OTHER',
    name: 'Ép đổi phe',
    shortDesc: 'Trả 2 xu vào Quỹ dự trữ để ép đổi phe 1 người khác',
    cost: 2,
    needsTarget: true,
    hostile: false,
    claimRole: null,
    blockableBy: [],
    reformationOnly: true,
    roleMode6Only: false,
    reverseChallenge: false,
  }),
  EMBEZZLE: Object.freeze({
    id: 'EMBEZZLE',
    name: 'Tham nhũng',
    shortDesc: 'Lấy toàn bộ Quỹ dự trữ (tuyên bố KHÔNG có Công tước)',
    cost: 0,
    needsTarget: false,
    hostile: false,
    claimRole: 'NO_DUKE',
    blockableBy: [],
    reformationOnly: true,
    roleMode6Only: false,
    reverseChallenge: true,
  }),
});

/**
 * Suggest 3 copies/role for 2-6 players, 4 copies/role for 7-8 players.
 */
function getRecommendedCopies(playerCount) {
  return playerCount >= 7 ? 4 : 3;
}

function getActiveRoles(roleMode) {
  return ROLE_MODES[roleMode] || ROLE_MODES[6];
}

function getTotalDeckSize(roleMode, copiesPerRole) {
  return getActiveRoles(roleMode).length * copiesPerRole;
}

/**
 * Fisher-Yates shuffle returning a new shuffled array.
 */
function shuffle(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function buildDeck(roleMode, copiesPerRole) {
  const roles = getActiveRoles(roleMode);
  const deck = [];
  for (const role of roles) {
    for (let i = 0; i < copiesPerRole; i += 1) {
      deck.push(role);
    }
  }
  return shuffle(deck);
}

function isAllAliveSameFaction(players) {
  const factions = new Set();
  for (const p of players) {
    if (p.alive && p.faction) {
      factions.add(p.faction);
    }
  }
  return factions.size <= 1;
}

function canTargetHostile(state, actor, target) {
  if (!actor || !target || !actor.alive || !target.alive) return false;
  if (actor.id === target.id) return false;
  if (!state.config.reformation) return true;
  if (isAllAliveSameFaction(state.players)) return true;
  return actor.faction !== target.faction;
}

function canBlockForeignAid(state, actor, blocker) {
  if (!actor || !blocker || !blocker.alive) return false;
  if (actor.id === blocker.id) return false;
  if (!state.config.reformation) return true;
  if (isAllAliveSameFaction(state.players)) return true;
  return actor.faction !== blocker.faction;
}

function getValidBlockRoles(state, actionId, blocker, actor, target) {
  if (!blocker || !blocker.alive) return [];
  const activeRoles = getActiveRoles(state.config.roleMode);

  if (actionId === 'FOREIGN_AID') {
    return canBlockForeignAid(state, actor, blocker) ? ['DUKE'] : [];
  }
  if (actionId === 'ASSASSINATE') {
    if (!target || blocker.id !== target.id) return [];
    return ['CONTESSA'];
  }
  if (actionId === 'STEAL') {
    if (!target || blocker.id !== target.id) return [];
    return ['CAPTAIN', 'AMBASSADOR', 'INQUISITOR'].filter((r) => activeRoles.includes(r));
  }
  return [];
}

function getValidTargetsForAction(state, actor, actionId) {
  const def = ACTIONS[actionId];
  if (!def || !def.needsTarget) return [];

  return state.players
    .filter((target) => {
      if (!target.alive || target.id === actor.id) return false;
      if (actionId === 'CONVERT_OTHER') return true;
      if (!canTargetHostile(state, actor, target)) return false;
      if (actionId === 'STEAL' && target.coins < 1) return false;
      return true;
    })
    .map((p) => p.id);
}

function validateAction(state, actorId, actionId, targetId = null) {
  if (state.phase !== PHASES.WAITING_ACTION) {
    return { valid: false, reason: 'Hiện không phải pha chọn hành động.' };
  }

  const currentActor = state.players[state.currentTurnIndex];
  if (!currentActor || currentActor.id !== actorId) {
    return { valid: false, reason: 'Chưa đến lượt của bạn.' };
  }
  if (!currentActor.alive) {
    return { valid: false, reason: 'Bạn đã bị loại khỏi ván.' };
  }

  const def = ACTIONS[actionId];
  if (!def) {
    return { valid: false, reason: 'Hành động không hợp lệ.' };
  }

  if (currentActor.coins >= 10 && actionId !== 'COUP') {
    return { valid: false, reason: 'Bạn có từ 10 xu trở lên, bắt buộc phải Đảo chính (Coup).' };
  }

  if (def.roleMode6Only && state.config.roleMode !== 6) {
    return { valid: false, reason: 'Chế độ 5 nhân vật không có Thanh tra.' };
  }

  if (def.reformationOnly && !state.config.reformation) {
    return { valid: false, reason: 'Chế độ Phe phái đang tắt.' };
  }

  if (actionId === 'EMBEZZLE' && state.treasury <= 0) {
    return { valid: false, reason: 'Quỹ dự trữ đang trống (0 xu).' };
  }

  if (currentActor.coins < def.cost) {
    return { valid: false, reason: `Không đủ xu (cần ${def.cost} xu).` };
  }

  if (def.needsTarget) {
    const validTargets = getValidTargetsForAction(state, currentActor, actionId);
    if (validTargets.length === 0) {
      if (actionId === 'STEAL') {
        return { valid: false, reason: 'Không có đối thủ hợp lệ còn xu để cướp.' };
      }
      return { valid: false, reason: 'Không có mục tiêu hợp lệ.' };
    }
    if (!targetId) {
      return { valid: false, reason: 'Cần chọn mục tiêu.' };
    }
    if (!validTargets.includes(targetId)) {
      if (state.config.reformation && def.hostile && !isAllAliveSameFaction(state.players)) {
        const chosen = state.players.find((p) => p.id === targetId);
        if (chosen && chosen.alive && chosen.faction === currentActor.faction) {
          return { valid: false, reason: 'Không thể tấn công đồng minh cùng phe.' };
        }
      }
      return { valid: false, reason: 'Mục tiêu không hợp lệ.' };
    }
  }

  return { valid: true };
}

function getAvailableActionsForPlayer(state, playerId) {
  const actor = state.players.find((p) => p.id === playerId);
  if (!actor) return [];

  return Object.keys(ACTIONS)
    .filter((actionId) => {
      const def = ACTIONS[actionId];
      if (def.roleMode6Only && state.config.roleMode !== 6) return false;
      if (def.reformationOnly && !state.config.reformation) return false;
      return true;
    })
    .map((actionId) => {
      const def = ACTIONS[actionId];
      if (state.phase !== PHASES.WAITING_ACTION) {
        return { actionId, enabled: false, reason: 'Chưa tới lượt hành động.', validTargetIds: [] };
      }
      const currentActor = state.players[state.currentTurnIndex];
      if (!currentActor || currentActor.id !== playerId || !actor.alive) {
        return { actionId, enabled: false, reason: 'Chưa đến lượt của bạn.', validTargetIds: [] };
      }
      if (actor.coins >= 10 && actionId !== 'COUP') {
        return {
          actionId,
          enabled: false,
          reason: 'Có từ 10 xu trở lên: bắt buộc Đảo chính.',
          validTargetIds: [],
        };
      }
      if (actionId === 'EMBEZZLE' && state.treasury <= 0) {
        return { actionId, enabled: false, reason: 'Quỹ dự trữ đang có 0 xu.', validTargetIds: [] };
      }
      if (actor.coins < def.cost) {
        return { actionId, enabled: false, reason: `Cần ${def.cost} xu.`, validTargetIds: [] };
      }
      if (def.needsTarget) {
        const validTargetIds = getValidTargetsForAction(state, actor, actionId);
        if (validTargetIds.length === 0) {
          return {
            actionId,
            enabled: false,
            reason:
              actionId === 'STEAL'
                ? 'Không có đối thủ hợp lệ còn xu.'
                : 'Không có mục tiêu hợp lệ.',
            validTargetIds: [],
          };
        }
        return { actionId, enabled: true, validTargetIds };
      }
      return { actionId, enabled: true, validTargetIds: [] };
    });
}

module.exports = {
  PLAYER_LIMITS,
  ROLES,
  ROLE_MODES,
  FACTIONS,
  PHASES,
  DEFAULT_TIMERS_MS,
  ACTIONS,
  getRecommendedCopies,
  getActiveRoles,
  getTotalDeckSize,
  shuffle,
  buildDeck,
  isAllAliveSameFaction,
  canTargetHostile,
  canBlockForeignAid,
  getValidBlockRoles,
  getValidTargetsForAction,
  validateAction,
  getAvailableActionsForPlayer,
};
