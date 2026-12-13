'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createRoomManager, GAME_TYPES } = require('../game/roomManager');
const { BaseGame } = require('../game/baseGame');
const { WW_PHASES, WW_TEAMS, getRecommendedRoleCounts } = require('../game/werewolf/rules');

const FAST_WW_TIMERS = {
  ROLE_REVEAL: 5000,
  NIGHT_TURN: 60000,
  WOLF_TIEBREAK: 60000,
  HUNTER_SHOT: 60000,
  DAY_DISCUSSION: 60000,
  DAY_VOTE: 60000,
  FAKE_STEP_MIN: 30,
  FAKE_STEP_MAX: 40,
  MIN_MASK: 0,
  INSPECT_READ_MS: 5000,
};

function setupWWGame(t, names, roleAssignment, options = {}) {
  const timers = { ...FAST_WW_TIMERS, ...(options.timers || {}) };
  const mgr = createRoomManager(() => {}, { werewolf: timers });
  const room = mgr.createRoom('WW01');
  t.after(() => mgr.destroyRoom(room));

  const players = names.map((name, i) => {
    const res = mgr.addPlayer(room, name, `sock-${i}`);
    assert.equal(res.ok, true);
    return res.player;
  });

  assert.equal(mgr.selectGame(room, players[0].id, GAME_TYPES.WEREWOLF).ok, true);

  const roleCounts = {};
  for (const r of roleAssignment) {
    roleCounts[r] = (roleCounts[r] || 0) + 1;
  }

  const cfgRes = mgr.updateConfig(room, players[0].id, {
    mode: 'custom',
    roleCounts,
    revealRoleOnDeath: Boolean(options.revealRoleOnDeath),
    guardSelfProtect: options.guardSelfProtect !== undefined ? options.guardSelfProtect : true,
  });
  assert.equal(cfgRes.ok, true, cfgRes.error);

  const startRes = mgr.startGame(room, players[0].id);
  assert.equal(startRes.ok, true, startRes.error);

  // Override random role assignment deterministically for test predictability
  players.forEach((p, idx) => {
    const r = roleAssignment[idx];
    const ps = room.ww.playerState[p.id];
    ps.role = r;
    ps.savePotionLeft = r === 'WITCH';
    ps.poisonPotionLeft = r === 'WITCH';
  });

  if (!options.stayInReveal) {
    assert.equal(mgr.ww.handleSkipReveal(room, players[0].id).ok, true);
  }

  return { mgr, room, players };
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test('1. Multi-game room manager: 10 players, switch coup <-> werewolf, enforce limits & restart', (t) => {
  const mgr = createRoomManager(() => {}, { werewolf: FAST_WW_TIMERS });
  const room = mgr.createRoom('MULTI1');
  t.after(() => mgr.destroyRoom(room));

  const players = [];
  for (let i = 0; i < 10; i += 1) {
    const res = mgr.addPlayer(room, `P${i + 1}`, `s-${i}`);
    assert.equal(res.ok, true);
    players.push(res.player);
  }
  assert.equal(mgr.addPlayer(room, 'P11', 's-11').ok, false);

  // Default game is Coup, which rejects >8 players
  const coupFail = mgr.startGame(room, players[0].id);
  assert.equal(coupFail.ok, false);

  // Switch to Werewolf -> starts cleanly with 10 players
  assert.equal(mgr.selectGame(room, players[0].id, GAME_TYPES.WEREWOLF).ok, true);
  const wwStart = mgr.startGame(room, players[0].id);
  assert.equal(wwStart.ok, true, wwStart.error);
  assert.equal(room.phase, WW_PHASES.WW_ROLE_REVEAL);

  // Finish game and restart to lobby, kick 4 players to 6, switch to Coup and start
  room.phase = WW_PHASES.GAME_OVER;
  assert.equal(mgr.restartToLobby(room, players[0].id).ok, true);
  assert.equal(room.phase, WW_PHASES.LOBBY);

  for (let i = 6; i < 10; i += 1) {
    assert.equal(mgr.kickPlayerInLobby(room, players[0].id, players[i].id).ok, true);
  }
  assert.equal(mgr.selectGame(room, players[0].id, GAME_TYPES.COUP).ok, true);
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  assert.equal(room.gameType, GAME_TYPES.COUP);
});

test('2. Werewolf config: presets 5-10 sum accurately & invalid custom configs rejected', (t) => {
  for (let n = 5; n <= 10; n += 1) {
    const preset = getRecommendedRoleCounts(n);
    const total = Object.values(preset).reduce((a, b) => a + b, 0);
    assert.equal(total, n);
  }

  const mgr = createRoomManager(() => {}, { werewolf: FAST_WW_TIMERS });
  const room = mgr.createRoom('CFG1');
  t.after(() => mgr.destroyRoom(room));
  const players = ['A', 'B', 'C', 'D'].map((n, i) => mgr.addPlayer(room, n, `s-${i}`).player);

  assert.equal(mgr.selectGame(room, players[0].id, GAME_TYPES.WEREWOLF).ok, true);
  // <5 players rejected
  assert.equal(mgr.startGame(room, players[0].id).ok, false);

  const p5 = mgr.addPlayer(room, 'E', 's-4').player;
  players.push(p5);

  // Wolves >= nonWolves rejected
  mgr.updateConfig(room, players[0].id, {
    mode: 'custom',
    roleCounts: { WEREWOLF: 3, VILLAGER: 2 },
  });
  assert.equal(mgr.startGame(room, players[0].id).ok, false);

  // Wrong sum rejected
  mgr.updateConfig(room, players[0].id, {
    mode: 'custom',
    roleCounts: { WEREWOLF: 1, VILLAGER: 3 },
  });
  assert.equal(mgr.startGame(room, players[0].id).ok, false);
});

test('3. Privacy & Wolf teammate exact role names (WOLF_SEER, CURSED_WOLF, STEALTH_WOLF)', (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['W1', 'W2', 'W3', 'V1', 'V2', 'V3', 'V4'],
    ['WOLF_SEER', 'CURSED_WOLF', 'STEALTH_WOLF', 'VILLAGER', 'VILLAGER', 'VILLAGER', 'VILLAGER'],
  );

  const wolfState = mgr.sanitizeStateForPlayer(room, players[0].id);
  assert.equal(wolfState.myState.wolfTeammates.length, 3);
  const rolesSeen = wolfState.myState.wolfTeammates.map((m) => m.roleId).sort();
  assert.deepEqual(rolesSeen, ['CURSED_WOLF', 'STEALTH_WOLF', 'WOLF_SEER']);

  const villagerState = mgr.sanitizeStateForPlayer(room, players[3].id);
  const otherRoles = villagerState.players.filter((p) => !p.isSelf).map((p) => p.role);
  assert.equal(otherRoles.every((r) => r === null), true);
  assert.equal(villagerState.chat.wolves, null);
});

test('4. Wolf tie-break (+30s) -> still tied -> no kill tonight & explicit notice to Wolves only', async (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['W1', 'W2', 'V1', 'V2', 'V3'],
    ['WEREWOLF', 'WOLF_SEER', 'VILLAGER', 'VILLAGER', 'VILLAGER'],
    { timers: { NIGHT_TURN: 60, WOLF_TIEBREAK: 60 } },
  );
  const [w1, w2, v1, v2] = players;
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_WOLVES);

  assert.equal(mgr.ww.handleWolfVote(room, w1.id, v1.id, false).ok, true);
  assert.equal(mgr.ww.handleWolfVote(room, w2.id, v2.id, false).ok, true);

  await waitMs(90);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_WOLVES_TIEBREAK);

  const wolfViewTie = mgr.sanitizeStateForPlayer(room, w1.id);
  assert.equal(wolfViewTie.nightView.wolfSection.tieBreak, true);
  const villagerViewTie = mgr.sanitizeStateForPlayer(room, v1.id);
  assert.equal(villagerViewTie.nightView.wolfSection, null);

  await waitMs(150);
  // Night ends with no kill because Wolves stayed tied, enters Day 1 Discussion
  assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);
  assert.equal(players.every((p) => p.alive), true);
  assert.equal(
    room.ww.chat.wolves.some((m) => m.text.includes('KHÔNG cắn ai')),
    true,
  );
});

test('5. Wolf tie-break (+30s) -> Wolves agree in overtime -> target is bitten', async (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['W1', 'W2', 'V1', 'V2', 'V3', 'V4'],
    ['WEREWOLF', 'WEREWOLF', 'VILLAGER', 'VILLAGER', 'VILLAGER', 'VILLAGER'],
    { timers: { NIGHT_TURN: 60, WOLF_TIEBREAK: 400 } },
  );
  const [w1, w2, v1, v2] = players;

  assert.equal(mgr.ww.handleWolfVote(room, w1.id, v1.id, false).ok, true);
  assert.equal(mgr.ww.handleWolfVote(room, w2.id, v2.id, false).ok, true);

  await waitMs(90);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_WOLVES_TIEBREAK);

  // Break tie by both locking onto v1
  assert.equal(mgr.ww.handleWolfVote(room, w2.id, v1.id, true).ok, true);
  assert.equal(mgr.ww.handleWolfVote(room, w1.id, v1.id, true).ok, true);

  assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);
  assert.equal(v1.alive, false);
});

test('6. Guard self-protect Night 1, blocked Night 2 consecutive, blocks Wolf bite & Cursed Wolf', (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['G', 'W', 'CW', 'V1', 'V2'],
    ['GUARD', 'WEREWOLF', 'CURSED_WOLF', 'VILLAGER', 'VILLAGER'],
  );
  const [g, w, cw, v1] = players;

  assert.equal(room.phase, WW_PHASES.WW_NIGHT_GUARD);
  assert.equal(mgr.ww.handleNightAction(room, g.id, { targetId: g.id }).ok, true);

  assert.equal(room.phase, WW_PHASES.WW_NIGHT_WOLVES);
  assert.equal(mgr.ww.handleWolfVote(room, w.id, g.id, true).ok, true);
  assert.equal(mgr.ww.handleWolfVote(room, cw.id, g.id, true).ok, true);

  // Cursed Wolf wakes up, sees NO valid victim because Guard blocked
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_CURSED_WOLF);
  const cwView = mgr.sanitizeStateForPlayer(room, cw.id);
  assert.equal(cwView.nightView.cursedSection.victimId, null);
  assert.equal(mgr.ww.handleNightAction(room, cw.id, { decision: 'CURSE' }).ok, false);
  assert.equal(mgr.ww.handleNightAction(room, cw.id, { decision: 'SKIP' }).ok, true);

  assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);
  assert.equal(g.alive, true);

  // Skip to Night 2: Guard cannot protect self two nights in a row
  assert.equal(mgr.ww.handleToggleStopDiscussion(room, g.id).ok, true);
  assert.equal(mgr.ww.handleToggleStopDiscussion(room, w.id).ok, true);
  assert.equal(mgr.ww.handleToggleStopDiscussion(room, v1.id).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_DAY_VOTE);
  // 3/5 locked SKIP (>50%) advances straight to Night 2
  for (const p of players.slice(0, 3)) {
    assert.equal(mgr.ww.handleDayVote(room, p.id, 'SKIP').ok, true);
  }
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_GUARD);
  assert.equal(mgr.ww.handleNightAction(room, g.id, { targetId: g.id }).ok, false);
});

test('7. Stealth Wolf fools Seer into Phe Dan, while Wolf Seer sees exact role name', (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['SW', 'WS', 'S', 'Wi', 'V1'],
    ['STEALTH_WOLF', 'WOLF_SEER', 'SEER', 'WITCH', 'VILLAGER'],
  );
  const [sw, ws, s, wi, v1] = players;

  assert.equal(room.phase, WW_PHASES.WW_NIGHT_WOLVES);
  assert.equal(mgr.ww.handleWolfVote(room, sw.id, v1.id, true).ok, true);
  assert.equal(mgr.ww.handleWolfVote(room, ws.id, v1.id, true).ok, true);

  assert.equal(room.phase, WW_PHASES.WW_NIGHT_WOLF_SEER);
  assert.equal(mgr.ww.handleNightAction(room, ws.id, { targetId: wi.id }).ok, true);
  const wsView = mgr.sanitizeStateForPlayer(room, ws.id);
  assert.equal(wsView.nightView.wolfSeerSection.result.roleId, 'WITCH');
  assert.equal(mgr.ww.handleNightAction(room, ws.id, { done: true }).ok, true);

  assert.equal(room.phase, WW_PHASES.WW_NIGHT_SEER);
  assert.equal(mgr.ww.handleNightAction(room, s.id, { targetId: sw.id }).ok, true);
  const sView = mgr.sanitizeStateForPlayer(room, s.id);
  assert.equal(sView.nightView.seerSection.result.teamResult, WW_TEAMS.VILLAGE);
  assert.equal(sView.nightView.seerSection.result.teamLabel, 'Phe Dân');
});

test('8. Witch uses BOTH Save (self-save) AND Poison in the same night', (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['W', 'Wi', 'V1', 'V2', 'V3'],
    ['WEREWOLF', 'WITCH', 'VILLAGER', 'VILLAGER', 'VILLAGER'],
  );
  const [w, wi, v1] = players;

  assert.equal(mgr.ww.handleWolfVote(room, w.id, wi.id, true).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_WITCH);

  const wiView = mgr.sanitizeStateForPlayer(room, wi.id);
  assert.equal(wiView.nightView.witchSection.victimId, wi.id);

  assert.equal(mgr.ww.handleNightAction(room, wi.id, { save: true, poisonTargetId: v1.id }).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);
  assert.equal(wi.alive, true);
  assert.equal(v1.alive, false);
  assert.equal(room.ww.playerState[wi.id].savePotionLeft, false);
  assert.equal(room.ww.playerState[wi.id].poisonPotionLeft, false);
});

test('9. Cursed Wolf converts victim into WEREWOLF; Witch does not see victim as dying', (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['CW', 'Wi', 'V1', 'V2', 'V3', 'V4'],
    ['CURSED_WOLF', 'WITCH', 'VILLAGER', 'VILLAGER', 'VILLAGER', 'VILLAGER'],
  );
  const [cw, wi, v1] = players;

  assert.equal(mgr.ww.handleWolfVote(room, cw.id, v1.id, true).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_CURSED_WOLF);
  assert.equal(mgr.ww.handleNightAction(room, cw.id, { decision: 'CURSE' }).ok, true);

  assert.equal(room.phase, WW_PHASES.WW_NIGHT_WITCH);
  const wiView = mgr.sanitizeStateForPlayer(room, wi.id);
  assert.equal(wiView.nightView.witchSection.victimId, null);
  assert.equal(mgr.ww.handleNightAction(room, wi.id, { save: false, poisonTargetId: null }).ok, true);

  assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);
  assert.equal(v1.alive, true);
  assert.equal(room.ww.playerState[v1.id].role, 'WEREWOLF');

  const v1View = mgr.sanitizeStateForPlayer(room, v1.id);
  assert.equal(v1View.myState.wasConverted, true);
  assert.equal(v1View.myState.wolfTeammates.length, 2);
  assert.ok(Array.isArray(v1View.chat.wolves));
});

test('10. Mute Witch silences target for next Day and cannot mute same target 2 nights in a row', (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['W', 'MW', 'V1', 'V2', 'V3'],
    ['WEREWOLF', 'MUTE_WITCH', 'VILLAGER', 'VILLAGER', 'VILLAGER'],
  );
  const [w, mw, v1, v2] = players;

  assert.equal(mgr.ww.handleWolfVote(room, w.id, v2.id, true).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_MUTE_WITCH);
  assert.equal(mgr.ww.handleNightAction(room, mw.id, { targetId: v1.id }).ok, true);

  assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);
  assert.equal(room.ww.mutedPlayerId, v1.id);

  // Muted player cannot send village chat
  const mutedChat = mgr.ww.handleChat(room, v1.id, 'village', 'Cứu tôi!');
  assert.equal(mutedChat.ok, false);

  // Advance to Night 2 and verify v1 cannot be muted consecutively
  assert.equal(mgr.ww.handleToggleStopDiscussion(room, w.id).ok, true);
  assert.equal(mgr.ww.handleToggleStopDiscussion(room, mw.id).ok, true);
  assert.equal(mgr.ww.handleToggleStopDiscussion(room, v1.id).ok, true);
  for (const p of players) {
    if (p.alive) mgr.ww.handleDayVote(room, p.id, 'SKIP');
  }
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_WOLVES);
  assert.equal(mgr.ww.handleWolfVote(room, w.id, players[4].id, true).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_MUTE_WITCH);
  assert.equal(mgr.ww.handleNightAction(room, mw.id, { targetId: v1.id }).ok, false);
});

test('11. Day Discussion >50% stop button moves straight to Day Vote', (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['W', 'V1', 'V2', 'V3', 'V4'],
    ['WEREWOLF', 'VILLAGER', 'VILLAGER', 'VILLAGER', 'VILLAGER'],
  );
  const [w, v1, v2, v3] = players;

  assert.equal(mgr.ww.handleWolfVote(room, w.id, v3.id, true).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);
  // 4 alive -> need 3 (> 50%)
  assert.equal(mgr.ww.handleToggleStopDiscussion(room, w.id).ok, true);
  assert.equal(mgr.ww.handleToggleStopDiscussion(room, v1.id).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);

  assert.equal(mgr.ww.handleToggleStopDiscussion(room, v2.id).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_DAY_VOTE);
});

test('12. Hunter killed at night opens WW_HUNTER_SHOT and kills chosen target', (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['W', 'H', 'V1', 'V2', 'V3'],
    ['WEREWOLF', 'HUNTER', 'VILLAGER', 'VILLAGER', 'VILLAGER'],
  );
  const [w, h] = players;

  assert.equal(mgr.ww.handleWolfVote(room, w.id, h.id, true).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_HUNTER_SHOT);
  assert.equal(room.ww.activeHunterId, h.id);

  assert.equal(mgr.ww.handleHunterShoot(room, h.id, w.id).ok, true);
  assert.equal(w.alive, false);
  assert.equal(room.phase, WW_PHASES.GAME_OVER);
  assert.equal(room.ww.winnerTeam, WW_TEAMS.VILLAGE);
});

test('13. Fool lynched during Day Vote wins immediately', (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['W', 'F', 'V1', 'V2', 'V3'],
    ['WEREWOLF', 'FOOL', 'VILLAGER', 'VILLAGER', 'VILLAGER'],
  );
  const [w, f, v1, v2, v3] = players;

  assert.equal(mgr.ww.handleWolfVote(room, w.id, v3.id, true).ok, true);
  assert.equal(mgr.ww.handleToggleStopDiscussion(room, w.id).ok, true);
  assert.equal(mgr.ww.handleToggleStopDiscussion(room, f.id).ok, true);
  assert.equal(mgr.ww.handleToggleStopDiscussion(room, v1.id).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_DAY_VOTE);

  assert.equal(mgr.ww.handleDayVote(room, f.id, 'SKIP').ok, true);
  assert.equal(mgr.ww.handleDayVote(room, w.id, f.id).ok, true);
  assert.equal(mgr.ww.handleDayVote(room, v1.id, f.id).ok, true);
  assert.equal(mgr.ww.handleDayVote(room, v2.id, f.id).ok, true);

  assert.equal(room.phase, WW_PHASES.GAME_OVER);
  assert.equal(room.ww.winnerTeam, WW_TEAMS.FOOL);
  assert.deepEqual(room.ww.winnerIds, [f.id]);
});

test('14. Hidden vs Reveal-on-death modes: masked fake step vs immediate skip', async (t) => {
  // Hidden mode: dead Seer still enters WW_NIGHT_SEER briefly
  const hidden = setupWWGame(
    t,
    ['W', 'S', 'V1', 'V2', 'V3'],
    ['WEREWOLF', 'SEER', 'VILLAGER', 'VILLAGER', 'VILLAGER'],
    { revealRoleOnDeath: false },
  );
  hidden.room.ww.playerState[hidden.players[1].id].alive = false;
  hidden.players[1].alive = false;
  assert.equal(hidden.mgr.ww.handleWolfVote(hidden.room, hidden.players[0].id, hidden.players[2].id, true).ok, true);
  assert.equal(hidden.room.phase, WW_PHASES.WW_NIGHT_SEER);
  await waitMs(70);
  assert.equal(hidden.room.phase, WW_PHASES.WW_DAY_DISCUSSION);

  // Reveal mode: dead Seer is skipped immediately & dead role is revealed
  const reveal = setupWWGame(
    t,
    ['W', 'S', 'V1', 'V2', 'V3'],
    ['WEREWOLF', 'SEER', 'VILLAGER', 'VILLAGER', 'VILLAGER'],
    { revealRoleOnDeath: true },
  );
  reveal.room.ww.playerState[reveal.players[1].id].alive = false;
  reveal.players[1].alive = false;
  reveal.room.ww.playerState[reveal.players[1].id].revealedRole = true;
  assert.equal(reveal.mgr.ww.handleWolfVote(reveal.room, reveal.players[0].id, reveal.players[2].id, true).ok, true);
  assert.equal(reveal.room.phase, WW_PHASES.WW_DAY_DISCUSSION);
  const v3View = reveal.mgr.sanitizeStateForPlayer(reveal.room, reveal.players[3].id);
  assert.equal(v3View.players[1].role, 'SEER');
});

test('15. Chat isolation: wolves, dead, and village day/night enforcement', (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['W', 'V1', 'V2', 'V3', 'V4'],
    ['WEREWOLF', 'VILLAGER', 'VILLAGER', 'VILLAGER', 'VILLAGER'],
  );
  const [w, v1, v2] = players;

  // At night: village chat rejected, wolf chat allowed for Wolf only, dead chat rejected for alive
  assert.equal(mgr.ww.handleChat(room, v1.id, 'village', 'Alo').ok, false);
  assert.equal(mgr.ww.handleChat(room, v1.id, 'wolves', 'Gâu').ok, false);
  assert.equal(mgr.ww.handleChat(room, w.id, 'wolves', 'Cắn V2 nhé').ok, true);
  assert.equal(mgr.ww.handleChat(room, v1.id, 'dead', 'Ma ơi').ok, false);

  assert.equal(mgr.ww.handleWolfVote(room, w.id, v2.id, true).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);

  // Day: alive can village chat, dead V2 can dead chat (not village chat)
  assert.equal(mgr.ww.handleChat(room, v1.id, 'village', 'Chào buổi sáng').ok, true);
  assert.equal(mgr.ww.handleChat(room, v2.id, 'village', 'Tôi chết rồi').ok, false);
  assert.equal(mgr.ww.handleChat(room, v2.id, 'dead', 'Chào phòng ma').ok, true);

  const v1State = mgr.sanitizeStateForPlayer(room, v1.id);
  assert.equal(v1State.chat.wolves, null);
  assert.equal(v1State.chat.dead, null);
  assert.equal(v1State.chat.village.length, 1);

  const v2State = mgr.sanitizeStateForPlayer(room, v2.id);
  assert.equal(v2State.chat.dead.length, 1);
  assert.equal(v2State.chat.wolves, null);
});

test('16. Day Vote 2-step select + confirm lock & majority >50% fast-finish', (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['W', 'V1', 'V2', 'V3', 'V4', 'V5'],
    ['WEREWOLF', 'VILLAGER', 'VILLAGER', 'VILLAGER', 'VILLAGER', 'VILLAGER'],
  );
  const [w, v1, v2, v3, v4, v5] = players;

  // Wolf bites v5 -> 5 alive (W, V1, V2, V3, V4), majority >50% = 3
  assert.equal(mgr.ww.handleWolfVote(room, w.id, v5.id, true).ok, true);
  assert.equal(mgr.ww.handleToggleStopDiscussion(room, v1.id).ok, true);
  assert.equal(mgr.ww.handleToggleStopDiscussion(room, v2.id).ok, true);
  assert.equal(mgr.ww.handleToggleStopDiscussion(room, v3.id).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_DAY_VOTE);

  // Unlocked selection does not finish even if all 5 selected
  assert.equal(mgr.ww.handleDayVote(room, v1.id, w.id, false).ok, true);
  assert.equal(mgr.ww.handleDayVote(room, v2.id, w.id, false).ok, true);
  assert.equal(mgr.ww.handleDayVote(room, v3.id, w.id, false).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_DAY_VOTE);

  // Can still switch unlocked vote before locking
  assert.equal(mgr.ww.handleDayVote(room, v1.id, v2.id, false).ok, true);
  assert.equal(mgr.ww.handleDayVote(room, v1.id, w.id, true).ok, true);
  assert.equal(mgr.ww.handleDayVote(room, v2.id, w.id, true).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_DAY_VOTE);

  // Locking after already locked is rejected
  assert.equal(mgr.ww.handleDayVote(room, v1.id, v2.id, true).ok, false);

  // 3rd locked vote on same target (>50% of 5) immediately resolves vote & ends game!
  assert.equal(mgr.ww.handleDayVote(room, v3.id, w.id, true).ok, true);
  assert.equal(w.alive, false);
  assert.equal(room.phase, WW_PHASES.GAME_OVER);
  assert.equal(room.ww.winnerTeam, WW_TEAMS.VILLAGE);
});

test('17. Plugin Registry extensibility: adding a new BaseGame class works without touching roomManager', (t) => {
  class MockBoardGame extends BaseGame {
    constructor() {
      super({
        id: 'mock_uno',
        name: 'UNO Thử Nghiệm',
        icon: '🎴',
        minPlayers: 2,
        maxPlayers: 6,
        events: ['mock:ping'],
      });
    }
    initRoom(room) {
      room.mockCfg = { deckSize: 108 };
      room.mockPings = 0;
    }
    updateConfig(room, requesterId, patch) {
      if (room.hostId !== requesterId) return { ok: false, error: 'Not host' };
      if (patch.deckSize) room.mockCfg.deckSize = patch.deckSize;
      return { ok: true };
    }
    startGame(room, requesterId) {
      if (room.hostId !== requesterId) return { ok: false, error: 'Not host' };
      room.phase = 'MOCK_PLAYING';
      return { ok: true };
    }
    handleEvent(room, _playerId, eventName, payload) {
      if (eventName === 'mock:ping') {
        room.mockPings += Number(payload.amount || 1);
        return { ok: true };
      }
      return super.handleEvent(room, _playerId, eventName, payload);
    }
    restartToLobby(room, requesterId) {
      if (room.hostId !== requesterId) return { ok: false, error: 'Not host' };
      room.phase = 'LOBBY';
      return { ok: true };
    }
    sanitizeLobbyConfig(room) {
      return { ...room.mockCfg };
    }
    sanitizeStateForPlayer(room, viewerPlayerId) {
      return {
        ...super.sanitizeStateForPlayer(room, viewerPlayerId),
        mockPings: room.mockPings,
      };
    }
  }

  const mgr = createRoomManager(() => {}, {}, { extraGames: [new MockBoardGame()] });
  const room = mgr.createRoom('PLUG1');
  t.after(() => mgr.destroyRoom(room));

  const p1 = mgr.addPlayer(room, 'Alice', 's1').player;
  const p2 = mgr.addPlayer(room, 'Bob', 's2').player;

  assert.equal(mgr.selectGame(room, p1.id, 'mock_uno').ok, true);
  assert.equal(mgr.updateConfig(room, p1.id, { deckSize: 54 }).ok, true);

  const lobbyView = mgr.sanitizeStateForPlayer(room, p1.id);
  assert.equal(lobbyView.availableGames.some((g) => g.id === 'mock_uno'), true);
  assert.equal(lobbyView.gameConfig.deckSize, 54);

  assert.equal(mgr.startGame(room, p1.id).ok, true);
  assert.equal(room.phase, 'MOCK_PLAYING');
  assert.equal(mgr.handleGameEvent(room, p2.id, 'mock:ping', { amount: 3 }).ok, true);
  assert.equal(mgr.sanitizeStateForPlayer(room, p1.id).mockPings, 3);
  assert.equal(mgr.restartToLobby(room, p1.id).ok, true);
  assert.equal(room.phase, 'LOBBY');
});

test('18. Werewolf seat reactions (ww:react): TRUST/SUSPECT/LYNCH, night block, mute block, dead/self guard, 2s cooldown', (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['W', 'MW', 'V1', 'V2', 'V3'],
    ['WEREWOLF', 'MUTE_WITCH', 'VILLAGER', 'VILLAGER', 'VILLAGER'],
  );
  const [w, mw, v1, v2, v3] = players;

  // Rejected during night phase
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_WOLVES);
  assert.equal(mgr.ww.handleReaction(room, v1.id, w.id, 'TRUST').ok, false);

  // Wolf kills v3, Mute Witch mutes v1 -> enter Day 1 Discussion
  assert.equal(mgr.ww.handleWolfVote(room, w.id, v3.id, true).ok, true);
  assert.equal(mgr.ww.handleNightAction(room, mw.id, { targetId: v1.id }).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);

  // Muted player cannot react; dead target cannot be reacted; self-target rejected; invalid reaction rejected
  assert.equal(mgr.ww.handleReaction(room, v1.id, w.id, 'SUSPECT').ok, false);
  assert.equal(mgr.sanitizeStateForPlayer(room, v1.id).canReact, false);
  assert.equal(mgr.ww.handleReaction(room, v2.id, v3.id, 'TRUST').ok, false);
  assert.equal(mgr.ww.handleReaction(room, v3.id, v2.id, 'TRUST').ok, false);
  assert.equal(mgr.ww.handleReaction(room, v2.id, v2.id, 'TRUST').ok, false);
  assert.equal(mgr.ww.handleReaction(room, v2.id, w.id, 'INVALID').ok, false);

  // Valid reaction works & triggers 2s cooldown
  assert.equal(mgr.sanitizeStateForPlayer(room, v2.id).canReact, true);
  assert.equal(mgr.handleGameEvent(room, v2.id, 'ww:react', { targetId: w.id, reaction: 'SUSPECT' }).ok, true);
  assert.equal(mgr.ww.handleReaction(room, v2.id, mw.id, 'LYNCH').ok, false);

  // Reset cooldown and verify TRUST & LYNCH work cleanly
  room.ww._reactionCooldowns[v2.id] = 0;
  assert.equal(mgr.ww.handleReaction(room, v2.id, mw.id, 'TRUST').ok, true);
  room.ww._reactionCooldowns[v2.id] = 0;
  assert.equal(mgr.ww.handleReaction(room, v2.id, w.id, 'LYNCH').ok, true);
});

test('19. Werewolf scoped FX privacy & monotonic sequence across restart', (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['G', 'W', 'CW', 'WS', 'S', 'Wi', 'MW', 'H', 'V1', 'V2'],
    ['GUARD', 'WEREWOLF', 'CURSED_WOLF', 'WOLF_SEER', 'SEER', 'WITCH', 'MUTE_WITCH', 'HUNTER', 'VILLAGER', 'VILLAGER'],
  );
  const [g, w, cw, ws, s, wi, mw, h, v1] = players;

  // Guard protects v1 (PLAYER: g only)
  assert.equal(mgr.ww.handleNightAction(room, g.id, { targetId: v1.id }).ok, true);
  // Wolves target h (WOLVES only)
  assert.equal(mgr.ww.handleWolfVote(room, w.id, h.id, true).ok, true);
  assert.equal(mgr.ww.handleWolfVote(room, cw.id, h.id, true).ok, true);
  assert.equal(mgr.ww.handleWolfVote(room, ws.id, h.id, true).ok, true);
  // Cursed Wolf curses h (WOLVES only)
  assert.equal(mgr.ww.handleNightAction(room, cw.id, { decision: 'CURSE' }).ok, true);
  // Wolf Seer scans s (PLAYER: ws only)
  assert.equal(mgr.ww.handleNightAction(room, ws.id, { targetId: s.id }).ok, true);
  assert.equal(mgr.ww.handleNightAction(room, ws.id, { done: true }).ok, true);
  // Seer scans w (PLAYER: s only)
  assert.equal(mgr.ww.handleNightAction(room, s.id, { targetId: w.id }).ok, true);
  assert.equal(mgr.ww.handleNightAction(room, s.id, { done: true }).ok, true);
  // Witch poisons v1 (PLAYER: wi only)
  assert.equal(mgr.ww.handleNightAction(room, wi.id, { save: false, poisonTargetId: v1.id }).ok, true);
  // Mute Witch mutes s (PLAYER: mw only)
  assert.equal(mgr.ww.handleNightAction(room, mw.id, { targetId: s.id }).ok, true);

  assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);

  // Verify _audience is stripped and strict scoping is enforced
  const gFx = mgr.sanitizeStateForPlayer(room, g.id).fxEvents;
  const wFx = mgr.sanitizeStateForPlayer(room, w.id).fxEvents;
  const sFx = mgr.sanitizeStateForPlayer(room, s.id).fxEvents;
  const wiFx = mgr.sanitizeStateForPlayer(room, wi.id).fxEvents;
  const mwFx = mgr.sanitizeStateForPlayer(room, mw.id).fxEvents;

  for (const list of [gFx, wFx, sFx, wiFx, mwFx]) {
    assert.equal(list.every((ev) => !Object.prototype.hasOwnProperty.call(ev, '_audience')), true);
    assert.equal(list.some((ev) => ev.type === 'WW_DEAL_ROLES'), true);
    assert.equal(list.some((ev) => ev.type === 'WW_PHASE_NIGHT'), true);
    assert.equal(list.some((ev) => ev.type === 'WW_DAWN_SUMMARY'), true);
  }

  // Guard only sees WW_GUARD_PROTECT, never wolf/seer/witch/mute FX
  assert.equal(gFx.some((ev) => ev.type === 'WW_GUARD_PROTECT'), true);
  assert.equal(gFx.some((ev) => ev.type === 'WW_WOLF_VOTE' || ev.type === 'WW_CURSE' || ev.type === 'WW_WITCH_POISON'), false);

  // Wolves see WW_WOLF_VOTE & WW_CURSE, not Guard/Seer/Witch/Mute FX
  assert.equal(wFx.some((ev) => ev.type === 'WW_WOLF_VOTE'), true);
  assert.equal(wFx.some((ev) => ev.type === 'WW_CURSE'), true);
  assert.equal(wFx.some((ev) => ev.type === 'WW_GUARD_PROTECT' || ev.type === 'WW_SEER_SCAN' || ev.type === 'WW_WITCH_POISON'), false);

  // Seer sees WW_SEER_SCAN, Witch sees WW_WITCH_POISON, Mute Witch sees WW_MUTE_CAST
  assert.equal(sFx.some((ev) => ev.type === 'WW_SEER_SCAN'), true);
  assert.equal(sFx.some((ev) => ev.type === 'WW_WOLF_SEER_SCAN'), false);
  assert.equal(wiFx.some((ev) => ev.type === 'WW_WITCH_POISON'), true);
  assert.equal(mwFx.some((ev) => ev.type === 'WW_MUTE_CAST'), true);

  // Monotonic _wwFxSeq preserved across restartToLobby -> startGame
  const maxSeqBeforeRestart = Math.max(...wFx.map((ev) => ev.seq));
  room.phase = WW_PHASES.GAME_OVER;
  assert.equal(mgr.restartToLobby(room, g.id).ok, true);
  assert.equal(room._wwFxEvents.length, 0);
  assert.equal(mgr.startGame(room, g.id).ok, true);
  const newDealEvents = mgr.sanitizeStateForPlayer(room, g.id).fxEvents;
  assert.equal(newDealEvents.length, 1);
  assert.equal(newDealEvents[0].seq > maxSeqBeforeRestart, true);
});
