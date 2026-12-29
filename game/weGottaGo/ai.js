'use strict';

const { WGG_PHYSICS } = require('./rules');
const { resolveMovement, hasLineOfSight } = require('./maps');

function createMonsters(map, count = 1) {
  const wps = map.monsterWaypoints || [{ x: 0, z: 0 }];
  const monsters = [];
  for (let i = 0; i < count; i += 1) {
    const startIdx = (i * Math.max(1, Math.floor(wps.length / Math.max(1, count)))) % wps.length;
    const wp = wps[startIdx];
    monsters.push({
      id: `m${i + 1}`,
      x: wp.x,
      z: wp.z,
      yaw: 0,
      state: 'PATROL', // PATROL | INVESTIGATE | CHASE
      waypointIdx: (startIdx + 1) % wps.length,
      targetX: wp.x,
      targetZ: wp.z,
      targetPlayerId: null,
      investigateUntil: 0,
      stunnedUntil: 0,
      victimCooldowns: {},
    });
  }
  return monsters;
}

function alertMonstersToNoise(wgg, x, z, radius, now) {
  const rSq = radius * radius;
  for (const m of wgg.monsters) {
    if (m.state === 'CHASE') continue;
    const dx = x - m.x;
    const dz = z - m.z;
    if (dx * dx + dz * dz <= rSq) {
      m.state = 'INVESTIGATE';
      m.targetX = x;
      m.targetZ = z;
      m.investigateUntil = now + 7000;
    }
  }
}

function stepMonsters(wgg, map, dt, now, diff, applyPressureFn, cancelClenchFn, fxOut) {
  const doorOpen = wgg.locksRemaining <= 0;
  const wps = map.monsterWaypoints || [{ x: 0, z: 0 }];

  for (const m of wgg.monsters) {
    if (m.stunnedUntil > now) {
      continue;
    }

    // Detect closest living non-ghost player in sight range
    let seenPlayer = null;
    let seenDistSq = WGG_PHYSICS.MONSTER_SIGHT_RANGE * WGG_PHYSICS.MONSTER_SIGHT_RANGE;
    for (const p of Object.values(wgg.players)) {
      if (!p.alive || p.ghost || p.seatedExitIdx !== null) continue;
      const dx = p.x - m.x;
      const dz = p.z - m.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < seenDistSq && hasLineOfSight(map, m.x, m.z, p.x, p.z, doorOpen)) {
        seenDistSq = dSq;
        seenPlayer = p;
      }
    }

    if (seenPlayer) {
      m.state = 'CHASE';
      m.targetPlayerId = seenPlayer.id;
      m.targetX = seenPlayer.x;
      m.targetZ = seenPlayer.z;
    } else if (m.state === 'CHASE') {
      const distToTarget = Math.hypot(m.targetX - m.x, m.targetZ - m.z);
      if (distToTarget < 1.2) {
        m.state = 'PATROL';
        m.targetPlayerId = null;
      }
    } else if (m.state === 'INVESTIGATE') {
      const distToTarget = Math.hypot(m.targetX - m.x, m.targetZ - m.z);
      if (now >= m.investigateUntil || distToTarget < 1.3) {
        m.state = 'PATROL';
      }
    }

    if (m.state === 'PATROL') {
      const wp = wps[m.waypointIdx % wps.length];
      m.targetX = wp.x;
      m.targetZ = wp.z;
      if (Math.hypot(wp.x - m.x, wp.z - m.z) < 1.2) {
        m.waypointIdx = (m.waypointIdx + 1) % wps.length;
        const nextWp = wps[m.waypointIdx];
        m.targetX = nextWp.x;
        m.targetZ = nextWp.z;
      }
    }

    const speed = m.state === 'CHASE' ? diff.monsterChaseSpeed : diff.monsterSpeed;
    const dx = m.targetX - m.x;
    const dz = m.targetZ - m.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.05) {
      const vx = (dx / dist) * speed * dt;
      const vz = (dz / dist) * speed * dt;
      const next = resolveMovement(map, m.x, m.z, WGG_PHYSICS.MONSTER_RADIUS, vx, vz, doorOpen);
      // Simple stuck recovery when patrolling
      const moved = Math.hypot(next.x - m.x, next.z - m.z);
      m.x = next.x;
      m.z = next.z;
      m.yaw = Math.atan2(dx, dz);
      if (m.state === 'PATROL' && moved < speed * dt * 0.25) {
        m.waypointIdx = (m.waypointIdx + 1) % wps.length;
      }
    }

    // Check jumpscare attack against living players
    for (const p of Object.values(wgg.players)) {
      if (!p.alive || p.ghost || p.seatedExitIdx !== null) continue;
      const lastHit = m.victimCooldowns[p.id] || 0;
      if (now - lastHit < WGG_PHYSICS.MONSTER_VICTIM_CD_MS) continue;
      const pdx = p.x - m.x;
      const pdz = p.z - m.z;
      const pDist = Math.hypot(pdx, pdz);
      if (pDist <= WGG_PHYSICS.MONSTER_ATTACK_RANGE) {
        m.victimCooldowns[p.id] = now;
        p.jumpscareUntil = now + 900;
        p.seatedSingleToiletIdx = null;
        p.sitEndsAt = 0;
        if (cancelClenchFn) cancelClenchFn(p);

        // Knockback away from monster
        const len = Math.max(0.01, pDist);
        const pushed = resolveMovement(
          map,
          p.x,
          p.z,
          WGG_PHYSICS.PLAYER_RADIUS,
          (pdx / len) * 2.6,
          (pdz / len) * 2.6,
          doorOpen,
        );
        p.x = pushed.x;
        p.z = pushed.z;

        if (applyPressureFn) {
          applyPressureFn(
            wgg,
            map,
            p,
            WGG_PHYSICS.MONSTER_JUMPSCARE_SOLID,
            WGG_PHYSICS.MONSTER_JUMPSCARE_GAS,
            now,
            'jumpscare',
            fxOut,
          );
        }
        fxOut.push({
          type: 'jumpscare',
          x: p.x,
          z: p.z,
          targetId: p.id,
          monsterId: m.id,
          ts: now,
        });
      }
    }
  }
}

module.exports = {
  createMonsters,
  alertMonstersToNoise,
  stepMonsters,
};
