'use strict';

const crypto = require('crypto');
const {
  MEANS_CARDS,
  CLUE_CARDS,
  CAUSE_OF_DEATH_TILE,
  LOCATION_TILES,
  STANDARD_SCENE_TILES,
  EVENT_TILES,
  MEANS_BY_ID,
  CLUE_BY_ID,
  shuffle,
} = require('./cards');
const {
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
  validateForensicNote,
} = require('./rules');
const { initFxState, pushFxEvent, clearFxEvents, snapshotFxEvents } = require('../fxQueue');

const PING_DURATION_MS = 5000;
const PING_COOLDOWN_MS = 3000;
const MAX_LOGS = 100;
const MAX_CHAT = 80;

function cloneTile(tile) {
  if (!tile) return null;
  return {
    id: tile.id,
    kind: tile.kind,
    code: tile.code || null,
    title: tile.title,
    description: tile.description || null,
    options: Array.isArray(tile.options) ? tile.options.slice() : [],
  };
}

function createDeceptionEngine(onStateChange = () => {}, timersOverride = {}) {
  const timers = { ...DC_PHASE_DURATIONS_MS, ...timersOverride };
  const roomTimers = new Map();
  const pingCooldowns = new Map(); // `${roomCode}:${playerId}` -> ts

  function clearTimer(room) {
    const t = roomTimers.get(room.code);
    if (t) {
      clearTimeout(t);
      roomTimers.delete(room.code);
    }
    room.timerEndsAt = null;
  }

  function scheduleTimer(room, durationMs, fn) {
    clearTimer(room);
    if (!durationMs || durationMs <= 0) {
      room.timerEndsAt = null;
      return;
    }
    room.timerEndsAt = Date.now() + durationMs;
    const handle = setTimeout(() => {
      roomTimers.delete(room.code);
      room.timerEndsAt = null;
      fn();
    }, durationMs);
    if (typeof handle.unref === 'function') handle.unref();
    roomTimers.set(room.code, handle);
  }

  function ensureFxTarget(room) {
    if (!room.dc) return null;
    if (!Number.isInteger(room._dcFxSeq)) {
      room._dcFxSeq = 0;
    }
    return room.dc;
  }

  function emitFx(room, type, payload = {}) {
    const target = ensureFxTarget(room);
    if (!target) return;
    if (!Number.isInteger(room._dcFxSeq)) room._dcFxSeq = 0;
    target._fxSeq = room._dcFxSeq;
    pushFxEvent(target, type, payload, { maxSize: 24, seqKey: '_fxSeq', listKey: 'fxEvents' });
    room._dcFxSeq = target._fxSeq;
  }

  function addLog(room, text, type = 'info') {
    if (!Array.isArray(room.logs)) room.logs = [];
    room.logs.push({
      id: crypto.randomUUID(),
      text,
      type,
      at: Date.now(),
    });
    if (room.logs.length > MAX_LOGS) {
      room.logs.splice(0, room.logs.length - MAX_LOGS);
    }
  }

  function playerName(room, playerId) {
    const p = room.players.find((pl) => pl.id === playerId);
    return p ? p.name : 'Người chơi';
  }

  function getSuspects(room) {
    const dc = room.dc;
    if (!dc) return [];
    return room.players.filter((p) => p.id !== dc.forensicId);
  }

  function isEvilSuspectRole(role) {
    return (
      role === DC_ROLES.MURDERER ||
      role === DC_ROLES.ACCOMPLICE ||
      role === DC_ROLES.CLEVER_ACCOMPLICE ||
      role === DC_ROLES.INSIDE_MAN
    );
  }

  function isPoliceSuspectRole(role) {
    return (
      role === DC_ROLES.INVESTIGATOR ||
      role === DC_ROLES.WITNESS ||
      role === DC_ROLES.LAB_TECH
    );
  }

  function findPlayerByRole(room, role) {
    const dc = room.dc;
    if (!dc) return null;
    return room.players.find((p) => dc.playerState[p.id]?.role === role) || null;
  }

  function prunePings(dc, now = Date.now()) {
    if (!dc || !Array.isArray(dc.activePings)) return;
    dc.activePings = dc.activePings.filter((p) => p.expiresAt > now);
  }

  function nextBulletNumber(dc) {
    let maxNum = 0;
    for (const t of dc.activeTiles) {
      if (Number.isInteger(t.bulletNumber) && t.bulletNumber > maxNum) {
        maxNum = t.bulletNumber;
      }
    }
    return maxNum + 1;
  }

  function isCardCleared(dc, ownerId, cardType, cardId) {
    const ps = dc.playerState[ownerId];
    if (!ps || !ps.eliminatedCards) return false;
    const list = cardType === 'means' ? ps.eliminatedCards.means : ps.eliminatedCards.clue;
    return Array.isArray(list) && list.includes(cardId);
  }

  function getAllTableCards(room) {
    const dc = room.dc;
    if (!dc) return [];
    const cards = [];
    for (const p of room.players) {
      if (p.id === dc.forensicId) continue;
      const ps = dc.playerState[p.id];
      if (!ps) continue;
      for (const c of ps.meansCards || []) {
        cards.push({ id: c.id, name: c.name, cardType: 'means', ownerId: p.id, ownerName: p.name });
      }
      for (const c of ps.clueCards || []) {
        cards.push({ id: c.id, name: c.name, cardType: 'clue', ownerId: p.id, ownerName: p.name });
      }
    }
    return cards;
  }

  function syncConfigForPlayerCount(room) {
    if (!room.dcConfig) {
      room.dcConfig = createDefaultDCConfig();
    }
    const cfg = room.dcConfig;
    const validIds = new Set(room.players.map((p) => p.id));
    if (cfg.forensicPlayerId && !validIds.has(cfg.forensicPlayerId)) {
      cfg.forensicPlayerId = null;
    }
    if (cfg.rolePreset && cfg.rolePreset !== 'custom') {
      const presetFlags = getPresetConfig(cfg.rolePreset, room.players.length);
      Object.assign(cfg, presetFlags);
    }
    if (cfg.enableAccomplice && cfg.enableCleverAccomplice) {
      cfg.enableCleverAccomplice = false;
    }
  }

  function buildLobbyConfigView(room) {
    if (!room.dcConfig) {
      room.dcConfig = createDefaultDCConfig();
    }
    const cfg = room.dcConfig;
    const validIds = new Set(room.players.map((p) => p.id));
    if (cfg.forensicPlayerId && !validIds.has(cfg.forensicPlayerId)) {
      cfg.forensicPlayerId = null;
    }
    if (cfg.rolePreset && cfg.rolePreset !== 'custom') {
      const presetFlags = getPresetConfig(cfg.rolePreset, room.players.length);
      Object.assign(cfg, presetFlags);
    }
    const validation = validateDCConfig(cfg, room.players.length, room.players);
    return {
      forensicMode: cfg.forensicMode,
      forensicPlayerId: cfg.forensicPlayerId,
      cardsPerType: cfg.cardsPerType,
      roundDurationSec: cfg.roundDurationSec,
      enableForensicNote: Boolean(cfg.enableForensicNote),
      forensicNoteCharLimit: cfg.forensicNoteCharLimit,
      rolePreset: cfg.rolePreset,
      enableAccomplice: Boolean(cfg.enableAccomplice),
      enableCleverAccomplice: Boolean(cfg.enableCleverAccomplice),
      enableWitness: Boolean(cfg.enableWitness),
      enableLabTech: Boolean(cfg.enableLabTech),
      enableInsideMan: Boolean(cfg.enableInsideMan),
      enableEvents: Boolean(cfg.enableEvents),
      counts: validation.counts,
      validation: { ok: validation.ok, error: validation.error },
      recommended: getRecommendedConfigForCount(room.players.length),
    };
  }

  function updateConfig(room, requesterId, patch = {}) {
    if (room.phase !== DC_PHASES.LOBBY) {
      return { ok: false, error: 'Chỉ đổi cấu hình được khi đang ở sảnh chờ.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được chỉnh cấu hình.' };
    }
    if (!room.dcConfig) {
      room.dcConfig = createDefaultDCConfig();
    }
    const cfg = room.dcConfig;

    if (patch.forensicMode === 'random' || patch.forensicMode === 'host_pick') {
      cfg.forensicMode = patch.forensicMode;
      if (cfg.forensicMode === 'random') cfg.forensicPlayerId = null;
    }
    if (patch.forensicPlayerId !== undefined) {
      if (patch.forensicPlayerId === null || patch.forensicPlayerId === '') {
        cfg.forensicPlayerId = null;
      } else {
        const exists = room.players.some((p) => p.id === patch.forensicPlayerId);
        if (!exists) {
          return { ok: false, error: 'Không tìm thấy người chơi được chỉ định làm Pháp y.' };
        }
        cfg.forensicPlayerId = patch.forensicPlayerId;
        cfg.forensicMode = 'host_pick';
      }
    }

    if (patch.cardsPerType !== undefined) {
      const val = Number(patch.cardsPerType);
      if (!DC_ALLOWED_CARDS_PER_TYPE.includes(val)) {
        return { ok: false, error: 'Số thẻ mỗi loại chỉ chấp nhận 3, 4 hoặc 5.' };
      }
      cfg.cardsPerType = val;
    }

    if (patch.roundDurationSec !== undefined) {
      const val = Number(patch.roundDurationSec);
      if (!DC_ALLOWED_ROUND_SEC.includes(val)) {
        return { ok: false, error: 'Thời gian điều tra không hợp lệ.' };
      }
      cfg.roundDurationSec = val;
    }

    if (patch.enableForensicNote !== undefined) {
      cfg.enableForensicNote = Boolean(patch.enableForensicNote);
    }

    if (patch.forensicNoteCharLimit !== undefined) {
      const val = Number(patch.forensicNoteCharLimit);
      if (!DC_ALLOWED_NOTE_CHAR_LIMITS.includes(val)) {
        return { ok: false, error: 'Giới hạn ký tự ghi chú Pháp y chỉ chấp nhận 25 hoặc 30.' };
      }
      cfg.forensicNoteCharLimit = val;
    }

    if (patch.rolePreset !== undefined) {
      if (!DC_ROLE_PRESETS.includes(patch.rolePreset)) {
        return { ok: false, error: 'Gói vai trò không hợp lệ.' };
      }
      cfg.rolePreset = patch.rolePreset;
      if (patch.rolePreset !== 'custom') {
        Object.assign(cfg, getPresetConfig(patch.rolePreset, room.players.length));
      }
    }

    const roleKeys = [
      'enableAccomplice',
      'enableCleverAccomplice',
      'enableWitness',
      'enableLabTech',
      'enableInsideMan',
      'enableEvents',
    ];
    let touchedRoleFlag = false;
    for (const k of roleKeys) {
      if (patch[k] !== undefined) {
        cfg[k] = Boolean(patch[k]);
        touchedRoleFlag = true;
      }
    }
    if (touchedRoleFlag && patch.rolePreset === undefined) {
      cfg.rolePreset = 'custom';
    }
    // Mutually exclusive Accomplice vs Clever Accomplice
    if (patch.enableCleverAccomplice === true && cfg.enableAccomplice) {
      cfg.enableAccomplice = false;
    } else if (patch.enableAccomplice === true && cfg.enableCleverAccomplice) {
      cfg.enableCleverAccomplice = false;
    }

    onStateChange(room);
    return { ok: true };
  }

  function finishGame(room, winnerTeam, reason) {
    clearTimer(room);
    const dc = room.dc;
    dc.winnerTeam = winnerTeam;
    dc.winReason = reason;
    room.phase = DC_PHASES.GAME_OVER;
    addLog(room, `🏁 ${reason}`, winnerTeam === DC_TEAMS.POLICE ? 'success' : 'danger');
    emitFx(room, 'DC_GAME_OVER', { winnerTeam, reason });
    onStateChange(room);
  }

  function enterInvestigatePhase(room, resumeRemaining = false) {
    const dc = room.dc;
    room.phase = DC_PHASES.DC_INVESTIGATE;
    const roundSec = Number(room.dcConfig.roundDurationSec) || 0;

    if (roundSec <= 0) {
      clearTimer(room);
      dc.investigateRemainingMs = null;
      return;
    }

    const duration = resumeRemaining && Number.isFinite(dc.investigateRemainingMs) && dc.investigateRemainingMs > 0
      ? dc.investigateRemainingMs
      : roundSec * 1000;

    dc.investigateRemainingMs = duration;
    scheduleTimer(room, duration, () => {
      if (room.phase !== DC_PHASES.DC_INVESTIGATE) return;
      dc.investigateRemainingMs = 0;
      finishGame(room, DC_TEAMS.MURDERER, 'Hết thời gian điều tra mà Cảnh sát vẫn chưa phá được án! Phe Sát thủ thắng.');
    });
  }

  function pauseInvestigateTimer(room) {
    const dc = room.dc;
    if (!dc) return;
    const roundSec = Number(room.dcConfig.roundDurationSec) || 0;
    if (roundSec > 0 && room.timerEndsAt) {
      dc.investigateRemainingMs = Math.max(1000, room.timerEndsAt - Date.now());
    }
    clearTimer(room);
  }

  function applyInsideManIfPending(room) {
    const dc = room.dc;
    if (!dc || !dc.insideManStrip || dc.insideManStrip.applied) return;
    const targetId = dc.insideManStrip.targetPlayerId;
    const targetPs = dc.playerState[targetId];
    if (targetPs && targetPs.hasBadge) {
      targetPs.hasBadge = false;
      dc.insideManStrip.applied = true;
      const tName = playerName(room, targetId);
      addLog(room, `🕵️ Nội gián đã ra tay! ${tName} bị tước mất Huy hiệu trước khi điều tra.`, 'warn');
      emitFx(room, 'DC_INSIDE_MAN_STRIP', { targetPlayerId: targetId, targetName: tName });
    }
  }

  function checkAllPoliceOutOfBadges(room) {
    const dc = room.dc;
    const policeWithBadge = getSuspects(room).filter((p) => {
      const ps = dc.playerState[p.id];
      return ps && isPoliceSuspectRole(ps.role) && ps.hasBadge;
    });
    return policeWithBadge.length === 0;
  }

  function popNextStandardTile(dc) {
    while (dc.sceneDeck.length > 0) {
      const idx = dc.sceneDeck.findIndex((t) => t.kind === 'scene');
      if (idx === -1) return null;
      const [tile] = dc.sceneDeck.splice(idx, 1);
      return tile;
    }
    return null;
  }

  function enterForensicAddClue(room, bonusAddAfter = 0) {
    const dc = room.dc;
    const nextTile = popNextStandardTile(dc);
    if (!nextTile) {
      addLog(room, '📚 Đã hết bảng Hiện trường dự phòng — tiếp tục điều tra với các bảng đang mở.', 'info');
      dc.pendingAddTile = null;
      dc.pendingEvent = null;
      enterInvestigatePhase(room, true);
      onStateChange(room);
      return;
    }
    dc.pendingAddTile = cloneTile(nextTile);
    dc.pendingBonusAdds = Math.max(0, Number(bonusAddAfter) || 0);
    dc.pendingEvent = null;
    room.phase = DC_PHASES.DC_FORENSIC_ADD_CLUE;
    addLog(room, `🧩 Đợt gợi ý #${dc.clueWave}: Pháp y đang chọn manh mối trên bảng [${nextTile.title}].`, 'info');
    scheduleTimer(room, timers.DC_FORENSIC_ADD_CLUE, () => {
      if (room.phase !== DC_PHASES.DC_FORENSIC_ADD_CLUE) return;
      commitAddClueBullet(room, 0, true);
    });
    onStateChange(room);
  }

  function commitAddClueBullet(room, optionIndex, isAuto = false) {
    const dc = room.dc;
    if (!dc || !dc.pendingAddTile) {
      enterInvestigatePhase(room, true);
      onStateChange(room);
      return;
    }
    const idx = Math.max(0, Math.min(5, Number(optionIndex) || 0));
    const tile = {
      ...cloneTile(dc.pendingAddTile),
      bulletIndex: idx,
      bulletNumber: nextBulletNumber(dc),
      addedAtWave: dc.clueWave,
    };
    dc.activeTiles.push(tile);
    dc.pendingAddTile = null;
    const chosenLabel = tile.options[idx] || '';
    addLog(
      room,
      `📌 Pháp y đã thêm bảng [${tile.title}] → "${chosenLabel}"${isAuto ? ' (tự động hết giờ)' : ''}.`,
      'info',
    );
    emitFx(room, 'DC_TILE_ADDED', {
      tileId: tile.id,
      title: tile.title,
      optionLabel: chosenLabel,
      bulletNumber: tile.bulletNumber,
      wave: dc.clueWave,
    });

    if (dc.pendingBonusAdds > 0) {
      const rem = dc.pendingBonusAdds - 1;
      dc.pendingBonusAdds = 0;
      enterForensicAddClue(room, rem);
      return;
    }

    if (checkAllPoliceOutOfBadges(room)) {
      finishGame(room, DC_TEAMS.MURDERER, 'Tất cả Cảnh sát đã dùng hết Huy hiệu mà chưa phá được án! Phe Sát thủ thắng.');
      return;
    }

    enterInvestigatePhase(room, true);
    onStateChange(room);
  }

  function drawNextTileAndTransition(room) {
    const dc = room.dc;
    if (dc.sceneDeck.length === 0) {
      addLog(room, '📚 Đã hết bảng Hiện trường dự phòng — tiếp tục điều tra.', 'info');
      enterInvestigatePhase(room, true);
      onStateChange(room);
      return;
    }

    const drawn = dc.sceneDeck.shift();
    if (drawn.kind !== 'event') {
      dc.pendingAddTile = cloneTile(drawn);
      dc.pendingBonusAdds = 0;
      dc.pendingEvent = null;
      room.phase = DC_PHASES.DC_FORENSIC_ADD_CLUE;
      addLog(room, `🧩 Đợt gợi ý #${dc.clueWave}: Pháp y đang chọn manh mối trên bảng [${drawn.title}].`, 'info');
      scheduleTimer(room, timers.DC_FORENSIC_ADD_CLUE, () => {
        if (room.phase !== DC_PHASES.DC_FORENSIC_ADD_CLUE) return;
        commitAddClueBullet(room, 0, true);
      });
      onStateChange(room);
      return;
    }

    // Event tile triggered!
    addLog(room, `⚡ Sự kiện kích hoạt: ${drawn.title} — ${drawn.description}`, 'warn');
    emitFx(room, 'DC_EVENT_TRIGGERED', {
      code: drawn.code,
      title: drawn.title,
      description: drawn.description,
    });

    switch (drawn.code) {
      case 'PERFECT_CRIME': {
        const peek = dc.sceneDeck.length > 0 ? dc.sceneDeck.shift() : null;
        dc.perfectCrimePeekTile = peek ? cloneTile(peek) : null;
        if (peek && peek.kind === 'event') {
          dc.forensicTurnedEvil = true;
          if (dc.playerState[dc.forensicId]) {
            dc.playerState[dc.forensicId].team = DC_TEAMS.MURDERER;
          }
        }
        addLog(
          room,
          '🃏 Pháp y đã bí mật xem và úp lá Hiện trường kế tiếp. Đừng vội tin tuyệt đối vào mọi manh mối!',
          'warn',
        );
        enterForensicAddClue(room, 0);
        return;
      }

      case 'SECRET_CLUE': {
        enterForensicAddClue(room, 1);
        return;
      }

      case 'REINVESTIGATION': {
        const badgeless = getSuspects(room).filter((p) => !dc.playerState[p.id]?.hasBadge);
        if (badgeless.length === 0) {
          addLog(room, '📋 Chưa có ai mất Huy hiệu — sự kiện chuyển thành +1 bảng Hiện trường phụ!', 'info');
          enterForensicAddClue(room, 1);
          return;
        }
        dc.pendingEvent = {
          tile: cloneTile(drawn),
          step: 'FORENSIC_RESTORE_BADGE',
          bonusAddAfter: 0,
        };
        room.phase = DC_PHASES.DC_EVENT_RESOLVE;
        scheduleTimer(room, timers.DC_EVENT_RESOLVE, () => {
          if (room.phase !== DC_PHASES.DC_EVENT_RESOLVE) return;
          const first = getSuspects(room).find((p) => !dc.playerState[p.id]?.hasBadge);
          if (first) {
            dc.playerState[first.id].hasBadge = true;
            addLog(room, `🏅 Sự kiện Lật Lại Hồ Sơ: ${first.name} được khôi phục Huy hiệu! (tự động)`, 'info');
          }
          enterForensicAddClue(room, 0);
        });
        onStateChange(room);
        return;
      }

      case 'CLEARED_SUSPICION': {
        const candidates = getAllTableCards(room).filter((c) => {
          if (isCardCleared(dc, c.ownerId, c.cardType, c.id)) return false;
          if (
            dc.solution &&
            c.ownerId === dc.solution.murdererId &&
            ((c.cardType === 'means' && c.id === dc.solution.meansId) ||
              (c.cardType === 'clue' && c.id === dc.solution.clueId))
          ) {
            return false;
          }
          if (
            dc.falseSolution &&
            c.ownerId === dc.falseSolution.targetPlayerId &&
            ((c.cardType === 'means' && c.id === dc.falseSolution.meansId) ||
              (c.cardType === 'clue' && c.id === dc.falseSolution.clueId))
          ) {
            return false;
          }
          return true;
        });
        if (candidates.length === 0) {
          enterForensicAddClue(room, 0);
          return;
        }
        dc.pendingEvent = {
          tile: cloneTile(drawn),
          step: 'FORENSIC_CLEAR_CARD',
          bonusAddAfter: 0,
        };
        room.phase = DC_PHASES.DC_EVENT_RESOLVE;
        scheduleTimer(room, timers.DC_EVENT_RESOLVE, () => {
          if (room.phase !== DC_PHASES.DC_EVENT_RESOLVE) return;
          const pick = candidates[0];
          const ps = dc.playerState[pick.ownerId];
          if (ps) {
            const arr = pick.cardType === 'means' ? ps.eliminatedCards.means : ps.eliminatedCards.clue;
            if (!arr.includes(pick.id)) arr.push(pick.id);
          }
          addLog(room, `❌ Sự kiện Xóa Nghi Ngờ: thẻ [${pick.name}] của ${pick.ownerName} được xác nhận vô tội! (tự động)`, 'info');
          enterForensicAddClue(room, 0);
        });
        onStateChange(room);
        return;
      }

      case 'MISDIRECTION': {
        const removable = dc.activeTiles.filter((t) => t.kind === 'scene');
        if (removable.length === 0) {
          enterForensicAddClue(room, 0);
          return;
        }
        dc.pendingEvent = {
          tile: cloneTile(drawn),
          step: 'FORENSIC_REMOVE_TILE',
          bonusAddAfter: 0,
        };
        room.phase = DC_PHASES.DC_EVENT_RESOLVE;
        scheduleTimer(room, timers.DC_EVENT_RESOLVE, () => {
          if (room.phase !== DC_PHASES.DC_EVENT_RESOLVE) return;
          const targetTile = dc.activeTiles.find((t) => t.kind === 'scene');
          if (targetTile) {
            dc.activeTiles = dc.activeTiles.filter((t) => t.id !== targetTile.id);
            dc.removedTiles.push(targetTile);
            addLog(room, `🗑️ Sự kiện Đánh Lạc Hướng: bảng [${targetTile.title}] đã bị gỡ bỏ! (tự động)`, 'warn');
          }
          enterForensicAddClue(room, 0);
        });
        onStateChange(room);
        return;
      }

      case 'FRESH_EYES': {
        dc.pendingEvent = {
          tile: cloneTile(drawn),
          step: 'FORENSIC_MOVE_ONE_BULLET',
          bonusAddAfter: 0,
        };
        room.phase = DC_PHASES.DC_EVENT_RESOLVE;
        scheduleTimer(room, timers.DC_EVENT_RESOLVE, () => {
          if (room.phase !== DC_PHASES.DC_EVENT_RESOLVE) return;
          addLog(room, '👀 Pháp y giữ nguyên các viên đạn hiện tại (hết giờ).', 'info');
          enterForensicAddClue(room, 0);
        });
        onStateChange(room);
        return;
      }

      case 'PLOT_TWIST': {
        dc.pendingEvent = {
          tile: cloneTile(drawn),
          step: 'MURDERER_SWAP',
          swapped: false,
          bonusAddAfter: 0,
        };
        room.phase = DC_PHASES.DC_EVENT_RESOLVE;
        scheduleTimer(room, timers.DC_EVENT_RESOLVE, () => {
          if (room.phase !== DC_PHASES.DC_EVENT_RESOLVE) return;
          if (dc.pendingEvent && dc.pendingEvent.step === 'MURDERER_SWAP') {
            dc.pendingEvent.step = 'FORENSIC_REBULLET';
            scheduleTimer(room, timers.DC_EVENT_RESOLVE, () => {
              if (room.phase !== DC_PHASES.DC_EVENT_RESOLVE) return;
              enterForensicAddClue(room, 0);
            });
            onStateChange(room);
          } else {
            enterForensicAddClue(room, 0);
          }
        });
        onStateChange(room);
        return;
      }

      default: {
        enterForensicAddClue(room, 0);
      }
    }
  }

  function advanceFromMurderPick(room) {
    const dc = room.dc;
    const clever = findPlayerByRole(room, DC_ROLES.CLEVER_ACCOMPLICE);
    if (clever) {
      room.phase = DC_PHASES.DC_CLEVER_PICK;
      addLog(room, '🦊 Đồng phạm tinh ranh đang bí mật cài 1 cặp Đáp án giả...', 'info');
      scheduleTimer(room, timers.DC_CLEVER_PICK, () => {
        if (room.phase !== DC_PHASES.DC_CLEVER_PICK) return;
        autoPickFalseSolution(room);
        advanceFromCleverPick(room);
      });
      onStateChange(room);
      return;
    }
    advanceFromCleverPick(room);
  }

  function autoPickFalseSolution(room) {
    const dc = room.dc;
    if (dc.falseSolution) return;
    const suspects = getSuspects(room);
    for (const sup of suspects) {
      const ps = dc.playerState[sup.id];
      if (!ps) continue;
      for (const m of ps.meansCards) {
        for (const c of ps.clueCards) {
          const isReal =
            sup.id === dc.solution.murdererId &&
            m.id === dc.solution.meansId &&
            c.id === dc.solution.clueId;
          if (!isReal) {
            dc.falseSolution = { targetPlayerId: sup.id, meansId: m.id, clueId: c.id };
            return;
          }
        }
      }
    }
  }

  function advanceFromCleverPick(room) {
    const labTech = findPlayerByRole(room, DC_ROLES.LAB_TECH);
    const insideMan = findPlayerByRole(room, DC_ROLES.INSIDE_MAN);
    if (labTech || insideMan) {
      room.phase = DC_PHASES.DC_ALLIES_ACTION;
      addLog(room, '🧪 Các vai đồng minh mở rộng đang thực hiện hành động bí mật...', 'info');
      scheduleTimer(room, timers.DC_ALLIES_ACTION, () => {
        if (room.phase !== DC_PHASES.DC_ALLIES_ACTION) return;
        autoFinishAlliesAction(room);
        enterForensicSetup(room);
      });
      onStateChange(room);
      return;
    }
    enterForensicSetup(room);
  }

  function autoFinishAlliesAction(room) {
    const dc = room.dc;
    const labTech = findPlayerByRole(room, DC_ROLES.LAB_TECH);
    if (labTech && !dc.labInspect) {
      const firstSup = getSuspects(room)[0];
      const firstCard = firstSup ? dc.playerState[firstSup.id].meansCards[0] : null;
      if (firstSup && firstCard) {
        const isSol =
          firstSup.id === dc.solution.murdererId && firstCard.id === dc.solution.meansId;
        dc.labInspect = {
          labTechId: labTech.id,
          targetPlayerId: firstSup.id,
          cardType: 'means',
          cardId: firstCard.id,
          isSolution: isSol,
        };
      }
    }
    const insideMan = findPlayerByRole(room, DC_ROLES.INSIDE_MAN);
    if (insideMan && !dc.insideManStrip) {
      const target = getSuspects(room).find((p) => p.id !== insideMan.id) || getSuspects(room)[0];
      if (target) {
        dc.insideManStrip = { insideManId: insideMan.id, targetPlayerId: target.id, applied: false };
      }
    }
  }

  function enterForensicSetup(room) {
    const dc = room.dc;
    room.phase = DC_PHASES.DC_FORENSIC_SETUP;
    addLog(room, '🧑‍🔬 Pháp y đang xem đáp án và đặt 6 viên đạn manh mối đầu tiên...', 'info');
    scheduleTimer(room, timers.DC_FORENSIC_SETUP, () => {
      if (room.phase !== DC_PHASES.DC_FORENSIC_SETUP) return;
      let bNum = 1;
      for (const tile of dc.activeTiles) {
        if (tile.bulletIndex === null || tile.bulletIndex === undefined) {
          tile.bulletIndex = 0;
          tile.bulletNumber = bNum;
        }
        bNum += 1;
      }
      addLog(room, '📌 Pháp y đã đặt xong 6 manh mối (tự động phần còn thiếu). Bắt đầu điều tra!', 'info');
      emitFx(room, 'DC_BULLETS_SET', { count: dc.activeTiles.length });
      applyInsideManIfPending(room);
      if (checkAllPoliceOutOfBadges(room)) {
        finishGame(room, DC_TEAMS.MURDERER, 'Tất cả Cảnh sát đã mất Huy hiệu trước khi điều tra! Phe Sát thủ thắng.');
        return;
      }
      enterInvestigatePhase(room, false);
      onStateChange(room);
    });
    onStateChange(room);
  }

  function startGame(room, requesterId) {
    if (room.phase !== DC_PHASES.LOBBY) {
      return { ok: false, error: 'Ván đấu đang diễn ra.' };
    }
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được bắt đầu ván.' };
    }
    if (!room.dcConfig) {
      room.dcConfig = createDefaultDCConfig();
    }
    const cfg = room.dcConfig;
    const validIds = new Set(room.players.map((p) => p.id));
    if (cfg.forensicPlayerId && !validIds.has(cfg.forensicPlayerId)) {
      cfg.forensicPlayerId = null;
    }
    if (cfg.rolePreset && cfg.rolePreset !== 'custom') {
      const presetFlags = getPresetConfig(cfg.rolePreset, room.players.length);
      Object.assign(cfg, presetFlags);
    }
    const validation = validateDCConfig(cfg, room.players.length, room.players);
    if (!validation.ok) {
      return { ok: false, error: validation.error };
    }

    // Pick Forensic Scientist
    let forensicPlayer = null;
    if (cfg.forensicMode === 'host_pick' && cfg.forensicPlayerId) {
      forensicPlayer = room.players.find((p) => p.id === cfg.forensicPlayerId) || null;
    }
    if (!forensicPlayer) {
      forensicPlayer = room.players[Math.floor(Math.random() * room.players.length)];
    }

    // Build suspect roles pool
    const suspects = shuffle(room.players.filter((p) => p.id !== forensicPlayer.id));
    const rolePool = [DC_ROLES.MURDERER];
    if (cfg.enableAccomplice) rolePool.push(DC_ROLES.ACCOMPLICE);
    if (cfg.enableCleverAccomplice) rolePool.push(DC_ROLES.CLEVER_ACCOMPLICE);
    if (cfg.enableWitness) rolePool.push(DC_ROLES.WITNESS);
    if (cfg.enableLabTech) rolePool.push(DC_ROLES.LAB_TECH);
    if (cfg.enableInsideMan) rolePool.push(DC_ROLES.INSIDE_MAN);
    while (rolePool.length < suspects.length) {
      rolePool.push(DC_ROLES.INVESTIGATOR);
    }
    const shuffledRoles = shuffle(rolePool);

    // Deal cards
    const meansDeck = shuffle(MEANS_CARDS);
    const clueDeck = shuffle(CLUE_CARDS);
    const cardsPerType = Number(cfg.cardsPerType) || 4;

    const playerState = {};
    playerState[forensicPlayer.id] = {
      role: DC_ROLES.FORENSIC,
      team: DC_TEAMS.POLICE,
      meansCards: [],
      clueCards: [],
      hasBadge: false,
      eliminatedCards: { means: [], clue: [] },
    };

    let mCursor = 0;
    let cCursor = 0;
    suspects.forEach((p, idx) => {
      const role = shuffledRoles[idx];
      const team = DC_ROLE_META[role]?.team || DC_TEAMS.POLICE;
      playerState[p.id] = {
        role,
        team,
        meansCards: meansDeck.slice(mCursor, mCursor + cardsPerType),
        clueCards: clueDeck.slice(cCursor, cCursor + cardsPerType),
        hasBadge: true,
        eliminatedCards: { means: [], clue: [] },
      };
      mCursor += cardsPerType;
      cCursor += cardsPerType;
    });

    // Build initial 6 Scene tiles
    const chosenLocation = LOCATION_TILES[Math.floor(Math.random() * LOCATION_TILES.length)];
    const shuffledScenes = shuffle(STANDARD_SCENE_TILES);
    const initialStandard = shuffledScenes.slice(0, 4);
    const remainingStandard = shuffledScenes.slice(4);

    // Shuffle Event tiles into remaining deck (for Wave 2+) if enabled
    const sceneDeck = cfg.enableEvents
      ? shuffle([...remainingStandard, ...EVENT_TILES])
      : remainingStandard.slice();

    const activeTiles = [
      CAUSE_OF_DEATH_TILE,
      chosenLocation,
      ...initialStandard,
    ].map((t, idx) => ({
      ...cloneTile(t),
      bulletIndex: null,
      bulletNumber: idx + 1,
      addedAtWave: 1,
    }));

    const prevFxSeq = Number.isInteger(room._dcFxSeq) ? room._dcFxSeq : 0;

    room.dc = {
      forensicId: forensicPlayer.id,
      forensicTurnedEvil: false,
      perfectCrimePeekTile: null,
      playerState,
      solution: null,
      falseSolution: null,
      labInspect: null,
      insideManStrip: null,
      activeTiles,
      removedTiles: [],
      sceneDeck,
      pendingAddTile: null,
      pendingBonusAdds: 0,
      pendingEvent: null,
      clueWave: 1,
      wrongAccuseCount: 0,
      wrongSinceLastClue: 0,
      accusations: [],
      witnessHunt: null,
      activePings: [],
      chat: [],
      evilChat: [],
      forensicNotes: [],
      forensicNoteUsedWaves: {},
      investigateRemainingMs: null,
      readyIds: [],
      winnerTeam: null,
      winReason: '',
      _fxSeq: prevFxSeq,
      fxEvents: [],
    };
    initFxState(room.dc, '_fxSeq', 'fxEvents');
    room._dcFxSeq = room.dc._fxSeq;

    room.logs = [];
    room.phase = DC_PHASES.DC_ROLE_REVEAL;
    addLog(room, `🔍 Ván mới bắt đầu! Pháp y là ${forensicPlayer.name} (${room.players.length} người, ${cardsPerType}+${cardsPerType} thẻ).`, 'info');
    emitFx(room, 'DC_GAME_START', {
      forensicId: forensicPlayer.id,
      forensicName: forensicPlayer.name,
      playerCount: room.players.length,
    });

    scheduleTimer(room, timers.DC_ROLE_REVEAL, () => {
      if (room.phase !== DC_PHASES.DC_ROLE_REVEAL) return;
      enterMurderPick(room);
    });

    onStateChange(room);
    return { ok: true };
  }

  function enterMurderPick(room) {
    room.phase = DC_PHASES.DC_MURDER_PICK;
    addLog(room, '🔪 Đêm xuống: Sát thủ đang bí mật chọn 1 Hung khí + 1 Tang vật...', 'info');
    scheduleTimer(room, timers.DC_MURDER_PICK, () => {
      if (room.phase !== DC_PHASES.DC_MURDER_PICK) return;
      const murderer = findPlayerByRole(room, DC_ROLES.MURDERER);
      if (murderer && !room.dc.solution) {
        const ps = room.dc.playerState[murderer.id];
        room.dc.solution = {
          murdererId: murderer.id,
          meansId: ps.meansCards[0].id,
          clueId: ps.clueCards[0].id,
        };
      }
      advanceFromMurderPick(room);
    });
    onStateChange(room);
  }

  function handleReady(room, playerId) {
    if (room.phase !== DC_PHASES.DC_ROLE_REVEAL || !room.dc) {
      return { ok: false, error: 'Không ở pha xem vai.' };
    }
    if (!room.players.some((p) => p.id === playerId)) {
      return { ok: false, error: 'Bạn không có trong phòng.' };
    }
    if (!room.dc.readyIds.includes(playerId)) {
      room.dc.readyIds.push(playerId);
    }
    if (room.dc.readyIds.length >= room.players.length) {
      enterMurderPick(room);
      return { ok: true };
    }
    onStateChange(room);
    return { ok: true };
  }

  function handleSkipReveal(room, playerId) {
    if (room.phase !== DC_PHASES.DC_ROLE_REVEAL || !room.dc) {
      return { ok: false, error: 'Không ở pha xem vai.' };
    }
    if (room.hostId !== playerId) {
      return { ok: false, error: 'Chỉ chủ phòng mới được bỏ qua pha xem vai.' };
    }
    enterMurderPick(room);
    return { ok: true };
  }

  function handleMurderPick(room, playerId, payload = {}) {
    if (room.phase !== DC_PHASES.DC_MURDER_PICK || !room.dc) {
      return { ok: false, error: 'Chưa đến pha Sát thủ chọn đáp án.' };
    }
    const ps = room.dc.playerState[playerId];
    if (!ps || ps.role !== DC_ROLES.MURDERER) {
      return { ok: false, error: 'Chỉ Sát thủ mới được chọn đáp án vụ án.' };
    }
    const { meansId, clueId } = payload;
    if (!ps.meansCards.some((c) => c.id === meansId) || !ps.clueCards.some((c) => c.id === clueId)) {
      return { ok: false, error: 'Bạn phải chọn đúng 1 Hung khí và 1 Tang vật của chính mình.' };
    }
    room.dc.solution = { murdererId: playerId, meansId, clueId };
    advanceFromMurderPick(room);
    return { ok: true };
  }

  function handleCleverPick(room, playerId, payload = {}) {
    if (room.phase !== DC_PHASES.DC_CLEVER_PICK || !room.dc) {
      return { ok: false, error: 'Không ở pha Đồng phạm tinh ranh cài bẫy.' };
    }
    const ps = room.dc.playerState[playerId];
    if (!ps || ps.role !== DC_ROLES.CLEVER_ACCOMPLICE) {
      return { ok: false, error: 'Chỉ Đồng phạm tinh ranh mới được cài Đáp án giả.' };
    }
    const { targetPlayerId, meansId, clueId } = payload;
    if (!targetPlayerId || targetPlayerId === room.dc.forensicId) {
      return { ok: false, error: 'Người chơi mục tiêu không hợp lệ.' };
    }
    const tps = room.dc.playerState[targetPlayerId];
    if (!tps || !tps.meansCards.some((c) => c.id === meansId) || !tps.clueCards.some((c) => c.id === clueId)) {
      return { ok: false, error: 'Cặp Đáp án giả phải gồm 1 Hung khí + 1 Tang vật cùng thuộc 1 nghi phạm.' };
    }
    if (
      room.dc.solution &&
      targetPlayerId === room.dc.solution.murdererId &&
      meansId === room.dc.solution.meansId &&
      clueId === room.dc.solution.clueId
    ) {
      return { ok: false, error: 'Đáp án giả không được trùng hoàn toàn với Đáp án thật!' };
    }
    room.dc.falseSolution = { targetPlayerId, meansId, clueId };
    advanceFromCleverPick(room);
    return { ok: true };
  }

  function checkAlliesDone(room) {
    const dc = room.dc;
    const labTech = findPlayerByRole(room, DC_ROLES.LAB_TECH);
    const insideMan = findPlayerByRole(room, DC_ROLES.INSIDE_MAN);
    const labDone = !labTech || Boolean(dc.labInspect);
    const insideDone = !insideMan || Boolean(dc.insideManStrip);
    if (labDone && insideDone) {
      enterForensicSetup(room);
    } else {
      onStateChange(room);
    }
  }

  function handleLabInspect(room, playerId, payload = {}) {
    if (room.phase !== DC_PHASES.DC_ALLIES_ACTION || !room.dc) {
      return { ok: false, error: 'Không ở pha Kỹ thuật viên soi thẻ.' };
    }
    const ps = room.dc.playerState[playerId];
    if (!ps || ps.role !== DC_ROLES.LAB_TECH) {
      return { ok: false, error: 'Chỉ Kỹ thuật viên mới được soi thẻ.' };
    }
    if (room.dc.labInspect) {
      return { ok: false, error: 'Bạn đã soi 1 thẻ rồi.' };
    }
    const { targetPlayerId, cardType, cardId } = payload;
    if (!targetPlayerId || targetPlayerId === room.dc.forensicId) {
      return { ok: false, error: 'Nghi phạm mục tiêu không hợp lệ.' };
    }
    const tps = room.dc.playerState[targetPlayerId];
    const pool = cardType === 'means' ? tps?.meansCards : cardType === 'clue' ? tps?.clueCards : null;
    if (!pool || !pool.some((c) => c.id === cardId)) {
      return { ok: false, error: 'Thẻ cần soi không hợp lệ.' };
    }
    const sol = room.dc.solution;
    const isSolution =
      Boolean(sol) &&
      targetPlayerId === sol.murdererId &&
      ((cardType === 'means' && cardId === sol.meansId) || (cardType === 'clue' && cardId === sol.clueId));

    room.dc.labInspect = {
      labTechId: playerId,
      targetPlayerId,
      cardType,
      cardId,
      isSolution,
    };
    checkAlliesDone(room);
    return { ok: true, isSolution };
  }

  function handleInsideManStrip(room, playerId, payload = {}) {
    if (room.phase !== DC_PHASES.DC_ALLIES_ACTION || !room.dc) {
      return { ok: false, error: 'Không ở pha Nội gián ra tay.' };
    }
    const ps = room.dc.playerState[playerId];
    if (!ps || ps.role !== DC_ROLES.INSIDE_MAN) {
      return { ok: false, error: 'Chỉ Nội gián mới được tước Huy hiệu.' };
    }
    if (room.dc.insideManStrip) {
      return { ok: false, error: 'Bạn đã chọn người bị tước Huy hiệu rồi.' };
    }
    const { targetPlayerId } = payload;
    if (!targetPlayerId || targetPlayerId === room.dc.forensicId || !room.dc.playerState[targetPlayerId]) {
      return { ok: false, error: 'Nghi phạm mục tiêu không hợp lệ.' };
    }
    room.dc.insideManStrip = {
      insideManId: playerId,
      targetPlayerId,
      applied: false,
    };
    checkAlliesDone(room);
    return { ok: true };
  }

  function handleForensicSetup(room, playerId, payload = {}) {
    if (room.phase !== DC_PHASES.DC_FORENSIC_SETUP || !room.dc) {
      return { ok: false, error: 'Không ở pha Pháp y đặt 6 viên đạn.' };
    }
    if (playerId !== room.dc.forensicId) {
      return { ok: false, error: 'Chỉ Pháp y mới được đặt viên đạn manh mối.' };
    }
    const bullets = Array.isArray(payload.bullets) ? payload.bullets : [];
    const byTile = new Map();
    for (const b of bullets) {
      if (!b || typeof b.tileId !== 'string') continue;
      const idx = Number(b.optionIndex);
      if (!Number.isInteger(idx) || idx < 0 || idx > 5) {
        return { ok: false, error: 'Mỗi viên đạn phải chọn đúng 1 mục từ 1 đến 6.' };
      }
      byTile.set(b.tileId, idx);
    }
    for (const tile of room.dc.activeTiles) {
      if (!byTile.has(tile.id)) {
        return { ok: false, error: `Vui lòng đặt viên đạn cho bảng [${tile.title}].` };
      }
    }
    room.dc.activeTiles.forEach((tile, idx) => {
      tile.bulletIndex = byTile.get(tile.id);
      tile.bulletNumber = idx + 1;
    });

    addLog(room, '📌 Pháp y đã đặt xong 6 bảng Hiện trường! Bắt đầu thảo luận & phá án.', 'info');
    emitFx(room, 'DC_BULLETS_SET', { count: room.dc.activeTiles.length });

    applyInsideManIfPending(room);
    if (checkAllPoliceOutOfBadges(room)) {
      finishGame(room, DC_TEAMS.MURDERER, 'Tất cả Cảnh sát đã mất Huy hiệu trước khi điều tra! Phe Sát thủ thắng.');
      return { ok: true };
    }
    enterInvestigatePhase(room, false);
    onStateChange(room);
    return { ok: true };
  }

  function handleForensicAddClue(room, playerId, payload = {}) {
    if (room.phase !== DC_PHASES.DC_FORENSIC_ADD_CLUE || !room.dc) {
      return { ok: false, error: 'Không ở pha thêm bảng Hiện trường mới.' };
    }
    if (playerId !== room.dc.forensicId) {
      return { ok: false, error: 'Chỉ Pháp y mới được đặt manh mối lên bảng mới.' };
    }
    const idx = Number(payload.optionIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx > 5) {
      return { ok: false, error: 'Mục được chọn không hợp lệ (0–5).' };
    }
    commitAddClueBullet(room, idx, false);
    return { ok: true };
  }

  function handleEventAction(room, playerId, payload = {}) {
    if (room.phase !== DC_PHASES.DC_EVENT_RESOLVE || !room.dc || !room.dc.pendingEvent) {
      return { ok: false, error: 'Không có Thẻ Sự kiện nào đang chờ xử lý.' };
    }
    const dc = room.dc;
    const ev = dc.pendingEvent;

    if (ev.step === 'FORENSIC_RESTORE_BADGE') {
      if (playerId !== dc.forensicId) {
        return { ok: false, error: 'Chỉ Pháp y mới được chọn người khôi phục Huy hiệu.' };
      }
      const { targetPlayerId } = payload;
      const tps = dc.playerState[targetPlayerId];
      if (!targetPlayerId || targetPlayerId === dc.forensicId || !tps || tps.hasBadge) {
        return { ok: false, error: 'Hãy chọn 1 nghi phạm đã mất Huy hiệu.' };
      }
      tps.hasBadge = true;
      addLog(room, `🏅 Sự kiện Lật Lại Hồ Sơ: Pháp y đã khôi phục Huy hiệu cho ${playerName(room, targetPlayerId)}!`, 'success');
      enterForensicAddClue(room, ev.bonusAddAfter || 0);
      return { ok: true };
    }

    if (ev.step === 'FORENSIC_CLEAR_CARD') {
      if (playerId !== dc.forensicId) {
        return { ok: false, error: 'Chỉ Pháp y mới được chọn thẻ vô tội.' };
      }
      const { targetPlayerId, cardType, cardId } = payload;
      const tps = dc.playerState[targetPlayerId];
      const pool = cardType === 'means' ? tps?.meansCards : cardType === 'clue' ? tps?.clueCards : null;
      const card = pool ? pool.find((c) => c.id === cardId) : null;
      if (!card) {
        return { ok: false, error: 'Thẻ được chọn không hợp lệ.' };
      }
      if (isCardCleared(dc, targetPlayerId, cardType, cardId)) {
        return { ok: false, error: 'Thẻ này đã được gạch bỏ trước đó.' };
      }
      if (
        dc.solution &&
        targetPlayerId === dc.solution.murdererId &&
        ((cardType === 'means' && cardId === dc.solution.meansId) ||
          (cardType === 'clue' && cardId === dc.solution.clueId))
      ) {
        return { ok: false, error: 'Không thể gạch bỏ thẻ thuộc Đáp án thật!' };
      }
      if (
        dc.falseSolution &&
        targetPlayerId === dc.falseSolution.targetPlayerId &&
        ((cardType === 'means' && cardId === dc.falseSolution.meansId) ||
          (cardType === 'clue' && cardId === dc.falseSolution.clueId))
      ) {
        return { ok: false, error: 'Không thể gạch bỏ thẻ thuộc Đáp án giả!' };
      }
      const arr = cardType === 'means' ? tps.eliminatedCards.means : tps.eliminatedCards.clue;
      arr.push(cardId);
      addLog(
        room,
        `❌ Sự kiện Xóa Nghi Ngờ: thẻ [${card.name}] của ${playerName(room, targetPlayerId)} chắc chắn vô tội!`,
        'info',
      );
      enterForensicAddClue(room, ev.bonusAddAfter || 0);
      return { ok: true };
    }

    if (ev.step === 'FORENSIC_REMOVE_TILE') {
      if (playerId !== dc.forensicId) {
        return { ok: false, error: 'Chỉ Pháp y mới được chọn bảng để gỡ bỏ.' };
      }
      const { tileId } = payload;
      const targetTile = dc.activeTiles.find((t) => t.id === tileId && t.kind === 'scene');
      if (!targetTile) {
        return { ok: false, error: 'Hãy chọn 1 bảng Hiện trường thường đang mở để gỡ bỏ.' };
      }
      dc.activeTiles = dc.activeTiles.filter((t) => t.id !== tileId);
      dc.removedTiles.push(targetTile);
      addLog(room, `🗑️ Sự kiện Đánh Lạc Hướng: Pháp y đã gỡ bỏ bảng [${targetTile.title}].`, 'warn');
      enterForensicAddClue(room, ev.bonusAddAfter || 0);
      return { ok: true };
    }

    if (ev.step === 'FORENSIC_MOVE_ONE_BULLET') {
      if (playerId !== dc.forensicId) {
        return { ok: false, error: 'Chỉ Pháp y mới được dời viên đạn.' };
      }
      if (payload.skip) {
        addLog(room, '👀 Sự kiện Cặp Mắt Mới: Pháp y chọn giữ nguyên tất cả viên đạn.', 'info');
        enterForensicAddClue(room, ev.bonusAddAfter || 0);
        return { ok: true };
      }
      const { tileId, optionIndex } = payload;
      const tile = dc.activeTiles.find((t) => t.id === tileId);
      const idx = Number(optionIndex);
      if (!tile || !Number.isInteger(idx) || idx < 0 || idx > 5) {
        return { ok: false, error: 'Vị trí viên đạn mới không hợp lệ.' };
      }
      tile.bulletIndex = idx;
      addLog(room, `👀 Sự kiện Cặp Mắt Mới: Pháp y đã dời viên đạn bảng [${tile.title}] sang "${tile.options[idx]}".`, 'info');
      enterForensicAddClue(room, ev.bonusAddAfter || 0);
      return { ok: true };
    }

    if (ev.step === 'MURDERER_SWAP') {
      const ps = dc.playerState[playerId];
      if (!ps || ps.role !== DC_ROLES.MURDERER) {
        return { ok: false, error: 'Chỉ Sát thủ mới được chọn đổi đáp án.' };
      }
      if (payload.keep) {
        ev.swapped = false;
        addLog(room, '🔄 Sự kiện Cú Bẻ Lái: Sát thủ đã hoàn tất lựa chọn. Pháp y được dời tối đa 2 viên đạn!', 'warn');
      } else {
        const { cardType, cardId } = payload;
        if (cardType === 'means') {
          if (!ps.meansCards.some((c) => c.id === cardId)) {
            return { ok: false, error: 'Hung khí đổi không hợp lệ.' };
          }
          if (cardId !== dc.solution.meansId) {
            dc.solution.meansId = cardId;
            ev.swapped = true;
          }
        } else if (cardType === 'clue') {
          if (!ps.clueCards.some((c) => c.id === cardId)) {
            return { ok: false, error: 'Tang vật đổi không hợp lệ.' };
          }
          if (cardId !== dc.solution.clueId) {
            dc.solution.clueId = cardId;
            ev.swapped = true;
          }
        } else {
          return { ok: false, error: 'Loại thẻ không hợp lệ.' };
        }
        addLog(room, '🔄 Sự kiện Cú Bẻ Lái: Sát thủ đã hành động! Pháp y được dời tối đa 2 viên đạn.', 'warn');
      }
      ev.step = 'FORENSIC_REBULLET';
      scheduleTimer(room, timers.DC_EVENT_RESOLVE, () => {
        if (room.phase !== DC_PHASES.DC_EVENT_RESOLVE) return;
        enterForensicAddClue(room, ev.bonusAddAfter || 0);
      });
      onStateChange(room);
      return { ok: true };
    }

    if (ev.step === 'FORENSIC_REBULLET') {
      if (playerId !== dc.forensicId) {
        return { ok: false, error: 'Chỉ Pháp y mới được dời viên đạn.' };
      }
      const moves = Array.isArray(payload.moves) ? payload.moves : [];
      if (moves.length > 2) {
        return { ok: false, error: 'Chỉ được dời tối đa 2 viên đạn trong sự kiện Cú Bẻ Lái.' };
      }
      for (const mv of moves) {
        const tile = dc.activeTiles.find((t) => t.id === mv.tileId);
        const idx = Number(mv.optionIndex);
        if (!tile || !Number.isInteger(idx) || idx < 0 || idx > 5) {
          return { ok: false, error: 'Lựa chọn dời đạn không hợp lệ.' };
        }
      }
      for (const mv of moves) {
        const tile = dc.activeTiles.find((t) => t.id === mv.tileId);
        if (tile) tile.bulletIndex = Number(mv.optionIndex);
      }
      if (moves.length > 0) {
        addLog(room, `📌 Pháp y đã dời ${moves.length} viên đạn sau Cú Bẻ Lái.`, 'info');
      }
      enterForensicAddClue(room, ev.bonusAddAfter || 0);
      return { ok: true };
    }

    return { ok: false, error: 'Hành động sự kiện không hợp lệ.' };
  }

  function handleAccuse(room, playerId, payload = {}) {
    if (room.phase !== DC_PHASES.DC_INVESTIGATE || !room.dc) {
      return { ok: false, error: 'Hiện chưa thể phá án.' };
    }
    const dc = room.dc;
    if (playerId === dc.forensicId) {
      return { ok: false, error: 'Pháp y không được phép phá án.' };
    }
    const accuserPs = dc.playerState[playerId];
    if (!accuserPs) {
      return { ok: false, error: 'Bạn không có trong ván đấu.' };
    }
    if (!accuserPs.hasBadge) {
      return { ok: false, error: 'Bạn đã dùng hết Huy hiệu (1 lượt đoán duy nhất)!' };
    }

    const { targetPlayerId, meansId, clueId } = payload;
    if (!targetPlayerId || targetPlayerId === dc.forensicId) {
      return { ok: false, error: 'Nghi phạm không hợp lệ.' };
    }
    const tps = dc.playerState[targetPlayerId];
    const meansCard = tps?.meansCards?.find((c) => c.id === meansId);
    const clueCard = tps?.clueCards?.find((c) => c.id === clueId);
    if (!meansCard || !clueCard) {
      return { ok: false, error: 'Bạn phải chọn 1 Hung khí và 1 Tang vật cùng thuộc 1 nghi phạm.' };
    }
    if (isCardCleared(dc, targetPlayerId, 'means', meansId) || isCardCleared(dc, targetPlayerId, 'clue', clueId)) {
      return { ok: false, error: 'Không thể chọn thẻ đã được xác nhận vô tội.' };
    }

    // Consume badge (1 guess per player)
    accuserPs.hasBadge = false;
    const accuserName = playerName(room, playerId);
    const targetName = playerName(room, targetPlayerId);

    const isExactReal =
      dc.solution &&
      targetPlayerId === dc.solution.murdererId &&
      meansId === dc.solution.meansId &&
      clueId === dc.solution.clueId;

    if (isExactReal) {
      dc.accusations.push({
        id: crypto.randomUUID(),
        accuserId: playerId,
        targetPlayerId,
        meansId,
        clueId,
        outcome: 'CORRECT',
        at: Date.now(),
      });
      emitFx(room, 'DC_ACCUSE_CORRECT', {
        accuserId: playerId,
        accuserName,
        targetPlayerId,
        targetName,
        meansName: meansCard.name,
        clueName: clueCard.name,
      });

      const witness = findPlayerByRole(room, DC_ROLES.WITNESS);
      if (witness) {
        pauseInvestigateTimer(room);
        dc.witnessHunt = {
          triggeredByAccuserId: playerId,
          suggestions: {},
          chosenTargetId: null,
          solvedWitnessId: null,
        };
        room.phase = DC_PHASES.DC_WITNESS_HUNT;
        addLog(
          room,
          `🎉 ${accuserName} PHÁ ÁN CHÍNH XÁC (${targetName}: ${meansCard.name} + ${clueCard.name})! Chuyển sang pha Sát thủ & Đồng phạm hội ý săn Nhân chứng!`,
          'success',
        );
        emitFx(room, 'DC_WITNESS_HUNT', { triggeredByAccuserId: playerId });
        scheduleTimer(room, timers.DC_WITNESS_HUNT, () => {
          if (room.phase !== DC_PHASES.DC_WITNESS_HUNT) return;
          finishGame(room, DC_TEAMS.POLICE, 'Hết giờ hội ý săn Nhân chứng! Phe Cảnh sát chiến thắng hoàn toàn.');
        });
        onStateChange(room);
        return { ok: true, outcome: 'WITNESS_HUNT' };
      }

      finishGame(
        room,
        DC_TEAMS.POLICE,
        `${accuserName} phá án chính xác (${targetName}: ${meansCard.name} + ${clueCard.name})! Phe Cảnh sát chiến thắng!`,
      );
      return { ok: true, outcome: 'CORRECT' };
    }

    const isExactTrap =
      dc.falseSolution &&
      targetPlayerId === dc.falseSolution.targetPlayerId &&
      meansId === dc.falseSolution.meansId &&
      clueId === dc.falseSolution.clueId;

    if (isExactTrap) {
      dc.accusations.push({
        id: crypto.randomUUID(),
        accuserId: playerId,
        targetPlayerId,
        meansId,
        clueId,
        outcome: 'TRAP',
        at: Date.now(),
      });
      emitFx(room, 'DC_ACCUSE_TRAP', {
        accuserId: playerId,
        accuserName,
        targetPlayerId,
        targetName,
        meansName: meansCard.name,
        clueName: clueCard.name,
      });
      finishGame(
        room,
        DC_TEAMS.MURDERER,
        `🦊 BẪY ĐÁP ÁN GIẢ! ${accuserName} đã đoán trúng cặp bẫy của Đồng phạm tinh ranh (${targetName}: ${meansCard.name} + ${clueCard.name}). Phe Sát thủ thắng ngay lập tức!`,
      );
      return { ok: true, outcome: 'TRAP' };
    }

    // Wrong guess — never leak whether 1 card matched!
    dc.accusations.push({
      id: crypto.randomUUID(),
      accuserId: playerId,
      targetPlayerId,
      meansId,
      clueId,
      outcome: 'WRONG',
      at: Date.now(),
    });
    dc.wrongAccuseCount += 1;
    dc.wrongSinceLastClue += 1;

    addLog(
      room,
      `❌ ${accuserName} phá án SAI (${targetName}: ${meansCard.name} + ${clueCard.name}) và mất Huy hiệu! (${dc.wrongSinceLastClue}/2 cho gợi ý mới)`,
      'danger',
    );
    emitFx(room, 'DC_ACCUSE_WRONG', {
      accuserId: playerId,
      accuserName,
      targetPlayerId,
      targetName,
      meansName: meansCard.name,
      clueName: clueCard.name,
      wrongSinceLastClue: dc.wrongSinceLastClue,
    });

    if (checkAllPoliceOutOfBadges(room)) {
      finishGame(
        room,
        DC_TEAMS.MURDERER,
        'Tất cả Cảnh sát đã dùng hết Huy hiệu mà chưa phá được án! Phe Sát thủ chiến thắng!',
      );
      return { ok: true, outcome: 'WRONG' };
    }

    // Every 2 wrong guesses -> Forensic adds 1 new Scene tile (keeping all existing tiles!)
    if (dc.wrongSinceLastClue >= 2) {
      dc.wrongSinceLastClue = 0;
      if (dc.sceneDeck.length > 0) {
        dc.clueWave += 1;
        pauseInvestigateTimer(room);
        addLog(room, `🧩 Đã có 2 lượt đoán sai — mở Đợt gợi ý #${dc.clueWave}! Pháp y đang thêm bảng Hiện trường mới.`, 'warn');
        drawNextTileAndTransition(room);
        return { ok: true, outcome: 'WRONG_NEW_CLUE' };
      }
      addLog(room, '📚 Đã hết bảng Hiện trường dự phòng để thêm mới.', 'info');
    }

    onStateChange(room);
    return { ok: true, outcome: 'WRONG' };
  }

  function handleWitnessSuggest(room, playerId, payload = {}) {
    if (room.phase !== DC_PHASES.DC_WITNESS_HUNT || !room.dc || !room.dc.witnessHunt) {
      return { ok: false, error: 'Không ở pha săn Nhân chứng.' };
    }
    const ps = room.dc.playerState[playerId];
    if (!ps || !isEvilSuspectRole(ps.role)) {
      return { ok: false, error: 'Chỉ Phe Sát thủ mới được đề xuất mục tiêu Nhân chứng.' };
    }
    const { targetPlayerId } = payload;
    if (
      !targetPlayerId ||
      targetPlayerId === room.dc.forensicId ||
      !room.dc.playerState[targetPlayerId] ||
      isEvilSuspectRole(room.dc.playerState[targetPlayerId].role)
    ) {
      return { ok: false, error: 'Hãy chọn 1 nghi phạm thuộc Phe Cảnh sát.' };
    }
    room.dc.witnessHunt.suggestions[playerId] = targetPlayerId;
    onStateChange(room);
    return { ok: true };
  }

  function handleWitnessHunt(room, playerId, payload = {}) {
    if (room.phase !== DC_PHASES.DC_WITNESS_HUNT || !room.dc || !room.dc.witnessHunt) {
      return { ok: false, error: 'Không ở pha săn Nhân chứng.' };
    }
    const ps = room.dc.playerState[playerId];
    if (!ps || ps.role !== DC_ROLES.MURDERER) {
      return { ok: false, error: 'Chỉ Sát thủ mới có quyền chốt bắn Nhân chứng.' };
    }
    const { targetPlayerId } = payload;
    const tps = room.dc.playerState[targetPlayerId];
    if (!targetPlayerId || targetPlayerId === room.dc.forensicId || !tps || targetPlayerId === playerId) {
      return { ok: false, error: 'Mục tiêu không hợp lệ.' };
    }
    room.dc.witnessHunt.chosenTargetId = targetPlayerId;
    const witness = findPlayerByRole(room, DC_ROLES.WITNESS);
    room.dc.witnessHunt.solvedWitnessId = witness ? witness.id : null;
    const tName = playerName(room, targetPlayerId);
    const mName = playerName(room, playerId);

    if (tps.role === DC_ROLES.WITNESS) {
      finishGame(
        room,
        DC_TEAMS.MURDERER,
        `🎯 Sát thủ ${mName} đã bắn trúng Nhân chứng ${tName}! Phe Sát thủ lật kèo chiến thắng ngoạn mục!`,
      );
    } else {
      finishGame(
        room,
        DC_TEAMS.POLICE,
        `🛡️ Sát thủ ${mName} bắn trượt vào ${tName} (không phải Nhân chứng ${witness ? witness.name : ''})! Phe Cảnh sát chiến thắng!`,
      );
    }
    return { ok: true };
  }

  function handleHostEndGame(room, playerId) {
    if (room.phase !== DC_PHASES.DC_INVESTIGATE || !room.dc) {
      return { ok: false, error: 'Chỉ kết thúc sớm được trong pha điều tra.' };
    }
    if (room.hostId !== playerId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có quyền kết thúc ván sớm.' };
    }
    finishGame(room, DC_TEAMS.MURDERER, 'Chủ phòng đã dừng điều tra & lật hồ sơ! Phe Sát thủ thắng.');
    return { ok: true };
  }

  function handleForensicNote(room, playerId, rawText) {
    if (!room.dc || room.phase !== DC_PHASES.DC_INVESTIGATE) {
      return { ok: false, error: 'Chỉ ghim ghi chú gợi ý trong pha điều tra.' };
    }
    if (!room.dcConfig.enableForensicNote) {
      return { ok: false, error: 'Chế độ ghi chú tự do cho Pháp y đang tắt ở phòng này.' };
    }
    const dc = room.dc;
    if (playerId !== dc.forensicId) {
      return { ok: false, error: 'Chỉ Pháp y mới được ghim ghi chú gợi ý.' };
    }
    if (dc.forensicNoteUsedWaves[dc.clueWave]) {
      return {
        ok: false,
        error: 'Bạn đã dùng hết 1 lượt ghi chú của Đợt gợi ý này! Đợi đợt gợi ý tiếp theo.',
      };
    }

    const cards = getAllTableCards(room);
    const suspects = getSuspects(room).map((p) => ({ id: p.id, name: p.name }));
    const res = validateForensicNote(rawText, {
      cards,
      suspects,
      maxChars: room.dcConfig.forensicNoteCharLimit,
    });
    if (!res.ok) {
      return res;
    }

    const entry = {
      id: crypto.randomUUID(),
      wave: dc.clueWave,
      text: res.clean,
      at: Date.now(),
    };
    dc.forensicNotes.push(entry);
    dc.forensicNoteUsedWaves[dc.clueWave] = true;
    addLog(room, `📝 Pháp y ghim ghi chú Đợt #${dc.clueWave}: "${res.clean}"`, 'info');
    emitFx(room, 'DC_FORENSIC_NOTE', { wave: dc.clueWave, text: res.clean });
    onStateChange(room);
    return { ok: true, note: entry };
  }

  function handlePingCard(room, playerId, payload = {}) {
    if (!room.dc || room.phase !== DC_PHASES.DC_INVESTIGATE) {
      return { ok: false, error: 'Chỉ có thể Chỉ điểm (Ping) trong pha điều tra.' };
    }
    const dc = room.dc;
    if (playerId === dc.forensicId) {
      return { ok: false, error: 'Pháp y phải giữ im lặng, không được Chỉ điểm (Ping) thẻ trên bàn!' };
    }
    if (!dc.playerState[playerId]) {
      return { ok: false, error: 'Bạn không có trong ván đấu.' };
    }
    const now = Date.now();
    const cdKey = `${room.code}:${playerId}`;
    const lastTs = pingCooldowns.get(cdKey) || 0;
    if (now - lastTs < PING_COOLDOWN_MS) {
      return { ok: false, error: 'Đợi 3 giây giữa mỗi lần Chỉ điểm (Ping).' };
    }

    const { targetPlayerId, cardType, cardId } = payload;
    const tps = dc.playerState[targetPlayerId];
    const pool = cardType === 'means' ? tps?.meansCards : cardType === 'clue' ? tps?.clueCards : null;
    const card = pool ? pool.find((c) => c.id === cardId) : null;
    if (!card || targetPlayerId === dc.forensicId) {
      return { ok: false, error: 'Thẻ cần Ping không hợp lệ.' };
    }

    pingCooldowns.set(cdKey, now);
    prunePings(dc, now);
    const ping = {
      id: crypto.randomUUID(),
      fromId: playerId,
      fromName: playerName(room, playerId),
      targetPlayerId,
      targetName: playerName(room, targetPlayerId),
      cardType,
      cardId,
      cardName: card.name,
      expiresAt: now + PING_DURATION_MS,
    };
    dc.activePings.push(ping);
    emitFx(room, 'DC_CARD_PING', ping);
    onStateChange(room);
    return { ok: true, ping };
  }

  function handleChat(room, playerId, payload = {}) {
    if (!room.dc) return { ok: false, error: 'Ván đấu chưa bắt đầu.' };
    if (playerId === room.dc.forensicId && room.phase !== DC_PHASES.GAME_OVER) {
      return { ok: false, error: 'Pháp y không được nhắn tin hoặc nói chuyện trong ván đấu!' };
    }
    if (!room.players.some((p) => p.id === playerId)) {
      return { ok: false, error: 'Bạn không có trong phòng.' };
    }
    const text = String(payload.text || '').trim().slice(0, 220);
    if (!text) return { ok: false, error: 'Tin nhắn trống.' };

    room.dc.chat.push({
      id: crypto.randomUUID(),
      playerId,
      name: playerName(room, playerId),
      text,
      at: Date.now(),
    });
    if (room.dc.chat.length > MAX_CHAT) {
      room.dc.chat.splice(0, room.dc.chat.length - MAX_CHAT);
    }
    onStateChange(room);
    return { ok: true };
  }

  function handleEvilChat(room, playerId, payload = {}) {
    if (!room.dc) return { ok: false, error: 'Ván đấu chưa bắt đầu.' };
    const ps = room.dc.playerState[playerId];
    if (!ps || !isEvilSuspectRole(ps.role)) {
      return { ok: false, error: 'Chỉ Phe Sát thủ (không gồm Pháp y) mới được dùng kênh mật.' };
    }
    if (
      room.phase !== DC_PHASES.DC_WITNESS_HUNT &&
      room.phase !== DC_PHASES.DC_MURDER_PICK &&
      room.phase !== DC_PHASES.DC_CLEVER_PICK &&
      room.phase !== DC_PHASES.DC_ALLIES_ACTION
    ) {
      return { ok: false, error: 'Kênh mật phe Sát thủ chỉ mở vào Đêm 0 và pha Săn Nhân chứng.' };
    }
    const text = String(payload.text || '').trim().slice(0, 220);
    if (!text) return { ok: false, error: 'Tin nhắn trống.' };

    room.dc.evilChat.push({
      id: crypto.randomUUID(),
      playerId,
      name: playerName(room, playerId),
      role: ps.role,
      text,
      at: Date.now(),
    });
    if (room.dc.evilChat.length > MAX_CHAT) {
      room.dc.evilChat.splice(0, room.dc.evilChat.length - MAX_CHAT);
    }
    onStateChange(room);
    return { ok: true };
  }

  function restartToLobby(room, requesterId) {
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Chỉ chủ phòng mới có quyền về sảnh chờ.' };
    }
    clearTimer(room);
    if (room.dc) {
      clearFxEvents(room.dc, 'fxEvents');
      room._dcFxSeq = Number.isInteger(room.dc._fxSeq) ? room.dc._fxSeq : room._dcFxSeq || 0;
    }
    room.dc = null;
    room.logs = [];
    room.phase = DC_PHASES.LOBBY;
    syncConfigForPlayerCount(room);
    onStateChange(room);
    return { ok: true };
  }

  function destroyRoom(room) {
    clearTimer(room);
    const prefix = `${room.code}:`;
    for (const k of pingCooldowns.keys()) {
      if (k.startsWith(prefix)) pingCooldowns.delete(k);
    }
  }

  function sanitizeStateForPlayer(room, viewerPlayerId) {
    const dc = room.dc;
    if (!dc) return null;

    const now = Date.now();
    prunePings(dc, now);

    const isGameOver = room.phase === DC_PHASES.GAME_OVER;
    const myPs = dc.playerState[viewerPlayerId] || null;
    const myRole = myPs ? myPs.role : null;
    const isForensic = viewerPlayerId === dc.forensicId;
    const isEvilSuspect = myPs ? isEvilSuspectRole(myPs.role) : false;
    const canSeeSolution =
      isGameOver ||
      isForensic ||
      myRole === DC_ROLES.MURDERER ||
      myRole === DC_ROLES.ACCOMPLICE ||
      myRole === DC_ROLES.CLEVER_ACCOMPLICE;

    const canSeeFalseSolution =
      isGameOver ||
      isForensic ||
      myRole === DC_ROLES.MURDERER ||
      myRole === DC_ROLES.ACCOMPLICE ||
      myRole === DC_ROLES.CLEVER_ACCOMPLICE;

    // Witness sees ONLY Murderer + Accomplice/Clever Accomplice (NOT Inside Man!), shuffled deterministically per game
    let witnessSuspectIds = [];
    if (myRole === DC_ROLES.WITNESS) {
      const pair = room.players
        .filter((p) => {
          const r = dc.playerState[p.id]?.role;
          return r === DC_ROLES.MURDERER || r === DC_ROLES.ACCOMPLICE || r === DC_ROLES.CLEVER_ACCOMPLICE;
        })
        .map((p) => p.id)
        .sort(); // stable non-role order
      witnessSuspectIds = pair;
    }

    // Known roles map for viewer
    const knownRoles = {};
    if (isGameOver) {
      for (const p of room.players) {
        knownRoles[p.id] = dc.playerState[p.id]?.role || null;
      }
    } else if (isForensic) {
      for (const p of room.players) {
        const r = dc.playerState[p.id]?.role;
        if (
          p.id === viewerPlayerId ||
          r === DC_ROLES.MURDERER ||
          r === DC_ROLES.ACCOMPLICE ||
          r === DC_ROLES.CLEVER_ACCOMPLICE ||
          r === DC_ROLES.WITNESS
        ) {
          knownRoles[p.id] = r;
        }
      }
    } else if (isEvilSuspect) {
      for (const p of room.players) {
        const r = dc.playerState[p.id]?.role;
        if (p.id === viewerPlayerId || isEvilSuspectRole(r)) {
          knownRoles[p.id] = r;
        }
      }
    } else if (myRole) {
      knownRoles[viewerPlayerId] = myRole;
    }

    // Public players view
    const players = room.players.map((p) => {
      const ps = dc.playerState[p.id];
      const revealedRole = knownRoles[p.id] || null;
      return {
        id: p.id,
        name: p.name,
        connected: p.connected,
        isHost: p.id === room.hostId,
        isSelf: p.id === viewerPlayerId,
        isForensic: p.id === dc.forensicId,
        hasBadge: ps ? Boolean(ps.hasBadge) : false,
        meansCards: ps ? ps.meansCards : [],
        clueCards: ps ? ps.clueCards : [],
        eliminatedCards: ps
          ? {
              means: ps.eliminatedCards.means.slice(),
              clue: ps.eliminatedCards.clue.slice(),
            }
          : { means: [], clue: [] },
        role: revealedRole,
        team:
          revealedRole
            ? p.id === dc.forensicId && (isGameOver || isForensic) && dc.forensicTurnedEvil
              ? DC_TEAMS.MURDERER
              : DC_ROLE_META[revealedRole]?.team || null
            : null,
        isWitnessSuspect: witnessSuspectIds.includes(p.id),
      };
    });

    // Solution & secret info
    const solutionView =
      canSeeSolution && dc.solution
        ? {
            murdererId: dc.solution.murdererId,
            murdererName: playerName(room, dc.solution.murdererId),
            meansId: dc.solution.meansId,
            meansName: MEANS_BY_ID.get(dc.solution.meansId)?.name || '',
            clueId: dc.solution.clueId,
            clueName: CLUE_BY_ID.get(dc.solution.clueId)?.name || '',
          }
        : null;

    const falseSolutionView =
      canSeeFalseSolution && dc.falseSolution
        ? {
            targetPlayerId: dc.falseSolution.targetPlayerId,
            targetName: playerName(room, dc.falseSolution.targetPlayerId),
            meansId: dc.falseSolution.meansId,
            meansName: MEANS_BY_ID.get(dc.falseSolution.meansId)?.name || '',
            clueId: dc.falseSolution.clueId,
            clueName: CLUE_BY_ID.get(dc.falseSolution.clueId)?.name || '',
          }
        : null;

    const labInspectView =
      (isGameOver || myRole === DC_ROLES.LAB_TECH) && dc.labInspect
        ? {
            labTechId: dc.labInspect.labTechId,
            targetPlayerId: dc.labInspect.targetPlayerId,
            targetName: playerName(room, dc.labInspect.targetPlayerId),
            cardType: dc.labInspect.cardType,
            cardId: dc.labInspect.cardId,
            cardName:
              (dc.labInspect.cardType === 'means'
                ? MEANS_BY_ID.get(dc.labInspect.cardId)?.name
                : CLUE_BY_ID.get(dc.labInspect.cardId)?.name) || '',
            isSolution: Boolean(dc.labInspect.isSolution),
          }
        : null;

    const insideManStripView =
      (isGameOver || myRole === DC_ROLES.INSIDE_MAN || (dc.insideManStrip && dc.insideManStrip.applied)) &&
      dc.insideManStrip
        ? {
            insideManId: isGameOver || myRole === DC_ROLES.INSIDE_MAN ? dc.insideManStrip.insideManId : null,
            targetPlayerId: dc.insideManStrip.targetPlayerId,
            targetName: playerName(room, dc.insideManStrip.targetPlayerId),
            applied: Boolean(dc.insideManStrip.applied),
          }
        : null;

    const usedThisWave = Boolean(dc.forensicNoteUsedWaves[dc.clueWave]);
    const noteEnabled = Boolean(room.dcConfig.enableForensicNote);

    const witnessHuntView = dc.witnessHunt
      ? {
          triggeredByAccuserId: dc.witnessHunt.triggeredByAccuserId,
          triggeredByAccuserName: playerName(room, dc.witnessHunt.triggeredByAccuserId),
          chosenTargetId: dc.witnessHunt.chosenTargetId,
          solvedWitnessId: isGameOver ? dc.witnessHunt.solvedWitnessId : null,
          suggestions: isEvilSuspect || isGameOver ? { ...dc.witnessHunt.suggestions } : null,
        }
      : null;

    return {
      code: room.code,
      hostId: room.hostId,
      myPlayerId: viewerPlayerId,
      phase: room.phase,
      gameType: 'deception',
      timerEndsAt: room.timerEndsAt || null,
      serverNow: now,
      gameConfig: buildLobbyConfigView(room),
      players,
      myRole,
      myTeam:
        myPs
          ? isForensic && dc.forensicTurnedEvil
            ? DC_TEAMS.MURDERER
            : myPs.team
          : null,
      myHasBadge: myPs ? Boolean(myPs.hasBadge) : false,
      myReady: dc.readyIds.includes(viewerPlayerId),
      forensicId: dc.forensicId,
      forensicTurnedEvil: isGameOver || isForensic ? Boolean(dc.forensicTurnedEvil) : null,
      perfectCrimeTriggered: Boolean(dc.perfectCrimePeekTile),
      perfectCrimePeekTile: isGameOver || isForensic ? dc.perfectCrimePeekTile : null,
      solution: solutionView,
      falseSolution: falseSolutionView,
      witnessSuspectIds,
      labInspect: labInspectView,
      insideManStrip: insideManStripView,
      activeTiles: dc.activeTiles.map((t) => ({ ...t, options: t.options.slice() })),
      removedTiles: dc.removedTiles.map((t) => ({ ...t, options: t.options.slice() })),
      pendingAddTile: dc.pendingAddTile ? { ...dc.pendingAddTile, options: dc.pendingAddTile.options.slice() } : null,
      pendingBonusAdds: dc.pendingBonusAdds || 0,
      pendingEvent: dc.pendingEvent
        ? {
            tile: dc.pendingEvent.tile,
            step: dc.pendingEvent.step,
          }
        : null,
      deckRemaining: dc.sceneDeck.length,
      clueWave: dc.clueWave,
      wrongAccuseCount: dc.wrongAccuseCount,
      wrongSinceLastClue: dc.wrongSinceLastClue,
      accusations: dc.accusations.map((a) => ({
        ...a,
        accuserName: playerName(room, a.accuserId),
        targetName: playerName(room, a.targetPlayerId),
        meansName: MEANS_BY_ID.get(a.meansId)?.name || '',
        clueName: CLUE_BY_ID.get(a.clueId)?.name || '',
      })),
      witnessHunt: witnessHuntView,
      activePings: dc.activePings.slice(),
      forensicNotes: dc.forensicNotes.slice(),
      forensicNoteMeta: {
        enabled: noteEnabled,
        maxChars: Number(room.dcConfig.forensicNoteCharLimit) || 30,
        usedThisWave,
        canSubmitNow: noteEnabled && isForensic && room.phase === DC_PHASES.DC_INVESTIGATE && !usedThisWave,
      },
      chat: dc.chat.slice(),
      evilChat: isEvilSuspect || isGameOver ? dc.evilChat.slice() : [],
      canUseEvilChat:
        isEvilSuspect &&
        (room.phase === DC_PHASES.DC_WITNESS_HUNT ||
          room.phase === DC_PHASES.DC_MURDER_PICK ||
          room.phase === DC_PHASES.DC_CLEVER_PICK ||
          room.phase === DC_PHASES.DC_ALLIES_ACTION),
      logs: (room.logs || []).slice(),
      winnerTeam: dc.winnerTeam,
      winReason: dc.winReason,
      fxEvents: snapshotFxEvents(dc, 'fxEvents'),
      alliesStatus: {
        hasLabTech: Boolean(findPlayerByRole(room, DC_ROLES.LAB_TECH)),
        hasInsideMan: Boolean(findPlayerByRole(room, DC_ROLES.INSIDE_MAN)),
        labTechDone: Boolean(dc.labInspect),
        insideManDone: Boolean(dc.insideManStrip),
      },
    };
  }

  return {
    syncConfigForPlayerCount,
    buildLobbyConfigView,
    updateConfig,
    startGame,
    restartToLobby,
    destroyRoom,
    handleReady,
    handleSkipReveal,
    handleMurderPick,
    handleCleverPick,
    handleLabInspect,
    handleInsideManStrip,
    handleForensicSetup,
    handleForensicAddClue,
    handleEventAction,
    handleAccuse,
    handleWitnessSuggest,
    handleWitnessHunt,
    handleHostEndGame,
    handleForensicNote,
    handlePingCard,
    handleChat,
    handleEvilChat,
    sanitizeStateForPlayer,
  };
}

module.exports = {
  createDeceptionEngine,
};
