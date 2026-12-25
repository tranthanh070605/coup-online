'use strict';

const { PA_PHYSICS } = require('./rules');
const { resolveMovement, getGroundHeightAt } = require('./maps');

function randRange(min, max) {
  return min + Math.random() * (max - min);
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function normalizeAngle(a) {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function steerYaw(currentYaw, targetYaw, maxDelta) {
  const diff = normalizeAngle(targetYaw - currentYaw);
  if (Math.abs(diff) <= maxDelta) return targetYaw;
  return normalizeAngle(currentYaw + Math.sign(diff) * maxDelta);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function steerValue(current, target, maxDelta) {
  const diff = target - current;
  if (Math.abs(diff) <= maxDelta) return target;
  return current + Math.sign(diff) * maxDelta;
}

function spawnNpcAt(npc, map, now = Date.now()) {
  const wp = pickRandom(map.waypoints);
  npc.x = wp.x + randRange(-1.8, 1.8);
  npc.z = wp.z + randRange(-1.8, 1.8);
  npc.y = getGroundHeightAt(map, npc.x, npc.z, 5);
  npc.vy = 0;
  npc.yaw = randRange(-Math.PI, Math.PI);
  npc.bodyYaw = npc.yaw;
  npc.pitch = 0;
  npc.headTargetYawOffset = 0;
  npc.headTargetPitch = 0;
  npc.nextHeadLookAt = now + randRange(500, 1800);
  npc.grounded = true;
  npc.alive = true;
  npc.respawnAt = 0;
  npc.aiState = 'idle';
  npc.stateEndsAt = now + randRange(800, 2600);
  npc.targetX = npc.x;
  npc.targetZ = npc.z;
  npc.panicTargetY = randRange(3.4, 6.4);
  npc.panicOrbitDir = Math.random() < 0.5 ? -1 : 1;
  npc.panicAngle = randRange(0, Math.PI * 2);
}

function createNpcFlock(map, count, now = Date.now()) {
  const npcs = [];
  for (let i = 0; i < count; i += 1) {
    const npc = {
      uid: `npc_${i}`,
      eid: '',
      isNpc: true,
      x: 0,
      y: 0,
      z: 0,
      vy: 0,
      yaw: 0,
      bodyYaw: 0,
      pitch: 0,
      headTargetYawOffset: 0,
      headTargetPitch: 0,
      nextHeadLookAt: now + randRange(500, 1800),
      grounded: true,
      alive: true,
      flapping: false,
      anim: 'idle',
      respawnAt: 0,
      aiState: 'idle',
      stateEndsAt: now,
      targetX: 0,
      targetZ: 0,
      panicTargetY: 4.5,
      panicOrbitDir: 1,
      panicAngle: 0,
    };
    spawnNpcAt(npc, map, now);
    npcs.push(npc);
  }
  return npcs;
}

function chooseNextNormalState(npc, map, now, crumbs) {
  const roll = Math.random();
  if (roll < 0.28) {
    npc.aiState = 'idle';
    npc.stateEndsAt = now + randRange(1100, 3200);
    npc.anim = 'idle';
    return;
  }
  if (roll < 0.52) {
    npc.aiState = 'peck';
    npc.stateEndsAt = now + randRange(1200, 2700);
    npc.anim = 'peck';
    return;
  }
  // Prefer walking toward a nearby waypoint or active crumb
  if (crumbs && crumbs.length > 0 && Math.random() < 0.25) {
    const active = crumbs.filter((c) => c.active);
    if (active.length > 0) {
      const c = pickRandom(active);
      npc.targetX = c.x + randRange(-0.9, 0.9);
      npc.targetZ = c.z + randRange(-0.9, 0.9);
      npc.aiState = 'walk';
      npc.stateEndsAt = now + randRange(2500, 5500);
      npc.anim = 'walk';
      return;
    }
  }
  const wp = pickRandom(map.waypoints);
  npc.targetX = wp.x + randRange(-2.0, 2.0);
  npc.targetZ = wp.z + randRange(-2.0, 2.0);
  npc.aiState = Math.random() < 0.14 ? 'hop' : 'walk';
  npc.stateEndsAt = now + randRange(2000, 5200);
  if (npc.aiState === 'hop' && npc.grounded) {
    npc.vy = PA_PHYSICS.JUMP_VEL * 0.82;
    npc.grounded = false;
  }
}

function tickNpc(npc, map, dt, now, panicUntil, crumbs) {
  if (!npc.alive) {
    if (npc.respawnAt && now >= npc.respawnAt) {
      spawnNpcAt(npc, map, now);
    }
    return;
  }

  if (typeof npc.bodyYaw !== 'number' || !Number.isFinite(npc.bodyYaw)) {
    npc.bodyYaw = npc.yaw;
  }

  // FLOCK PANIC: All NPCs take off and fly wildly up for 4 seconds!
  if (panicUntil && now < panicUntil) {
    npc.aiState = 'panic_fly';
    npc.flapping = true;
    npc.anim = 'fly';
    npc.panicAngle += npc.panicOrbitDir * randRange(1.2, 2.0) * dt;
    const speed = PA_PHYSICS.FLY_SPEED * 0.95;
    const dx = Math.sin(npc.panicAngle) * speed;
    const dz = Math.cos(npc.panicAngle) * speed;
    const desiredYaw = Math.atan2(dx, dz);
    npc.bodyYaw = steerYaw(npc.bodyYaw, desiredYaw, 5.5 * dt);
    npc.yaw = steerYaw(npc.yaw, desiredYaw, 5.5 * dt);
    npc.pitch = steerValue(npc.pitch || 0, 0.15, 4.0 * dt);

    const hw = map.width / 2 - 2.6;
    const hd = map.depth / 2 - 2.6;
    npc.x = Math.max(-hw, Math.min(hw, npc.x + dx * dt));
    npc.z = Math.max(-hd, Math.min(hd, npc.z + dz * dt));

    // Bounce back gently from outer boundary
    if (Math.abs(npc.x) >= hw - 0.1 || Math.abs(npc.z) >= hd - 0.1) {
      npc.panicAngle += Math.PI * 0.7;
    }

    if (npc.y < npc.panicTargetY) {
      npc.vy = Math.min(PA_PHYSICS.FLY_ASCEND_VEL * 1.15, (npc.vy || 0) + 18 * dt);
    } else {
      npc.vy = Math.sin(now * 0.008 + npc.panicAngle) * 1.4;
    }
    npc.y = Math.min(map.maxHeight - 1.2, Math.max(0.2, npc.y + npc.vy * dt));
    npc.grounded = false;
    return;
  }

  // Smooth descent after panic ends
  if (npc.aiState === 'panic_fly') {
    const groundY = getGroundHeightAt(map, npc.x, npc.z, npc.y);
    if (npc.y > groundY + 0.08) {
      npc.flapping = true;
      npc.anim = 'fly';
      npc.vy = -3.4;
      npc.y = Math.max(groundY, npc.y + npc.vy * dt);
      npc.grounded = npc.y <= groundY;
      npc.pitch = steerValue(npc.pitch || 0, 0, 4.0 * dt);
      return;
    }
    npc.y = groundY;
    npc.vy = 0;
    npc.grounded = true;
    npc.flapping = false;
    npc.pitch = 0;
    chooseNextNormalState(npc, map, now, crumbs);
  }

  if (now >= npc.stateEndsAt) {
    chooseNextNormalState(npc, map, now, crumbs);
  }

  let vx = 0;
  let vz = 0;
  let isFlying = false;
  const maxHeadYaw = PA_PHYSICS.MAX_HEAD_YAW || 1.31;

  if (npc.aiState === 'walk' || npc.aiState === 'hop') {
    const diffX = npc.targetX - npc.x;
    const diffZ = npc.targetZ - npc.z;
    const dist = Math.hypot(diffX, diffZ);
    if (dist < 0.75) {
      chooseNextNormalState(npc, map, now, crumbs);
    } else {
      const targetYaw = Math.atan2(diffX, diffZ);
      npc.bodyYaw = steerYaw(npc.bodyYaw, targetYaw, 3.0 * dt);
      if (now >= (npc.nextHeadLookAt || 0)) {
        npc.headTargetYawOffset = Math.random() < 0.5 ? 0 : randRange(-0.45, 0.45);
        npc.headTargetPitch = randRange(-0.12, 0.15);
        npc.nextHeadLookAt = now + randRange(900, 2200);
      }
      const desiredHeadYaw = normalizeAngle(targetYaw + (npc.headTargetYawOffset || 0));
      npc.yaw = steerYaw(npc.yaw, desiredHeadYaw, 5.2 * dt);
      const headDiff = normalizeAngle(npc.yaw - npc.bodyYaw);
      if (Math.abs(headDiff) > maxHeadYaw) {
        npc.yaw = normalizeAngle(npc.bodyYaw + Math.sign(headDiff) * maxHeadYaw);
      }
      npc.pitch = steerValue(npc.pitch || 0, clamp(npc.headTargetPitch || 0, -0.12, 0.15), 3.5 * dt);
      // Match EXACTLY player walk speed so players can blend in!
      vx = Math.sin(npc.bodyYaw) * PA_PHYSICS.WALK_SPEED;
      vz = Math.cos(npc.bodyYaw) * PA_PHYSICS.WALK_SPEED;
      npc.anim = npc.grounded ? 'walk' : 'fly';
      if (npc.aiState === 'hop' && !npc.grounded) {
        isFlying = npc.vy > 0;
      }
    }
  } else if (npc.aiState === 'peck') {
    npc.anim = 'peck';
    if (now >= (npc.nextHeadLookAt || 0)) {
      npc.headTargetYawOffset = randRange(-0.35, 0.35);
      npc.headTargetPitch = randRange(-0.32, -0.12);
      npc.nextHeadLookAt = now + randRange(600, 1400);
    }
    const targetHeadYaw = normalizeAngle(npc.bodyYaw + clamp(npc.headTargetYawOffset || 0, -maxHeadYaw, maxHeadYaw));
    npc.yaw = steerYaw(npc.yaw, targetHeadYaw, 7.5 * dt);
    npc.pitch = steerValue(npc.pitch || 0, npc.headTargetPitch || -0.2, 4.5 * dt);
  } else {
    npc.anim = 'idle';
    if (now >= (npc.nextHeadLookAt || 0)) {
      npc.headTargetYawOffset = Math.random() < 0.25 ? 0 : randRange(-1.15, 1.15);
      npc.headTargetPitch = randRange(-0.25, 0.35);
      npc.nextHeadLookAt = now + randRange(800, 2400);
    }
    const targetHeadYaw = normalizeAngle(npc.bodyYaw + clamp(npc.headTargetYawOffset || 0, -maxHeadYaw, maxHeadYaw));
    npc.yaw = steerYaw(npc.yaw, targetHeadYaw, 7.5 * dt);
    npc.pitch = steerValue(npc.pitch || 0, npc.headTargetPitch || 0, 4.5 * dt);
  }

  resolveMovement(map, npc, vx, vz, dt, { isFlying });
  npc.flapping = !npc.grounded;
  if (!npc.grounded) {
    npc.anim = 'fly';
  }
}

module.exports = {
  createNpcFlock,
  spawnNpcAt,
  tickNpc,
};
