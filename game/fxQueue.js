'use strict';

/**
 * Shared FX event buffer helper for board game engines.
 * Keeps a monotonic sequence counter across restarts so clients
 * never replay stale animations on reconnect or new matches.
 */

function initFxState(target, seqKey = '_fxSeq', listKey = 'fxEvents') {
  if (!target) return;
  target[listKey] = [];
  if (!Number.isInteger(target[seqKey])) {
    target[seqKey] = 0;
  }
}

function pushFxEvent(
  target,
  type,
  payload = {},
  { maxSize = 20, seqKey = '_fxSeq', listKey = 'fxEvents' } = {},
) {
  if (!target || !type) return null;
  if (!Array.isArray(target[listKey])) target[listKey] = [];
  if (!Number.isInteger(target[seqKey])) target[seqKey] = 0;

  target[seqKey] += 1;
  const event = {
    seq: target[seqKey],
    ts: Date.now(),
    type,
    ...payload,
  };
  target[listKey].push(event);

  if (target[listKey].length > maxSize) {
    target[listKey].splice(0, target[listKey].length - maxSize);
  }
  return event;
}

function clearFxEvents(target, listKey = 'fxEvents') {
  if (!target) return;
  target[listKey] = [];
}

function snapshotFxEvents(target, listKey = 'fxEvents') {
  if (!target || !Array.isArray(target[listKey])) return [];
  return target[listKey].slice();
}

module.exports = {
  initFxState,
  pushFxEvent,
  clearFxEvents,
  snapshotFxEvents,
};
