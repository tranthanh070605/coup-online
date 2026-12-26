'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { ANIMALS, ANIMALS_BY_ID } = require('../game/animalGuess/animals');
const { FRUITS, FRUITS_BY_ID } = require('../game/animalGuess/fruits');
const {
  AG_PHASES,
  TURNS_PER_ROUND,
  QUESTION_MAX_LEN,
  TOPIC_LABELS,
  FRUIT_QUICK_QUESTIONS,
  starsForCorrectGuess,
} = require('../game/animalGuess/rules');
const { AnimalGuessGame } = require('../game/games/animalGuess');
const { createGameRegistry } = require('../game/registry');
const { createAppServer } = require('../server');

function makeRoom(playerCount = 3, gameType = 'animal-guess') {
  const players = [];
  for (let i = 1; i <= playerCount; i += 1) {
    players.push({
      id: `p${i}`,
      name: `Bạn ${i}`,
      avatarId: `av${i}`,
      connected: true,
      alive: true,
    });
  }
  return {
    code: 'TESTAG',
    hostId: 'p1',
    gameType,
    phase: 'LOBBY',
    players,
    logs: [],
  };
}

function makeGame(timersOverride = {}) {
  let stateChanges = 0;
  const game = new AnimalGuessGame(() => {
    stateChanges += 1;
  }, {
    askMs: 5000,
    answerMs: 5000,
    guessMs: 5000,
    roundEndMs: 50,
    ...timersOverride,
  });
  return { game, getChanges: () => stateChanges };
}

test('catalog: unique kebab-case ids, non-empty Vietnamese names, >=150 real & >=45 mythical', () => {
  const ids = new Set();
  let realCount = 0;
  let mythCount = 0;
  const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

  for (const a of ANIMALS) {
    assert.match(a.id, idPattern, `Invalid id: ${a.id}`);
    assert.equal(ids.has(a.id), false, `Duplicate id: ${a.id}`);
    ids.add(a.id);
    assert.ok(typeof a.name === 'string' && a.name.trim().length > 0, `Empty name for ${a.id}`);
    assert.ok(typeof a.emoji === 'string' && a.emoji.trim().length > 0, `Empty emoji for ${a.id}`);
    if (a.mythical) mythCount += 1;
    else realCount += 1;
  }

  assert.ok(realCount >= 150, `Expected >=150 real animals, got ${realCount}`);
  assert.ok(mythCount >= 45, `Expected >=45 mythical creatures, got ${mythCount}`);
  assert.equal(ANIMALS_BY_ID.size, ANIMALS.length);

  // Validate any existing .webp sticker files
  const assetsDir = path.join(__dirname, '..', 'public', 'assets', 'animal-guess');
  if (fs.existsSync(assetsDir)) {
    const files = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.webp'));
    for (const f of files) {
      const buf = fs.readFileSync(path.join(assetsDir, f));
      assert.ok(buf.length >= 12, `WebP file too small: ${f}`);
      assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF', `Bad RIFF header: ${f}`);
      assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP', `Bad WEBP signature: ${f}`);
    }
  }
});

test('registry registers animal-guess and exposes its events', () => {
  const reg = createGameRegistry(() => {});
  assert.equal(reg.has('animal-guess'), true);
  const g = reg.get('animal-guess');
  assert.equal(g.name, 'Đoán Con Vật');
  assert.equal(g.minPlayers, 2);
  assert.equal(g.maxPlayers, 12);
  const evs = reg.getRegisteredEvents();
  for (const e of ['ag:ask', 'ag:answer', 'ag:guess', 'ag:skip']) {
    assert.ok(evs.includes(e), `Missing event ${e}`);
  }
});

test('assignment: distinct animals, all present on board, viewer never sees own animal before reveal', () => {
  const { game } = makeGame();
  const room = makeRoom(6);
  game.initRoom(room);
  assert.equal(game.updateConfig(room, 'p1', { rounds: 1, boardSize: 24, askSeconds: 45 }).ok, true);
  assert.equal(game.startGame(room, 'p1').ok, true);

  const boardIds = new Set(room.ag.board.map((b) => b.id));
  assert.equal(boardIds.size, 24);

  const assigned = Object.values(room.ag.byPlayer).map((x) => x.animalId);
  assert.equal(new Set(assigned).size, 6);
  for (const id of assigned) {
    assert.equal(boardIds.has(id), true);
  }

  for (const p of room.players) {
    const s = game.sanitizeStateForPlayer(room, p.id);
    assert.equal(typeof s.serverNow, 'number');
    assert.equal(typeof s.timerEndsAt, 'number');
    const me = s.players.find((x) => x.id === p.id);
    assert.equal(me.animalId, null, `Viewer ${p.id} must NOT see own animalId`);
    assert.equal(me.animal, null, `Viewer ${p.id} must NOT see own animal`);
    for (const other of s.players) {
      if (other.id !== p.id) {
        assert.ok(other.animalId, `Viewer ${p.id} should see ${other.id}'s animalId`);
        assert.ok(other.animal && other.animal.name);
      }
    }
  }

  game.destroyRoom(room);
});

test('scoring formula: 3/2/1 + first-turn bonus +1', () => {
  assert.equal(starsForCorrectGuess(0, 1), 4);
  assert.equal(starsForCorrectGuess(0, 2), 3);
  assert.equal(starsForCorrectGuess(1, 1), 3);
  assert.equal(starsForCorrectGuess(1, 2), 2);
  assert.equal(starsForCorrectGuess(2, 1), 2);
  assert.equal(starsForCorrectGuess(2, 2), 1);
  assert.equal(starsForCorrectGuess(5, 2), 1);
});

test('turn flow: ask validation, asker cannot answer, early advance, correct/wrong guess, 2-turn limit, round & game over', async () => {
  const { game } = makeGame({ roundEndMs: 25 });
  const room = makeRoom(3);
  game.initRoom(room);
  game.updateConfig(room, 'p1', { rounds: 1, boardSize: 16, askSeconds: 60 });
  game.startGame(room, 'p1');

  const asker1 = room.ag.turnOrder[room.ag.currentTurnIndex];
  const others1 = room.players.map((p) => p.id).filter((id) => id !== asker1);

  // Empty question rejected
  assert.equal(game.handleEvent(room, asker1, 'ag:ask', { text: '   ' }).ok, false);
  // Long question trimmed to 80 chars
  const longQ = 'A'.repeat(120);
  const askRes = game.handleEvent(room, asker1, 'ag:ask', { text: longQ });
  assert.equal(askRes.ok, true);
  assert.equal(room.ag.currentQuestion.text.length, QUESTION_MAX_LEN);
  assert.equal(room.ag.phase, AG_PHASES.ANSWER);

  // Asker cannot answer own question
  assert.equal(game.handleEvent(room, asker1, 'ag:answer', { value: 'yes' }).ok, false);

  // Others answer -> auto-advance to GUESS
  assert.equal(game.handleEvent(room, others1[0], 'ag:answer', { value: 'yes' }).ok, true);
  assert.equal(room.ag.phase, AG_PHASES.ANSWER);
  assert.equal(game.handleEvent(room, others1[1], 'ag:answer', { value: 'no' }).ok, true);
  assert.equal(room.ag.phase, AG_PHASES.GUESS);

  // Asker1 guesses correctly on turn 1 -> 3 + 1 = 4 stars, revealed to self
  const target1 = room.ag.byPlayer[asker1].animalId;
  const g1 = game.handleEvent(room, asker1, 'ag:guess', { tileId: target1 });
  assert.equal(g1.ok, true);
  assert.equal(g1.correct, true);
  assert.equal(room.ag.totalScores[asker1], 4);
  const s1 = game.sanitizeStateForPlayer(room, asker1);
  assert.equal(s1.players.find((p) => p.id === asker1).animalId, target1);

  // Next asker2 guesses WRONG -> no penalty
  const asker2 = room.ag.turnOrder[room.ag.currentTurnIndex];
  assert.notEqual(asker2, asker1);
  const wrongTile = room.ag.board.find((b) => b.id !== room.ag.byPlayer[asker2].animalId).id;
  const others2 = room.players.map((p) => p.id).filter((id) => id !== asker2);
  game.handleEvent(room, asker2, 'ag:ask', { text: 'Có cánh?' });
  others2.forEach((id) => game.handleEvent(room, id, 'ag:answer', { value: 'unsure' }));
  const g2 = game.handleEvent(room, asker2, 'ag:guess', { tileId: wrongTile });
  assert.equal(g2.ok, true);
  assert.equal(g2.correct, false);
  assert.equal(room.ag.totalScores[asker2], 0);
  assert.equal(room.ag.byPlayer[asker2].turnsUsed, 1);

  // Play remaining turns for asker3 (skip twice) and asker2 (skip once) to end round
  for (let guard = 0; guard < 6 && room.ag.phase !== AG_PHASES.ROUND_END; guard += 1) {
    const cur = room.ag.turnOrder[room.ag.currentTurnIndex];
    assert.notEqual(cur, asker1, 'Finished player must be skipped');
    const os = room.players.map((p) => p.id).filter((id) => id !== cur);
    game.handleEvent(room, cur, 'ag:ask', { text: 'Sống dưới nước?' });
    os.forEach((id) => game.handleEvent(room, id, 'ag:answer', { value: 'yes' }));
    game.handleEvent(room, cur, 'ag:skip', {});
  }

  assert.equal(room.ag.phase, AG_PHASES.ROUND_END);
  // At ROUND_END all cards revealed
  for (const p of room.players) {
    const sr = game.sanitizeStateForPlayer(room, p.id);
    assert.ok(sr.players.find((x) => x.id === p.id).animalId);
  }

  // Wait for roundEndMs -> GAME_OVER
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(room.ag.phase, AG_PHASES.GAME_OVER);
  assert.equal(room.phase, 'GAME_OVER');
  game.destroyRoom(room);
});

test('ASK timeout costs a turn and advances turn', async () => {
  let resolveTimeout;
  const timedOut = new Promise((r) => { resolveTimeout = r; });
  let fired = 0;
  const game = new AnimalGuessGame(() => {
    fired += 1;
    if (fired === 2) resolveTimeout();
  }, { askMs: 30, answerMs: 5000, guessMs: 5000, roundEndMs: 5000 });
  const room = makeRoom(2);
  game.initRoom(room);
  game.startGame(room, 'p1');
  const firstAsker = room.ag.turnOrder[room.ag.currentTurnIndex];

  const keepAlive = setTimeout(() => {}, 250);
  await timedOut;
  clearTimeout(keepAlive);
  assert.equal(room.ag.byPlayer[firstAsker].turnsUsed, 1);
  assert.equal(room.ag.phase, AG_PHASES.ASK);
  const nextAsker = room.ag.turnOrder[room.ag.currentTurnIndex];
  assert.notEqual(nextAsker, firstAsker);
  game.destroyRoom(room);
});

test('frontend plugin contract matches client.js: init(ctx), renderLobby(state, isHost), renderGame(state) emits Ask/Chip/Answer/Guess/Skip', async () => {
  let registered = null;
  const elements = new Map();
  const makeMockEl = (id = '') => {
    const listeners = {};
    const children = [];
    const el = {
      id,
      innerHTML: '',
      textContent: '',
      dataset: {},
      value: '',
      disabled: false,
      style: {},
      classList: {
        add() {},
        remove() {},
        toggle() {},
      },
      addEventListener(ev, fn) {
        listeners[ev] = listeners[ev] || [];
        listeners[ev].push(fn);
      },
      async trigger(ev, eventObj = {}) {
        const list = listeners[ev] || [];
        for (const fn of list) {
          await fn(eventObj);
        }
      },
      getAttribute(name) {
        return el.attrs ? el.attrs[name] || null : null;
      },
      querySelector(sel) {
        if (children.length === 0) return makeMockEl(sel);
        return children.find((c) => c._match && c._match(sel)) || null;
      },
      querySelectorAll(sel) {
        return children.filter((c) => c._match && c._match(sel));
      },
      _setChildren(list) {
        children.length = 0;
        children.push(...list);
      },
    };
    return el;
  };

  const getOrMake = (id) => {
    if (!elements.has(id)) elements.set(id, makeMockEl(id));
    return elements.get(id);
  };

  const sandbox = {
    window: {
      GameRegistry: {
        register(def) { registered = def; },
      },
      AnimalGuess3D: null,
    },
    document: {
      getElementById(id) { return getOrMake(id); },
      querySelector() { return null; },
    },
    localStorage: { getItem: () => '2d', setItem: () => {} },
    sessionStorage: { getItem: () => '[]', setItem: () => {} },
    navigator: {},
    Date,
    setTimeout,
    clearTimeout,
    console,
  };

  const code = fs.readFileSync(path.join(__dirname, '..', 'public', 'games', 'animalGuess.js'), 'utf8');
  vm.runInNewContext(code, sandbox);

  assert.ok(registered, 'Plugin should register itself');
  assert.equal(registered.id, 'animal-guess');
  assert.equal(registered.rulesContentId, 'rules-content-animal-guess');
  assert.equal(typeof registered.init, 'function');
  assert.equal(typeof registered.onLeaveView, 'function');
  assert.equal(typeof registered.onStateChange, 'function');

  // Wire pluginCtx ONLY through init(ctx), exactly like public/client.js!
  const gameEvents = [];
  const ackEvents = [];
  const toasts = [];
  registered.init({
    getState: () => null,
    emitGameEvent: async (event, payload) => {
      gameEvents.push({ event, payload: JSON.parse(JSON.stringify(payload)) });
      return { ok: true };
    },
    emitAck: async (event, payload) => {
      ackEvents.push({ event, payload: JSON.parse(JSON.stringify(payload)) });
      return { ok: true };
    },
    showToast: (msg, isErr) => toasts.push({ msg, isErr }),
  });

  // getStartStatus contract
  assert.equal(registered.getStartStatus({ players: [{ id: 'p1' }] }, true).canStart, false);
  assert.equal(registered.getStartStatus({ players: [{ id: 'p1' }, { id: 'p2' }] }, false).canStart, false);
  assert.equal(registered.getStartStatus({ players: [{ id: 'p1' }, { id: 'p2' }] }, true).canStart, true);

  // renderLobby(state, isHost) — 2 args matching client.js!
  const roundsSel = makeMockEl('ag-cfg-rounds');
  roundsSel.value = '5';
  roundsSel._match = (s) => s === '#ag-cfg-rounds';
  const topicSel = makeMockEl('ag-cfg-topic');
  topicSel.value = 'fruits';
  topicSel._match = (s) => s === '#ag-cfg-topic';
  const lobbyBox = getOrMake('lobby-config-animal-guess');
  lobbyBox._setChildren([roundsSel, topicSel]);

  registered.renderLobby(
    { hostId: 'p1', myPlayerId: 'p1', config: { topic: 'animals', rounds: 3, boardSize: 24, askSeconds: 60 } },
    true,
  );
  await roundsSel.trigger('change');
  await topicSel.trigger('change');
  assert.deepEqual(ackEvents, [
    { event: 'lobby:updateConfig', payload: { rounds: 5 } },
    { event: 'lobby:updateConfig', payload: { topic: 'fruits' } },
  ]);

  // renderGame(state) — 1 arg matching client.js! Test ASK input + Send button + Chip
  const askInput = makeMockEl('ag-ask-input');
  askInput.value = 'Có cánh không?';
  askInput._match = (s) => s === '#ag-ask-input';
  const askSend = makeMockEl('ag-ask-send');
  askSend._match = (s) => s === '#ag-ask-send';
  const quickChip = makeMockEl('chip');
  quickChip.attrs = { 'data-q': 'Sống dưới nước?' };
  quickChip._match = (s) => s === '.ag-chip';
  const actionPanel = getOrMake('ag-action-panel');
  actionPanel._setChildren([askInput, askSend, quickChip]);

  const baseState = {
    code: 'ABC',
    phase: 'ASK',
    round: 1,
    totalRounds: 3,
    topic: 'animals',
    topicLabel: 'Động vật & Thần thoại',
    askerId: 'p1',
    myPlayerId: 'p1',
    board: [{ id: 'dog', name: 'Chó', emoji: '🐶', mythical: false }],
    players: [
      { id: 'p1', name: 'A', isSelf: true, totalStars: 0, turnsUsed: 0, maxTurns: 2, animal: null },
      { id: 'p2', name: 'B', isSelf: false, totalStars: 0, turnsUsed: 0, maxTurns: 2, animal: { id: 'cat', name: 'Mèo', emoji: '🐱' } },
    ],
    quickQuestions: ['Sống dưới nước?'],
    timerEndsAt: Date.now() + 30000,
    serverNow: Date.now(),
    fxEvents: [],
  };

  registered.renderGame(baseState);
  await askSend.trigger('click');
  await quickChip.trigger('click');
  assert.deepEqual(gameEvents[0], { event: 'ag:ask', payload: { text: 'Có cánh không?' } });
  assert.deepEqual(gameEvents[1], { event: 'ag:ask', payload: { text: 'Sống dưới nước?' } });

  // Test ANSWER phase button
  const yesBtn = makeMockEl('yes');
  yesBtn.attrs = { 'data-ans': 'yes' };
  yesBtn._match = (s) => s === '[data-ans]';
  actionPanel._setChildren([yesBtn]);
  registered.renderGame({ ...baseState, phase: 'ANSWER', askerId: 'p2', currentQuestion: { text: 'Có cánh?' } });
  await yesBtn.trigger('click');
  assert.deepEqual(gameEvents[2], { event: 'ag:answer', payload: { value: 'yes' } });

  // Test GUESS phase tile click & skip button
  const tileEl = makeMockEl('tile');
  tileEl.attrs = { 'data-tile-id': 'dog' };
  tileEl._match = (s) => s === '.ag-tile';
  getOrMake('ag-board-grid')._setChildren([tileEl]);
  const skipBtn = makeMockEl('skip');
  skipBtn._match = (s) => s === '#ag-skip-btn';
  actionPanel._setChildren([skipBtn]);
  registered.renderGame({ ...baseState, phase: 'GUESS', askerId: 'p1' });
  await tileEl.trigger('click');
  await skipBtn.trigger('click');
  assert.deepEqual(gameEvents[3], { event: 'ag:guess', payload: { tileId: 'dog' } });
  assert.deepEqual(gameEvents[4], { event: 'ag:skip', payload: {} });

  assert.doesNotThrow(() => registered.updateTimers(baseState));
});

test('room3dScene, room3dCharacters & animalGuess3d use real headGroup rig & POV default', () => {
  const sceneSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'games', 'room3dScene.js'), 'utf8');
  assert.ok(sceneSrc.includes("mode === 'animal-guess'"));
  assert.ok(sceneSrc.includes("'animal-guess': '#9333ea'"));
  assert.ok(sceneSrc.includes("this.tableMode === 'animal-guess'"));
  assert.ok(sceneSrc.includes('agForeheadCard'));

  const charSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'games', 'room3dCharacters.js'), 'utf8');
  assert.ok(charSrc.includes("activeReaction === 'nod'"));
  assert.ok(charSrc.includes("activeReaction === 'shake'"));

  const ag3dSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'games', 'animalGuess3d.js'), 'utf8');
  assert.ok(ag3dSrc.includes('tr.charObj.rig.headGroup'), 'Must attach forehead cards to headGroup');
  assert.equal(ag3dSrc.includes('tr.position'), false, 'Must NOT read nonexistent tr.position');
  assert.ok(ag3dSrc.includes("defaultCameraMode === 'overview' ? 'overview' : 'pov'"));
  assert.ok(ag3dSrc.includes('createWoodenRack'));
  assert.ok(ag3dSrc.includes('createStarMedallion'));
});

test('end-to-end Socket.IO: create room, select animal-guess, ask -> answer -> guess updates state', async (t) => {
  const srv = createAppServer({});
  const sockets = new Set();
  t.after(async () => {
    for (const ws of sockets) { try { ws.close(); } catch {} }
    await srv.close();
    await new Promise((r) => srv.httpServer.close(() => r()));
  });
  await new Promise((r) => srv.httpServer.listen(0, '127.0.0.1', r));
  const { port } = srv.httpServer.address();
  const wsUrl = `ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`;

  const connect = () => new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    sockets.add(ws);
    let nextId = 1;
    const pending = new Map();
    const states = [];
    const timer = setTimeout(() => reject(new Error('WS timeout')), 4000);
    ws.addEventListener('error', reject);
    ws.addEventListener('message', (ev) => {
      const msg = String(ev.data || '');
      if (msg.startsWith('0')) ws.send('40');
      else if (msg === '2') ws.send('3');
      else if (msg.startsWith('40')) {
        clearTimeout(timer);
        resolve({
          states,
          emitAck: (name, payload = {}) => new Promise((res, rej) => {
            const id = nextId++;
            const tk = setTimeout(() => rej(new Error(`Ack timeout ${name}`)), 4000);
            pending.set(id, (d) => { clearTimeout(tk); res(d); });
            ws.send(`42${id}${JSON.stringify([name, payload])}`);
          }),
        });
      } else if (msg.startsWith('43')) {
        const m = /^43(\d+)(.*)$/.exec(msg);
        if (m && pending.has(Number(m[1]))) {
          const cb = pending.get(Number(m[1]));
          pending.delete(Number(m[1]));
          cb(JSON.parse(m[2] || '[]')[0]);
        }
      } else if (msg.startsWith('42')) {
        const m = /^42\d*(\[.*\])$/.exec(msg);
        if (m) {
          const [evName, payload] = JSON.parse(m[1]);
          if (evName === 'game:state') states.push(payload);
        }
      }
    });
  });

  const c1 = await connect();
  const c2 = await connect();
  const created = await c1.emitAck('room:create', { name: 'Host' });
  assert.equal(created.ok, true);
  const code = created.roomCode || created.code;
  assert.ok(code, 'room:create should return roomCode');

  const joined = await c2.emitAck('room:join', { name: 'Guest', roomCode: code });
  assert.equal(joined.ok, true);

  assert.equal((await c1.emitAck('lobby:selectGame', { gameType: 'animal-guess' })).ok, true);
  assert.equal((await c1.emitAck('lobby:updateConfig', { rounds: 1, boardSize: 16, askSeconds: 60 })).ok, true);
  assert.equal((await c1.emitAck('game:start', {})).ok, true);

  await new Promise((r) => setTimeout(r, 80));
  const latest1 = c1.states[c1.states.length - 1];
  const latest2 = c2.states[c2.states.length - 1];
  assert.equal(latest1.gameType, 'animal-guess');
  assert.equal(latest1.phase, 'ASK');

  const askerIsC1 = latest1.askerId === latest1.myPlayerId;
  const askerClient = askerIsC1 ? c1 : c2;
  const answerClient = askerIsC1 ? c2 : c1;
  const targetAnimalId = (askerIsC1 ? latest2 : latest1).players.find((p) => !p.isSelf).animalId;
  assert.ok(targetAnimalId);

  const askAck = await askerClient.emitAck('game:event', { event: 'ag:ask', payload: { text: 'Có lông không?' } });
  assert.equal(askAck.ok, true);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(askerClient.states[askerClient.states.length - 1].phase, 'ANSWER');

  const ansAck = await answerClient.emitAck('game:event', { event: 'ag:answer', payload: { value: 'yes' } });
  assert.equal(ansAck.ok, true);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(askerClient.states[askerClient.states.length - 1].phase, 'GUESS');

  const guessAck = await askerClient.emitAck('game:event', { event: 'ag:guess', payload: { tileId: targetAnimalId } });
  assert.equal(guessAck.ok, true);
  assert.equal(guessAck.correct, true);
});

test('fruits catalog: 200 items (100 fruits + 100 veg), unique fruit- ids, no overlap with animals, all 40 Fluent 3D webps valid', () => {
  assert.equal(FRUITS.length, 200, `Expected 200 fruits/produce, got ${FRUITS.length}`);
  assert.equal(FRUITS_BY_ID.size, FRUITS.length);
  const assetsDir = path.join(__dirname, '..', 'public', 'assets', 'animal-guess');
  const ids = new Set();
  let fluentCount = 0;
  let fruitCat = 0;
  let vegCat = 0;

  for (const f of FRUITS) {
    assert.ok(f.id.startsWith('fruit-'), `Fruit id must start with fruit-: ${f.id}`);
    assert.equal(ids.has(f.id), false, `Duplicate fruit id: ${f.id}`);
    assert.equal(ANIMALS_BY_ID.has(f.id), false, `Overlap with animals: ${f.id}`);
    ids.add(f.id);
    assert.ok(typeof f.name === 'string' && f.name.trim().length > 0);
    if (f.category === 'fruit') fruitCat += 1;
    else if (f.category === 'veg') vegCat += 1;
    if (f.fluentDir) {
      fluentCount += 1;
      const wp = path.join(assetsDir, `${f.id}.webp`);
      assert.equal(fs.existsSync(wp), true, `Missing Fluent 3D webp: ${f.id}.webp`);
      const buf = fs.readFileSync(wp);
      assert.ok(buf.length >= 12);
      assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
      assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP');
    }
  }
  assert.equal(fruitCat, 100);
  assert.equal(vegCat, 100);
  assert.equal(fluentCount, 40);
});

test('fruits topic gameplay: distinct random assignments, fruit quick questions, topicLabel, sanitize privacy', () => {
  const { game } = makeGame();
  const room = makeRoom(4);
  game.initRoom(room);
  assert.equal(game.updateConfig(room, 'p1', { topic: 'fruits', rounds: 1, boardSize: 24, askSeconds: 60 }).ok, true);
  assert.equal(game.startGame(room, 'p1').ok, true);

  const boardIds = new Set(room.ag.board.map((b) => b.id));
  assert.equal(boardIds.size, 24);
  for (const id of boardIds) {
    assert.ok(id.startsWith('fruit-'), `Expected fruit id on board, got ${id}`);
  }

  const assigned = Object.values(room.ag.byPlayer).map((x) => x.animalId);
  assert.equal(new Set(assigned).size, 4);

  const s = game.sanitizeStateForPlayer(room, 'p1');
  assert.equal(s.topic, 'fruits');
  assert.equal(s.topicLabel, TOPIC_LABELS.fruits);
  assert.deepEqual(s.quickQuestions, FRUIT_QUICK_QUESTIONS);
  const me = s.players.find((p) => p.id === 'p1');
  assert.equal(me.animalId, null);
  assert.equal(me.animal, null);
  const other = s.players.find((p) => p.id === 'p2');
  assert.ok(other.animalId && other.animalId.startsWith('fruit-'));
  assert.ok(other.animal && other.animal.name);

  game.destroyRoom(room);
});
