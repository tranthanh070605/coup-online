'use strict';

const {
  SW_MAP_DESK,
  SW_LIMITS,
  dist2D,
  hasLineOfSight,
  isPointInsideAnyBlocker,
} = require('./rules');

function pickWaypoint(rng = Math.random) {
  const candidates = [];
  for (const s of SW_MAP_DESK.stations) {
    candidates.push({ x: s.x, z: s.z });
  }
  for (const h of SW_MAP_DESK.hidingSpots) {
    if (!isPointInsideAnyBlocker(h.x, h.z, SW_LIMITS.PLAYER_RADIUS, SW_MAP_DESK)) {
      candidates.push({ x: h.x, z: h.z });
    }
  }
  candidates.push({ x: 0, z: 0 });
  const base = candidates[Math.floor(rng() * candidates.length)];
  const jx = (rng() - 0.5) * 1.4;
  const jz = (rng() - 0.5) * 1.4;
  const tx = base.x + jx;
  const tz = base.z + jz;
  if (isPointInsideAnyBlocker(tx, tz, SW_LIMITS.PLAYER_RADIUS, SW_MAP_DESK)) {
    return { x: base.x, z: base.z };
  }
  return { x: tx, z: tz };
}

/**
 * Step movement inputs for practiceMode bots.
 * Writes normalized mx/mz directly into bot.input and sets bot.lastInputAt = now.
 */
function stepBotsMove(room, _dt, now, rng = Math.random) {
  const sw = room.sw;
  if (!sw || !sw.practiceMode) return;

  for (const p of Object.values(sw.players)) {
    if (!p.isBot || p.left || !p.alive || p.ghost) {
      if (p.isBot) {
        p.input.mx = 0;
        p.input.mz = 0;
        p.input.jump = false;
      }
      continue;
    }

    const b = p.bot || (p.bot = {
      targetPos: null,
      nextThinkAt: 0,
      stuckSince: 0,
      lastX: p.x,
      lastZ: p.z,
      voteAt: 0,
      chatAt: 0,
      chatted: false,
      killCooldownAt: 0,
      reportAt: 0,
      taskWaitUntil: 0,
    });

    // Detect if stuck (> 1.5s with minimal movement)
    const moved = dist2D(p.x, p.z, b.lastX, b.lastZ);
    if (moved > 0.08) {
      b.lastX = p.x;
      b.lastZ = p.z;
      b.stuckSince = now;
    } else if (!b.stuckSince) {
      b.stuckSince = now;
    } else if (now - b.stuckSince > 1500) {
      b.targetPos = pickWaypoint(rng);
      b.nextThinkAt = now + 2500 + Math.floor(rng() * 3500);
      b.stuckSince = now;
    }

    if (!b.targetPos || now >= b.nextThinkAt || dist2D(p.x, p.z, b.targetPos.x, b.targetPos.z) < 0.7) {
      b.targetPos = pickWaypoint(rng);
      b.nextThinkAt = now + 3500 + Math.floor(rng() * 4000);
      b.stuckSince = now;
    }

    const dx = b.targetPos.x - p.x;
    const dz = b.targetPos.z - p.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d > 0.25) {
      p.input.mx = dx / d;
      p.input.mz = dz / d;
      p.input.jump = rng() < 0.004;
    } else {
      p.input.mx = 0;
      p.input.mz = 0;
      p.input.jump = false;
    }
    p.lastInputAt = now;
  }
}

/**
 * Step bot wolf kill attempts in practiceMode when player chose role='good'.
 * Prefers killing other bots first; kills player only when isolated (no witness).
 */
function stepBotsKill(room, now, actions) {
  const sw = room.sw;
  if (!sw || !sw.practiceMode || !actions || typeof actions.kill !== 'function') return;

  for (const p of Object.values(sw.players)) {
    if (!p.isBot || p.role !== 'wolf' || !p.alive || p.left || p.ghost) continue;
    if (now < p.killCooldownUntil || now < p.morphUntil || now < p.drawingSkinUntil) continue;

    let chosen = null;
    let bestBotDist = SW_LIMITS.KILL_RANGE;
    let humanCandidate = null;

    for (const t of Object.values(sw.players)) {
      if (t.id === p.id || !t.alive || t.left || t.ghost || t.role === 'wolf') continue;
      if (!t.isBot && t.disconnectedAt > 0) continue;
      const d = dist2D(p.x, p.z, t.x, t.z);
      if (d > SW_LIMITS.KILL_RANGE) continue;
      if (!hasLineOfSight(p, t, SW_MAP_DESK)) continue;
      if (t.isBot && d <= bestBotDist) {
        bestBotDist = d;
        chosen = t;
      } else if (!t.isBot) {
        humanCandidate = t;
      }
    }

    if (!chosen && humanCandidate) {
      // Only attack human when no other living good bot has LOS within vision radius
      const witnessed = Object.values(sw.players).some((w) => {
        if (w.id === p.id || w.id === humanCandidate.id || !w.alive || w.left || w.ghost) return false;
        const d = dist2D(w.x, w.z, p.x, p.z);
        return d <= SW_LIMITS.VISION_RADIUS_GOOD && hasLineOfSight(w, p, SW_MAP_DESK);
      });
      if (!witnessed) chosen = humanCandidate;
    }

    if (chosen) {
      actions.kill(p.id, now);
    }
  }
}

module.exports = {
  pickWaypoint,
  stepBotsMove,
  stepBotsKill,
};
