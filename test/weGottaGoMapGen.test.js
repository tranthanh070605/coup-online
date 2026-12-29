'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { getMap, circleIntersectsBox, findNavPath } = require('../game/weGottaGo/maps');

const THEMES = ['mansion', 'crypt', 'poothulu'];

function boxOverlaps(a, b) {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

test('mapGen: 3 themes x 40 seeds satisfy connectivity, invariants, clear spots, light cap, and nav paths', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'games', 'weGottaGoMapGen.js'), 'utf8');
  const sandbox = { self: {} };
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  assert.ok(sandbox.WGGMapGen && typeof sandbox.WGGMapGen.generateMap === 'function');

  for (const theme of THEMES) {
    for (let seed = 1; seed <= 40; seed += 1) {
      const m = getMap(theme, seed);
      const m2 = getMap(theme, seed);
      const mVm = sandbox.WGGMapGen.generateMap(theme, seed);

      // Determinism & Node/VM parity
      assert.equal(JSON.stringify(m), JSON.stringify(m2), `Non-deterministic ${theme}:${seed}`);
      assert.equal(JSON.stringify(m), JSON.stringify(mVm), `Node/VM mismatch ${theme}:${seed}`);

      // Basic counts
      assert.equal(m.half, 42);
      assert.ok(m.itemSpawns.length >= 40, `${theme}:${seed} itemSpawns=${m.itemSpawns.length}`);
      assert.ok(m.chandeliers.filter((c) => c.hasLight).length <= 6, `${theme}:${seed} too many lights`);
      assert.ok(m.toiletSpots.length >= 3, `${theme}:${seed} toiletSpots=${m.toiletSpots.length}`);
      assert.equal(m.spawnPoints.length, 8);
      assert.equal(m.exitToilets.length, 8);

      // Restroom is a leaf with exactly 1 link
      const restRoom = m.rooms[m.restroomCell.r * 4 + m.restroomCell.c];
      const restLinks = Object.values(restRoom.links).filter(Boolean).length;
      assert.equal(restLinks, 1, `${theme}:${seed} restroom links=${restLinks}`);

      // BFS reachability from spawn to all 16 rooms including restroom
      const seen = new Set([m.spawnCell.r * 4 + m.spawnCell.c]);
      const q = [{ ...m.spawnCell }];
      while (q.length > 0) {
        const cur = q.shift();
        const rm = m.rooms[cur.r * 4 + cur.c];
        for (const [dir, dc, dr] of [['n', 0, -1], ['s', 0, 1], ['e', 1, 0], ['w', -1, 0]]) {
          if (!rm.links[dir]) continue;
          const nc = cur.c + dc;
          const nr = cur.r + dr;
          const nk = nr * 4 + nc;
          if (!seen.has(nk)) {
            seen.add(nk);
            q.push({ c: nc, r: nr });
          }
        }
      }
      assert.equal(seen.size, 16, `${theme}:${seed} unreachable rooms`);

      // Key points clear of walls & pits (r = 0.48)
      const allWalls = m.walls.concat([m.exitDoor.blocker]);
      const pts = [
        ...m.spawnPoints,
        ...m.itemSpawns,
        ...m.toiletSpots,
        ...m.trapSpots,
        ...m.exitToilets,
        m.starterFlashlightPos,
      ];
      for (const pt of pts) {
        for (const w of allWalls) {
          assert.ok(!circleIntersectsBox(pt.x, pt.z, 0.48, w), `${theme}:${seed} wall overlap at ${pt.x},${pt.z}`);
        }
        for (const pit of m.pits) {
          assert.ok(!circleIntersectsBox(pt.x, pt.z, 0.48, pit), `${theme}:${seed} pit overlap at ${pt.x},${pt.z}`);
        }
      }

      // Cross-corridor invariant: |lx| <= 2.75 or |lz| <= 2.75 has NO interior furniture or pit
      for (const rm of m.rooms) {
        if (rm.type === 'restroom') continue;
        const stripV = { minX: rm.cx - 2.75, maxX: rm.cx + 2.75, minZ: rm.cz - 9.4, maxZ: rm.cz + 9.4 };
        const stripH = { minX: rm.cx - 9.4, maxX: rm.cx + 9.4, minZ: rm.cz - 2.75, maxZ: rm.cz + 2.75 };
        for (const pit of m.pits) {
          assert.ok(!boxOverlaps(pit, stripV) && !boxOverlaps(pit, stripH), `${theme}:${seed} pit intrudes cross-corridor`);
        }
        for (const w of m.walls) {
          // Only interior furniture (center strictly inside cell interior)
          if (Math.abs(w.x - rm.cx) < 9.5 && Math.abs(w.z - rm.cz) < 9.5) {
            assert.ok(!boxOverlaps(w, stripV) && !boxOverlaps(w, stripH), `${theme}:${seed} furniture intrudes cross-corridor`);
          }
        }
      }

      // Monster nav path from every monsterSpawnNode to spawn cell exists & never enters restroom
      const spId = `c_${m.spawnCell.c}_${m.spawnCell.r}`;
      const restId = `c_${m.restroomCell.c}_${m.restroomCell.r}`;
      assert.ok(m.monsterSpawnNodes.length > 0, `${theme}:${seed} missing monsterSpawnNodes`);
      for (const mn of m.monsterSpawnNodes) {
        const pathNodes = findNavPath(m, mn, spId, false);
        assert.ok(pathNodes.length > 0, `${theme}:${seed} no nav path from ${mn}`);
        assert.ok(!pathNodes.some((n) => n.id === restId), `${theme}:${seed} nav path entered restroom`);
      }
    }
  }
});
