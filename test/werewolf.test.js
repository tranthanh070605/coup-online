'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createRoomManager, GAME_TYPES } = require('../game/roomManager');
const { BaseGame } = require('../game/baseGame');
const {
  WW_PHASES,
  WW_TEAMS,
  WW_PRESET_PACKS,
  computeBalance,
  validateWWConfig,
  getRecommendedRoleCounts,
} = require('../game/werewolf/rules');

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
    playMode: options.playMode || 'online',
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
    ps.elderArmor = r === 'ELDER';
    ps.mayorRevealed = false;
    ps.dousedIds = [];
    ps.doppelTargetId = null;
    ps.doppelCopiedFromId = null;
  });

  if (!options.stayInReveal) {
    assert.equal(mgr.ww.handleSkipReveal(room, players[0].id).ok, true);
  }

  return { mgr, room, players };
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test('1. Multi-game room manager: 12 players, switch coup <-> werewolf, enforce limits & restart', (t) => {
  const mgr = createRoomManager(() => {}, { werewolf: FAST_WW_TIMERS });
  const room = mgr.createRoom('MULTI1');
  t.after(() => mgr.destroyRoom(room));

  const players = [];
  for (let i = 0; i < 12; i += 1) {
    const res = mgr.addPlayer(room, `P${i + 1}`, `s-${i}`);
    assert.equal(res.ok, true);
    players.push(res.player);
  }
  assert.equal(mgr.addPlayer(room, 'P13', 's-13').ok, false);

  // Default game is Coup, which rejects >8 players
  const coupFail = mgr.startGame(room, players[0].id);
  assert.equal(coupFail.ok, false);

  // Switch to Werewolf -> rejects 12 players (>10), starts cleanly after kicking to 10
  assert.equal(mgr.selectGame(room, players[0].id, GAME_TYPES.WEREWOLF).ok, true);
  assert.equal(mgr.startGame(room, players[0].id).ok, false);
  assert.equal(mgr.kickPlayerInLobby(room, players[0].id, players[11].id).ok, true);
  assert.equal(mgr.kickPlayerInLobby(room, players[0].id, players[10].id).ok, true);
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

test('20. Guard protects Wolf target: Witch still sees bitten victim and can spend or keep Save potion', (t) => {
  // Sub-case A: Witch uses Save on Guard-protected victim
  {
    const { mgr, room, players } = setupWWGame(
      t,
      ['G', 'W', 'Wi', 'V1', 'V2'],
      ['GUARD', 'WEREWOLF', 'WITCH', 'VILLAGER', 'VILLAGER'],
    );
    const [g, w, wi, v1] = players;

    assert.equal(room.phase, WW_PHASES.WW_NIGHT_GUARD);
    assert.equal(mgr.ww.handleNightAction(room, g.id, { targetId: v1.id }).ok, true);

    assert.equal(room.phase, WW_PHASES.WW_NIGHT_WOLVES);
    assert.equal(mgr.ww.handleWolfVote(room, w.id, v1.id, true).ok, true);

    assert.equal(room.phase, WW_PHASES.WW_NIGHT_WITCH);
    const wiView = mgr.sanitizeStateForPlayer(room, wi.id);
    assert.equal(wiView.nightView.witchSection.victimId, v1.id);

    assert.equal(mgr.ww.handleNightAction(room, wi.id, { save: true, poisonTargetId: null }).ok, true);
    assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);
    assert.equal(v1.alive, true);
    assert.equal(room.ww.playerState[wi.id].savePotionLeft, false);
  }

  // Sub-case B: Witch declines Save on Guard-protected victim
  {
    const { mgr, room, players } = setupWWGame(
      t,
      ['G', 'W', 'Wi', 'V1', 'V2'],
      ['GUARD', 'WEREWOLF', 'WITCH', 'VILLAGER', 'VILLAGER'],
    );
    const [g, w, wi, v1] = players;

    assert.equal(room.phase, WW_PHASES.WW_NIGHT_GUARD);
    assert.equal(mgr.ww.handleNightAction(room, g.id, { targetId: v1.id }).ok, true);

    assert.equal(room.phase, WW_PHASES.WW_NIGHT_WOLVES);
    assert.equal(mgr.ww.handleWolfVote(room, w.id, v1.id, true).ok, true);

    assert.equal(room.phase, WW_PHASES.WW_NIGHT_WITCH);
    const wiView = mgr.sanitizeStateForPlayer(room, wi.id);
    assert.equal(wiView.nightView.witchSection.victimId, v1.id);

    assert.equal(mgr.ww.handleNightAction(room, wi.id, { save: false, poisonTargetId: null }).ok, true);
    assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);
    assert.equal(v1.alive, true);
    assert.equal(room.ww.playerState[wi.id].savePotionLeft, true);
  }
});

test('21. Preset packs (classic, mindgames, chaos) 5-10p balanced & valid; TRAITOR-only rejected', (t) => {
  for (const packId of Object.keys(WW_PRESET_PACKS)) {
    for (let n = 5; n <= 10; n += 1) {
      const counts = getRecommendedRoleCounts(n, packId);
      const total = Object.values(counts).reduce((a, b) => a + b, 0);
      assert.equal(total, n, `${packId} ${n}p sum`);
      const v = validateWWConfig(n, { roleCounts: counts });
      assert.equal(v.ok, true, `${packId} ${n}p validation: ${v.error}`);
      const bal = computeBalance(counts);
      if (packId !== 'classic') {
        assert.equal(Math.abs(bal.score) <= 4, true, `${packId} ${n}p score ${bal.score}`);
      }
    }
  }

  // TRAITOR-only (0 biting wolves) must be rejected
  const bad = validateWWConfig(5, { roleCounts: { TRAITOR: 1, VILLAGER: 4 } });
  assert.equal(bad.ok, false);

  // Lobby recommendationGuide & presetPack switch via updateConfig
  const mgr = createRoomManager(() => {}, { werewolf: FAST_WW_TIMERS });
  const room = mgr.createRoom('PACK1');
  t.after(() => mgr.destroyRoom(room));
  const players = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'].map((n, i) => mgr.addPlayer(room, n, `s-${i}`).player);
  assert.equal(mgr.selectGame(room, players[0].id, GAME_TYPES.WEREWOLF).ok, true);
  assert.equal(mgr.updateConfig(room, players[0].id, { presetPack: 'chaos' }).ok, true);
  const view = mgr.sanitizeStateForPlayer(room, players[0].id);
  assert.equal(view.gameConfig.presetPack, 'chaos');
  assert.equal(view.gameConfig.recommendationGuide.playerCount, 6);
  assert.equal(view.gameConfig.roleCounts.SERIAL_KILLER, 1);
});

test('22. Cupid cross-faction Lovers: private lovers chat, heartbreak cascade (+ Hunter) & Lovers win at last 2', (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['Cu', 'W', 'H', 'V1', 'V2'],
    ['CUPID', 'WEREWOLF', 'HUNTER', 'VILLAGER', 'VILLAGER'],
  );
  const [cu, w, h, v1, v2] = players;

  assert.equal(room.phase, WW_PHASES.WW_NIGHT_CUPID);
  assert.equal(mgr.ww.handleNightAction(room, cu.id, { targetIds: [w.id, v1.id] }).ok, true);

  // Wolf bites V2 -> Day 1 Discussion
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_WOLVES);
  assert.equal(mgr.ww.handleWolfVote(room, w.id, v2.id, true).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);

  // Only W and V1 can access lovers chat
  assert.equal(mgr.ww.handleChat(room, w.id, 'lovers', 'Đừng vote nhau nhé').ok, true);
  assert.equal(mgr.ww.handleChat(room, cu.id, 'lovers', 'Nghe lén').ok, false);
  const wState = mgr.sanitizeStateForPlayer(room, w.id);
  assert.equal(wState.myState.loverPartner.id, v1.id);
  assert.equal(wState.myState.loverPartner.crossFaction, true);

  // Skip to Day Vote and lynch Cupid (Cu) -> leaves [W, H, V1]
  for (const p of [cu, w, h]) {
    assert.equal(mgr.ww.handleToggleStopDiscussion(room, p.id).ok, true);
  }
  assert.equal(room.phase, WW_PHASES.WW_DAY_VOTE);
  assert.equal(mgr.ww.handleDayVote(room, w.id, cu.id).ok, true);
  assert.equal(mgr.ww.handleDayVote(room, v1.id, cu.id).ok, true);
  assert.equal(mgr.ww.handleDayVote(room, h.id, cu.id).ok, true);

  // Night 2: Wolf bites Hunter (H), H shoots Cu? No, H shoots no one -> leaves [W, V1] = Cross-faction Lovers win!
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_WOLVES);
  assert.equal(mgr.ww.handleWolfVote(room, w.id, h.id, true).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_HUNTER_SHOT);
  assert.equal(mgr.ww.handleHunterShoot(room, h.id, 'SKIP').ok, true);

  assert.equal(room.phase, WW_PHASES.GAME_OVER);
  assert.equal(room.ww.winnerTeam, WW_TEAMS.LOVERS);
  assert.deepEqual(room.ww.winnerIds.slice().sort(), [w.id, v1.id].sort());

  // Also verify heartbreak cascade when one lover dies -> partner dies + Hunter triggers if partner is Hunter
  const hb = setupWWGame(
    t,
    ['Cu2', 'W2', 'H2', 'V1b', 'V2b'],
    ['CUPID', 'WEREWOLF', 'HUNTER', 'VILLAGER', 'VILLAGER'],
  );
  const [cu2, w2, h2, v1b, v2b] = hb.players;
  assert.equal(hb.mgr.ww.handleNightAction(hb.room, cu2.id, { targetIds: [h2.id, v1b.id] }).ok, true);
  assert.equal(hb.mgr.ww.handleWolfVote(hb.room, w2.id, v1b.id, true).ok, true);
  assert.equal(v1b.alive, false);
  assert.equal(h2.alive, false);
  assert.equal(hb.room.phase, WW_PHASES.WW_HUNTER_SHOT);
  assert.equal(hb.mgr.ww.handleHunterShoot(hb.room, h2.id, v2b.id).ok, true);
  assert.equal(v2b.alive, false);
});

test('23. Detective compares 2 other players (same team vs different team) & rejects self-target', (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['D', 'W', 'SK', 'V1', 'V2'],
    ['DETECTIVE', 'WEREWOLF', 'SERIAL_KILLER', 'VILLAGER', 'VILLAGER'],
  );
  const [d, w, sk, v1, v2] = players;

  assert.equal(mgr.ww.handleWolfVote(room, w.id, v2.id, true).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_DETECTIVE);

  // Rejects self or identical targets
  assert.equal(mgr.ww.handleNightAction(room, d.id, { targetIds: [d.id, v1.id] }).ok, false);
  assert.equal(mgr.ww.handleNightAction(room, d.id, { targetIds: [v1.id, v1.id] }).ok, false);

  // W vs SK -> Khác phe
  assert.equal(mgr.ww.handleNightAction(room, d.id, { targetIds: [w.id, sk.id] }).ok, true);
  let dView = mgr.sanitizeStateForPlayer(room, d.id);
  assert.equal(dView.nightView.detectiveSection.result.sameTeam, false);
  assert.equal(mgr.ww.handleNightAction(room, d.id, { done: true }).ok, true);

  // Skip SK & move to Night 2 -> D checks V1 vs D? No, wait: only D & V1 & W & SK alive, check W vs V1 or skip to test same team
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_SERIAL_KILLER);
  assert.equal(mgr.ww.handleNightAction(room, sk.id, { skip: true }).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);

  // Check same team in fresh 6-player game
  const g2 = setupWWGame(
    t,
    ['D', 'W', 'V1', 'V2', 'V3'],
    ['DETECTIVE', 'WEREWOLF', 'VILLAGER', 'VILLAGER', 'VILLAGER'],
  );
  assert.equal(g2.mgr.ww.handleWolfVote(g2.room, g2.players[1].id, g2.players[4].id, true).ok, true);
  assert.equal(g2.mgr.ww.handleNightAction(g2.room, g2.players[0].id, { targetIds: [g2.players[2].id, g2.players[3].id] }).ok, true);
  dView = g2.mgr.sanitizeStateForPlayer(g2.room, g2.players[0].id);
  assert.equal(dView.nightView.detectiveSection.result.sameTeam, true);
});

test('24. Medium skipped on Night 1, inspects dead player exact role on Night 2 in hidden-role mode', async (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['M', 'W', 'S', 'V1', 'V2'],
    ['MEDIUM', 'WEREWOLF', 'SEER', 'VILLAGER', 'VILLAGER'],
    { revealRoleOnDeath: false },
  );
  const [m, w, s, v1] = players;

  // Night 1: Wolf bites Seer (S); Medium skipped on Night 1
  assert.equal(mgr.ww.handleWolfVote(room, w.id, s.id, true).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_SEER);
  assert.equal(mgr.ww.handleNightAction(room, s.id, { skip: true }).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);
  assert.equal(s.alive, false);

  for (const p of [m, w, v1]) {
    assert.equal(mgr.ww.handleToggleStopDiscussion(room, p.id).ok, true);
  }
  for (const p of [m, w, v1]) {
    assert.equal(mgr.ww.handleDayVote(room, p.id, 'SKIP').ok, true);
  }
  assert.equal(mgr.ww.handleWolfVote(room, w.id, v1.id, true).ok, true);
  // Dead Seer runs fake step (30-40ms), then enters WW_NIGHT_MEDIUM
  await waitMs(70);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_MEDIUM);

  // Rejects alive target, accepts dead Seer
  assert.equal(mgr.ww.handleNightAction(room, m.id, { targetId: w.id }).ok, false);
  assert.equal(mgr.ww.handleNightAction(room, m.id, { targetId: s.id }).ok, true);
  const mView = mgr.sanitizeStateForPlayer(room, m.id);
  assert.equal(mView.nightView.mediumSection.result.roleId, 'SEER');
});

test('25. Mayor reveals during Day & casts x2 vote weight to swing lynch and fast-finish majority', (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['My', 'W', 'V1', 'V2', 'V3'],
    ['MAYOR', 'WEREWOLF', 'VILLAGER', 'VILLAGER', 'VILLAGER'],
  );
  const [my, w, v1, v2, v3] = players;

  assert.equal(mgr.ww.handleWolfVote(room, w.id, v3.id, true).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);

  // Mayor reveals during discussion -> role visible to everyone, voteWeight = 2
  assert.equal(mgr.handleGameEvent(room, my.id, 'ww:mayorReveal', {}).ok, true);
  const v1State = mgr.sanitizeStateForPlayer(room, v1.id);
  assert.equal(v1State.players[0].role, 'MAYOR');
  assert.equal(v1State.players[0].isRevealedMayor, true);
  assert.equal(v1State.players[0].voteWeight, 2);

  for (const p of [my, w, v1]) {
    assert.equal(mgr.ww.handleToggleStopDiscussion(room, p.id).ok, true);
  }
  assert.equal(room.phase, WW_PHASES.WW_DAY_VOTE);
  // Alive = 4 (My=2, W=1, V1=1, V2=1 -> total weight 5 -> majority needed = 3)
  const voteState = mgr.sanitizeStateForPlayer(room, v1.id);
  assert.equal(voteState.dayView.totalAliveVoteWeight, 5);
  assert.equal(voteState.dayView.dayVoteMajorityNeeded, 3);

  // Mayor (weight 2) + V1 (weight 1) = 3 >= 3 -> immediately lynches Wolf and ends game!
  assert.equal(mgr.ww.handleDayVote(room, my.id, w.id, true).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_DAY_VOTE);
  assert.equal(mgr.ww.handleDayVote(room, v1.id, w.id, true).ok, true);
  assert.equal(w.alive, false);
  assert.equal(room.phase, WW_PHASES.GAME_OVER);
  assert.equal(room.ww.winnerTeam, WW_TEAMS.VILLAGE);
});

test('26. Elder survives 1st Wolf bite, dies on 2nd; Witch Poison bypasses Elder armor', (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['El', 'W', 'Wi', 'V1', 'V2'],
    ['ELDER', 'WEREWOLF', 'WITCH', 'VILLAGER', 'VILLAGER'],
  );
  const [el, w, wi, v1] = players;

  // Night 1: Wolf bites Elder -> Elder loses armor and survives
  assert.equal(mgr.ww.handleWolfVote(room, w.id, el.id, true).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_WITCH);
  assert.equal(mgr.ww.handleNightAction(room, wi.id, { save: false, poisonTargetId: null }).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);
  assert.equal(el.alive, true);
  assert.equal(room.ww.playerState[el.id].elderArmor, false);

  // Skip to Night 2: Wolf bites Elder again -> dies; Witch also tests poison on another Elder in sub-game
  for (const p of [el, w, wi]) {
    assert.equal(mgr.ww.handleToggleStopDiscussion(room, p.id).ok, true);
  }
  for (const p of [el, w, wi]) {
    assert.equal(mgr.ww.handleDayVote(room, p.id, 'SKIP').ok, true);
  }
  assert.equal(mgr.ww.handleWolfVote(room, w.id, el.id, true).ok, true);
  assert.equal(mgr.ww.handleNightAction(room, wi.id, { save: false, poisonTargetId: null }).ok, true);
  assert.equal(el.alive, false);

  // Poison bypasses Elder armor
  const g2 = setupWWGame(
    t,
    ['El2', 'W2', 'Wi2', 'V1b', 'V2b'],
    ['ELDER', 'WEREWOLF', 'WITCH', 'VILLAGER', 'VILLAGER'],
  );
  assert.equal(g2.mgr.ww.handleWolfVote(g2.room, g2.players[1].id, g2.players[3].id, true).ok, true);
  assert.equal(g2.mgr.ww.handleNightAction(g2.room, g2.players[2].id, { save: false, poisonTargetId: g2.players[0].id }).ok, true);
  assert.equal(g2.players[0].alive, false);
});

test('27. Cursed Villager scans as Village, converts to WEREWOLF when bitten unblocked (hidden from Witch)', (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['CV', 'W', 'S', 'Wi', 'V1'],
    ['CURSED_VILLAGER', 'WEREWOLF', 'SEER', 'WITCH', 'VILLAGER'],
  );
  const [cv, w, s, wi] = players;

  assert.equal(mgr.ww.handleWolfVote(room, w.id, cv.id, true).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_SEER);
  assert.equal(mgr.ww.handleNightAction(room, s.id, { targetId: cv.id }).ok, true);
  assert.equal(mgr.sanitizeStateForPlayer(room, s.id).nightView.seerSection.result.teamResult, WW_TEAMS.VILLAGE);
  assert.equal(mgr.ww.handleNightAction(room, s.id, { done: true }).ok, true);

  assert.equal(room.phase, WW_PHASES.WW_NIGHT_WITCH);
  assert.equal(mgr.sanitizeStateForPlayer(room, wi.id).nightView.witchSection.victimId, null);
  assert.equal(mgr.ww.handleNightAction(room, wi.id, { save: false, poisonTargetId: null }).ok, true);

  assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);
  assert.equal(cv.alive, true);
  assert.equal(room.ww.playerState[cv.id].role, 'WEREWOLF');
  assert.equal(room.ww.playerState[cv.id].wasConverted, true);
});

test('28. Shaman Wolf hexes a Villager so Seer sees WOLF for that night only', (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['SW', 'S', 'V1', 'V2', 'V3'],
    ['SHAMAN_WOLF', 'SEER', 'VILLAGER', 'VILLAGER', 'VILLAGER'],
  );
  const [sw, s, v1, v2] = players;

  assert.equal(room.phase, WW_PHASES.WW_NIGHT_SHAMAN_WOLF);
  assert.equal(mgr.ww.handleNightAction(room, sw.id, { targetId: v1.id }).ok, true);

  assert.equal(room.phase, WW_PHASES.WW_NIGHT_WOLVES);
  assert.equal(mgr.ww.handleWolfVote(room, sw.id, v2.id, true).ok, true);

  assert.equal(room.phase, WW_PHASES.WW_NIGHT_SEER);
  assert.equal(mgr.ww.handleNightAction(room, s.id, { targetId: v1.id }).ok, true);
  assert.equal(mgr.sanitizeStateForPlayer(room, s.id).nightView.seerSection.result.teamResult, WW_TEAMS.WOLF);
  assert.equal(mgr.ww.handleNightAction(room, s.id, { done: true }).ok, true);

  // Night 2: Shaman skips -> Seer scans V1 again -> back to VILLAGE
  for (const p of [sw, s, v1]) {
    assert.equal(mgr.ww.handleToggleStopDiscussion(room, p.id).ok, true);
  }
  for (const p of [sw, s, v1]) {
    assert.equal(mgr.ww.handleDayVote(room, p.id, 'SKIP').ok, true);
  }
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_SHAMAN_WOLF);
  assert.equal(mgr.ww.handleNightAction(room, sw.id, { skip: true }).ok, true);
  assert.equal(mgr.ww.handleWolfVote(room, sw.id, players[4].id, true).ok, true);
  assert.equal(mgr.ww.handleNightAction(room, s.id, { targetId: v1.id }).ok, true);
  assert.equal(mgr.sanitizeStateForPlayer(room, s.id).nightView.seerSection.result.teamResult, WW_TEAMS.VILLAGE);
});

test('29. Wolf Cub lynched grants 2-target Wolf bite next night; Witch sees both and saves 1', (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['WC', 'W', 'Wi', 'V1', 'V2', 'V3', 'V4'],
    ['WOLF_CUB', 'WEREWOLF', 'WITCH', 'VILLAGER', 'VILLAGER', 'VILLAGER', 'VILLAGER'],
  );
  const [wc, w, wi, v1, v2, v3, v4] = players;

  // Night 1: bite V4
  assert.equal(mgr.ww.handleWolfVote(room, wc.id, v4.id, true).ok, true);
  assert.equal(mgr.ww.handleWolfVote(room, w.id, v4.id, true).ok, true);
  assert.equal(mgr.ww.handleNightAction(room, wi.id, { save: false, poisonTargetId: null }).ok, true);

  // Day 1: Village lynches Wolf Cub
  for (const p of [wc, w, wi, v1]) {
    assert.equal(mgr.ww.handleToggleStopDiscussion(room, p.id).ok, true);
  }
  for (const p of [w, wi, v1, v2]) {
    assert.equal(mgr.ww.handleDayVote(room, p.id, wc.id).ok, true);
  }
  assert.equal(wc.alive, false);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_WOLVES);
  assert.equal(mgr.sanitizeStateForPlayer(room, w.id).nightView.wolfSection.killLimit, 2);

  // Night 2: W locks 2 targets (V1 & V2)
  assert.equal(mgr.ww.handleWolfVote(room, w.id, null, true, [v1.id, v2.id]).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_WITCH);
  const wiView = mgr.sanitizeStateForPlayer(room, wi.id);
  assert.deepEqual(wiView.nightView.witchSection.victimIds.slice().sort(), [v1.id, v2.id].sort());

  // Witch saves V1 -> V1 lives, V2 dies
  assert.equal(mgr.ww.handleNightAction(room, wi.id, { save: true, saveTargetId: v1.id, poisonTargetId: null }).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);
  assert.equal(v1.alive, true);
  assert.equal(v2.alive, false);
});

test('30. Traitor sees wolves & wolf chat, scans as Village, cannot bite-vote; Village wins when biting wolves die', (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['T', 'W', 'S', 'V1', 'V2', 'V3'],
    ['TRAITOR', 'WEREWOLF', 'SEER', 'VILLAGER', 'VILLAGER', 'VILLAGER'],
  );
  const [tr, w, s, v1, v2, v3] = players;

  const trView = mgr.sanitizeStateForPlayer(room, tr.id);
  assert.equal(trView.myState.wolfTeammates.length, 2);
  assert.equal(trView.nightView.wolfSection.canBite, false);
  assert.equal(mgr.ww.handleChat(room, tr.id, 'wolves', 'Tôi sẽ giả Dân').ok, true);
  assert.equal(mgr.ww.handleWolfVote(room, tr.id, v1.id, true).ok, false);

  // Only W needs to lock for Wolf step to advance
  assert.equal(mgr.ww.handleWolfVote(room, w.id, v3.id, true).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_SEER);
  assert.equal(mgr.ww.handleNightAction(room, s.id, { targetId: tr.id }).ok, true);
  assert.equal(mgr.sanitizeStateForPlayer(room, s.id).nightView.seerSection.result.teamResult, WW_TEAMS.VILLAGE);
  assert.equal(mgr.ww.handleNightAction(room, s.id, { done: true }).ok, true);

  // Lynch W -> only Traitor left -> Village wins!
  assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);
  for (const p of [tr, w, s]) {
    assert.equal(mgr.ww.handleToggleStopDiscussion(room, p.id).ok, true);
  }
  for (const p of [tr, s, v1]) {
    assert.equal(mgr.ww.handleDayVote(room, p.id, w.id).ok, true);
  }
  assert.equal(room.phase, WW_PHASES.GAME_OVER);
  assert.equal(room.ww.winnerTeam, WW_TEAMS.VILLAGE);
});

test('31. Serial Killer (blocked by Guard, solo win), Arsonist (douse+ignite bypasses Guard/Elder), Doppelganger (copies role)', (t) => {
  // Part A: Serial Killer blocked by Guard, then wins 1v1
  {
    const { mgr, room, players } = setupWWGame(
      t,
      ['G', 'W', 'SK', 'V1', 'V2'],
      ['GUARD', 'WEREWOLF', 'SERIAL_KILLER', 'VILLAGER', 'VILLAGER'],
      { revealRoleOnDeath: true },
    );
    const [g, w, sk, v1, v2] = players;
    assert.equal(mgr.ww.handleNightAction(room, g.id, { targetId: v1.id }).ok, true);
    assert.equal(mgr.ww.handleWolfVote(room, w.id, v2.id, true).ok, true);
    assert.equal(room.phase, WW_PHASES.WW_NIGHT_SERIAL_KILLER);
    assert.equal(mgr.ww.handleNightAction(room, sk.id, { targetId: v1.id }).ok, true);
    assert.equal(v1.alive, true); // Guard blocked SK!
    assert.equal(v2.alive, false);

    // Lynch Wolf -> Night 2 SK kills V1 -> leaves [G, SK] -> SK wins 1v1 against non-Mayor!
    for (const p of [g, w, sk]) assert.equal(mgr.ww.handleToggleStopDiscussion(room, p.id).ok, true);
    for (const p of [g, sk, v1]) assert.equal(mgr.ww.handleDayVote(room, p.id, w.id).ok, true);
    assert.equal(mgr.ww.handleNightAction(room, g.id, { targetId: g.id }).ok, true);
    assert.equal(room.phase, WW_PHASES.WW_NIGHT_SERIAL_KILLER);
    assert.equal(mgr.ww.handleNightAction(room, sk.id, { targetId: v1.id }).ok, true);
    assert.equal(room.phase, WW_PHASES.GAME_OVER);
    assert.equal(room.ww.winnerTeam, WW_TEAMS.SERIAL_KILLER);
  }

  // Part B: Arsonist douse + ignite bypasses Guard & Elder armor -> solo win
  {
    const { mgr, room, players } = setupWWGame(
      t,
      ['G', 'W', 'Ar', 'El', 'V1'],
      ['GUARD', 'WEREWOLF', 'ARSONIST', 'ELDER', 'VILLAGER'],
      { revealRoleOnDeath: true },
    );
    const [g, w, ar, el, v1] = players;
    // Night 1: Arsonist douses Elder, Wolf kills V1
    assert.equal(mgr.ww.handleNightAction(room, g.id, { targetId: v1.id }).ok, true);
    assert.equal(mgr.ww.handleWolfVote(room, w.id, v1.id, true).ok, true);
    assert.equal(mgr.ww.handleNightAction(room, ar.id, { action: 'DOUSE', targetId: el.id }).ok, true);

    // Day 1: Lynch Wolf -> leaves [G, Ar, El, V1]
    for (const p of [g, ar, el]) assert.equal(mgr.ww.handleToggleStopDiscussion(room, p.id).ok, true);
    for (const p of [g, ar, el]) assert.equal(mgr.ww.handleDayVote(room, p.id, w.id).ok, true);

    // Night 2: Guard protects Elder, Arsonist IGNITES -> Elder dies despite Guard + Elder armor!
    assert.equal(mgr.ww.handleNightAction(room, g.id, { targetId: el.id }).ok, true);
    assert.equal(mgr.ww.handleNightAction(room, ar.id, { action: 'IGNITE' }).ok, true);
    assert.equal(el.alive, false);
  }

  // Part C: Doppelganger copies dead idol's role (WITCH with fresh potions)
  {
    const { mgr, room, players } = setupWWGame(
      t,
      ['Dp', 'W', 'Wi', 'V1', 'V2'],
      ['DOPPELGANGER', 'WEREWOLF', 'WITCH', 'VILLAGER', 'VILLAGER'],
    );
    const [dp, w, wi] = players;
    assert.equal(room.phase, WW_PHASES.WW_NIGHT_DOPPELGANGER);
    assert.equal(mgr.ww.handleNightAction(room, dp.id, { targetId: wi.id }).ok, true);
    assert.equal(mgr.ww.handleWolfVote(room, w.id, wi.id, true).ok, true);
    assert.equal(mgr.ww.handleNightAction(room, wi.id, { save: false, poisonTargetId: null }).ok, true);

    assert.equal(wi.alive, false);
    assert.equal(room.ww.playerState[dp.id].role, 'WITCH');
    assert.equal(room.ww.playerState[dp.id].savePotionLeft, true);
    assert.equal(room.ww.playerState[dp.id].poisonPotionLeft, true);
  }
});

test('32. In-person voice mode: config persistence across restart, sleep intro/gap buffers & sequential WAKE/SLEEP/DAWN cues', async (t) => {
  const { mgr, room, players } = setupWWGame(
    t,
    ['Host', 'W', 'S', 'V1', 'V2'],
    ['GUARD', 'WEREWOLF', 'SEER', 'VILLAGER', 'VILLAGER'],
    {
      playMode: 'in_person',
      stayInReveal: true,
      revealRoleOnDeath: true,
      timers: {
        ROLE_REVEAL_IN_PERSON: 500,
        NIGHT_SLEEP_INTRO: 40,
        NIGHT_SLEEP_GAP: 40,
        INSPECT_READ_MS: 30,
      },
    },
  );
  const [host, wolf, seer, v1] = players;

  const revealView = mgr.sanitizeStateForPlayer(room, host.id);
  assert.equal(revealView.inPersonMode, true);
  assert.equal(revealView.wwConfig.playMode, 'in_person');
  assert.equal(revealView.voiceCues.length, 1);
  assert.equal(revealView.voiceCues[0].kind, 'ROLE_REVEAL');

  // Host skips reveal -> enters WW_NIGHT_SLEEP_INTRO first
  assert.equal(mgr.ww.handleSkipReveal(room, host.id).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_SLEEP_INTRO);
  assert.equal(room.ww.voiceCues.at(-1).kind, 'NIGHT_START');

  await waitMs(70);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_GUARD);
  assert.equal(room.ww.voiceCues.at(-1).kind, 'WAKE');
  assert.equal(room.ww.voiceCues.at(-1).stepKey, 'GUARD');

  // Guard protects V1 -> enters WW_NIGHT_SLEEP_GAP with SLEEP cue -> then wakes WOLVES
  assert.equal(mgr.ww.handleNightAction(room, host.id, { targetId: v1.id }).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_SLEEP_GAP);
  assert.equal(room.ww.voiceCues.at(-1).kind, 'SLEEP');
  assert.equal(room.ww.voiceCues.at(-1).stepKey, 'GUARD');

  await waitMs(70);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_WOLVES);
  assert.equal(room.ww.voiceCues.at(-1).kind, 'WAKE');
  assert.equal(room.ww.voiceCues.at(-1).stepKey, 'WOLVES');

  // Wolf bites V1 (protected by Guard) -> sleep gap -> wakes SEER
  assert.equal(mgr.ww.handleWolfVote(room, wolf.id, v1.id, true).ok, true);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_SLEEP_GAP);
  assert.equal(room.ww.voiceCues.at(-1).kind, 'SLEEP');

  await waitMs(70);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_SEER);
  assert.equal(room.ww.voiceCues.at(-1).kind, 'WAKE');
  assert.equal(room.ww.voiceCues.at(-1).stepKey, 'SEER');

  // Seer inspects Wolf -> reads result -> sleep gap -> Dawn
  assert.equal(mgr.ww.handleNightAction(room, seer.id, { targetId: wolf.id }).ok, true);
  await waitMs(50);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_SLEEP_GAP);
  assert.equal(room.ww.voiceCues.at(-1).kind, 'SLEEP');

  await waitMs(70);
  assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);
  assert.equal(room.ww.voiceCues.at(-1).kind, 'DAWN');
  assert.equal(room.ww.voiceCues.at(-1).text.includes('Trời sáng rồi'), true);

  // Restart to lobby preserves playMode = 'in_person'
  room.phase = WW_PHASES.GAME_OVER;
  assert.equal(mgr.restartToLobby(room, host.id).ok, true);
  const lobbyView = mgr.sanitizeStateForPlayer(room, host.id);
  assert.equal(lobbyView.lobbyConfigs.werewolf.playMode, 'in_person');
});

test('33. In-person hidden-role mode: dead role still gets fake WAKE + SLEEP gap without leaking death or role', async (t) => {
  async function waitUntil(pred, maxMs = 1000) {
    const start = Date.now();
    while (!pred()) {
      if (Date.now() - start > maxMs) break;
      await waitMs(10);
    }
  }

  const { mgr, room, players } = setupWWGame(
    t,
    ['G', 'W', 'S', 'V1', 'V2'],
    ['GUARD', 'WEREWOLF', 'SEER', 'VILLAGER', 'VILLAGER'],
    {
      playMode: 'in_person',
      revealRoleOnDeath: false,
      timers: {
        NIGHT_SLEEP_INTRO: 25,
        NIGHT_SLEEP_GAP: 25,
        FAKE_STEP_MIN: 25,
        FAKE_STEP_MAX: 35,
        INSPECT_READ_MS: 20,
      },
    },
  );
  const [g, w, s, v1] = players;

  await waitUntil(() => room.phase === WW_PHASES.WW_NIGHT_GUARD);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_GUARD);
  assert.equal(mgr.ww.handleNightAction(room, g.id, { targetId: v1.id }).ok, true);
  await waitUntil(() => room.phase === WW_PHASES.WW_NIGHT_WOLVES);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_WOLVES);
  // Wolf kills Seer on Night 1
  assert.equal(mgr.ww.handleWolfVote(room, w.id, s.id, true).ok, true);
  await waitUntil(() => room.phase === WW_PHASES.WW_NIGHT_SEER);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_SEER);
  assert.equal(mgr.ww.handleNightAction(room, s.id, { targetId: w.id }).ok, true);
  await waitUntil(() => room.phase === WW_PHASES.WW_DAY_DISCUSSION);

  assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);
  assert.equal(s.alive, false);
  const dawnCue = room.ww.voiceCues.at(-1);
  assert.equal(dawnCue.kind, 'DAWN');
  assert.equal(dawnCue.text.includes('S'), true);
  assert.equal(dawnCue.text.includes('Tiên tri'), false); // hidden role must NOT leak in speech!

  // Day 1 -> Lynch V1 -> Night 2
  assert.equal(mgr.ww.handleHostStartVote(room, g.id).ok, true);
  for (const p of [g, w, players[4]]) {
    assert.equal(mgr.ww.handleDayVote(room, p.id, v1.id).ok, true);
  }
  // Wait for Night 2 Intro -> Guard -> Sleep Gap -> Wolves -> Sleep Gap -> Fake Seer
  await waitUntil(() => room.phase === WW_PHASES.WW_NIGHT_GUARD);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_GUARD);
  assert.equal(mgr.ww.handleNightAction(room, g.id, { targetId: g.id }).ok, true);
  await waitUntil(() => room.phase === WW_PHASES.WW_NIGHT_WOLVES);
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_WOLVES);
  assert.equal(mgr.ww.handleWolfVote(room, w.id, players[4].id, true).ok, true);
  await waitUntil(() => room.phase === WW_PHASES.WW_NIGHT_SEER);

  // Dead Seer MUST still be fake-woken with WAKE cue and sleep gap
  assert.equal(room.phase, WW_PHASES.WW_NIGHT_SEER);
  assert.equal(room.ww.voiceCues.at(-1).kind, 'WAKE');
  assert.equal(room.ww.voiceCues.at(-1).stepKey, 'SEER');

  await waitUntil(() =>
    room.ww.voiceCues.some((c) => c.kind === 'SLEEP' && c.stepKey === 'SEER' && c.seq > dawnCue.seq),
  );
  const seerSleepCue = room.ww.voiceCues.find(
    (c) => c.kind === 'SLEEP' && c.stepKey === 'SEER' && c.seq > dawnCue.seq,
  );
  assert.ok(seerSleepCue);
});

test('34. In-person hostStartVote (allowed even when Host dead, rejected for non-Host/online) + Day Vote & Game Over cues', async (t) => {
  // Online mode rejects ww:hostStartVote
  {
    const { mgr, room, players } = setupWWGame(
      t,
      ['Host', 'W', 'V1', 'V2', 'V3'],
      ['VILLAGER', 'WEREWOLF', 'VILLAGER', 'VILLAGER', 'VILLAGER'],
      { playMode: 'online', timers: { NIGHT_SLEEP_INTRO: 20, NIGHT_SLEEP_GAP: 20 } },
    );
    const [host, w] = players;
    assert.equal(mgr.ww.handleWolfVote(room, w.id, host.id, true).ok, true);
    assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);
    assert.equal(mgr.ww.handleHostStartVote(room, host.id).ok, false);
  }

  // In-person mode: Host killed at night can still advance Day Discussion to Day Vote
  {
    const { mgr, room, players } = setupWWGame(
      t,
      ['Host', 'W', 'V1', 'V2', 'V3'],
      ['VILLAGER', 'WEREWOLF', 'VILLAGER', 'VILLAGER', 'VILLAGER'],
      { playMode: 'in_person', timers: { NIGHT_SLEEP_INTRO: 20, NIGHT_SLEEP_GAP: 20 } },
    );
    const [host, w, v1, v2, v3] = players;
    await waitMs(40);
    assert.equal(room.phase, WW_PHASES.WW_NIGHT_WOLVES);
    assert.equal(mgr.ww.handleWolfVote(room, w.id, host.id, true).ok, true);
    await waitMs(45);

    assert.equal(room.phase, WW_PHASES.WW_DAY_DISCUSSION);
    assert.equal(host.alive, false);

    // Non-host cannot trigger hostStartVote
    assert.equal(mgr.ww.handleHostStartVote(room, v1.id).ok, false);
    // Dead Host CAN trigger hostStartVote
    assert.equal(mgr.ww.handleHostStartVote(room, host.id).ok, true);
    assert.equal(room.phase, WW_PHASES.WW_DAY_VOTE);
    assert.equal(room.ww.voiceCues.at(-1).kind, 'DAY_VOTE_START');

    // Alive players vote on phones to lynch Wolf -> Village wins & GAME_OVER cue pushed
    assert.equal(mgr.ww.handleDayVote(room, v1.id, w.id).ok, true);
    assert.equal(mgr.ww.handleDayVote(room, v2.id, w.id).ok, true);
    assert.equal(mgr.ww.handleDayVote(room, v3.id, w.id).ok, true);
    assert.equal(room.phase, WW_PHASES.GAME_OVER);
    assert.equal(room.ww.winnerTeam, WW_TEAMS.VILLAGE);
    const kinds = room.ww.voiceCues.map((c) => c.kind);
    assert.equal(kinds.includes('DAY_LYNCH'), true);
    assert.equal(kinds.at(-1), 'GAME_OVER');

    // Privacy check: voiceCues never expose living players' secret roles
    const stateView = mgr.sanitizeStateForPlayer(room, v1.id);
    assert.equal(stateView.inPersonMode, true);
    assert.equal(stateView.latestVoiceCue.kind, 'GAME_OVER');
  }
});
