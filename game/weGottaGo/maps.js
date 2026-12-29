'use strict';

const { generateMap } = require('../../public/games/weGottaGoMapGen.js');
const { normalizeThemeId } = require('./rules');

const MAX_CACHE_ENTRIES = 16;
const mapCache = new Map();

function getMap(themeId, seed = 1) {
  const normTheme = normalizeThemeId(themeId);
  const normSeed = (seed === undefined || seed === null ? 1 : Number(seed)) >>> 0;
  const key = `${normTheme}:${normSeed}`;
  if (mapCache.has(key)) {
    const val = mapCache.get(key);
    // refresh LRU order
    mapCache.delete(key);
    mapCache.set(key, val);
    return val;
  }
  const map = generateMap(normTheme, normSeed);
  mapCache.set(key, map);
  if (mapCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = mapCache.keys().next().value;
    mapCache.delete(oldestKey);
  }
  return map;
}

function getStarterFlashlightPos(map) {
  if (map && map.starterFlashlightPos) return map.starterFlashlightPos;
  return { x: 0, z: 29.5 };
}

function getActiveWalls(map, doorOpen = false, opts = {}) {
  let list = doorOpen ? map.walls : map.walls.concat([map.exitDoor.blocker]);
  if (opts && opts.solidPits && Array.isArray(map.pits) && map.pits.length > 0) {
    list = list.concat(map.pits);
  }
  return list;
}

function circleIntersectsBox(cx, cz, r, box) {
  const closestX = Math.max(box.minX, Math.min(cx, box.maxX));
  const closestZ = Math.max(box.minZ, Math.min(cz, box.maxZ));
  const dx = cx - closestX;
  const dz = cz - closestZ;
  return dx * dx + dz * dz < r * r;
}

function pushOutOfBox(cx, cz, r, box) {
  const closestX = Math.max(box.minX, Math.min(cx, box.maxX));
  const closestZ = Math.max(box.minZ, Math.min(cz, box.maxZ));
  const dx = cx - closestX;
  const dz = cz - closestZ;
  const distSq = dx * dx + dz * dz;
  if (distSq >= r * r) return { x: cx, z: cz };

  if (distSq > 0.00001) {
    const dist = Math.sqrt(distSq);
    const push = r - dist;
    return { x: cx + (dx / dist) * push, z: cz + (dz / dist) * push };
  }

  // Center is inside box -> push to nearest edge
  const left = cx - box.minX;
  const right = box.maxX - cx;
  const top = cz - box.minZ;
  const bottom = box.maxZ - cz;
  const minPen = Math.min(left, right, top, bottom);
  if (minPen === left) return { x: box.minX - r, z: cz };
  if (minPen === right) return { x: box.maxX + r, z: cz };
  if (minPen === top) return { x: cx, z: box.minZ - r };
  return { x: cx, z: box.maxZ + r };
}

function resolveMovement(map, x, z, radius, dx, dz, doorOpen = false, opts = {}) {
  const limit = map.half - radius - 0.75;
  const walls = getActiveWalls(map, doorOpen, opts);
  let nx = Math.max(-limit, Math.min(limit, x + dx));
  let nz = Math.max(-limit, Math.min(limit, z + dz));

  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < walls.length; i += 1) {
      const box = walls[i];
      if (circleIntersectsBox(nx, nz, radius, box)) {
        const res = pushOutOfBox(nx, nz, radius, box);
        nx = res.x;
        nz = res.z;
      }
    }
    nx = Math.max(-limit, Math.min(limit, nx));
    nz = Math.max(-limit, Math.min(limit, nz));
  }
  return { x: nx, z: nz };
}

function clampToWalkable(map, x, z, radius = 0.35, doorOpen = false) {
  return resolveMovement(map, x, z, radius, 0, 0, doorOpen, { solidPits: true });
}

function isInPit(map, x, z, shrink = 0.2) {
  const pits = map && map.pits;
  if (!Array.isArray(pits) || pits.length === 0) return false;
  for (let i = 0; i < pits.length; i += 1) {
    const p = pits[i];
    if (
      x > p.minX + shrink &&
      x < p.maxX - shrink &&
      z > p.minZ + shrink &&
      z < p.maxZ - shrink
    ) {
      return true;
    }
  }
  return false;
}

function segmentIntersectsBox(x1, z1, x2, z2, box) {
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dz = z2 - z1;

  const checks = [
    [-dx, x1 - box.minX],
    [dx, box.maxX - x1],
    [-dz, z1 - box.minZ],
    [dz, box.maxZ - z1],
  ];
  for (let i = 0; i < 4; i += 1) {
    const p = checks[i][0];
    const q = checks[i][1];
    if (Math.abs(p) < 1e-8) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

function hasLineOfSight(map, x1, z1, x2, z2, doorOpen = false) {
  const walls = getActiveWalls(map, doorOpen);
  for (let i = 0; i < walls.length; i += 1) {
    const w = walls[i];
    if (w.h < 2.2) continue;
    if (segmentIntersectsBox(x1, z1, x2, z2, w)) return false;
  }
  return true;
}

function isSegmentBlockedByPits(map, x1, z1, x2, z2) {
  const pits = map && map.pits;
  if (!Array.isArray(pits) || pits.length === 0) return false;
  for (let i = 0; i < pits.length; i += 1) {
    if (segmentIntersectsBox(x1, z1, x2, z2, pits[i])) return true;
  }
  return false;
}

function getNavGraph(map) {
  if (map._navAdj) return map._navAdj;
  const nodeById = {};
  const adj = {};
  const nodes = map.navNodes || [];
  for (let i = 0; i < nodes.length; i += 1) {
    nodeById[nodes[i].id] = nodes[i];
    adj[nodes[i].id] = [];
  }
  const edges = map.navEdges || [];
  for (let i = 0; i < edges.length; i += 1) {
    const a = edges[i][0];
    const b = edges[i][1];
    if (adj[a] && adj[b]) {
      adj[a].push(b);
      adj[b].push(a);
    }
  }
  const built = { nodeById, adj };
  Object.defineProperty(map, '_navAdj', { value: built, enumerable: false, configurable: true });
  return built;
}

function nearestNavNode(map, x, z) {
  const nodes = map.navNodes || [];
  let best = null;
  let bestDistSq = Infinity;
  for (let i = 0; i < nodes.length; i += 1) {
    const n = nodes[i];
    const dx = n.x - x;
    const dz = n.z - z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = n;
    }
  }
  return best;
}

function findNavPath(map, fromNodeOrId, toNodeOrId, doorOpen = false) {
  if (!fromNodeOrId || !toNodeOrId) return [];
  const fromId = typeof fromNodeOrId === 'string' ? fromNodeOrId : fromNodeOrId.id;
  const toId = typeof toNodeOrId === 'string' ? toNodeOrId : toNodeOrId.id;
  const { nodeById, adj } = getNavGraph(map);
  if (!nodeById[fromId] || !nodeById[toId]) return [];
  if (fromId === toId) {
    const n = nodeById[toId];
    return [{ id: n.id, x: n.x, z: n.z }];
  }

  const visited = new Set([fromId]);
  const parent = {};
  const queue = [fromId];
  let found = false;

  while (queue.length > 0) {
    const curr = queue.shift();
    if (curr === toId) {
      found = true;
      break;
    }
    const neighbors = adj[curr] || [];
    for (let i = 0; i < neighbors.length; i += 1) {
      const nb = neighbors[i];
      if (visited.has(nb)) continue;
      const node = nodeById[nb];
      if (node && node.locked && !doorOpen) continue;
      visited.add(nb);
      parent[nb] = curr;
      queue.push(nb);
    }
  }

  if (!found) return [];
  const path = [];
  let cur = toId;
  while (cur) {
    const n = nodeById[cur];
    path.push({ id: n.id, x: n.x, z: n.z });
    if (cur === fromId) break;
    cur = parent[cur];
  }
  path.reverse();
  return path;
}

module.exports = {
  getMap,
  getStarterFlashlightPos,
  resolveMovement,
  clampToWalkable,
  circleIntersectsBox,
  isInPit,
  hasLineOfSight,
  isSegmentBlockedByPits,
  nearestNavNode,
  findNavPath,
  generateMap,
};
