'use strict';

/**
 * Shared Spectator God Mode helpers usable by any board game in the room manager.
 *
 * Security invariant:
 *   Living players NEVER receive God Mode visibility. God Mode is computed
 *   strictly server-side from room.godModeSpectate, room.phase, and viewer.alive.
 */

function isGodModeEnabled(room) {
  return room ? room.godModeSpectate !== false : true;
}

function resolveViewerPlayer(room, viewerOrId) {
  if (!room || !viewerOrId) return null;
  if (typeof viewerOrId === 'object') return viewerOrId;
  if (!Array.isArray(room.players)) return null;
  return room.players.find((p) => p.id === viewerOrId) || null;
}

function canViewerUseGodMode(room, viewerOrId) {
  if (!room || room.phase === 'LOBBY') return false;
  if (!isGodModeEnabled(room)) return false;
  const viewer = resolveViewerPlayer(room, viewerOrId);
  return Boolean(viewer && viewer.alive === false);
}

function setGodModeSpectate(room, requesterId, enabled) {
  if (!room || room.phase !== 'LOBBY') {
    return { ok: false, error: 'Chỉ chỉnh chế độ Thượng Đế được khi đang ở sảnh chờ.' };
  }
  if (room.hostId !== requesterId) {
    return { ok: false, error: 'Chỉ chủ phòng mới được chỉnh chế độ Thượng Đế.' };
  }
  if (typeof enabled !== 'boolean') {
    return { ok: false, error: 'Giá trị chế độ Thượng Đế không hợp lệ.' };
  }
  room.godModeSpectate = enabled;
  return { ok: true, godModeSpectate: enabled };
}

module.exports = {
  isGodModeEnabled,
  canViewerUseGodMode,
  setGodModeSpectate,
};
