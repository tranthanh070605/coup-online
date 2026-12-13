'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createRoomManager, GAME_TYPES } = require('../game/roomManager');
const {
  SH_PHASES,
  SH_PARTIES,
  SH_POWERS,
  getRoleDistribution,
  getFascistTrack,
} = require('../game/secretHitler/rules');

const FAST_SH_TIMERS = {
  ROLE_REVEAL: 60000,
  FIRST_PLAYER_PICK: 60000,
  FIRST_PLAYER_RESULT: 60000,
  NOMINATE: 60000,
  VOTE: 60000,
  VOTE_RESULT: 60000,
  LEG_PRESIDENT: 60000,
  LEG_CHANCELLOR: 60000,
  LEG_VETO_CONFIRM: 60000,
  EXEC_ACTION: 60000,
  EXEC_RESULT: 60000,
};

function setupSHGame(t, names, roleAssignment, options = {}) {
  const timers = { ...FAST_SH_TIMERS, ...(options.timers || {}) };
  const mgr = createRoomManager(() => {}, { secretHitler: timers });
  const room = mgr.createRoom('SH01');
  t.after(() => mgr.destroyRoom(room));

  const players = names.map((name, i) => {
    const res = mgr.addPlayer(room, name, `sock-${i}`);
    assert.equal(res.ok, true);
    return res.player;
  });

  assert.equal(mgr.selectGame(room, players[0].id, GAME_TYPES.SECRET_HITLER).ok, true);

  if (options.electionTimerSec !== undefined) {
    const cfgRes = mgr.updateConfig(room, players[0].id, {
      electionTimerSec: options.electionTimerSec,
    });
    assert.equal(cfgRes.ok, true, cfgRes.error);
  }

  const startRes = mgr.startGame(room, players[0].id);
  assert.equal(startRes.ok, true, startRes.error);

  if (Array.isArray(roleAssignment)) {
    players.forEach((p, idx) => {
      const role = roleAssignment[idx];
      room.sh.playerState[p.id] = {
        role,
        party: role === 'LIBERAL' ? SH_PARTIES.LIBERAL : SH_PARTIES.FASCIST,
        investigations: [],
      };
    });
  }

  if (Array.isArray(options.drawPile)) {
    room.sh.drawPile = options.drawPile.slice();
  }

  if (!options.stayInReveal) {
    assert.equal(mgr.sh.handleSkipReveal(room, players[0].id).ok, true);
    assert.equal(room.phase, SH_PHASES.SH_FIRST_PRESIDENT_PICK);
    players.forEach((p, idx) => {
      assert.equal(mgr.sh.handleFirstPresidentPick(room, p.id, idx % 10).ok, true);
    });
    assert.equal(room.phase, SH_PHASES.SH_FIRST_PRESIDENT_RESULT);
    assert.equal(mgr.sh.handleSkipFirstPresidentResult(room, players[0].id).ok, true);
    assert.equal(room.phase, SH_PHASES.SH_NOMINATE);
  }

  if (options.presidentIndex !== undefined) {
    room.sh.presidentIndex = options.presidentIndex;
  }

  return { mgr, room, players };
}

function electGovernment(mgr, room, players, chancellorId, votesMap = null) {
  const pres = players[room.sh.presidentIndex];
  assert.equal(mgr.sh.handleNominate(room, pres.id, chancellorId).ok, true);
  assert.equal(room.phase, SH_PHASES.SH_VOTE);

  for (const p of players) {
    if (!p.alive) continue;
    const choice = votesMap && votesMap[p.id] ? votesMap[p.id] : 'JA';
    assert.equal(mgr.sh.handleVote(room, p.id, choice).ok, true);
  }
  assert.equal(room.phase, SH_PHASES.SH_VOTE_RESULT);
  assert.equal(mgr.sh.handleSkipVoteResult(room, players[0].id).ok, true);
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test('1. Role distribution (5-10p), Hitler visibility (5-6p vs 7-10p) & privacy sanitization', (t) => {
  for (let n = 5; n <= 10; n += 1) {
    const d = getRoleDistribution(n);
    assert.equal(d.liberal + d.fascist + d.hitler, n);
    assert.equal(d.hitler, 1);
  }

  // 5 players: Hitler & Fascist know each other
  const g5 = setupSHGame(
    t,
    ['L1', 'L2', 'L3', 'F1', 'H1'],
    ['LIBERAL', 'LIBERAL', 'LIBERAL', 'FASCIST', 'HITLER'],
  );
  const hitlerView5 = g5.mgr.sanitizeStateForPlayer(g5.room, g5.players[4].id);
  assert.equal(hitlerView5.myState.teammates.length, 1);
  assert.equal(hitlerView5.myState.teammates[0].id, g5.players[3].id);

  // Liberal cannot see anyone else's role or drawPile
  const libView5 = g5.mgr.sanitizeStateForPlayer(g5.room, g5.players[0].id);
  assert.equal(libView5.drawPile, undefined);
  assert.equal(libView5.discardPile, undefined);
  assert.equal(libView5.drawPileCount, 17);
  const seenOtherRoles = libView5.players.filter((p) => !p.isSelf).map((p) => p.role);
  assert.equal(seenOtherRoles.every((r) => r === null), true);

  // 7 players: Fascists know Hitler, Hitler does NOT know Fascists
  const g7 = setupSHGame(
    t,
    ['L1', 'L2', 'L3', 'L4', 'F1', 'F2', 'H1'],
    ['LIBERAL', 'LIBERAL', 'LIBERAL', 'LIBERAL', 'FASCIST', 'FASCIST', 'HITLER'],
  );
  const fasView7 = g7.mgr.sanitizeStateForPlayer(g7.room, g7.players[4].id);
  assert.equal(fasView7.myState.teammates.length, 2);
  const hitlerView7 = g7.mgr.sanitizeStateForPlayer(g7.room, g7.players[6].id);
  assert.equal(hitlerView7.myState.teammates.length, 0);
  assert.equal(hitlerView7.myState.hitlerKnowsFascists, false);
});

test('2. Secret ballots until reveal, >50% majority & tie fails, term limits for >5 alive vs <=5 alive', (t) => {
  const { mgr, room, players } = setupSHGame(
    t,
    ['P0', 'P1', 'P2', 'P3', 'P4', 'P5'],
    ['LIBERAL', 'LIBERAL', 'LIBERAL', 'LIBERAL', 'FASCIST', 'HITLER'],
    {
      presidentIndex: 0,
      drawPile: ['LIBERAL', 'LIBERAL', 'LIBERAL', 'FASCIST', 'FASCIST', 'FASCIST'],
    },
  );

  // Nominate P1
  assert.equal(mgr.sh.handleNominate(room, players[0].id, players[1].id).ok, true);
  assert.equal(room.phase, SH_PHASES.SH_VOTE);

  // P0 votes JA; P2 cannot see P0's vote yet (only hasVoted)
  assert.equal(mgr.sh.handleVote(room, players[0].id, 'JA').ok, true);
  const viewP2 = mgr.sanitizeStateForPlayer(room, players[2].id);
  const p0InView = viewP2.players.find((p) => p.id === players[0].id);
  assert.equal(p0InView.hasVoted, true);
  assert.equal(p0InView.vote, null);

  // Tie 3 JA - 3 NEIN fails!
  assert.equal(mgr.sh.handleVote(room, players[1].id, 'JA').ok, true);
  assert.equal(mgr.sh.handleVote(room, players[2].id, 'JA').ok, true);
  assert.equal(mgr.sh.handleVote(room, players[3].id, 'NEIN').ok, true);
  assert.equal(mgr.sh.handleVote(room, players[4].id, 'NEIN').ok, true);
  assert.equal(mgr.sh.handleVote(room, players[5].id, 'NEIN').ok, true);

  assert.equal(room.phase, SH_PHASES.SH_VOTE_RESULT);
  assert.equal(room.sh.lastVoteResult.passed, false);
  assert.equal(mgr.sh.handleSkipVoteResult(room, players[0].id).ok, true);
  assert.equal(room.sh.electionTracker, 1);
  assert.equal(room.sh.presidentIndex, 1);

  // Now P1 nominates P2 and wins 4-2 -> pass Legislative
  const votesPass = {
    [players[0].id]: 'JA',
    [players[1].id]: 'JA',
    [players[2].id]: 'JA',
    [players[3].id]: 'JA',
    [players[4].id]: 'NEIN',
    [players[5].id]: 'NEIN',
  };
  electGovernment(mgr, room, players, players[2].id, votesPass);
  assert.equal(room.sh.electionTracker, 0);
  assert.equal(room.phase, SH_PHASES.SH_LEG_PRESIDENT);

  // Finish legislative -> P2 is President, 6 alive -> both P1 (lastPres) and P2 (lastChan) blocked, P3 eligible
  assert.equal(mgr.sh.handlePresidentDiscard(room, players[1].id, 0).ok, true);
  assert.equal(mgr.sh.handleChancellorEnact(room, players[2].id, 0).ok, true);
  assert.equal(room.phase, SH_PHASES.SH_NOMINATE);
  assert.equal(room.sh.presidentIndex, 2);

  // P1 is lastPresident while 6 alive -> blocked!
  assert.equal(mgr.sh.handleNominate(room, players[2].id, players[1].id).ok, false);

  // Drop alive count to 5 by marking P5 dead -> lastPresident (P1) becomes eligible!
  players[5].alive = false;
  assert.equal(mgr.sh.handleNominate(room, players[2].id, players[1].id).ok, true);
});

test('3. Election Tracker = 3 triggers Chaos policy, ignores board powers & resets term limits', (t) => {
  const { mgr, room, players } = setupSHGame(
    t,
    ['P0', 'P1', 'P2', 'P3', 'P4'],
    ['LIBERAL', 'LIBERAL', 'LIBERAL', 'FASCIST', 'HITLER'],
    {
      presidentIndex: 0,
      // Top cards: FASCIST x3 so 3rd Fascist via Chaos must NOT trigger PEEK power
      drawPile: ['FASCIST', 'FASCIST', 'FASCIST', 'LIBERAL', 'LIBERAL', 'LIBERAL'],
    },
  );

  // Set 2 Fascist policies already enacted & lastChancellorId = P4
  room.sh.fascistPolicies = 2;
  room.sh.lastChancellorId = players[4].id;

  const allNein = Object.fromEntries(players.map((p) => [p.id, 'NEIN']));
  electGovernment(mgr, room, players, players[1].id, allNein);
  assert.equal(room.sh.electionTracker, 1);

  electGovernment(mgr, room, players, players[2].id, allNein);
  assert.equal(room.sh.electionTracker, 2);

  electGovernment(mgr, room, players, players[3].id, allNein);
  // Chaos enacted 3rd Fascist policy, skipped PEEK power, reset tracker & term limits!
  assert.equal(room.sh.fascistPolicies, 3);
  assert.equal(room.sh.electionTracker, 0);
  assert.equal(room.sh.lastChancellorId, null);
  assert.equal(room.phase, SH_PHASES.SH_NOMINATE);
});

test('4. Legislative privacy, discard pile & reshuffle when drawPile < 3', (t) => {
  const { mgr, room, players } = setupSHGame(
    t,
    ['P0', 'P1', 'P2', 'P3', 'P4'],
    ['LIBERAL', 'LIBERAL', 'LIBERAL', 'FASCIST', 'HITLER'],
    {
      presidentIndex: 0,
      drawPile: ['LIBERAL', 'FASCIST', 'LIBERAL'],
    },
  );
  room.sh.discardPile = ['FASCIST', 'FASCIST', 'LIBERAL'];

  electGovernment(mgr, room, players, players[1].id);
  assert.equal(room.phase, SH_PHASES.SH_LEG_PRESIDENT);

  // President sees 3 cards; Chancellor does not
  const presView = mgr.sanitizeStateForPlayer(room, players[0].id);
  const chanView = mgr.sanitizeStateForPlayer(room, players[1].id);
  assert.deepEqual(presView.legislativeView.presidentCards, ['LIBERAL', 'FASCIST', 'LIBERAL']);
  assert.equal(chanView.legislativeView.presidentCards, null);

  // Wrong player cannot discard
  assert.equal(mgr.sh.handlePresidentDiscard(room, players[1].id, 0).ok, false);
  // President discards index 1 (FASCIST) -> passes [LIBERAL, LIBERAL] to Chancellor
  assert.equal(mgr.sh.handlePresidentDiscard(room, players[0].id, 1).ok, true);
  assert.equal(room.phase, SH_PHASES.SH_LEG_CHANCELLOR);

  const presView2 = mgr.sanitizeStateForPlayer(room, players[0].id);
  const chanView2 = mgr.sanitizeStateForPlayer(room, players[1].id);
  assert.equal(presView2.legislativeView.chancellorCards, null);
  assert.deepEqual(chanView2.legislativeView.chancellorCards, ['LIBERAL', 'LIBERAL']);

  // Chancellor enacts index 0 -> drawPile was 0, so discardPile reshuffles automatically!
  assert.equal(mgr.sh.handleChancellorEnact(room, players[1].id, 0).ok, true);
  assert.equal(room.sh.liberalPolicies, 1);
  assert.equal(room.sh.discardPile.length, 0);
  assert.equal(room.sh.drawPile.length, 5);
});

test('5. Win conditions: 5 Liberal, 6 Fascist, Hitler Chancellor >=3 (and NOT <3), Execution of Hitler', (t) => {
  // 5a. Hitler elected Chancellor at 2 Fascist policies does NOT win; at 3 DOES win
  const g1 = setupSHGame(
    t,
    ['P0', 'P1', 'P2', 'P3', 'P4'],
    ['LIBERAL', 'LIBERAL', 'LIBERAL', 'FASCIST', 'HITLER'],
    {
      presidentIndex: 0,
      drawPile: ['LIBERAL', 'LIBERAL', 'LIBERAL', 'FASCIST', 'FASCIST', 'FASCIST'],
    },
  );
  g1.room.sh.fascistPolicies = 2;
  electGovernment(g1.mgr, g1.room, g1.players, g1.players[4].id);
  assert.equal(g1.room.phase, SH_PHASES.SH_LEG_PRESIDENT);

  // Enact 1 Liberal, advance to P1, bump fascistPolicies to 3, elect Hitler -> immediate Fascist win!
  assert.equal(g1.mgr.sh.handlePresidentDiscard(g1.room, g1.players[0].id, 0).ok, true);
  assert.equal(g1.mgr.sh.handleChancellorEnact(g1.room, g1.players[4].id, 0).ok, true);
  g1.room.sh.fascistPolicies = 3;
  g1.room.sh.lastChancellorId = null;
  electGovernment(g1.mgr, g1.room, g1.players, g1.players[4].id);
  assert.equal(g1.room.phase, SH_PHASES.GAME_OVER);
  assert.equal(g1.room.sh.winner, SH_PARTIES.FASCIST);

  // 5b. 5 Liberal policies wins
  const g2 = setupSHGame(
    t,
    ['P0', 'P1', 'P2', 'P3', 'P4'],
    ['LIBERAL', 'LIBERAL', 'LIBERAL', 'FASCIST', 'HITLER'],
    { presidentIndex: 0, drawPile: ['LIBERAL', 'LIBERAL', 'LIBERAL', 'LIBERAL'] },
  );
  g2.room.sh.liberalPolicies = 4;
  electGovernment(g2.mgr, g2.room, g2.players, g2.players[1].id);
  assert.equal(g2.mgr.sh.handlePresidentDiscard(g2.room, g2.players[0].id, 0).ok, true);
  assert.equal(g2.mgr.sh.handleChancellorEnact(g2.room, g2.players[1].id, 0).ok, true);
  assert.equal(g2.room.phase, SH_PHASES.GAME_OVER);
  assert.equal(g2.room.sh.winner, SH_PARTIES.LIBERAL);

  // 5c. 6 Fascist policies wins
  const g3 = setupSHGame(
    t,
    ['P0', 'P1', 'P2', 'P3', 'P4'],
    ['LIBERAL', 'LIBERAL', 'LIBERAL', 'FASCIST', 'HITLER'],
    { presidentIndex: 0, drawPile: ['FASCIST', 'FASCIST', 'FASCIST', 'LIBERAL'] },
  );
  g3.room.sh.fascistPolicies = 5;
  electGovernment(g3.mgr, g3.room, g3.players, g3.players[1].id);
  assert.equal(g3.mgr.sh.handlePresidentDiscard(g3.room, g3.players[0].id, 0).ok, true);
  assert.equal(g3.mgr.sh.handleChancellorEnact(g3.room, g3.players[1].id, 0).ok, true);
  assert.equal(g3.room.phase, SH_PHASES.GAME_OVER);
  assert.equal(g3.room.sh.winner, SH_PARTIES.FASCIST);
});

test('6. Presidential Powers: Peek (5-6p), Investigate (7-8p, no repeat, Hitler shows Fascist), Special Election order return, Execution', (t) => {
  // 6a. Policy Peek on 5-6p slot 3
  const g5 = setupSHGame(
    t,
    ['P0', 'P1', 'P2', 'P3', 'P4'],
    ['LIBERAL', 'LIBERAL', 'LIBERAL', 'FASCIST', 'HITLER'],
    {
      presidentIndex: 0,
      drawPile: ['FASCIST', 'FASCIST', 'FASCIST', 'LIBERAL', 'FASCIST', 'LIBERAL'],
    },
  );
  assert.equal(getFascistTrack(5)[2].power, SH_POWERS.PEEK);
  g5.room.sh.fascistPolicies = 2;
  electGovernment(g5.mgr, g5.room, g5.players, g5.players[1].id);
  assert.equal(g5.mgr.sh.handlePresidentDiscard(g5.room, g5.players[0].id, 0).ok, true);
  assert.equal(g5.mgr.sh.handleChancellorEnact(g5.room, g5.players[1].id, 0).ok, true);
  assert.equal(g5.room.phase, SH_PHASES.SH_EXEC_PEEK);

  const presPeek = g5.mgr.sanitizeStateForPlayer(g5.room, g5.players[0].id);
  const otherPeek = g5.mgr.sanitizeStateForPlayer(g5.room, g5.players[1].id);
  assert.deepEqual(presPeek.execView.peekCards, ['LIBERAL', 'FASCIST', 'LIBERAL']);
  assert.equal(otherPeek.execView.peekCards, null);
  assert.equal(g5.mgr.sh.handleExecDone(g5.room, g5.players[0].id).ok, true);
  assert.equal(g5.room.phase, SH_PHASES.SH_NOMINATE);

  // 6b. 7-player game: Investigate Hitler shows FASCIST party, cannot re-investigate, Special Election returns to clockwise after P1, Execution kills non-Hitler silently and Hitler wins
  const g7 = setupSHGame(
    t,
    ['P0', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6'],
    ['LIBERAL', 'LIBERAL', 'LIBERAL', 'LIBERAL', 'FASCIST', 'FASCIST', 'HITLER'],
    {
      presidentIndex: 0,
      drawPile: [
        'FASCIST', 'FASCIST', 'FASCIST', // round 1 -> slot 2 Investigate
        'FASCIST', 'FASCIST', 'FASCIST', // round 2 -> slot 3 Special Election
        'FASCIST', 'FASCIST', 'FASCIST', // special round -> slot 4 Execution
        'FASCIST', 'FASCIST', 'FASCIST', // next -> slot 5 Execution
      ],
    },
  );
  g7.room.sh.fascistPolicies = 1;
  // Round 1 (P0 pres): enact 2nd Fascist -> Investigate
  electGovernment(g7.mgr, g7.room, g7.players, g7.players[1].id);
  g7.mgr.sh.handlePresidentDiscard(g7.room, g7.players[0].id, 0);
  g7.mgr.sh.handleChancellorEnact(g7.room, g7.players[1].id, 0);
  assert.equal(g7.room.phase, SH_PHASES.SH_EXEC_INVESTIGATE);

  // Investigate Hitler (P6) -> party is FASCIST (not HITLER)
  assert.equal(g7.mgr.sh.handleExecAction(g7.room, g7.players[0].id, g7.players[6].id).ok, true);
  assert.equal(g7.room.phase, SH_PHASES.SH_EXEC_INVESTIGATE_RESULT);
  const invView = g7.mgr.sanitizeStateForPlayer(g7.room, g7.players[0].id);
  assert.equal(invView.execView.investigateResult.party, SH_PARTIES.FASCIST);
  assert.equal(g7.mgr.sh.handleExecDone(g7.room, g7.players[0].id).ok, true);

  // Round 2 (P1 pres): enact 3rd Fascist -> Special Election
  assert.equal(g7.room.sh.presidentIndex, 1);
  electGovernment(g7.mgr, g7.room, g7.players, g7.players[2].id);
  g7.mgr.sh.handlePresidentDiscard(g7.room, g7.players[1].id, 0);
  g7.mgr.sh.handleChancellorEnact(g7.room, g7.players[2].id, 0);
  assert.equal(g7.room.phase, SH_PHASES.SH_EXEC_SPECIAL_ELECTION);

  // P1 picks P4 as Special President
  assert.equal(g7.mgr.sh.handleExecAction(g7.room, g7.players[1].id, g7.players[4].id).ok, true);
  assert.equal(g7.room.phase, SH_PHASES.SH_NOMINATE);
  assert.equal(g7.room.sh.presidentIndex, 4);

  // P4 nominates P0 -> enacts 4th Fascist -> Execution!
  electGovernment(g7.mgr, g7.room, g7.players, g7.players[0].id);
  g7.mgr.sh.handlePresidentDiscard(g7.room, g7.players[4].id, 0);
  g7.mgr.sh.handleChancellorEnact(g7.room, g7.players[0].id, 0);
  assert.equal(g7.room.phase, SH_PHASES.SH_EXEC_KILL);

  // P4 executes P3 (LIBERAL) -> stays hidden, presidency returns clockwise after P1 => P2!
  assert.equal(g7.mgr.sh.handleExecAction(g7.room, g7.players[4].id, g7.players[3].id).ok, true);
  assert.equal(g7.players[3].alive, false);
  assert.equal(g7.room.sh.presidentIndex, 2);
  const pubView = g7.mgr.sanitizeStateForPlayer(g7.room, g7.players[0].id);
  assert.equal(pubView.players[3].role, null);

  // P2 enacts 5th Fascist -> Execution -> kills Hitler (P6) -> Liberals win!
  electGovernment(g7.mgr, g7.room, g7.players, g7.players[5].id);
  g7.mgr.sh.handlePresidentDiscard(g7.room, g7.players[2].id, 0);
  g7.mgr.sh.handleChancellorEnact(g7.room, g7.players[5].id, 0);
  assert.equal(g7.room.phase, SH_PHASES.SH_EXEC_KILL);
  assert.equal(g7.mgr.sh.handleExecAction(g7.room, g7.players[2].id, g7.players[6].id).ok, true);
  assert.equal(g7.room.phase, SH_PHASES.GAME_OVER);
  assert.equal(g7.room.sh.winner, SH_PARTIES.LIBERAL);
});

test('7. Veto power at 5 Fascist policies (reject forces enact; approve increments tracker & discards both)', (t) => {
  const { mgr, room, players } = setupSHGame(
    t,
    ['P0', 'P1', 'P2', 'P3', 'P4'],
    ['LIBERAL', 'LIBERAL', 'LIBERAL', 'FASCIST', 'HITLER'],
    {
      presidentIndex: 0,
      drawPile: ['FASCIST', 'FASCIST', 'FASCIST', 'FASCIST', 'FASCIST', 'LIBERAL'],
    },
  );
  room.sh.fascistPolicies = 5;

  // Veto rejected -> Chancellor cannot veto again and must enact
  electGovernment(mgr, room, players, players[1].id);
  assert.equal(mgr.sh.handlePresidentDiscard(room, players[0].id, 0).ok, true);
  assert.equal(mgr.sh.handleChancellorVeto(room, players[1].id).ok, true);
  assert.equal(room.phase, SH_PHASES.SH_LEG_VETO_CONFIRM);
  assert.equal(mgr.sh.handlePresidentVetoDecision(room, players[0].id, false).ok, true);
  assert.equal(room.phase, SH_PHASES.SH_LEG_CHANCELLOR);
  assert.equal(mgr.sh.handleChancellorVeto(room, players[1].id).ok, false);

  // Now test Veto approved -> resets cleanly in a new game
  const g2 = setupSHGame(
    t,
    ['P0', 'P1', 'P2', 'P3', 'P4'],
    ['LIBERAL', 'LIBERAL', 'LIBERAL', 'FASCIST', 'HITLER'],
    {
      presidentIndex: 0,
      drawPile: ['FASCIST', 'FASCIST', 'FASCIST', 'LIBERAL', 'LIBERAL', 'LIBERAL'],
    },
  );
  g2.room.sh.fascistPolicies = 5;
  electGovernment(g2.mgr, g2.room, g2.players, g2.players[1].id);
  g2.mgr.sh.handlePresidentDiscard(g2.room, g2.players[0].id, 0);
  g2.mgr.sh.handleChancellorVeto(g2.room, g2.players[1].id);
  assert.equal(g2.mgr.sh.handlePresidentVetoDecision(g2.room, g2.players[0].id, true).ok, true);
  assert.equal(g2.room.sh.electionTracker, 1);
  assert.equal(g2.room.sh.fascistPolicies, 5);
  assert.equal(g2.room.sh.discardPile.length, 3);
  assert.equal(g2.room.phase, SH_PHASES.SH_NOMINATE);
});

test('8. Chat isolation: Legislative silence for President/Chancellor & dead channel for executed players', (t) => {
  const { mgr, room, players } = setupSHGame(
    t,
    ['P0', 'P1', 'P2', 'P3', 'P4'],
    ['LIBERAL', 'LIBERAL', 'LIBERAL', 'FASCIST', 'HITLER'],
    {
      presidentIndex: 0,
      drawPile: ['LIBERAL', 'LIBERAL', 'LIBERAL', 'FASCIST', 'FASCIST', 'FASCIST'],
    },
  );

  // P0 and P1 can chat in Nominate
  assert.equal(mgr.sh.handleChat(room, players[0].id, 'table', 'Xin chào').ok, true);
  // Alive cannot chat in dead channel
  assert.equal(mgr.sh.handleChat(room, players[0].id, 'dead', 'Ma ơi').ok, false);

  electGovernment(mgr, room, players, players[1].id);
  assert.equal(room.phase, SH_PHASES.SH_LEG_PRESIDENT);

  // President P0 & Chancellor P1 are silenced during Legislative, P2 can still chat
  assert.equal(mgr.sh.handleChat(room, players[0].id, 'table', 'Tôi bốc 3 đỏ').ok, false);
  assert.equal(mgr.sh.handleChat(room, players[1].id, 'table', 'Đưa tôi xanh nhé').ok, false);
  assert.equal(mgr.sh.handleChat(room, players[2].id, 'table', 'Đang theo dõi!').ok, true);

  // Executed player P4 is blocked from table chat and isolated to dead chat
  players[4].alive = false;
  assert.equal(mgr.sh.handleChat(room, players[4].id, 'table', 'Cứu tôi').ok, false);
  assert.equal(mgr.sh.handleChat(room, players[4].id, 'dead', 'Bàn này căng quá').ok, true);

  const aliveView = mgr.sanitizeStateForPlayer(room, players[2].id);
  const deadView = mgr.sanitizeStateForPlayer(room, players[4].id);
  assert.equal(aliveView.chat.dead, null);
  assert.equal(deadView.chat.dead.length, 1);
});

async function waitForCondition(fn, timeoutMs = 1500) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (fn()) return true;
    await waitMs(15);
  }
  return fn();
}

test('9. Lobby election timer config, timeout auto-resolution & RoomManager game switching', async (t) => {
  const { mgr, room, players } = setupSHGame(
    t,
    ['P0', 'P1', 'P2', 'P3', 'P4'],
    ['LIBERAL', 'LIBERAL', 'LIBERAL', 'FASCIST', 'HITLER'],
    {
      stayInReveal: true,
      electionTimerSec: 45,
      timers: {
        ROLE_REVEAL: 40,
        FIRST_PLAYER_PICK: 40,
        FIRST_PLAYER_RESULT: 40,
        NOMINATE: 50,
        VOTE: 50,
        VOTE_RESULT: 40,
      },
    },
  );

  assert.equal(room.shConfig.electionTimerSec, 45);
  // Reveal timed out -> SH_FIRST_PRESIDENT_PICK -> SH_FIRST_PRESIDENT_RESULT -> SH_NOMINATE
  assert.equal(await waitForCondition(() => room.phase === SH_PHASES.SH_FIRST_PRESIDENT_PICK), true);
  assert.equal(await waitForCondition(() => room.phase === SH_PHASES.SH_FIRST_PRESIDENT_RESULT), true);
  assert.equal(await waitForCondition(() => room.phase === SH_PHASES.SH_NOMINATE), true);

  // Nominate timed out -> auto-nominated -> SH_VOTE
  assert.equal(await waitForCondition(() => room.phase === SH_PHASES.SH_VOTE), true);

  // Vote timed out (all NEIN) -> Vote result timed out -> back to SH_NOMINATE with tracker=1
  assert.equal(
    await waitForCondition(() => room.phase === SH_PHASES.SH_NOMINATE && room.sh.electionTracker === 1),
    true,
  );

  // Switch back to lobby and switch to Werewolf
  room.phase = SH_PHASES.GAME_OVER;
  assert.equal(mgr.restartToLobby(room, players[0].id).ok, true);
  assert.equal(room.phase, SH_PHASES.LOBBY);
  assert.equal(mgr.selectGame(room, players[0].id, GAME_TYPES.WEREWOLF).ok, true);
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
});

test('10. Lobby config exposes all 3 boardPreviews (5-6, 7-8, 9-10) even with 1 player', (t) => {
  const mgr = createRoomManager(() => {}, { secretHitler: FAST_SH_TIMERS });
  const room = mgr.createRoom('SHPV');
  t.after(() => mgr.destroyRoom(room));

  const hostRes = mgr.addPlayer(room, 'Host', 'sock-host');
  assert.equal(hostRes.ok, true);
  assert.equal(mgr.selectGame(room, hostRes.player.id, GAME_TYPES.SECRET_HITLER).ok, true);

  const view = mgr.sanitizeStateForPlayer(room, hostRes.player.id);
  const cfg = view.shConfig;
  assert.equal(cfg.validation.ok, false);
  assert.equal(Array.isArray(cfg.boardPreviews), true);
  assert.equal(cfg.boardPreviews.length, 3);
  assert.deepEqual(
    cfg.boardPreviews.map((b) => b.key),
    ['5-6', '7-8', '9-10'],
  );

  const [b56, b78, b910] = cfg.boardPreviews;
  assert.equal(b56.hitlerKnowsFascists, true);
  assert.equal(b56.fascistTrack[2].power, SH_POWERS.PEEK);
  assert.equal(b78.hitlerKnowsFascists, false);
  assert.equal(b78.fascistTrack[1].power, SH_POWERS.INVESTIGATE);
  assert.equal(b78.fascistTrack[2].power, SH_POWERS.SPECIAL_ELECTION);
  assert.equal(b910.hitlerKnowsFascists, false);
  assert.equal(b910.fascistTrack[0].power, SH_POWERS.INVESTIGATE);
  assert.equal(b910.fascistTrack[1].power, SH_POWERS.INVESTIGATE);
  assert.equal(b910.distributions.length, 2);
  assert.deepEqual(b910.distributions[1], { players: 10, liberal: 6, fascist: 3, hitler: 1 });
});

test('11. Secret Hitler fxEvents emit structured cues without leaking secrets & keep monotonic seq across restart', (t) => {
  const { mgr, room, players } = setupSHGame(
    t,
    ['P0', 'P1', 'P2', 'P3', 'P4'],
    ['LIBERAL', 'LIBERAL', 'LIBERAL', 'FASCIST', 'HITLER'],
    {
      presidentIndex: 0,
      drawPile: ['FASCIST', 'FASCIST', 'FASCIST', 'LIBERAL', 'FASCIST', 'LIBERAL'],
    },
  );

  const initialView = mgr.sanitizeStateForPlayer(room, players[0].id);
  const initialTypes = initialView.fxEvents.map((e) => e.type);
  assert.equal(initialTypes.includes('DEAL_ROLES'), true);
  assert.equal(initialTypes.includes('PRESIDENT_SELECT'), true);

  // Set 2 Fascist policies so next Fascist policy triggers PEEK
  room.sh.fascistPolicies = 2;
  electGovernment(mgr, room, players, players[1].id);
  assert.equal(mgr.sh.handlePresidentDiscard(room, players[0].id, 0).ok, true);
  assert.equal(mgr.sh.handleChancellorEnact(room, players[1].id, 0).ok, true);
  assert.equal(room.phase, SH_PHASES.SH_EXEC_PEEK);

  const viewOther = mgr.sanitizeStateForPlayer(room, players[2].id);
  const types = viewOther.fxEvents.map((e) => e.type);
  assert.equal(types.includes('NOMINATE'), true);
  assert.equal(types.includes('VOTE_REVEAL'), true);
  assert.equal(types.includes('LEG_DRAW'), true);
  assert.equal(types.includes('LEG_PASS'), true);
  assert.equal(types.includes('POLICY_ENACT'), true);
  assert.equal(types.includes('EXEC_PEEK'), true);

  // Privacy: EXEC_PEEK must never expose peekCards; LEG_DRAW/LEG_PASS must not expose card colors
  const peekEv = viewOther.fxEvents.find((e) => e.type === 'EXEC_PEEK');
  assert.equal(peekEv.peekCards, undefined);
  const legDrawEv = viewOther.fxEvents.find((e) => e.type === 'LEG_DRAW');
  assert.equal(legDrawEv.cards, undefined);

  // Finish game & restart -> monotonic _shFxSeq preserved
  const seqBeforeRestart = room._shFxSeq;
  room.phase = SH_PHASES.GAME_OVER;
  assert.equal(mgr.restartToLobby(room, players[0].id).ok, true);
  assert.equal(room._shFxEvents.length, 0);
  assert.equal(room._shFxSeq, seqBeforeRestart);
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  assert.ok(room._shFxSeq > seqBeforeRestart);
});

test('12. Seat reactions (sh:react): TRUST/SUSPECT, 2s cooldown, dead/self guards & Legislative silence', async (t) => {
  const { mgr, room, players } = setupSHGame(
    t,
    ['P0', 'P1', 'P2', 'P3', 'P4'],
    ['LIBERAL', 'LIBERAL', 'LIBERAL', 'FASCIST', 'HITLER'],
    {
      presidentIndex: 0,
      drawPile: ['LIBERAL', 'LIBERAL', 'LIBERAL', 'FASCIST', 'FASCIST', 'FASCIST'],
    },
  );

  // Invalid reaction / self-target rejected
  assert.equal(mgr.sh.handleReaction(room, players[0].id, players[0].id, 'TRUST').ok, false);
  assert.equal(mgr.sh.handleReaction(room, players[0].id, players[1].id, 'LOVE').ok, false);

  // Valid reaction succeeds & pushes SEAT_REACTION
  assert.equal(mgr.sh.handleReaction(room, players[0].id, players[1].id, 'TRUST').ok, true);
  const view1 = mgr.sanitizeStateForPlayer(room, players[2].id);
  const reactEv = view1.fxEvents.find((e) => e.type === 'SEAT_REACTION');
  assert.ok(reactEv);
  assert.equal(reactEv.fromId, players[0].id);
  assert.equal(reactEv.toId, players[1].id);
  assert.equal(reactEv.reaction, 'TRUST');

  // Cooldown blocks immediate second reaction from P0
  assert.equal(mgr.sh.handleReaction(room, players[0].id, players[2].id, 'SUSPECT').ok, false);

  // Enter Legislative session (P0 President, P1 Chancellor)
  electGovernment(mgr, room, players, players[1].id);
  assert.equal(room.phase, SH_PHASES.SH_LEG_PRESIDENT);

  // P0 & P1 silenced during Legislative; P2 can react freely
  assert.equal(mgr.sh.handleReaction(room, players[1].id, players[2].id, 'TRUST').ok, false);
  assert.equal(mgr.sanitizeStateForPlayer(room, players[1].id).canReact, false);
  assert.equal(mgr.sanitizeStateForPlayer(room, players[2].id).canReact, true);
  assert.equal(mgr.sh.handleReaction(room, players[2].id, players[3].id, 'SUSPECT').ok, true);

  // Dead player cannot send or receive reactions
  players[4].alive = false;
  assert.equal(mgr.sh.handleReaction(room, players[4].id, players[2].id, 'TRUST').ok, false);
  assert.equal(mgr.sh.handleReaction(room, players[3].id, players[4].id, 'TRUST').ok, false);
});
