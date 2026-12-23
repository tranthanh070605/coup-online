'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { createRoomManager, GAME_TYPES } = require('../game/roomManager');
const {
  MEANS_CARDS,
  CLUE_CARDS,
  CAUSE_OF_DEATH_TILE,
  LOCATION_TILES,
  STANDARD_SCENE_TILES,
  EVENT_TILES,
} = require('../game/deception/cards');
const {
  DC_ROLES,
  DC_TEAMS,
  DC_PHASES,
  validateForensicNote,
} = require('../game/deception/rules');

const FAST_DC_TIMERS = {
  DC_ROLE_REVEAL: 5000,
  DC_MURDER_PICK: 60000,
  DC_CLEVER_PICK: 60000,
  DC_ALLIES_ACTION: 60000,
  DC_FORENSIC_SETUP: 60000,
  DC_FORENSIC_ADD_CLUE: 60000,
  DC_EVENT_RESOLVE: 60000,
  DC_WITNESS_HUNT: 60000,
};

function setupDeceptionRoom(t, names, configPatch = {}, options = {}) {
  const timers = { ...FAST_DC_TIMERS, ...(options.timers || {}) };
  const mgr = createRoomManager(() => {}, { deception: timers });
  const room = mgr.createRoom('DC01');
  t.after(() => mgr.destroyRoom(room));

  const players = names.map((name, idx) => {
    const res = mgr.addPlayer(room, name, `s-${idx}`);
    assert.equal(res.ok, true, res.error);
    return res.player;
  });

  assert.equal(mgr.selectGame(room, players[0].id, GAME_TYPES.DECEPTION).ok, true);
  if (Object.keys(configPatch).length > 0) {
    const cfgRes = mgr.updateConfig(room, players[0].id, configPatch);
    assert.equal(cfgRes.ok, true, cfgRes.error);
  }
  return { mgr, room, players };
}

function getByRole(room) {
  const map = {};
  for (const p of room.players) {
    const r = room.dc.playerState[p.id].role;
    if (!map[r]) map[r] = [];
    map[r].push(p);
  }
  return map;
}

function advanceToInvestigate(mgr, room, players) {
  const hostId = players[0].id;
  if (room.phase === DC_PHASES.DC_ROLE_REVEAL) {
    assert.equal(mgr.handleGameEvent(room, hostId, 'dc:skipReveal', {}).ok, true);
  }
  const byRole = getByRole(room);

  if (room.phase === DC_PHASES.DC_MURDER_PICK) {
    const murderer = byRole[DC_ROLES.MURDERER][0];
    const mps = room.dc.playerState[murderer.id];
    assert.equal(
      mgr.handleGameEvent(room, murderer.id, 'dc:murderPick', {
        meansId: mps.meansCards[0].id,
        clueId: mps.clueCards[0].id,
      }).ok,
      true,
    );
  }

  if (room.phase === DC_PHASES.DC_CLEVER_PICK) {
    const clever = byRole[DC_ROLES.CLEVER_ACCOMPLICE][0];
    const target = room.players.find((p) => p.id !== room.dc.forensicId && p.id !== byRole[DC_ROLES.MURDERER][0].id);
    const tps = room.dc.playerState[target.id];
    assert.equal(
      mgr.handleGameEvent(room, clever.id, 'dc:cleverPick', {
        targetPlayerId: target.id,
        meansId: tps.meansCards[0].id,
        clueId: tps.clueCards[0].id,
      }).ok,
      true,
    );
  }

  if (room.phase === DC_PHASES.DC_ALLIES_ACTION) {
    if (byRole[DC_ROLES.LAB_TECH]) {
      const lab = byRole[DC_ROLES.LAB_TECH][0];
      const murderer = byRole[DC_ROLES.MURDERER][0];
      const mps = room.dc.playerState[murderer.id];
      assert.equal(
        mgr.handleGameEvent(room, lab.id, 'dc:labInspect', {
          targetPlayerId: murderer.id,
          cardType: 'means',
          cardId: mps.meansCards[0].id,
        }).ok,
        true,
      );
    }
    if (byRole[DC_ROLES.INSIDE_MAN]) {
      const inside = byRole[DC_ROLES.INSIDE_MAN][0];
      const inv = byRole[DC_ROLES.INVESTIGATOR][0];
      assert.equal(
        mgr.handleGameEvent(room, inside.id, 'dc:insideManStrip', { targetPlayerId: inv.id }).ok,
        true,
      );
    }
  }

  if (room.phase === DC_PHASES.DC_FORENSIC_SETUP) {
    const bullets = room.dc.activeTiles.map((t, i) => ({ tileId: t.id, optionIndex: i % 6 }));
    assert.equal(
      mgr.handleGameEvent(room, room.dc.forensicId, 'dc:forensicSetup', { bullets }).ok,
      true,
    );
  }

  return byRole;
}

test('1. 12-player room cap & Vietnamese card pool invariants (12x5 dealable, zero duplicates)', (t) => {
  assert.ok(MEANS_CARDS.length >= 100, `Expected >=100 means, got ${MEANS_CARDS.length}`);
  assert.ok(CLUE_CARDS.length >= 210, `Expected >=210 clues, got ${CLUE_CARDS.length}`);
  assert.equal(new Set(MEANS_CARDS.map((c) => c.name.toLowerCase())).size, MEANS_CARDS.length);
  assert.equal(new Set(CLUE_CARDS.map((c) => c.name.toLowerCase())).size, CLUE_CARDS.length);
  assert.equal(CAUSE_OF_DEATH_TILE.options.length, 6);
  assert.equal(LOCATION_TILES.length, 4);
  assert.equal(STANDARD_SCENE_TILES.length, 22);
  assert.equal(EVENT_TILES.length, 7);

  const names = Array.from({ length: 12 }, (_, i) => `P${i + 1}`);
  const { mgr, room, players } = setupDeceptionRoom(t, names, { cardsPerType: 5 });
  assert.equal(mgr.ROOM_MAX_PLAYERS, 12);
  assert.equal(mgr.addPlayer(room, 'P13', 's-13').ok, false);

  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  const seenMeans = new Set();
  const seenClues = new Set();
  for (const p of players) {
    const ps = room.dc.playerState[p.id];
    if (p.id === room.dc.forensicId) {
      assert.equal(ps.meansCards.length, 0);
      assert.equal(ps.clueCards.length, 0);
    } else {
      assert.equal(ps.meansCards.length, 5);
      assert.equal(ps.clueCards.length, 5);
      ps.meansCards.forEach((c) => seenMeans.add(c.id));
      ps.clueCards.forEach((c) => seenClues.add(c.id));
    }
  }
  assert.equal(seenMeans.size, 55);
  assert.equal(seenClues.size, 55);
});

test('2. Lobby config validation: min 4, host_pick Forensic, Accomplice/Clever mutual exclusion & balance', (t) => {
  const { mgr, room, players } = setupDeceptionRoom(t, ['An', 'Bình', 'Chi']);
  assert.equal(mgr.startGame(room, players[0].id).ok, false);

  const p4 = mgr.addPlayer(room, 'Dũng', 's-4').player;
  const p5 = mgr.addPlayer(room, 'Em', 's-5').player;
  const p6 = mgr.addPlayer(room, 'Phát', 's-6').player;

  // Host picks specific Forensic
  assert.equal(
    mgr.updateConfig(room, players[0].id, { forensicMode: 'host_pick', forensicPlayerId: p4.id }).ok,
    true,
  );
  // Mutual exclusion between Accomplice & Clever Accomplice
  assert.equal(
    mgr.updateConfig(room, players[0].id, { enableAccomplice: true, enableCleverAccomplice: true }).ok,
    true,
  );
  assert.equal(room.dcConfig.enableAccomplice, false);
  assert.equal(room.dcConfig.enableCleverAccomplice, true);

  // Force impossible both flags directly -> validation rejects
  room.dcConfig.enableAccomplice = true;
  assert.equal(mgr.startGame(room, players[0].id).ok, false);
  room.dcConfig.enableAccomplice = false;

  // Start with host_pick p4 as Forensic
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  assert.equal(room.dc.forensicId, p4.id);
  assert.ok(p5 && p6);
});

test('3. Core flow: 2 wrong guesses trigger +1 new Scene tile (keeping old 6 tiles), unlimited timer=null', (t) => {
  const { mgr, room, players } = setupDeceptionRoom(t, ['An', 'Bình', 'Chi', 'Dũng', 'Hà'], {
    rolePreset: 'classic',
    roundDurationSec: 0,
    enableEvents: false,
  });
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  const byRole = advanceToInvestigate(mgr, room, players);

  assert.equal(room.phase, DC_PHASES.DC_INVESTIGATE);
  assert.equal(room.timerEndsAt, null);
  assert.equal(room.dc.activeTiles.length, 6);

  const invs = byRole[DC_ROLES.INVESTIGATOR];
  const murderer = byRole[DC_ROLES.MURDERER][0];
  const mps = room.dc.playerState[murderer.id];

  // Wrong guess #1 (right means, wrong clue -> must NOT leak partial match!)
  const w1 = mgr.handleGameEvent(room, invs[0].id, 'dc:accuse', {
    targetPlayerId: murderer.id,
    meansId: mps.meansCards[0].id,
    clueId: mps.clueCards[1].id,
  });
  assert.equal(w1.ok, true);
  assert.equal(w1.outcome, 'WRONG');
  assert.equal(room.dc.playerState[invs[0].id].hasBadge, false);
  assert.equal(room.phase, DC_PHASES.DC_INVESTIGATE);
  assert.equal(room.dc.wrongSinceLastClue, 1);

  // Badge already spent -> rejected
  assert.equal(
    mgr.handleGameEvent(room, invs[0].id, 'dc:accuse', {
      targetPlayerId: murderer.id,
      meansId: mps.meansCards[0].id,
      clueId: mps.clueCards[0].id,
    }).ok,
    false,
  );

  // Wrong guess #2 -> opens DC_FORENSIC_ADD_CLUE!
  const w2 = mgr.handleGameEvent(room, invs[1].id, 'dc:accuse', {
    targetPlayerId: invs[0].id,
    meansId: room.dc.playerState[invs[0].id].meansCards[0].id,
    clueId: room.dc.playerState[invs[0].id].clueCards[0].id,
  });
  assert.equal(w2.ok, true);
  assert.equal(w2.outcome, 'WRONG_NEW_CLUE');
  assert.equal(room.phase, DC_PHASES.DC_FORENSIC_ADD_CLUE);
  assert.equal(room.dc.clueWave, 2);

  // Forensic adds 7th tile keeping all 6 previous tiles
  assert.equal(mgr.handleGameEvent(room, room.dc.forensicId, 'dc:forensicAddClue', { optionIndex: 2 }).ok, true);
  assert.equal(room.phase, DC_PHASES.DC_INVESTIGATE);
  assert.equal(room.dc.activeTiles.length, 7);

  // Remaining investigator guesses correctly -> Police win (no Witness)
  const resWin = mgr.handleGameEvent(room, invs[2].id, 'dc:accuse', {
    targetPlayerId: murderer.id,
    meansId: mps.meansCards[0].id,
    clueId: mps.clueCards[0].id,
  });
  assert.equal(resWin.ok, true);
  assert.equal(room.phase, DC_PHASES.GAME_OVER);
  assert.equal(room.dc.winnerTeam, DC_TEAMS.POLICE);
});

test('4. Witness Hunt: evil consultation, private evilChat, suggestion, NOT seeing Inside Man & flip win', (t) => {
  const { mgr, room, players } = setupDeceptionRoom(
    t,
    ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8'],
    {
      rolePreset: 'custom',
      enableAccomplice: true,
      enableWitness: true,
      enableInsideMan: true,
      enableLabTech: false,
      enableEvents: false,
    },
  );
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  const byRole = advanceToInvestigate(mgr, room, players);

  const witness = byRole[DC_ROLES.WITNESS][0];
  const murderer = byRole[DC_ROLES.MURDERER][0];
  const accomplice = byRole[DC_ROLES.ACCOMPLICE][0];
  const insideMan = byRole[DC_ROLES.INSIDE_MAN][0];
  const invs = byRole[DC_ROLES.INVESTIGATOR];

  // Witness sees Murderer + Accomplice ONLY (NOT Inside Man)
  const witView = mgr.sanitizeStateForPlayer(room, witness.id);
  assert.equal(witView.witnessSuspectIds.length, 2);
  assert.ok(witView.witnessSuspectIds.includes(murderer.id));
  assert.ok(witView.witnessSuspectIds.includes(accomplice.id));
  assert.ok(!witView.witnessSuspectIds.includes(insideMan.id));

  // Correct accusation triggers DC_WITNESS_HUNT
  const mps = room.dc.playerState[murderer.id];
  const validAccuser = invs.find((p) => room.dc.playerState[p.id].hasBadge);
  const accRes = mgr.handleGameEvent(room, validAccuser.id, 'dc:accuse', {
    targetPlayerId: murderer.id,
    meansId: mps.meansCards[0].id,
    clueId: mps.clueCards[0].id,
  });
  assert.equal(accRes.outcome, 'WITNESS_HUNT');
  assert.equal(room.phase, DC_PHASES.DC_WITNESS_HUNT);

  // Police cannot read/send evilChat or suggest
  assert.equal(mgr.handleGameEvent(room, validAccuser.id, 'dc:evilChat', { text: 'nghe lén' }).ok, false);
  assert.equal(mgr.handleGameEvent(room, validAccuser.id, 'dc:witnessSuggest', { targetPlayerId: witness.id }).ok, false);
  assert.equal(mgr.sanitizeStateForPlayer(room, validAccuser.id).evilChat.length, 0);

  // Accomplice suggests Witness & sends evilChat
  assert.equal(mgr.handleGameEvent(room, accomplice.id, 'dc:evilChat', { text: 'Tôi nghi Nhân chứng!' }).ok, true);
  assert.equal(mgr.handleGameEvent(room, accomplice.id, 'dc:witnessSuggest', { targetPlayerId: witness.id }).ok, true);
  assert.equal(mgr.sanitizeStateForPlayer(room, murderer.id).evilChat.length, 1);
  assert.equal(mgr.sanitizeStateForPlayer(room, murderer.id).witnessHunt.suggestions[accomplice.id], witness.id);
  assert.equal(mgr.sanitizeStateForPlayer(room, validAccuser.id).evilChat.length, 0);

  // Forensic cannot shoot or evilChat
  assert.equal(mgr.handleGameEvent(room, room.dc.forensicId, 'dc:evilChat', { text: 'lộ' }).ok, false);
  assert.equal(mgr.handleGameEvent(room, accomplice.id, 'dc:witnessHunt', { targetPlayerId: witness.id }).ok, false);

  // Murderer shoots Witness -> Evil steals the win!
  assert.equal(mgr.handleGameEvent(room, murderer.id, 'dc:witnessHunt', { targetPlayerId: witness.id }).ok, true);
  assert.equal(room.phase, DC_PHASES.GAME_OVER);
  assert.equal(room.dc.winnerTeam, DC_TEAMS.MURDERER);
});

test('5. Undercover Allies: Clever Accomplice trap, Lab Tech private inspect, Inside Man strip & all-badges-lost', (t) => {
  const { mgr, room, players } = setupDeceptionRoom(
    t,
    ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8'],
    {
      rolePreset: 'allies',
      enableEvents: false,
    },
  );
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  const byRole = advanceToInvestigate(mgr, room, players);

  const lab = byRole[DC_ROLES.LAB_TECH][0];
  const inv0 = byRole[DC_ROLES.INVESTIGATOR][0];
  // Inside Man stripped inv0 publicly at start of investigation
  assert.equal(room.dc.playerState[inv0.id].hasBadge, false);
  assert.equal(mgr.sanitizeStateForPlayer(room, lab.id).labInspect.isSolution, true);
  assert.equal(mgr.sanitizeStateForPlayer(room, inv0.id).labInspect, null);

  // Police guesses Clever Accomplice's false solution -> instant Evil win!
  const fsObj = room.dc.falseSolution;
  const guesser = byRole[DC_ROLES.INVESTIGATOR].find((p) => room.dc.playerState[p.id].hasBadge);
  const trapRes = mgr.handleGameEvent(room, guesser.id, 'dc:accuse', {
    targetPlayerId: fsObj.targetPlayerId,
    meansId: fsObj.meansId,
    clueId: fsObj.clueId,
  });
  assert.equal(trapRes.outcome, 'TRAP');
  assert.equal(room.phase, DC_PHASES.GAME_OVER);
  assert.equal(room.dc.winnerTeam, DC_TEAMS.MURDERER);
});

test('6. All 7 Event Tiles execute cleanly without deadlocks (incl. PERFECT_CRIME flipping Forensic)', (t) => {
  const { mgr, room, players } = setupDeceptionRoom(t, ['An', 'Bình', 'Chi', 'Dũng', 'Hà', 'Kha'], {
    rolePreset: 'classic',
    enableEvents: true,
  });
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  const byRole = advanceToInvestigate(mgr, room, players);
  const forensicId = room.dc.forensicId;
  const murderer = byRole[DC_ROLES.MURDERER][0];
  const accomplice = byRole[DC_ROLES.ACCOMPLICE][0];
  const invs = byRole[DC_ROLES.INVESTIGATOR];
  const witness = byRole[DC_ROLES.WITNESS][0];

  const triggerTwoWrongs = () => {
    room.dc.playerState[invs[0].id].hasBadge = true;
    room.dc.playerState[invs[1].id].hasBadge = true;
    room.dc.playerState[witness.id].hasBadge = true;
    mgr.handleGameEvent(room, invs[0].id, 'dc:accuse', {
      targetPlayerId: accomplice.id,
      meansId: room.dc.playerState[accomplice.id].meansCards[0].id,
      clueId: room.dc.playerState[accomplice.id].clueCards[0].id,
    });
    mgr.handleGameEvent(room, invs[1].id, 'dc:accuse', {
      targetPlayerId: accomplice.id,
      meansId: room.dc.playerState[accomplice.id].meansCards[0].id,
      clueId: room.dc.playerState[accomplice.id].clueCards[0].id,
    });
  };

  // 1. PERFECT_CRIME with another Event right behind -> Forensic flips to MURDERER team secretly
  const perfectTile = EVENT_TILES.find((e) => e.code === 'PERFECT_CRIME');
  const secondEv = EVENT_TILES.find((e) => e.code === 'FRESH_EYES');
  room.dc.sceneDeck.unshift(perfectTile, secondEv);
  triggerTwoWrongs();
  assert.equal(room.dc.forensicTurnedEvil, true);
  assert.equal(mgr.sanitizeStateForPlayer(room, forensicId).forensicTurnedEvil, true);
  assert.equal(mgr.sanitizeStateForPlayer(room, invs[0].id).forensicTurnedEvil, null);
  assert.equal(room.phase, DC_PHASES.DC_FORENSIC_ADD_CLUE);
  assert.equal(mgr.handleGameEvent(room, forensicId, 'dc:forensicAddClue', { optionIndex: 1 }).ok, true);

  // 2. SECRET_CLUE -> adds 2 tiles in a row
  const beforeCount = room.dc.activeTiles.length;
  room.dc.sceneDeck.unshift(EVENT_TILES.find((e) => e.code === 'SECRET_CLUE'));
  triggerTwoWrongs();
  assert.equal(room.phase, DC_PHASES.DC_FORENSIC_ADD_CLUE);
  assert.equal(mgr.handleGameEvent(room, forensicId, 'dc:forensicAddClue', { optionIndex: 0 }).ok, true);
  assert.equal(room.phase, DC_PHASES.DC_FORENSIC_ADD_CLUE);
  assert.equal(mgr.handleGameEvent(room, forensicId, 'dc:forensicAddClue', { optionIndex: 2 }).ok, true);
  assert.equal(room.dc.activeTiles.length, beforeCount + 2);

  // 3. REINVESTIGATION -> restores lost badge
  room.dc.sceneDeck.unshift(EVENT_TILES.find((e) => e.code === 'REINVESTIGATION'));
  triggerTwoWrongs();
  assert.equal(room.phase, DC_PHASES.DC_EVENT_RESOLVE);
  assert.equal(mgr.handleGameEvent(room, forensicId, 'dc:eventAction', { targetPlayerId: invs[0].id }).ok, true);
  assert.equal(room.dc.playerState[invs[0].id].hasBadge, true);
  assert.equal(mgr.handleGameEvent(room, forensicId, 'dc:forensicAddClue', { optionIndex: 0 }).ok, true);

  // 4. CLEARED_SUSPICION -> crosses out an innocent card
  room.dc.sceneDeck.unshift(EVENT_TILES.find((e) => e.code === 'CLEARED_SUSPICION'));
  triggerTwoWrongs();
  assert.equal(room.phase, DC_PHASES.DC_EVENT_RESOLVE);
  const innCard = room.dc.playerState[invs[0].id].meansCards[0];
  assert.equal(
    mgr.handleGameEvent(room, forensicId, 'dc:eventAction', {
      targetPlayerId: invs[0].id,
      cardType: 'means',
      cardId: innCard.id,
    }).ok,
    true,
  );
  assert.ok(room.dc.playerState[invs[0].id].eliminatedCards.means.includes(innCard.id));
  assert.equal(mgr.handleGameEvent(room, forensicId, 'dc:forensicAddClue', { optionIndex: 0 }).ok, true);

  // 5. MISDIRECTION -> removes 1 standard scene tile before adding new one
  room.dc.sceneDeck.unshift(EVENT_TILES.find((e) => e.code === 'MISDIRECTION'));
  triggerTwoWrongs();
  const remTile = room.dc.activeTiles.find((x) => x.kind === 'scene');
  assert.equal(mgr.handleGameEvent(room, forensicId, 'dc:eventAction', { tileId: remTile.id }).ok, true);
  assert.ok(room.dc.removedTiles.some((x) => x.id === remTile.id));
  assert.equal(mgr.handleGameEvent(room, forensicId, 'dc:forensicAddClue', { optionIndex: 0 }).ok, true);

  // 6. FRESH_EYES -> moves 1 bullet on Cause of Death tile
  room.dc.sceneDeck.unshift(EVENT_TILES.find((e) => e.code === 'FRESH_EYES'));
  triggerTwoWrongs();
  assert.equal(
    mgr.handleGameEvent(room, forensicId, 'dc:eventAction', { tileId: CAUSE_OF_DEATH_TILE.id, optionIndex: 4 }).ok,
    true,
  );
  assert.equal(room.dc.activeTiles.find((x) => x.id === CAUSE_OF_DEATH_TILE.id).bulletIndex, 4);
  assert.equal(mgr.handleGameEvent(room, forensicId, 'dc:forensicAddClue', { optionIndex: 0 }).ok, true);

  // 7. PLOT_TWIST -> Murderer swaps 1 card, Forensic moves up to 2 bullets
  room.dc.sceneDeck.unshift(EVENT_TILES.find((e) => e.code === 'PLOT_TWIST'));
  triggerTwoWrongs();
  const newMeans = room.dc.playerState[murderer.id].meansCards[1];
  assert.equal(
    mgr.handleGameEvent(room, murderer.id, 'dc:eventAction', { cardType: 'means', cardId: newMeans.id }).ok,
    true,
  );
  assert.equal(room.dc.solution.meansId, newMeans.id);
  assert.equal(
    mgr.handleGameEvent(room, forensicId, 'dc:eventAction', {
      moves: [{ tileId: CAUSE_OF_DEATH_TILE.id, optionIndex: 2 }],
    }).ok,
    true,
  );
  assert.equal(mgr.handleGameEvent(room, forensicId, 'dc:forensicAddClue', { optionIndex: 0 }).ok, true);
  assert.equal(room.phase, DC_PHASES.DC_INVESTIGATE);
});

test('7. Forensic free-text note & Codenames-style anti-cheat filter + chat/ping locks', (t) => {
  // Pure unit tests of anti-cheat filter
  const ctx = {
    maxChars: 30,
    suspects: [{ id: 'p1', name: 'Minh Anh' }, { id: 'p2', name: 'Tú' }],
    cards: [
      { id: 'm1', name: 'Dao găm', cardType: 'means' },
      { id: 'm2', name: 'Thuốc độc Xyanua', cardType: 'means' },
      { id: 'c1', name: 'Nhẫn cưới khắc chữ', cardType: 'clue' },
      { id: 'c2', name: 'Điện thoại vỡ màn hình', cardType: 'clue' },
    ],
  };

  // Valid abstract hints
  assert.equal(validateForensicNote('lạnh lẽo về đêm', ctx).ok, true);
  assert.equal(validateForensicNote('sự phản bội đau đớn', ctx).ok, true);

  // Blocked: length > 30
  assert.equal(validateForensicNote('một câu gợi ý cực kỳ dài vượt quá ba mươi ký tự', ctx).code, 'TOO_LONG');
  // Blocked: exact / diacritic stripped / leetspeak / spaced / reversed / adjacent swap
  assert.equal(validateForensicNote('dùng xyanua', ctx).code, 'FORBIDDEN_CARD');
  assert.equal(validateForensicNote('xy4nu4', ctx).code, 'FORBIDDEN_CARD');
  assert.equal(validateForensicNote('x y a n u a', ctx).code, 'FORBIDDEN_CARD');
  assert.equal(validateForensicNote('aunayx', ctx).code, 'FORBIDDEN_CARD');
  assert.equal(validateForensicNote('xynaua', ctx).code, 'FORBIDDEN_CARD');
  assert.equal(validateForensicNote('liên quan nhẫn', ctx).code, 'FORBIDDEN_CARD');
  // Blocked: suspect name & leetspeak
  assert.equal(validateForensicNote('hỏi m1nh đi', ctx).code, 'FORBIDDEN_SUSPECT');
  assert.equal(validateForensicNote('nhìn Tú kìa', ctx).code, 'FORBIDDEN_SUSPECT');
  // Blocked: coordinates, seat number, card color, role callouts
  assert.equal(validateForensicNote('xem ô A1', ctx).code, 'FORBIDDEN_META');
  assert.equal(validateForensicNote('người số 2', ctx).code, 'FORBIDDEN_META');
  assert.equal(validateForensicNote('lá đỏ đầu tiên', ctx).code, 'FORBIDDEN_META');
  assert.equal(validateForensicNote('đồng phạm đang nói', ctx).code, 'FORBIDDEN_META');

  // Engine integration: disabled by default
  const { mgr, room, players } = setupDeceptionRoom(t, ['Lan', 'Bình', 'Chi', 'Dũng'], {
    enableForensicNote: false,
  });
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  advanceToInvestigate(mgr, room, players);
  assert.equal(mgr.handleGameEvent(room, room.dc.forensicId, 'dc:forensicNote', { text: 'lạnh lẽo' }).ok, false);
  assert.equal(mgr.handleGameEvent(room, room.dc.forensicId, 'dc:chat', { text: 'hi' }).ok, false);

  // Restart with Forensic note enabled (25 chars)
  room.phase = DC_PHASES.GAME_OVER;
  assert.equal(mgr.restartToLobby(room, players[0].id).ok, true);
  assert.equal(
    mgr.updateConfig(room, players[0].id, { enableForensicNote: true, forensicNoteCharLimit: 25 }).ok,
    true,
  );
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  const byRole = advanceToInvestigate(mgr, room, players);
  const fid = room.dc.forensicId;
  const inv0 = byRole[DC_ROLES.INVESTIGATOR][0];

  // Forensic still locked from chat & ping even with note enabled
  assert.equal(mgr.handleGameEvent(room, fid, 'dc:chat', { text: 'chat' }).ok, false);
  assert.equal(
    mgr.handleGameEvent(room, fid, 'dc:pingCard', {
      targetPlayerId: inv0.id,
      cardType: 'means',
      cardId: room.dc.playerState[inv0.id].meansCards[0].id,
    }).ok,
    false,
  );

  // Non-forensic cannot post note
  assert.equal(mgr.handleGameEvent(room, inv0.id, 'dc:forensicNote', { text: 'lạnh lẽo' }).ok, false);
  // Forensic posts valid 1st note in Wave 1 (pick abstract phrase guaranteed not to match random cards)
  const candidates = ['bí ẩn sâu xa', 'quá khứ u ám', 'rất căng thẳng', 'tĩnh lặng vô cùng', 'niềm tin tan vỡ'];
  const validPhrase = candidates.find((phrase) =>
    validateForensicNote(phrase, {
      maxChars: 25,
      suspects: players.filter((p) => p.id !== fid).map((p) => ({ id: p.id, name: p.name })),
      cards: players
        .filter((p) => p.id !== fid)
        .flatMap((p) => [
          ...room.dc.playerState[p.id].meansCards,
          ...room.dc.playerState[p.id].clueCards,
        ]),
    }).ok,
  );
  assert.ok(validPhrase, 'Expected at least one valid abstract hint phrase');
  const n1 = mgr.handleGameEvent(room, fid, 'dc:forensicNote', { text: validPhrase });
  assert.equal(n1.ok, true, n1.error);
  // 2nd note in same wave blocked
  assert.equal(mgr.handleGameEvent(room, fid, 'dc:forensicNote', { text: 'âm u tối tăm' }).ok, false);
  // Ping cooldown check for investigator
  const pingPayload = {
    targetPlayerId: inv0.id,
    cardType: 'means',
    cardId: room.dc.playerState[inv0.id].meansCards[0].id,
  };
  assert.equal(mgr.handleGameEvent(room, inv0.id, 'dc:pingCard', pingPayload).ok, true);
  assert.equal(mgr.handleGameEvent(room, inv0.id, 'dc:pingCard', pingPayload).ok, false);
});

test('8. Frontend VM integration: Lobby -> Night 0 -> Forensic Setup -> Investigate -> Game Over -> Lobby', (t) => {
  const rootDir = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(rootDir, 'public/index.html'), 'utf8');

  function makeClassList() {
    const set = new Set();
    return {
      add: (...c) => c.forEach((x) => set.add(x)),
      remove: (...c) => c.forEach((x) => set.delete(x)),
      toggle: (x, force) => {
        if (force === true) { set.add(x); return true; }
        if (force === false) { set.delete(x); return false; }
        if (set.has(x)) { set.delete(x); return false; }
        set.add(x);
        return true;
      },
      contains: (x) => set.has(x),
    };
  }

  function makeEl(id = '', tagName = 'DIV') {
    return {
      id,
      tagName: tagName.toUpperCase(),
      className: '',
      classList: makeClassList(),
      innerHTML: '',
      textContent: '',
      value: '',
      disabled: false,
      dataset: {},
      style: {},
      children: [],
      scrollTop: 0,
      scrollHeight: 0,
      appendChild(c) { this.children.push(c); return c; },
      remove() {},
      addEventListener() {},
      querySelector() { return null; },
      querySelectorAll() { return []; },
      closest() { return null; },
      getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; },
      setAttribute() {},
      getAttribute() { return null; },
    };
  }

  const elements = new Map();
  const idRegex = /<(main|div|section|aside|header|footer|ul|form|input|select|button|span|p|h[1-4])\b[^>]*\bid="([^"]+)"/gi;
  let m;
  while ((m = idRegex.exec(html)) !== null) {
    const el = makeEl(m[2], m[1]);
    if (m[2] === 'view-home') el.classList.add('active');
    elements.set(m[2], el);
  }

  const socketHandlers = {};
  const lsMap = new Map();
  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Map,
    Set,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    Promise,
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    requestAnimationFrame: () => 1,
    localStorage: {
      getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
      setItem: (k, v) => lsMap.set(k, String(v)),
      removeItem: (k) => lsMap.delete(k),
    },
    confirm: () => true,
    navigator: { clipboard: { writeText: async () => {} } },
    document: {
      getElementById: (id) => elements.get(id) || makeEl(id),
      createElement: (tag) => makeEl('', tag),
      querySelector: () => null,
      querySelectorAll: (sel) => {
        if (sel === 'main.view') return [...elements.values()].filter((e) => e.tagName === 'MAIN');
        return [];
      },
      addEventListener: () => {},
    },
    io: () => ({
      on: (ev, cb) => { socketHandlers[ev] = cb; },
      emit: (_ev, _pl, cb) => { if (typeof cb === 'function') cb({ ok: true }); },
    }),
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);

  for (const rel of [
    'public/games/registry.js',
    'public/games/roundTable.js',
    'public/games/tableFx.js',
    'public/games/deceptionFx.js',
    'public/games/deception.js',
    'public/client.js',
  ]) {
    vm.runInContext(fs.readFileSync(path.join(rootDir, rel), 'utf8'), sandbox, { filename: rel });
  }

  const getActiveViews = () =>
    [...elements.values()].filter((e) => e.tagName === 'MAIN' && e.classList.contains('active')).map((e) => e.id);

  const { mgr, room, players } = setupDeceptionRoom(t, ['An', 'Bình', 'Chi', 'Dũng'], {
    enableForensicNote: true,
    forensicNoteCharLimit: 30,
  });
  const hostId = players[0].id;
  const emitState = (pid = hostId) => socketHandlers['game:state'](mgr.sanitizeStateForPlayer(room, pid));

  emitState();
  assert.deepEqual(getActiveViews(), ['view-lobby']);

  assert.equal(mgr.startGame(room, hostId).ok, true);
  emitState();
  assert.deepEqual(getActiveViews(), ['view-deception']);

  advanceToInvestigate(mgr, room, players);
  emitState(room.dc.forensicId);
  assert.ok(elements.get('dc-scene-body').innerHTML.includes('Ghi chú của Pháp y'));

  assert.equal(mgr.handleGameEvent(room, hostId, 'dc:hostEndGame', {}).ok, true);
  emitState();
  assert.ok(elements.get('dc-phase-banner').innerHTML.includes('CHIẾN THẮNG'));

  assert.equal(mgr.restartToLobby(room, hostId).ok, true);
  emitState();
  assert.deepEqual(getActiveViews(), ['view-lobby']);
});
