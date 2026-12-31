'use strict';

const { AVATARS } = require('../avatars');
const { FMO_PHYSICS, flipOneDigit } = require('./rules');
const { raycastWorld, isSegmentBlockedBySmoke } = require('../../public/games/figureMeOutMaps');

const DIFF_PARAMS = {
  easy: { readTimeSec: 4.2, mistakeChance: 0.22, utilityChance: 0.0, speedMult: 0.72 },
  normal: { readTimeSec: 2.9, mistakeChance: 0.10, utilityChance: 0.08, speedMult: 0.88 },
  hard: { readTimeSec: 1.9, mistakeChance: 0.04, utilityChance: 0.18, speedMult: 1.0 },
};

const MAX_READ_DIST = 22.0;
const COS_BOT_FOV = Math.cos((50 * Math.PI) / 180); // ±50°
const FOREHEAD_DOT_MIN = 0.15;

function normalizeAngle(a) {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function steerYaw(cur, target, maxStep) {
  const diff = normalizeAngle(target - cur);
  if (Math.abs(diff) <= maxStep) return target;
  return normalizeAngle(cur + Math.sign(diff) * maxStep);
}

function createBotProfiles(count, existingAvatarIds = []) {
  const used = new Set(existingAvatarIds);
  const pool = AVATARS.filter((a) => !used.has(a.id));
  const fallback = AVATARS.slice();
  const bots = [];

  for (let i = 0; i < count; i += 1) {
    const pick = pool.length > 0
      ? pool.splice(Math.floor(Math.random() * pool.length), 1)[0]
      : fallback[i % fallback.length];
    const shortName = pick.name.split(' ')[0];
    bots.push({
      id: `bot_${i + 1}`,
      name: `Bot ${pick.name}`.slice(0, 18),
      shortName,
      avatarId: pick.id,
      isBot: true,
    });
  }
  return bots;
}

function canBotReadTarget(map, smokes, bot, target, now) {
  if (!target.alive || target.id === bot.id) return false;
  if (bot.team !== 0 && target.team === bot.team) return false;
  if (now < bot.blindUntil) return false;
  if (now < target.visorUntil) return false;

  const botEyeY = bot.y + (bot.prone ? FMO_PHYSICS.PRONE_EYE_Y : bot.crouch ? FMO_PHYSICS.CROUCH_EYE_Y : FMO_PHYSICS.STAND_EYE_Y);
  const tgtForeheadY = target.y + (target.prone ? FMO_PHYSICS.PRONE_FOREHEAD_Y : target.crouch ? FMO_PHYSICS.CROUCH_FOREHEAD_Y : FMO_PHYSICS.STAND_FOREHEAD_Y);

  const dx = target.x - bot.x;
  const dy = tgtForeheadY - botEyeY;
  const dz = target.z - bot.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist > MAX_READ_DIST || dist < 0.01) return false;

  const ndx = dx / dist;
  const ndy = dy / dist;
  const ndz = dz / dist;

  // Within bot's horizontal FOV
  const bfx = Math.sin(bot.yaw);
  const bfz = Math.cos(bot.yaw);
  const horizLen = Math.hypot(dx, dz) || 1;
  const botLookDot = (bfx * dx + bfz * dz) / horizLen;
  if (botLookDot < COS_BOT_FOV) return false;

  // Target's forehead must be facing toward the bot
  const tfx = Math.sin(target.yaw);
  const tfz = Math.cos(target.yaw);
  const toBotX = (bot.x - target.x) / horizLen;
  const toBotZ = (bot.z - target.z) / horizLen;
  const foreheadDot = tfx * toBotX + tfz * toBotZ;
  if (foreheadDot <= FOREHEAD_DOT_MIN) return false;

  // Blocked by smoke?
  if (isSegmentBlockedBySmoke(bot.x, botEyeY, bot.z, target.x, tgtForeheadY, target.z, smokes)) {
    return false;
  }

  // Blocked by world geometry?
  const ray = raycastWorld(map, bot.x, botEyeY, bot.z, ndx, ndy, ndz, dist - 0.18);
  if (ray.hit) return false;

  return true;
}

function tickBots(room, map, dt, now, helpers) {
  const fmo = room.fmo;
  if (!fmo) return;
  const diff = DIFF_PARAMS[(room.fmoConfig && room.fmoConfig.botDifficulty) || 'normal'] || DIFF_PARAMS.normal;
  const entities = Object.values(fmo.entities);
  const waypoints = map.waypoints || [];

  for (let i = 0; i < entities.length; i += 1) {
    const bot = entities[i];
    if (!bot.isBot || !bot.alive) continue;

    // Pick or rotate waypoint target
    if (!bot.ai) {
      bot.ai = {
        wpIdx: Math.floor(Math.random() * Math.max(1, waypoints.length)),
        repathAt: now + 3000 + Math.random() * 2500,
        targetId: null,
        readProgress: 0,
        crouchUntil: 0,
        lastUtilityAt: 0,
      };
    }

    const ai = bot.ai;
    let moveX = 0;
    let moveZ = 0;
    let wantCrouch = now < ai.crouchUntil;
    let wantSprint = false;

    // Defensive crouch when exposed or blinded
    if (now < bot.exposedUntil && now > ai.crouchUntil) {
      ai.crouchUntil = now + 1100;
      wantCrouch = true;
    }

    // Safe zone priority
    const zone = fmo.zone;
    let navX = null;
    let navZ = null;
    if (zone && zone.active) {
      const distZone = Math.hypot(bot.x - zone.x, bot.z - zone.z);
      if (distZone > Math.max(1.5, zone.radius - 1.5)) {
        navX = zone.x;
        navZ = zone.z;
        wantSprint = true;
        wantCrouch = false;
      }
    }

    // Find best readable enemy
    let bestTarget = null;
    let bestDist = Infinity;
    for (let j = 0; j < entities.length; j += 1) {
      const other = entities[j];
      if (!canBotReadTarget(map, fmo.smokes, bot, other, now)) continue;
      const d = Math.hypot(other.x - bot.x, other.z - bot.z);
      if (d < bestDist) {
        bestDist = d;
        bestTarget = other;
      }
    }

    if (bestTarget && now >= bot.typeLockUntil) {
      if (ai.targetId !== bestTarget.id) {
        ai.targetId = bestTarget.id;
        ai.readProgress = 0;
      }
      const aimYaw = Math.atan2(bestTarget.x - bot.x, bestTarget.z - bot.z);
      bot.yaw = steerYaw(bot.yaw, aimYaw, 4.2 * dt);
      bot.pitch = 0;

      // Slight read penalty if target is sprinting fast
      const speedFactor = bestTarget.sprinting ? 0.72 : 1.0;
      ai.readProgress += (dt / diff.readTimeSec) * speedFactor;

      if (ai.readProgress >= 1.0) {
        ai.readProgress = 0;
        const makeMistake = Math.random() < diff.mistakeChance;
        const submitted = makeMistake ? flipOneDigit(bestTarget.code) : bestTarget.code;
        helpers.submitCode(room, bot.id, submitted, now);
      }

      // Strafe subtly while reading so bots look alive
      const strafeYaw = aimYaw + Math.PI / 2;
      moveX = Math.sin(strafeYaw) * 0.35;
      moveZ = Math.cos(strafeYaw) * 0.35;

      // Occasional tactical utility on normal/hard
      if (diff.utilityChance > 0 && now - ai.lastUtilityAt > 7500 && Math.random() < diff.utilityChance * dt) {
        if (bot.utility === 'visor' && now >= bot.visorUntil) {
          ai.lastUtilityAt = now;
          helpers.useUtility(room, bot.id, now);
        } else if (bot.flashCount > 0 && bestDist < 12 && bestDist > 4) {
          ai.lastUtilityAt = now;
          helpers.throwGrenade(room, bot.id, 'flash', now);
        } else if (bot.smokeCount > 0 && now < bot.exposedUntil) {
          ai.lastUtilityAt = now;
          helpers.throwGrenade(room, bot.id, 'smoke', now);
        }
      }
    } else {
      ai.targetId = null;
      ai.readProgress = Math.max(0, ai.readProgress - dt * 0.5);

      // Navigate toward zone or waypoint
      if (navX === null && waypoints.length > 0) {
        const wp = waypoints[ai.wpIdx % waypoints.length];
        const distWp = Math.hypot(wp.x - bot.x, wp.z - bot.z);
        if (distWp < 2.2 || now >= ai.repathAt) {
          ai.wpIdx = Math.floor(Math.random() * waypoints.length);
          ai.repathAt = now + 3500 + Math.random() * 2500;
        }
        const curWp = waypoints[ai.wpIdx % waypoints.length];
        navX = curWp.x;
        navZ = curWp.z;
      }

      if (navX !== null) {
        const toNavYaw = Math.atan2(navX - bot.x, navZ - bot.z);
        bot.yaw = steerYaw(bot.yaw, toNavYaw, 3.2 * dt);
        bot.pitch = 0;
        moveX = Math.sin(toNavYaw) * diff.speedMult;
        moveZ = Math.cos(toNavYaw) * diff.speedMult;
      }
    }

    // Apply movement via shared engine helper
    bot.crouch = wantCrouch;
    bot.sprinting = wantSprint && bot.stamina > 12;
    bot.input = {
      moveX,
      moveZ,
      yaw: bot.yaw,
      pitch: bot.pitch,
      sprint: bot.sprinting,
      crouch: bot.crouch,
      jump: false,
      zooming: false,
    };
  }
}

module.exports = {
  DIFF_PARAMS,
  MAX_READ_DIST,
  COS_BOT_FOV,
  FOREHEAD_DOT_MIN,
  createBotProfiles,
  canBotReadTarget,
  tickBots,
};
