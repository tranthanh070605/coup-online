'use strict';

const {
  SW_MAP_DESK,
  dist2D,
  isPointInsideAnyBlocker,
  SW_LIMITS,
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

module.exports = {
  pickWaypoint,
  stepBotsMove,
};
