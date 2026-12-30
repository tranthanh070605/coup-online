'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const Shared = require('../public/games/scribbleWolfShared.js');
const DrawPad = require('../public/games/scribbleWolfDrawPad.js');

function makeImageData(w, h) {
  return {
    width: w,
    height: h,
    data: new Uint8ClampedArray(w * h * 4),
  };
}

function setPx(img, x, y, r, g, b, a) {
  const i = (y * img.width + x) * 4;
  img.data[i] = r;
  img.data[i + 1] = g;
  img.data[i + 2] = b;
  img.data[i + 3] = a;
}

function getPx(img, x, y) {
  const i = (y * img.width + x) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
}

function assertValidSvgXml(xml, label) {
  assert.ok(xml.includes('<svg') && xml.includes('</svg>'), `${label} missing <svg> root`);
  assert.ok(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(xml), `${label} missing xmlns`);
  assert.ok(/viewBox="0 0 256 256"/.test(xml), `${label} expected 256x256 viewBox`);
  // Check no unescaped '&' outside standard entities
  assert.equal(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(xml), false, `${label} has unescaped &`);
  // Tag balance check for simple SVG documents
  const stack = [];
  const tagRe = /<\/?([a-zA-Z][\w:-]*)(?:\s[^<>]*?)?(\/?)>/g;
  let m;
  while ((m = tagRe.exec(xml)) !== null) {
    const full = m[0];
    const name = m[1];
    const selfClose = m[2] === '/';
    if (full.startsWith('</')) {
      const top = stack.pop();
      assert.equal(top, name, `${label} mismatched closing tag </${name}> expected </${top}>`);
    } else if (!selfClose) {
      stack.push(name);
    }
  }
  assert.equal(stack.length, 0, `${label} unclosed tags: ${stack.join(',')}`);
}

test('wolfCountFor & resolveWolfCount follow player-count bounds', () => {
  assert.equal(Shared.wolfCountFor(4), 1);
  assert.equal(Shared.wolfCountFor(6), 1);
  assert.equal(Shared.wolfCountFor(7), 2);
  assert.equal(Shared.wolfCountFor(10), 2);
  assert.equal(Shared.resolveWolfCount(6, 3), 2); // capped so wolf < good
  assert.equal(Shared.resolveWolfCount(7, 3), 3);
  assert.equal(Shared.resolveWolfCount(4, 'auto'), 1);
});

test('floodFill fills 256x256 region in < 50ms and respects borders', () => {
  const img = makeImageData(256, 256);
  // Draw an enclosed black border rectangle from (50,50) to (120,120)
  for (let x = 50; x <= 120; x += 1) {
    setPx(img, x, 50, 0, 0, 0, 255);
    setPx(img, x, 120, 0, 0, 0, 255);
  }
  for (let y = 50; y <= 120; y += 1) {
    setPx(img, 50, y, 0, 0, 0, 255);
    setPx(img, 120, y, 0, 0, 0, 255);
  }

  const t0 = performance.now();
  const filledInside = DrawPad.floodFill(img, 80, 80, [255, 0, 0, 255], 32);
  const dtInside = performance.now() - t0;
  assert.equal(filledInside, 69 * 69);
  assert.ok(dtInside < 50, `Inside fill too slow: ${dtInside.toFixed(1)}ms`);
  assert.deepEqual(getPx(img, 80, 80), [255, 0, 0, 255]);
  assert.deepEqual(getPx(img, 10, 10), [0, 0, 0, 0], 'Fill must not leak across border');

  // Fill large outer area (nearly full 256x256)
  const imgBig = makeImageData(256, 256);
  const t1 = performance.now();
  const filledBig = DrawPad.floodFill(imgBig, 0, 0, [0, 128, 255, 255], 32);
  const dtBig = performance.now() - t1;
  assert.equal(filledBig, 256 * 256);
  assert.ok(dtBig < 50, `Full 256x256 fill too slow: ${dtBig.toFixed(1)}ms`);
});

test('all 8 avatar preset SVGs and 3 decal SVGs are valid XML', () => {
  const presetsDir = path.join(__dirname, '..', 'public', 'assets', 'scribble-wolf', 'presets');
  for (let i = 1; i <= 8; i += 1) {
    const file = path.join(presetsDir, `${i}.svg`);
    assert.ok(fs.existsSync(file), `Missing preset ${i}.svg`);
    assertValidSvgXml(fs.readFileSync(file, 'utf8'), `presets/${i}.svg`);
  }

  const decalsDir = path.join(__dirname, '..', 'public', 'assets', 'scribble-wolf', 'decals');
  for (let i = 1; i <= 3; i += 1) {
    const file = path.join(decalsDir, `${i}.svg`);
    assert.ok(fs.existsSync(file), `Missing decal ${i}.svg`);
    assertValidSvgXml(fs.readFileSync(file, 'utf8'), `decals/${i}.svg`);
  }
});

test('resolveMove prevents tunneling through blockers over 1000 random steps and clamps speed', () => {
  // Deterministic PRNG
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  let pos = { x: 0, y: 0, vy: 0, z: 0, face: 1, jumpCooldownUntil: 0 };
  for (let i = 0; i < 1000; i += 1) {
    const mx = (rand() - 0.5) * 4;
    const mz = (rand() - 0.5) * 4;
    const next = Shared.resolveMove(pos, { mx, mz, jump: false }, 0.066, Shared.SW_MAP_DESK, { now: i * 66 });
    const stepDist = Shared.dist2D(pos.x, pos.z, next.x, next.z);
    assert.ok(stepDist <= Shared.SW_LIMITS.PLAYER_SPEED * 0.066 + 0.05, `Step too fast: ${stepDist}`);
    assert.equal(
      Shared.isPointInsideAnyBlocker(next.x, next.z, Shared.SW_LIMITS.PLAYER_RADIUS - 0.02, Shared.SW_MAP_DESK),
      false,
      `Entered blocker at step ${i}: (${next.x}, ${next.z})`,
    );
    pos = next;
  }

  // Spoofed mx=99 must still clamp to PLAYER_SPEED
  const start = { x: 0, y: 0, vy: 0, z: 0, face: 1, jumpCooldownUntil: 0 };
  const clamped = Shared.resolveMove(start, { mx: 99, mz: 99 }, 0.1, Shared.SW_MAP_DESK, { now: 0 });
  assert.ok(Shared.dist2D(0, 0, clamped.x, clamped.z) <= Shared.SW_LIMITS.PLAYER_SPEED * 0.1 + 1e-4);
});

test('light jump clears low obstacles (h < 0.6), can stand on them & drop off, but cannot jump tall blockers', () => {
  const eraser = Shared.SW_MAP_DESK.blockers.find((b) => b.id === 'eraser');
  const comb = Shared.SW_MAP_DESK.blockers.find((b) => b.id === 'comb');
  assert.ok(eraser && comb);

  // Start just right of eraser and jump onto center
  let pos = { x: eraser.x + eraser.w * 0.5 + 0.6, y: 0, vy: 0, z: eraser.z, face: -1, jumpCooldownUntil: 0 };
  let landedOnTop = false;
  let now = 0;
  for (let i = 0; i < 20; i += 1) {
    now += 40;
    const mx = pos.x > eraser.x + 0.05 ? -1 : 0;
    pos = Shared.resolveMove(pos, { mx, mz: 0, jump: i === 0 }, 0.04, Shared.SW_MAP_DESK, { now });
    if (Math.abs(pos.y - eraser.h) < 0.01 && !pos.jumping) {
      landedOnTop = true;
    }
  }
  assert.equal(landedOnTop, true, `Player should land and stand on top of eraser (y=${pos.y}, x=${pos.x})`);
  assert.equal(pos.jumping, false, 'Standing still on eraser must not report jumping=true');

  // Walk off the eraser edge -> drops smoothly back down to tabletop y=0
  for (let i = 0; i < 25; i += 1) {
    now += 40;
    pos = Shared.resolveMove(pos, { mx: -1, mz: 0, jump: false }, 0.04, Shared.SW_MAP_DESK, { now });
  }
  assert.equal(pos.y, 0, 'Walking off low prop must drop player smoothly back to y=0');
  assert.equal(
    Shared.isPointInsideAnyBlocker(pos.x, pos.z, Shared.SW_LIMITS.PLAYER_RADIUS - 0.02, Shared.SW_MAP_DESK),
    false,
    'Landing must never leave player stuck inside a blocker',
  );

  // High comb blocker cannot be jumped onto or over
  let hp = { x: comb.x, y: 0, vy: 0, z: comb.z + comb.d * 0.5 + 0.6, face: 1, jumpCooldownUntil: 0 };
  for (let i = 0; i < 20; i += 1) {
    hp = Shared.resolveMove(hp, { mx: 0, mz: -1, jump: i === 0 }, 0.04, Shared.SW_MAP_DESK, { now: i * 40 });
  }
  assert.ok(hp.z >= comb.z + comb.d * 0.5 + Shared.SW_LIMITS.PLAYER_RADIUS - 0.02, 'Player must not jump over tall comb blocker');
});

test('hasLineOfSight respects tall blockers and ignores low obstacles', () => {
  const comb = Shared.SW_MAP_DESK.blockers.find((b) => b.id === 'comb');
  const eraser = Shared.SW_MAP_DESK.blockers.find((b) => b.id === 'eraser');
  const pencup = Shared.SW_MAP_DESK.blockers.find((b) => b.id === 'pencup');
  // Comb blocks LOS across it
  assert.equal(Shared.hasLineOfSight({ x: comb.x, z: comb.z + 3.0 }, { x: comb.x, z: comb.z - 2.5 }, Shared.SW_MAP_DESK), false);
  // Low eraser must NOT block LOS
  assert.equal(Shared.hasLineOfSight({ x: eraser.x + 2.5, z: eraser.z }, { x: eraser.x - 2.5, z: eraser.z }, Shared.SW_MAP_DESK), true);
  // Open path around plate center
  assert.equal(Shared.hasLineOfSight({ x: 0, z: 0 }, { x: 0, z: -4.0 }, Shared.SW_MAP_DESK), true);
  // Pen cup circle blocks LOS
  assert.equal(Shared.hasLineOfSight({ x: pencup.x, z: pencup.z + 4.0 }, { x: pencup.x, z: pencup.z - 3.2 }, Shared.SW_MAP_DESK), false);
});

test('Phase 5: desk map v2 BFS connectivity (0.5m grid), clear spawns/stations/items/lampSwitch & >= 8 hiding spots', () => {
  const map = Shared.SW_MAP_DESK;
  const r = Shared.SW_LIMITS.PLAYER_RADIUS;

  // All spawns, stations, itemSpots, lampSwitch, bombSites must be outside blockers
  for (const sp of Shared.getSpawnPositions(10, map)) {
    assert.equal(Shared.isPointInsideAnyBlocker(sp.x, sp.z, r, map), false, `Spawn inside blocker: ${sp.x},${sp.z}`);
  }
  for (const st of map.stations) {
    assert.equal(Shared.isPointInsideAnyBlocker(st.x, st.z, r, map), false, `Station ${st.id} inside blocker`);
  }
  for (const it of map.itemSpots) {
    assert.equal(Shared.isPointInsideAnyBlocker(it.x, it.z, r, map), false, `ItemSpot ${it.id} inside blocker`);
  }
  assert.equal(Shared.isPointInsideAnyBlocker(map.lampSwitch.x, map.lampSwitch.z, r, map), false, 'lampSwitch inside blocker');
  for (const bs of map.bombSites) {
    assert.equal(Shared.isPointInsideAnyBlocker(bs.x, bs.z, r, map), false, `BombSite ${bs.id} inside blocker`);
  }

  // BFS on 0.5m grid starting from center plate (0,0)
  const step = 0.5;
  const cols = Math.floor(map.width / step);
  const rows = Math.floor(map.depth / step);
  const toGrid = (x, z) => [
    Math.max(0, Math.min(cols - 1, Math.round((x + map.halfW) / step))),
    Math.max(0, Math.min(rows - 1, Math.round((z + map.halfD) / step))),
  ];
  const toWorld = (gx, gz) => [gx * step - map.halfW, gz * step - map.halfD];

  const visited = new Uint8Array(cols * rows);
  const [sx, sz] = toGrid(0, 0);
  const q = [[sx, sz]];
  visited[sz * cols + sx] = 1;
  while (q.length > 0) {
    const [cx, cz] = q.shift();
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [dx, dz] of dirs) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= cols || nz >= rows) continue;
      const idx = nz * cols + nx;
      if (visited[idx]) continue;
      const [wx, wz] = toWorld(nx, nz);
      if (Shared.isPointInsideAnyBlocker(wx, wz, r, map)) continue;
      visited[idx] = 1;
      q.push([nx, nz]);
    }
  }

  const isReachable = (pt) => {
    const [gx, gz] = toGrid(pt.x, pt.z);
    for (let ox = -1; ox <= 1; ox += 1) {
      for (let oz = -1; oz <= 1; oz += 1) {
        const nx = gx + ox;
        const nz = gz + oz;
        if (nx >= 0 && nz >= 0 && nx < cols && nz < rows && visited[nz * cols + nx]) return true;
      }
    }
    return false;
  };

  for (const st of map.stations) {
    assert.equal(isReachable(st), true, `Station ${st.id} unreachable from plate`);
  }
  for (const it of map.itemSpots) {
    assert.equal(isReachable(it), true, `ItemSpot ${it.id} unreachable from plate`);
  }
  assert.equal(isReachable(map.lampSwitch), true, 'lampSwitch unreachable from plate');
  for (const bs of map.bombSites) {
    assert.equal(isReachable(bs), true, `BombSite ${bs.id} unreachable from plate`);
  }
  for (const sp of Shared.getSpawnPositions(10, map)) {
    assert.equal(isReachable(sp), true, `Spawn ${sp.x},${sp.z} unreachable from plate`);
  }

  // At least 8 hiding spots have NO line of sight from plateZone center (0,0)
  const hidden = map.hidingSpots.filter((h) => !Shared.hasLineOfSight({ x: 0, z: 0 }, h, map));
  assert.ok(hidden.length >= 8, `Expected >= 8 hiding spots occluded from plate, got ${hidden.length}`);
});

test('pickRandomBombSpot places bombs across all quadrants, outside all props & reachable by BFS', () => {
  const map = Shared.SW_MAP_DESK;
  const r = Shared.SW_LIMITS.PLAYER_RADIUS;
  const edgeMargin = 1.4;

  // Build BFS reachability grid from plate center (0,0)
  const step = 0.5;
  const cols = Math.floor(map.width / step);
  const rows = Math.floor(map.depth / step);
  const toGrid = (x, z) => [
    Math.max(0, Math.min(cols - 1, Math.round((x + map.halfW) / step))),
    Math.max(0, Math.min(rows - 1, Math.round((z + map.halfD) / step))),
  ];
  const toWorld = (gx, gz) => [gx * step - map.halfW, gz * step - map.halfD];

  const visited = new Uint8Array(cols * rows);
  const [sx, sz] = toGrid(0, 0);
  const q = [[sx, sz]];
  visited[sz * cols + sx] = 1;
  while (q.length > 0) {
    const [cx, cz] = q.shift();
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= cols || nz >= rows) continue;
      const idx = nz * cols + nx;
      if (visited[idx]) continue;
      const [wx, wz] = toWorld(nx, nz);
      if (Shared.isPointInsideAnyBlocker(wx, wz, r, map)) continue;
      visited[idx] = 1;
      q.push([nx, nz]);
    }
  }

  const isReachable = (pt) => {
    const [gx, gz] = toGrid(pt.x, pt.z);
    for (let ox = -1; ox <= 1; ox += 1) {
      for (let oz = -1; oz <= 1; oz += 1) {
        const nx = gx + ox;
        const nz = gz + oz;
        if (nx >= 0 && nz >= 0 && nx < cols && nz < rows && visited[nz * cols + nx]) return true;
      }
    }
    return false;
  };

  const quadrants = new Set();
  const uniqueSpots = new Set();
  for (let i = 0; i < 500; i += 1) {
    const pt = Shared.pickRandomBombSpot(map);
    assert.ok(pt && typeof pt.label === 'string' && pt.label.length > 0);
    assert.ok(Math.abs(pt.x) <= map.halfW - edgeMargin + 1e-6, `x out of bounds: ${pt.x}`);
    assert.ok(Math.abs(pt.z) <= map.halfD - edgeMargin + 1e-6, `z out of bounds: ${pt.z}`);
    assert.equal(
      Shared.isPointInsideAnyBlocker(pt.x, pt.z, 0.9, map, 0),
      false,
      `Bomb spot overlaps blocker: ${pt.x},${pt.z} (${pt.label})`,
    );
    assert.ok(
      Shared.dist2D(pt.x, pt.z, map.plateZone.x, map.plateZone.z) >= map.plateZone.r + 0.5,
      `Bomb spot too close to center plate: ${pt.x},${pt.z}`,
    );
    assert.equal(isReachable(pt), true, `Bomb spot unreachable by BFS: ${pt.x},${pt.z}`);
    quadrants.add(`${pt.x >= 0 ? 'E' : 'W'}${pt.z >= 0 ? 'S' : 'N'}`);
    uniqueSpots.add(`${pt.x},${pt.z}`);
  }
  assert.equal(quadrants.size, 4, 'Bomb spots should cover all 4 quadrants');
  assert.ok(uniqueSpots.size > 100, `Expected many random spots, got ${uniqueSpots.size}`);
});
