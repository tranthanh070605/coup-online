'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {
  UC_TOPICS,
  getTopicMetadata,
  getTotalPairCount,
  getCandidatePairs,
  pickWordPair,
  normalizeVietnamese,
} = require('../game/undercover/words');
const {
  UC_LIMITS,
  UC_ROLES,
  UC_CLUE_MODES,
  UC_DETECTIVE_MODES,
  UC_PHASES,
  UC_PHASE_DURATIONS_MS,
  getRecommendedRoleCounts,
  createDefaultUCConfig,
  validateUCConfig,
  isWordLeakedInClue,
  evaluateDetectiveGuess,
} = require('../game/undercover/rules');
const { createRoomManager } = require('../game/roomManager');

const FAST_UC_TIMERS = {
  UC_WORD_REVEAL: 60000,
  UC_CLUE_TURN: 60000,
  UC_CLUE_SIMUL: 60000,
  UC_VOTING: 60000,
  UC_DETECTIVE_GUESS: 60000,
  UC_DETECTIVE_JUDGE: 60000,
};

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function setupUndercoverRoom(t, names, options = {}) {
  const timersOverride = options.useDefaultTimers
    ? {}
    : { undercover: { ...FAST_UC_TIMERS, ...(options.timers || {}) } };
  const mgr = createRoomManager(() => {}, timersOverride);
  const room = mgr.createRoom('UC01');
  t.after(() => mgr.destroyRoom(room));

  const players = names.map((name, idx) => {
    const res = mgr.addPlayer(room, name, `sock-${idx}`);
    assert.equal(res.ok, true);
    return res.player;
  });

  const sel = mgr.selectGame(room, players[0].id, 'undercover');
  assert.equal(sel.ok, true);

  if (options.config) {
    const upd = mgr.updateConfig(room, players[0].id, options.config);
    assert.equal(upd.ok, true, upd.error);
  }

  return { mgr, room, players };
}

function getPlayersByRole(room) {
  const map = { CIVILIAN: [], SPY: [], DETECTIVE: [] };
  for (const p of room.players) {
    const role = room.uc.rolesById[p.id];
    map[role].push(p);
  }
  return map;
}

test('1. Word bank: 12 topics, >= 550 unique pairs, no duplicates, no repeat across games', () => {
  assert.equal(UC_TOPICS.length, 12);
  const meta = getTopicMetadata();
  assert.equal(meta.length, 12);
  const total = getTotalPairCount();
  assert.ok(total >= 550, `Expected >= 550 pairs, got ${total}`);

  const all = getCandidatePairs('all');
  assert.equal(all.length, total);

  const seen = new Set();
  for (const item of all) {
    assert.ok(item.wordA && item.wordB);
    assert.ok(item.detectiveWord && item.detectiveWord.trim().length > 0, `Missing detectiveWord for ${item.wordA} vs ${item.wordB}`);
    assert.notEqual(normalizeVietnamese(item.wordA), normalizeVietnamese(item.wordB));
    assert.notEqual(normalizeVietnamese(item.detectiveWord), normalizeVietnamese(item.wordA));
    assert.notEqual(normalizeVietnamese(item.detectiveWord), normalizeVietnamese(item.wordB));
    assert.equal(isWordLeakedInClue(item.detectiveWord, item.wordA), false, `detectiveWord "${item.detectiveWord}" leaked wordA "${item.wordA}"`);
    assert.equal(isWordLeakedInClue(item.detectiveWord, item.wordB), false, `detectiveWord "${item.detectiveWord}" leaked wordB "${item.wordB}"`);
    assert.equal(seen.has(item.pairKey), false, `Duplicate pair detected: ${item.wordA} vs ${item.wordB}`);
    seen.add(item.pairKey);
  }

  const foodOnly = getCandidatePairs(['food']);
  assert.ok(foodOnly.length >= 40);
  assert.ok(foodOnly.every((x) => x.topicId === 'food'));

  const multiTopic = getCandidatePairs(['food', 'tech']);
  assert.ok(multiTopic.some((x) => x.topicId === 'food'));
  assert.ok(multiTopic.some((x) => x.topicId === 'tech'));
  assert.ok(multiTopic.every((x) => x.topicId === 'food' || x.topicId === 'tech'));

  const used = new Set();
  const pickedKeys = new Set();
  for (let i = 0; i < foodOnly.length; i += 1) {
    const p = pickWordPair(['food'], used);
    assert.ok(p);
    assert.ok(p.detectiveWord);
    assert.equal(pickedKeys.has(p.pairKey), false);
    pickedKeys.add(p.pairKey);
    used.add(p.pairKey);
  }
  // Cycle resets cleanly once exhausted
  const nextRound = pickWordPair(['food'], used);
  assert.ok(nextRound);
});

test('2. Rules, default 45s timers, recommendations (3-10p) & config validation', () => {
  assert.equal(UC_LIMITS.MIN, 3);
  assert.equal(UC_LIMITS.MAX, 10);
  assert.equal(UC_PHASE_DURATIONS_MS.UC_CLUE_TURN, 45000);
  assert.equal(UC_PHASE_DURATIONS_MS.UC_CLUE_SIMUL, 45000);

  const def = createDefaultUCConfig();
  assert.equal(def.clueDurationSec, 45);
  assert.equal(def.clueMode, UC_CLUE_MODES.SEQUENTIAL);
  assert.equal(def.detectiveMode, UC_DETECTIVE_MODES.HINT);
  assert.deepEqual(def.topics, ['all']);

  for (let n = 3; n <= 10; n += 1) {
    const rec = getRecommendedRoleCounts(n);
    const val = validateUCConfig({ ...def, spies: rec.spies, detectives: rec.detectives }, n);
    assert.equal(val.ok, true, `Failed for ${n} players: ${val.error}`);
    assert.equal(val.civilians + val.spies + val.detectives, n);
  }

  assert.equal(validateUCConfig({ ...def, spies: 0, detectives: 0 }, 4).ok, false);
  assert.equal(validateUCConfig({ ...def, spies: 2, detectives: 1 }, 4).ok, false); // only 1 civilian
  assert.equal(validateUCConfig({ ...def, spies: 2, detectives: 0 }, 4).ok, false); // civ <= spy

  assert.equal(isWordLeakedInClue('món Phở Bò rất ngon', 'Phở bò'), true);
  assert.equal(isWordLeakedInClue('pho bo', 'Phở bò'), true);
  assert.equal(isWordLeakedInClue('ăn sáng nước dùng nóng', 'Phở bò'), false);

  assert.equal(evaluateDetectiveGuess('  ca phe sua  ', 'Cà phê sữa'), 'EXACT_MATCH');
  assert.equal(evaluateDetectiveGuess('   ', 'Cà phê sữa'), 'EMPTY');
  assert.equal(evaluateDetectiveGuess('bạc xỉu', 'Cà phê sữa'), 'NEEDS_JUDGE');
});

test('3. Privacy & Detective modes: hint (default) vs blank, simul hides clues, anti-leak & dead chat', (t) => {
  const { mgr, room, players } = setupUndercoverRoom(t, ['An', 'Binh', 'Chi', 'Dung', 'Em'], {
    config: { clueMode: 'simultaneous', spies: 1, detectives: 1 },
  });

  const startRes = mgr.startGame(room, players[0].id);
  assert.equal(startRes.ok, true);
  assert.equal(room.phase, UC_PHASES.UC_WORD_REVEAL);
  assert.equal(room.uc.detectiveMode, UC_DETECTIVE_MODES.HINT);
  assert.ok(room.uc.detectiveWord);

  const byRole = getPlayersByRole(room);
  assert.equal(byRole.CIVILIAN.length, 3);
  assert.equal(byRole.SPY.length, 1);
  assert.equal(byRole.DETECTIVE.length, 1);

  const civView = mgr.sanitizeStateForPlayer(room, byRole.CIVILIAN[0].id);
  const spyView = mgr.sanitizeStateForPlayer(room, byRole.SPY[0].id);
  const detView = mgr.sanitizeStateForPlayer(room, byRole.DETECTIVE[0].id);

  assert.equal(civView.myInfo.myRole, null);
  assert.equal(civView.myInfo.isDetective, false);
  assert.equal(civView.myInfo.myWord, room.uc.civilianWord);

  assert.equal(spyView.myInfo.myRole, null);
  assert.equal(spyView.myInfo.isDetective, false);
  assert.equal(spyView.myInfo.myWord, room.uc.spyWord);

  assert.equal(detView.detectiveMode, UC_DETECTIVE_MODES.HINT);
  assert.equal(detView.myInfo.myRole, UC_ROLES.DETECTIVE.id);
  assert.equal(detView.myInfo.isDetective, true);
  assert.equal(detView.myInfo.myWord, room.uc.detectiveWord);
  assert.notEqual(detView.myInfo.myWord, room.uc.civilianWord);
  assert.notEqual(detView.myInfo.myWord, room.uc.spyWord);

  assert.equal(civView.revealedWords, null);

  // Skip reveal into UC_CLUE_SIMUL
  assert.equal(mgr.handleGameEvent(room, players[0].id, 'uc:skipReveal', {}).ok, true);
  assert.equal(room.phase, UC_PHASES.UC_CLUE_SIMUL);

  // Civilian cannot leak exact word in clue or table chat
  const civId = byRole.CIVILIAN[0].id;
  const leakClue = mgr.handleGameEvent(room, civId, 'uc:submitClue', { text: room.uc.civilianWord });
  assert.equal(leakClue.ok, false);

  const leakChat = mgr.handleGameEvent(room, civId, 'uc:chat', { channel: 'table', text: room.uc.civilianWord });
  assert.equal(leakChat.ok, false);

  // Detective CAN submit a clue or chat mentioning their broad semantic field without anti-leak false positive
  const detId = byRole.DETECTIVE[0].id;
  assert.equal(mgr.handleGameEvent(room, detId, 'uc:chat', { channel: 'table', text: room.uc.detectiveWord }).ok, true);
  assert.equal(mgr.handleGameEvent(room, detId, 'uc:submitClue', { text: room.uc.detectiveWord }).ok, true);

  // Simultaneous clue stays hidden from other players before everyone submits
  assert.equal(mgr.handleGameEvent(room, civId, 'uc:submitClue', { text: 'rất quen thuộc' }).ok, true);
  const spyViewAfter = mgr.sanitizeStateForPlayer(room, byRole.SPY[0].id);
  const civEntryInSpyView = spyViewAfter.players.find((p) => p.id === civId);
  assert.equal(civEntryInSpyView.hasSubmittedClue, true);
  assert.equal(civEntryInSpyView.currentClue, null);

  // Alive player cannot post in dead chat
  assert.equal(mgr.handleGameEvent(room, civId, 'uc:chat', { channel: 'dead', text: 'test' }).ok, false);

  // Switch to classic BLANK mode -> Detective knows role and receives null word
  assert.equal(mgr.restartToLobby(room, players[0].id).ok, true);
  assert.equal(mgr.updateConfig(room, players[0].id, { detectiveMode: UC_DETECTIVE_MODES.BLANK }).ok, true);
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  assert.equal(room.uc.detectiveMode, UC_DETECTIVE_MODES.BLANK);
  assert.equal(room.uc.detectiveWord, null);

  const blankDet = getPlayersByRole(room).DETECTIVE[0];
  const blankDetView = mgr.sanitizeStateForPlayer(room, blankDet.id);
  assert.equal(blankDetView.detectiveMode, UC_DETECTIVE_MODES.BLANK);
  assert.equal(blankDetView.myInfo.myRole, UC_ROLES.DETECTIVE.id);
  assert.equal(blankDetView.myInfo.isDetective, true);
  assert.equal(blankDetView.myInfo.myWord, null);
});

test('4. Sequential mode allows random Detective first turn & timeouts auto-skip cleanly', async (t) => {
  const { mgr, room, players } = setupUndercoverRoom(t, ['P1', 'P2', 'P3', 'P4'], {
    config: { clueMode: 'sequential', spies: 1, detectives: 1 },
    timers: { UC_WORD_REVEAL: 40, UC_CLUE_TURN: 50, UC_VOTING: 60000 },
  });

  // Verify random clueOrder can place Detective at index 0 over repeated starts
  let detWentFirst = false;
  for (let i = 0; i < 30; i += 1) {
    assert.equal(mgr.startGame(room, players[0].id).ok, true);
    assert.equal(mgr.handleGameEvent(room, players[0].id, 'uc:skipReveal', {}).ok, true);
    const detId = room.players.find((p) => room.uc.rolesById[p.id] === 'DETECTIVE').id;
    if (room.uc.clueOrder[0] === detId) detWentFirst = true;
    mgr.restartToLobby(room, players[0].id);
    if (detWentFirst) break;
  }
  assert.equal(detWentFirst, true, 'Expected random order to let Detective go first at least once');

  // Test timeout auto-skip across sequential turns -> reaches UC_VOTING
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  await delay(65); // UC_WORD_REVEAL -> UC_CLUE_TURN
  assert.equal(room.phase, UC_PHASES.UC_CLUE_TURN);
  // Let first speaker submit, remaining 3 timeout
  const firstId = room.uc.clueOrder[0];
  assert.equal(mgr.handleGameEvent(room, firstId, 'uc:submitClue', { text: 'gợi ý 1' }).ok, true);
  await delay(220);
  assert.equal(room.phase, UC_PHASES.UC_VOTING);
  assert.equal(room.uc.clueHistory.length, 1);
  assert.equal(room.uc.clueHistory[0].entries.filter((e) => e.autoSkipped).length, 3);
});

test('5. Simultaneous mode: auto-reveals when all submit or on timeout', async (t) => {
  const { mgr, room, players } = setupUndercoverRoom(t, ['A', 'B', 'C', 'D'], {
    config: { clueMode: 'simultaneous', spies: 1, detectives: 1 },
    timers: { UC_CLUE_SIMUL: 60 },
  });

  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  assert.equal(mgr.handleGameEvent(room, players[0].id, 'uc:skipReveal', {}).ok, true);
  assert.equal(room.phase, UC_PHASES.UC_CLUE_SIMUL);

  // Only 2 submit -> timeout reveals all 4
  assert.equal(mgr.handleGameEvent(room, players[0].id, 'uc:submitClue', { text: 'mô tả A' }).ok, true);
  assert.equal(mgr.handleGameEvent(room, players[1].id, 'uc:submitClue', { text: 'mô tả B' }).ok, true);
  await delay(90);
  assert.equal(room.phase, UC_PHASES.UC_VOTING);
  assert.equal(room.uc.clueHistory[0].entries.length, 4);
  assert.equal(room.uc.clueHistory[0].entries.filter((e) => !e.autoSkipped).length, 2);
});

test('6. PK tie-breaker: 3-way tie -> PK #1 (only 3 write clues) -> 2-way tie -> PK #2 -> 1 eliminated', (t) => {
  const { mgr, room, players } = setupUndercoverRoom(t, ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'], {
    config: { clueMode: 'simultaneous', spies: 1, detectives: 0 },
  });

  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  assert.equal(mgr.handleGameEvent(room, players[0].id, 'uc:skipReveal', {}).ok, true);
  for (const p of players) {
    assert.equal(mgr.handleGameEvent(room, p.id, 'uc:submitClue', { text: `clue ${p.name}` }).ok, true);
  }
  assert.equal(room.phase, UC_PHASES.UC_VOTING);

  const byRole = getPlayersByRole(room);
  const civs = byRole.CIVILIAN; // 5 civs
  const spy = byRole.SPY[0];

  // Create a 3-way tie among [civs[0], civs[1], civs[2]] with 2 votes each
  mgr.handleGameEvent(room, civs[3].id, 'uc:vote', { targetId: civs[0].id, lock: true });
  mgr.handleGameEvent(room, civs[4].id, 'uc:vote', { targetId: civs[0].id, lock: true });
  mgr.handleGameEvent(room, spy.id, 'uc:vote', { targetId: civs[1].id, lock: true });
  mgr.handleGameEvent(room, civs[0].id, 'uc:vote', { targetId: civs[1].id, lock: true });
  mgr.handleGameEvent(room, civs[1].id, 'uc:vote', { targetId: civs[2].id, lock: true });
  mgr.handleGameEvent(room, civs[2].id, 'uc:vote', { targetId: civs[2].id, lock: true }); // self vote rejected!
  assert.equal(room.phase, UC_PHASES.UC_VOTING);
  // civs[2] votes civs[2]? No, civs[2] cannot self-vote, let's make civs[2] vote spy and swap so 3-way tie of 2-2-2?
  // With 6 voters, 3-way tie of 2-2-2 works if nobody votes self:
  // civs[3], civs[4] -> civs[0] (2); spy, civs[0] -> civs[1] (2); civs[1], civs[2]? Wait civs[2] can't vote civs[2].
  // So 1-1-1 tie with 3 voters + 3 votes elsewhere? Wait: 6 voters: 2->A, 2->B, 2->C: A->B, B->C, C->A!
  assert.equal(mgr.handleGameEvent(room, civs[2].id, 'uc:vote', { targetId: civs[0].id, lock: true }).ok, true);
  // Wait now civs[0] has 3, let's test via clean 1-1-1 tie by changing civs[4] before lock? Already locked -> let's redo cleanly below!
  mgr.restartToLobby(room, players[0].id);
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  assert.equal(mgr.handleGameEvent(room, players[0].id, 'uc:skipReveal', {}).ok, true);
  for (const p of players) {
    assert.equal(mgr.handleGameEvent(room, p.id, 'uc:submitClue', { text: `clue2 ${p.name}` }).ok, true);
  }

  const byRole2 = getPlayersByRole(room);
  const c = byRole2.CIVILIAN;
  const s = byRole2.SPY[0];
  // 2 votes each for c[0], c[1], c[2] (no self votes):
  // c[0]: c[3], c[2]
  // c[1]: s, c[0]
  // c[2]: c[1], c[4]
  mgr.handleGameEvent(room, c[3].id, 'uc:vote', { targetId: c[0].id, lock: true });
  mgr.handleGameEvent(room, c[2].id, 'uc:vote', { targetId: c[0].id, lock: true });
  mgr.handleGameEvent(room, s.id, 'uc:vote', { targetId: c[1].id, lock: true });
  mgr.handleGameEvent(room, c[0].id, 'uc:vote', { targetId: c[1].id, lock: true });
  mgr.handleGameEvent(room, c[1].id, 'uc:vote', { targetId: c[2].id, lock: true });
  mgr.handleGameEvent(room, c[4].id, 'uc:vote', { targetId: c[2].id, lock: true });

  // Should enter PK #1 with 3 candidates [c[0], c[1], c[2]]
  assert.equal(room.phase, UC_PHASES.UC_CLUE_SIMUL);
  assert.equal(room.uc.pkRound, 1);
  assert.equal(room.uc.pkCandidateIds.length, 3);
  assert.equal(room.uc.clueOrder.length, 3);

  // Non-PK player cannot submit clue in PK #1
  assert.equal(mgr.handleGameEvent(room, c[3].id, 'uc:submitClue', { text: 'lén ghi' }).ok, false);

  // Only the 3 PK candidates write additional clues
  for (const cid of room.uc.pkCandidateIds) {
    assert.equal(mgr.handleGameEvent(room, cid, 'uc:submitClue', { text: 'pk1 clue' }).ok, true);
  }
  assert.equal(room.phase, UC_PHASES.UC_VOTING);

  // Voting outside PK candidates must be rejected
  assert.equal(mgr.handleGameEvent(room, c[0].id, 'uc:vote', { targetId: c[3].id, lock: true }).ok, false);

  // Narrow 3-way tie down to 2-way tie [c[0], c[1]] (3 votes each)
  mgr.handleGameEvent(room, c[3].id, 'uc:vote', { targetId: c[0].id, lock: true });
  mgr.handleGameEvent(room, c[4].id, 'uc:vote', { targetId: c[0].id, lock: true });
  mgr.handleGameEvent(room, c[1].id, 'uc:vote', { targetId: c[0].id, lock: true });
  mgr.handleGameEvent(room, s.id, 'uc:vote', { targetId: c[1].id, lock: true });
  mgr.handleGameEvent(room, c[0].id, 'uc:vote', { targetId: c[1].id, lock: true });
  mgr.handleGameEvent(room, c[2].id, 'uc:vote', { targetId: c[1].id, lock: true });

  assert.equal(room.phase, UC_PHASES.UC_CLUE_SIMUL);
  assert.equal(room.uc.pkRound, 2);
  assert.deepEqual(room.uc.pkCandidateIds.sort(), [c[0].id, c[1].id].sort());

  for (const cid of room.uc.pkCandidateIds) {
    assert.equal(mgr.handleGameEvent(room, cid, 'uc:submitClue', { text: 'pk2 clue' }).ok, true);
  }
  assert.equal(room.phase, UC_PHASES.UC_VOTING);

  // Resolve PK #2 by eliminating c[0]
  for (const p of players) {
    const target = p.id === c[0].id ? c[1].id : c[0].id;
    mgr.handleGameEvent(room, p.id, 'uc:vote', { targetId: target, lock: true });
  }
  assert.equal(c[0].alive, false);
  assert.equal(room.uc.round, 2);
  assert.equal(room.uc.pkRound, 0);
});

test('7. Detective eliminated: exact guess wins immediately; near-guess uses Civilian-only judge', (t) => {
  const { mgr, room, players } = setupUndercoverRoom(t, ['P1', 'P2', 'P3', 'P4', 'P5'], {
    config: { clueMode: 'simultaneous', spies: 1, detectives: 1 },
  });

  // Case A: Exact match (accent/case insensitive) -> Detective wins immediately
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  assert.equal(mgr.handleGameEvent(room, players[0].id, 'uc:skipReveal', {}).ok, true);
  for (const p of players) {
    mgr.handleGameEvent(room, p.id, 'uc:submitClue', { text: `c ${p.name}` });
  }
  let byRole = getPlayersByRole(room);
  let det = byRole.DETECTIVE[0];
  let civs = byRole.CIVILIAN;
  let spy = byRole.SPY[0];

  for (const p of players) {
    const target = p.id === det.id ? civs[0].id : det.id;
    mgr.handleGameEvent(room, p.id, 'uc:vote', { targetId: target, lock: true });
  }
  assert.equal(room.phase, UC_PHASES.UC_DETECTIVE_GUESS);

  const normalizedCivWord = normalizeVietnamese(room.uc.civilianWord).toUpperCase();
  assert.equal(mgr.handleGameEvent(room, det.id, 'uc:detectiveGuess', { guess: `  ${normalizedCivWord}  ` }).ok, true);
  assert.equal(room.phase, UC_PHASES.GAME_OVER);
  assert.equal(room.uc.winnerTeam, 'DETECTIVE');
  const endState = mgr.sanitizeStateForPlayer(room, players[0].id);
  assert.equal(endState.revealedWords.detectiveWord, room.uc.detectiveWord);

  // Case B: Non-exact guess -> UC_DETECTIVE_JUDGE assigned to a CIVILIAN (never Spy!)
  mgr.restartToLobby(room, players[0].id);
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  assert.equal(mgr.handleGameEvent(room, players[0].id, 'uc:skipReveal', {}).ok, true);
  for (const p of players) {
    mgr.handleGameEvent(room, p.id, 'uc:submitClue', { text: `c2 ${p.name}` });
  }
  byRole = getPlayersByRole(room);
  det = byRole.DETECTIVE[0];
  civs = byRole.CIVILIAN;
  spy = byRole.SPY[0];

  for (const p of players) {
    const target = p.id === det.id ? civs[0].id : det.id;
    mgr.handleGameEvent(room, p.id, 'uc:vote', { targetId: target, lock: true });
  }
  assert.equal(room.phase, UC_PHASES.UC_DETECTIVE_GUESS);
  assert.equal(mgr.handleGameEvent(room, det.id, 'uc:detectiveGuess', { guess: 'từ gần nghĩa' }).ok, true);
  assert.equal(room.phase, UC_PHASES.UC_DETECTIVE_JUDGE);

  const judgeId = room.uc.detectiveJudge.judgePlayerId;
  assert.equal(room.uc.rolesById[judgeId], 'CIVILIAN');
  assert.notEqual(judgeId, spy.id);

  // Spy cannot see civilianWord in sanitizeStateForPlayer
  const spyView = mgr.sanitizeStateForPlayer(room, spy.id);
  assert.equal(spyView.detectiveJudge.civilianWord, null);
  const judgeView = mgr.sanitizeStateForPlayer(room, judgeId);
  assert.equal(judgeView.detectiveJudge.civilianWord, room.uc.civilianWord);

  // Spy cannot judge
  assert.equal(mgr.handleGameEvent(room, spy.id, 'uc:detectiveJudge', { approve: true }).ok, false);

  // Judge rejects -> game continues to round 2
  assert.equal(mgr.handleGameEvent(room, judgeId, 'uc:detectiveJudge', { approve: false }).ok, true);
  assert.equal(room.phase, UC_PHASES.UC_CLUE_SIMUL);
  assert.equal(room.uc.round, 2);
});

test('8. Win conditions: Civilians win, Spies win, Detective Top-2 with Civ, Final-Two Spy vs Detective', (t) => {
  // 8A: Civilians eliminate Spy (no Detective) -> CIVILIAN wins
  const { mgr, room, players } = setupUndercoverRoom(t, ['P1', 'P2', 'P3', 'P4'], {
    config: { clueMode: 'simultaneous', spies: 1, detectives: 0 },
  });
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  mgr.handleGameEvent(room, players[0].id, 'uc:skipReveal', {});
  for (const p of players) mgr.handleGameEvent(room, p.id, 'uc:submitClue', { text: `c ${p.name}` });
  let byRole = getPlayersByRole(room);
  let spy = byRole.SPY[0];
  let civs = byRole.CIVILIAN;
  for (const p of players) {
    mgr.handleGameEvent(room, p.id, 'uc:vote', { targetId: p.id === spy.id ? civs[0].id : spy.id, lock: true });
  }
  assert.equal(room.phase, UC_PHASES.GAME_OVER);
  assert.equal(room.uc.winnerTeam, 'CIVILIAN');

  // 8B: 4 players (2 Civ, 1 Spy, 1 Det): eliminate 1 Civ then Spy -> 1 Civ + 1 Det remain -> DETECTIVE wins!
  mgr.restartToLobby(room, players[0].id);
  assert.equal(mgr.updateConfig(room, players[0].id, { roleMode: 'custom', spies: 1, detectives: 1 }).ok, true);
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  mgr.handleGameEvent(room, players[0].id, 'uc:skipReveal', {});
  for (const p of players) mgr.handleGameEvent(room, p.id, 'uc:submitClue', { text: `c ${p.name}` });
  byRole = getPlayersByRole(room);
  civs = byRole.CIVILIAN;
  spy = byRole.SPY[0];
  // Round 1 eliminate civs[0]
  for (const p of players) {
    mgr.handleGameEvent(room, p.id, 'uc:vote', { targetId: p.id === civs[0].id ? spy.id : civs[0].id, lock: true });
  }
  assert.equal(room.phase, UC_PHASES.UC_CLUE_SIMUL);
  // Round 2 eliminate spy -> remaining 1 Civ + 1 Det -> Detective wins!
  for (const p of players.filter((x) => x.alive)) {
    mgr.handleGameEvent(room, p.id, 'uc:submitClue', { text: `c2 ${p.name}` });
  }
  for (const p of players.filter((x) => x.alive)) {
    mgr.handleGameEvent(room, p.id, 'uc:vote', { targetId: p.id === spy.id ? civs[1].id : spy.id, lock: true });
  }
  assert.equal(room.phase, UC_PHASES.GAME_OVER);
  assert.equal(room.uc.winnerTeam, 'DETECTIVE');

  // 8C: Final Two = 1 Spy + 1 Detective -> UC_DETECTIVE_GUESS (FINAL_TWO) -> wrong guess -> SPY wins
  mgr.restartToLobby(room, players[0].id);
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  mgr.handleGameEvent(room, players[0].id, 'uc:skipReveal', {});
  byRole = getPlayersByRole(room);
  civs = byRole.CIVILIAN;
  spy = byRole.SPY[0];
  const det = byRole.DETECTIVE[0];

  // Round 1 eliminate civs[0]
  for (const p of players) mgr.handleGameEvent(room, p.id, 'uc:submitClue', { text: `c1 ${p.name}` });
  for (const p of players) {
    mgr.handleGameEvent(room, p.id, 'uc:vote', { targetId: p.id === civs[0].id ? spy.id : civs[0].id, lock: true });
  }
  // Round 2 eliminate civs[1] -> 1 Spy + 1 Det remain!
  for (const p of players.filter((x) => x.alive)) {
    mgr.handleGameEvent(room, p.id, 'uc:submitClue', { text: `c2 ${p.name}` });
  }
  for (const p of players.filter((x) => x.alive)) {
    mgr.handleGameEvent(room, p.id, 'uc:vote', { targetId: p.id === civs[1].id ? spy.id : civs[1].id, lock: true });
  }
  assert.equal(room.phase, UC_PHASES.UC_DETECTIVE_GUESS);
  assert.equal(room.uc.detectiveGuess.reason, 'FINAL_TWO');

  assert.equal(mgr.handleGameEvent(room, det.id, 'uc:detectiveGuess', { guess: 'đoán bừa sai' }).ok, true);
  assert.equal(room.phase, UC_PHASES.UC_DETECTIVE_JUDGE);
  const judgeId = room.uc.detectiveJudge.judgePlayerId;
  assert.equal(mgr.handleGameEvent(room, judgeId, 'uc:detectiveJudge', { approve: false }).ok, true);
  assert.equal(room.phase, UC_PHASES.GAME_OVER);
  assert.equal(room.uc.winnerTeam, 'SPY');
});

test('9. Reactions (2s cooldown, dead/self guard), FX monotonic seq across restart & RoomManager switching', (t) => {
  const { mgr, room, players } = setupUndercoverRoom(t, ['P1', 'P2', 'P3', 'P4']);
  assert.equal(mgr.startGame(room, players[0].id).ok, true);

  // Self reaction rejected
  assert.equal(mgr.handleGameEvent(room, players[0].id, 'uc:react', { targetId: players[0].id, reaction: 'TRUST' }).ok, false);
  // Valid reaction
  assert.equal(mgr.handleGameEvent(room, players[0].id, 'uc:react', { targetId: players[1].id, reaction: 'BLANK' }).ok, true);
  // Cooldown blocks immediate second reaction
  assert.equal(mgr.handleGameEvent(room, players[0].id, 'uc:react', { targetId: players[2].id, reaction: 'SUSPECT' }).ok, false);

  const view1 = mgr.sanitizeStateForPlayer(room, players[0].id);
  const maxSeq1 = Math.max(...view1.fxEvents.map((e) => e.seq));

  mgr.restartToLobby(room, players[0].id);
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  const view2 = mgr.sanitizeStateForPlayer(room, players[0].id);
  const minSeq2 = Math.min(...view2.fxEvents.map((e) => e.seq));
  assert.ok(minSeq2 > maxSeq1, `Expected monotonic seq (${minSeq2} > ${maxSeq1})`);

  // Switch cleanly to another game via RoomManager
  mgr.restartToLobby(room, players[0].id);
  assert.equal(mgr.selectGame(room, players[0].id, 'coup').ok, true);
  assert.equal(room.gameType, 'coup');
});

test('10. Voluntary anytime Detective guess: blocked for Civilian/Spy, exact match wins, wrong guess eliminates Detective immediately', (t) => {
  const { mgr, room, players } = setupUndercoverRoom(t, ['P1', 'P2', 'P3', 'P4', 'P5'], {
    config: { clueMode: 'sequential', spies: 1, detectives: 1 },
  });

  // Case A: Trigger during UC_CLUE_TURN after 1 speaker -> exact match wins immediately
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  assert.equal(mgr.handleGameEvent(room, players[0].id, 'uc:skipReveal', {}).ok, true);
  assert.equal(room.phase, UC_PHASES.UC_CLUE_TURN);

  let byRole = getPlayersByRole(room);
  let civ = byRole.CIVILIAN[0];
  let spy = byRole.SPY[0];
  let det = byRole.DETECTIVE[0];

  // Civilian and Spy cannot trigger Detective guess; canVoluntaryGuess is false for them
  assert.equal(mgr.sanitizeStateForPlayer(room, civ.id).myInfo.canVoluntaryGuess, false);
  assert.equal(mgr.sanitizeStateForPlayer(room, spy.id).myInfo.canVoluntaryGuess, false);
  assert.equal(mgr.sanitizeStateForPlayer(room, det.id).myInfo.canVoluntaryGuess, true);
  assert.equal(mgr.handleGameEvent(room, civ.id, 'uc:detectiveTriggerGuess', {}).ok, false);
  assert.equal(mgr.handleGameEvent(room, spy.id, 'uc:detectiveTriggerGuess', {}).ok, false);

  // First speaker submits a clue, then Detective triggers guess mid-round
  const firstId = room.uc.clueOrder[0];
  assert.equal(mgr.handleGameEvent(room, firstId, 'uc:submitClue', { text: 'gợi ý đầu' }).ok, true);
  assert.equal(mgr.handleGameEvent(room, det.id, 'uc:detectiveTriggerGuess', {}).ok, true);
  assert.equal(room.phase, UC_PHASES.UC_DETECTIVE_GUESS);
  assert.equal(room.uc.detectiveGuess.reason, 'VOLUNTARY');
  assert.equal(room.uc.clueHistory.length, 1);

  assert.equal(mgr.handleGameEvent(room, det.id, 'uc:detectiveGuess', { guess: room.uc.civilianWord }).ok, true);
  assert.equal(room.phase, UC_PHASES.GAME_OVER);
  assert.equal(room.uc.winnerTeam, 'DETECTIVE');

  // Case B: Wrong voluntary guess eliminates Detective immediately & advances to round 2
  mgr.restartToLobby(room, players[0].id);
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  assert.equal(mgr.handleGameEvent(room, players[0].id, 'uc:skipReveal', {}).ok, true);
  byRole = getPlayersByRole(room);
  det = byRole.DETECTIVE[0];

  assert.equal(mgr.handleGameEvent(room, det.id, 'uc:detectiveTriggerGuess', {}).ok, true);
  assert.equal(mgr.handleGameEvent(room, det.id, 'uc:detectiveGuess', { guess: 'từ đoán sai' }).ok, true);
  assert.equal(room.phase, UC_PHASES.UC_DETECTIVE_JUDGE);
  const judgeId = room.uc.detectiveJudge.judgePlayerId;
  assert.equal(mgr.handleGameEvent(room, judgeId, 'uc:detectiveJudge', { approve: false }).ok, true);

  assert.equal(det.alive, false);
  assert.equal(room.phase, UC_PHASES.UC_CLUE_TURN);
  assert.equal(room.uc.round, 2);
});

test('11. Frontend client integration: transitions cleanly from #view-lobby to #view-undercover across all phases and back', (t) => {
  function makeClassList(initial = []) {
    const set = new Set(initial);
    return {
      add: (...cls) => cls.forEach((c) => set.add(c)),
      remove: (...cls) => cls.forEach((c) => set.delete(c)),
      toggle: (c, force) => {
        if (force === undefined) {
          if (set.has(c)) set.delete(c);
          else set.add(c);
        } else if (force) {
          set.add(c);
        } else {
          set.delete(c);
        }
      },
      contains: (c) => set.has(c),
    };
  }

  function makeEl(id, tag = 'div', cls = []) {
    return {
      id,
      tagName: tag.toUpperCase(),
      className: cls.join(' '),
      classList: makeClassList(cls),
      style: {},
      dataset: {},
      children: [],
      textContent: '',
      innerHTML: '',
      value: '',
      disabled: false,
      scrollHeight: 100,
      scrollTop: 0,
      clientHeight: 100,
      clientWidth: 400,
      addEventListener: () => {},
      appendChild: (c) => c,
      remove: () => {},
      focus: () => {},
      querySelector: () => null,
      querySelectorAll: () => [],
      closest: () => null,
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }),
    };
  }

  const rootDir = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(rootDir, 'public', 'index.html'), 'utf8');
  const elements = new Map();
  for (const m of html.matchAll(/id="([^"]+)"/g)) {
    const id = m[1];
    const isView = id.startsWith('view-');
    elements.set(id, makeEl(id, isView ? 'main' : 'div', isView ? ['view'] : []));
  }

  const socketHandlers = {};
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    setInterval: () => 0,
    clearInterval,
    Date,
    Math,
    Array,
    Object,
    Set,
    Map,
    Number,
    String,
    Boolean,
    JSON,
    Promise,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    document: {
      getElementById: (id) => elements.get(id) || null,
      querySelectorAll: (sel) =>
        sel === 'main.view' ? [...elements.values()].filter((e) => e.tagName === 'MAIN') : [],
      createElement: (tag) => makeEl('', tag),
      createElementNS: (_ns, tag) => makeEl('', tag),
      addEventListener: () => {},
    },
    io: () => ({
      on: (ev, fn) => {
        socketHandlers[ev] = fn;
      },
      emit: () => {},
    }),
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);

  for (const rel of [
    'public/games/registry.js',
    'public/games/roundTable.js',
    'public/games/tableFx.js',
    'public/games/undercoverFx.js',
    'public/games/undercover.js',
    'public/client.js',
  ]) {
    vm.runInContext(fs.readFileSync(path.join(rootDir, rel), 'utf8'), sandbox, { filename: rel });
  }

  const getActiveViews = () =>
    [...elements.values()].filter((e) => e.tagName === 'MAIN' && e.classList.contains('active')).map((e) => e.id);

  const { mgr, room, players } = setupUndercoverRoom(t, ['An', 'Binh', 'Chi', 'Dung'], {
    config: { clueMode: 'sequential', spies: 1, detectives: 1 },
  });

  const hostId = players[0].id;
  const emitStateToHost = () => {
    socketHandlers['game:state'](mgr.sanitizeStateForPlayer(room, hostId));
  };

  // LOBBY
  emitStateToHost();
  assert.deepEqual(getActiveViews(), ['view-lobby']);

  // UC_WORD_REVEAL
  assert.equal(mgr.startGame(room, hostId).ok, true);
  assert.equal(room.phase, UC_PHASES.UC_WORD_REVEAL);
  emitStateToHost();
  assert.deepEqual(getActiveViews(), ['view-undercover']);
  assert.equal(elements.get('view-lobby').classList.contains('active'), false);

  // Verify Detective view renders "Trường từ vựng" in default hint mode
  const detPlayer = getPlayersByRole(room).DETECTIVE[0];
  socketHandlers['game:state'](mgr.sanitizeStateForPlayer(room, detPlayer.id));
  assert.ok(elements.get('uc-word-box').innerHTML.includes('Trường từ vựng'));
  emitStateToHost();

  // UC_CLUE_TURN
  assert.equal(mgr.handleGameEvent(room, hostId, 'uc:skipReveal', {}).ok, true);
  assert.equal(room.phase, UC_PHASES.UC_CLUE_TURN);
  emitStateToHost();
  assert.deepEqual(getActiveViews(), ['view-undercover']);

  // Submit clues for all 4 speakers -> UC_VOTING
  for (let i = 0; i < 4; i += 1) {
    const speakerId = room.uc.clueOrder[room.uc.clueTurnIndex];
    assert.equal(mgr.handleGameEvent(room, speakerId, 'uc:submitClue', { text: `gợi ý ${i + 1}` }).ok, true);
  }
  assert.equal(room.phase, UC_PHASES.UC_VOTING);
  emitStateToHost();
  assert.deepEqual(getActiveViews(), ['view-undercover']);

  // Vote out Detective -> UC_DETECTIVE_GUESS
  const byRole = getPlayersByRole(room);
  const det = byRole.DETECTIVE[0];
  const civ = byRole.CIVILIAN[0];
  for (const p of players) {
    const targetId = p.id === det.id ? civ.id : det.id;
    assert.equal(mgr.handleGameEvent(room, p.id, 'uc:vote', { targetId, lock: true }).ok, true);
  }
  assert.equal(room.phase, UC_PHASES.UC_DETECTIVE_GUESS);
  emitStateToHost();
  assert.deepEqual(getActiveViews(), ['view-undercover']);

  // Near-guess -> UC_DETECTIVE_JUDGE
  assert.equal(mgr.handleGameEvent(room, det.id, 'uc:detectiveGuess', { guess: 'từ gần nghĩa' }).ok, true);
  assert.equal(room.phase, UC_PHASES.UC_DETECTIVE_JUDGE);
  emitStateToHost();
  assert.deepEqual(getActiveViews(), ['view-undercover']);

  // Approve guess -> GAME_OVER
  const judgeId = room.uc.detectiveJudge.judgePlayerId;
  assert.equal(mgr.handleGameEvent(room, judgeId, 'uc:detectiveJudge', { approve: true }).ok, true);
  assert.equal(room.phase, UC_PHASES.GAME_OVER);
  emitStateToHost();
  assert.deepEqual(getActiveViews(), ['view-undercover']);

  // Restart -> LOBBY (clears FX timers cleanly)
  assert.equal(mgr.restartToLobby(room, hostId).ok, true);
  assert.equal(room.phase, 'LOBBY');
  emitStateToHost();
  assert.deepEqual(getActiveViews(), ['view-lobby']);
});
