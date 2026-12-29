(() => {
  'use strict';

  const MAX_CACHE = 8;
  const cache = new Map();

  function normalizeTheme(themeId) {
    if (themeId === 'mall') return 'crypt';
    if (themeId === 'school') return 'poothulu';
    if (themeId === 'mansion' || themeId === 'crypt' || themeId === 'poothulu') return themeId;
    return 'mansion';
  }

  function getMap(themeId, seed = 1) {
    const normTheme = normalizeTheme(themeId);
    const normSeed = (seed === undefined || seed === null ? 1 : Number(seed)) >>> 0;
    const key = `${normTheme}:${normSeed}`;
    if (cache.has(key)) {
      const val = cache.get(key);
      cache.delete(key);
      cache.set(key, val);
      return val;
    }
    if (!window.WGGMapGen || typeof window.WGGMapGen.generateMap !== 'function') {
      return null;
    }
    const map = window.WGGMapGen.generateMap(normTheme, normSeed);
    cache.set(key, map);
    if (cache.size > MAX_CACHE) {
      const oldest = cache.keys().next().value;
      cache.delete(oldest);
    }
    return map;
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

  function resolveMovementClient(mapOrId, x, z, radius, dx, dz, doorOpen = false, opts = {}) {
    const map = typeof mapOrId === 'string' ? getMap(mapOrId, opts && opts.seed ? opts.seed : 1) : mapOrId;
    if (!map) return { x: x + dx, z: z + dz };
    const limit = map.half - radius - 0.75;
    let walls = doorOpen ? map.walls : map.walls.concat([map.exitDoor.blocker]);
    if (opts && opts.solidPits && Array.isArray(map.pits) && map.pits.length > 0) {
      walls = walls.concat(map.pits);
    }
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

  window.WeGottaGoMaps = {
    getMap,
    resolveMovementClient,
    isInPit,
  };
})();
