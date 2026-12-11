'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGameEngine } = require('../game/engine');
const { PHASES } = require('../game/rules');

const LONG_TIMERS = {
  FIRST_PLAYER_PICK: 60000,
  FIRST_PLAYER_RESULT: 60000,
  WAITING_ACTION: 60000,
  REACTION_CHALLENGE: 60000,
  REACTION_BLOCK: 60000,
  RESOLVE_CARD: 60000,
};

function setupStartedRoom(t, playerNames, { reformation = false } = {}) {
  const engine = createGameEngine(() => {}, LONG_TIMERS);
  const room = engine.createRoom('TEST1');
  t.after(() => engine.destroyRoom(room));

  const players = playerNames.map((name, idx) => {
    const res = engine.addPlayer(room, name, `sock-${idx}`);
    assert.equal(res.ok, true);
    return res.player;
  });

  const cfgRes = engine.updateConfig(room, players[0].id, { reformation });
  assert.equal(cfgRes.ok, true);

  const startRes = engine.startGame(room, players[0].id);
  assert.equal(startRes.ok, true);
  assert.equal(room.phase, PHASES.FIRST_PLAYER_PICK);

  players.forEach((p, idx) => {
    const pickRes = engine.handleFirstPlayerPick(room, p.id, idx % 10);
    assert.equal(pickRes.ok, true);
  });
  assert.equal(room.phase, PHASES.FIRST_PLAYER_RESULT);
  assert.equal(engine.handleFirstPlayerSkipResult(room, players[0].id).ok, true);
  assert.equal(room.phase, PHASES.WAITING_ACTION);

  room.currentTurnIndex = 0;
  return { engine, room, players };
}

function setHand(player, roles, coins = 2) {
  player.coins = coins;
  player.cards = roles.map((item) =>
    typeof item === 'string' ? { role: item, revealed: false } : { ...item },
  );
  player.alive = player.cards.some((c) => !c.revealed);
}

test('1. ASSASSINATE: 2-card target challenges real Assassin (2-player) -> immediate double kill & game over', (t) => {
  const { engine, room, players } = setupStartedRoom(t, ['Alice', 'Bob']);
  const [A, B] = players;
  setHand(A, ['ASSASSIN', 'DUKE'], 3);
  setHand(B, ['CONTESSA', 'CAPTAIN'], 2);

  const actRes = engine.handleAction(room, A.id, 'ASSASSINATE', B.id);
  assert.equal(actRes.ok, true);
  assert.equal(room.phase, PHASES.REACTION_CHALLENGE);
  assert.equal(A.coins, 0);

  const chalRes = engine.handleChallenge(room, B.id);
  assert.equal(chalRes.ok, true);
  assert.equal(room.phase, PHASES.GAME_OVER);
  assert.equal(room.winnerId, A.id);
  assert.equal(B.alive, false);
  assert.equal(B.cards.every((c) => c.revealed), true);
  assert.equal(A.coins, 0);
});

test('2. ASSASSINATE: 2-card target challenges real Assassin (3-player) -> immediate double kill, turn advances to C', (t) => {
  const { engine, room, players } = setupStartedRoom(t, ['Alice', 'Bob', 'Charlie']);
  const [A, B, C] = players;
  setHand(A, ['ASSASSIN', 'DUKE'], 3);
  setHand(B, ['CONTESSA', 'CAPTAIN'], 2);
  setHand(C, ['DUKE', 'AMBASSADOR'], 2);

  assert.equal(engine.handleAction(room, A.id, 'ASSASSINATE', B.id).ok, true);
  const chalRes = engine.handleChallenge(room, B.id);
  assert.equal(chalRes.ok, true);

  assert.equal(B.alive, false);
  assert.equal(B.cards.every((c) => c.revealed), true);
  assert.equal(room.phase, PHASES.WAITING_ACTION);
  assert.equal(room.players[room.currentTurnIndex].id, C.id);
});

test('3. ASSASSINATE: 1-card target challenges real Assassin (3-player) -> dies from challenge without redundant assassination log', (t) => {
  const { engine, room, players } = setupStartedRoom(t, ['Alice', 'Bob', 'Charlie']);
  const [A, B, C] = players;
  setHand(A, ['ASSASSIN', 'DUKE'], 3);
  setHand(B, [{ role: 'DUKE', revealed: true }, { role: 'CONTESSA', revealed: false }], 2);
  setHand(C, ['DUKE', 'AMBASSADOR'], 2);

  assert.equal(engine.handleAction(room, A.id, 'ASSASSINATE', B.id).ok, true);
  const chalRes = engine.handleChallenge(room, B.id);
  assert.equal(chalRes.ok, true);

  assert.equal(B.alive, false);
  assert.equal(B.cards.every((c) => c.revealed), true);
  assert.equal(room.phase, PHASES.WAITING_ACTION);
  assert.equal(room.players[room.currentTurnIndex].id, C.id);
  assert.equal(
    room.logs.some((l) => l.text.includes('ám sát Bob')),
    false,
  );
});

test('4. ASSASSINATE: target passes challenge (believes Assassin), then blocks with Contessa', (t) => {
  const { engine, room, players } = setupStartedRoom(t, ['Alice', 'Bob']);
  const [A, B] = players;
  setHand(A, ['ASSASSIN', 'DUKE'], 3);
  setHand(B, ['CONTESSA', 'CAPTAIN'], 2);

  assert.equal(engine.handleAction(room, A.id, 'ASSASSINATE', B.id).ok, true);
  assert.equal(engine.handlePass(room, B.id).ok, true);

  assert.equal(room.phase, PHASES.REACTION_BLOCK);
  assert.deepEqual(room.pending.eligibleIds, [B.id]);

  assert.equal(engine.handleBlock(room, B.id, 'CONTESSA').ok, true);
  assert.equal(room.phase, PHASES.REACTION_CHALLENGE);
  assert.equal(engine.handlePass(room, A.id).ok, true);

  assert.equal(B.alive, true);
  assert.equal(B.cards.filter((c) => !c.revealed).length, 2);
  assert.equal(A.coins, 0);
  assert.equal(room.phase, PHASES.WAITING_ACTION);
  assert.equal(room.players[room.currentTurnIndex].id, B.id);
});

test('5. ASSASSINATE: third player C challenges real Assassin targeting B -> B can still block with Contessa', (t) => {
  const { engine, room, players } = setupStartedRoom(t, ['Alice', 'Bob', 'Charlie']);
  const [A, B, C] = players;
  setHand(A, ['ASSASSIN', 'DUKE'], 3);
  setHand(B, ['CONTESSA', 'CAPTAIN'], 2);
  setHand(C, ['DUKE', 'AMBASSADOR'], 2);

  assert.equal(engine.handleAction(room, A.id, 'ASSASSINATE', B.id).ok, true);
  assert.equal(engine.handleChallenge(room, C.id).ok, true);
  assert.equal(room.phase, PHASES.RESOLVE_LOSE_CARD);
  assert.equal(room.pending.loseCard.playerId, C.id);

  assert.equal(engine.handleLoseCard(room, C.id, 0).ok, true);
  assert.equal(room.phase, PHASES.REACTION_BLOCK);
  assert.deepEqual(room.pending.eligibleIds, [B.id]);

  assert.equal(engine.handleBlock(room, B.id, 'CONTESSA').ok, true);
});

test('6. ASSASSINATE: 2-card target bluffs Contessa and is challenged (3-player) -> immediate double kill', (t) => {
  const { engine, room, players } = setupStartedRoom(t, ['Alice', 'Bob', 'Charlie']);
  const [A, B, C] = players;
  setHand(A, ['ASSASSIN', 'DUKE'], 3);
  setHand(B, ['DUKE', 'CAPTAIN'], 2);
  setHand(C, ['DUKE', 'AMBASSADOR'], 2);

  assert.equal(engine.handleAction(room, A.id, 'ASSASSINATE', B.id).ok, true);
  assert.equal(engine.handlePass(room, B.id).ok, true);
  assert.equal(engine.handlePass(room, C.id).ok, true);
  assert.equal(room.phase, PHASES.REACTION_BLOCK);

  assert.equal(engine.handleBlock(room, B.id, 'CONTESSA').ok, true);
  assert.equal(room.phase, PHASES.REACTION_CHALLENGE);
  assert.equal(engine.handleChallenge(room, A.id).ok, true);

  assert.equal(B.alive, false);
  assert.equal(B.cards.every((c) => c.revealed), true);
  assert.equal(room.phase, PHASES.WAITING_ACTION);
  assert.equal(room.players[room.currentTurnIndex].id, C.id);
});

test('7. STEAL: target challenges real Captain and loses (2-player) -> skips REACTION_BLOCK and steals directly', (t) => {
  const { engine, room, players } = setupStartedRoom(t, ['Alice', 'Bob']);
  const [A, B] = players;
  setHand(A, ['CAPTAIN', 'DUKE'], 2);
  setHand(B, ['CAPTAIN', 'DUKE'], 2);

  assert.equal(engine.handleAction(room, A.id, 'STEAL', B.id).ok, true);
  assert.equal(engine.handleChallenge(room, B.id).ok, true);
  assert.equal(room.phase, PHASES.RESOLVE_LOSE_CARD);
  assert.equal(room.pending.loseCard.playerId, B.id);

  assert.equal(engine.handleLoseCard(room, B.id, 1).ok, true);
  assert.equal(B.coins, 0);
  assert.equal(A.coins, 4);
  assert.equal(room.phase, PHASES.WAITING_ACTION);
  assert.equal(room.players[room.currentTurnIndex].id, B.id);
});

test('8. STEAL third-party challenge allows target block, and bluff Assassin refunds 3 coins', (t) => {
  // Part A: 3-player STEAL with third-party 1-card challenger losing
  const s1 = setupStartedRoom(t, ['Alice', 'Bob', 'Charlie']);
  const [A1, B1, C1] = s1.players;
  setHand(A1, ['CAPTAIN', 'DUKE'], 2);
  setHand(B1, ['AMBASSADOR', 'DUKE'], 2);
  setHand(C1, [{ role: 'DUKE', revealed: true }, { role: 'ASSASSIN', revealed: false }], 2);

  assert.equal(s1.engine.handleAction(s1.room, A1.id, 'STEAL', B1.id).ok, true);
  assert.equal(s1.engine.handleChallenge(s1.room, C1.id).ok, true);
  assert.equal(C1.alive, false);
  assert.equal(s1.room.phase, PHASES.REACTION_BLOCK);
  assert.deepEqual(s1.room.pending.eligibleIds, [B1.id]);
  assert.equal(s1.engine.handleBlock(s1.room, B1.id, 'AMBASSADOR').ok, true);

  // Part B: 2-player bluff Assassin challenged -> 3 coins refunded, actor loses 1 card
  const s2 = setupStartedRoom(t, ['Alice', 'Bob']);
  const [A2, B2] = s2.players;
  setHand(A2, ['DUKE', 'CAPTAIN'], 3);
  setHand(B2, ['CONTESSA', 'AMBASSADOR'], 2);

  assert.equal(s2.engine.handleAction(s2.room, A2.id, 'ASSASSINATE', B2.id).ok, true);
  assert.equal(A2.coins, 0);
  assert.equal(s2.engine.handleChallenge(s2.room, B2.id).ok, true);
  assert.equal(A2.coins, 3);
  assert.equal(s2.room.phase, PHASES.RESOLVE_LOSE_CARD);
  assert.equal(s2.room.pending.loseCard.playerId, A2.id);
  assert.equal(B2.cards.filter((c) => !c.revealed).length, 2);
});
