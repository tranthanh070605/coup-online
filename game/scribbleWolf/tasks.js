'use strict';

const crypto = require('node:crypto');
const {
  SW_MAP_DESK,
  TRACE_TEMPLATES,
  SW_LIMITS,
  scoreTraceCoverage,
} = require('./rules');

function shuffle(arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

const TASK_LABELS = {
  fetch: (a, b) => `Nhặt ở ${a.label} → nộp tại ${b.label}`,
  hold: (a) => `Giữ E 3s tại ${a.label}`,
  trace: (a, tpl) => `${tpl.name} tại ${a.label}`,
  spin: (a) => `${a.spinLabel || 'Xoay đĩa'} tại ${a.label}`,
};

/**
 * Assign `count` non-overlapping tasks across desk stations.
 * Wolves receive a matching fake list so they can blend in without contributing progress.
 */
function assignTasksToPlayers(sw, count = 4) {
  const stations = SW_MAP_DESK.stations;
  const fetchSrc = stations.filter((s) => s.group === 'fetch_src');
  const fetchDst = stations.filter((s) => s.group === 'fetch_dst');
  const holdSt = stations.filter((s) => s.group === 'hold');
  const traceSt = stations.filter((s) => s.group === 'trace');
  const spinSt = stations.filter((s) => s.group === 'spin');

  const taskCount = Math.max(1, Math.min(6, Math.floor(count) || 4));

  for (const p of Object.values(sw.players)) {
    const usedStations = new Set();
    const list = [];

    const typesPool = ['fetch', 'hold', 'trace', 'spin'];
    const srcPool = shuffle(fetchSrc);
    const dstPool = shuffle(fetchDst);
    const holdPool = shuffle(holdSt);
    const tracePool = shuffle(traceSt);
    const spinPool = shuffle(spinSt);
    const tplPool = shuffle(TRACE_TEMPLATES);

    for (let i = 0; i < taskCount; i += 1) {
      const type = typesPool[i % typesPool.length];
      if (type === 'fetch') {
        const src = srcPool.find((s) => !usedStations.has(s.id)) || srcPool[0];
        const dst = dstPool.find((s) => !usedStations.has(s.id)) || dstPool[0];
        if (src && dst) {
          usedStations.add(src.id);
          usedStations.add(dst.id);
          list.push({
            id: `t_${i}_${crypto.randomBytes(2).toString('hex')}`,
            type: 'fetch',
            stationId: src.id,
            dropStationId: dst.id,
            carryKind: src.carryKind || 'button',
            label: TASK_LABELS.fetch(src, dst),
            step: 0, // 0 = pickup, 1 = deliver
            done: false,
            fake: p.role === 'wolf',
          });
          continue;
        }
      }
      if (type === 'trace') {
        const st = tracePool.find((s) => !usedStations.has(s.id)) || stations.find((s) => !usedStations.has(s.id));
        const tpl = tplPool[i % tplPool.length];
        if (st && tpl) {
          usedStations.add(st.id);
          list.push({
            id: `t_${i}_${crypto.randomBytes(2).toString('hex')}`,
            type: 'trace',
            stationId: st.id,
            templateId: tpl.id,
            label: TASK_LABELS.trace(st, tpl),
            step: 0,
            done: false,
            fake: p.role === 'wolf',
          });
          continue;
        }
      }
      if (type === 'spin') {
        const st = spinPool.find((s) => !usedStations.has(s.id)) || spinPool[0];
        if (st) {
          usedStations.add(st.id);
          list.push({
            id: `t_${i}_${crypto.randomBytes(2).toString('hex')}`,
            type: 'spin',
            stationId: st.id,
            spinLabel: st.spinLabel || 'Xoay đĩa than',
            label: TASK_LABELS.spin(st),
            step: 0,
            done: false,
            fake: p.role === 'wolf',
          });
          continue;
        }
      }
      const st = holdPool.find((s) => !usedStations.has(s.id)) || stations.find((s) => !usedStations.has(s.id));
      if (st) {
        usedStations.add(st.id);
        list.push({
          id: `t_${i}_${crypto.randomBytes(2).toString('hex')}`,
          type: 'hold',
          stationId: st.id,
          label: TASK_LABELS.hold(st),
          step: 0,
          done: false,
          fake: p.role === 'wolf',
        });
      }
    }

    p.tasks = list;
    p.carrying = null;
  }
}

function getStationById(id) {
  return SW_MAP_DESK.stations.find((s) => s.id === id) || null;
}

/**
 * Total progress excludes unfinished tasks of dead or disconnected/left good players
 * so task victory always remains achievable (ghosts do not perform tasks).
 */
function computeTaskProgress(sw) {
  let done = 0;
  let total = 0;
  for (const p of Object.values(sw.players || {})) {
    if (p.role !== 'good' || !Array.isArray(p.tasks)) continue;
    for (const t of p.tasks) {
      if (t.done) {
        done += 1;
        total += 1;
      } else if (p.alive && !p.left && !p.ghost) {
        total += 1;
      }
    }
  }
  if (total <= 0) return { done: 0, total: 0, pct: 0 };
  return { done, total, pct: Math.min(1, done / total) };
}

function validateTraceSubmission(templateId, points, durationMs) {
  const tpl = TRACE_TEMPLATES.find((t) => t.id === templateId);
  if (!tpl) return { ok: false, error: 'Mẫu nét chấm không hợp lệ.' };
  const dur = Number(durationMs) || 0;
  if (dur < SW_LIMITS.TRACE_MIN_DURATION_MS) {
    return { ok: false, error: 'Bạn tô quá nhanh! Hãy tô cẩn thận theo nét chấm.' };
  }
  if (!Array.isArray(points) || points.length === 0) {
    return { ok: false, error: 'Chưa có nét tô nào.' };
  }
  const clipped = points.slice(0, SW_LIMITS.MAX_TRACE_POINTS);
  const cov = scoreTraceCoverage(tpl.points, clipped, SW_LIMITS.TRACE_TOLERANCE);
  if (cov < SW_LIMITS.TRACE_MIN_COVERAGE) {
    return { ok: false, error: `Chưa khớp mẫu nét chấm (${Math.round(cov * 100)}%, cần ≥ 70%).` };
  }
  return { ok: true, coverage: cov };
}

function validateSpinSubmission(turns, durationMs) {
  const t = Number(turns) || 0;
  const dur = Number(durationMs) || 0;
  if (dur < SW_LIMITS.SPIN_MIN_DURATION_MS) {
    return { ok: false, error: 'Bạn xoay quá nhanh! Hãy xoay đều tay.' };
  }
  if (t < SW_LIMITS.SPIN_MIN_TURNS) {
    return { ok: false, error: `Cần xoay đủ ${SW_LIMITS.SPIN_MIN_TURNS} vòng.` };
  }
  return { ok: true, turns: t };
}

module.exports = {
  assignTasksToPlayers,
  getStationById,
  computeTaskProgress,
  validateTraceSubmission,
  validateSpinSubmission,
};
