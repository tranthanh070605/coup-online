'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const {
  CN_TOPICS,
  CN_LEVELS,
  normalizeText,
  getTopicMetadata,
  getTotalWordCount,
  getCandidateWords,
  pickBoardWords,
} = require('../game/codenames/words');
const {
  CN_LIMITS,
  CN_TEAMS,
  CN_ROLES,
  CN_CARD_TYPES,
  CN_CARD_ART,
  CN_PHASES,
  determineStartingTeam,
  extractForbiddenTerms,
  validateClueWord,
} = require('../game/codenames/rules');
const { createRoomManager } = require('../game/roomManager');

const FAST_CN_TIMERS = {
  CN_CLUE: 60000,
  CN_GUESS: 60000,
};

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function setupCodenamesRoom(t, names, options = {}) {
  const timersOverride = options.useDefaultTimers
    ? {}
    : { codenames: { ...FAST_CN_TIMERS, ...(options.timers || {}) } };
  const mgr = createRoomManager(() => {}, timersOverride);
  const room = mgr.createRoom('CN01');
  t.after(() => mgr.destroyRoom(room));

  const players = names.map((name, idx) => {
    const res = mgr.addPlayer(room, name, `sock-${idx}`);
    assert.equal(res.ok, true);
    return res.player;
  });

  const sel = mgr.selectGame(room, players[0].id, 'codenames');
  assert.equal(sel.ok, true);

  if (options.config) {
    const upd = mgr.updateConfig(room, players[0].id, options.config);
    assert.equal(upd.ok, true, upd.error);
  }

  return { mgr, room, players };
}

function getTeamSpymasterAndOperative(room, team) {
  const spyId = room.players.find(
    (p) => room.cn.teamsById[p.id] === team && room.cn.rolesById[p.id] === CN_ROLES.SPYMASTER,
  )?.id;
  const opId = room.players.find(
    (p) => room.cn.teamsById[p.id] === team && room.cn.rolesById[p.id] === CN_ROLES.OPERATIVE,
  )?.id;
  return { spyId, opId };
}

function pickSafeClue(board, candidates, maxChars = 30) {
  for (const c of candidates) {
    if (validateClueWord(c, board, { maxChars }).ok) return c;
  }
  const fallbacks = ['Zqxjvw kptmnb vbnmzx qwrtyu', 'Zqxjvw kptmnb', 'Zqxjvw'];
  for (const fb of fallbacks) {
    if (fb.length <= maxChars && validateClueWord(fb, board, { maxChars }).ok) return fb;
  }
  return 'Zqx'.slice(0, maxChars);
}

test('1. Assets: all 9 character illustrations exist (>0 bytes) and board cards carry valid artUrl', (t) => {
  const assetDir = path.join(__dirname, '..', 'public', 'assets', 'codenames');
  const allFiles = [
    ...CN_CARD_ART.RED,
    ...CN_CARD_ART.BLUE,
    ...CN_CARD_ART.NEUTRAL,
    ...CN_CARD_ART.ASSASSIN,
  ];
  assert.equal(allFiles.length, 9);
  for (const fname of allFiles) {
    const full = path.join(assetDir, fname);
    assert.equal(fs.existsSync(full), true, `Missing asset: ${fname}`);
    const stat = fs.statSync(full);
    assert.ok(stat.size > 10000, `Asset ${fname} unexpectedly small: ${stat.size}`);
  }

  // Check board assignment artUrls
  const { mgr, room, players } = setupCodenamesRoom(t, ['An', 'Binh', 'Chi', 'Dung']);
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  assert.equal(room.cn.board.length, 25);
  for (const card of room.cn.board) {
    assert.ok(card.artUrl.startsWith('/assets/codenames/'));
    const diskPath = path.join(__dirname, '..', 'public', card.artUrl);
    assert.equal(fs.existsSync(diskPath), true);
  }
  mgr.destroyRoom(room);
});

test('2. Word bank: 10 topics, >= 2000 Oxford 3000 words, 0 EN/VI duplicates, A1-B2 >= 200, no repeat across 30 games', () => {
  assert.equal(CN_TOPICS.length, 10);
  assert.equal(CN_LEVELS.length, 5);
  const total = getTotalWordCount();
  assert.ok(total >= 2000, `Expected >= 2000 words, got ${total}`);

  const meta = getTopicMetadata();
  for (const t of meta) {
    assert.ok(t.count >= 150, `Topic ${t.id} has only ${t.count} words`);
  }

  const all = getCandidateWords(['all'], 'all');
  const enSeen = new Set();
  const viSeen = new Set();
  const lvlCounts = { A1: 0, A2: 0, B1: 0, B2: 0 };

  for (const w of all) {
    assert.ok(w.en && w.ipa && w.pos && w.vi && w.level && w.example, `Incomplete word: ${JSON.stringify(w)}`);
    const ek = w.en.toLowerCase();
    const vk = w.vi.toLowerCase();
    assert.equal(enSeen.has(ek), false, `Duplicate EN: ${w.en}`);
    assert.equal(viSeen.has(vk), false, `Duplicate VI: ${w.vi}`);
    enSeen.add(ek);
    viSeen.add(vk);
    lvlCounts[w.level] += 1;
  }

  assert.ok(lvlCounts.A1 >= 200);
  assert.ok(lvlCounts.A2 >= 200);
  assert.ok(lvlCounts.B1 >= 200);
  assert.ok(lvlCounts.B2 >= 200);

  // No repeat across 30 consecutive 5x5 boards (750 words)
  const used = new Set();
  const seenPicked = new Set();
  for (let i = 0; i < 30; i += 1) {
    const boardWords = pickBoardWords(['all'], 'all', used, 25);
    assert.equal(boardWords.length, 25);
    for (const w of boardWords) {
      assert.equal(seenPicked.has(w.key), false, `Repeated word across boards: ${w.key}`);
      seenPicked.add(w.key);
    }
  }
});

test('3. Rules 4-8 players: enforces min/max, odd player balance (3v2, 4v3), and seat/spymaster switching', (t) => {
  assert.equal(CN_LIMITS.MIN, 4);
  assert.equal(CN_LIMITS.MAX, 8);

  // 3 players rejected
  const { mgr, room, players } = setupCodenamesRoom(
    t,
    ['P1', 'P2', 'P3'],
  );
  let startRes = mgr.startGame(room, players[0].id);
  assert.equal(startRes.ok, false);

  // Add 4th & 5th players (5p -> 3v2)
  const p4 = mgr.addPlayer(room, 'P4', 's4').player;
  const p5 = mgr.addPlayer(room, 'P5', 's5').player;
  const lobbyCfg = mgr.sanitizeStateForPlayer(room, players[0].id).lobbyConfigs.codenames;
  assert.equal(lobbyCfg.validation.ok, true);
  assert.equal(lobbyCfg.validation.redCount, 3);
  assert.equal(lobbyCfg.validation.blueCount, 2);

  // Bigger team starts first with 9 words
  assert.equal(determineStartingTeam(3, 2), CN_TEAMS.RED);
  assert.equal(determineStartingTeam(3, 4), CN_TEAMS.BLUE);

  // Self pick seat & spymaster transfer
  assert.equal(
    mgr.handleGameEvent(room, p4.id, 'cn:pickSeat', { team: 'BLUE', role: 'SPYMASTER' }).ok,
    true,
  );
  assert.equal(room.cnConfig.assignments[p4.id].team, 'BLUE');
  assert.equal(room.cnConfig.assignments[p4.id].role, 'SPYMASTER');

  // Host randomize teams preserves valid balance
  assert.equal(mgr.handleGameEvent(room, players[0].id, 'cn:randomizeTeams', {}).ok, true);
  startRes = mgr.startGame(room, players[0].id);
  assert.equal(startRes.ok, true);
  assert.equal(room.cn.board.filter((c) => c.color === room.cn.startingTeam).length, 9);
  assert.equal(
    room.cn.board.filter((c) => c.color !== room.cn.startingTeam && c.color !== 'NEUTRAL' && c.color !== 'ASSASSIN').length,
    8,
  );
  assert.equal(room.cn.board.filter((c) => c.color === 'NEUTRAL').length, 7);
  assert.equal(room.cn.board.filter((c) => c.color === 'ASSASSIN').length, 1);

  // 7 players -> 4v3
  mgr.destroyRoom(room);
  const s7 = setupCodenamesRoom(t, ['A', 'B', 'C', 'D', 'E', 'F', 'G']);
  const cfg7 = mgr.sanitizeStateForPlayer(s7.room, s7.players[0].id).lobbyConfigs.codenames;
  assert.equal(cfg7.validation.redCount, 4);
  assert.equal(cfg7.validation.blueCount, 3);
  assert.equal(mgr.startGame(s7.room, s7.players[0].id).ok, true);
  assert.equal(s7.room.cn.startingTeam, CN_TEAMS.RED);
  assert.equal(s7.room.cn.remaining.RED, 9);
  assert.equal(s7.room.cn.remaining.BLUE, 8);

  // 9th player cannot start codenames
  mgr.destroyRoom(s7.room);
  const s9 = setupCodenamesRoom(t, ['1', '2', '3', '4', '5', '6', '7', '8', '9']);
  assert.equal(mgr.startGame(s9.room, s9.players[0].id).ok, false);
  mgr.destroyRoom(s9.room);
});

test('4. Language modes (bilingual, mixed 13/12, vi) & meaningAssist (show, peek, off privacy)', (t) => {
  // Mixed + meaningAssist=off
  const { mgr, room, players } = setupCodenamesRoom(
    t,
    ['An', 'Binh', 'Chi', 'Dung'],
    { config: { languageMode: 'mixed', meaningAssist: 'off' } },
  );
  assert.equal(mgr.startGame(room, players[0].id).ok, true);

  const enCount = room.cn.board.filter((c) => c.displayLang === 'en').length;
  const viCount = room.cn.board.filter((c) => c.displayLang === 'vi').length;
  assert.equal(enCount, 13);
  assert.equal(viCount, 12);

  const { spyId, opId } = getTeamSpymasterAndOperative(room, room.cn.currentTeam);
  const opView = mgr.sanitizeStateForPlayer(room, opId);
  const spyView = mgr.sanitizeStateForPlayer(room, spyId);

  // Operative sees vi=null on unrevealed EN cards when meaningAssist='off', Spymaster still sees vi
  const unrevealedEnForOp = opView.board.filter((c) => c.displayLang === 'en' && !c.revealed);
  assert.ok(unrevealedEnForOp.every((c) => c.vi === null && c.example === null));
  assert.ok(spyView.board.every((c) => typeof c.vi === 'string' && c.vi.length > 0));

  mgr.destroyRoom(room);

  // VI mode
  const sVi = setupCodenamesRoom(
    t,
    ['An', 'Binh', 'Chi', 'Dung'],
    { config: { languageMode: 'vi', meaningAssist: 'show' } },
  );
  assert.equal(mgr.startGame(sVi.room, sVi.players[0].id).ok, true);
  assert.equal(sVi.room.cn.board.every((c) => c.displayLang === 'vi'), true);
  mgr.destroyRoom(sVi.room);
});

test('5. Security & privacy: Operative hides unrevealed color/artUrl; Spymaster sees all; Spymaster chat locked during play', (t) => {
  const { mgr, room, players } = setupCodenamesRoom(
    t,
    ['An', 'Binh', 'Chi', 'Dung'],
  );
  assert.equal(mgr.startGame(room, players[0].id).ok, true);

  const red = getTeamSpymasterAndOperative(room, CN_TEAMS.RED);
  const blue = getTeamSpymasterAndOperative(room, CN_TEAMS.BLUE);

  const opState = mgr.sanitizeStateForPlayer(room, red.opId);
  assert.equal(opState.board.every((c) => c.color === null && c.artUrl === null), true);

  const spyState = mgr.sanitizeStateForPlayer(room, red.spyId);
  assert.equal(spyState.board.every((c) => c.color !== null && c.artUrl !== null), true);

  // Spymaster chat & reactions blocked during active game (only clue+count allowed)
  const spyChat = mgr.handleGameEvent(room, red.spyId, 'cn:chat', { channel: 'all', text: 'Gợi ý ngầm!' });
  assert.equal(spyChat.ok, false);
  const spyReact = mgr.handleGameEvent(room, red.spyId, 'cn:react', { targetId: red.opId, reaction: 'NICE' });
  assert.equal(spyReact.ok, false);

  // Giving a clue posts structured clue+number entry into chat.all
  const activeSpy = room.cn.currentTeam === CN_TEAMS.RED ? red.spyId : blue.spyId;
  const voiceClue = pickSafeClue(room.cn.board, ['VoiceClue', 'QxClueAlpha']);
  assert.equal(mgr.handleGameEvent(room, activeSpy, 'cn:giveClue', { word: voiceClue, count: 2 }).ok, true);
  assert.equal(room.cn.chat.all.some((m) => m.isClue && m.clueWord === voiceClue && m.clueCount === 2), true);

  // Operative team chat isolated per team
  assert.equal(mgr.handleGameEvent(room, red.opId, 'cn:chat', { channel: 'team', text: 'Bàn đỏ thôi' }).ok, true);
  assert.equal(mgr.handleGameEvent(room, blue.opId, 'cn:chat', { channel: 'team', text: 'Bàn xanh thôi' }).ok, true);

  const redView = mgr.sanitizeStateForPlayer(room, red.opId);
  const blueView = mgr.sanitizeStateForPlayer(room, blue.opId);
  assert.equal(redView.chat.team.length, 1);
  assert.equal(redView.chat.team[0].text, 'Bàn đỏ thôi');
  assert.equal(blueView.chat.team.length, 1);
  assert.equal(blueView.chat.team[0].text, 'Bàn xanh thôi');

  mgr.destroyRoom(room);
});

test('6. Clue anti-cheat & char limits (20/30/40 NFC): multi-word allowed, smart false-positive prevention, matchedCard metadata', () => {
  const board = [
    { index: 0, en: 'Apple', vi: 'Quả táo', color: 'RED', revealed: false },
    { index: 1, en: 'Sun', vi: 'Mặt trời', color: 'BLUE', revealed: false },
    { index: 2, en: 'Dog', vi: 'Con chó', color: 'NEUTRAL', revealed: false },
    { index: 3, en: 'Book', vi: 'Cuốn sách', color: 'RED', revealed: true },
    { index: 4, en: 'Mother', vi: 'Người mẹ', color: 'BLUE', revealed: false },
    { index: 5, en: 'Banana', vi: 'Quả chuối', color: 'NEUTRAL', revealed: false },
    { index: 6, en: 'Island', vi: 'Hòn đảo', color: 'RED', revealed: false },
    { index: 7, en: 'Strawberry', vi: 'Dâu tây', color: 'ASSASSIN', revealed: false },
    { index: 8, en: 'Butter', vi: 'Bơ', color: 'NEUTRAL', revealed: false },
  ];

  assert.equal(normalizeText('Quả Táo'), 'qua tao');
  const appleCheck = validateClueWord('Apple', board);
  assert.equal(appleCheck.ok, false);
  assert.equal(appleCheck.code, 'FORBIDDEN_CARD');
  assert.equal(appleCheck.matchedCard.en, 'Apple');

  assert.equal(validateClueWord('apples', board).ok, false);
  assert.equal(validateClueWord('Sunshine', board).ok, false);
  assert.equal(validateClueWord('tao', board).ok, false);
  assert.equal(validateClueWord('Táo', board).ok, false);
  assert.equal(validateClueWord('Mặt trời', board).ok, false);
  assert.equal(validateClueWord('Ăn chuối buổi sáng', board).ok, false);

  // Short 2-char single-word VI card ("Bơ") blocks exact tone "bơ" without false-blocking "bờ"
  assert.equal(validateClueWord('Bánh mì bơ sữa', board).ok, false);
  assert.equal(validateClueWord('Đứng trên bờ sông', board).ok, true);

  // Smart anti-cheat: does NOT false-block common Vietnamese words inside unrelated English words
  assert.equal(validateClueWord('Một ngày bình yên', board).ok, true);
  assert.equal(validateClueWord('Người bạn thân thiết', board).ok, true);
  assert.equal(validateClueWord('Một lần uống trà ngon', board).ok, true);

  // Revealed card words & Vietnamese classifier 'Con vật' are allowed; >3 words allowed within limit
  assert.equal(validateClueWord('Book', board).ok, true);
  assert.equal(validateClueWord('Con vật rất dễ thương', board).ok, true);
  assert.equal(validateClueWord('Fruit', board).ok, true);

  // 10 / 20 / 30 / 40 NFC character limits (spaces & diacritics counted as 1 char per NFC glyph)
  const clue12 = 'Đồ ăn ngọt à'; // 12 NFC chars
  assert.equal(clue12.length, 12);
  assert.equal(validateClueWord(clue12, board, { maxChars: 10 }).ok, false);
  assert.equal(validateClueWord(clue12, board, { maxChars: 10 }).code, 'TOO_LONG');
  assert.equal(validateClueWord('Trái ngọt', board, { maxChars: 10 }).ok, true);

  const clue24 = 'Đồ ăn vặt ngọt buổi sáng'; // 24 NFC chars
  assert.equal(clue24.length, 24);
  assert.equal(validateClueWord(clue24, board, { maxChars: 20 }).ok, false);
  assert.equal(validateClueWord(clue24, board, { maxChars: 20 }).code, 'TOO_LONG');
  assert.equal(validateClueWord(clue24, board, { maxChars: 30 }).ok, true);

  const clue35 = 'Những món tráng miệng rất thơm ngon'; // 35 NFC chars
  assert.equal(clue35.length, 35);
  assert.equal(validateClueWord(clue35, board, { maxChars: 30 }).ok, false);
  assert.equal(validateClueWord(clue35, board, { maxChars: 40 }).ok, true);

  const clue42 = 'Những món tráng miệng thơm ngon vào cuối tuần'; // >40 chars
  assert.equal(validateClueWord(clue42, board, { maxChars: 40 }).ok, false);

  // Hardened anti-cheat: 2-char VI keywords, obfuscations, meta/position/shape hints
  const hardBoard = [
    { index: 0, en: 'Apple', vi: 'Quả táo', color: 'RED', revealed: false },
    { index: 1, en: 'Fish', vi: 'Con cá', color: 'BLUE', revealed: false },
    { index: 2, en: 'Cow', vi: 'Con bò', color: 'RED', revealed: false },
    { index: 3, en: 'Chicken', vi: 'Con gà', color: 'BLUE', revealed: false },
    { index: 4, en: 'Tiger', vi: 'Con hổ', color: 'ASSASSIN', revealed: false },
    { index: 5, en: 'Mother', vi: 'Người mẹ', color: 'NEUTRAL', revealed: false },
    { index: 6, en: 'Moon', vi: 'Mặt trăng', color: 'RED', revealed: false },
    { index: 7, en: 'Sun', vi: 'Mặt trời', color: 'BLUE', revealed: false },
    { index: 8, en: 'Elephant', vi: 'Con voi', color: 'NEUTRAL', revealed: false },
    { index: 9, en: 'Book', vi: 'Cuốn sách', color: 'RED', revealed: false },
    { index: 10, en: 'Rain', vi: 'Cơn mưa', color: 'BLUE', revealed: false },
    { index: 11, en: 'House', vi: 'Ngôi nhà', color: 'NEUTRAL', revealed: false },
    { index: 12, en: 'Butter', vi: 'Bơ', color: 'NEUTRAL', revealed: false },
  ];

  // 2-char Vietnamese core keywords surfaced in Forbidden Terms & blocked with exact diacritics
  assert.ok(extractForbiddenTerms(hardBoard[1]).displayTerms.includes('cá'));
  assert.ok(extractForbiddenTerms(hardBoard[2]).displayTerms.includes('bò'));
  assert.ok(extractForbiddenTerms(hardBoard[3]).displayTerms.includes('gà'));
  assert.ok(extractForbiddenTerms(hardBoard[4]).displayTerms.includes('hổ'));
  assert.ok(extractForbiddenTerms(hardBoard[5]).displayTerms.includes('mẹ'));

  for (const blocked of [
    'ăn cá',
    'bò sữa',
    'gà rán',
    'hổ báo',
    'tình mẹ',
    'A p p l e',
    'Ap.ple',
    't.á.o',
    'c á',
    'Quảtáo',
    'Mặttrời',
    'App1e',
    'M00n',
    'Taaao',
    'Aaaapple',
    'pple',
    'appl',
    'appel',
    'elppa',
    'elphant',
    'elephamt',
  ]) {
    assert.equal(validateClueWord(blocked, hardBoard).ok, false, `Expected blocked: ${blocked}`);
  }

  for (const metaClue of [
    '3 cái cuối hàng',
    'chữ p ngược ở góc',
    'hàng 1',
    'cột 2',
    'ô 5',
    'góc trái',
    'A1',
    'G7',
    'bên phải',
    'đường chéo',
    'chữ L',
    'bắt đầu bằng A',
    'row 1',
    'top left',
  ]) {
    const res = validateClueWord(metaClue, hardBoard);
    assert.equal(res.ok, false, `Expected meta blocked: ${metaClue}`);
    assert.equal(res.code, 'FORBIDDEN_META', `Expected FORBIDDEN_META for: ${metaClue}`);
  }

  // False-positive guards stay allowed
  for (const allowed of [
    'trái cây',
    'trái tim',
    'cửa hàng',
    'xếp hàng',
    'khách hàng',
    'chữ ký',
    'chữ viết',
    'ca hát',
    'hồ nước',
    'Cook',
    'Pain',
    'Một ngày bình yên',
    'Con vật rất dễ thương',
    'Đứng trên bờ sông',
  ]) {
    const res = validateClueWord(allowed, hardBoard);
    assert.equal(res.ok, true, `Expected allowed: ${allowed} -> ${res.error}`);
  }

  const terms = extractForbiddenTerms(board[5]);
  assert.equal(terms.en, 'Banana');
  assert.ok(terms.displayTerms.includes('chuối'));
});

test('7. Standard turn loop: clue count=2 -> mark -> 2 hits + 1 bonus hit auto-advances turn; endTurn requires >=1 reveal', (t) => {
  const { mgr, room, players } = setupCodenamesRoom(
    t,
    ['An', 'Binh', 'Chi', 'Dung'],
  );
  assert.equal(mgr.startGame(room, players[0].id).ok, true);

  const startTeam = room.cn.currentTeam;
  const otherTeam = startTeam === CN_TEAMS.RED ? CN_TEAMS.BLUE : CN_TEAMS.RED;
  const { spyId, opId } = getTeamSpymasterAndOperative(room, startTeam);

  // Operative cannot give clue
  const firstClue = pickSafeClue(room.cn.board, ['TestClue', 'QxClueOne']);
  assert.equal(mgr.handleGameEvent(room, opId, 'cn:giveClue', { word: firstClue, count: 2 }).ok, false);

  // Spymaster gives clue count=2 (allows up to 3 guesses)
  assert.equal(mgr.handleGameEvent(room, spyId, 'cn:giveClue', { word: firstClue, count: 2 }).ok, true);
  assert.equal(room.phase, CN_PHASES.CN_GUESS);
  assert.equal(room.cn.currentClue.guessesAllowed, 3);

  // Cannot end turn before revealing 1 card
  assert.equal(mgr.handleGameEvent(room, opId, 'cn:endTurn', {}).ok, false);

  const ownCards = room.cn.board.filter((c) => c.color === startTeam);
  // Mark card then reveal 1
  assert.equal(mgr.handleGameEvent(room, opId, 'cn:markCard', { cardIndex: ownCards[0].index }).ok, true);
  assert.deepEqual(room.cn.board[ownCards[0].index].marks, [opId]);

  assert.equal(mgr.handleGameEvent(room, opId, 'cn:revealCard', { cardIndex: ownCards[0].index }).ok, true);
  assert.equal(room.cn.board[ownCards[0].index].revealed, true);
  assert.equal(room.cn.remaining[startTeam], 8);
  assert.equal(room.phase, CN_PHASES.CN_GUESS);

  // Reveal 2nd and 3rd (bonus) -> auto advances turn to otherTeam
  assert.equal(mgr.handleGameEvent(room, opId, 'cn:revealCard', { cardIndex: ownCards[1].index }).ok, true);
  assert.equal(room.cn.currentTeam, startTeam);
  assert.equal(mgr.handleGameEvent(room, opId, 'cn:revealCard', { cardIndex: ownCards[2].index }).ok, true);
  assert.equal(room.cn.currentTeam, otherTeam);
  assert.equal(room.phase, CN_PHASES.CN_CLUE);

  // Next team gives INFINITY clue, reveals 1 card, and voluntarily ends turn
  const nextPlayers = getTeamSpymasterAndOperative(room, otherTeam);
  const infClue = pickSafeClue(room.cn.board, ['AlphaClue', 'QxClueTwo']);
  assert.equal(
    mgr.handleGameEvent(room, nextPlayers.spyId, 'cn:giveClue', { word: infClue, count: 'INFINITY' }).ok,
    true,
  );
  assert.equal(room.cn.currentClue.guessesAllowed, null);
  const oppOwnCard = room.cn.board.find((c) => c.color === otherTeam && !c.revealed);
  assert.equal(mgr.handleGameEvent(room, nextPlayers.opId, 'cn:revealCard', { cardIndex: oppOwnCard.index }).ok, true);
  assert.equal(mgr.handleGameEvent(room, nextPlayers.opId, 'cn:endTurn', {}).ok, true);
  assert.equal(room.cn.currentTeam, startTeam);
  assert.equal(room.phase, CN_PHASES.CN_CLUE);

  mgr.destroyRoom(room);
});

test('8. Neutral card ends turn; Opponent card helps opponent & can win; Assassin loses immediately', (t) => {
  const { mgr, room, players } = setupCodenamesRoom(
    t,
    ['An', 'Binh', 'Chi', 'Dung'],
  );
  assert.equal(mgr.startGame(room, players[0].id).ok, true);

  let team = room.cn.currentTeam;
  let other = team === CN_TEAMS.RED ? CN_TEAMS.BLUE : CN_TEAMS.RED;
  let { spyId, opId } = getTeamSpymasterAndOperative(room, team);
  assert.equal(mgr.handleGameEvent(room, spyId, 'cn:giveClue', { word: pickSafeClue(room.cn.board, ['Alpha', 'QxOne']), count: 2 }).ok, true);

  // Neutral card switches turn
  const neutral = room.cn.board.find((c) => c.color === CN_CARD_TYPES.NEUTRAL);
  assert.equal(mgr.handleGameEvent(room, opId, 'cn:revealCard', { cardIndex: neutral.index }).ok, true);
  assert.equal(room.cn.currentTeam, other);
  assert.equal(room.phase, CN_PHASES.CN_CLUE);

  // Opponent card decrements opponent remaining and switches turn
  ({ spyId, opId } = getTeamSpymasterAndOperative(room, other));
  assert.equal(mgr.handleGameEvent(room, spyId, 'cn:giveClue', { word: pickSafeClue(room.cn.board, ['Beta', 'QxTwo']), count: 2 }).ok, true);
  const oppCard = room.cn.board.find((c) => c.color === team && !c.revealed);
  const prevRem = room.cn.remaining[team];
  assert.equal(mgr.handleGameEvent(room, opId, 'cn:revealCard', { cardIndex: oppCard.index }).ok, true);
  assert.equal(room.cn.remaining[team], prevRem - 1);
  assert.equal(room.cn.currentTeam, team);

  // Assassin immediately ends game in favor of other team
  ({ spyId, opId } = getTeamSpymasterAndOperative(room, team));
  assert.equal(mgr.handleGameEvent(room, spyId, 'cn:giveClue', { word: pickSafeClue(room.cn.board, ['Gamma', 'QxThree']), count: 1 }).ok, true);
  const assassin = room.cn.board.find((c) => c.color === CN_CARD_TYPES.ASSASSIN);
  assert.equal(mgr.handleGameEvent(room, opId, 'cn:revealCard', { cardIndex: assassin.index }).ok, true);
  assert.equal(room.phase, CN_PHASES.GAME_OVER);
  assert.equal(room.cn.winnerTeam, other);
  assert.equal(room.cn.winReason, 'ASSASSIN');

  // Spymaster chat unlocks at GAME_OVER
  assert.equal(mgr.handleGameEvent(room, spyId, 'cn:chat', { channel: 'all', text: 'GG hay quá!' }).ok, true);

  mgr.destroyRoom(room);
});

test('9. Timeouts (CN_CLUE & CN_GUESS) advance turn cleanly, and timer=0 sets timerEndsAt=null', async (t) => {
  const { mgr, room, players } = setupCodenamesRoom(
    t,
    ['An', 'Binh', 'Chi', 'Dung'],
    { timers: { CN_CLUE: 35, CN_GUESS: 35 } },
  );
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  const firstTeam = room.cn.currentTeam;
  const secondTeam = firstTeam === CN_TEAMS.RED ? CN_TEAMS.BLUE : CN_TEAMS.RED;

  await delay(65);
  assert.equal(room.cn.currentTeam, secondTeam);
  assert.equal(room.phase, CN_PHASES.CN_CLUE);

  const { spyId } = getTeamSpymasterAndOperative(room, secondTeam);
  assert.equal(mgr.handleGameEvent(room, spyId, 'cn:giveClue', { word: pickSafeClue(room.cn.board, ['Quick', 'QxFast']), count: 1 }).ok, true);
  assert.equal(room.phase, CN_PHASES.CN_GUESS);

  await delay(65);
  assert.equal(room.cn.currentTeam, firstTeam);
  assert.equal(room.phase, CN_PHASES.CN_CLUE);

  // Unlimited timer (0) -> timerEndsAt = null
  const sInf = setupCodenamesRoom(
    t,
    ['An', 'Binh', 'Chi', 'Dung'],
    {
      timers: {},
      useDefaultTimers: true,
      config: { clueTimerSec: 0, guessTimerSec: 0 },
    },
  );
  assert.equal(sInf.mgr.startGame(sInf.room, sInf.players[0].id).ok, true);
  assert.equal(sInf.room.cn.timerEndsAt, null);
});

test('10. Reactions (2s cooldown), monotonic FX seq across restart & RoomManager game switching', (t) => {
  const { mgr, room, players } = setupCodenamesRoom(
    t,
    ['An', 'Binh', 'Chi', 'Dung'],
  );
  assert.equal(mgr.startGame(room, players[0].id).ok, true);

  const { spyId, opId } = getTeamSpymasterAndOperative(room, room.cn.currentTeam);

  // Spymaster reaction blocked during active play; Operative reaction enforces self & 2s cooldown
  assert.equal(
    mgr.handleGameEvent(room, spyId, 'cn:react', { targetId: opId, reaction: 'NICE' }).ok,
    false,
  );
  assert.equal(
    mgr.handleGameEvent(room, opId, 'cn:react', { targetId: opId, reaction: 'NICE' }).ok,
    false,
  );
  assert.equal(
    mgr.handleGameEvent(room, opId, 'cn:react', { targetId: spyId, reaction: 'NICE' }).ok,
    true,
  );
  assert.equal(
    mgr.handleGameEvent(room, opId, 'cn:react', { targetId: spyId, reaction: 'THINK' }).ok,
    false,
  );

  const firstMatchMaxSeq = room.cn.fxEvents[room.cn.fxEvents.length - 1].seq;

  // Finish via assassin, restart to lobby, switch to coup and back to codenames, start again
  assert.equal(mgr.handleGameEvent(room, spyId, 'cn:giveClue', { word: pickSafeClue(room.cn.board, ['Zeta', 'QxEnd']), count: 1 }).ok, true);
  const assassin = room.cn.board.find((c) => c.color === CN_CARD_TYPES.ASSASSIN);
  assert.equal(mgr.handleGameEvent(room, opId, 'cn:revealCard', { cardIndex: assassin.index }).ok, true);
  assert.equal(mgr.restartToLobby(room, players[0].id).ok, true);
  assert.equal(room.phase, 'LOBBY');

  assert.equal(mgr.selectGame(room, players[0].id, 'coup').ok, true);
  assert.equal(mgr.selectGame(room, players[0].id, 'codenames').ok, true);
  assert.equal(mgr.startGame(room, players[0].id).ok, true);
  assert.ok(room.cn.fxEvents[0].seq > firstMatchMaxSeq);

  mgr.destroyRoom(room);
});

test('11. Frontend client integration: transitions Lobby -> Codenames board with artwork -> Game Over vocab review -> Lobby', (t) => {
  function makeClassList(initial = []) {
    const set = new Set(initial);
    return {
      add: (...cls) => cls.forEach((c) => set.add(c)),
      remove: (...cls) => cls.forEach((c) => set.delete(c)),
      toggle: (c, force) => {
        if (force === undefined) {
          if (set.has(c)) set.delete(c);
          else set.add(c);
        } else if (force) set.add(c);
        else set.delete(c);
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
    'public/games/codenamesFx.js',
    'public/games/codenames.js',
    'public/client.js',
  ]) {
    vm.runInContext(fs.readFileSync(path.join(rootDir, rel), 'utf8'), sandbox, { filename: rel });
  }

  const getActiveViews = () =>
    [...elements.values()].filter((e) => e.tagName === 'MAIN' && e.classList.contains('active')).map((e) => e.id);

  const { mgr, room, players } = setupCodenamesRoom(t, ['An', 'Binh', 'Chi', 'Dung']);
  const hostId = players[0].id;
  const emitStateTo = (pid) => {
    socketHandlers['game:state'](mgr.sanitizeStateForPlayer(room, pid));
  };

  // LOBBY
  emitStateTo(hostId);
  assert.deepEqual(getActiveViews(), ['view-lobby']);
  assert.ok(elements.get('cn-lobby-teams').innerHTML.includes('red-agent-3.webp'));

  // Start Game -> CN_CLUE
  assert.equal(mgr.startGame(room, hostId).ok, true);
  const { spyId, opId } = getTeamSpymasterAndOperative(room, room.cn.currentTeam);
  emitStateTo(opId);
  assert.deepEqual(getActiveViews(), ['view-codenames']);
  assert.equal(elements.get('cn-board-grid').innerHTML.match(/data-card-index="/g).length, 25);

  // Give clue & reveal 1 card -> rendered with character card artwork (.cn-card-art)
  const hintWord = pickSafeClue(room.cn.board, ['SmartHint', 'QxHintAlpha']);
  assert.equal(mgr.handleGameEvent(room, spyId, 'cn:giveClue', { word: hintWord, count: 1 }).ok, true);
  const ownCard = room.cn.board.find((c) => c.color === room.cn.currentTeam);
  assert.equal(mgr.handleGameEvent(room, opId, 'cn:revealCard', { cardIndex: ownCard.index }).ok, true);
  emitStateTo(opId);
  assert.ok(elements.get('cn-board-grid').innerHTML.includes('cn-card-art'));
  const rosterHtml = elements.get('cn-roster-red').innerHTML + elements.get('cn-roster-blue').innerHTML;
  assert.ok(rosterHtml.includes(hintWord));

  // Hit Assassin -> GAME_OVER vocab review
  const curTeam = room.cn.currentTeam;
  const cur = getTeamSpymasterAndOperative(room, curTeam);
  if (room.phase === CN_PHASES.CN_CLUE) {
    assert.equal(mgr.handleGameEvent(room, cur.spyId, 'cn:giveClue', { word: pickSafeClue(room.cn.board, ['Risky', 'QxRisk']), count: 1 }).ok, true);
  }
  const assassin = room.cn.board.find((c) => c.color === CN_CARD_TYPES.ASSASSIN);
  assert.equal(mgr.handleGameEvent(room, cur.opId, 'cn:revealCard', { cardIndex: assassin.index }).ok, true);
  emitStateTo(hostId);
  assert.equal(elements.get('cn-gameover-panel').classList.contains('hidden'), false);
  assert.ok(elements.get('cn-gameover-panel').innerHTML.includes('Ôn tập 25 từ vựng ván này'));

  // Restart -> LOBBY
  assert.equal(mgr.restartToLobby(room, hostId).ok, true);
  emitStateTo(hostId);
  assert.deepEqual(getActiveViews(), ['view-lobby']);
});

test('12. Board presets 6x6 (36 cards: 12/11/11/2) and 7x7 (49 cards: 15/14/18/2) with dynamic clue count & no repeats', (t) => {
  // 6x6 mixed
  const s6 = setupCodenamesRoom(
    t,
    ['An', 'Binh', 'Chi', 'Dung'],
    { config: { boardSize: 6, languageMode: 'mixed', clueCharLimit: 40, clueTimerSec: 180 } },
  );
  assert.equal(s6.mgr.startGame(s6.room, s6.players[0].id).ok, true);
  assert.equal(s6.room.cn.board.length, 36);
  const start6 = s6.room.cn.startingTeam;
  const second6 = start6 === CN_TEAMS.RED ? CN_TEAMS.BLUE : CN_TEAMS.RED;
  assert.equal(s6.room.cn.board.filter((c) => c.color === start6).length, 12);
  assert.equal(s6.room.cn.board.filter((c) => c.color === second6).length, 11);
  assert.equal(s6.room.cn.board.filter((c) => c.color === 'NEUTRAL').length, 11);
  assert.equal(s6.room.cn.board.filter((c) => c.color === 'ASSASSIN').length, 2);
  assert.equal(s6.room.cn.board.filter((c) => c.displayLang === 'en').length, 18);
  assert.equal(s6.room.cn.board.filter((c) => c.displayLang === 'vi').length, 18);

  const spy6 = getTeamSpymasterAndOperative(s6.room, start6).spyId;
  const clue6 = pickSafeClue(s6.room.cn.board, ['Đồ dùng học tập quen thuộc', 'Zqxjvw kptmnb vbnmzx qwrtyu'], 40);
  assert.equal(s6.mgr.handleGameEvent(s6.room, spy6, 'cn:giveClue', { word: clue6, count: 13 }).ok, false);
  assert.equal(s6.mgr.handleGameEvent(s6.room, spy6, 'cn:giveClue', { word: clue6, count: 12 }).ok, true);
  s6.mgr.destroyRoom(s6.room);

  // 7x7 mixed + consecutive game non-repeat check
  const s7 = setupCodenamesRoom(
    t,
    ['An', 'Binh', 'Chi', 'Dung'],
    { config: { boardSize: 7, languageMode: 'mixed', clueCharLimit: 20, guessTimerSec: 180 } },
  );
  assert.equal(s7.mgr.startGame(s7.room, s7.players[0].id).ok, true);
  assert.equal(s7.room.cn.board.length, 49);
  const start7 = s7.room.cn.startingTeam;
  const second7 = start7 === CN_TEAMS.RED ? CN_TEAMS.BLUE : CN_TEAMS.RED;
  assert.equal(s7.room.cn.board.filter((c) => c.color === start7).length, 15);
  assert.equal(s7.room.cn.board.filter((c) => c.color === second7).length, 14);
  assert.equal(s7.room.cn.board.filter((c) => c.color === 'NEUTRAL').length, 18);
  assert.equal(s7.room.cn.board.filter((c) => c.color === 'ASSASSIN').length, 2);
  assert.equal(s7.room.cn.board.filter((c) => c.displayLang === 'en').length, 25);
  assert.equal(s7.room.cn.board.filter((c) => c.displayLang === 'vi').length, 24);

  const spy7 = getTeamSpymasterAndOperative(s7.room, start7).spyId;
  const clue7 = pickSafeClue(s7.room.cn.board, ['Gợi ý hai mươi', 'Zqxjvw kptmnb'], 20);
  assert.equal(s7.mgr.handleGameEvent(s7.room, spy7, 'cn:giveClue', { word: 'Vượt quá hai mươi ký tự rồi', count: 5 }).ok, false);
  assert.equal(s7.mgr.handleGameEvent(s7.room, spy7, 'cn:giveClue', { word: clue7, count: 16 }).ok, false);
  assert.equal(s7.mgr.handleGameEvent(s7.room, spy7, 'cn:giveClue', { word: clue7, count: 15 }).ok, true);

  const firstWords = new Set(s7.room.cn.board.map((c) => c.en.toLowerCase()));
  const op7 = getTeamSpymasterAndOperative(s7.room, start7).opId;
  const assassin7 = s7.room.cn.board.find((c) => c.color === CN_CARD_TYPES.ASSASSIN);
  assert.equal(s7.mgr.handleGameEvent(s7.room, op7, 'cn:revealCard', { cardIndex: assassin7.index }).ok, true);
  assert.equal(s7.mgr.restartToLobby(s7.room, s7.players[0].id).ok, true);
  assert.equal(s7.mgr.startGame(s7.room, s7.players[0].id).ok, true);
  assert.equal(s7.room.cn.board.length, 49);
  for (const card of s7.room.cn.board) {
    assert.equal(firstWords.has(card.en.toLowerCase()), false, `Repeated word in 2nd 7x7 match: ${card.en}`);
  }
  s7.mgr.destroyRoom(s7.room);
});

test('13. Config persistence & validation for boardSize, clueCharLimit (10/20/30/40), and 180s timers', (t) => {
  const { mgr, room, players } = setupCodenamesRoom(
    t,
    ['An', 'Binh', 'Chi', 'Dung'],
  );
  const hostId = players[0].id;

  assert.equal(mgr.updateConfig(room, hostId, { boardSize: 6, clueCharLimit: 10, clueTimerSec: 180, guessTimerSec: 180 }).ok, true);
  assert.equal(room.cnConfig.boardSize, 6);
  assert.equal(room.cnConfig.clueCharLimit, 10);
  assert.equal(room.cnConfig.clueTimerSec, 180);
  assert.equal(room.cnConfig.guessTimerSec, 180);

  assert.equal(mgr.updateConfig(room, hostId, { clueCharLimit: 40 }).ok, true);
  assert.equal(room.cnConfig.clueCharLimit, 40);

  // Invalid values are ignored safely without corrupting valid config
  assert.equal(mgr.updateConfig(room, hostId, { boardSize: 9, clueCharLimit: 99, clueTimerSec: 45 }).ok, true);
  assert.equal(room.cnConfig.boardSize, 6);
  assert.equal(room.cnConfig.clueCharLimit, 40);
  assert.equal(room.cnConfig.clueTimerSec, 180);

  mgr.destroyRoom(room);
});

test('14. Frontend VM integration for 6x6/7x7 & Spymaster-only Forbidden Words Drawer', (t) => {
  function makeClassList(initial = []) {
    const set = new Set(initial);
    return {
      add: (...cls) => cls.forEach((c) => set.add(c)),
      remove: (...cls) => cls.forEach((c) => set.delete(c)),
      toggle: (c, force) => {
        if (force === undefined) {
          if (set.has(c)) set.delete(c);
          else set.add(c);
        } else if (force) set.add(c);
        else set.delete(c);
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
      maxLength: 30,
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
    'public/games/codenamesFx.js',
    'public/games/codenames.js',
    'public/client.js',
  ]) {
    vm.runInContext(fs.readFileSync(path.join(rootDir, rel), 'utf8'), sandbox, { filename: rel });
  }

  const { mgr, room, players } = setupCodenamesRoom(t, ['An', 'Binh', 'Chi', 'Dung'], {
    config: { boardSize: 6, clueCharLimit: 40 },
  });
  const hostId = players[0].id;
  const emitStateTo = (pid) => {
    socketHandlers['game:state'](mgr.sanitizeStateForPlayer(room, pid));
  };

  assert.equal(mgr.startGame(room, hostId).ok, true);
  const startTeam = room.cn.currentTeam;
  const { spyId, opId } = getTeamSpymasterAndOperative(room, startTeam);

  // Operative does NOT see Forbidden Drawer button
  emitStateTo(opId);
  assert.equal(elements.get('cn-board-grid').innerHTML.match(/data-card-index="/g).length, 36);
  assert.equal(elements.get('cn-board-grid').classList.contains('size-6'), true);
  assert.equal(elements.get('btn-cn-toggle-forbidden').classList.contains('hidden'), true);
  assert.equal(elements.get('cn-forbidden-drawer-list').innerHTML, '');

  // Spymaster sees Forbidden Drawer button & all 36 unrevealed cards
  emitStateTo(spyId);
  assert.equal(elements.get('btn-cn-toggle-forbidden').classList.contains('hidden'), false);
  assert.equal(elements.get('cn-forbidden-badge').textContent, '36');
  assert.equal(elements.get('cn-forbidden-drawer-list').innerHTML.match(/class="cn-forbidden-item /g).length, 36);
  assert.ok(elements.get('cn-action-dock').innerHTML.includes('maxlength="40"'));
  assert.ok(elements.get('cn-action-dock').innerHTML.includes('12 từ'));

  // Reveal 1 card -> forbidden count drops from 36 to 35
  const clue14 = pickSafeClue(room.cn.board, ['Gợi ý hợp lệ', 'Zqxjvw kptmnb'], 40);
  assert.equal(mgr.handleGameEvent(room, spyId, 'cn:giveClue', { word: clue14, count: 2 }).ok, true);
  const ownCard = room.cn.board.find((c) => c.color === startTeam);
  assert.equal(mgr.handleGameEvent(room, opId, 'cn:revealCard', { cardIndex: ownCard.index }).ok, true);
  emitStateTo(spyId);
  assert.equal(elements.get('cn-forbidden-badge').textContent, '35');
  assert.equal(elements.get('cn-forbidden-drawer-list').innerHTML.match(/class="cn-forbidden-item /g).length, 35);

  // Hit Assassin -> GAME_OVER hides forbidden drawer button & shows dynamic 36-word review
  const assassin = room.cn.board.find((c) => c.color === CN_CARD_TYPES.ASSASSIN);
  const cur = getTeamSpymasterAndOperative(room, room.cn.currentTeam);
  if (room.phase === CN_PHASES.CN_CLUE) {
    assert.equal(mgr.handleGameEvent(room, cur.spyId, 'cn:giveClue', { word: pickSafeClue(room.cn.board, ['SafeClue', 'Zqxjvw'], 40), count: 1 }).ok, true);
  }
  assert.equal(mgr.handleGameEvent(room, cur.opId, 'cn:revealCard', { cardIndex: assassin.index }).ok, true);
  emitStateTo(spyId);
  assert.equal(elements.get('btn-cn-toggle-forbidden').classList.contains('hidden'), true);
  assert.ok(elements.get('cn-gameover-panel').innerHTML.includes('Ôn tập 36 từ vựng ván này'));

  // Mobile 6x6 & 7x7 CSS fits full width with zero forced horizontal scroll
  const cnCss = fs.readFileSync(path.join(rootDir, 'public', 'games', 'codenames.css'), 'utf8');
  assert.equal(cnCss.includes('min-width: 520px'), false);
  assert.equal(cnCss.includes('min-width: 610px'), false);
});
