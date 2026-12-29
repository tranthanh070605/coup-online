'use strict';

const { WGG_MONSTER_TYPES } = require('./rules');
const {
  resolveMovement,
  clampToWalkable,
  hasLineOfSight,
  isSegmentBlockedByPits,
  nearestNavNode,
  findNavPath,
} = require('./maps');

let nextMonsterUid = 1;

function getNodeById(map, id) {
  const nodes = map.navNodes || [];
  for (let i = 0; i < nodes.length; i += 1) {
    if (nodes[i].id === id) return nodes[i];
  }
  return null;
}

function getCenterNodes(map) {
  return (map.navNodes || []).filter((n) => n.kind === 'center');
}

function isInRestroomCell(map, x, z) {
  if (!map || !map.restroomCell || !Array.isArray(map.rooms)) return false;
  const rc = map.restroomCell;
  const rm = map.rooms[rc.r * 4 + rc.c];
  if (!rm) return false;
  return Math.abs(x - rm.cx) <= 10.5 && Math.abs(z - rm.cz) <= 10.5;
}

function makeMonsterInstance(type, x, z, idOverride) {
  const cfg = WGG_MONSTER_TYPES[type] || WGG_MONSTER_TYPES.tp_mummy;
  const id = idOverride || `m_${nextMonsterUid++}`;
  return {
    id,
    type: cfg.id,
    hp: cfg.hp,
    maxHp: cfg.hp,
    radius: cfg.radius,
    x,
    z,
    yaw: 0,
    state: cfg.id === 'tapeworm' ? 'BURROWED' : 'PATROL',
    path: [],
    pathAt: 0,
    targetX: x,
    targetZ: z,
    targetPlayerId: null,
    investigateUntil: 0,
    stunnedUntil: 0,
    windupEndsAt: 0,
    retreatEndsAt: 0,
    respawnAt: 0,
    victimCooldowns: {},
    _remove: false,
  };
}

function createMonsters(map, roster = {}, randomFn = Math.random) {
  const spawnIds = Array.isArray(map.monsterSpawnNodes) && map.monsterSpawnNodes.length > 0
    ? map.monsterSpawnNodes.slice()
    : getCenterNodes(map).map((n) => n.id);

  // Shuffle spawnIds deterministically
  for (let i = spawnIds.length - 1; i > 0; i -= 1) {
    const j = Math.floor(randomFn() * (i + 1));
    const tmp = spawnIds[i];
    spawnIds[i] = spawnIds[j];
    spawnIds[j] = tmp;
  }

  const monsters = [];
  let idx = 0;
  const addType = (type, count) => {
    for (let i = 0; i < count; i += 1) {
      const nodeId = spawnIds.length > 0 ? spawnIds[idx % spawnIds.length] : null;
      const node = nodeId ? getNodeById(map, nodeId) : null;
      const x = node ? node.x : 0;
      const z = node ? node.z : 0;
      monsters.push(makeMonsterInstance(type, x, z, `m_${idx + 1}_${type}`));
      idx += 1;
    }
  };

  addType('tp_mummy', Number(roster.tp_mummy) || 0);
  addType('tapeworm', Number(roster.tapeworm) || 0);
  return monsters;
}

function damageMonster(wgg, map, m, dmg, stunMs, now, attackerId, fxOut) {
  if (!m || m.state === 'DEAD' || m.state === 'BURROWED') return false;
  const cfg = WGG_MONSTER_TYPES[m.type] || WGG_MONSTER_TYPES.tp_mummy;
  m.hp = Math.max(0, m.hp - Math.max(0, Number(dmg) || 0));
  if (stunMs > 0) {
    m.stunnedUntil = Math.max(m.stunnedUntil || 0, now + stunMs);
  }
  if (Array.isArray(fxOut)) {
    fxOut.push({
      type: 'hit_monster',
      monsterId: m.id,
      monsterType: m.type,
      dmg,
      hp: m.hp,
      maxHp: m.maxHp,
      x: m.x,
      z: m.z,
      playerId: attackerId || null,
      ts: now,
    });
  }
  if (m.hp <= 0) {
    m.state = 'DEAD';
    m.path = [];
    m.targetPlayerId = null;
    const dropPos = clampToWalkable(map, m.x, m.z, 0.35, wgg.locksRemaining <= 0);
    if (cfg.coins > 0) {
      wgg.nextItemUid = (wgg.nextItemUid || 0) + 1;
      wgg.worldItems.push({
        uid: `it_${wgg.nextItemUid}`,
        itemId: 'coin',
        value: cfg.coins,
        x: dropPos.x,
        z: dropPos.z,
        droppedAt: now,
      });
    }
    const attacker = attackerId && wgg.players ? wgg.players[attackerId] : null;
    if (attacker && attacker.stats) {
      attacker.stats.kills += 1;
    }
    if (Array.isArray(fxOut)) {
      fxOut.push({
        type: 'monster_die',
        monsterId: m.id,
        monsterType: m.type,
        x: m.x,
        z: m.z,
        playerId: attackerId || null,
        ts: now,
      });
    }
    if (m.type === 'turd_mob') {
      m._remove = true;
    } else {
      m.respawnAt = now + (cfg.respawnMs || 45000);
    }
    return true;
  }
  return false;
}

function alertMonstersToNoise(wgg, x, z, radius, now) {
  const rSq = radius * radius;
  for (const m of wgg.monsters) {
    if (m.state === 'DEAD' || m.state === 'BURROWED' || m.state === 'CHASE' || m.state === 'WINDUP' || m.state === 'RETREAT') {
      continue;
    }
    const dx = x - m.x;
    const dz = z - m.z;
    if (dx * dx + dz * dz <= rSq) {
      m.state = 'INVESTIGATE';
      m.targetX = x;
      m.targetZ = z;
      m.investigateUntil = now + 7000;
      m.path = [];
    }
  }
}

function moveMonsterToward(map, m, tx, tz, speed, dt, now, allowDirectLOS = true) {
  let goalX = tx;
  let goalZ = tz;

  const canDirect =
    allowDirectLOS &&
    hasLineOfSight(map, m.x, m.z, tx, tz, false) &&
    !isSegmentBlockedByPits(map, m.x, m.z, tx, tz);

  if (!canDirect) {
    if (!Array.isArray(m.path) || m.path.length === 0 || now - (m.pathAt || 0) >= 500) {
      const fromNode = nearestNavNode(map, m.x, m.z);
      const toNode = nearestNavNode(map, tx, tz);
      m.path = findNavPath(map, fromNode, toNode, false);
      m.pathAt = now;
    }
    while (m.path.length > 0 && Math.hypot(m.path[0].x - m.x, m.path[0].z - m.z) < 1.1) {
      m.path.shift();
    }
    if (m.path.length > 0) {
      goalX = m.path[0].x;
      goalZ = m.path[0].z;
    }
  } else {
    m.path = [];
  }

  const dx = goalX - m.x;
  const dz = goalZ - m.z;
  const dist = Math.hypot(dx, dz);
  if (dist > 0.05) {
    const vx = (dx / dist) * speed * dt;
    const vz = (dz / dist) * speed * dt;
    // doorOpen = false guarantees monsters never enter the restroom safe zone
    const next = resolveMovement(map, m.x, m.z, m.radius, vx, vz, false, { solidPits: true });
    const moved = Math.hypot(next.x - m.x, next.z - m.z);
    m.x = next.x;
    m.z = next.z;
    m.yaw = Math.atan2(dx, dz);
    return moved;
  }
  return 0;
}

function pickRandomPatrolTarget(map, randomFn) {
  const centers = getCenterNodes(map);
  if (centers.length === 0) return { x: 0, z: 0 };
  const n = centers[Math.floor(randomFn() * centers.length)];
  return { x: n.x, z: n.z };
}

function pickRespawnNode(map, livingPlayers, minDist = 12) {
  const spawnIds = Array.isArray(map.monsterSpawnNodes) && map.monsterSpawnNodes.length > 0
    ? map.monsterSpawnNodes
    : getCenterNodes(map).map((n) => n.id);
  let bestNode = null;
  let bestMinDist = -1;

  for (const id of spawnIds) {
    const node = getNodeById(map, id);
    if (!node) continue;
    let dMin = Infinity;
    for (const p of livingPlayers) {
      const d = Math.hypot(p.x - node.x, p.z - node.z);
      if (d < dMin) dMin = d;
    }
    if (dMin >= minDist) return node;
    if (dMin > bestMinDist) {
      bestMinDist = dMin;
      bestNode = node;
    }
  }
  return bestNode || getCenterNodes(map)[0] || { x: 0, z: 0 };
}

function stepMonsters(wgg, map, dt, now, diff, callbacks = {}, fxOut = [], randomFn = Math.random) {
  const applyPressureFn = typeof callbacks === 'function' ? callbacks : callbacks.applyPressure;
  const cancelClenchFn = callbacks.cancelClench;
  const cancelFartFn = callbacks.cancelFart;
  const dropCarriedFn = callbacks.dropCarried;

  const livingPlayers = Object.values(wgg.players).filter(
    (p) => p.alive && !p.ghost && p.seatedExitIdx === null && !isInRestroomCell(map, p.x, p.z),
  );

  // 1. Turd Mob Spawner
  if (wgg.turdSpawner && now >= wgg.turdSpawner.nextSpawnAt) {
    wgg.turdSpawner.nextSpawnAt = now + (diff.turdSpawnEveryMs || 40000);
    const livingTurds = wgg.monsters.filter((m) => m.type === 'turd_mob' && m.state !== 'DEAD').length;
    const cap = diff.turdCap || 6;
    if (livingTurds < cap) {
      const spawners = (map.mobSpawners && map.mobSpawners.length > 0)
        ? map.mobSpawners
        : map.toiletSpots || [];
      if (spawners.length > 0) {
        let chosen = null;
        let bestDist = Infinity;
        for (const sp of spawners) {
          let minP = Infinity;
          for (const p of livingPlayers) {
            const d = Math.hypot(p.x - sp.x, p.z - sp.z);
            if (d < minP) minP = d;
          }
          if (minP >= 8 && minP < bestDist) {
            bestDist = minP;
            chosen = sp;
          }
        }
        if (!chosen) chosen = spawners[Math.floor(randomFn() * spawners.length)];
        const countToSpawn = Math.min(3, cap - livingTurds);
        for (let i = 0; i < countToSpawn; i += 1) {
          const angle = (i / Math.max(1, countToSpawn)) * Math.PI * 2;
          const pos = clampToWalkable(map, chosen.x + Math.cos(angle) * 0.9, chosen.z + Math.sin(angle) * 0.9, 0.35, false);
          wgg.monsters.push(makeMonsterInstance('turd_mob', pos.x, pos.z));
        }
      }
    }
  }

  const speedMult = diff.monsterSpeedMult || 1.0;

  // 2. Step each monster
  for (const m of wgg.monsters) {
    if (m._remove) continue;
    const cfg = WGG_MONSTER_TYPES[m.type] || WGG_MONSTER_TYPES.tp_mummy;

    // Dead elite respawn check
    if (m.state === 'DEAD') {
      if (m.respawnAt > 0 && now >= m.respawnAt) {
        const node = pickRespawnNode(map, livingPlayers, 12);
        m.x = node.x;
        m.z = node.z;
        m.hp = m.maxHp;
        m.state = m.type === 'tapeworm' ? 'BURROWED' : 'PATROL';
        m.path = [];
        m.respawnAt = 0;
        m.stunnedUntil = 0;
        m.targetPlayerId = null;
      }
      continue;
    }

    if (m.stunnedUntil > now) {
      continue;
    }

    // ---- TAPEWORM AI ----
    if (m.type === 'tapeworm') {
      if (m.state === 'BURROWED') {
        let nearest = null;
        let nearestDist = cfg.sightRange;
        for (const p of livingPlayers) {
          const d = Math.hypot(p.x - m.x, p.z - m.z);
          if (d <= nearestDist) {
            nearestDist = d;
            nearest = p;
          }
        }
        if (nearest) {
          m.targetPlayerId = nearest.id;
          moveMonsterToward(map, m, nearest.x, nearest.z, cfg.chaseSpeed * speedMult, dt, now, false);
          const distNow = Math.hypot(nearest.x - m.x, nearest.z - m.z);
          if (distNow <= cfg.emergeRange) {
            m.state = 'WINDUP';
            m.windupEndsAt = now + cfg.windupMs;
            m.yaw = Math.atan2(nearest.x - m.x, nearest.z - m.z);
            fxOut.push({
              type: 'tapeworm_emerge',
              monsterId: m.id,
              x: m.x,
              z: m.z,
              targetId: nearest.id,
              ts: now,
            });
          }
        } else {
          if (Math.hypot(m.targetX - m.x, m.targetZ - m.z) < 1.3) {
            const pt = pickRandomPatrolTarget(map, randomFn);
            m.targetX = pt.x;
            m.targetZ = pt.z;
            m.path = [];
          }
          moveMonsterToward(map, m, m.targetX, m.targetZ, cfg.patrolSpeed * 0.7 * speedMult, dt, now, false);
        }
      } else if (m.state === 'WINDUP') {
        const tgt = m.targetPlayerId ? wgg.players[m.targetPlayerId] : null;
        if (tgt && tgt.alive && !tgt.ghost) {
          m.yaw = Math.atan2(tgt.x - m.x, tgt.z - m.z);
        }
        if (now >= m.windupEndsAt) {
          for (const p of livingPlayers) {
            const lastHit = m.victimCooldowns[p.id] || 0;
            if (now - lastHit < cfg.victimCdMs) continue;
            if (Math.hypot(p.x - m.x, p.z - m.z) <= cfg.atkRange) {
              m.victimCooldowns[p.id] = now;
              p.jumpscareUntil = now + 700;
              p.seatedSingleToiletIdx = null;
              p.sitEndsAt = 0;
              if (cancelClenchFn) cancelClenchFn(p);
              if (cancelFartFn) cancelFartFn(p);
              if (dropCarriedFn) dropCarriedFn(wgg, p, map);
              if (applyPressureFn) {
                applyPressureFn(wgg, map, p, cfg.hitMass, cfg.hitGas, now, 'tapeworm', fxOut);
              }
              fxOut.push({
                type: 'jumpscare',
                monsterId: m.id,
                monsterType: m.type,
                targetId: p.id,
                x: p.x,
                z: p.z,
                ts: now,
              });
            }
          }
          m.state = 'RETREAT';
          m.retreatEndsAt = now + cfg.retreatMs;
        }
      } else if (m.state === 'RETREAT') {
        // Exposed & vulnerable during retreat
        let nearest = null;
        let dMin = Infinity;
        for (const p of livingPlayers) {
          const d = Math.hypot(p.x - m.x, p.z - m.z);
          if (d < dMin) {
            dMin = d;
            nearest = p;
          }
        }
        if (nearest && dMin > 0.05) {
          const ax = m.x + ((m.x - nearest.x) / dMin) * 4;
          const az = m.z + ((m.z - nearest.z) / dMin) * 4;
          moveMonsterToward(map, m, ax, az, cfg.patrolSpeed * 0.45, dt, now, true);
        }
        if (now >= m.retreatEndsAt) {
          m.state = 'BURROWED';
          m.path = [];
        }
      }
      continue;
    }

    // ---- TP MUMMY & TURD MOB AI ----
    let seenPlayer = null;
    let seenDistSq = cfg.sightRange * cfg.sightRange;
    for (const p of livingPlayers) {
      const dx = p.x - m.x;
      const dz = p.z - m.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < seenDistSq && hasLineOfSight(map, m.x, m.z, p.x, p.z, false)) {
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
      if (Math.hypot(m.targetX - m.x, m.targetZ - m.z) < 1.3) {
        m.state = 'PATROL';
        m.targetPlayerId = null;
        m.path = [];
      }
    } else if (m.state === 'INVESTIGATE') {
      if (now >= m.investigateUntil || Math.hypot(m.targetX - m.x, m.targetZ - m.z) < 1.3) {
        m.state = 'PATROL';
        m.path = [];
      }
    }

    if (m.state === 'PATROL') {
      if (Math.hypot(m.targetX - m.x, m.targetZ - m.z) < 1.4) {
        const pt = pickRandomPatrolTarget(map, randomFn);
        m.targetX = pt.x;
        m.targetZ = pt.z;
        m.path = [];
      }
    }

    const speed = (m.state === 'CHASE' ? cfg.chaseSpeed : cfg.patrolSpeed) * speedMult;
    const moved = moveMonsterToward(map, m, m.targetX, m.targetZ, speed, dt, now, true);
    if (m.state === 'PATROL' && moved < speed * dt * 0.12) {
      const pt = pickRandomPatrolTarget(map, randomFn);
      m.targetX = pt.x;
      m.targetZ = pt.z;
      m.path = [];
    }

    // Attack living players in range
    for (const p of livingPlayers) {
      const lastHit = m.victimCooldowns[p.id] || 0;
      if (now - lastHit < cfg.victimCdMs) continue;
      const pdx = p.x - m.x;
      const pdz = p.z - m.z;
      const pDist = Math.hypot(pdx, pdz);
      if (pDist <= cfg.atkRange) {
        m.victimCooldowns[p.id] = now;
        p.jumpscareUntil = now + (m.type === 'tp_mummy' ? 900 : 450);
        p.seatedSingleToiletIdx = null;
        p.sitEndsAt = 0;
        if (cancelClenchFn) cancelClenchFn(p);
        if (cancelFartFn) cancelFartFn(p);
        if (dropCarriedFn) dropCarriedFn(wgg, p, map);

        if (m.type === 'tp_mummy') {
          p.grabbedUntil = now + cfg.grabMs;
          if (applyPressureFn) {
            applyPressureFn(wgg, map, p, cfg.hitMass, cfg.hitGas, now, 'mummy_grab', fxOut);
          }
          fxOut.push({
            type: 'mummy_grab',
            monsterId: m.id,
            targetId: p.id,
            x: p.x,
            z: p.z,
            ts: now,
          });
        } else {
          // turd_mob
          const len = Math.max(0.01, pDist);
          const pushed = resolveMovement(map, p.x, p.z, 0.48, (pdx / len) * 1.4, (pdz / len) * 1.4, wgg.locksRemaining <= 0, { solidPits: true });
          p.x = pushed.x;
          p.z = pushed.z;
          if (applyPressureFn) {
            applyPressureFn(wgg, map, p, cfg.hitMass, cfg.hitGas, now, 'turd_hit', fxOut);
          }
          fxOut.push({
            type: 'turd_hit',
            monsterId: m.id,
            targetId: p.id,
            x: p.x,
            z: p.z,
            ts: now,
          });
        }
      }
    }
  }

  // Cleanup permanently removed turd mobs
  wgg.monsters = wgg.monsters.filter((m) => !m._remove);
}

module.exports = {
  createMonsters,
  damageMonster,
  alertMonstersToNoise,
  stepMonsters,
  isInRestroomCell,
};
