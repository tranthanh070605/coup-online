'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const rootDir = path.join(__dirname, '..');

function createMockThree() {
  class Vector3 {
    constructor(x = 0, y = 0, z = 0) {
      this.x = x;
      this.y = y;
      this.z = z;
    }
    set(x, y, z) {
      this.x = x;
      this.y = y;
      this.z = z;
      return this;
    }
    lerp(v, t) {
      this.x += (v.x - this.x) * t;
      this.y += (v.y - this.y) * t;
      this.z += (v.z - this.z) * t;
      return this;
    }
  }
  class Color {
    constructor(c) {
      this.c = c;
    }
    set(c) {
      this.c = c;
    }
    lerp(other) {
      this.c = other.c;
    }
  }
  class Obj3D {
    constructor() {
      this.children = [];
      this.parent = null;
      this.position = new Vector3();
      this.rotation = new Vector3();
      this.scale = new Vector3(1, 1, 1);
      this.userData = {};
      this.visible = true;
    }
    add(child) {
      child.parent = this;
      this.children.push(child);
    }
    remove(child) {
      const idx = this.children.indexOf(child);
      if (idx !== -1) this.children.splice(idx, 1);
      child.parent = null;
    }
    traverse(fn) {
      fn(this);
      for (const c of this.children) c.traverse(fn);
    }
    clone() {
      const copy = new Obj3D();
      copy.geometry = this.geometry;
      copy.material = this.material;
      return copy;
    }
  }
  class Group extends Obj3D {}
  class Mesh extends Obj3D {
    constructor(geometry, material) {
      super();
      this.geometry = geometry;
      this.material = material;
      this.isMesh = true;
    }
  }
  class Geometry {
    dispose() {}
  }
  class Material {
    constructor(opts = {}) {
      Object.assign(this, opts);
    }
    dispose() {}
  }
  class Texture {
    constructor(canvas) {
      this.canvas = canvas;
      this.needsUpdate = false;
    }
    dispose() {}
  }
  class TextureLoader {
    load(url) {
      return { url, colorSpace: '', anisotropy: 1, dispose() {} };
    }
  }
  return {
    SRGBColorSpace: 'srgb',
    DoubleSide: 2,
    Vector3,
    Color,
    Group,
    Mesh,
    BoxGeometry: Geometry,
    CylinderGeometry: Geometry,
    PlaneGeometry: Geometry,
    RingGeometry: Geometry,
    SphereGeometry: Geometry,
    MeshStandardMaterial: Material,
    MeshBasicMaterial: Material,
    CanvasTexture: Texture,
    TextureLoader,
  };
}

function createMockCanvas() {
  const ops = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: '',
    textBaseline: '',
    clearRect: () => {},
    fillRect: (...a) => ops.push(['fillRect', ctx.fillStyle, ...a]),
    strokeRect: (...a) => ops.push(['strokeRect', ctx.strokeStyle, ...a]),
    fillText: (t) => ops.push(['fillText', t, ctx.fillStyle]),
    measureText: (t) => ({ width: String(t || '').length * 20 }),
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    stroke: () => {},
  };
  return {
    width: 0,
    height: 0,
    ops,
    getContext: () => ctx,
  };
}

function makeSampleState(boardSize = 5, overrides = {}) {
  const total = boardSize * boardSize;
  const board = [];
  for (let i = 0; i < total; i += 1) {
    const color =
      i === total - 1
        ? 'ASSASSIN'
        : i < 9
          ? 'RED'
          : i < 17
            ? 'BLUE'
            : 'NEUTRAL';
    board.push({
      index: i,
      en: `Word${i}`,
      vi: `Nghĩa ${i}`,
      ipa: `/w${i}/`,
      pos: 'n.',
      displayLang: 'en',
      revealed: false,
      markedBy: [],
      ...(overrides.includeColors !== false ? { color } : {}),
    });
  }
  return {
    code: 'CN3D1',
    phase: 'CN_GUESS',
    startingTeam: 'RED',
    currentTeam: 'RED',
    turnNumber: 1,
    myPlayerId: 'p1',
    myTeam: 'RED',
    myRole: 'SPYMASTER',
    config: {
      boardSize,
      languageMode: 'bilingual',
      meaningAssist: 'show',
      clueCharLimit: 30,
    },
    remaining: { RED: 9, BLUE: 8 },
    players: [
      { id: 'p1', name: 'An', team: 'RED', role: 'SPYMASTER', isSelf: true, connected: true, avatarId: 'bear' },
      { id: 'p2', name: 'Binh', team: 'RED', role: 'OPERATIVE', isSelf: false, connected: true, avatarId: 'cat' },
      { id: 'p3', name: 'Chi', team: 'BLUE', role: 'SPYMASTER', isSelf: false, connected: true, avatarId: 'fox' },
      { id: 'p4', name: 'Dung', team: 'BLUE', role: 'OPERATIVE', isSelf: false, connected: true, avatarId: 'owl' },
    ],
    board,
    fxEvents: [],
    ...overrides,
  };
}

function loadCodenames3DInSandbox() {
  const THREE = createMockThree();
  const rootProps = new THREE.Group();
  const hooks = new Map();
  const flashCalls = [];
  const shakeCalls = [];
  const turnCalls = [];
  const reactionCalls = [];
  let tableMode = 'lobby';
  let cameraMode = 'pov';
  let activeFlag = false;

  const mockScene = {
    ready: true,
    tableTopY: 0.78,
    getTHREE: () => THREE,
    getGamePropsGroup: () => rootProps,
    attachHost: (opts) => {
      mockScene._hostOpts = opts;
    },
    init: async () => true,
    setTableMode: (m) => {
      tableMode = m;
    },
    setCameraMode: (m) => {
      cameraMode = m;
      if (mockScene._hostOpts?.onCameraModeChange) mockScene._hostOpts.onCameraModeChange(m);
    },
    getCameraMode: () => cameraMode,
    registerUpdateHook: (k, fn) => hooks.set(k, fn),
    unregisterUpdateHook: (k) => hooks.delete(k),
    setActive: (v) => {
      activeFlag = Boolean(v);
    },
    syncPlayers: () => {},
    setTurnHighlight: (...a) => turnCalls.push(a),
    updateSeatOverlay: () => {},
    triggerRoomFlash: (...a) => flashCalls.push(a),
    triggerCameraShake: (...a) => shakeCalls.push(a),
    triggerReaction: (...a) => reactionCalls.push(a),
    adjustZoom: () => {},
    focusPlayer: () => {},
    clearFocus: () => {},
  };

  const sandbox = {
    window: {
      Lobby3D: {
        getOrInitScene: () => mockScene,
      },
    },
    document: {
      createElement: (tag) => {
        if (tag === 'canvas') return createMockCanvas();
        return {
          className: '',
          innerHTML: '',
          textContent: '',
          style: {},
          classList: {
            _set: new Set(),
            add(c) { this._set.add(c); },
            remove(c) { this._set.delete(c); },
            toggle(c, f) { f ? this._set.add(c) : this._set.delete(c); },
            contains(c) { return this._set.has(c); },
          },
          appendChild() {},
          removeChild() {},
          querySelector() { return null; },
        };
      },
    },
    setTimeout: (fn) => { void fn; return 0; },
    clearTimeout: () => {},
    Math,
    performance: { now: () => 1000 },
  };
  sandbox.window.window = sandbox.window;
  sandbox.window.document = sandbox.document;

  const src = fs.readFileSync(path.join(rootDir, 'public/games/codenames3d.js'), 'utf8');
  vm.runInNewContext(src, sandbox, { filename: 'public/games/codenames3d.js' });

  return {
    THREE,
    Codenames3D: sandbox.window.Codenames3D,
    mockScene,
    rootProps,
    hooks,
    flashCalls,
    shakeCalls,
    turnCalls,
    reactionCalls,
    getTableMode: () => tableMode,
    getActiveFlag: () => activeFlag,
  };
}

test('index.html includes Codenames 3D assets, stage DOM, and non-overlapping controls', () => {
  const html = fs.readFileSync(path.join(rootDir, 'public/index.html'), 'utf8');
  assert.ok(html.includes('/games/codenames3d.css'));
  assert.ok(html.includes('/games/codenames3d.js'));

  const requiredIds = [
    'cn3d-stage',
    'cn3d-canvas-wrap',
    'cn3d-seat-overlay',
    'cn3d-toast-layer',
    'cn3d-focus-bar',
    'cn3d-focus-name',
    'btn-cn3d-clear-focus',
    'cn3d-card-inspector',
    'btn-cn-cam-mode',
    'btn-cn-zoom-out',
    'btn-cn-zoom-in',
    'btn-cn-toggle-audio',
    'btn-cn-toggle-3d',
  ];
  for (const id of requiredIds) {
    assert.ok(html.includes(`id="${id}"`), `Missing id="${id}" in public/index.html`);
  }
});

test('codenames3d.css uses normal flex-column HUD flow to prevent overlapping controls', () => {
  const css = fs.readFileSync(path.join(rootDir, 'public/games/codenames3d.css'), 'utf8');
  assert.ok(css.includes('flex-direction: column'));
  assert.ok(css.includes('#view-codenames.cn-mode-3d #cn-roster-red'));
  assert.ok(css.includes('#view-codenames.cn-mode-3d .cn-board-scroll'));
  assert.ok(css.includes('#cn3d-card-inspector'));
  assert.equal(/\.cn-score-banner[\s\S]{0,120}position:\s*fixed/.test(css), false);
  assert.equal(/\.cn-clue-banner[\s\S]{0,120}position:\s*fixed/.test(css), false);
  assert.equal(/#cn-action-dock[\s\S]{0,120}position:\s*fixed/.test(css), false);
  assert.equal(/#cn3d-card-inspector[\s\S]{0,120}position:\s*fixed/.test(css), false);
  assert.ok(/#view-codenames\.cn-mode-3d\s*\{[\s\S]*?position:\s*fixed;[\s\S]*?inset:\s*0;/.test(css));
  assert.ok(/#view-codenames\.cn-mode-3d\s*\{[\s\S]*?max-width:\s*none\s*!important;/.test(css));
  assert.ok(/#view-codenames\.cn-mode-3d\s+\.cn-score-banner\s*\{[\s\S]*?margin-inline:\s*auto;/.test(css));
  assert.ok(/#view-codenames\.cn-mode-3d\s+\.cn-clue-banner\s*\{[\s\S]*?margin-inline:\s*auto;/.test(css));
  assert.ok(/#view-codenames\.cn-mode-3d\.cn-cam-topdown #cn3d-seat-overlay\s*\{\s*display:\s*none;/.test(css));
});

test('CozyRoom3D supports codenames rectangular table, topdown camera, shake & flash', () => {
  const src = fs.readFileSync(path.join(rootDir, 'public/games/room3dScene.js'), 'utf8');
  assert.ok(src.includes('_buildRectangularTable'));
  assert.ok(src.includes("if (mode === 'codenames')"));
  assert.ok(src.includes("if (this.cameraMode === 'topdown')"));
  assert.ok(src.includes('triggerCameraShake('));
  assert.ok(src.includes('triggerRoomFlash('));
  assert.ok(src.includes('this.onCanvasClick'));
  assert.ok(src.includes('this.onCanvasHover'));
  assert.ok(src.includes("this.tableShape = 'round'"));
  assert.ok(src.includes("this.tableShape = 'rect'"));
  assert.ok(src.includes('this.pendantLampGroup'));
  assert.ok(src.includes("this.pendantLampGroup.visible = this.cameraMode !== 'topdown' && this.camera.position.y < 2.95"));
});

test('Codenames3D builds 5x5, 6x6, and 7x7 card grids and cleans up on deactivate', async () => {
  const env = loadCodenames3DInSandbox();
  env.Codenames3D.init({
    canvasWrap: { style: {} },
    overlayEl: {},
    toastLayerEl: { appendChild() {} },
    focusBarEl: { classList: { add() {}, remove() {} } },
    focusNameEl: { textContent: '' },
    onCardSelect: () => {},
  });

  const ok = await env.Codenames3D.activate({ defaultCameraMode: 'topdown' });
  assert.equal(ok, true);
  assert.equal(env.getTableMode(), 'codenames');
  assert.equal(env.mockScene.getCameraMode(), 'topdown');
  assert.equal(env.hooks.has('codenames3d'), true);

  for (const size of [5, 6, 7]) {
    env.Codenames3D.syncState(makeSampleState(size), { localShowMeaning: true, spymasterOperativeView: false });
    const root = env.rootProps.children.find((c) => c.name === 'codenames3d-root');
    assert.ok(root);
    const boardGroup = root.children.find((c) => c.name === 'cn3d-board');
    assert.equal(boardGroup.children.length, size * size, `Expected ${size * size} cards for ${size}x${size}`);
  }

  // Camera cycling: topdown -> pov -> overview -> topdown
  assert.equal(env.Codenames3D.cycleCameraMode(), 'pov');
  assert.equal(env.Codenames3D.cycleCameraMode(), 'overview');
  assert.equal(env.Codenames3D.cycleCameraMode(), 'topdown');

  env.Codenames3D.deactivate();
  assert.equal(env.hooks.has('codenames3d'), false);
  assert.equal(env.rootProps.children.length, 0);
});

test('Codenames3D shows Keycard only for Spymaster, adds draft mark chips, and triggers Assassin FX', async () => {
  const env = loadCodenames3DInSandbox();
  env.Codenames3D.init({
    canvasWrap: { style: {} },
    overlayEl: {},
    toastLayerEl: { appendChild() {} },
    onCardSelect: () => {},
  });
  await env.Codenames3D.activate({ defaultCameraMode: 'topdown' });

  const spyState = makeSampleState(5, { myRole: 'SPYMASTER' });
  spyState.board[0].markedBy = ['p2', 'p1'];
  env.Codenames3D.syncState(spyState, { spymasterOperativeView: false });

  const root = env.rootProps.children[0];
  const keycardGroup = root.children.find((c) => c.name === 'cn3d-keycard');
  const boardGroup = root.children.find((c) => c.name === 'cn3d-board');
  assert.equal(keycardGroup.children.length, 1, 'Spymaster should see 3D Keycard stand');

  const firstCardChips = boardGroup.children[0].children.find((c) => c.name === 'cn3d-chips-0');
  assert.equal(firstCardChips.children.length, 2, 'Card with 2 marks should render 2 3D chips');

  // Toggle spymasterOperativeView -> Keycard hidden
  env.Codenames3D.syncState(spyState, { spymasterOperativeView: true });
  assert.equal(keycardGroup.children.length, 0, 'Keycard must hide in operative peek mode');

  // Operative state without secret colors
  const opState = makeSampleState(5, { myRole: 'OPERATIVE', includeColors: false });
  env.Codenames3D.syncState(opState, { spymasterOperativeView: false });
  assert.equal(keycardGroup.children.length, 0, 'Operative must never see 3D Keycard stand');

  // Assassin reveal triggers flash + camera shake
  env.Codenames3D.enqueueFx([
    { id: 'fx-1', type: 'CN_CARD_REVEAL', cardIndex: 24, color: 'ASSASSIN', team: 'RED', en: 'Word24' },
  ], { replayAll: true, enabled: true, audioEnabled: false });

  assert.equal(env.flashCalls.length, 1);
  assert.equal(env.shakeCalls.length, 1);
  assert.equal(env.flashCalls[0][0], '#dc2626');
});

test('universal voteReturnToLobby works across games (coup & codenames)', (t) => {
  const { createRoomManager, GAME_TYPES } = require('../game/roomManager');
  const mgr = createRoomManager(() => {});
  const room = mgr.createRoom('RLB01');
  t.after(() => mgr.destroyRoom(room));

  const p1 = mgr.addPlayer(room, 'An', 's1').player;
  const p2 = mgr.addPlayer(room, 'Binh', 's2').player;
  const p3 = mgr.addPlayer(room, 'Chi', 's3').player;
  const p4 = mgr.addPlayer(room, 'Dung', 's4').player;

  // Test in Coup first
  assert.equal(mgr.selectGame(room, p1.id, GAME_TYPES.COUP).ok, true);
  assert.equal(mgr.startGame(room, p1.id).ok, true);
  assert.notEqual(room.phase, 'LOBBY');

  // Cannot propose in lobby later, partial vote stays in game
  const v1 = mgr.voteReturnToLobby(room, p2.id, true);
  assert.equal(v1.ok, true);
  assert.equal(v1.returnedToLobby, false);
  const stForP1 = mgr.sanitizeStateForPlayer(room, p1.id);
  assert.equal(stForP1.returnLobbyVote.active, true);
  assert.equal(stForP1.returnLobbyVote.yesCount, 1);
  assert.equal(stForP1.returnLobbyVote.totalCount, 4);
  assert.equal(stForP1.returnLobbyVote.myVoted, false);
  assert.equal(mgr.sanitizeStateForPlayer(room, p2.id).returnLobbyVote.myVoted, true);

  // Rejecting cancels the vote
  const rej = mgr.voteReturnToLobby(room, p3.id, false);
  assert.equal(rej.ok, true);
  assert.equal(rej.cancelled, true);
  assert.equal(mgr.sanitizeStateForPlayer(room, p1.id).returnLobbyVote, null);

  // Unanimous agreement returns to LOBBY even when non-host casts final vote
  mgr.voteReturnToLobby(room, p1.id, true);
  mgr.voteReturnToLobby(room, p2.id, true);
  mgr.voteReturnToLobby(room, p3.id, true);
  const finalCoup = mgr.voteReturnToLobby(room, p4.id, true);
  assert.equal(finalCoup.ok, true);
  assert.equal(finalCoup.returnedToLobby, true);
  assert.equal(room.phase, 'LOBBY');

  // Test in Codenames too
  assert.equal(mgr.selectGame(room, p1.id, GAME_TYPES.CODENAMES).ok, true);
  assert.equal(mgr.startGame(room, p1.id).ok, true);
  assert.notEqual(room.phase, 'LOBBY');
  mgr.voteReturnToLobby(room, p1.id, true);
  mgr.voteReturnToLobby(room, p2.id, true);
  mgr.voteReturnToLobby(room, p3.id, true);
  const finalCn = mgr.voteReturnToLobby(room, p4.id, true);
  assert.equal(finalCn.ok, true);
  assert.equal(finalCn.returnedToLobby, true);
  assert.equal(room.phase, 'LOBBY');
});

test('public/index.html & server.js wire universal return-to-lobby button and Socket.IO event', () => {
  const html = fs.readFileSync(path.join(rootDir, 'public/index.html'), 'utf8');
  assert.ok(html.includes('id="btn-universal-return-lobby"'));
  assert.ok(html.includes('id="return-lobby-banner"'));

  const serverSrc = fs.readFileSync(path.join(rootDir, 'server.js'), 'utf8');
  assert.ok(serverSrc.includes("socket.on('game:voteReturnLobby'"));
  assert.ok(serverSrc.includes('engine.voteReturnToLobby'));

  const clientSrc = fs.readFileSync(path.join(rootDir, 'public/client.js'), 'utf8');
  assert.ok(clientSrc.includes("emitAck('game:voteReturnLobby'"));
  assert.ok(clientSrc.includes('renderReturnLobbyUI'));
});

