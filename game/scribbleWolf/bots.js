'use strict';

const {
  SW_MAP_DESK,
  SW_LIMITS,
  BOT_CHAT_LINES,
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

    if (b.targetPos && now < b.nextThinkAt && dist2D(p.x, p.z, b.targetPos.x, b.targetPos.z) >= 0.7) {
      // Keep moving toward current target
    } else if (p.role === 'good' && sw.lightsOutEndsAt > now && SW_MAP_DESK.lampSwitch && rng() < 0.35) {
      b.targetPos = { x: SW_MAP_DESK.lampSwitch.x, z: SW_MAP_DESK.lampSwitch.z };
      b.nextThinkAt = now + 5000;
      b.stuckSince = now;
    } else {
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

/**
 * Step bot actions for tasks, bomb sabotage, and body reporting in practiceMode.
 */
function stepBotsActions(room, now, actions, rng = Math.random) {
  const sw = room.sw;
  if (!sw || !sw.practiceMode || !actions) return;

  for (const p of Object.values(sw.players)) {
    if (!p.isBot || !p.alive || p.left || p.ghost) continue;
    const b = p.bot || (p.bot = {});

    // 1. Good bots report reportable bodies within REPORT_RANGE after 1.5s
    if (p.role === 'good' && typeof actions.report === 'function') {
      const body = sw.bodies.find((bd) => bd.reportableAt <= now && dist2D(p.x, p.z, bd.x, bd.z) <= SW_LIMITS.REPORT_RANGE);
      if (body) {
        if (!b.reportAt) b.reportAt = now + 1500;
        if (now >= b.reportAt) {
          b.reportAt = 0;
          actions.report(p.id, now);
          return;
        }
      } else {
        b.reportAt = 0;
      }
    }

    // 2. Wolf bot occasionally triggers bomb or lights-out sabotage when ready
    if (p.role === 'wolf' && !sw.bomb && now >= (sw.lightsOutEndsAt || 0) && typeof actions.sabotage === 'function') {
      if (now >= p.sabotageCooldownUntil && rng() < 0.008) {
        const kind = (!sw.config.bombEnabled || rng() < 0.45) ? 'lights' : 'bomb';
        actions.sabotage(p.id, now, kind);
      }
    }

    // 2b. Good bots near lamp switch hold interact to restore lights
    if (p.role === 'good' && sw.lightsOutEndsAt > now && SW_MAP_DESK.lampSwitch) {
      if (dist2D(p.x, p.z, SW_MAP_DESK.lampSwitch.x, SW_MAP_DESK.lampSwitch.z) <= SW_LIMITS.HOLD_RANGE + 0.4) {
        p.input.mx = 0;
        p.input.mz = 0;
        p.input.interact = true;
      } else {
        p.input.interact = false;
      }
    } else {
      p.input.interact = false;
    }

    // 3. Good bots slowly complete tasks when standing near an unfinished station
    if (p.role === 'good' && Array.isArray(p.tasks) && typeof actions.completeBotTask === 'function') {
      const task = p.tasks.find((t) => !t.done);
      if (task) {
        const stId = task.type === 'fetch' && task.step === 1 ? task.dropStationId : task.stationId;
        const st = SW_MAP_DESK.stations.find((s) => s.id === stId);
        if (st && dist2D(p.x, p.z, st.x, st.z) <= SW_LIMITS.STATION_RANGE + 0.6) {
          if (!b.taskWaitUntil) b.taskWaitUntil = now + 6000 + Math.floor(rng() * 6000);
          if (now >= b.taskWaitUntil) {
            b.taskWaitUntil = 0;
            actions.completeBotTask(p.id, task);
          }
        }
      }
    }
  }
}

/**
 * Step bot discussion chats & voting during meetings so solo practice never stalls.
 */
function stepBotsMeeting(room, now, actions, rng = Math.random) {
  const sw = room.sw;
  if (!sw || !sw.practiceMode || !sw.meeting || !actions) return;

  const livingBots = Object.values(sw.players).filter((p) => p.isBot && p.alive && !p.left && !p.ghost);

  if (room.phase === 'MEETING_DISCUSS' && typeof actions.botChat === 'function') {
    let spoken = sw.meeting.messages.filter((m) => m.isBot).length;
    if (spoken >= 3) return;
    for (const p of livingBots) {
      const b = p.bot || (p.bot = {});
      if (b.chatted) continue;
      if (!b.chatAt) {
        b.chatAt = now + 1800 + Math.floor(rng() * 3500);
      }
      if (now >= b.chatAt && spoken < 3) {
        b.chatted = true;
        spoken += 1;
        const line = BOT_CHAT_LINES[Math.floor(rng() * BOT_CHAT_LINES.length)];
        actions.botChat(p.id, line);
      }
    }
  }

  if (room.phase === 'MEETING_VOTE' && typeof actions.vote === 'function') {
    const aliveIds = Object.values(sw.players)
      .filter((p) => p.alive && !p.left && !p.ghost)
      .map((p) => p.id);
    for (const p of livingBots) {
      if (Object.prototype.hasOwnProperty.call(sw.meeting.votes, p.id)) continue;
      const b = p.bot || (p.bot = {});
      if (!b.voteAt) b.voteAt = now + 1800 + Math.floor(rng() * 4000);
      if (now >= b.voteAt) {
        const candidates = aliveIds.filter((id) => id !== p.id);
        const pick = rng() < 0.35 || candidates.length === 0
          ? 'skip'
          : candidates[Math.floor(rng() * candidates.length)];
        actions.vote(p.id, pick);
      }
    }
  }
}

module.exports = {
  pickWaypoint,
  stepBotsMove,
  stepBotsKill,
  stepBotsActions,
  stepBotsMeeting,
};
