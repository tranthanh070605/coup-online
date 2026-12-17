'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const {
  BL_GOAL_MODES,
  BL_OBSTACLE_DENSITIES,
  getMapPreset,
  isPlayableCell,
  checkBoardFairness,
  generateFairObstacles,
} = require('../game/blocade/maps');
const {
  BL_PHASES,
  BL_POWERUP_TYPES,
  BL_SHIELD_TURNS,
  buildBoardIndex,
  getLegalMoves,
  validateWallPlacement,
} = require('../game/blocade/rules');
const { createRoomManager, GAME_TYPES } = require('../game/roomManager');

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function setupBlocadeRoom(t, names, options = {}) {
  const timersOverride = options.timers ? { blocade: options.timers } : {};
  const mgr = createRoomManager(() => {}, timersOverride);
  const room = mgr.createRoom('BL01');
  t.after(() => mgr.destroyRoom(room));

  const players = names.map((name, idx) => {
    const res = mgr.addPlayer(room, name, `sock-${idx}`);
    assert.equal(res.ok, true);
    return res.player;
  });

  const sel = mgr.selectGame(room, players[0].id, GAME_TYPES.BLOCADE);
  assert.equal(sel.ok, true);

  if (options.config) {
    const upd = mgr.updateConfig(room, players[0].id, options.config);
    assert.equal(upd.ok, true, upd.error);
  }

  return { mgr, room, players };
}

test('1. Map presets (2-8 players): distinct shapes, spawns playable, exact equal BFS distances', () => {
  const expectedIds = {
    2: 'SQUARE_DUEL',
    3: 'SQUARE_3',
    4: 'SQUARE_4',
    5: 'PENTAGON_5',
    6: 'HEXAGON_6',
    7: 'HEPTAGON_7',
    8: 'OCTAGON_8',
  };

  for (let n = 2; n <= 8; n += 1) {
    const map = getMapPreset(n);
    assert.equal(map.id, expectedIds[n]);
    assert.equal(map.spawns.length, n);
    for (const sp of map.spawns) {
      assert.equal(isPlayableCell(map, sp.r, sp.c), true, `Spawn (${sp.r},${sp.c}) must be playable on ${n}p`);
    }
    if (n === 2) {
      assert.equal(map.goalMode, BL_GOAL_MODES.OPPOSITE_EDGE);
    } else {
      assert.equal(map.goalMode, BL_GOAL_MODES.CENTER_CROWN);
      assert.equal(isPlayableCell(map, map.crown.r, map.crown.c), true);
    }
    const fairness = checkBoardFairness(map, new Set(), []);
    assert.equal(fairness.fair, true, `Map ${n}p should be fair with 0 obstacles`);
    assert.equal(new Set(fairness.distances).size, 1, `All spawns on ${n}p must share exact distance`);
  }
});

test('2. Fair random obstacles: 2-8 players x LOW/MEDIUM/HIGH maintain 100% equal BFS distance & connectivity', () => {
  const densities = [
    BL_OBSTACLE_DENSITIES.LOW,
    BL_OBSTACLE_DENSITIES.MEDIUM,
    BL_OBSTACLE_DENSITIES.HIGH,
  ];

  for (let n = 2; n <= 8; n += 1) {
    const map = getMapPreset(n);
    for (const density of densities) {
      for (let seed = 0; seed < 8; seed += 1) {
        const { stoneCells, fixedWalls } = generateFairObstacles(map, density);
        const stoneSet = new Set(stoneCells.map((s) => `${s.r},${s.c}`));
        for (const s of stoneCells) {
          assert.equal(isPlayableCell(map, s.r, s.c), true);
        }
        for (const fw of fixedWalls) {
          assert.equal(fw.fixed, true);
        }
        const fairness = checkBoardFairness(map, stoneSet, fixedWalls);
        assert.equal(
          fairness.fair,
          true,
          `Unfair obstacle board for ${n}p (${density}): ${JSON.stringify(fairness)}`,
        );
        assert.equal(new Set(fairness.distances).size, 1);
      }
    }
  }
});

test('3. Movement, straight jump, diagonal side-step when blocked behind, and stone cell blocking', () => {
  const map = getMapPreset(4);
  const stoneSet = new Set(['5,4']); // block left of crown
  const walls = [{ id: 'w1', r: 3, c: 5, orientation: 'H', fixed: false }];
  const { blockedEdges } = buildBoardIndex(map, [{ r: 5, c: 4 }], walls);

  // Pawn A at (5,5) wants to jump over Pawn B at (4,5); wall w1 sits between row 3 and row 4 at col 5-6!
  const pawns = [
    { playerId: 'A', name: 'A', r: 5, c: 5, spawn: map.spawns[0] },
    { playerId: 'B', name: 'B', r: 4, c: 5, spawn: map.spawns[1] },
  ];

  const movesA = getLegalMoves(map, stoneSet, blockedEdges, pawns, 'A');
  const keysA = new Set(movesA.map((m) => `${m.r},${m.c}`));

  // Cannot enter stone cell (5,4)
  assert.equal(keysA.has('5,4'), false);
  // Cannot straight-jump to (3,5) because w1 blocks (4,5)-(3,5)
  assert.equal(keysA.has('3,5'), false);
  // Diagonal side-steps around B at (4,5) -> (4,4) and (4,6) should be legal
  assert.equal(keysA.has('4,4'), true);
  assert.equal(keysA.has('4,6'), true);

  // Now remove wall w1 -> straight jump (3,5) allowed and diagonals NOT allowed
  const openMovesA = getLegalMoves(map, stoneSet, new Set(), pawns, 'A');
  const openKeys = new Set(openMovesA.map((m) => `${m.r},${m.c}`));
  assert.equal(openKeys.has('3,5'), true);
  assert.equal(openKeys.has('4,4'), false);
  assert.equal(openKeys.has('4,6'), false);
});

test('4. Wall placement rules: polygon bounds, overlap/cross, and Anti-Trap BFS rejection', () => {
  const map5 = getMapPreset(5); // Pentagon
  // (0,3) is outside Pentagon mask (row 0 only has [4,6])
  const outRes = validateWallPlacement(map5, new Set(), [], [], { r: 0, c: 3, orientation: 'H' });
  assert.equal(outRes.ok, false);

  const map2 = getMapPreset(2);
  const pawns = [
    { playerId: 'A', name: 'An', r: 0, c: 4, spawn: map2.spawns[0] },
    { playerId: 'B', name: 'Binh', r: 8, c: 4, spawn: map2.spawns[1] },
  ];
  const walls = [
    { id: 'w1', r: 0, c: 3, orientation: 'V' },
    { id: 'w2', r: 0, c: 4, orientation: 'V' },
    { id: 'w3', r: 1, c: 2, orientation: 'H' },
    { id: 'w4', r: 0, c: 4, orientation: 'H' }, // wait: overlap check first
  ];
  // Check crossing at (1,2) V vs existing H at (1,2)
  const crossRes = validateWallPlacement(map2, new Set(), [{ id: 'w3', r: 1, c: 2, orientation: 'H' }], pawns, {
    r: 1,
    c: 2,
    orientation: 'V',
  });
  assert.equal(crossRes.ok, false);

  // Build an almost-sealed pocket around pawn A at (0,4):
  // V(0,3) blocks col 3<->4 on rows 0,1; V(0,4) blocks col 4<->5 on rows 0,1.
  // Placing H(1,3) blocks (1,4)<->(2,4), completely sealing A inside {(0,4), (1,4)}!
  const trapWalls = [
    { id: 'w1', r: 0, c: 3, orientation: 'V' },
    { id: 'w2', r: 0, c: 4, orientation: 'V' },
  ];
  const trapRes = validateWallPlacement(map2, new Set(), trapWalls, pawns, {
    r: 1,
    c: 3,
    orientation: 'H',
  });
  assert.equal(trapRes.ok, false);
  assert.match(trapRes.error, /bịt kín/i);
});

test('5. Power-ups: instant SHIELD (3 turns) blocks FREEZE, EXTRA_WALL, DOUBLE_STEP, PHASE_WALK, WALL_BREAKER, thaw immunity', () => {
  const { mgr, room, players } = setupBlocadeRoom(null || { after: () => {} }, ['An', 'Binh', 'Chi'], {
    config: { obstacleDensity: 'NONE', powerupsEnabled: true, turnSeconds: 45 },
  });
  const cleanup = () => mgr.destroyRoom(room);
  try {
    assert.equal(mgr.startGame(room, players[0].id).ok, true);
    const bl = room.bl;

    // Normalize turn order to players[0] -> players[1] -> players[2]
    bl.turnOrder = [players[0].id, players[1].id, players[2].id];
    bl.currentTurnIndex = 0;
    const p0 = bl.pawns.find((p) => p.playerId === players[0].id);
    const p1 = bl.pawns.find((p) => p.playerId === players[1].id);
    const p2 = bl.pawns.find((p) => p.playerId === players[2].id);

    // Position pawns cleanly away from crown
    p0.r = 1;
    p0.c = 5;
    p1.r = 5;
    p1.c = 9;
    p2.r = 5;
    p2.c = 1;

    // Give p0 full 2-slot bag + place SHIELD and EXTRA_WALL in front of p0
    p0.inventory = [BL_POWERUP_TYPES.DOUBLE_STEP, BL_POWERUP_TYPES.PHASE_WALK];
    bl.powerupsOnBoard = [
      { id: 'pu-s', r: 2, c: 5, type: BL_POWERUP_TYPES.SHIELD },
      { id: 'pu-w', r: 3, c: 5, type: BL_POWERUP_TYPES.EXTRA_WALL },
    ];

    // p0 picks up SHIELD even with full 2-slot inventory -> auto-activates 3 turns!
    assert.equal(mgr.handleGameEvent(room, p0.playerId, 'bl:move', { r: 2, c: 5 }).ok, true);
    assert.equal(p0.shieldTurns, BL_SHIELD_TURNS);
    assert.equal(p0.inventory.length, 2);

    // Now p1 tries to FREEZE p0 -> blocked by SHIELD!
    p1.inventory = [BL_POWERUP_TYPES.FREEZE];
    const freezeBlocked = mgr.handleGameEvent(room, p1.playerId, 'bl:usePowerup', {
      slotIndex: 0,
      targetPlayerId: p0.playerId,
    });
    assert.equal(freezeBlocked.ok, false);
    assert.match(freezeBlocked.error, /Khiên/i);

    // p1 freezes p2 instead, and still gets to move!
    assert.equal(
      mgr.handleGameEvent(room, p1.playerId, 'bl:usePowerup', {
        slotIndex: 0,
        targetPlayerId: p2.playerId,
      }).ok,
      true,
    );
    assert.equal(p2.frozenTurns, 1);
    assert.equal(mgr.handleGameEvent(room, p1.playerId, 'bl:move', { r: 5, c: 8 }).ok, true);

    // p2 should have been skipped automatically, so it is now p0's turn again (shield decremented 3 -> 2)
    assert.equal(bl.turnOrder[bl.currentTurnIndex], p0.playerId);
    assert.equal(p0.shieldTurns, 2);
    assert.equal(p2.frozenTurns, 0);
    assert.equal(p2.freezeImmune, true);

    // p0 cancels PHASE_WALK after activating, then uses DOUBLE_STEP to pick up EXTRA_WALL & move again
    assert.equal(mgr.handleGameEvent(room, p0.playerId, 'bl:usePowerup', { slotIndex: 1 }).ok, true);
    assert.equal(bl.turnMod, BL_POWERUP_TYPES.PHASE_WALK);
    assert.equal(mgr.handleGameEvent(room, p0.playerId, 'bl:cancelPowerup', {}).ok, true);
    assert.equal(bl.turnMod, null);
    assert.equal(p0.inventory.length, 2);

    const wallsBefore = p0.wallsLeft;
    assert.equal(mgr.handleGameEvent(room, p0.playerId, 'bl:usePowerup', { slotIndex: 0 }).ok, true);
    // Step 1 picks up EXTRA_WALL
    assert.equal(mgr.handleGameEvent(room, p0.playerId, 'bl:move', { r: 3, c: 5 }).ok, true);
    assert.equal(p0.wallsLeft, wallsBefore + 1);
    assert.equal(bl.turnOrder[bl.currentTurnIndex], p0.playerId);
    // Step 2 moves to (4,5)
    assert.equal(mgr.handleGameEvent(room, p0.playerId, 'bl:move', { r: 4, c: 5 }).ok, true);
    assert.equal(bl.turnOrder[bl.currentTurnIndex], p1.playerId);

    // p1 cannot freeze p2 while p2 still has freezeImmune
    p1.inventory = [BL_POWERUP_TYPES.FREEZE];
    const immuneRes = mgr.handleGameEvent(room, p1.playerId, 'bl:usePowerup', {
      slotIndex: 0,
      targetPlayerId: p2.playerId,
    });
    assert.equal(immuneRes.ok, false);

    // p1 places a wall, p2 finishes turn (clearing freezeImmune), p0 shield ticks 2 -> 1
    assert.equal(
      mgr.handleGameEvent(room, p1.playerId, 'bl:placeWall', { r: 4, c: 7, orientation: 'V' }).ok,
      true,
    );
    assert.equal(bl.turnOrder[bl.currentTurnIndex], p2.playerId);
    assert.equal(mgr.handleGameEvent(room, p2.playerId, 'bl:move', { r: 5, c: 2 }).ok, true);
    assert.equal(p2.freezeImmune, false);
    assert.equal(p0.shieldTurns, 1);

    // Test PHASE_WALK & WALL_BREAKER
    // Put a fixed wall and a player wall around p0
    bl.walls.push({ id: 'fw-test', r: 3, c: 5, orientation: 'H', fixed: true });
    bl.walls.push({ id: 'pw-test', r: 4, c: 4, orientation: 'V', ownerId: p1.playerId, fixed: false });
    p0.inventory = [BL_POWERUP_TYPES.WALL_BREAKER, BL_POWERUP_TYPES.PHASE_WALK];

    // WALL_BREAKER rejects fixed stone wall
    const breakFixed = mgr.handleGameEvent(room, p0.playerId, 'bl:usePowerup', {
      slotIndex: 0,
      wallId: 'fw-test',
    });
    assert.equal(breakFixed.ok, false);

    // WALL_BREAKER destroys player wall & preserves main turn
    assert.equal(
      mgr.handleGameEvent(room, p0.playerId, 'bl:usePowerup', { slotIndex: 0, wallId: 'pw-test' }).ok,
      true,
    );
    assert.equal(bl.walls.some((w) => w.id === 'pw-test'), false);

    // Move normally to (4,4)
    assert.equal(mgr.handleGameEvent(room, p0.playerId, 'bl:move', { r: 4, c: 4 }).ok, true);
  } finally {
    cleanup();
  }
});

test('6. Win conditions, rankings, turn timeout auto-move, chat, reaction cooldown & restartToLobby', async (t) => {
  const { mgr, room, players } = setupBlocadeRoom(t, ['An', 'Binh'], {
    config: { obstacleDensity: 'NONE', powerupsEnabled: false, turnSeconds: 30 },
    timers: { BL_TURN: 60 },
  });

  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  const bl = room.bl;
  const activeId = bl.turnOrder[bl.currentTurnIndex];
  const activePawn = bl.pawns.find((p) => p.playerId === activeId);
  const startR = activePawn.r;

  // Wait for auto-move timeout
  await delay(95);
  assert.notEqual(bl.turnOrder[bl.currentTurnIndex], activeId);
  assert.notEqual(activePawn.r, startR);

  // Put winner 1 step away from goal row and move into goal -> GAME_OVER
  const curId = bl.turnOrder[bl.currentTurnIndex];
  const curPawn = bl.pawns.find((p) => p.playerId === curId);
  curPawn.r = curPawn.spawn.goalRow === 8 ? 7 : 1;
  curPawn.c = 4;
  assert.equal(
    mgr.handleGameEvent(room, curId, 'bl:move', { r: curPawn.spawn.goalRow, c: 4 }).ok,
    true,
  );
  assert.equal(room.phase, BL_PHASES.GAME_OVER);
  assert.equal(bl.winnerId, curId);
  assert.equal(bl.rankings[0].isWinner, true);

  // Chat & reaction cooldown
  assert.equal(mgr.handleGameEvent(room, curId, 'bl:chat', { text: 'GG!' }).ok, true);
  assert.equal(bl.chat.length, 1);
  assert.equal(mgr.handleGameEvent(room, curId, 'bl:react', { emoji: '🔥' }).ok, true);
  assert.equal(mgr.handleGameEvent(room, curId, 'bl:react', { emoji: '👏' }).ok, false);

  // Restart to lobby
  assert.equal(mgr.restartToLobby(room, players[0].id).ok, true);
  assert.equal(room.phase, 'LOBBY');
  assert.equal(room.bl, null);
});

test('7. Frontend Blocade plugin: renders minimaps & floating player names above pawns cleanly', (t) => {
  const rootDir = path.join(__dirname, '..');
  const { mgr, room, players } = setupBlocadeRoom(t, ['MinhThanh', 'LanAnh', 'Hung', 'Trang'], {
    config: { obstacleDensity: 'LOW', powerupsEnabled: true, turnSeconds: 45 },
  });
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  const viewerState = mgr.sanitizeStateForPlayer(room, players[0].id);

  // Minimal DOM mock for blocadeFx.js + blocade.js
  const elements = new Map();
  function makeEl(id) {
    const attrs = new Map();
    return {
      id,
      innerHTML: '',
      textContent: '',
      value: '',
      title: '',
      className: '',
      style: {},
      classList: {
        toggle: () => {},
        add: () => {},
        remove: () => {},
      },
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => attrs.get(k) || null,
      addEventListener: () => {},
      querySelectorAll: () => [],
      appendChild: () => {},
    };
  }
  [
    'bl-lobby-preview-tabs',
    'bl-lobby-minimap',
    'bl-lobby-map-title',
    'bl-lobby-map-desc',
    'bl-cfg-obstacle-group',
    'bl-cfg-powerup-group',
    'bl-cfg-timer-group',
    'bl-room-code',
    'bl-turn-pill',
    'bl-timer-text',
    'bl-timer-bar',
    'bl-player-strip',
    'bl-board-svg',
    'bl-fx-layer',
    'bl-turn-hint',
    'bl-mode-row',
    'bl-inventory-row',
    'bl-overlay-sheet',
    'btn-bl-toggle-fx',
    'btn-bl-open-chat',
    'btn-bl-close-chat',
    'bl-chat-drawer',
    'bl-chat-messages',
    'bl-chat-form',
    'bl-chat-input',
    'bl-chat-badge',
    'btn-bl-open-logs',
    'btn-bl-close-logs',
    'bl-log-drawer',
    'bl-log-list',
    'bl-log-badge',
    'btn-bl-leave-game',
  ].forEach((id) => elements.set(id, makeEl(id)));

  const sandbox = {
    console,
    Math,
    Array,
    Object,
    Set,
    Map,
    Number,
    String,
    Boolean,
    Date,
    setTimeout,
    clearTimeout,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    document: {
      getElementById: (id) => elements.get(id) || null,
      createElement: () => makeEl('tmp'),
      addEventListener: () => {},
    },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);

  vm.runInContext(
    fs.readFileSync(path.join(rootDir, 'public/games/registry.js'), 'utf8'),
    sandbox,
  );
  vm.runInContext(
    fs.readFileSync(path.join(rootDir, 'public/games/blocadeFx.js'), 'utf8'),
    sandbox,
  );
  vm.runInContext(
    fs.readFileSync(path.join(rootDir, 'public/games/blocade.js'), 'utf8'),
    sandbox,
  );

  const plugin = sandbox.GameRegistry.get('blocade');
  assert.ok(plugin);
  plugin.init({
    getState: () => viewerState,
    emitAck: async () => ({ ok: true }),
    emitGameEvent: async () => ({ ok: true }),
    showToast: () => {},
  });

  plugin.renderGame(viewerState);
  const svgHtml = elements.get('bl-board-svg').innerHTML;
  assert.match(svgHtml, /bl-pawn-name-group/);
  assert.match(svgHtml, /MinhThanh/);
  assert.match(svgHtml, /LanAnh/);

  // Verify minimap builder generates SVG for all 2..8 presets
  for (let n = 2; n <= 8; n += 1) {
    const mini = plugin._testHelpers.buildMinimapMarkup(plugin._testHelpers.LOBBY_MAP_PRESETS[n]);
    assert.match(mini, /^<svg /);
  }
});
